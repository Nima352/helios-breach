import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphicsSettings } from '../../types/game';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uChromaticPulse: { value: 0 },
    uBaseChromatic: { value: 0.0006 },
    uVignetteStrength: { value: 0.36 },
    uGrainIntensity: { value: 0.024 },
    uMistStrength: { value: 0.09 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromaticPulse;
    uniform float uBaseChromatic;
    uniform float uVignetteStrength;
    uniform float uGrainIntensity;
    uniform float uMistStrength;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 radialDir = dist > 0.0001 ? centered / dist : vec2(0.0);

      // Radial chromatic aberration driven by dash/impact pulse + subtle edge optics
      float caAmount = (uBaseChromatic + uChromaticPulse * 0.011) * smoothstep(0.08, 0.78, dist);
      float r = texture2D(tDiffuse, vUv + radialDir * caAmount).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - radialDir * caAmount).b;
      vec3 col = vec3(r, g, b);

      // Subtle filmic split-toning: cool steel shadows, warm tungsten/amber highlights
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.93, 0.98, 1.06);
      vec3 highlightTint = vec3(1.04, 0.99, 0.94);
      col *= mix(shadowTint, highlightTint, smoothstep(0.12, 0.78, luma));

      // Subtle stormy rain-mist upper-edge atmosphere
      float mistBand = smoothstep(0.55, 1.0, vUv.y) * uMistStrength;
      col = mix(col, col + vec3(0.05, 0.08, 0.13), mistBand);

      // Subtle vignette
      float vig = 1.0 - smoothstep(0.42, 0.96, dist) * uVignetteStrength;
      col *= vig;

      // Micro-animated film grain
      if (uGrainIntensity > 0.0001) {
        float grain = (hash12(vUv * 950.0 + fract(uTime * 19.37)) - 0.5) * uGrainIntensity;
        col += vec3(grain);
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

export class PostFXPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly cinematicPass: ShaderPass;
  private readonly outputPass: OutputPass;

  private useComposer = true;
  private chromaticPulse = 0;
  private isSoftwareGl = false;
  private baseBloomStrength = 0.65;
  private biomeBloomMultiplier = 1.0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // High-threshold selective bloom so ONLY emissive lights, visor, laser, sparks & plasma slash glow
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
      0.65,
      0.35,
      0.82,
    );
    this.composer.addPass(this.bloomPass);

    this.cinematicPass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.cinematicPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public applySettings(settings: GraphicsSettings, width: number, height: number, effectiveDpr: number): void {
    // On software WebGL (headless verification / CPU fallback), skip multi-pass EffectComposer
    // so rendering never stalls while keeping identical ACESFilmicToneMapping output.
    const wantsPost = !this.isSoftwareGl && (settings.bloomEnabled || settings.cinematicShaderEnabled);
    this.useComposer = wantsPost;

    this.bloomPass.enabled = settings.bloomEnabled;
    this.baseBloomStrength = settings.bloomStrength;
    this.bloomPass.strength = this.baseBloomStrength * this.biomeBloomMultiplier;
    this.bloomPass.threshold = 0.82;
    this.bloomPass.radius = 0.35;

    this.cinematicPass.enabled = settings.cinematicShaderEnabled;
    const isUltra = settings.preset === 'ultra';
    this.cinematicPass.uniforms.uBaseChromatic.value = isUltra ? 0.0012 : 0.0005;
    this.cinematicPass.uniforms.uVignetteStrength.value = settings.vignetteGrainEnabled ? 0.36 : 0.0;
    this.cinematicPass.uniforms.uGrainIntensity.value = settings.vignetteGrainEnabled
      ? isUltra
        ? 0.028
        : 0.018
      : 0.0;

    this.resize(width, height, effectiveDpr);
  }

  public setBiomeBloomMultiplier(mult: number): void {
    this.biomeBloomMultiplier = Math.max(0.5, Math.min(2.6, mult));
    this.bloomPass.strength = this.baseBloomStrength * this.biomeBloomMultiplier;
  }

  public setCinematicExposureAndBloom(bloomMult: number, exposure: number): void {
    this.bloomPass.strength = this.baseBloomStrength * Math.max(0.5, Math.min(3.5, bloomMult));
    this.renderer.toneMappingExposure = Math.max(0.7, Math.min(2.8, exposure));
  }

  public triggerChromaticPulse(strength: number): void {
    this.chromaticPulse = Math.min(1.0, Math.max(this.chromaticPulse, strength));
  }

  public update(dt: number, elapsedTime: number): void {
    this.chromaticPulse = Math.max(0, this.chromaticPulse - dt * 3.8);
    this.cinematicPass.uniforms.uTime.value = elapsedTime;
    this.cinematicPass.uniforms.uChromaticPulse.value = this.chromaticPulse;
  }

  public resize(width: number, height: number, effectiveDpr: number): void {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    this.composer.setPixelRatio(effectiveDpr);
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(safeW, safeH);
  }

  public render(): void {
    if (this.useComposer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.cinematicPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
  }
}
