import React, { useState } from 'react';
import {
  X,
  Crosshair,
  Shield,
  Pause,
  Play,
  Trash2,
  RotateCcw,
  Skull,
  Sparkles,
} from 'lucide-react';
import type { ArenaMode, EliteAffixId, EnemyArchetypeId, WaveDirectorState } from '../types/enemies';
import type { MissionId } from '../types/campaign';
import type { BossId } from '../types/bosses';
import type { MusicBiomeTheme, MusicIntensityState } from '../types/audio';
import { ELITE_AFFIX_CATALOG, ELITE_AFFIX_ORDER } from '../engine/enemies/EnemyRegistry';

interface CombatLabDrawerProps {
  director: WaveDirectorState;
  onClose: () => void;
  onSetArenaMode: (mode: ArenaMode) => void;
  onSpawnEnemy: (
    archetypeId: EnemyArchetypeId,
    count: number,
    forceElite: boolean,
    affix: EliteAffixId | 'RANDOM',
  ) => void;
  onToggleAiPaused: () => void;
  onToggleGodMode: () => void;
  onClearEnemies: () => void;
  onResetArena: () => void;
  onGrantLevel: () => void;
  onGrantSkillPoints: () => void;
  onGrantResources: () => void;
  onDropLegendary: () => void;
  onDropModCrate: () => void;
  onResetSave: () => void;
  onUnlockAllMissions: () => void;
  onJumpToMission: (missionId: MissionId) => void;
  onCompleteObjective: () => void;
  onUnlockAllLogs: () => void;
  onFightBoss: (bossId: BossId) => void;
  onBossNextPhase: () => void;
  onBossInstantStagger: () => void;
  onBossLowHp: () => void;
  onOpenProtocolTerminal: () => void;
  onSetMusicOverride: (theme: MusicBiomeTheme | null, intensity: MusicIntensityState | null) => void;
  onTriggerHorrorStinger: (jumpScare?: boolean) => void;
  onTriggerLegendaryChime: () => void;
  onTriggerBulletTimeSweep: () => void;
  onPlayDropIntro: () => void;
  onJumpExtractionWave5: () => void;
  onLaunchBossRush: () => void;
  onUnlockSampleAchievement: () => void;
  onEnterPhotoMode: () => void;
}

const SPAWN_ACTIONS: Array<{
  archetypeId: EnemyArchetypeId;
  count: number;
  label: string;
  tag: string;
  accent: string;
}> = [
  { archetypeId: 'SWARM_HUSK', count: 5, label: 'SWARM HUSK ×5', tag: 'MELEE PACK', accent: '#ff2e4c' },
  { archetypeId: 'STALKER', count: 1, label: 'PHANTOM STALKER', tag: 'CLOAK FLANKER', accent: '#fb7185' },
  { archetypeId: 'ACID_SPITTER', count: 1, label: 'ACID SPITTER', tag: 'BIO-MORTAR', accent: '#84cc16' },
  { archetypeId: 'RIOT_MECH', count: 1, label: 'RIOT MECH', tag: 'SHIELD TANK', accent: '#ff7b00' },
  { archetypeId: 'SHIELD_DRONE', count: 1, label: 'SHIELD DRONE', tag: 'AEGIS TETHER', accent: '#00d4ff' },
  { archetypeId: 'APEX_BRUTE', count: 1, label: 'APEX BRUTE', tag: 'MINI-BOSS', accent: '#ff2e4c' },
];

export const CombatLabDrawer: React.FC<CombatLabDrawerProps> = ({
  director,
  onClose,
  onSetArenaMode,
  onSpawnEnemy,
  onToggleAiPaused,
  onToggleGodMode,
  onClearEnemies,
  onResetArena,
  onGrantLevel,
  onGrantSkillPoints,
  onGrantResources,
  onDropLegendary,
  onDropModCrate,
  onResetSave,
  onUnlockAllMissions,
  onJumpToMission,
  onCompleteObjective,
  onUnlockAllLogs,
  onFightBoss,
  onBossNextPhase,
  onBossInstantStagger,
  onBossLowHp,
  onOpenProtocolTerminal,
  onSetMusicOverride,
  onTriggerHorrorStinger,
  onTriggerLegendaryChime,
  onTriggerBulletTimeSweep,
  onPlayDropIntro,
  onJumpExtractionWave5,
  onLaunchBossRush,
  onUnlockSampleAchievement,
  onEnterPhotoMode,
}) => {
  const [forceElite, setForceElite] = useState(false);
  const [selectedAffix, setSelectedAffix] = useState<EliteAffixId | 'RANDOM'>('RANDOM');
  const [confirmResetSave, setConfirmResetSave] = useState(false);

  return (
    <aside
      data-testid="combat-lab-drawer"
      aria-label="Tactical Combat Lab Drawer"
      className="fixed top-24 right-6 z-30 w-[304px] max-h-[calc(100vh-305px)] overflow-y-auto bg-[#080c14]/94 border border-slate-700/90 shadow-2xl pointer-events-auto select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 bg-[#0c121e]">
        <div>
          <div className="font-mono text-[9px] tracking-[0.2em] text-[#ff8a24]">
            TACTICAL SANDBOX [B]
          </div>
          <div className="font-mono text-[11px] font-bold tracking-[0.14em] text-slate-100">
            COMBAT DIRECTOR LAB
          </div>
        </div>
        <button
          type="button"
          aria-label="Close Tactical Lab Drawer"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        {/* Arena Mode Toggle */}
        <div>
          <div className="font-mono text-[9px] tracking-[0.16em] text-slate-400 mb-1">
            SECTOR PROTOCOL
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="lab-mode-skirmish"
              onClick={() => onSetArenaMode('skirmish')}
              className={`px-2 py-1.5 border font-mono text-[10px] font-bold tracking-[0.12em] transition-colors cursor-pointer ${
                director.arenaMode === 'skirmish'
                  ? 'bg-[#ff6a00]/20 border-[#ff6a00] text-[#ff9a42]'
                  : 'bg-[#0b101b] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              SKIRMISH WAVES
            </button>
            <button
              type="button"
              data-testid="lab-mode-range"
              onClick={() => onSetArenaMode('range')}
              className={`px-2 py-1.5 border font-mono text-[10px] font-bold tracking-[0.12em] transition-colors cursor-pointer ${
                director.arenaMode === 'range'
                  ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff]'
                  : 'bg-[#0b101b] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              BALLISTIC RANGE
            </button>
          </div>
        </div>

        {/* Force Elite + Affix Selector */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-mono text-[9px] tracking-[0.16em] text-slate-400">
              ELITE MUTATION
            </span>
            <button
              type="button"
              role="switch"
              data-testid="lab-force-elite"
              aria-checked={forceElite}
              onClick={() => setForceElite((v) => !v)}
              className={`px-2 py-0.5 border font-mono text-[9px] font-bold tracking-[0.12em] flex items-center gap-1 transition-colors cursor-pointer ${
                forceElite
                  ? 'bg-[#ff2e4c]/20 border-[#ff2e4c] text-[#ff6b81]'
                  : 'bg-[#0b101b] border-slate-800 text-slate-400 hover:border-slate-600'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>FORCE ELITE: {forceElite ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <label className="block">
            <span className="sr-only">Elite Affix Selection</span>
            <select
              data-testid="lab-affix-select"
              value={selectedAffix}
              onChange={(e) => setSelectedAffix(e.target.value as EliteAffixId | 'RANDOM')}
              className="w-full bg-[#0b101b] border border-slate-700/80 px-2 py-1 font-mono text-[10px] text-slate-200 focus:outline-none focus:border-[#00e5ff] cursor-pointer"
            >
              <option value="RANDOM">AFFIX: RANDOM</option>
              {ELITE_AFFIX_ORDER.map((id) => (
                <option key={id} value={id}>
                  AFFIX: {ELITE_AFFIX_CATALOG[id].label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* One-Click Hostile Spawners */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-slate-400 mb-1.5">
            DEPLOY HOSTILE UNIT
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SPAWN_ACTIONS.map((item) => (
              <button
                key={item.archetypeId}
                type="button"
                data-testid={`lab-spawn-${item.archetypeId.toLowerCase()}`}
                onClick={() =>
                  onSpawnEnemy(item.archetypeId, item.count, forceElite, selectedAffix)
                }
                className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#141d2e] border border-slate-800 hover:border-slate-500 text-left transition-colors cursor-pointer"
              >
                <div className="font-mono text-[10px] font-bold text-slate-100 leading-tight">
                  {item.label}
                </div>
                <div
                  className="font-mono text-[8.5px] tracking-[0.12em] mt-0.5"
                  style={{ color: item.accent }}
                >
                  {item.tag}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Utility Toggles */}
        <div className="border-t border-slate-800/90 pt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="lab-toggle-ai"
            onClick={onToggleAiPaused}
            className={`px-2 py-1.5 border font-mono text-[10px] font-bold tracking-[0.1em] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              director.aiPaused
                ? 'bg-[#ff8a24]/20 border-[#ff8a24] text-[#ffaa4c]'
                : 'bg-[#0b101b] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            {director.aiPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{director.aiPaused ? 'AI PAUSED' : 'AI PAUSE'}</span>
          </button>

          <button
            type="button"
            data-testid="lab-toggle-god"
            onClick={onToggleGodMode}
            className={`px-2 py-1.5 border font-mono text-[10px] font-bold tracking-[0.1em] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              director.godMode
                ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff]'
                : 'bg-[#0b101b] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Shield className="w-3 h-3" />
            <span>{director.godMode ? 'GOD: ON' : 'GOD MODE'}</span>
          </button>

          <button
            type="button"
            data-testid="lab-clear-enemies"
            onClick={onClearEnemies}
            className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#1f1016] border border-slate-800 hover:border-[#ff2e4c]/70 text-slate-300 hover:text-[#ff6b81] font-mono text-[10px] font-bold tracking-[0.1em] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>CLEAR HOSTILES</span>
          </button>

          <button
            type="button"
            data-testid="lab-reset-arena"
            onClick={onResetArena}
            className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#152030] border border-slate-800 hover:border-[#ff8a24]/70 text-slate-300 hover:text-white font-mono text-[10px] font-bold tracking-[0.1em] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-[#ff8a24]" />
            <span>RESET DECK</span>
          </button>
        </div>

        {/* Phase 4 RPG Test Suite */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-[#ff9d00] mb-1.5">
            RPG &amp; LOOT TEST SUITE
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="lab-grant-level"
              onClick={onGrantLevel}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#19150b] border border-slate-800 hover:border-[#ff9d00] text-slate-200 font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              +1 LEVEL
            </button>
            <button
              type="button"
              data-testid="lab-grant-sp"
              onClick={onGrantSkillPoints}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#0d1d29] border border-slate-800 hover:border-[#00e5ff] text-[#00e5ff] font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              +5 SKILL PTS
            </button>
            <button
              type="button"
              data-testid="lab-grant-resources"
              onClick={onGrantResources}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#19150b] border border-slate-800 hover:border-[#ff9d00] text-[#ffbe55] font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              +2.5K CR &amp; CORES
            </button>
            <button
              type="button"
              data-testid="lab-drop-legendary"
              onClick={onDropLegendary}
              className="px-2 py-1.5 bg-[#1c1306] hover:bg-[#2b1d09] border border-[#ff9d00]/80 text-[#ff9d00] font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              DROP LEGENDARY
            </button>
            <button
              type="button"
              data-testid="lab-drop-mod"
              onClick={onDropModCrate}
              className="px-2 py-1.5 bg-[#160d24] hover:bg-[#231438] border border-[#a855f7]/80 text-[#c084fc] font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              DROP MOD CRATE
            </button>
            <button
              type="button"
              data-testid="lab-reset-save"
              onClick={() => {
                if (!confirmResetSave) {
                  setConfirmResetSave(true);
                  window.setTimeout(() => setConfirmResetSave(false), 3500);
                } else {
                  setConfirmResetSave(false);
                  onResetSave();
                }
              }}
              className={`px-2 py-1.5 border font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer ${
                confirmResetSave
                  ? 'bg-[#ff2e4c]/25 border-[#ff2e4c] text-[#ff6b81]'
                  : 'bg-[#0b101b] hover:bg-[#1f1016] border-slate-800 hover:border-[#ff2e4c]/70 text-slate-400 hover:text-[#ff6b81]'
              }`}
            >
              {confirmResetSave ? 'CONFIRM RESET?' : 'RESET SAVE'}
            </button>
          </div>
        </div>

        {/* Phase 5 Campaign Dev Tools */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-[#00e5ff] mb-1.5">
            CAMPAIGN DEV TOOLS (9 SECTORS)
          </div>
          <div className="grid grid-cols-2 gap-1.5 mb-1.5">
            <button
              type="button"
              data-testid="lab-unlock-all-missions"
              onClick={onUnlockAllMissions}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#0d1d29] border border-slate-800 hover:border-[#00e5ff] text-[#00e5ff] font-mono text-[9.5px] font-bold tracking-[0.08em] cursor-pointer"
            >
              UNLOCK ALL 9
            </button>
            <button
              type="button"
              data-testid="lab-complete-objective"
              onClick={onCompleteObjective}
              className="px-2 py-1.5 bg-[#0c1d16] hover:bg-[#102b20] border border-[#10b981]/70 text-[#34d399] font-mono text-[9.5px] font-bold tracking-[0.08em] cursor-pointer"
            >
              COMPLETE OBJ
            </button>
            <button
              type="button"
              data-testid="lab-unlock-all-logs"
              onClick={onUnlockAllLogs}
              className="col-span-2 px-2 py-1.5 bg-[#191308] hover:bg-[#261c0a] border border-[#ff9d00]/70 text-[#ffbe55] font-mono text-[9.5px] font-bold tracking-[0.1em] cursor-pointer"
            >
              DECRYPT ALL 6 BLACK-BOX LOGS
            </button>
          </div>
          <div className="grid grid-cols-9 gap-1">
            {([1, 2, 3, 4, 5, 6, 7, 8, 9] as MissionId[]).map((mid) => (
              <button
                key={mid}
                type="button"
                data-testid={`lab-jump-m${mid}`}
                onClick={() => onJumpToMission(mid)}
                className="py-1 bg-[#0b101b] hover:bg-[#172336] border border-slate-800 hover:border-[#ff8a24] text-slate-200 font-mono text-[9.5px] font-bold cursor-pointer"
              >
                M{mid}
              </button>
            ))}
          </div>
        </div>

        {/* Phase 6 Boss & Endings Test Suite */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-[#ffd700] mb-1.5">
            BOSS &amp; ENDINGS TEST SUITE
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              data-testid="lab-fight-warden_07"
              onClick={() => onFightBoss('warden_07')}
              className="w-full px-2 py-1.5 bg-[#1b1008] hover:bg-[#2a180b] border border-[#ff7a18]/80 text-[#ff9d4d] font-mono text-[9.5px] font-bold tracking-[0.1em] text-left cursor-pointer"
            >
              ACT I · FIGHT WARDEN-07 (M3)
            </button>
            <button
              type="button"
              data-testid="lab-fight-seraph_null"
              onClick={() => onFightBoss('seraph_null')}
              className="w-full px-2 py-1.5 bg-[#081722] hover:bg-[#0d2436] border border-[#00e5ff]/80 text-[#38f2ff] font-mono text-[9.5px] font-bold tracking-[0.1em] text-left cursor-pointer"
            >
              ACT II · FIGHT SERAPH-NULL (M6)
            </button>
            <button
              type="button"
              data-testid="lab-fight-helios_prime"
              onClick={() => onFightBoss('helios_prime')}
              className="w-full px-2 py-1.5 bg-[#1b1407] hover:bg-[#2c210b] border border-[#ffd700]/80 text-[#ffd700] font-mono text-[9.5px] font-bold tracking-[0.1em] text-left cursor-pointer"
            >
              ACT III · FIGHT HELIOS PRIME (M9)
            </button>

            <div className="grid grid-cols-3 gap-1 pt-0.5">
              <button
                type="button"
                data-testid="lab-boss-next-phase"
                onClick={onBossNextPhase}
                className="px-1.5 py-1.5 bg-[#0b101b] hover:bg-[#1a2438] border border-slate-700 hover:border-[#ff8a24] text-slate-200 font-mono text-[8.5px] font-bold tracking-[0.06em] cursor-pointer"
              >
                NEXT PHASE
              </button>
              <button
                type="button"
                data-testid="lab-boss-stagger"
                onClick={onBossInstantStagger}
                className="px-1.5 py-1.5 bg-[#1b1708] hover:bg-[#2b240c] border border-[#facc15]/70 text-[#facc15] font-mono text-[8.5px] font-bold tracking-[0.06em] cursor-pointer"
              >
                STAGGER
              </button>
              <button
                type="button"
                data-testid="lab-boss-low-hp"
                onClick={onBossLowHp}
                className="px-1.5 py-1.5 bg-[#1f0d13] hover:bg-[#31131d] border border-[#ff2e4c]/70 text-[#ff6b81] font-mono text-[8.5px] font-bold tracking-[0.06em] cursor-pointer"
              >
                5% HP
              </button>
            </div>

            <button
              type="button"
              data-testid="lab-open-protocol-terminal"
              onClick={onOpenProtocolTerminal}
              className="w-full px-2 py-1.5 bg-[#1f1907] hover:bg-[#33290a] border border-[#ffd700] text-[#ffd700] font-mono text-[9.5px] font-bold tracking-[0.12em] cursor-pointer"
            >
              OPEN FINAL PROTOCOL TERMINAL
            </button>
          </div>
        </div>

        {/* Phase 7 Audio & Horror Test Suite */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-[#00e5ff] mb-1.5">
            AUDIO &amp; HORROR TEST SUITE
          </div>
          <div className="grid grid-cols-3 gap-1 mb-1.5">
            <button
              type="button"
              data-testid="lab-music-rain"
              onClick={() => onSetMusicOverride('act1_rain', 'combat')}
              className="px-1.5 py-1 bg-[#0b101b] hover:bg-[#132233] border border-slate-700 hover:border-[#00e5ff] text-slate-200 font-mono text-[8.5px] font-bold cursor-pointer"
            >
              RAIN CBT
            </button>
            <button
              type="button"
              data-testid="lab-music-horror"
              onClick={() => onSetMusicOverride('act3_horror', 'tension')}
              className="px-1.5 py-1 bg-[#180c12] hover:bg-[#2a121d] border border-[#ff2e4c]/70 text-[#ff6b81] font-mono text-[8.5px] font-bold cursor-pointer"
            >
              HORROR
            </button>
            <button
              type="button"
              data-testid="lab-music-boss"
              onClick={() => onSetMusicOverride('boss_helios', 'climax')}
              className="px-1.5 py-1 bg-[#1b1407] hover:bg-[#2d210b] border border-[#ffd700]/70 text-[#ffd700] font-mono text-[8.5px] font-bold cursor-pointer"
            >
              BOSS CLX
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="lab-audio-horror-stinger"
              onClick={() => onTriggerHorrorStinger(true)}
              className="px-2 py-1.5 bg-[#1b0c12] hover:bg-[#2e121e] border border-[#ff2e4c]/80 text-[#ff6b81] font-mono text-[9px] font-bold tracking-[0.06em] cursor-pointer"
            >
              3D HORROR STINGER
            </button>
            <button
              type="button"
              data-testid="lab-audio-legendary-chime"
              onClick={onTriggerLegendaryChime}
              className="px-2 py-1.5 bg-[#1c1306] hover:bg-[#2d1f09] border border-[#ff9d00]/80 text-[#ffbe55] font-mono text-[9px] font-bold tracking-[0.06em] cursor-pointer"
            >
              LEGENDARY CHIME
            </button>
            <button
              type="button"
              data-testid="lab-audio-bullet-sweep"
              onClick={onTriggerBulletTimeSweep}
              className="col-span-2 px-2 py-1.5 bg-[#091822] hover:bg-[#10293a] border border-[#00e5ff]/80 text-[#38f2ff] font-mono text-[9px] font-bold tracking-[0.08em] cursor-pointer"
            >
              BULLET-TIME DSP SWEEP
            </button>
          </div>
        </div>

        {/* Phase 8 Release v1.0 Test Suite */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="font-mono text-[9px] tracking-[0.16em] text-[#10b981] mb-1.5">
            RELEASE v1.0 TEST SUITE
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="lab-play-drop-intro"
              onClick={onPlayDropIntro}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#1a150b] border border-slate-700 hover:border-[#ff8a24] text-[#ffaa5c] font-mono text-[9px] font-bold cursor-pointer"
            >
              DROP-POD INTRO
            </button>
            <button
              type="button"
              data-testid="lab-extraction-wave5"
              onClick={onJumpExtractionWave5}
              className="px-2 py-1.5 bg-[#081915] hover:bg-[#0e2a23] border border-[#10b981]/70 text-[#34d399] font-mono text-[9px] font-bold cursor-pointer"
            >
              EXTRACT WAVE 5
            </button>
            <button
              type="button"
              data-testid="lab-launch-boss-rush"
              onClick={onLaunchBossRush}
              className="px-2 py-1.5 bg-[#191507] hover:bg-[#2a230b] border border-[#ffd700]/70 text-[#ffd700] font-mono text-[9px] font-bold cursor-pointer"
            >
              APEX BOSS RUSH
            </button>
            <button
              type="button"
              data-testid="lab-sample-achievement"
              onClick={onUnlockSampleAchievement}
              className="px-2 py-1.5 bg-[#0b101b] hover:bg-[#162030] border border-slate-700 hover:border-[#ffd700] text-slate-200 font-mono text-[9px] font-bold cursor-pointer"
            >
              SAMPLE ACH
            </button>
            <button
              type="button"
              data-testid="lab-enter-photo-mode"
              onClick={onEnterPhotoMode}
              className="col-span-2 px-2 py-1.5 bg-[#091822] hover:bg-[#10293a] border border-[#00e5ff]/75 text-[#38f2ff] font-mono text-[9px] font-bold tracking-[0.08em] cursor-pointer"
            >
              ENTER PHOTO MODE [P]
            </button>
          </div>
        </div>

        {/* Live Session Micro-Telemetry */}
        <div className="border-t border-slate-800/90 pt-2 flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
          <span className="flex items-center gap-1">
            <Skull className="w-3 h-3 text-[#ff2e4c]" />
            KILLS <strong className="text-slate-100">{director.totalKills}</strong>
          </span>
          <span className="flex items-center gap-1">
            <Crosshair className="w-3 h-3 text-[#00e5ff]" />
            DEFLECTS <strong className="text-[#00e5ff]">{director.deflectsCount}</strong>
          </span>
          <span>
            EVADES <strong className="text-[#38bdf8]">{director.perfectEvadesCount}</strong>
          </span>
        </div>
      </div>
    </aside>
  );
};
