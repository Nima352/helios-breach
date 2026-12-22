/**
 * Precision micro time-dilation controller for tactile combat weight.
 * Slows world simulation to `0.03x` for 25-65ms on Railgun pierces,
 * Plasma Blade finishers, Shotgun blasts, and Barrel/Grenade explosions
 * WITHOUT freezing camera shake, PostFX, or UI responsiveness.
 */
export class HitStopManager {
  private remainingSec = 0;
  private readonly dilationScale: number;

  constructor(dilationScale = 0.03) {
    this.dilationScale = dilationScale;
  }

  public trigger(durationSec: number): void {
    if (durationSec <= 0) return;
    // Cap maximum single freeze-frame to 85ms so gameplay stays crisp
    const clamped = Math.min(0.085, durationSec);
    if (clamped > this.remainingSec) {
      this.remainingSec = clamped;
    }
  }

  public isActive(): boolean {
    return this.remainingSec > 0;
  }

  public getRemainingSec(): number {
    return this.remainingSec;
  }

  /**
   * Advances hit-stop timer in real unscaled seconds and returns the
   * effective simulation time-scale (`0.03` while active, `1.0` otherwise).
   */
  public step(rawDt: number): number {
    if (this.remainingSec <= 0) return 1.0;
    this.remainingSec = Math.max(0, this.remainingSec - rawDt);
    return this.dilationScale;
  }

  public reset(): void {
    this.remainingSec = 0;
  }
}

export interface DpsSample {
  timeMs: number;
  amount: number;
}

/**
 * Pure rolling 3-second DPS tracker for the ballistic calibration range.
 */
export class RollingDpsTracker {
  private readonly windowMs: number;
  private readonly samples: DpsSample[] = [];

  constructor(windowMs = 3000) {
    this.windowMs = windowMs;
  }

  public record(amount: number, nowMs: number): void {
    if (amount <= 0) return;
    this.samples.push({ timeMs: nowMs, amount });
    this.prune(nowMs);
  }

  public getDps(nowMs: number): number {
    this.prune(nowMs);
    if (this.samples.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.samples.length; i++) {
      sum += this.samples[i].amount;
    }
    return Math.round(sum / (this.windowMs / 1000));
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].timeMs < cutoff) {
      this.samples.shift();
    }
  }

  public clear(): void {
    this.samples.length = 0;
  }
}
