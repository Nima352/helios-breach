import type { OverlordItemId } from '../../types/bosses';
import type { WeaponId } from '../../types/combat';
import type { AudioEngine } from './AudioEngine';
import { jitterRatio } from './AudioMath';

const LOCK_PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

/**
 * Layered procedural SFX for all 6 weapons, continuous Railgun charge pitch,
 * wet puddle Tesla arc whip-crack, Plasma Blade 3-hit combo & parry chime,
 * ascending pentatonic Micro-Pod lock-ons, 3D shell casing bounce foley,
 * Active Reload mechanics, Grenades, and 4 Overlord mythic signatures.
 */
export class WeaponSFX {
  private engine: AudioEngine;
  private railChargeOsc: OscillatorNode | null = null;
  private railChargeGain: GainNode | null = null;
  private railChargeFilter: BiquadFilterNode | null = null;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  public setRailgunCharge(ratio: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted() || ratio <= 0.02) {
      if (this.railChargeGain && ctx) {
        this.railChargeGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      }
      if (ratio <= 0.01) this.stopRailgunCharge();
      return;
    }

    if (!this.railChargeOsc || !this.railChargeGain || !this.railChargeFilter) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 180;
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 3.5;
      g.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.engine.getBus('sfx') ?? ctx.destination);
      osc.start();
      this.railChargeOsc = osc;
      this.railChargeFilter = filter;
      this.railChargeGain = g;
    }

    const r = Math.max(0, Math.min(1, ratio));
    const t = ctx.currentTime;
    const freq = 180 + Math.pow(r, 1.35) * 1470;
    this.railChargeOsc.frequency.setTargetAtTime(freq, t, 0.03);
    this.railChargeFilter.frequency.setTargetAtTime(freq * 1.6, t, 0.03);
    this.railChargeGain.gain.setTargetAtTime(0.02 + r * 0.085, t, 0.03);
  }

  public stopRailgunCharge(): void {
    if (this.railChargeOsc) {
      try {
        this.railChargeOsc.stop();
        this.railChargeOsc.disconnect();
      } catch {
        // Already stopped
      }
      this.railChargeOsc = null;
    }
    if (this.railChargeFilter) {
      try {
        this.railChargeFilter.disconnect();
      } catch {
        // Ignore
      }
      this.railChargeFilter = null;
    }
    if (this.railChargeGain) {
      try {
        this.railChargeGain.disconnect();
      } catch {
        // Ignore
      }
      this.railChargeGain = null;
    }
  }

  public playWeaponFire(
    weaponId: WeaponId,
    options?: {
      chargeRatio?: number;
      comboStep?: number;
      overlordId?: OverlordItemId | null;
      wetChain?: boolean;
      x?: number;
      y?: number;
      z?: number;
    },
  ): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running' || this.engine.isMuted()) return;

    switch (weaponId) {
      case 'carbine':
        this.playCarbine(ctx, options);
        break;
      case 'shotgun':
        this.playShotgun(ctx, options);
        break;
      case 'railgun':
        this.stopRailgunCharge();
        this.playRailgun(ctx, options?.chargeRatio ?? 1, options);
        break;
      case 'arc_smg':
        this.playArcSmg(ctx, Boolean(options?.wetChain), options);
        break;
      case 'plasma_blade':
        this.playPlasmaBlade(ctx, options?.comboStep ?? 1, options);
        break;
      case 'micro_pod':
        this.playMicroPodLaunch(ctx, options);
        break;
    }

    if (options?.overlordId) {
      this.playOverlordSignature(options.overlordId, options.x, options.y, options.z);
    }
  }

  private playCarbine(ctx: AudioContext, pos?: { x?: number; y?: number; z?: number }): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(170, 'w_carbine', 45, 4);
    if (lease === null) return;
    const t = ctx.currentTime;
    const j = jitterRatio(0.08);

    const mix = ctx.createGain();
    mix.gain.value = 1;
    const out = this.engine.connectOutput(mix, { ...pos, reverbSend: 0.16, bus: 'sfx' });

    // Punch body
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195 * j, t);
    osc.frequency.exponentialRampToValueAtTime(48 * j, t + 0.085);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.18, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
    osc.connect(og);
    og.connect(mix);

    // Ballistic crack noise
    const noise = ctx.createBufferSource();
    noise.buffer = bank.whiteNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1950 * j, t);
    bp.frequency.exponentialRampToValueAtTime(620, t + 0.075);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.22, t + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
        noise.stop();
      } catch {
        // Already stopped
      }
    });
    noise.onended = () => {
      osc.disconnect();
      og.disconnect();
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    noise.start(t, Math.random() * 1.5, 0.12);
    osc.stop(t + 0.11);
  }

  private playShotgun(ctx: AudioContext, pos?: { x?: number; y?: number; z?: number }): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(460, 'w_shotgun', 80, 5);
    if (lease === null) return;
    const t = ctx.currentTime;
    const j = jitterRatio(0.07);

    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { ...pos, reverbSend: 0.28, bus: 'sfx' });

    // Heavy low boom
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 * j, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.22);
    og.gain.setValueAtTime(0.32, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(og);
    og.connect(mix);

    // Thermal incendiary crackle
    const noise = ctx.createBufferSource();
    noise.buffer = bank.pinkNoise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3600 * j, t);
    lp.frequency.exponentialRampToValueAtTime(480, t + 0.28);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.34, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(mix);

    // Pump-action "chk-chk" foley tail
    const chk = ctx.createBufferSource();
    chk.buffer = bank.whiteNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, t + 0.24);
    bp.frequency.linearRampToValueAtTime(1350, t + 0.36);
    bp.Q.value = 3.2;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.setValueAtTime(0.0001, t + 0.23);
    cg.gain.linearRampToValueAtTime(0.11, t + 0.25);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.295);
    cg.gain.setValueAtTime(0.0001, t + 0.32);
    cg.gain.linearRampToValueAtTime(0.12, t + 0.34);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.39);
    chk.connect(bp);
    bp.connect(cg);
    cg.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
        noise.stop();
        chk.stop();
      } catch {
        // Already stopped
      }
    });
    chk.onended = () => {
      osc.disconnect();
      og.disconnect();
      noise.disconnect();
      lp.disconnect();
      ng.disconnect();
      chk.disconnect();
      bp.disconnect();
      cg.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.26);
    noise.start(t, Math.random() * 1.2, 0.32);
    chk.start(t, Math.random() * 1.2, 0.41);
  }

  private playRailgun(
    ctx: AudioContext,
    chargeRatio: number,
    pos?: { x?: number; y?: number; z?: number },
  ): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(620, 'w_railgun', 65, 7);
    if (lease === null) return;
    const t = ctx.currentTime;
    const power = 0.65 + Math.max(0, Math.min(1, chargeRatio)) * 0.55;

    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { ...pos, reverbSend: 0.42, bus: 'sfx' });

    // Sonic whip crack
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400 * power, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.38);
    og.gain.setValueAtTime(0.24 * power, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    osc.connect(og);
    og.connect(mix);

    // Sub-bass pressure drop
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.48);
    sg.gain.setValueAtTime(0.32 * power, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    sub.connect(sg);
    sg.connect(mix);

    // Cryo crack hiss
    const noise = ctx.createBufferSource();
    noise.buffer = bank.whiteNoise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22 * power, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
        sub.stop();
        noise.stop();
      } catch {
        // Already stopped
      }
    });
    sub.onended = () => {
      osc.disconnect();
      og.disconnect();
      sub.disconnect();
      sg.disconnect();
      noise.disconnect();
      hp.disconnect();
      ng.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.44);
    sub.start(t);
    sub.stop(t + 0.54);
    noise.start(t, Math.random() * 1.3, 0.26);
  }

  private playArcSmg(
    ctx: AudioContext,
    wetChain: boolean,
    pos?: { x?: number; y?: number; z?: number },
  ): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(180, 'w_arc', 38, 4);
    if (lease === null) return;
    const t = ctx.currentTime;
    const j = jitterRatio(0.11);

    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, {
      ...pos,
      reverbSend: wetChain ? 0.34 : 0.14,
      bus: 'sfx',
    });

    // FM electric snap
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const cg = ctx.createGain();
    carrier.type = 'square';
    carrier.frequency.setValueAtTime((wetChain ? 980 : 640) * j, t);
    carrier.frequency.exponentialRampToValueAtTime(160 * j, t + 0.08);
    mod.type = 'sawtooth';
    mod.frequency.setValueAtTime((wetChain ? 290 : 180) * j, t);
    modGain.gain.setValueAtTime(wetChain ? 420 : 210, t);
    cg.gain.setValueAtTime(0.14, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + (wetChain ? 0.15 : 0.095));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(cg);
    cg.connect(mix);

    // Whip-crack hiss when arcing through wet puddles
    let noise: AudioBufferSourceNode | null = null;
    let bp: BiquadFilterNode | null = null;
    let ng: GainNode | null = null;
    if (wetChain) {
      noise = ctx.createBufferSource();
      noise.buffer = bank.whiteNoise;
      bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4200 * j, t);
      bp.frequency.exponentialRampToValueAtTime(1400, t + 0.12);
      bp.Q.value = 2.6;
      ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(mix);
      noise.start(t, Math.random() * 1.1, 0.14);
    }

    this.engine.registerVoiceStop(lease, () => {
      try {
        carrier.stop();
        mod.stop();
        noise?.stop();
      } catch {
        // Already stopped
      }
    });
    carrier.onended = () => {
      carrier.disconnect();
      mod.disconnect();
      modGain.disconnect();
      cg.disconnect();
      noise?.disconnect();
      bp?.disconnect();
      ng?.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    carrier.start(t);
    mod.start(t);
    carrier.stop(t + 0.16);
    mod.stop(t + 0.16);
  }

  public playArcWetWhip(x?: number, y?: number, z?: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    this.playArcSmg(ctx, true, { x, y, z });
  }

  private playPlasmaBlade(
    ctx: AudioContext,
    comboStep: number,
    pos?: { x?: number; y?: number; z?: number },
  ): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(290, 'w_blade', 60, 6);
    if (lease === null) return;
    const t = ctx.currentTime;
    const step = Math.max(1, Math.min(3, comboStep));
    const baseFreq = step === 1 ? 260 : step === 2 ? 330 : 420;

    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { ...pos, reverbSend: 0.25, bus: 'sfx' });

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq * 1.4, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, t + 0.18 + step * 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22 + step * 0.03);
    osc.connect(g);
    g.connect(mix);

    // Whoosh noise sweep
    const noise = ctx.createBufferSource();
    noise.buffer = bank.pinkNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340 + step * 180, t);
    bp.frequency.exponentialRampToValueAtTime(1900 + step * 350, t + 0.09);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.24);
    bp.Q.value = 1.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
        noise.stop();
      } catch {
        // Already stopped
      }
    });
    noise.onended = () => {
      osc.disconnect();
      g.disconnect();
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.26);
    noise.start(t, Math.random() * 1.1, 0.27);
  }

  public playParryDeflect(x?: number, y?: number, z?: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(420, 'parry', 50, 9);
    if (lease === null) return;
    const t = ctx.currentTime;
    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { x, y, z, reverbSend: 0.45, bus: 'sfx' });

    const freqs = [1180, 1770, 2655];
    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = idx === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.03, t + 0.28);
      g.gain.setValueAtTime(0.14 / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g);
      g.connect(mix);
      o.start(t);
      o.stop(t + 0.36);
      oscs.push(o);
      gains.push(g);
    });

    this.engine.registerVoiceStop(lease, () => {
      oscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // Ignore
        }
      });
    });
    oscs[0].onended = () => {
      oscs.forEach((o) => o.disconnect());
      gains.forEach((g) => g.disconnect());
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
  }

  public playMicroPodLock(lockCount: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(140, 'pod_lock', 45, 5);
    if (lease === null) return;
    const t = ctx.currentTime;
    const idx = Math.max(0, Math.min(LOCK_PENTATONIC_HZ.length - 1, lockCount - 1));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(LOCK_PENTATONIC_HZ[idx], t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
    osc.connect(g);
    g.connect(this.engine.getBus('ui') ?? ctx.destination);
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.11);
  }

  private playMicroPodLaunch(ctx: AudioContext, pos?: { x?: number; y?: number; z?: number }): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(360, 'w_pod', 60, 6);
    if (lease === null) return;
    const t = ctx.currentTime;
    const j = jitterRatio(0.09);
    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { ...pos, reverbSend: 0.25, bus: 'sfx' });

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 * j, t);
    osc.frequency.exponentialRampToValueAtTime(52 * j, t + 0.16);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g);
    g.connect(mix);

    const noise = ctx.createBufferSource();
    noise.buffer = bank.pinkNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 * j, t);
    bp.frequency.exponentialRampToValueAtTime(580, t + 0.28);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
        noise.stop();
      } catch {
        // Ignore
      }
    });
    noise.onended = () => {
      osc.disconnect();
      g.disconnect();
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.2);
    noise.start(t, Math.random() * 1.2, 0.32);
  }

  public playShellBounce(x: number, y: number, z: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(90, 'shell_clink', 55, 1);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const base = 3900 * jitterRatio(0.14);
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.88, t + 0.04);
    g.gain.setValueAtTime(0.032, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
    const out = this.engine.connectOutput(g, { x, y, z, refDistance: 2.2, maxDistance: 16, reverbSend: 0.14 });
    osc.connect(g);
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playExplosion(
    kind: 'frag' | 'barrel' | 'singularity' | 'missile',
    x?: number,
    y?: number,
    z?: number,
  ): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.acquireOrNull(kind === 'singularity' ? 920 : 680, `exp_${kind}`, 50, 8);
    if (lease === null) return;
    const t = ctx.currentTime;
    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, {
      x,
      y,
      z,
      refDistance: 5.5,
      maxDistance: 52,
      reverbSend: 0.42,
      bus: 'sfx',
    });

    if (kind === 'singularity') {
      // Deep implosion vacuum pull -> resonant sub-collapse
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(42, t);
      osc.frequency.exponentialRampToValueAtTime(195, t + 0.42);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.78);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.82);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, t);
      lp.frequency.exponentialRampToValueAtTime(1800, t + 0.42);
      lp.frequency.exponentialRampToValueAtTime(140, t + 0.82);
      osc.connect(lp);
      lp.connect(g);
      g.connect(mix);
      osc.start(t);
      osc.stop(t + 0.85);
      this.engine.registerVoiceStop(lease, () => {
        try {
          osc.stop();
        } catch {
          // Ignore
        }
      });
      osc.onended = () => {
        osc.disconnect();
        lp.disconnect();
        g.disconnect();
        mix.disconnect();
        out.cleanup();
        this.engine.releaseVoice(lease);
      };
      return;
    }

    const scale = kind === 'missile' ? 0.72 : 1.0;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118 * jitterRatio(0.08), t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.48);
    sg.gain.setValueAtTime(0.36 * scale, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.54);
    sub.connect(sg);
    sg.connect(mix);

    const noise = ctx.createBufferSource();
    noise.buffer = bank.brownNoise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1850, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.58);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.38 * scale, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(mix);

    this.engine.registerVoiceStop(lease, () => {
      try {
        sub.stop();
        noise.stop();
      } catch {
        // Ignore
      }
    });
    noise.onended = () => {
      sub.disconnect();
      sg.disconnect();
      noise.disconnect();
      lp.disconnect();
      ng.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    sub.start(t);
    sub.stop(t + 0.56);
    noise.start(t, Math.random() * 0.8, 0.62);
  }

  public playReloadEvent(kind: 'start' | 'active_success' | 'active_fail' | 'complete'): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(280, `reload_${kind}`, 45, 5);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    if (kind === 'start') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    } else if (kind === 'active_success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.setValueAtTime(990, t + 0.055);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    } else if (kind === 'active_fail') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.linearRampToValueAtTime(115, t + 0.16);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.setValueAtTime(780, t + 0.045);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    }

    osc.connect(g);
    g.connect(this.engine.getBus('sfx') ?? ctx.destination);
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.26);
  }

  public playJetDash(isPerfectEvade = false): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(320, isPerfectEvade ? 'evade' : 'dash', 60, 6);
    if (lease === null) return;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = bank.pinkNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + 0.07);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.24);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.2, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.engine.getBus('sfx') ?? ctx.destination);

    let chime: OscillatorNode | null = null;
    let cg: GainNode | null = null;
    if (isPerfectEvade) {
      chime = ctx.createOscillator();
      cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(880, t);
      chime.frequency.exponentialRampToValueAtTime(1320, t + 0.16);
      cg.gain.setValueAtTime(0.14, t);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      chime.connect(cg);
      cg.connect(this.engine.getBus('ui') ?? ctx.destination);
      chime.start(t);
      chime.stop(t + 0.3);
    }

    this.engine.registerVoiceStop(lease, () => {
      try {
        noise.stop();
        chime?.stop();
      } catch {
        // Ignore
      }
    });
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
      chime?.disconnect();
      cg?.disconnect();
      this.engine.releaseVoice(lease);
    };
    noise.start(t, Math.random() * 1.1, 0.28);
  }

  public playOverlordSignature(id: OverlordItemId, x?: number, y?: number, z?: number): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(360, `overlord_${id}`, 90, 7);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const out = this.engine.connectOutput(g, { x, y, z, reverbSend: 0.35, bus: 'sfx' });

    if (id === 'solar_purge') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(740, t);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.26);
    } else if (id === 'voidreaver') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.3);
    } else if (id === 'singularity_edge') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.28);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, t);
      osc.frequency.exponentialRampToValueAtTime(1046.5, t + 0.22);
    }
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g);
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.34);
  }

  private acquireOrNull(
    durMs: number,
    key: string,
    cdMs: number,
    priority: number,
  ): number | null {
    return this.engine.acquireVoice(durMs, key, cdMs, priority);
  }

  public dispose(): void {
    this.stopRailgunCharge();
  }
}
