import React, { useEffect, useState } from 'react';
import type { BossIntroBannerState, BossTelemetrySnapshot } from '../types/bosses';

interface BossHUDProps {
  boss: BossTelemetrySnapshot | null;
  introBanner: BossIntroBannerState | null;
}

export const BossHUD: React.FC<BossHUDProps> = ({ boss, introBanner }) => {
  // Delayed white damage-drain trail behind the crimson HP bar
  const [trailPct, setTrailPct] = useState(100);
  const currentHpPct = boss && boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) : 100;

  useEffect(() => {
    if (!boss) {
      setTrailPct(100);
      return;
    }
    if (currentHpPct >= trailPct) {
      setTrailPct(currentHpPct);
      return;
    }
    const timer = window.setTimeout(() => {
      setTrailPct(currentHpPct);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [boss?.bossId, currentHpPct, trailPct]);

  return (
    <>
      {/* TOP-CENTER MULTI-PHASE BOSS TELEMETRY FRAME */}
      {boss && (
        <div
          data-testid="bespoke-boss-hud"
          className="pointer-events-none fixed left-1/2 top-[64px] z-20 w-[500px] max-w-[78vw] -translate-x-1/2 select-none"
        >
          <div className="border border-slate-700/80 bg-[#0b1019]/92 px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.72)]">
            {/* Row 1: Designation, Subtitle, Phase Pips & Active Cast */}
            <div className="mb-1.5 flex items-baseline justify-between gap-2.5">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-bold tracking-[0.18em] text-amber-400">
                  ACT {boss.act === 1 ? 'I' : boss.act === 2 ? 'II' : 'III'}
                </span>
                <span className="shrink-0 whitespace-nowrap font-mono text-[14px] font-black tracking-[0.12em] text-slate-100">
                  {boss.name}
                </span>
                <span className="hidden sm:inline truncate font-mono text-[9.5px] tracking-[0.12em] text-slate-400">
                  // {boss.subtitle}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                <span className="font-mono text-[10px] tracking-[0.16em] text-slate-400">
                  LVL {boss.level}
                </span>
                <div className="flex items-center gap-1" aria-label={`Phase ${boss.phase} of ${boss.totalPhases}`}>
                  {Array.from({ length: boss.totalPhases }).map((_, idx) => {
                    const phaseNum = idx + 1;
                    const reached = phaseNum <= boss.phase;
                    return (
                      <span
                        key={phaseNum}
                        className={`h-2 w-4 border ${
                          reached
                            ? boss.phase === boss.totalPhases
                              ? 'border-amber-300 bg-amber-400'
                              : 'border-rose-400 bg-rose-500'
                            : 'border-slate-600 bg-slate-900'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Optional Cyan Shield Bar */}
            {boss.maxShield > 0 && (
              <div className="mb-1 h-1.5 w-full overflow-hidden bg-slate-900/90 border border-cyan-900/60">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (boss.shield / boss.maxShield) * 100))}%`,
                  }}
                />
              </div>
            )}

            {/* Main Crimson HP Bar + Delayed White Trail + Phase Threshold Ticks */}
            <div className="relative h-3.5 w-full overflow-hidden border border-rose-950/90 bg-slate-950">
              {/* Delayed white drain trail */}
              <div
                className="absolute inset-y-0 left-0 bg-slate-100/80 transition-[width] duration-500 ease-out"
                style={{ width: `${trailPct}%` }}
              />
              {/* Live Crimson HP fill */}
              <div
                className={`absolute inset-y-0 left-0 transition-[width] duration-100 ${
                  boss.invulnerableReason
                    ? 'bg-amber-400'
                    : boss.isStaggered
                      ? 'bg-rose-400'
                      : 'bg-gradient-to-r from-rose-700 via-rose-600 to-rose-500'
                }`}
                style={{ width: `${currentHpPct}%` }}
              />
              {/* Phase Threshold Tick Marks */}
              {boss.phaseThresholds.map((th) => (
                <div
                  key={th}
                  className="absolute inset-y-0 w-[2px] bg-[#090d14]"
                  style={{ left: `${th * 100}%` }}
                />
              ))}
              {/* Numeric HP Readout */}
              <div className="absolute inset-0 flex items-center justify-between px-2 font-mono text-[9px] font-bold tracking-[0.14em] text-white/95 drop-shadow">
                <span>
                  {boss.invulnerableReason
                    ? `AEGIS LOCKED // ${boss.invulnerableReason}`
                    : boss.activeCastName
                      ? `CAST // ${boss.activeCastName}`
                      : `PHASE ${boss.phase}/${boss.totalPhases}`}
                </span>
                <span>
                  {boss.hp.toLocaleString()} / {boss.maxHp.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Stagger / Posture Break Bar */}
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className={`shrink-0 font-mono text-[9px] font-bold tracking-[0.18em] ${
                  boss.isStaggered ? 'text-amber-300' : 'text-amber-500/85'
                }`}
              >
                {boss.isStaggered
                  ? `STAGGERED — 1.85x DMG (${boss.staggerRemaining.toFixed(1)}s)`
                  : `POSTURE ${boss.posture}%`}
              </span>
              <div className="relative h-1.5 flex-1 overflow-hidden border border-amber-900/70 bg-slate-950">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    boss.isStaggered ? 'bg-yellow-300' : 'bg-amber-500'
                  }`}
                  style={{
                    width: boss.isStaggered
                      ? `${Math.max(0, Math.min(100, (boss.staggerRemaining / boss.staggerDuration) * 100))}%`
                      : `${Math.max(0, Math.min(100, (boss.posture / boss.maxPosture) * 100))}%`,
                  }}
                />
              </div>
              {boss.weakpointsTotal > 0 && (
                <span className="shrink-0 font-mono text-[9px] tracking-[0.14em] text-cyan-300">
                  WP {boss.weakpointsRemaining}/{boss.weakpointsTotal}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2.2s CINEMATIC LOWER-THIRD BOSS AWAKENING TITLE PLATE */}
      {introBanner && (
        <div
          data-testid="boss-intro-banner"
          className="pointer-events-none fixed bottom-6 left-[372px] z-30 select-none"
          style={{
            opacity:
              introBanner.progress < 0.14
                ? introBanner.progress / 0.14
                : introBanner.progress > 0.84
                  ? Math.max(0, (1 - introBanner.progress) / 0.16)
                  : 1,
            transform: `translateX(${
              introBanner.progress < 0.14 ? (1 - introBanner.progress / 0.14) * -36 : 0
            }px)`,
          }}
        >
          <div
            className="border-l-4 bg-[#090d16]/94 px-5 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
            style={{ borderLeftColor: introBanner.accentHex }}
          >
            <div className="font-mono text-[10px] font-bold tracking-[0.26em] text-slate-400">
              {introBanner.actLabel}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-black tracking-[0.18em] text-slate-100">
              {introBanner.name}
            </div>
            <div
              className="mt-0.5 font-mono text-[11px] font-bold tracking-[0.24em]"
              style={{ color: introBanner.accentHex }}
            >
              {introBanner.subtitle}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
