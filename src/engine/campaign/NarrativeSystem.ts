import type { ActiveCommsState, CampaignAudioHooks, CommsLine } from '../../types/campaign';
import { COMMS_SCRIPTS } from './MissionRegistry';

interface QueuedLine {
  id: string;
  line: CommsLine;
}

/**
 * Queued Tactical Radio Comms Narrative System.
 * Drives non-intrusive upper-left story transmissions with typewriter reveal,
 * static glitch flags, audio radio chirps, and instant [X] skip.
 */
export class NarrativeSystem {
  private readonly queue: QueuedLine[] = [];
  private active: QueuedLine | null = null;
  private elapsed = 0;
  private seq = 1;
  private dirty = false;

  constructor(private readonly audioHooks?: Pick<CampaignAudioHooks, 'onRadioStatic'>) {}

  public triggerScript(scriptId: string, clearQueue = false): boolean {
    const lines = COMMS_SCRIPTS[scriptId];
    if (!lines || lines.length === 0) return false;
    if (clearQueue) {
      this.queue.length = 0;
      this.active = null;
      this.elapsed = 0;
    }
    for (let i = 0; i < lines.length; i++) {
      this.queue.push({ id: `${scriptId}_${this.seq++}`, line: lines[i] });
    }
    if (!this.active) {
      this.advanceQueue();
    }
    this.dirty = true;
    return true;
  }

  public enqueueLine(line: CommsLine): void {
    this.queue.push({ id: `custom_${this.seq++}`, line });
    if (!this.active) {
      this.advanceQueue();
    }
    this.dirty = true;
  }

  public skipCurrent(): boolean {
    if (!this.active) return false;
    this.advanceQueue();
    this.dirty = true;
    return true;
  }

  public clearAll(): void {
    this.queue.length = 0;
    this.active = null;
    this.elapsed = 0;
    this.dirty = true;
  }

  public isActive(): boolean {
    return this.active !== null;
  }

  public consumeDirty(): boolean {
    const was = this.dirty;
    this.dirty = false;
    return was;
  }

  private advanceQueue(): void {
    const next = this.queue.shift() ?? null;
    this.active = next;
    this.elapsed = 0;
    if (next) {
      this.audioHooks?.onRadioStatic(Boolean(next.line.glitch));
    }
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    if (this.elapsed >= this.active.line.durationSec) {
      this.advanceQueue();
      this.dirty = true;
    }
  }

  public getSnapshot(): ActiveCommsState | null {
    if (!this.active) return null;
    const { line, id } = this.active;
    const progress = Math.min(1, this.elapsed / Math.max(0.1, line.durationSec));
    // Crisp typewriter completes in first 45% of duration so text stays readable
    const revealRatio = Math.min(1, progress / 0.45);
    const charCount = Math.max(1, Math.ceil(line.text.length * revealRatio));
    return {
      id,
      speaker: line.speaker,
      speakerLabel: line.speakerLabel,
      speakerRole: line.speakerRole,
      accentHex: line.accentHex,
      fullText: line.text,
      revealedText: line.text.slice(0, charCount),
      progress,
      glitch: Boolean(line.glitch),
      queueRemaining: this.queue.length,
    };
  }
}
