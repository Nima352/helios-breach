import React, { useEffect, useRef, useState } from 'react';
import type { BossThreatSnapshot } from '../types/enemies';
import { ELITE_AFFIX_CATALOG } from '../engine/enemies/EnemyRegistry';

interface BossThreatBarProps {
  bossBar: BossThreatSnapshot;
}

export const BossThreatBar: React.FC<BossThreatBarProps> = ({ bossBar }) => {
  const hpPct = Math.max(0, Math.min(100, (bossBar.hp / Math.max(1, bossBar.maxHp)) * 100));
  const shieldPct =
    bossBar.maxShield > 0
      ? Math.max(0, Math.min(100, (bossBar.shield / Math.max(1, bossBar.maxShield)) * 100))
      : 0;

  // Delayed white damage-drain trail
  const [trailPct, setTrailPct] = useState(hpPct);
  const lastEnemyRef = useRef(bossBar.enemyId);

  useEffect(() => {
    if (lastEnemyRef.current !== bossBar.enemyId) {
      lastEnemyRef.current = bossBar.enemyId;
      setTrailPct(hpPct);
      return;
    }
    if (hpPct >= trailPct) {
      setTrailPct(hpPct);
      return;
    }
    const timer = window.setTimeout(() => {
      setTrailPct(hpPct);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [bossBar.enemyId, hpPct, trailPct]);

  return (
    <div
      data-testid="boss-threat-bar"
      data-enemy-id={bossBar.enemyId}
      className="fixed top-5 left-1/2 -translate-x-1/2 z-20 w-[440px] max-w-[calc(100vw-32rem)] pointer-events-none"
    >
      <div className="bg-[#080c14]/92 border border-slate-700/85 px-4 py-2.5">
        {/* Header Row: Classification + Name + Level */}
        <div className="flex items-baseline justify-between gap-2 mb-1.5">
          <div className="flex items-baseline gap-2 min-w-0">
            <span
              className={`font-mono text-[10px] font-bold tracking-[0.18em] shrink-0 ${
                bossBar.isBoss ? 'text-[#ff2e4c]' : 'text-[#ff8a24]'
              }`}
            >
              {bossBar.isBoss ? 'APEX THREAT' : 'ELITE HOSTILE'}
            </span>
            <span className="font-mono text-xs font-bold tracking-[0.12em] text-slate-50 truncate">
              {bossBar.name}
            </span>
          </div>
          <span className="font-mono text-[10px] tracking-[0.14em] text-slate-400 tabular-nums shrink-0">
            LVL {String(bossBar.level).padStart(2, '0')} · {Math.ceil(bossBar.hp)}/{bossBar.maxHp}
          </span>
        </div>

        {/* Affix Tags (Flat sharp-edged industrial tags — zero pills) */}
        {bossBar.affixes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            {bossBar.affixes.map((affixId) => {
              const cfg = ELITE_AFFIX_CATALOG[affixId];
              return (
                <span
                  key={affixId}
                  className="px-1.5 py-0.5 bg-[#0f1623] border font-mono text-[9px] font-bold tracking-[0.14em]"
                  style={{
                    borderColor: cfg.cssColor,
                    color: cfg.cssColor,
                  }}
                >
                  {cfg.label}
                </span>
              );
            })}
          </div>
        )}

        {/* Cyan Shield Bar (when present) */}
        {bossBar.maxShield > 0 && (
          <div className="h-1.5 w-full bg-slate-900 border border-slate-800 mb-1 overflow-hidden">
            <div
              className="h-full bg-[#00d4ff] transition-[width] duration-100"
              style={{ width: `${shieldPct}%` }}
            />
          </div>
        )}

        {/* Crimson HP Bar with Delayed White Damage-Drain Trail */}
        <div className="relative h-2.5 w-full bg-[#12090e] border border-[#ff2e4c]/45 overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-slate-100/85 transition-[width] duration-300 ease-out"
            style={{ width: `${trailPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 bg-[#ff2e4c]"
            style={{ width: `${hpPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
