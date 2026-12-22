import React, { useState } from 'react';
import { X, Trophy, ShieldAlert, FileText, BarChart3, Lock, CheckCircle2 } from 'lucide-react';
import type { PlayerRPGState } from '../types/rpg';
import type { AchievementDef } from '../types/endgame';
import {
  ACHIEVEMENT_CATALOG,
  BESTIARY_CATALOG,
  getAchievementProgress,
} from '../engine/progression/AchievementSystem';
import { ENCRYPTED_LOGS } from '../engine/campaign/MissionRegistry';
import { formatSpeedrunTime } from '../engine/modes/ApexBossRushMode';

interface ArchivesModalProps {
  rpg: PlayerRPGState;
  onClose: () => void;
}

type ArchivesTab = 'achievements' | 'bestiary' | 'codex' | 'record';

const AchievementEmblem: React.FC<{ iconKind: AchievementDef['iconKind']; accent: string; unlocked: boolean }> = ({
  iconKind,
  accent,
  unlocked,
}) => {
  const stroke = unlocked ? accent : '#475569';
  const fill = unlocked ? `${accent}24` : 'rgba(15,23,42,0.4)';
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <polygon points="16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5" stroke={stroke} strokeWidth="1.4" fill={fill} />
      {iconKind === 'drop' && <path d="M16 7L20 17H12L16 7ZM16 20V25" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />}
      {iconKind === 'reload' && <path d="M21 16A5 5 0 1 1 18.5 11.7M21 9V13H17" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />}
      {iconKind === 'blade' && <path d="M10 22L22 10M18 10H22V14" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />}
      {iconKind === 'evade' && <path d="M9 20L15 12L19 16L24 10" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {iconKind === 'arc' && <path d="M18 7L11 17H16L14 25L21 15H16L18 7Z" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />}
      {iconKind === 'void' && <circle cx="16" cy="16" r="5.5" stroke={stroke} strokeWidth="1.6" strokeDasharray="3 2" />}
      {iconKind === 'rail' && <path d="M7 16H25M19 12L25 16L19 20" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {iconKind === 'skull' && <path d="M11 15C11 11.8 13.2 9.5 16 9.5C18.8 9.5 21 11.8 21 15C21 17 19.7 18.5 18.5 19V22H13.5V19C12.3 18.5 11 17 11 15Z" stroke={stroke} strokeWidth="1.4" />}
      {iconKind === 'forge' && <path d="M10 22H22M12 18L16 10L20 18H12Z" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />}
      {iconKind === 'star' && <path d="M16 8L18.2 13.2L23.8 13.6L19.5 17.2L20.8 22.7L16 19.8L11.2 22.7L12.5 17.2L8.2 13.6L13.8 13.2L16 8Z" stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" />}
      {iconKind === 'sun' && <circle cx="16" cy="16" r="4.5" stroke={stroke} strokeWidth="1.6" />}
      {iconKind === 'crown' && <path d="M9 21L10.5 11L16 15.5L21.5 11L23 21H9Z" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />}
    </svg>
  );
};

function formatPlayTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export const ArchivesModal: React.FC<ArchivesModalProps> = ({ rpg, onClose }) => {
  const [tab, setTab] = useState<ArchivesTab>('achievements');
  const unlockedMap = rpg.achievementsUnlocked ?? {};
  const unlockedCount = ACHIEVEMENT_CATALOG.filter((a) => Boolean(unlockedMap[a.id])).length;
  const career = rpg.careerStats;
  const logs = rpg.campaignState.collectedLogs;

  const tabs: Array<{ id: ArchivesTab; label: string; icon: React.ReactNode }> = [
    { id: 'achievements', label: `ACHIEVEMENTS (${unlockedCount}/${ACHIEVEMENT_CATALOG.length})`, icon: <Trophy className="w-3.5 h-3.5" /> },
    { id: 'bestiary', label: `BESTIARY (${BESTIARY_CATALOG.length})`, icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'codex', label: `BLACK-BOX (${logs.length}/6)`, icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'record', label: 'SERVICE RECORD', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      data-testid="archives-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#04070d]/92 p-4 sm:p-6 pointer-events-auto"
    >
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#080c14] border border-slate-700 shadow-2xl isolate">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0c1320] shrink-0">
          <div>
            <div className="font-mono text-[10px] tracking-[0.22em] text-[#ff8a24]">
              HELIOS BREACH // RELEASE v1.0 ARCHIVES
            </div>
            <h2 className="text-xl font-bold tracking-[0.12em] text-slate-50">
              COMMEMORATIVE ARCHIVES &amp; TACTICAL BESTIARY
            </h2>
          </div>
          <button
            type="button"
            data-testid="archives-close-button"
            onClick={onClose}
            className="flex items-center gap-2 px-3.5 py-2 border border-slate-700 hover:border-[#00e5ff] bg-[#0a101b] text-slate-300 hover:text-white font-mono text-[11px] tracking-[0.14em] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>CLOSE [ESC]</span>
          </button>
        </header>

        {/* Tab Strip */}
        <nav className="flex flex-wrap gap-1 px-6 pt-3 border-b border-slate-800 bg-[#0a101b] shrink-0">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`archives-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.12em] border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#ff7a18] text-slate-50 bg-[#0f1726]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className={active ? 'text-[#ff8a24]' : 'text-slate-500'}>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[#080c14] p-5">
          {tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACHIEVEMENT_CATALOG.map((ach) => {
                const ts = unlockedMap[ach.id];
                const unlocked = Boolean(ts);
                const progress = Math.min(ach.goal, getAchievementProgress(ach.id, rpg));
                const pct = ach.goal > 0 ? Math.round((progress / ach.goal) * 100) : 0;
                return (
                  <div
                    key={ach.id}
                    data-testid={`ach-card-${ach.id}`}
                    className={`relative p-3.5 border flex items-start gap-3 ${
                      unlocked
                        ? 'bg-[#0e1624] border-slate-600'
                        : 'bg-[#0b1019] border-slate-800'
                    }`}
                    style={{ borderLeftWidth: 3, borderLeftColor: unlocked ? ach.accentHex : '#334155' }}
                  >
                    <AchievementEmblem iconKind={ach.iconKind} accent={ach.accentHex} unlocked={unlocked} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-xs font-bold tracking-[0.08em] truncate ${unlocked ? 'text-slate-50' : 'text-slate-300'}`}>
                          {ach.title}
                        </span>
                        {unlocked ? (
                          <span className="flex items-center gap-1 font-mono text-[9px] text-[#10b981] shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            UNLOCKED
                          </span>
                        ) : (
                          <span className="font-mono text-[9px] text-slate-500 uppercase shrink-0">
                            {ach.category}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{ach.description}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-slate-800 overflow-hidden">
                          <div
                            className="h-full"
                            style={{
                              width: `${unlocked ? 100 : pct}%`,
                              backgroundColor: unlocked ? ach.accentHex : '#475569',
                            }}
                          />
                        </div>
                        <span className="font-mono text-[9.5px] text-slate-400 tabular-nums shrink-0">
                          {unlocked ? `${ach.goal}/${ach.goal}` : `${progress}/${ach.goal}`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'bestiary' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {BESTIARY_CATALOG.map((entry) => {
                const kills = career?.bestiaryKills?.[entry.id] ?? 0;
                return (
                  <div
                    key={entry.id}
                    className="p-4 bg-[#0b111c] border border-slate-800 flex flex-col justify-between"
                    style={{ borderTopWidth: 2, borderTopColor: entry.accentHex }}
                  >
                    <div>
                      <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.14em]">
                        <span style={{ color: entry.accentHex }}>{entry.classification}</span>
                        <span className="text-slate-400">THREAT: {entry.threatRating}</span>
                      </div>
                      <h3 className="font-mono text-sm font-bold text-slate-100 mt-1">{entry.name}</h3>
                      <div className="mt-2 space-y-1 font-mono text-[10px]">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">WEAKPOINT</span>
                          <span className="text-[#00e5ff]">{entry.weakpointMult}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">RECOMMENDED</span>
                          <span className="text-slate-200 text-right">{entry.recommendedWeapons}</span>
                        </div>
                      </div>
                      <p className="mt-2.5 text-[11px] text-slate-400 leading-relaxed">{entry.counterplay}</p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between font-mono text-[10px]">
                      <span className="text-slate-500">CONFIRMED ELIMINATIONS</span>
                      <span className="font-bold text-slate-100 tabular-nums">{kills}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'codex' && (
            <div className="space-y-3">
              {ENCRYPTED_LOGS.map((log) => {
                const decrypted = logs.includes(log.id);
                return (
                  <div
                    key={log.id}
                    className={`p-4 border ${
                      decrypted
                        ? 'bg-[#0d1421] border-[#ff9d00]/50'
                        : 'bg-[#090e17] border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em]">
                      <span className={decrypted ? 'text-[#ff9d00]' : 'text-slate-500'}>
                        {log.code} · {decrypted ? log.title : 'ENCRYPTED TRANSMISSION'}
                      </span>
                      {decrypted ? (
                        <span className="text-[#10b981]">DECRYPTED</span>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-600">
                          <Lock className="w-3 h-3" /> SECTOR {log.missionId}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-300 leading-relaxed font-mono">
                      {decrypted
                        ? `${log.summary} — ${log.transcript.join(' ')}`
                        : '████████ ██████ ███ ██████ — Recover encrypted Black-Box drive during campaign deployment to unlock.'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'record' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'LIFETIME KILLS', value: String(career?.lifetimeKills ?? rpg.totalKills), accent: '#ff2e4c' },
                  { label: 'ELITES SLAIN', value: String(career?.elitesSlain ?? 0), accent: '#ff9d00' },
                  { label: 'BOSSES DEFEATED', value: String(career?.bossesDefeated ?? 0), accent: '#ffd700' },
                  { label: 'PLAY TIME', value: formatPlayTime(career?.playTimeSec ?? 0), accent: '#00e5ff' },
                  { label: 'BLADE PARRIES', value: String(career?.parries ?? 0), accent: '#38f2ff' },
                  { label: 'PERFECT EVADES', value: String(career?.perfectEvades ?? 0), accent: '#38bdf8' },
                  { label: 'ACTIVE RELOADS', value: String(career?.perfectReloads ?? 0), accent: '#10b981' },
                  { label: 'ACHIEVEMENTS', value: `${unlockedCount}/${ACHIEVEMENT_CATALOG.length}`, accent: '#ffd700' },
                ].map((stat) => (
                  <div key={stat.label} className="p-4 bg-[#0b111c] border border-slate-800">
                    <div className="font-mono text-[9.5px] tracking-[0.14em] text-slate-500">{stat.label}</div>
                    <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums" style={{ color: stat.accent }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 bg-[#0b111c] border border-[#10b981]/40">
                  <div className="font-mono text-[10px] tracking-[0.16em] text-[#10b981]">
                    MODE 02 · RIFT EXTRACTION
                  </div>
                  <div className="mt-3 space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">BEST WAVE REACHED</span>
                      <span className="text-slate-100 font-bold">{rpg.extractionRecords?.bestWave ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">SUCCESSFUL EXTRACTIONS</span>
                      <span className="text-slate-100 font-bold">{rpg.extractionRecords?.successfulExtractions ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">TOTAL EXTRACTED VALUE</span>
                      <span className="text-[#10b981] font-bold">
                        {(rpg.extractionRecords?.totalExtractedValue ?? 0).toLocaleString()} CR
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-[#0b111c] border border-[#ffd700]/40">
                  <div className="font-mono text-[10px] tracking-[0.16em] text-[#ffd700]">
                    MODE 03 · APEX BOSS RUSH
                  </div>
                  <div className="mt-3 space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">PERSONAL BEST</span>
                      <span className="text-slate-100 font-bold">
                        {rpg.bossRushRecords?.bestTotalTimeMs != null
                          ? formatSpeedrunTime(rpg.bossRushRecords.bestTotalTimeMs)
                          : '--:--.---'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">BEST MEDAL</span>
                      <span className="text-[#ffd700] font-bold uppercase">
                        {rpg.bossRushRecords?.bestMedal ?? 'NONE'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">GAUNTLET CLEARS</span>
                      <span className="text-slate-100 font-bold">{rpg.bossRushRecords?.clears ?? 0}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
