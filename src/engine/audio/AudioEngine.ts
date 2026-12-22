import * as THREE from 'three';
import type {
  AudioFrameDSPContext,
  AudioSettings,
  AudioTelemetrySnapshot,
  MusicBiomeTheme,
  MusicIntensityState,
  ReverbProfileId,
  SpatialSoundOptions,
} from '../../types/audio';
import {
  DEFAULT_AUDIO_SETTINGS,
  MAX_AUDIO_VOICES,
  VoiceBudgetManager,
  computeBulletTimeCutoffHz,
  gainToDb,
  loadAudioSettings,
  sanitizeAudioSettings,
  saveAudioSettings,
} from './AudioMath';
import { NoiseAndIRBank } from './NoiseAndIRBank';

interface ActiveVoiceEntry {
  stop: () => void;
}

/**
 * Core Studio Web Audio API mastering engine:
 * Sub-Mix Buses (SFX / Music / Ambience / UI) -> Time-Scale & Low-HP DSP Filter ->
 * Hard-Knee Safety Limiter (-1.5 dBFS) -> MasterGain -> AnalyserNode -> Destination.
 * Includes HRTF 3D spatialization, 4-profile convolution reverb send, voice budget cap,
 * per-sound cooldown throttling, and real-time DSP (Bullet-Time, Low-HP heartbeat, Hit-Stop).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private bank: NoiseAndIRBank | null = null;
  private unavailable = false;

  // Mastering graph
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private nightComp: DynamicsCompressorNode | null = null;
  private globalFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(256 * 4));

  // State
  private settings: AudioSettings;
  private voiceBudget = new VoiceBudgetManager(MAX_AUDIO_VOICES);
  private activeVoices = new Map<number, ActiveVoiceEntry>();
  private activeReverb: ReverbProfileId = 'OPEN_RAIN_DECK';
  private reverbWetTarget = 0.24;
  private currentTheme: MusicBiomeTheme = 'menu';
  private musicIntensity: MusicIntensityState = 'ambient';
  private currentBpm = 68;
  private peakDb = -60;
  private peakHold = 0;

  // DSP trackers
  private heartbeatAccum = 0;
  private bulletTimeTestTimer = 0;
  private pausedMuffle = false;
  private lastLowHpDuck = 1;
  private listenerPos = new THREE.Vector3(0, 1.4, 0);
  private listenerFwd = new THREE.Vector3(0, 0, -1);
  private listenerUp = new THREE.Vector3(0, 1, 0);
  private tmpVec = new THREE.Vector3();
  private onUnlockCallbacks: Array<() => void> = [];
  private disposed = false;

  constructor(initialSettings?: Partial<AudioSettings>) {
    this.settings = initialSettings
      ? sanitizeAudioSettings({ ...DEFAULT_AUDIO_SETTINGS, ...initialSettings })
      : loadAudioSettings();
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = sanitizeAudioSettings({ ...this.settings, ...partial });
    saveAudioSettings(this.settings);
    this.applyBusVolumes();
    return this.getSettings();
  }

  public toggleMute(): boolean {
    this.updateSettings({ muted: !this.settings.muted });
    return this.settings.muted;
  }

  public isMuted(): boolean {
    return this.settings.muted;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getBank(): NoiseAndIRBank | null {
    return this.bank;
  }

  public getBus(name: 'sfx' | 'music' | 'ambience' | 'ui'): GainNode | null {
    switch (name) {
      case 'sfx':
        return this.sfxBus;
      case 'music':
        return this.musicBus;
      case 'ambience':
        return this.ambienceBus;
      case 'ui':
        return this.uiBus;
    }
  }

  public getReverbSend(): GainNode | null {
    return this.reverbSend;
  }

  public onUnlocked(cb: () => void): void {
    this.onUnlockCallbacks.push(cb);
    if (this.ctx && this.ctx.state === 'running') {
      try {
        cb();
      } catch {
        // Ignore callback failure
      }
    }
  }

  public setMusicTelemetry(theme: MusicBiomeTheme, intensity: MusicIntensityState, bpm: number): void {
    this.currentTheme = theme;
    this.musicIntensity = intensity;
    this.currentBpm = bpm;
  }

  public setReverbProfile(profile: ReverbProfileId, wetAmount = 0.28): void {
    this.activeReverb = profile;
    this.reverbWetTarget = Math.max(0.05, Math.min(0.65, wetAmount));
    if (!this.ctx || !this.bank || !this.reverbConvolver || !this.reverbWet) return;
    try {
      this.reverbConvolver.buffer = this.bank.reverbIRs[profile];
      this.reverbWet.gain.setTargetAtTime(this.reverbWetTarget, this.ctx.currentTime, 0.22);
    } catch {
      // Safe fallback in headless environments
    }
  }

  public setPausedMuffle(paused: boolean): void {
    this.pausedMuffle = paused;
  }

  public triggerBulletTimeSweep(durationSec = 1.9): void {
    this.unlock();
    this.bulletTimeTestTimer = Math.max(this.bulletTimeTestTimer, durationSec);
    // Low sub-bass drop announcing dilation sweep
    this.playSubThump(92, 34, 0.45, 0.24, 'ui');
  }

  public ensureReady(): AudioContext | null {
    if (this.disposed || this.unavailable) return null;
    if (this.ctx) return this.ctx;
    try {
      const Ctor =
        typeof window !== 'undefined'
          ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined;
      if (!Ctor) {
        this.unavailable = true;
        return null;
      }

      const ctx = new Ctor();
      this.ctx = ctx;
      this.bank = new NoiseAndIRBank(ctx);

      // Sub-mix buses
      this.sfxBus = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.ambienceBus = ctx.createGain();
      this.uiBus = ctx.createGain();

      // Global DSP filter (Bullet-Time & Pause/Armory warmth)
      this.globalFilter = ctx.createBiquadFilter();
      this.globalFilter.type = 'lowpass';
      this.globalFilter.frequency.value = 18500;
      this.globalFilter.Q.value = 0.85;

      // Dynamic Range / Night Mode compressor
      this.nightComp = ctx.createDynamicsCompressor();
      this.nightComp.threshold.value = -12;
      this.nightComp.knee.value = 24;
      this.nightComp.ratio.value = 1.5;
      this.nightComp.attack.value = 0.015;
      this.nightComp.release.value = 0.18;

      // Hard-knee safety limiter at -1.5 dBFS (prevents digital clipping)
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -1.5;
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.085;

      // Master gain + peak analyser
      this.masterGain = ctx.createGain();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyserBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

      // Convolution reverb send bus
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 1;
      this.reverbConvolver = ctx.createConvolver();
      this.reverbConvolver.buffer = this.bank.reverbIRs[this.activeReverb];
      this.reverbWet = ctx.createGain();
      this.reverbWet.gain.value = this.reverbWetTarget;

      // Wire graph
      this.sfxBus.connect(this.globalFilter);
      this.ambienceBus.connect(this.globalFilter);
      this.musicBus.connect(this.nightComp);
      this.uiBus.connect(this.nightComp);

      this.reverbSend.connect(this.reverbConvolver);
      this.reverbConvolver.connect(this.reverbWet);
      this.reverbWet.connect(this.globalFilter);

      this.globalFilter.connect(this.nightComp);
      this.nightComp.connect(this.limiter);
      this.limiter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(ctx.destination);

      this.applyBusVolumes();
      return ctx;
    } catch {
      this.unavailable = true;
      return null;
    }
  }

  public unlock(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.fireUnlockCallbacks();
        })
        .catch(() => {
          // Headless / autoplay policy block — silently remain suspended until gesture
        });
    } else if (ctx.state === 'running') {
      this.fireUnlockCallbacks();
    }
  }

  private fireUnlockCallbacks(): void {
    if (this.onUnlockCallbacks.length === 0) return;
    const cbs = this.onUnlockCallbacks.splice(0, this.onUnlockCallbacks.length);
    for (const cb of cbs) {
      try {
        cb();
      } catch {
        // Ignore individual listener errors
      }
    }
  }

  public applyBusVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxBus || !this.musicBus || !this.ambienceBus || !this.uiBus) {
      return;
    }
    const t = this.ctx.currentTime;
    const master = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxVolume * 0.92, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.settings.musicVolume * 0.65 * this.lastLowHpDuck, t, 0.06);
    this.ambienceBus.gain.setTargetAtTime(this.settings.ambienceVolume * 0.72 * this.lastLowHpDuck, t, 0.08);
    this.uiBus.gain.setTargetAtTime(this.settings.uiVolume * 0.85, t, 0.03);

    if (this.nightComp) {
      if (this.settings.dynamicRange === 'night') {
        this.nightComp.threshold.setTargetAtTime(-24, t, 0.08);
        this.nightComp.ratio.setTargetAtTime(4.5, t, 0.08);
        this.nightComp.knee.setTargetAtTime(18, t, 0.08);
      } else {
        this.nightComp.threshold.setTargetAtTime(-12, t, 0.08);
        this.nightComp.ratio.setTargetAtTime(1.5, t, 0.08);
        this.nightComp.knee.setTargetAtTime(24, t, 0.08);
      }
    }
  }

  public updateListener(camera: THREE.Camera | null, playerPos?: THREE.Vector3 | null): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (playerPos) {
      this.listenerPos.set(playerPos.x, playerPos.y + 1.4, playerPos.z);
    } else if (camera) {
      this.listenerPos.copy(camera.position);
    }

    if (camera) {
      camera.getWorldDirection(this.tmpVec);
      // Flatten slightly for crisp isometric L/R panning
      this.listenerFwd.set(this.tmpVec.x, this.tmpVec.y * 0.35, this.tmpVec.z);
      if (this.listenerFwd.lengthSq() < 0.001) {
        this.listenerFwd.set(0, 0, -1);
      } else {
        this.listenerFwd.normalize();
      }
      this.listenerUp.set(0, 1, 0);
    }

    const listener = this.ctx.listener;
    const t = this.ctx.currentTime;
    try {
      if (listener.positionX && listener.forwardX && listener.upX) {
        listener.positionX.setTargetAtTime(this.listenerPos.x, t, 0.025);
        listener.positionY.setTargetAtTime(this.listenerPos.y, t, 0.025);
        listener.positionZ.setTargetAtTime(this.listenerPos.z, t, 0.025);
        listener.forwardX.setTargetAtTime(this.listenerFwd.x, t, 0.025);
        listener.forwardY.setTargetAtTime(this.listenerFwd.y, t, 0.025);
        listener.forwardZ.setTargetAtTime(this.listenerFwd.z, t, 0.025);
        listener.upX.setTargetAtTime(this.listenerUp.x, t, 0.025);
        listener.upY.setTargetAtTime(this.listenerUp.y, t, 0.025);
        listener.upZ.setTargetAtTime(this.listenerUp.z, t, 0.025);
      } else if ('setPosition' in listener) {
        (listener as AudioListener).setPosition(this.listenerPos.x, this.listenerPos.y, this.listenerPos.z);
        (listener as AudioListener).setOrientation(
          this.listenerFwd.x,
          this.listenerFwd.y,
          this.listenerFwd.z,
          0,
          1,
          0,
        );
      }
    } catch {
      // Ignore rare browser listener quirk
    }
  }

  public getListenerPosition(): THREE.Vector3 {
    return this.listenerPos;
  }

  public getListenerForward(): THREE.Vector3 {
    return this.listenerFwd;
  }

  /**
   * Updates Bullet-Time filter sweep, Pause/Bastion warm LPF, Low-HP ducking & heartbeat pulse,
   * and live peak dBFS analyser readout.
   */
  public updateFrameDSP(dt: number, dsp: AudioFrameDSPContext): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    if (this.bulletTimeTestTimer > 0) {
      this.bulletTimeTestTimer = Math.max(0, this.bulletTimeTestTimer - safeDt);
    }

    if (!this.ctx || !this.globalFilter) {
      this.peakDb = -60;
      return;
    }

    const effectiveTimeScale =
      this.bulletTimeTestTimer > 0 ? Math.min(dsp.timeScale, 0.28) : dsp.timeScale;
    const isMuffled = dsp.paused || dsp.inArmory || this.pausedMuffle;
    const targetCutoff = computeBulletTimeCutoffHz(effectiveTimeScale, isMuffled);
    this.globalFilter.frequency.setTargetAtTime(targetCutoff, this.ctx.currentTime, 0.055);
    this.globalFilter.Q.setTargetAtTime(effectiveTimeScale < 0.85 ? 2.2 : 0.85, this.ctx.currentTime, 0.06);

    // Low-HP tension duck + ~92 BPM sub-bass heartbeat pulse
    const lowHp = !dsp.isMainMenu && !isMuffled && dsp.playerHpRatio > 0 && dsp.playerHpRatio < 0.3;
    const desiredDuck = lowHp ? 0.62 : 1;
    if (Math.abs(desiredDuck - this.lastLowHpDuck) > 0.02) {
      this.lastLowHpDuck = desiredDuck;
      this.applyBusVolumes();
    }

    if (lowHp && this.ctx.state === 'running' && !this.settings.muted) {
      const interval = 60 / 92; // ~0.652s
      this.heartbeatAccum += safeDt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum -= interval;
        const severity = Math.max(0.25, 1 - dsp.playerHpRatio / 0.3);
        this.playSubThump(62, 34, 0.14, 0.18 * severity, 'sfx');
        const t = this.ctx.currentTime;
        this.scheduleHeartbeatEcho(t + 0.17, 0.11 * severity);
      }
    } else {
      this.heartbeatAccum = 0;
    }

    // Live peak level readout
    if (this.analyser && this.ctx.state === 'running') {
      this.analyser.getFloatTimeDomainData(this.analyserBuf);
      let maxSample = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        const a = Math.abs(this.analyserBuf[i]);
        if (a > maxSample) maxSample = a;
      }
      this.peakHold = Math.max(maxSample, this.peakHold * Math.pow(0.25, safeDt));
      this.peakDb = gainToDb(this.peakHold, -60);
    } else {
      this.peakHold *= 0.88;
      this.peakDb = gainToDb(this.peakHold, -60);
    }
  }

  private scheduleHeartbeatEcho(startTime: number, gainAmt: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const lease = this.acquireVoice(95, 'heartbeat', 40, 2);
    if (lease === null) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(52, startTime);
    osc.frequency.exponentialRampToValueAtTime(30, startTime + 0.11);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(gainAmt, startTime + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);
    osc.connect(g);
    g.connect(this.sfxBus);
    this.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Already stopped
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice(lease);
    };
    osc.start(startTime);
    osc.stop(startTime + 0.14);
  }

  public acquireVoice(
    durationMs: number,
    cooldownKey?: string,
    cooldownMs?: number,
    priority = 1,
  ): number | null {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { leaseId, evictedId } = this.voiceBudget.acquire(nowMs, durationMs, {
      key: cooldownKey,
      cooldownMs,
      priority,
    });
    if (evictedId !== null) {
      const victim = this.activeVoices.get(evictedId);
      this.activeVoices.delete(evictedId);
      victim?.stop();
    }
    return leaseId;
  }

  public registerVoiceStop(leaseId: number | null, stop: () => void): void {
    if (leaseId === null) return;
    this.activeVoices.set(leaseId, { stop });
  }

  public releaseVoice(leaseId: number | null): void {
    if (leaseId === null) return;
    this.activeVoices.delete(leaseId);
    this.voiceBudget.release(leaseId);
  }

  public connectOutput(
    source: AudioNode,
    options?: SpatialSoundOptions,
  ): { cleanup: () => void } {
    if (!this.ctx) return { cleanup: () => {} };
    const targetBus = this.getBus(options?.bus ?? 'sfx') ?? this.ctx.destination;
    const hasPos =
      options &&
      (options.x !== undefined || options.y !== undefined || options.z !== undefined);

    let panner: PannerNode | null = null;
    let sendGain: GainNode | null = null;

    if (hasPos) {
      panner = this.ctx.createPanner();
      panner.panningModel = this.settings.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = options?.refDistance ?? 3.8;
      panner.maxDistance = options?.maxDistance ?? 44;
      panner.rolloffFactor = options?.rolloffFactor ?? 1.15;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      const t = this.ctx.currentTime;
      const px = options.x ?? this.listenerPos.x;
      const py = options.y ?? this.listenerPos.y;
      const pz = options.z ?? this.listenerPos.z;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(px, t);
        panner.positionY.setValueAtTime(py, t);
        panner.positionZ.setValueAtTime(pz, t);
      } else {
        panner.setPosition(px, py, pz);
      }
      source.connect(panner);
      panner.connect(targetBus);
    } else {
      source.connect(targetBus);
    }

    const revAmt = options?.reverbSend ?? 0;
    if (revAmt > 0.01 && this.reverbSend) {
      sendGain = this.ctx.createGain();
      sendGain.gain.value = revAmt;
      (panner ?? source).connect(sendGain);
      sendGain.connect(this.reverbSend);
    }

    return {
      cleanup: () => {
        try {
          if (panner) panner.disconnect();
          if (sendGain) sendGain.disconnect();
        } catch {
          // Safe disconnect
        }
      },
    };
  }

  public createSpatialPanner(
    x: number,
    y: number,
    z: number,
    options?: Omit<SpatialSoundOptions, 'x' | 'y' | 'z'>,
  ): PannerNode | null {
    if (!this.ctx) return null;
    const p = this.ctx.createPanner();
    p.panningModel = this.settings.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = options?.refDistance ?? 4.0;
    p.maxDistance = options?.maxDistance ?? 48;
    p.rolloffFactor = options?.rolloffFactor ?? 1.1;
    const t = this.ctx.currentTime;
    if (p.positionX) {
      p.positionX.setValueAtTime(x, t);
      p.positionY.setValueAtTime(y, t);
      p.positionZ.setValueAtTime(z, t);
    } else {
      p.setPosition(x, y, z);
    }
    return p;
  }

  public playSubThump(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainAmt: number,
    bus: 'sfx' | 'ui' = 'sfx',
  ): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.settings.muted) return;
    const lease = this.acquireVoice(durationSec * 1000 + 25, `sub_${bus}`, 35, 3);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, freqEnd), t + durationSec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainAmt, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    osc.connect(g);
    g.connect(this.getBus(bus) ?? ctx.destination);
    this.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Already stopped
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + durationSec + 0.03);
  }

  /**
   * 360° spatial audio calibration beacon that orbits around Kael-04's listener position.
   */
  public playTest3DSweep(): void {
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const startSweep = () => {
      const t = ctx.currentTime;
      const duration = 2.4;
      const lease = this.acquireVoice(duration * 1000 + 100, 'test_3d_sweep', 200, 10);
      if (lease === null) return;

      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      const p = this.createSpatialPanner(
        this.listenerPos.x,
        this.listenerPos.y,
        this.listenerPos.z - 6,
        { refDistance: 2.2, maxDistance: 24, rolloffFactor: 1.0 },
      );
      if (!p) {
        this.releaseVoice(lease);
        return;
      }

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.linearRampToValueAtTime(660, t + duration * 0.5);
      osc.frequency.linearRampToValueAtTime(440, t + duration);

      lfo.type = 'sine';
      lfo.frequency.value = 6.5;
      lfoGain.gain.value = 38;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.12);
      g.gain.setValueAtTime(0.18, t + duration - 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      // Orbit 360° around listener
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const angle = u * Math.PI * 2;
        const ox = this.listenerPos.x + Math.sin(angle) * 5.5;
        const oz = this.listenerPos.z - Math.cos(angle) * 5.5;
        const at = t + u * duration;
        if (p.positionX) {
          p.positionX.linearRampToValueAtTime(ox, at);
          p.positionY.linearRampToValueAtTime(this.listenerPos.y + Math.sin(u * Math.PI * 2) * 0.7, at);
          p.positionZ.linearRampToValueAtTime(oz, at);
        }
      }

      osc.connect(g);
      g.connect(p);
      p.connect(this.uiBus ?? ctx.destination);
      if (this.reverbSend) {
        const send = ctx.createGain();
        send.gain.value = 0.28;
        p.connect(send);
        send.connect(this.reverbSend);
        osc.onended = () => {
          osc.disconnect();
          lfo.disconnect();
          lfoGain.disconnect();
          g.disconnect();
          p.disconnect();
          send.disconnect();
          this.releaseVoice(lease);
        };
      } else {
        osc.onended = () => {
          osc.disconnect();
          lfo.disconnect();
          lfoGain.disconnect();
          g.disconnect();
          p.disconnect();
          this.releaseVoice(lease);
        };
      }

      this.registerVoiceStop(lease, () => {
        try {
          osc.stop();
          lfo.stop();
        } catch {
          // Already stopped
        }
      });

      osc.start(t);
      lfo.start(t);
      osc.stop(t + duration + 0.05);
      lfo.stop(t + duration + 0.05);
    };

    if (ctx.state === 'running') {
      startSweep();
    } else {
      ctx
        .resume()
        .then(startSweep)
        .catch(() => {});
    }
  }

  public getTelemetrySnapshot(): AudioTelemetrySnapshot {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let contextState: AudioTelemetrySnapshot['contextState'] = 'uninitialized';
    if (this.unavailable) contextState = 'unavailable';
    else if (this.ctx) {
      contextState = this.ctx.state;
    }

    return {
      contextState,
      activeVoices: this.voiceBudget.getActiveCount(nowMs),
      maxVoices: this.voiceBudget.maxVoices,
      currentTheme: this.currentTheme,
      musicIntensity: this.musicIntensity,
      currentBpm: Math.round(this.currentBpm),
      peakDb: Number(this.peakDb.toFixed(1)),
      activeReverbProfile: this.activeReverb,
      spatialMode: this.settings.spatialMode,
      muted: this.settings.muted,
    };
  }

  public dispose(): void {
    this.disposed = true;
    for (const v of this.activeVoices.values()) {
      try {
        v.stop();
      } catch {
        // Ignore stop error
      }
    }
    this.activeVoices.clear();
    this.voiceBudget.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.bank = null;
  }
}
