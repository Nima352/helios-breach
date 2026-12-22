import * as THREE from 'three';

const CIRCLE_POOL = 14;
const CORRIDOR_POOL = 8;
const RING_POOL = 6;
const LASER_POOL = 4;
const DEBRIS_POOL = 36;

interface CircleTelegraphSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  z: number;
  radius: number;
  age: number;
  duration: number;
  onImpact?: (x: number, z: number, radius: number) => void;
}

interface CorridorTelegraphSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  originX: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  width: number;
  length: number;
  age: number;
  duration: number;
  onImpact?: (ox: number, oz: number, dx: number, dz: number, width: number, length: number) => void;
}

export interface ActiveEnergyRing {
  id: number;
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  z: number;
  currentRadius: number;
  maxRadius: number;
  speed: number;
  bandThickness: number;
  damage: number;
  hitPlayer: boolean;
  evadedPlayer: boolean;
}

export interface ActiveLaserBeam {
  active: boolean;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  sheathMesh: THREE.Mesh;
  sheathMat: THREE.MeshBasicMaterial;
  impactMesh: THREE.Mesh;
  impactMat: THREE.MeshBasicMaterial;
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
}

interface DebrisChunk {
  active: boolean;
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  age: number;
  maxAge: number;
}

const CIRCLE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CIRCLE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Outer crisp warning border
    float outerRim = smoothstep(0.91, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));
    // Radial sweeping inner progress fill (0% -> 100%)
    float fillMask = 1.0 - smoothstep(max(0.001, uProgress - 0.045), uProgress + 0.01, r);
    float leadingEdge = smoothstep(uProgress - 0.06, uProgress, r) * (1.0 - smoothstep(uProgress, uProgress + 0.03, r));

    // Subtle concentric tactical rings & cross-hair ticks
    float subRing = smoothstep(0.49, 0.505, r) * (1.0 - smoothstep(0.505, 0.52, r)) * 0.35;
    float pulse = 0.82 + 0.18 * sin(uTime * 14.0);

    float alpha = outerRim * 0.92 + fillMask * (0.20 + uProgress * 0.24) + leadingEdge * 0.78 + subRing;
    vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), leadingEdge * 0.65 + outerRim * 0.25);
    gl_FragColor = vec4(col * pulse, clamp(alpha, 0.0, 0.92));
  }
`;

const CORRIDOR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    // vUv.x = width (0..1), vUv.y = length along charge (0=origin .. 1=tip)
    float edgeX = min(vUv.x, 1.0 - vUv.x);
    float sideRim = 1.0 - smoothstep(0.03, 0.08, edgeX);
    float endRim = (1.0 - smoothstep(0.015, 0.04, vUv.y)) + smoothstep(0.96, 0.99, vUv.y);

    // Sweeping progress fill along corridor length
    float fillMask = 1.0 - smoothstep(max(0.001, uProgress - 0.04), uProgress + 0.01, vUv.y);
    float leadLine = smoothstep(uProgress - 0.05, uProgress, vUv.y) * (1.0 - smoothstep(uProgress, uProgress + 0.02, vUv.y));

    // Scrolling directional chevron arrows
    float centerDist = abs(vUv.x - 0.5);
    float chevronPhase = fract(vUv.y * 6.0 - uTime * 3.8 - centerDist * 1.4);
    float chevron = smoothstep(0.06, 0.14, chevronPhase) * (1.0 - smoothstep(0.22, 0.30, chevronPhase)) * (1.0 - smoothstep(0.36, 0.46, centerDist));

    float alpha = clamp(sideRim * 0.85 + endRim * 0.55 + fillMask * (0.18 + uProgress * 0.24) + leadLine * 0.8 + chevron * 0.45, 0.0, 0.92);
    vec3 col = mix(uColor, vec3(1.0, 0.96, 0.9), leadLine * 0.7 + chevron * 0.35);
    gl_FragColor = vec4(col, alpha);
  }
`;

const RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uThickness;
  uniform float uFade;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0 || r < 1.0 - uThickness) discard;
    float t = (r - (1.0 - uThickness)) / max(0.001, uThickness);
    float core = smoothstep(0.0, 0.55, t) * (1.0 - smoothstep(0.84, 1.0, t));
    vec3 col = mix(uColor, vec3(1.0, 0.97, 0.85), smoothstep(0.45, 0.88, t));
    gl_FragColor = vec4(col * 1.35, core * uFade * 0.95);
  }
`;

/**
 * Pooled Custom GLSL Boss Telegraph, Sweeping Laser Beam, Expanding Energy Ring &
 * Slow-Motion Boss Death Shatter VFX Engine.
 * Zero per-frame allocations; clean `.dispose()` teardown on engine shutdown.
 */
export class BossTelegraphVFX {
  private readonly group = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly circles: CircleTelegraphSlot[] = [];
  private readonly corridors: CorridorTelegraphSlot[] = [];
  private readonly rings: ActiveEnergyRing[] = [];
  private readonly lasers: ActiveLaserBeam[] = [];
  private readonly debris: DebrisChunk[] = [];

  private nextRingId = 1;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    const planeGeo = this.track(new THREE.PlaneGeometry(2, 2));
    planeGeo.rotateX(-Math.PI / 2);

    const corridorGeo = this.track(new THREE.PlaneGeometry(1, 1));
    corridorGeo.rotateX(-Math.PI / 2);
    // Shift origin to z = 0, extending toward +Z (0..1)
    corridorGeo.translate(0, 0, 0.5);

    // 1. Progress-Fill Circle Telegraph Pool
    for (let i = 0; i < CIRCLE_POOL; i++) {
      const mat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(0xff4d00) },
            uProgress: { value: 0 },
            uTime: { value: 0 },
          },
          vertexShader: CIRCLE_VERT,
          fragmentShader: CIRCLE_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.085;
      mesh.renderOrder = 6;
      this.group.add(mesh);

      this.circles.push({
        active: false,
        mesh,
        mat,
        x: 0,
        z: 0,
        radius: 3,
        age: 0,
        duration: 1,
      });
    }

    // 2. Progress-Fill Corridor / Charge Lane Pool
    for (let i = 0; i < CORRIDOR_POOL; i++) {
      const mat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(0xff3b1f) },
            uProgress: { value: 0 },
            uTime: { value: 0 },
          },
          vertexShader: CIRCLE_VERT,
          fragmentShader: CORRIDOR_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const mesh = new THREE.Mesh(corridorGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.09;
      mesh.renderOrder = 6;
      this.group.add(mesh);

      this.corridors.push({
        active: false,
        mesh,
        mat,
        originX: 0,
        originZ: 0,
        dirX: 0,
        dirZ: 1,
        width: 3,
        length: 14,
        age: 0,
        duration: 0.7,
      });
    }

    // 3. Expanding Energy Ring Pool (Jump-Over / Dash-Through Waves)
    for (let i = 0; i < RING_POOL; i++) {
      const mat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(0xffb703) },
            uThickness: { value: 0.14 },
            uFade: { value: 1.0 },
          },
          vertexShader: CIRCLE_VERT,
          fragmentShader: RING_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.14;
      mesh.renderOrder = 7;
      this.group.add(mesh);

      this.rings.push({
        id: 0,
        active: false,
        mesh,
        mat,
        x: 0,
        z: 0,
        currentRadius: 0.5,
        maxRadius: 16,
        speed: 10,
        bandThickness: 1.15,
        damage: 24,
        hitPlayer: false,
        evadedPlayer: false,
      });
    }

    // 4. Sweeping Volumetric Laser Beam Pool
    const coreGeo = this.track(new THREE.CylinderGeometry(0.11, 0.11, 1, 8, 1, true));
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.5);

    const sheathGeo = this.track(new THREE.CylinderGeometry(0.36, 0.36, 1, 10, 1, true));
    sheathGeo.rotateX(Math.PI / 2);
    sheathGeo.translate(0, 0, 0.5);

    const impactGeo = this.track(new THREE.SphereGeometry(0.55, 10, 8));
    const coreMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      }),
    );

    for (let i = 0; i < LASER_POOL; i++) {
      const grp = new THREE.Group();
      grp.visible = false;

      const sheathMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff2e4c,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      const sheathMesh = new THREE.Mesh(sheathGeo, sheathMat);
      grp.add(sheathMesh, coreMesh);

      const impactMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff7088,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const impactMesh = new THREE.Mesh(impactGeo, impactMat);
      impactMesh.visible = false;
      this.group.add(grp, impactMesh);

      this.lasers.push({
        active: false,
        group: grp,
        coreMesh,
        sheathMesh,
        sheathMat,
        impactMesh,
        impactMat,
        originX: 0,
        originY: 1.5,
        originZ: 0,
        dirX: 0,
        dirZ: 1,
        length: 20,
        width: 0.72,
      });
    }

    // 5. Boss Death Shatter Wreckage Pool
    const chunkGeo = this.track(new THREE.OctahedronGeometry(0.28, 0));
    const chunkMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x262c38,
        emissive: 0xff9d00,
        emissiveIntensity: 0.85,
        metalness: 0.85,
        roughness: 0.3,
      }),
    );

    for (let i = 0; i < DEBRIS_POOL; i++) {
      const mesh = new THREE.Mesh(chunkGeo, chunkMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.debris.push({
        active: false,
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        age: 0,
        maxAge: 2.2,
      });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public spawnCircleTelegraph(
    x: number,
    z: number,
    radius: number,
    durationSec: number,
    colorHex: number,
    onImpact?: (x: number, z: number, radius: number) => void,
  ): void {
    let slot = this.circles.find((c) => !c.active);
    if (!slot) slot = this.circles[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.radius = radius;
    slot.age = 0;
    slot.duration = Math.max(0.15, durationSec);
    slot.onImpact = onImpact;
    slot.mat.uniforms.uColor.value.setHex(colorHex);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mesh.position.set(x, 0.085, z);
    slot.mesh.scale.set(radius, 1, radius);
    slot.mesh.visible = true;
  }

  public spawnCorridorTelegraph(
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    width: number,
    length: number,
    durationSec: number,
    colorHex: number,
    onImpact?: (
      ox: number,
      oz: number,
      dx: number,
      dz: number,
      width: number,
      length: number,
    ) => void,
  ): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    let slot = this.corridors.find((c) => !c.active);
    if (!slot) slot = this.corridors[0];
    slot.active = true;
    slot.originX = originX;
    slot.originZ = originZ;
    slot.dirX = nx;
    slot.dirZ = nz;
    slot.width = width;
    slot.length = length;
    slot.age = 0;
    slot.duration = Math.max(0.15, durationSec);
    slot.onImpact = onImpact;
    slot.mat.uniforms.uColor.value.setHex(colorHex);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mesh.position.set(originX, 0.09, originZ);
    slot.mesh.rotation.y = Math.atan2(nx, nz);
    slot.mesh.scale.set(width, 1, length);
    slot.mesh.visible = true;
  }

  public spawnEnergyRing(
    x: number,
    z: number,
    maxRadius: number,
    speed: number,
    damage: number,
    colorHex: number,
    bandThickness = 1.25,
  ): void {
    let slot = this.rings.find((r) => !r.active);
    if (!slot) slot = this.rings[0];
    slot.id = this.nextRingId++;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.currentRadius = 0.8;
    slot.maxRadius = maxRadius;
    slot.speed = speed;
    slot.bandThickness = bandThickness;
    slot.damage = damage;
    slot.hitPlayer = false;
    slot.evadedPlayer = false;
    slot.mat.uniforms.uColor.value.setHex(colorHex);
    slot.mat.uniforms.uFade.value = 1.0;
    slot.mesh.position.set(x, 0.14, z);
    slot.mesh.scale.set(0.8, 1, 0.8);
    slot.mesh.visible = true;
  }

  public setLaserBeam(
    index: number,
    active: boolean,
    originX = 0,
    originY = 1.4,
    originZ = 0,
    dirX = 0,
    dirZ = 1,
    length = 20,
    colorHex = 0xff2e4c,
    widthScale = 1.0,
    isPreview = false,
  ): void {
    const beam = this.lasers[index];
    if (!beam) return;
    beam.active = active;
    beam.group.visible = active;
    beam.impactMesh.visible = active && !isPreview;
    if (!active) return;

    const norm = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / norm;
    const nz = dirZ / norm;
    beam.originX = originX;
    beam.originY = originY;
    beam.originZ = originZ;
    beam.dirX = nx;
    beam.dirZ = nz;
    beam.length = length;
    beam.width = 0.72 * widthScale;

    beam.group.position.set(originX, originY, originZ);
    beam.group.rotation.y = Math.atan2(nx, nz);

    const w = isPreview ? 0.22 * widthScale : widthScale;
    beam.coreMesh.scale.set(w, w, length);
    beam.sheathMesh.scale.set(w * 1.25, w * 1.25, length);
    beam.sheathMat.color.setHex(colorHex);
    beam.sheathMat.opacity = isPreview ? 0.25 : 0.48;

    beam.impactMat.color.setHex(colorHex);
    beam.impactMesh.position.set(originX + nx * length, Math.max(0.25, originY * 0.35), originZ + nz * length);
    const pulse = 0.85 + Math.sin(performance.now() * 0.025) * 0.25;
    beam.impactMesh.scale.setScalar(pulse * widthScale);
  }

  public hideAllLasers(): void {
    for (let i = 0; i < this.lasers.length; i++) {
      this.setLaserBeam(i, false);
    }
  }

  public spawnWreckageBurst(x: number, y: number, z: number, count = 14): void {
    let spawned = 0;
    for (let i = 0; i < this.debris.length && spawned < count; i++) {
      const d = this.debris[i];
      if (d.active) continue;
      d.active = true;
      d.age = 0;
      d.maxAge = 1.6 + Math.random() * 1.0;
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 8.5;
      d.vx = Math.cos(ang) * spd;
      d.vy = 5.5 + Math.random() * 6.5;
      d.vz = Math.sin(ang) * spd;
      d.rx = (Math.random() - 0.5) * 10;
      d.ry = (Math.random() - 0.5) * 10;
      d.mesh.position.set(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 1.4, z + (Math.random() - 0.5) * 1.4);
      d.mesh.scale.setScalar(0.75 + Math.random() * 1.15);
      d.mesh.visible = true;
      spawned++;
    }
  }

  public getActiveRings(): readonly ActiveEnergyRing[] {
    return this.rings;
  }

  public getActiveLasers(): readonly ActiveLaserBeam[] {
    return this.lasers;
  }

  public update(dt: number, elapsedTime: number): void {
    // 1. Circle telegraphs
    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i];
      if (!c.active) continue;
      c.age += dt;
      const progress = Math.min(1, c.age / c.duration);
      c.mat.uniforms.uProgress.value = progress;
      c.mat.uniforms.uTime.value = elapsedTime;
      if (c.age >= c.duration) {
        c.active = false;
        c.mesh.visible = false;
        const cb = c.onImpact;
        c.onImpact = undefined;
        cb?.(c.x, c.z, c.radius);
      }
    }

    // 2. Corridor telegraphs
    for (let i = 0; i < this.corridors.length; i++) {
      const c = this.corridors[i];
      if (!c.active) continue;
      c.age += dt;
      const progress = Math.min(1, c.age / c.duration);
      c.mat.uniforms.uProgress.value = progress;
      c.mat.uniforms.uTime.value = elapsedTime;
      if (c.age >= c.duration) {
        c.active = false;
        c.mesh.visible = false;
        const cb = c.onImpact;
        c.onImpact = undefined;
        cb?.(c.originX, c.originZ, c.dirX, c.dirZ, c.width, c.length);
      }
    }

    // 3. Expanding Energy Rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.currentRadius += r.speed * dt;
      const frac = r.currentRadius / r.maxRadius;
      if (frac >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.set(r.currentRadius, 1, r.currentRadius);
      r.mat.uniforms.uThickness.value = Math.min(
        0.45,
        r.bandThickness / Math.max(1.2, r.currentRadius),
      );
      r.mat.uniforms.uFade.value = frac > 0.78 ? (1 - frac) / 0.22 : 1.0;
    }

    // 4. Wreckage chunks
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 18 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y < 0.16) {
        d.mesh.position.y = 0.16;
        d.vy = Math.abs(d.vy) * 0.35;
        d.vx *= 0.7;
        d.vz *= 0.7;
      }
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      const fade = d.age > d.maxAge * 0.7 ? 1 - (d.age - d.maxAge * 0.7) / (d.maxAge * 0.3) : 1;
      d.mesh.scale.setScalar(Math.max(0.01, fade));
    }
  }

  public clearAll(): void {
    for (const c of this.circles) {
      c.active = false;
      c.mesh.visible = false;
      c.onImpact = undefined;
    }
    for (const c of this.corridors) {
      c.active = false;
      c.mesh.visible = false;
      c.onImpact = undefined;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.hideAllLasers();
    for (const d of this.debris) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.clearAll();
    this.group.parent?.remove(this.group);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
