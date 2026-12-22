import type { EnemyArchetypeId } from '../../types/enemies';

export type EnemyAudioEventType =
  | 'telegraph'
  | 'enemy_attack'
  | 'parry'
  | 'evade'
  | 'elite_spawn'
  | 'brute_slam'
  | 'shield_overload'
  | 'enemy_death'
  | 'player_hit';

export interface EnemyAudioEvent {
  type: EnemyAudioEventType;
  archetypeId?: EnemyArchetypeId;
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export type EnemyAudioListener = (evt: EnemyAudioEvent) => void;

/**
 * Clean typed sound-event queue & callback bus designed for Phase 7 3D Spatial Audio HRTF.
 * Emits structured positional audio events immediately consumed by SoundFX today.
 */
export class EnemyAudioHooks {
  private readonly listeners = new Set<EnemyAudioListener>();
  private readonly recentEvents: EnemyAudioEvent[] = [];

  public subscribe(listener: EnemyAudioListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(evt: EnemyAudioEvent): void {
    this.recentEvents.push(evt);
    if (this.recentEvents.length > 32) {
      this.recentEvents.shift();
    }
    for (const fn of this.listeners) {
      fn(evt);
    }
  }

  public onTelegraph(archetypeId: EnemyArchetypeId, x: number, z: number, intensity = 1): void {
    this.emit({ type: 'telegraph', archetypeId, x, y: 1.2, z, intensity });
  }

  public onEnemyAttack(archetypeId: EnemyArchetypeId, x: number, z: number, intensity = 1): void {
    this.emit({ type: 'enemy_attack', archetypeId, x, y: 1.2, z, intensity });
  }

  public onParry(x: number, z: number): void {
    this.emit({ type: 'parry', x, y: 1.3, z, intensity: 1.2 });
  }

  public onEvade(x: number, z: number): void {
    this.emit({ type: 'evade', x, y: 1.0, z, intensity: 0.9 });
  }

  public onEliteSpawn(archetypeId: EnemyArchetypeId, x: number, z: number): void {
    this.emit({ type: 'elite_spawn', archetypeId, x, y: 1.6, z, intensity: 1.1 });
  }

  public onBruteSlam(x: number, z: number): void {
    this.emit({ type: 'brute_slam', archetypeId: 'APEX_BRUTE', x, y: 0.4, z, intensity: 1.5 });
  }

  public onShieldOverload(x: number, z: number): void {
    this.emit({ type: 'shield_overload', archetypeId: 'SHIELD_DRONE', x, y: 2.0, z, intensity: 1.2 });
  }

  public onEnemyDeath(archetypeId: EnemyArchetypeId, x: number, z: number, isElite: boolean): void {
    this.emit({ type: 'enemy_death', archetypeId, x, y: 1.1, z, intensity: isElite ? 1.3 : 1.0 });
  }

  public onPlayerHit(x: number, z: number, shieldAbsorbed: boolean): void {
    this.emit({ type: 'player_hit', x, y: 1.2, z, intensity: shieldAbsorbed ? 0.7 : 1.1 });
  }

  public clear(): void {
    this.listeners.clear();
    this.recentEvents.length = 0;
  }
}
