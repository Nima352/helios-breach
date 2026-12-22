import React from 'react';
import { Play, RotateCcw, Map, Shield, Award, AlertOctagon, FileCheck2 } from 'lucide-react';
import type {
  MissionDebriefResult,
  MissionFailureResult,
  MissionId,
  MissionRank,
} from '../types/campaign';
import { RARITY_META } from '../types/rpg';

interface MissionDebriefModalProps {
  debrief: MissionDebriefResult | null;
  failure: MissionFailureResult | null;
  onDeployNextMission: (nextId: MissionId) => void;
  onRetryMission: () => void;
  onOpenBastion: () => void;
  onOpenWarMap: () => void;
}

const RANK_STYLE: Record<MissionRank, { color: string; label: string }> = {
  S: { color: '#ff9d00', label: 'VANGUARD APEX' },
  A: { color: '#00e5ff', label: 'TACTICAL PRECISION' },
  B: { color: '#10b981', label: 'MISSION STANDARD' },
  C: { color: '#94a3b8', label: 'SURVIVED BREACH' },
};

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const MissionDebriefModal: React.FC<MissionDebriefModalProps> = ({
  debrief,
  failure,
  onDeployNextMission,
  onRetryMission,
  onOpenBastion,
  onOpenWarMap,
}) => {
  if (failure) {
    return (
      <div
        data-testid="mission-failed-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Operation Failed"
        className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#080306]/86 pointer-events-auto select-none"
      >
        <div className="w-full max-w-[540px] bg-[#080b12]/96 border border-[#ff2e4c]/80 p-6 shadow-2xl space-y-5">
          <div className="flex items-start justify-between border-b border-slate-800 pb-4">
            <div>
              <div className="font-mono text-[10px] tracking-[0.22em] text-[#ff2e4c] font-bold">
                {failure.missionCode} // SIGNAL TERMINATED
              </div>
              <h2 className="font-mono text-2xl font-bold tracking-[0.1em] text-slate-50 mt-1">
                OPERATION FAILED
              </h2>
              <div className="font-mono text-xs text-rose-300 mt-1 font-bold">
                CAUSE: {failure.reason}
              </div>
            </div>
            <AlertOctagon className="w-9 h-9 text-[#ff2e4c] shrink-0" />
          </div>

          <div className="grid grid-cols-3 gap-2.5 font-mono text-center">
            <div className="p-3 bg-[#05080f] border border-slate-800">
              <div className="text-[9px] text-slate-500">SECTOR</div>
              <div className="text-xs font-bold text-slate-200 mt-1 truncate">
                {failure.missionName}
              </div>
            </div>
            <div className="p-3 bg-[#05080f] border border-slate-800">
              <div className="text-[9px] text-slate-500">TIME ELAPSED</div>
              <div className="text-sm font-bold text-slate-100 mt-1 tabular-nums">
                {formatTime(failure.elapsedSec * 1000)}
              </div>
            </div>
            <div className="p-3 bg-[#05080f] border border-slate-800">
              <div className="text-[9px] text-slate-500">HOSTILES SLAIN</div>
              <div className="text-sm font-bold text-[#ff8a24] mt-1 tabular-nums">
                {failure.kills}
              </div>
            </div>
          </div>

          <div className="p-3 bg-[#0b101b] border border-slate-800 font-mono text-[11px] text-slate-300">
            FAILED STAGE: <strong className="text-white">{failure.stageTitle}</strong>. All XP,
            credits, and Black-Box logs collected prior to failure remain saved.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              data-testid="failed-retry-btn"
              onClick={onRetryMission}
              className="py-3 px-4 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] font-mono text-xs font-bold tracking-[0.14em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RETRY</span>
            </button>

            <button
              type="button"
              onClick={onOpenBastion}
              className="py-3 px-4 bg-[#0d1522] hover:bg-[#19263b] border border-[#ff9d00]/70 text-[#ffbe55] font-mono text-xs font-bold tracking-[0.14em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>BASTION</span>
            </button>

            <button
              type="button"
              onClick={onOpenWarMap}
              className="py-3 px-4 bg-[#0d1522] hover:bg-[#19263b] border border-slate-700 text-slate-200 font-mono text-xs font-bold tracking-[0.14em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>WAR MAP</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!debrief) return null;

  const rankMeta = RANK_STYLE[debrief.rank];
  const itemMeta = RARITY_META[debrief.rewardItemRarity];

  return (
    <div
      data-testid="mission-debrief-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Mission Debrief"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#04070d]/88 pointer-events-auto select-none"
    >
      <div className="w-full max-w-[680px] bg-[#060a12]/96 border border-slate-700/90 p-6 shadow-2xl space-y-5">
        {/* Header + Tactical Rank Stamp */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="font-mono text-[10px] tracking-[0.22em] text-[#10b981] font-bold">
              {debrief.missionCode} // ACT {debrief.act} · OPERATION COMPLETE
            </div>
            <h2 className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.1em] text-slate-50 mt-1">
              {debrief.missionName}
            </h2>
            <div className="font-mono text-[11px] tracking-[0.14em] text-slate-400 mt-1">
              {rankMeta.label} · {debrief.isFirstClear ? 'FIRST CLEAR BONUS APPLIED' : 'REPEAT CLEAR'}
            </div>
          </div>

          <div
            data-testid="debrief-rank-stamp"
            className="w-20 h-20 border-2 flex flex-col items-center justify-center shrink-0"
            style={{
              borderColor: rankMeta.color,
              backgroundColor: `${rankMeta.color}16`,
            }}
          >
            <span className="font-mono text-[9px] tracking-[0.18em] text-slate-300">RANK</span>
            <span
              className="font-mono text-4xl font-bold leading-none mt-0.5"
              style={{ color: rankMeta.color }}
            >
              {debrief.rank}
            </span>
          </div>
        </div>

        {/* Performance Telemetry Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
          <div className="p-3 bg-[#0a101b] border border-slate-800">
            <div className="text-[9px] text-slate-500">CLEAR TIME</div>
            <div className="text-base font-bold text-slate-100 mt-0.5">
              {formatTime(debrief.clearTimeMs)}
            </div>
            <div className="text-[9px] text-slate-400">
              PAR {formatTime(debrief.parTimeSec * 1000)}
            </div>
          </div>
          <div className="p-3 bg-[#0a101b] border border-slate-800">
            <div className="text-[9px] text-slate-500">HOSTILES SLAIN</div>
            <div className="text-base font-bold text-[#ff8a24] mt-0.5">{debrief.kills}</div>
            <div className="text-[9px] text-slate-400">{debrief.elitesSlain} ELITES</div>
          </div>
          <div className="p-3 bg-[#0a101b] border border-slate-800">
            <div className="text-[9px] text-slate-500">HULL DAMAGE</div>
            <div className="text-base font-bold text-slate-100 mt-0.5">{debrief.damageTaken}</div>
            <div className="text-[9px] text-slate-400">TAKEN</div>
          </div>
          <div className="p-3 bg-[#0a101b] border border-slate-800">
            <div className="text-[9px] text-slate-500">BLACK-BOX LOG</div>
            <div
              className={`text-sm font-bold mt-1 flex items-center gap-1 ${
                debrief.logCollectedInMission ? 'text-[#10b981]' : 'text-slate-500'
              }`}
            >
              {debrief.logCollectedInMission ? (
                <>
                  <FileCheck2 className="w-4 h-4 shrink-0" />
                  <span>{debrief.logCode ?? 'DECRYPTED'}</span>
                </>
              ) : (
                <span>—</span>
              )}
            </div>
          </div>
        </div>

        {/* Rewards Panel */}
        <div className="p-4 bg-[#0a101b] border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.16em] text-slate-400">
            <span className="flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#ff9d00]" />
              <span>REQUISITION PAYOUT</span>
            </span>
            <span className="text-[#00e5ff]">STORED IN STASH</span>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-xs font-bold tabular-nums">
            <span className="text-[#ff9d00]">+{debrief.creditsAwarded.toLocaleString()} CR</span>
            <span className="text-slate-200">+{debrief.scrapAwarded} SCRAP</span>
            <span className="text-[#a855f7]">+{debrief.riftCoresAwarded} RIFT CORES</span>
            <span className="text-[#00e5ff]">+{debrief.xpAwarded.toLocaleString()} XP</span>
          </div>

          <div
            className="px-3 py-2 bg-[#05080f] border-l-2 flex items-center justify-between font-mono text-xs"
            style={{ borderLeftColor: itemMeta.hex }}
          >
            <div>
              <span className="text-[9.5px] font-bold tracking-[0.14em]" style={{ color: itemMeta.hex }}>
                {itemMeta.label} WEAPON ROLL
              </span>
              <div className="text-slate-100 font-bold">{debrief.rewardItemName}</div>
            </div>
            <span className="text-[10px] text-slate-400">OPEN BASTION TO EQUIP</span>
          </div>
        </div>

        {/* Unlock / Finale Callout */}
        {debrief.newlyUnlockedMissionId && (
          <div className="px-4 py-2.5 bg-[#00e5ff]/10 border border-[#00e5ff]/60 font-mono text-xs text-[#00e5ff] flex items-center justify-between">
            <span>
              NEW SECTOR UNLOCKED: <strong>M0{debrief.newlyUnlockedMissionId} — {debrief.newlyUnlockedMissionName}</strong>
            </span>
          </div>
        )}

        {debrief.isAct3Finale && (
          <div className="px-4 py-3 bg-[#a855f7]/15 border border-[#a855f7]/80 font-mono text-xs text-purple-100">
            {debrief.allSixLogsCollected ? (
              <span>
                <strong>GHOST EXIT PROTOCOL EXECUTED (6/6 LOGS):</strong> Singularity collapsed
                cleanly. Kael-04 escapes HELIOS-9 with Dr. Voss&apos;s unredacted archive.
              </span>
            ) : (
              <span>
                <strong>HELIOS PRIME TERMINATED:</strong> Station core stabilized. Recover all 6
                Black-Box Logs in the Codex to unlock the Ghost Exit Protocol override.
              </span>
            )}
          </div>
        )}

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRetryMission}
              className="px-3.5 py-2.5 bg-[#0d1522] hover:bg-[#19263b] border border-slate-700 text-slate-200 font-mono text-[11px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>REPLAY</span>
            </button>
            <button
              type="button"
              onClick={onOpenBastion}
              className="px-3.5 py-2.5 bg-[#0d1522] hover:bg-[#19263b] border border-[#ff9d00]/70 text-[#ffbe55] font-mono text-[11px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>THE BASTION</span>
            </button>
            <button
              type="button"
              data-testid="debrief-warmap-btn"
              onClick={onOpenWarMap}
              className="px-3.5 py-2.5 bg-[#0d1522] hover:bg-[#19263b] border border-slate-700 text-slate-200 font-mono text-[11px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>WAR MAP</span>
            </button>
          </div>

          {debrief.missionId < 9 && (
            <button
              type="button"
              data-testid="debrief-next-mission-btn"
              onClick={() => onDeployNextMission((debrief.missionId + 1) as MissionId)}
              className="px-5 py-2.5 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] font-mono text-xs font-bold tracking-[0.16em] flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>DEPLOY M0{debrief.missionId + 1}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
