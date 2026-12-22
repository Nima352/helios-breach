import type { LootDropKind, Rarity, RPGAudioHooks, SkillNodeId } from '../../types/rpg';

export const NOOP_RPG_AUDIO_HOOKS: RPGAudioHooks = {
  onLootDrop: (_r: Rarity, _k: LootDropKind) => {},
  onLootPickup: (_r: Rarity, _k: LootDropKind) => {},
  onLevelUp: (_lvl: number) => {},
  onSkillUnlock: (_id: SkillNodeId) => {},
  onTurretDeploy: () => {},
  onTurretFire: (_arc: boolean) => {},
  onForgeUpgrade: (_rank: number) => {},
  onScrap: () => {},
  onSolarBreach: () => {},
  onAetherWave: () => {},
  onCryoNova: () => {},
};
