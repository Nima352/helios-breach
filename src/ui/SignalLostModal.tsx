import React from 'react';
import { RotateCcw, Crosshair, Home } from 'lucide-react';
import type { RunSummarySnapshot } from '../types/enemies';

interface SignalLostModalProps {
  summary: RunSummarySnapshot;
  onRedeploy: () => void;
  onSwitchToRange: () => void;
  onReturnToTitle: () => void;
}

export const SignalLostModal: React.FC<SignalLostModalProps> = ({
  summary,
  onRedeploy,
  onSwitchToRange,
  onReturnToTitle,
}) => {
  const stats = [
    { label: 'WAVE REACHED', value: String(summary.waveReached).padStart(2, '0'), color: 'text-[#ff8a24]' },
    { label: 'HOSTILES ELIMINATED', value: String(summary.totalKills), color: 'text-slate-100' },
    { label: 'ELITES SLAIN', value: String(summary.elitesSlain), color: 'text-[#ff2e4c]' },
    { label: 'BLADE DEFLECTS', value: String(summary.deflects), color: 'text-[#00e5ff]' },
    { label: 'PERFECT EVADES', value: String(summary.perfectEvades), color: 'text-[#38bdf8]' },
    { label: 'PEAK COMBO', value: `x${summary.bestCombo}`, color: 'text-[#fbbf24]' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Signal Lost Run Summary"
      data-testid="signal-lost-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060409]/86 p-4"
    >
      <div className="w-full max-w-xl bg-[#0b0e16] border border-[#ff2e4c]/70 shadow-2xl">
        {/* Header */}
        <div className="px-7 py-5 border-b border-slate-800 bg-[#140910]">
          <div className="font-mono text-[10px] tracking-[0.24em] text-[#ff2e4c] font-semibold">
            OPERATIVE KAEL-04 · VITALS FLATLINE
          </div>
          <h2 className="mt-1 text-3xl font-bold tracking-[0.16em] text-slate-50">
            SIGNAL LOST
          </h2>
        </div>

        {/* Stat Grid */}
        <div className="px-7 py-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
            {stats.map((s) => (
              <div
                key={s.label}
                className="bg-[#080c14] border border-slate-800 px-3.5 py-3 tabular-nums"
              >
                <div className="font-mono text-[9px] tracking-[0.15em] text-slate-500">
                  {s.label}
                </div>
                <div className={`mt-1 font-mono text-xl font-bold ${s.color}`}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between px-4 py-3 bg-[#080c14] border border-slate-800 font-mono text-xs tabular-nums">
            <span className="tracking-[0.14em] text-slate-400">TOTAL COMBAT XP EARNED</span>
            <span className="text-[#ff8a24] font-bold text-sm">
              +{summary.totalXpEarned.toLocaleString()} XP
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-7 py-4 border-t border-slate-800 bg-[#080c14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToRange}
              className="flex items-center gap-2 px-3.5 py-2 bg-[#111826] hover:bg-[#192438] border border-slate-700 text-slate-200 font-mono text-[11px] tracking-[0.12em] transition-colors cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#00e5ff]" />
              <span>SWITCH TO RANGE</span>
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="flex items-center gap-2 px-3.5 py-2 bg-[#111826] hover:bg-[#192438] border border-slate-700 text-slate-300 font-mono text-[11px] tracking-[0.12em] transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-slate-400" />
              <span>TITLE</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="redeploy-button"
            onClick={onRedeploy}
            className="flex items-center gap-2 px-6 py-2.5 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] font-semibold text-xs tracking-[0.14em] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>REDEPLOY [ENTER]</span>
          </button>
        </div>
      </div>
    </div>
  );
};
