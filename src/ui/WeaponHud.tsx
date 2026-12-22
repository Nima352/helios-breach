import React from 'react';
import type { DamageType, WeaponId } from '../types/combat';
import type { WeaponHudSnapshot } from '../types/game';
import { RARITY_META, type Currencies, type TurretHudState } from '../types/rpg';

interface WeaponHudProps {
  arsenal: WeaponHudSnapshot;
  turretState: TurretHudState;
  currencies: Currencies;
  onSelectWeapon: (id: WeaponId) => void;
  onToggleOrdnance: () => void;
  onDeployTurret: () => void;
}

const DAMAGE_TYPE_STYLE: Record<DamageType, { label: string; color: string }> = {
  kinetic: { label: 'KINETIC', color: 'text-slate-200' },
  thermal: { label: 'THERMAL', color: 'text-[#ff7a18]' },
  cryo: { label: 'CRYO', color: 'text-[#7dd3fc]' },
  arc: { label: 'ARC', color: 'text-[#00e5ff]' },
  plasma: { label: 'PLASMA', color: 'text-[#38e8ff]' },
  explosive: { label: 'EXPLOSIVE', color: 'text-[#fbbf24]' },
};

const WeaponSilhouette: React.FC<{ id: WeaponId; active: boolean; compact?: boolean }> = ({
  id,
  active,
  compact = false,
}) => {
  const stroke = active ? '#cbd5e1' : '#64748b';
  const fill = active ? '#1e293b' : '#111827';
  const w = compact ? 42 : 84;
  const h = compact ? 16 : 30;

  if (id === 'carbine') {
    return (
      <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M6 12 H24 L28 9 H60 L64 11 H78 V15 H63 L59 18 H46 L49 26 H41 L38 18 H26 L21 24 H13 L16 17 H6 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.3"
        />
        <rect x="33" y="11" width="24" height="2.2" fill="#00e5ff" />
        <rect x="42" y="19" width="5" height="5" fill="#ff7a18" />
      </svg>
    );
  }
  if (id === 'shotgun') {
    return (
      <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M6 13 H22 L27 9 H68 V13 H78 V17 H66 L62 19 H48 A7 7 0 0 1 36 19 H22 L15 24 H8 L12 17 H6 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.3"
        />
        <circle cx="42" cy="21" r="5" fill="#b9221c" stroke={stroke} strokeWidth="1" />
        <rect x="46" y="11.5" width="18" height="2.6" fill="#ff6a00" />
      </svg>
    );
  }
  if (id === 'railgun') {
    return (
      <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M4 13 H20 L25 9 H42 V11 H80 V13.5 H44 V16.5 H80 V19 H42 L37 22 H24 L18 25 H10 L13 18 H4 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.3"
        />
        <rect x="40" y="14" width="38" height="2" fill="#00e5ff" />
        <rect x="26" y="6.5" width="12" height="2.5" fill="#ff3b30" />
      </svg>
    );
  }
  if (id === 'arc_smg') {
    return (
      <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M14 12 H28 L32 9 H58 L64 11 H76 V13.5 H62 V16.5 H76 V19 H60 L54 19 H42 L44 26 H36 L34 19 H24 L19 24 H14 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.3"
        />
        <rect x="34" y="12.5" width="18" height="3.2" fill="#00e5ff" />
        <line x1="65" y1="12" x2="73" y2="18" stroke="#7dd3fc" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === 'plasma_blade') {
    return (
      <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
        <path d="M10 18 L24 14 L27 17 L13 22 Z" fill={fill} stroke={stroke} strokeWidth="1.3" />
        <rect x="22" y="11" width="4" height="9" transform="rotate(-14 22 11)" fill="#ff7a18" />
        <path d="M26 14 L76 6 L70 13 L28 18 Z" fill="#00e5ff" stroke="#e0f2fe" strokeWidth="1" />
      </svg>
    );
  }
  // micro_pod
  return (
    <svg width={w} height={h} viewBox="0 0 84 30" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="16" y="7" width="46" height="16" fill={fill} stroke={stroke} strokeWidth="1.3" />
      <rect x="20" y="5" width="32" height="3" fill="#ff7a18" />
      <polygon points="62,9 74,11.5 62,14" fill="#fbbf24" />
      <polygon points="62,16 74,18.5 62,21" fill="#fbbf24" />
      <rect x="24" y="11" width="18" height="2" fill="#ff3b30" />
    </svg>
  );
};

export const WeaponHud: React.FC<WeaponHudProps> = ({
  arsenal,
  turretState,
  currencies,
  onSelectWeapon,
  onToggleOrdnance,
  onDeployTurret,
}) => {
  const {
    activeState,
    activeWeaponId,
    activeConfigName,
    activeDesignation,
    activeDamageType,
    slots,
    ordnance,
    infiniteAmmo,
  } = arsenal;
  const dmgMeta = DAMAGE_TYPE_STYLE[activeDamageType];
  const isBlade = activeWeaponId === 'plasma_blade';
  const isOvercharged = activeState.overchargeTimer > 0;
  const ammoLow = !isBlade && !infiniteAmmo && !activeState.isReloading && activeState.ammo <= Math.max(1, Math.floor(activeState.maxAmmo * 0.25));

  const sweetStartPct = Math.round(activeState.activeReloadWindowStart * 100);
  const sweetWidthPct = Math.round(
    (activeState.activeReloadWindowEnd - activeState.activeReloadWindowStart) * 100,
  );
  const inSweetSpot =
    activeState.isReloading &&
    !activeState.activeReloadFailed &&
    activeState.reloadProgress >= activeState.activeReloadWindowStart &&
    activeState.reloadProgress <= activeState.activeReloadWindowEnd;

  const isSingularity = ordnance.activeType === 'singularity';
  const gCd = isSingularity ? ordnance.singularityCooldown : ordnance.fragCooldown;
  const gMaxCd = isSingularity ? ordnance.singularityMaxCooldown : ordnance.fragMaxCooldown;
  const gReady = gCd <= 0.01;
  const gReadyFrac = gReady ? 1 : Math.max(0, Math.min(1, 1 - gCd / gMaxCd));
  const gRadius = 15;
  const gCirc = 2 * Math.PI * gRadius;

  const turretReady =
    turretState.unlocked &&
    turretState.cooldownRemaining <= 0.05 &&
    turretState.activeCount < turretState.maxCount;
  const turretFrac = !turretState.unlocked
    ? 0
    : turretState.activeLifetimeRemaining > 0
      ? Math.max(0, Math.min(1, turretState.activeLifetimeRemaining / Math.max(1, turretState.activeLifetimeMax)))
      : turretReady
        ? 1
        : Math.max(0, Math.min(1, 1 - turretState.cooldownRemaining / Math.max(1, turretState.cooldownMax)));

  return (
    <div className="fixed bottom-6 right-6 flex flex-col items-end gap-2">
      {/* Compact Currency Readout Strip */}
      <div className="px-3 py-1 bg-[#0a0f18]/88 border border-slate-800/90 flex items-center gap-3 font-mono text-[10px] tabular-nums">
        <span className="text-slate-400">
          CR <strong className="text-[#ff9d00]">{currencies.credits.toLocaleString()}</strong>
        </span>
        <span className="text-slate-700">|</span>
        <span className="text-slate-400">
          SCRAP <strong className="text-slate-100">{currencies.scrap.toLocaleString()}</strong>
        </span>
        <span className="text-slate-700">|</span>
        <span className="text-slate-400">
          CORES <strong className="text-[#a855f7]">{currencies.riftCores}</strong>
        </span>
      </div>

      <div className="flex items-end gap-2">
        {/* Compact [C] Sentinel Auto-Turret Active Skill Chip */}
        <button
          type="button"
          tabIndex={-1}
          data-testid="turret-chip"
          data-unlocked={turretState.unlocked}
          data-active-count={turretState.activeCount}
          aria-label="Deploy Sentinel Auto-Turret"
          onClick={(e) => {
            e.currentTarget.blur();
            if (turretState.unlocked) onDeployTurret();
          }}
          className={`pointer-events-auto w-[96px] bg-[#0a0f18]/88 border px-2.5 py-2.5 flex flex-col items-center justify-between gap-1.5 transition-colors ${
            !turretState.unlocked
              ? 'border-slate-800/80 opacity-65 cursor-default'
              : turretState.activeCount > 0
                ? 'border-[#00e5ff] bg-[#0b1b26]/95 cursor-pointer'
                : turretReady
                  ? 'border-[#10b981] hover:border-[#34d399] cursor-pointer'
                  : 'border-slate-700/80 cursor-pointer'
          }`}
        >
          <div className="w-full flex items-center justify-between font-mono text-[9px] tracking-[0.12em]">
            <span className={turretState.unlocked ? 'text-[#10b981] font-bold' : 'text-slate-500 font-bold'}>
              [C]
            </span>
            <span className="text-slate-400 tabular-nums">
              {turretState.unlocked ? `${turretState.activeCount}/${turretState.maxCount}` : 'E5'}
            </span>
          </div>

          <div className="relative w-10 h-10 flex items-center justify-center">
            <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90">
              <circle cx="20" cy="20" r={gRadius} fill="none" stroke="#1e293b" strokeWidth="2.5" />
              <circle
                cx="20"
                cy="20"
                r={gRadius}
                fill="none"
                stroke={
                  !turretState.unlocked
                    ? '#334155'
                    : turretState.activeCount > 0
                      ? '#00e5ff'
                      : '#10b981'
                }
                strokeWidth="2.5"
                strokeDasharray={gCirc}
                strokeDashoffset={gCirc * (1 - turretFrac)}
              />
            </svg>
            <span
              className={`absolute font-mono text-[8.5px] font-bold tracking-[0.04em] tabular-nums ${
                !turretState.unlocked
                  ? 'text-slate-500'
                  : turretState.activeCount > 0
                    ? 'text-[#00e5ff]'
                    : turretReady
                      ? 'text-[#10b981]'
                      : 'text-slate-300'
              }`}
            >
              {!turretState.unlocked
                ? 'LOCK'
                : turretState.activeCount > 0
                  ? `${Math.ceil(turretState.activeLifetimeRemaining)}s`
                  : turretReady
                    ? 'RDY'
                    : `${Math.ceil(turretState.cooldownRemaining)}s`}
            </span>
          </div>

          <div className="font-mono text-[9px] tracking-[0.1em] text-slate-300 whitespace-nowrap">
            {turretState.arcUpgraded ? 'ARC SENTRY' : 'TURRET'}
          </div>
        </button>

        {/* Compact Tactical Grenade Module Chip ([G] FRAG / SINGULARITY + [T] SWAP) */}
        <button
          type="button"
          tabIndex={-1}
          data-testid="ordnance-chip"
          data-ordnance-type={ordnance.activeType}
          aria-label={`Swap Tactical Grenade (Current: ${isSingularity ? 'Singularity Pulse' : 'HE-Frag Cluster'})`}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleOrdnance();
          }}
          className={`pointer-events-auto w-[98px] bg-[#0a0f18]/88 border px-2.5 py-2.5 flex flex-col items-center justify-between gap-1.5 transition-colors cursor-pointer ${
            ordnance.isAiming
              ? isSingularity
                ? 'border-[#a855f7] bg-[#1b102c]/95'
                : 'border-[#ff6a00] bg-[#24140b]/95'
              : 'border-slate-700/80 hover:border-slate-500'
          }`}
        >
          <div className="w-full flex items-center justify-between font-mono text-[9px] tracking-[0.12em]">
            <span className={isSingularity ? 'text-[#c084fc] font-bold' : 'text-[#ff8a24] font-bold'}>
              [G]
            </span>
            <span className="text-slate-400">[T] SWAP</span>
          </div>

          <div className="relative w-10 h-10 flex items-center justify-center">
            <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90">
              <circle cx="20" cy="20" r={gRadius} fill="none" stroke="#1e293b" strokeWidth="2.5" />
              <circle
                cx="20"
                cy="20"
                r={gRadius}
                fill="none"
                stroke={isSingularity ? '#a855f7' : '#ff6a00'}
                strokeWidth="2.5"
                strokeDasharray={gCirc}
                strokeDashoffset={gCirc * (1 - gReadyFrac)}
              />
            </svg>
            <span
              className={`absolute font-mono text-[9px] font-bold tracking-[0.06em] tabular-nums ${
                gReady ? (isSingularity ? 'text-[#c084fc]' : 'text-[#ff8a24]') : 'text-slate-300'
              }`}
            >
              {gReady ? (isSingularity ? 'VOID' : 'FRAG') : `${Math.ceil(gCd)}s`}
            </span>
          </div>

          <div className="font-mono text-[9px] tracking-[0.1em] text-slate-300 whitespace-nowrap">
            {isSingularity ? 'SINGULARITY' : 'HE-FRAG'}
          </div>
        </button>

        {/* Expanded Active Weapon Readout Panel */}
        <div className="w-[360px] bg-[#0a0f18]/88 border border-slate-700/80 px-4 py-3">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] whitespace-nowrap">
              <span className={dmgMeta.color}>{dmgMeta.label}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 truncate">{activeDesignation}</span>
            </div>
            <div
              data-testid="active-weapon-name"
              className="text-sm font-semibold tracking-[0.08em] text-slate-50 whitespace-nowrap"
            >
              {activeConfigName}
            </div>
          </div>

          <WeaponSilhouette id={activeWeaponId} active />
        </div>

        {/* Ammo / Combo / Lock Counter + Status */}
        <div
          data-testid="ammo-counter"
          data-ammo={activeState.ammo}
          data-weapon-id={activeWeaponId}
          className="flex items-baseline justify-between mb-1.5"
        >
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            {isBlade ? (
              <>
                <span className="text-2xl font-bold leading-none text-[#00e5ff]">
                  COMBO {activeState.comboStep}/3
                </span>
              </>
            ) : (
              <>
                <span
                  className={`text-3xl font-bold leading-none ${
                    isOvercharged || infiniteAmmo
                      ? 'text-[#00e5ff]'
                      : activeState.isReloading
                        ? 'text-[#38bdf8]'
                        : ammoLow
                          ? 'text-[#ff7a18]'
                          : 'text-slate-50'
                  }`}
                >
                  {infiniteAmmo ? '∞' : String(activeState.ammo).padStart(2, '0')}
                </span>
                <span className="text-sm text-slate-500">/</span>
                <span className="text-sm text-slate-400">
                  {infiniteAmmo ? 'INF' : String(activeState.maxAmmo).padStart(2, '0')}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 font-mono text-[10px] tracking-[0.12em] whitespace-nowrap">
            {isOvercharged ? (
              <span className="text-[#00e5ff] font-bold">
                OVERCHARGE +20% ({activeState.overchargeTimer.toFixed(1)}s)
              </span>
            ) : activeState.isReloading ? (
              <span className={inSweetSpot ? 'text-[#00e5ff] font-bold' : 'text-slate-300'}>
                {inSweetSpot
                  ? 'PRESS [R] PERFECT!'
                  : activeState.activeReloadFailed
                    ? 'RELOAD JAMMED'
                    : 'RELOADING [R]'}
              </span>
            ) : activeWeaponId === 'railgun' ? (
              <span className="text-[#ff5a4f]">
                {activeState.isCharging
                  ? `CHARGE ${Math.round(activeState.chargeProgress * 100)}%`
                  : 'HOLD LMB CHARGE'}
              </span>
            ) : activeWeaponId === 'micro_pod' ? (
              <span className="text-[#fbbf24]">
                {activeState.lockCount > 0
                  ? `LOCK ${activeState.lockCount}/6`
                  : 'HOLD LMB LOCK (6)'}
              </span>
            ) : isBlade ? (
              <span className="text-[#38bdf8]">RMB / F QUICK-MELEE</span>
            ) : (
              <span className="text-slate-400">[R] ACTIVE RELOAD</span>
            )}
          </div>
        </div>

        {/* Capacity / Active Reload Bar with Cyan Sweet-Spot Segment (55% - 72%) */}
        <div className="relative h-2 w-full bg-slate-900 border border-slate-800 overflow-hidden mb-2.5">
          {activeState.isReloading && !activeState.activeReloadFailed && (
            <div
              className="absolute top-0 bottom-0 bg-[#00e5ff]/25 border-x border-[#00e5ff]"
              style={{ left: `${sweetStartPct}%`, width: `${sweetWidthPct}%` }}
            />
          )}
          <div
            className={`h-full ${
              isOvercharged
                ? 'bg-[#00e5ff]'
                : activeState.isReloading
                  ? inSweetSpot
                    ? 'bg-[#38f2ff]'
                    : 'bg-[#ff8a24]'
                  : activeWeaponId === 'railgun' && activeState.isCharging
                    ? 'bg-[#ff3b30]'
                    : ammoLow
                      ? 'bg-[#ff7a18]'
                      : 'bg-slate-200'
            }`}
            style={{
              width: `${
                activeState.isReloading
                  ? Math.round(activeState.reloadProgress * 100)
                  : activeWeaponId === 'railgun' && activeState.isCharging
                    ? Math.round(activeState.chargeProgress * 100)
                    : Math.round((activeState.ammo / Math.max(1, activeState.maxAmmo)) * 100)
              }%`,
            }}
          />
        </div>

        {/* Footer Row: Phase 4 Mod Slots + Quick-Melee Indicator */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800/90 font-mono text-[10px]">
          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="tracking-[0.12em]">MODS</span>
            {activeState.modSlots.map((slot) => (
              <span
                key={slot.slotIndex}
                title={`${slot.label} Mod Slot`}
                className={`inline-block w-2.5 h-2.5 border ${
                  slot.modId
                    ? 'bg-[#00e5ff] border-[#00e5ff]'
                    : 'bg-slate-900 border-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 text-slate-400 whitespace-nowrap">
            <span>BLADE [RMB/F]</span>
            <div className="w-14 h-1.5 bg-slate-900 border border-slate-800 overflow-hidden">
              <div
                className={`h-full ${arsenal.meleeReady ? 'bg-[#00e5ff]' : 'bg-[#ff8a24]/70'}`}
                style={{ width: `${Math.round(arsenal.meleeCooldownProgress * 100)}%` }}
              />
            </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6-Slot Horizontal Arsenal Dock (1-6, Wheel, Q) */}
      <div className="flex items-center gap-1.5 pointer-events-auto">
        {slots.map((slot) => {
          const isActive = slot.id === activeWeaponId;
          return (
            <button
              key={slot.id}
              type="button"
              tabIndex={-1}
              data-testid={`weapon-slot-${slot.slotNumber}`}
              aria-label={`Equip Slot ${slot.slotNumber} ${slot.name}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectWeapon(slot.id);
              }}
              className={`relative w-[57px] h-[44px] px-1.5 py-1 border flex flex-col items-center justify-between transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#131d2d]/95 border-[#ff8a24] text-slate-100'
                  : 'bg-[#080d16]/86 border-slate-800 hover:border-slate-600 text-slate-400'
              }`}
            >
              <div className="w-full flex items-center justify-between font-mono text-[9px] leading-none">
                <span className={isActive ? 'text-[#ff8a24] font-bold' : 'text-slate-500'}>
                  {slot.slotNumber}
                </span>
                <span className="tabular-nums text-slate-400">
                  {slot.id === 'plasma_blade' ? '∞' : slot.ammo}
                </span>
              </div>
              <WeaponSilhouette id={slot.id} active={isActive} compact />
              <div
                className="absolute bottom-0 left-0 right-0 h-[2px]"
                style={{
                  backgroundColor: slot.overcharged
                    ? '#00e5ff'
                    : RARITY_META[slot.rarity]?.hex ?? '#64748b',
                }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
