import React, { useMemo, useState } from 'react';
import {
  X,
  Play,
  Lock,
  CheckCircle2,
  FileLock2,
  FileCheck2,
  Shield,
  AlertTriangle,
  Map,
  HardDrive,
} from 'lucide-react';
import type { ActId, MissionId, MissionRank } from '../types/campaign';
import {
  DIFFICULTY_CONFIGS,
  RARITY_META,
  type DifficultyTier,
  type PlayerRPGState,
} from '../types/rpg';
import {
  BIOME_PROFILES,
  MISSION_REGISTRY,
  ENCRYPTED_LOGS,
  getMissionById,
} from '../engine/campaign/MissionRegistry';

interface CampaignMapModalProps {
  rpg: PlayerRPGState;
  powerScore: number;
  difficulty: DifficultyTier;
  onSetDifficulty: (tier: DifficultyTier) => void;
  onToggleNgPlusOverdrive: () => void;
  onLaunchMission: (missionId: MissionId) => void;
  onOpenBastion: () => void;
  onClose: () => void;
}

const ACT_TITLES: Record<ActId, { name: string; subtitle: string; accent: string }> = {
  1: { name: 'ACT I // ORBITAL BREACH', subtitle: 'UPPER RING & CRYO VAULT', accent: '#00d4ff' },
  2: { name: 'ACT II // THERMAL DESCENT', subtitle: 'BIO-DECK, REACTOR & ARCHIVE', accent: '#ff9d00' },
  3: { name: 'ACT III // EVENT HORIZON', subtitle: 'QUARANTINE & SINGULARITY CORE', accent: '#a855f7' },
};

const RANK_COLORS: Record<MissionRank, string> = {
  S: '#ff9d00',
  A: '#00e5ff',
  B: '#10b981',
  C: '#94a3b8',
};

const DIFF_TIERS: DifficultyTier[] = ['normal', 'veteran', 'nightmare'];

function formatClearTime(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const CampaignMapModal: React.FC<CampaignMapModalProps> = ({
  rpg,
  powerScore,
  difficulty,
  onSetDifficulty,
  onToggleNgPlusOverdrive,
  onLaunchMission,
  onOpenBastion,
  onClose,
}) => {
  const unlockedSet = useMemo(
    () => new Set(rpg.campaignState.unlockedMissions),
    [rpg.campaignState.unlockedMissions],
  );
  const collectedLogSet = useMemo(
    () => new Set(rpg.campaignState.collectedLogs),
    [rpg.campaignState.collectedLogs],
  );

  // Default to highest unlocked mission so returning players immediately see their frontier
  const defaultSelected = useMemo<MissionId>(() => {
    const unlocked = rpg.campaignState.unlockedMissions;
    if (unlocked.length === 0) return 1;
    const maxId = Math.max(...unlocked);
    return (maxId >= 1 && maxId <= 9 ? maxId : 1) as MissionId;
  }, [rpg.campaignState.unlockedMissions]);

  const [activeTab, setActiveTab] = useState<'map' | 'codex'>('map');
  const [selectedMissionId, setSelectedMissionId] = useState<MissionId>(defaultSelected);
  const [selectedLogId, setSelectedLogId] = useState<string>(ENCRYPTED_LOGS[0].id);

  const endingsUnlocked = rpg.campaignState.endingsUnlocked ?? [];
  const ngPlusEligible = endingsUnlocked.length > 0 || Boolean(rpg.campaignState.ngPlusOverdrive);
  const ngPlusActive = Boolean(rpg.campaignState.ngPlusOverdrive);
  const getEffectiveRecLevel = (baseRec: number) =>
    ngPlusActive ? Math.max(baseRec, Math.max(rpg.level, 35)) : baseRec;

  const selectedMission = getMissionById(selectedMissionId);
  const selectedRecLevel = getEffectiveRecLevel(selectedMission.recommendedLevel);
  const selectedBiome = BIOME_PROFILES[selectedMission.biome];
  const isSelectedUnlocked = unlockedSet.has(selectedMission.id);
  const selectedRecord = rpg.campaignState.completedMissions[String(selectedMission.id)];
  const levelGap = selectedRecLevel - rpg.level;
  const completedCount = Object.keys(rpg.campaignState.completedMissions).length;
  const collectedCount = rpg.campaignState.collectedLogs.length;

  const activeLog =
    ENCRYPTED_LOGS.find((l) => l.id === selectedLogId) ?? ENCRYPTED_LOGS[0];
  const isActiveLogUnlocked = collectedLogSet.has(activeLog.id);

  return (
    <div
      data-testid="campaign-map-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Station HELIOS-9 Orbital War-Map"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 md:p-6 bg-[#04070d]/88 pointer-events-auto select-none"
    >
      <div className="relative w-full max-w-[1280px] h-[min(88vh,780px)] bg-[#060a12]/96 border border-slate-700/90 flex flex-col shadow-2xl overflow-hidden">
        {/* Top Architectural Header */}
        <header className="px-5 py-3 bg-[#0a101b] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <div className="font-mono text-[9.5px] tracking-[0.22em] text-[#ff8a24]">
              ORBITAL WAR-MAP // STATION HELIOS-9
            </div>
            <div className="font-mono text-sm font-bold tracking-[0.12em] text-slate-50 flex flex-wrap items-center gap-3">
              <span>3-ACT STORY CAMPAIGN</span>
              <span className="text-slate-600">·</span>
              <span className="text-[#00e5ff] tabular-nums">
                OPERATIVE LVL {String(rpg.level).padStart(2, '0')}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-[#ff9d00] tabular-nums">
                PS {powerScore.toLocaleString()}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 tabular-nums">
                SECTORS {completedCount}/9
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Difficulty Selector */}
            <div className="flex items-center bg-[#060a12] border border-slate-800 p-0.5">
              {DIFF_TIERS.map((tier) => {
                const cfg = DIFFICULTY_CONFIGS[tier];
                const active = difficulty === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => onSetDifficulty(tier)}
                    className={`px-2.5 py-1 font-mono text-[9.5px] font-bold tracking-[0.12em] transition-colors cursor-pointer ${
                      active ? 'bg-[#121d2e] text-white' : 'text-slate-500 hover:text-slate-300'
                    }`}
                    style={active ? { borderBottom: `2px solid ${cfg.accentHex}` } : undefined}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>

            {/* Protocol Overdrive (NG+) Toggle */}
            <button
              type="button"
              data-testid="warmap-ngplus-toggle"
              disabled={!ngPlusEligible}
              onClick={onToggleNgPlusOverdrive}
              title={
                ngPlusEligible
                  ? 'Scale all 9 Campaign Missions to Level 35+ with enhanced Elite squads'
                  : 'Complete any Mission 9 Ending to unlock Protocol Overdrive (NG+)'
              }
              className={`px-3 py-1.5 border font-mono text-[10px] font-bold tracking-[0.12em] transition-colors ${
                !ngPlusEligible
                  ? 'bg-[#090d16] border-slate-800 text-slate-600 cursor-not-allowed'
                  : ngPlusActive
                    ? 'bg-[#ffd700]/20 border-[#ffd700] text-[#ffd700] cursor-pointer'
                    : 'bg-[#0d1522] hover:bg-[#1d190b] border-[#ffd700]/60 text-[#ffd700]/85 cursor-pointer'
              }`}
            >
              {ngPlusActive
                ? 'NG+ OVERDRIVE: ON'
                : ngPlusEligible
                  ? 'NG+ OVERDRIVE: OFF'
                  : 'NG+ LOCKED'}
            </button>

            <button
              type="button"
              data-testid="warmap-open-bastion"
              onClick={onOpenBastion}
              className="px-3 py-1.5 bg-[#0d1522] hover:bg-[#19263b] border border-[#ff9d00]/70 hover:border-[#ff9d00] text-[#ffbe55] font-mono text-[10px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>THE BASTION</span>
            </button>

            <button
              type="button"
              data-testid="warmap-close"
              onClick={onClose}
              className="px-3 py-1.5 bg-[#0d1522] hover:bg-[#19263b] border border-slate-700 hover:border-[#00e5ff] text-slate-200 font-mono text-[10px] font-bold tracking-[0.14em] flex items-center gap-1.5 cursor-pointer"
            >
              <span>[ESC] CLOSE</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Sub-Nav Tabs */}
        <nav className="px-5 bg-[#080d17] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="warmap-tab-map"
              onClick={() => setActiveTab('map')}
              className={`px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.14em] flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'map'
                  ? 'border-[#ff8a24] text-slate-50 bg-[#0e1624]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Map className="w-3.5 h-3.5" />
              <span>OPERATIONS MAP (9 SECTORS)</span>
            </button>

            <button
              type="button"
              data-testid="warmap-tab-codex"
              onClick={() => setActiveTab('codex')}
              className={`px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.14em] flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'codex'
                  ? 'border-[#ff9d00] text-slate-50 bg-[#0e1624]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>BLACK-BOX CODEX ({collectedCount} / 6)</span>
            </button>
          </div>

          <div className="font-mono text-[10px] tracking-[0.14em] text-slate-400 hidden md:flex items-center gap-3">
            <div data-testid="warmap-endings-badges" className="flex items-center gap-1">
              <span className="text-slate-500 mr-1">ENDINGS:</span>
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('purge')
                    ? 'border-[#ff7a18] bg-[#ff7a18]/18 text-[#ff9d4d]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [A]
              </span>
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('ascension')
                    ? 'border-[#a855f7] bg-[#a855f7]/18 text-[#c084fc]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [B]
              </span>
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('ghost_exit')
                    ? 'border-[#00e5ff] bg-[#00e5ff]/18 text-[#38f2ff]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [C]
              </span>
            </div>
            <span className="text-slate-700">|</span>
            {collectedCount >= 6 ? (
              <span className="text-[#10b981] font-bold">
                GHOST EXIT PROTOCOL: AUTHORIZED (6/6 LOGS)
              </span>
            ) : (
              <span>
                TRUE ENDING KEY: RECOVER {6 - collectedCount} MORE BLACK-BOX LOGS
              </span>
            )}
          </div>
        </nav>

        {/* BODY */}
        {activeTab === 'map' ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Left 7 cols: 3-Act Orbital Station Schematic */}
            <div className="lg:col-span-7 p-5 overflow-y-auto border-r border-slate-800/90 space-y-5 bg-[#05080f]">
              {([1, 2, 3] as ActId[]).map((actId) => {
                const actInfo = ACT_TITLES[actId];
                const actMissions = MISSION_REGISTRY.filter((m) => m.act === actId);
                return (
                  <section
                    key={actId}
                    className="border border-slate-800/90 bg-[#080d16] p-3.5"
                  >
                    <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800/80">
                      <div>
                        <div
                          className="font-mono text-[11px] font-bold tracking-[0.18em]"
                          style={{ color: actInfo.accent }}
                        >
                          {actInfo.name}
                        </div>
                        <div className="font-mono text-[9.5px] tracking-[0.14em] text-slate-500 mt-0.5">
                          {actInfo.subtitle}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] tracking-[0.12em] text-slate-400">
                        {actMissions.filter((m) => Boolean(rpg.campaignState.completedMissions[String(m.id)])).length}
                        /3 CLEARED
                      </span>
                    </div>

                    {/* Connected 3-Node Row with SVG conduit bars */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 relative">
                      {actMissions.map((m) => {
                        const unlocked = unlockedSet.has(m.id);
                        const rec = rpg.campaignState.completedMissions[String(m.id)];
                        const isSelected = selectedMissionId === m.id;
                        const bp = BIOME_PROFILES[m.biome];
                        const hasLog = Boolean(m.blackBoxLogId);
                        const logFound = Boolean(m.blackBoxLogId && collectedLogSet.has(m.blackBoxLogId));
                        const isBossMission = m.id === 3 || m.id === 6 || m.id === 9;

                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`warmap-mission-${m.id}`}
                            onClick={() => setSelectedMissionId(m.id)}
                            className={`text-left p-3 border transition-colors cursor-pointer relative ${
                              isSelected
                                ? 'bg-[#111b2c] border-[#ff8a24]'
                                : unlocked
                                  ? 'bg-[#0b111d] border-slate-700/80 hover:border-slate-500'
                                  : 'bg-[#070b12] border-slate-800/70 opacity-70 hover:opacity-90'
                            }`}
                          >
                            {/* Top biome accent strip */}
                            <div
                              className="h-[3px] w-full mb-2"
                              style={{ backgroundColor: unlocked ? bp.accentHex : '#334155' }}
                            />

                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-slate-400">
                                {m.code}
                              </span>
                              {rec ? (
                                (() => {
                                  const rc = RANK_COLORS[rec.bestRank as MissionRank] ?? '#94a3b8';
                                  return (
                                    <span
                                      className="px-1.5 py-0.5 font-mono text-[10px] font-bold border"
                                      style={{
                                        color: rc,
                                        borderColor: rc,
                                        backgroundColor: `${rc}18`,
                                      }}
                                    >
                                      RANK {rec.bestRank}
                                    </span>
                                  );
                                })()
                              ) : unlocked ? (
                                <span className="font-mono text-[9px] tracking-[0.12em] text-[#00e5ff]">
                                  READY
                                </span>
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-slate-600" />
                              )}
                            </div>

                            <div className="font-mono text-xs font-bold tracking-[0.06em] text-slate-100 leading-snug">
                              {m.name}
                            </div>

                            <div className="font-mono text-[9.5px] text-slate-400 mt-1 truncate">
                              {bp.label}
                            </div>

                            <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between font-mono text-[9.5px] tabular-nums">
                              <span
                                className={
                                  ngPlusActive
                                    ? 'text-[#ffd700] font-bold'
                                    : getEffectiveRecLevel(m.recommendedLevel) - rpg.level >= 4
                                      ? 'text-[#ff526b] font-bold'
                                      : 'text-slate-400'
                                }
                              >
                                REC LVL {String(getEffectiveRecLevel(m.recommendedLevel)).padStart(2, '0')}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {isBossMission && (
                                  <span className="px-1 py-0.2 bg-[#ff2e4c]/20 border border-[#ff2e4c]/60 text-[#ff526b] text-[8.5px] font-bold">
                                    BOSS
                                  </span>
                                )}
                                {hasLog && (
                                  <span
                                    title={logFound ? 'Black-Box Log Recovered' : 'Hidden Black-Box Log'}
                                    className={logFound ? 'text-[#10b981]' : 'text-[#ff9d00]'}
                                  >
                                    {logFound ? (
                                      <FileCheck2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <FileLock2 className="w-3.5 h-3.5" />
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Right 5 cols: Selected Mission Tactical Briefing Card */}
            <aside className="lg:col-span-5 p-5 flex flex-col justify-between bg-[#080d17] overflow-y-auto">
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono text-[10px] font-bold tracking-[0.2em]"
                      style={{ color: selectedBiome.accentHex }}
                    >
                      {selectedMission.code} // ACT {selectedMission.act} · {selectedBiome.label}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      PAR {Math.floor(selectedMission.parTimeSec / 60)}:
                      {String(selectedMission.parTimeSec % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <h2 className="font-mono text-2xl font-bold tracking-[0.08em] text-slate-50 mt-1">
                    {selectedMission.name}
                  </h2>
                  <div className="font-mono text-[11px] tracking-[0.14em] text-slate-400 mt-0.5">
                    {selectedMission.sectorName}
                  </div>
                </div>

                {/* Recommended Level & Under-Leveled Threat Warning */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="px-2.5 py-1 bg-[#0b1220] border border-slate-700 font-mono text-[10.5px] text-slate-200 tabular-nums">
                    RECOMMENDED LEVEL{' '}
                    <strong className={ngPlusActive ? 'text-[#ffd700]' : 'text-[#00e5ff]'}>
                      {String(selectedRecLevel).padStart(2, '0')}
                    </strong>
                  </div>
                  {ngPlusActive && (
                    <div className="px-2.5 py-1 bg-[#ffd700]/16 border border-[#ffd700] text-[#ffd700] font-mono text-[10px] font-bold tracking-[0.12em]">
                      NG+ OVERDRIVE
                    </div>
                  )}
                  {levelGap >= 3 && (
                    <div className="px-2.5 py-1 bg-[#ff2e4c]/18 border border-[#ff2e4c] text-[#ff526b] font-mono text-[10px] font-bold tracking-[0.1em] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>HIGH THREAT (+{levelGap} LVL)</span>
                    </div>
                  )}
                  {selectedRecord && (
                    <div className="px-2.5 py-1 bg-[#0b1220] border border-slate-700 font-mono text-[10px] text-slate-300 tabular-nums">
                      BEST:{' '}
                      <strong
                        style={{
                          color: RANK_COLORS[selectedRecord.bestRank as MissionRank] ?? '#94a3b8',
                        }}
                      >
                        {selectedRecord.bestRank}
                      </strong>{' '}
                      · {formatClearTime(selectedRecord.bestTimeMs)}
                    </div>
                  )}
                </div>

                <p className="font-mono text-[11.5px] leading-relaxed text-slate-300 bg-[#05080f] border border-slate-800/90 p-3">
                  {selectedMission.briefing}
                </p>

                {/* Operation Stages */}
                <div>
                  <div className="font-mono text-[9.5px] tracking-[0.18em] text-slate-400 mb-2">
                    TACTICAL OBJECTIVES ({selectedMission.stages.length} STAGES)
                  </div>
                  <div className="space-y-1.5">
                    {selectedMission.stages.map((st, idx) => (
                      <div
                        key={st.id}
                        className="px-3 py-2 bg-[#0b111d] border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[10.5px] font-bold text-slate-100 truncate">
                            0{idx + 1}. {st.title}
                          </div>
                          <div className="font-mono text-[9.5px] text-slate-400 truncate">
                            {st.subtitle}
                          </div>
                        </div>
                        <span className="font-mono text-[9px] tracking-[0.12em] text-slate-500 uppercase shrink-0">
                          {st.type.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rewards & Black-Box Status */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 bg-[#0b111d] border border-slate-800">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-slate-400 mb-1.5">
                      {selectedRecord ? 'REPEAT CLEAR REWARD' : 'FIRST-CLEAR REWARD'}
                    </div>
                    {(() => {
                      const rew = selectedRecord
                        ? selectedMission.repeatReward
                        : selectedMission.firstClearReward;
                      const rarMeta = RARITY_META[rew.guaranteedRarity];
                      return (
                        <div className="space-y-1 font-mono text-[10.5px] tabular-nums">
                          <div className="text-[#ff9d00] font-bold">
                            +{rew.credits.toLocaleString()} CR · +{rew.xpBonus} XP
                          </div>
                          <div className="text-slate-300">
                            +{rew.scrap} SCRAP · +{rew.riftCores} CORES
                          </div>
                          <div className="text-[10px] font-bold" style={{ color: rarMeta.hex }}>
                            GUARANTEED {rarMeta.label} WEAPON
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="p-3 bg-[#0b111d] border border-slate-800">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-slate-400 mb-1.5">
                      BLACK-BOX TELEMETRY
                    </div>
                    {selectedMission.blackBoxLogId ? (
                      collectedLogSet.has(selectedMission.blackBoxLogId) ? (
                        <div className="flex items-start gap-2 text-[#10b981] font-mono text-[10.5px]">
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">LOG RECOVERED</div>
                            <div className="text-[9.5px] text-slate-400">
                              Stored in Black-Box Codex
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2 text-[#ff9d00] font-mono text-[10.5px]">
                          <FileLock2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">ENCRYPTED SIGNAL</div>
                            <div className="text-[9.5px] text-slate-400">
                              Scan sector within 16m · [E]
                            </div>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="font-mono text-[10px] text-slate-500">
                        NO BLACK-BOX SIGNAL IN SECTOR
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Primary Deploy Action */}
              <div className="pt-4 mt-4 border-t border-slate-800">
                {isSelectedUnlocked ? (
                  <button
                    type="button"
                    data-testid="warmap-launch-btn"
                    onClick={() => onLaunchMission(selectedMission.id)}
                    className="w-full py-3.5 px-5 bg-[#ff6a00] hover:bg-[#ff7f24] active:bg-[#e55a00] text-[#080b11] font-mono text-xs font-bold tracking-[0.18em] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      LAUNCH {selectedMission.code} — {selectedMission.name}
                    </span>
                  </button>
                ) : (
                  <div className="w-full py-3.5 px-5 bg-[#0c111b] border border-slate-800 text-slate-500 font-mono text-xs font-bold tracking-[0.14em] flex items-center justify-center gap-2">
                    <Lock className="w-4 h-4" />
                    <span>COMPLETE M0{selectedMission.id - 1} TO UNLOCK SECTOR</span>
                  </div>
                )}
              </div>
            </aside>
          </div>
        ) : (
          /* BLACK-BOX CODEX TAB */
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Left 5 cols: 6 Log Entries */}
            <div className="lg:col-span-5 p-5 overflow-y-auto border-r border-slate-800/90 bg-[#05080f] space-y-2.5">
              <div className="p-3 bg-[#0a101b] border border-slate-800 mb-3">
                <div className="flex items-center justify-between font-mono text-[10px] mb-1.5">
                  <span className="text-[#ff9d00] font-bold tracking-[0.16em]">
                    GHOST EXIT PROTOCOL KEY
                  </span>
                  <span className="text-slate-200 tabular-nums font-bold">
                    {collectedCount} / 6 DECRYPTED
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-900 overflow-hidden">
                  <div
                    className="h-full bg-[#ff9d00]"
                    style={{ width: `${(collectedCount / 6) * 100}%` }}
                  />
                </div>
                <p className="font-mono text-[9.5px] text-slate-400 mt-2">
                  Recover all 6 Dr. Kaelen Voss black-box fragments across Station HELIOS-9 to unlock
                  the true ending override at Mission 9.
                </p>
              </div>

              {ENCRYPTED_LOGS.map((log) => {
                const unlocked = collectedLogSet.has(log.id);
                const selected = activeLog.id === log.id;
                const logMission = getMissionById(log.missionId);
                return (
                  <button
                    key={log.id}
                    type="button"
                    data-testid={`codex-log-${log.id}`}
                    onClick={() => setSelectedLogId(log.id)}
                    className={`w-full text-left p-3 border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      selected
                        ? 'bg-[#121c2d] border-[#ff9d00]'
                        : 'bg-[#090f19] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] font-bold tracking-[0.16em] text-[#ff9d00]">
                        {log.code} // {log.missionCode}
                      </div>
                      <div className="font-mono text-xs font-bold text-slate-100 mt-0.5 truncate">
                        {unlocked ? log.title : 'ENCRYPTED BLACK-BOX FRAGMENT'}
                      </div>
                      <div className="font-mono text-[9.5px] text-slate-400 mt-0.5 truncate">
                        {unlocked
                          ? `${log.author} · ${log.timestamp}`
                          : `SIGNAL DETECTED IN ${logMission.sectorName}`}
                      </div>
                    </div>
                    {unlocked ? (
                      <FileCheck2 className="w-4 h-4 text-[#10b981] shrink-0 mt-1" />
                    ) : (
                      <FileLock2 className="w-4 h-4 text-slate-600 shrink-0 mt-1" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right 7 cols: Decrypted Transcript Reader */}
            <div className="lg:col-span-7 p-6 bg-[#080d17] overflow-y-auto flex flex-col justify-between">
              {isActiveLogUnlocked ? (
                <article className="space-y-4">
                  <div className="border-b border-slate-800 pb-3">
                    <div className="font-mono text-[10px] tracking-[0.2em] text-[#10b981] font-bold">
                      DECRYPTED ARCHIVE // {activeLog.code} · {activeLog.classification}
                    </div>
                    <h3 className="font-mono text-2xl font-bold text-slate-50 mt-1">
                      {activeLog.title}
                    </h3>
                    <div className="font-mono text-[11px] text-slate-400 mt-1 flex flex-wrap gap-3">
                      <span>AUTHOR: {activeLog.author}</span>
                      <span>·</span>
                      <span>{activeLog.timestamp}</span>
                      <span>·</span>
                      <span>SECTOR: {getMissionById(activeLog.missionId).sectorName}</span>
                    </div>
                  </div>

                  <div className="p-4 bg-[#05080f] border-l-2 border-[#ff9d00] font-mono text-xs leading-7 text-slate-200 space-y-3">
                    {activeLog.transcript.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>

                  <div className="px-3.5 py-2.5 bg-[#0a121d] border border-[#10b981]/50 font-mono text-[10.5px] text-[#10b981] flex items-center justify-between">
                    <span>GHOST EXIT CIPHER KEY FRAGMENT</span>
                    <strong className="tracking-[0.16em]">{activeLog.ghostProtocolFragment}</strong>
                  </div>
                </article>
              ) : (
                <div className="my-auto text-center max-w-md mx-auto space-y-3">
                  <FileLock2 className="w-10 h-10 text-slate-600 mx-auto" />
                  <div className="font-mono text-sm font-bold tracking-[0.16em] text-slate-300">
                    {activeLog.code} // CIPHER LOCKED
                  </div>
                  <p className="font-mono text-xs text-slate-400 leading-relaxed">
                    Deploy to{' '}
                    <strong className="text-[#ff9d00]">
                      {getMissionById(activeLog.missionId).sectorName}
                    </strong>{' '}
                    ({activeLog.missionCode} — {getMissionById(activeLog.missionId).name}) and
                    approach the amber data terminal within 16m to pick up the sonar signal and
                    decrypt with [E].
                  </p>
                </div>
              )}

              <div className="pt-4 border-t border-slate-800 font-mono text-[10px] tracking-[0.14em] text-slate-500 flex justify-between">
                <span>HELIOS-9 FORENSIC VAULT</span>
                <span>CYPHER: AES-VOSS-04</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
