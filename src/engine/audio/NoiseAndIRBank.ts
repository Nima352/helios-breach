import type { ReverbProfileId } from '../../types/audio';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * Pre-computed reusable noise buffers, 4 procedural Convolution Reverb IRs,
 * and soft-saturation WaveShaper curves. Zero allocations during combat.
 */
export class NoiseAndIRBank {
  public readonly whiteNoise: AudioBuffer;
  public readonly pinkNoise: AudioBuffer;
  public readonly brownNoise: AudioBuffer;
  public readonly reverbIRs: Record<ReverbProfileId, AudioBuffer>;
  public readonly softDriveCurve: Float32Array<ArrayBuffer>;
  public readonly harshDriveCurve: Float32Array<ArrayBuffer>;
  public readonly warmTapeCurve: Float32Array<ArrayBuffer>;

  constructor(ctx: AudioContext) {
    const sr = ctx.sampleRate;
    this.whiteNoise = this.buildWhiteNoise(ctx, sr * 3, 1337);
    this.pinkNoise = this.buildPinkNoise(ctx, sr * 3, 4242);
    this.brownNoise = this.buildBrownNoise(ctx, sr * 3, 9001);

    this.reverbIRs = {
      OPEN_RAIN_DECK: this.buildImpulseResponse(ctx, 0.65, 3.6, 0.48, 0.25, 1101),
      CRYO_VAULT_STEEL: this.buildImpulseResponse(ctx, 1.35, 2.7, 0.72, 0.55, 2202),
      OBSIDIAN_CATHEDRAL: this.buildImpulseResponse(ctx, 2.6, 2.05, 0.85, 0.42, 3303),
      QUARANTINE_CORRIDOR: this.buildImpulseResponse(ctx, 1.1, 3.1, 0.64, 0.62, 4404),
    };

    this.softDriveCurve = this.buildTanhCurve(2.2, 512);
    this.harshDriveCurve = this.buildTanhCurve(5.8, 512);
    this.warmTapeCurve = this.buildWarmCurve(512);
  }

  private buildWhiteNoise(ctx: AudioContext, length: number, seed: number): AudioBuffer {
    const rng = makeSeededRng(seed);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = rng() * 2 - 1;
    }
    return buffer;
  }

  private buildPinkNoise(ctx: AudioContext, length: number, seed: number): AudioBuffer {
    const rng = makeSeededRng(seed);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private buildBrownNoise(ctx: AudioContext, length: number, seed: number): AudioBuffer {
    const rng = makeSeededRng(seed);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = rng() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  private buildImpulseResponse(
    ctx: AudioContext,
    durationSec: number,
    decay: number,
    brightness: number,
    earlyReflectAmt: number,
    seed: number,
  ): AudioBuffer {
    const rng = makeSeededRng(seed);
    const length = Math.max(128, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const rawL = (rng() * 2 - 1) * env;
      const rawR = (rng() * 2 - 1) * env;
      const alpha = 0.12 + brightness * (1 - t * 0.65) * 0.68;
      lpL += (rawL - lpL) * alpha;
      lpR += (rawR - lpR) * alpha;
      left[i] = lpL * 0.68;
      right[i] = lpR * 0.68;
    }

    // Add sparse early reflections for architectural depth
    const taps = [0.008, 0.014, 0.021, 0.031, 0.043, 0.059];
    for (let k = 0; k < taps.length; k++) {
      const idx = Math.min(length - 1, Math.floor(taps[k] * ctx.sampleRate));
      const gain = earlyReflectAmt * Math.pow(0.76, k);
      if (k % 2 === 0) {
        left[idx] += gain;
        right[idx] += gain * 0.52;
      } else {
        right[idx] += gain;
        left[idx] += gain * 0.52;
      }
    }

    return buffer;
  }

  private buildTanhCurve(drive: number, samples: number): Float32Array<ArrayBuffer> {
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private buildWarmCurve(samples: number): Float32Array<ArrayBuffer> {
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = x / (1 + Math.abs(x) * 0.72);
    }
    return curve;
  }
}
