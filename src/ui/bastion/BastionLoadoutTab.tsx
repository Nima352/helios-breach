import React, { useMemo, useState } from 'react';
import { Lock, Unlock, Trash2, ArrowUpRight, Shield, Cpu, Layers, Crosshair } from 'lucide-react';
import {
  RARITY_META,
  type EffectivePlayerStats,
  type ExoGearInstance,
  type ExoSlotType,
  type InventoryGearItem,
  type ItemAffix,
  type PlayerRPGState,
  type WeaponInstance,
} from '../../types/rpg';
import { WEAPON_CATALOG, WEAPON_ORDER } from '../../engine/weapons/WeaponCatalog';

interface BastionLoadoutTabProps {
  rpg: PlayerRPGState;
  effectiveStats: EffectivePlayerStats;
  onEquipItem: (uid: string) => void;
  onToggleLock: (uid: string) => void;
  onScrapItem: (uid: string) => void;
  onOpenInForge: (uid: string) => void;
}

const EXO_SLOT_META: Record<ExoSlotType, { label: string; short: string }> = {
  exo_frame: { label: 'EXO-FRAME', short: 'FRAME' },
  shield_core: { label: 'SHIELD CORE', short: 'SHIELD' },
  neural_implant: { label: 'NEURAL IMPLANT', short: 'NEURAL' },
};

const EXO_ORDER: ExoSlotType[] = ['exo_frame', 'shield_core', 'neural_implant'];

function formatAffix(a: ItemAffix): string {
  const sign = a.value >= 0 ? '+' : '';
  return `${sign}${a.value}${a.isPct ? '%' : ''} ${a.label}`;
}

export const BastionLoadoutTab: React.FC<BastionLoadoutTabProps> = ({
  rpg,
  effectiveStats,
  onEquipItem,
  onToggleLock,
  onScrapItem,
  onOpenInForge,
}) => {
  const [filter, setFilter] = useState<'all' | 'weapon' | 'exo'>('all');
  const [hoveredUid, setHoveredUid] = useState<string | null>(null);

  const filteredInventory = useMemo(() => {
    return rpg.inventory.filter((it) => {
      if (filter === 'all') return true;
      return it.kind === filter;
    });
  }, [rpg.inventory, filter]);

  const inspectedItem: InventoryGearItem | null = useMemo(() => {
    if (!hoveredUid) return filteredInventory[0] ?? null;
    return rpg.inventory.find((it) => it.uid === hoveredUid) ?? filteredInventory[0] ?? null;
  }, [hoveredUid, rpg.inventory, filteredInventory]);

  const compareBaseline: InventoryGearItem | null = useMemo(() => {
    if (!inspectedItem) return null;
    if (inspectedItem.kind === 'weapon') {
      return rpg.equippedWeapons[inspectedItem.weaponId];
    }
    return rpg.equippedExo[inspectedItem.slot];
  }, [inspectedItem, rpg.equippedWeapons, rpg.equippedExo]);

  const activeWeaponStats = effectiveStats.weapons.carbine;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0">
      {/* LEFT COLUMN: Equipped 6 Weapons + 3 Exo-Gear Slots + Live Computed Stats */}
      <div className="lg:col-span-7 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Live Power Score + Operative Stat Readout */}
        <div className="bg-[#0a101b] border border-slate-800 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-800/90">
            <div>
              <div className="font-mono text-[9px] tracking-[0.2em] text-slate-400">
                OPERATIVE COMBAT RATING
              </div>
              <div
                data-testid="loadout-power-score"
                className="font-mono text-xl font-bold tracking-[0.08em] text-[#ff9d00] tabular-nums"
              >
                PS {effectiveStats.powerScore.toLocaleString()}
              </div>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-3 gap-y-1 font-mono text-[10px] tabular-nums">
              <div>
                <div className="text-[8.5px] text-slate-500">MAX HP</div>
                <div className="text-slate-100 font-bold">{effectiveStats.maxHp}</div>
              </div>
              <div>
                <div className="text-[8.5px] text-slate-500">SHIELD</div>
                <div className="text-[#00e5ff] font-bold">{effectiveStats.maxShield}</div>
              </div>
              <div>
                <div className="text-[8.5px] text-slate-500">ARMOR DR</div>
                <div className="text-slate-200 font-bold">
                  {Math.round(effectiveStats.armorDamageReduction * 100)}%
                </div>
              </div>
              <div>
                <div className="text-[8.5px] text-slate-500">SPEED</div>
                <div className="text-slate-200 font-bold">
                  {Math.round(effectiveStats.moveSpeedMult * 100)}%
                </div>
              </div>
              <div>
                <div className="text-[8.5px] text-slate-500">CRIT</div>
                <div className="text-[#ff8a24] font-bold">
                  {Math.round(activeWeaponStats.critChance * 100)}%
                </div>
              </div>
              <div>
                <div className="text-[8.5px] text-slate-500">LUCK</div>
                <div className="text-[#10b981] font-bold">
                  +{Math.round(effectiveStats.rarityLuckBonus * 100)}%
                </div>
              </div>
            </div>
          </div>

          {/* 3 Exo-Gear Slots */}
          <div className="font-mono text-[9px] tracking-[0.18em] text-slate-400 mb-1.5 flex items-center gap-1.5">
            <Shield className="w-3 h-3 text-[#00e5ff]" />
            <span>EQUIPPED EXO-RIG MODULES</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {EXO_ORDER.map((slotKey) => {
              const exo: ExoGearInstance = rpg.equippedExo[slotKey];
              const meta = RARITY_META[exo.rarity];
              const isOverlord = exo.rarity === 'overlord';
              return (
                <div
                  key={slotKey}
                  data-testid={`equipped-exo-${slotKey}`}
                  data-rarity={exo.rarity}
                  className={`border p-2.5 flex flex-col justify-between gap-1.5 ${
                    isOverlord ? 'bg-[#171207]' : 'bg-[#070b13]'
                  }`}
                  style={{ borderColor: isOverlord ? '#ffd700' : `${meta.hex}66` }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 font-mono text-[9px] tracking-[0.12em]">
                      <span className="text-slate-400">{EXO_SLOT_META[slotKey].label}</span>
                      <span style={{ color: meta.hex }} className="font-bold">
                        {meta.label}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] font-bold text-slate-100 mt-0.5 truncate">
                      {exo.name}
                      {exo.upgradeRank > 0 && (
                        <span className="text-[#ff9d00] ml-1">+{exo.upgradeRank}</span>
                      )}
                    </div>
                    <div className="font-mono text-[9.5px] text-slate-400 mt-0.5 tabular-nums">
                      LVL {exo.level} · PR <strong className="text-slate-100">{exo.powerRating}</strong>
                    </div>
                    <div className="font-mono text-[9px] text-[#00e5ff] mt-1">
                      {exo.baseHp > 0 && `+${Math.round(exo.baseHp * (1 + exo.upgradeRank * 0.08))} HP `}
                      {exo.baseShield > 0 && `+${Math.round(exo.baseShield * (1 + exo.upgradeRank * 0.08))} SHD `}
                      {exo.baseArmor > 0 && `+${Math.round(exo.baseArmor * (1 + exo.upgradeRank * 0.08))} ARM`}
                    </div>
                    {exo.affixes.length > 0 && (
                      <div className="mt-1 space-y-0.5 font-mono text-[9px] text-slate-300">
                        {exo.affixes.map((a, idx) => (
                          <div key={idx} className="truncate">
                            {formatAffix(a)}
                          </div>
                        ))}
                      </div>
                    )}
                    {exo.legendaryPerk && (
                      <div
                        className="mt-1 font-mono text-[9px] leading-snug"
                        style={{ color: isOverlord ? '#ffd700' : '#ff9d00' }}
                      >
                        ★ {exo.legendaryPerk}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onOpenInForge(exo.uid)}
                      className="font-mono text-[9px] tracking-[0.12em] text-[#ff8a24] hover:text-[#ffaa4c] flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>FORGE</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={exo.locked ? 'Unlock item' : 'Lock item'}
                      onClick={() => onToggleLock(exo.uid)}
                      className="text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      {exo.locked ? (
                        <Lock className="w-3 h-3 text-[#ff9d00]" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6 Equipped Weapons Grid */}
        <div className="bg-[#0a101b] border border-slate-800 p-3">
          <div className="font-mono text-[9px] tracking-[0.18em] text-slate-400 mb-2 flex items-center gap-1.5">
            <Crosshair className="w-3 h-3 text-[#ff8a24]" />
            <span>EQUIPPED ARSENAL (SLOTS 1–6)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {WEAPON_ORDER.map((wid) => {
              const w: WeaponInstance = rpg.equippedWeapons[wid];
              const cfg = WEAPON_CATALOG[wid];
              const meta = RARITY_META[w.rarity];
              const installedMods = Object.values(w.mods).filter(Boolean).length;
              const isOverlord = w.rarity === 'overlord';
              return (
                <div
                  key={wid}
                  data-testid={`equipped-weapon-${wid}`}
                  data-rarity={w.rarity}
                  className={`border p-2.5 flex flex-col justify-between gap-1.5 ${
                    isOverlord ? 'bg-[#171207]' : 'bg-[#070b13]'
                  }`}
                  style={{ borderColor: isOverlord ? '#ffd700' : `${meta.hex}70` }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[9px] tracking-[0.12em]">
                      <span className="text-slate-400">
                        [{cfg.slotNumber}] {cfg.designation}
                      </span>
                      <span style={{ color: meta.hex }} className="font-bold">
                        {meta.label}
                      </span>
                    </div>
                    <div className="font-mono text-[11.5px] font-bold text-slate-50 mt-0.5 truncate">
                      {w.name}
                      {w.upgradeRank > 0 && (
                        <span className="text-[#ff9d00] ml-1">+{w.upgradeRank}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-400 mt-0.5 tabular-nums">
                      <span>
                        LVL {w.level} · PR <strong className="text-slate-100">{w.powerRating}</strong>
                      </span>
                      <span className="text-[#00e5ff]">MODS {installedMods}/3</span>
                    </div>
                    {w.affixes.length > 0 && (
                      <div className="mt-1 space-y-0.5 font-mono text-[9px] text-slate-300">
                        {w.affixes.slice(0, 3).map((a, idx) => (
                          <div key={idx} className="truncate">
                            {formatAffix(a)}
                          </div>
                        ))}
                      </div>
                    )}
                    {w.legendaryPerk && (
                      <div
                        className="mt-1 font-mono text-[9px] leading-snug"
                        style={{ color: isOverlord ? '#ffd700' : '#ff9d00' }}
                      >
                        ★ {w.legendaryPerk}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => onOpenInForge(w.uid)}
                      className="font-mono text-[9px] tracking-[0.12em] text-[#ff8a24] hover:text-[#ffaa4c] flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>FORGE &amp; MODS</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={w.locked ? 'Unlock weapon' : 'Lock weapon'}
                      onClick={() => onToggleLock(w.uid)}
                      className="text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      {w.locked ? (
                        <Lock className="w-3 h-3 text-[#ff9d00]" />
                      ) : (
                        <Unlock className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Inventory Stash + Live Side-by-Side Comparison */}
      <div className="lg:col-span-5 flex flex-col gap-3 min-h-0">
        {/* Inventory Header + Filter Tabs */}
        <div className="bg-[#0a101b] border border-slate-800 p-3 flex flex-col flex-1 min-h-0">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
            <div className="font-mono text-[10px] tracking-[0.16em] text-slate-200 font-bold flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#00e5ff]" />
              <span>CARGO STASH ({rpg.inventory.length})</span>
            </div>
            <div className="flex items-center gap-1 font-mono text-[9.5px]">
              {(['all', 'weapon', 'exo'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-2 py-0.5 border uppercase tracking-[0.1em] cursor-pointer ${
                    filter === f
                      ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff] font-bold'
                      : 'bg-[#070b13] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Inventory List */}
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[160px]">
            {filteredInventory.length === 0 ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center p-4 border border-dashed border-slate-800">
                <Cpu className="w-5 h-5 text-slate-600 mb-2" />
                <div className="font-mono text-[10px] tracking-[0.14em] text-slate-400">
                  NO UNEQUIPPED GEAR IN STASH
                </div>
                <div className="font-mono text-[9px] text-slate-500 mt-1">
                  ELIMINATE HOSTILES OR USE [B] LAB TO DROP LOOT, THEN PRESS [E] TO COLLECT.
                </div>
              </div>
            ) : (
              filteredInventory.map((item, idx) => {
                const meta = RARITY_META[item.rarity];
                const equippedMatch =
                  item.kind === 'weapon'
                    ? rpg.equippedWeapons[item.weaponId]
                    : rpg.equippedExo[item.slot];
                const delta = item.powerRating - equippedMatch.powerRating;
                const isSelected = inspectedItem?.uid === item.uid;
                const isOverlord = item.rarity === 'overlord';
                return (
                  <div
                    key={item.uid}
                    data-testid={`inv-item-${idx}`}
                    data-rarity={item.rarity}
                    onMouseEnter={() => setHoveredUid(item.uid)}
                    onClick={() => setHoveredUid(item.uid)}
                    className={`border p-2.5 transition-colors ${
                      isOverlord
                        ? isSelected
                          ? 'bg-[#211a09]'
                          : 'bg-[#161106]'
                        : isSelected
                          ? 'bg-[#0e1726]'
                          : 'bg-[#070b13]'
                    }`}
                    style={{
                      borderColor: isSelected || isOverlord ? meta.hex : `${meta.hex}55`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em]">
                          <span style={{ color: meta.hex }} className="font-bold">
                            {meta.label}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400 uppercase">
                            {item.kind === 'weapon'
                              ? WEAPON_CATALOG[item.weaponId].name
                              : EXO_SLOT_META[item.slot].short}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] font-bold text-slate-100 truncate mt-0.5">
                          {item.name}
                          {item.upgradeRank > 0 && (
                            <span className="text-[#ff9d00] ml-1">+{item.upgradeRank}</span>
                          )}
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-[11px] font-bold text-slate-100">
                          PR {item.powerRating}
                        </div>
                        <div
                          className={`text-[9.5px] font-bold ${
                            delta > 0
                              ? 'text-[#10b981]'
                              : delta < 0
                                ? 'text-[#ff526b]'
                                : 'text-slate-400'
                          }`}
                        >
                          {delta > 0 ? `+${delta} PR` : delta < 0 ? `${delta} PR` : 'EVEN'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
                      <button
                        type="button"
                        data-testid={`inv-equip-${idx}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEquipItem(item.uid);
                        }}
                        className="px-2.5 py-1 bg-[#ff6a00] hover:bg-[#ff852e] text-[#080b11] font-mono text-[9.5px] font-bold tracking-[0.12em] cursor-pointer"
                      >
                        EQUIP
                      </button>

                      <div className="flex items-center gap-1.5">
                        {isOverlord ? (
                          <span className="px-2 py-1 border border-[#ffd700]/60 bg-[#ffd700]/12 text-[#ffd700] font-mono text-[9px] font-bold tracking-[0.1em] flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>MYTHIC LOCKED</span>
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={item.locked ? 'Unlock item' : 'Lock item'}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleLock(item.uid);
                              }}
                              className="p-1 border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-slate-100 cursor-pointer"
                            >
                              {item.locked ? (
                                <Lock className="w-3 h-3 text-[#ff9d00]" />
                              ) : (
                                <Unlock className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={item.locked}
                              onClick={(e) => {
                                e.stopPropagation();
                                onScrapItem(item.uid);
                              }}
                              className={`px-2 py-1 border font-mono text-[9px] tracking-[0.1em] flex items-center gap-1 ${
                                item.locked
                                  ? 'border-slate-800 text-slate-600 cursor-not-allowed'
                                  : 'border-slate-700 hover:border-[#ff526b] text-slate-300 hover:text-[#ff6b81] cursor-pointer'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>SCRAP +{meta.scrapCredits}CR</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Side-by-Side Comparison Inspector */}
        {inspectedItem && compareBaseline && (
          <div className="bg-[#0a101b] border border-slate-800 p-3 shrink-0">
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#00e5ff] mb-2">
              STAT DELTA COMPARISON VS EQUIPPED
            </div>
            <div className="grid grid-cols-2 gap-2.5 font-mono text-[10px]">
              <div className="bg-[#070b13] border border-slate-800 p-2">
                <div className="text-[8.5px] text-slate-500 tracking-[0.14em]">CANDIDATE</div>
                <div
                  className="font-bold truncate mt-0.5"
                  style={{ color: RARITY_META[inspectedItem.rarity].hex }}
                >
                  {inspectedItem.name}
                </div>
                <div className="text-slate-300 tabular-nums mt-0.5">
                  LVL {inspectedItem.level} · PR {inspectedItem.powerRating}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[9px] text-slate-200">
                  {inspectedItem.affixes.length > 0 ? (
                    inspectedItem.affixes.map((a, i) => <div key={i}>{formatAffix(a)}</div>)
                  ) : (
                    <div className="text-slate-500">No bonus affixes</div>
                  )}
                </div>
                {inspectedItem.legendaryPerk && (
                  <div className="mt-1 text-[9px] text-[#ff9d00]">★ {inspectedItem.legendaryPerk}</div>
                )}
              </div>

              <div className="bg-[#070b13] border border-slate-800 p-2">
                <div className="text-[8.5px] text-slate-500 tracking-[0.14em]">CURRENTLY EQUIPPED</div>
                <div
                  className="font-bold truncate mt-0.5"
                  style={{ color: RARITY_META[compareBaseline.rarity].hex }}
                >
                  {compareBaseline.name}
                </div>
                <div className="text-slate-300 tabular-nums mt-0.5">
                  LVL {compareBaseline.level} · PR {compareBaseline.powerRating}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[9px] text-slate-400">
                  {compareBaseline.affixes.length > 0 ? (
                    compareBaseline.affixes.map((a, i) => <div key={i}>{formatAffix(a)}</div>)
                  ) : (
                    <div className="text-slate-600">No bonus affixes</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
