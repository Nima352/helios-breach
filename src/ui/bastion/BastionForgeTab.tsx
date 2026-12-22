import React, { useMemo, useState } from 'react';
import { Hammer, RefreshCw, Cpu, Trash2, X } from 'lucide-react';
import type { WeaponId } from '../../types/combat';
import {
  RARITY_META,
  type ExoSlotType,
  type InventoryGearItem,
  type ModSlotCategory,
  type PlayerRPGState,
  type WeaponModInstance,
} from '../../types/rpg';
import {
  getReforgeCost,
  getUpgradeCost,
  MAX_UPGRADE_RANK,
} from '../../engine/rpg/RPGCalculator';
import { WEAPON_CATALOG, WEAPON_ORDER } from '../../engine/weapons/WeaponCatalog';

interface BastionForgeTabProps {
  rpg: PlayerRPGState;
  initialSelectedUid: string | null;
  onUpgradeItem: (uid: string) => void;
  onReforgeItem: (uid: string) => void;
  onInstallMod: (weaponId: WeaponId, modUid: string) => void;
  onRemoveMod: (weaponId: WeaponId, category: ModSlotCategory) => void;
  onScrapMod: (modUid: string) => void;
}

const EXO_SLOTS: { key: ExoSlotType; label: string }[] = [
  { key: 'exo_frame', label: 'EXO-FRAME' },
  { key: 'shield_core', label: 'SHIELD CORE' },
  { key: 'neural_implant', label: 'NEURAL IMPLANT' },
];

const MOD_CATEGORIES: { key: ModSlotCategory; label: string }[] = [
  { key: 'barrel', label: 'BARREL SOCKET' },
  { key: 'capacitor', label: 'CAPACITOR SOCKET' },
  { key: 'core', label: 'CORE SOCKET' },
];

export const BastionForgeTab: React.FC<BastionForgeTabProps> = ({
  rpg,
  initialSelectedUid,
  onUpgradeItem,
  onReforgeItem,
  onInstallMod,
  onRemoveMod,
  onScrapMod,
}) => {
  const [selectedUid, setSelectedUid] = useState<string>(
    initialSelectedUid ?? rpg.equippedWeapons.carbine.uid,
  );
  const [modCategoryFilter, setModCategoryFilter] = useState<ModSlotCategory | 'all'>('all');

  const equippedList: InventoryGearItem[] = useMemo(() => {
    const weapons = WEAPON_ORDER.map((wid) => rpg.equippedWeapons[wid]);
    const exos = EXO_SLOTS.map((s) => rpg.equippedExo[s.key]);
    return [...weapons, ...exos];
  }, [rpg.equippedWeapons, rpg.equippedExo]);

  const selectedItem = useMemo(() => {
    return (
      equippedList.find((it) => it.uid === selectedUid) ??
      rpg.inventory.find((it) => it.uid === selectedUid) ??
      rpg.equippedWeapons.carbine
    );
  }, [equippedList, rpg.inventory, rpg.equippedWeapons.carbine, selectedUid]);

  const meta = RARITY_META[selectedItem.rarity];
  const isMaxRank = selectedItem.upgradeRank >= MAX_UPGRADE_RANK;
  const upgradeCost = getUpgradeCost(
    selectedItem.upgradeRank,
    selectedItem.level,
    selectedItem.rarity,
  );
  const canAffordUpgrade =
    !isMaxRank &&
    rpg.currencies.credits >= upgradeCost.credits &&
    rpg.currencies.scrap >= upgradeCost.scrap &&
    rpg.currencies.riftCores >= upgradeCost.riftCores;

  const reforgeCost = getReforgeCost(selectedItem.level, selectedItem.rarity);
  const canAffordReforge =
    selectedItem.affixes.length > 0 &&
    rpg.currencies.credits >= reforgeCost.credits &&
    rpg.currencies.scrap >= reforgeCost.scrap &&
    rpg.currencies.riftCores >= reforgeCost.riftCores;

  const filteredMods: WeaponModInstance[] = useMemo(() => {
    return rpg.modStash.filter((m) =>
      modCategoryFilter === 'all' ? true : m.category === modCategoryFilter,
    );
  }, [rpg.modStash, modCategoryFilter]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0">
      {/* LEFT: Selectable Equipped Item Rail */}
      <div className="lg:col-span-4 bg-[#0a101b] border border-slate-800 p-3 flex flex-col min-h-0">
        <div className="font-mono text-[9.5px] tracking-[0.18em] text-slate-400 pb-2 mb-2 border-b border-slate-800">
          SELECT EQUIPPED GEAR TO FORGE
        </div>
        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {equippedList.map((item) => {
            const m = RARITY_META[item.rarity];
            const active = item.uid === selectedItem.uid;
            return (
              <button
                key={item.uid}
                type="button"
                data-testid={`forge-select-${item.kind === 'weapon' ? item.weaponId : item.slot}`}
                onClick={() => setSelectedUid(item.uid)}
                className={`w-full text-left px-2.5 py-2 border transition-colors cursor-pointer ${
                  active ? 'bg-[#121c2d]' : 'bg-[#070b13] hover:bg-[#0d1522]'
                }`}
                style={{ borderColor: active ? m.hex : `${m.hex}44` }}
              >
                <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.12em]">
                  <span className="text-slate-400">
                    {item.kind === 'weapon'
                      ? `[${WEAPON_CATALOG[item.weaponId].slotNumber}] WEAPON`
                      : item.slot.replace('_', ' ').toUpperCase()}
                  </span>
                  <span style={{ color: m.hex }} className="font-bold">
                    {m.label}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-0.5 font-mono">
                  <span className="text-[11px] font-bold text-slate-100 truncate">
                    {item.name}
                    {item.upgradeRank > 0 && (
                      <span className="text-[#ff9d00] ml-1">+{item.upgradeRank}</span>
                    )}
                  </span>
                  <span className="text-[10px] text-slate-300 tabular-nums shrink-0 ml-2">
                    PR {item.powerRating}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* CENTER + RIGHT: Forge Workbench + Weapon Mod Sockets & Stash */}
      <div className="lg:col-span-8 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Item Upgrade & Reforge Station */}
        <div
          className="bg-[#0a101b] border p-4"
          style={{ borderColor: `${meta.hex}75` }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em]">
                <span style={{ color: meta.hex }} className="font-bold">
                  {meta.label} · {meta.tierLabel}
                </span>
                <span className="text-slate-600">|</span>
                <span className="text-slate-400">ITEM LVL {selectedItem.level}</span>
              </div>
              <h3
                data-testid="forge-selected-name"
                className="font-mono text-lg font-bold text-slate-50 tracking-[0.06em] mt-0.5"
              >
                {selectedItem.name}{' '}
                <span data-testid="forge-selected-rank" className="text-[#ff9d00]">
                  +{selectedItem.upgradeRank}
                </span>
              </h3>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[9px] text-slate-500 tracking-[0.16em]">POWER RATING</div>
              <div
                data-testid="forge-selected-pr"
                className="text-xl font-bold text-slate-50"
              >
                {selectedItem.powerRating}
              </div>
            </div>
          </div>

          {/* Upgrade Progress Pips (+0..+10) */}
          <div className="mb-3">
            <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-400 mb-1.5">
              <span>FORGE ENHANCEMENT (+8% POWER PER RANK)</span>
              <span className="text-[#ff9d00] tabular-nums">
                RANK {selectedItem.upgradeRank} / {MAX_UPGRADE_RANK}
              </span>
            </div>
            <div className="grid grid-cols-10 gap-1 h-2">
              {Array.from({ length: MAX_UPGRADE_RANK }).map((_, i) => (
                <div
                  key={i}
                  className={`border ${
                    i < selectedItem.upgradeRank
                      ? 'bg-[#ff9d00] border-[#ffbe55]'
                      : 'bg-[#070b13] border-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Current Affixes */}
          <div className="bg-[#070b13] border border-slate-800/90 p-2.5 mb-3">
            <div className="font-mono text-[9px] tracking-[0.16em] text-slate-500 mb-1">
              INSTALLED AFFIXES
            </div>
            {selectedItem.affixes.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[10.5px] text-slate-200">
                {selectedItem.affixes.map((a, idx) => (
                  <div key={idx}>
                    +{a.value}
                    {a.isPct ? '%' : ''} {a.label}
                  </div>
                ))}
              </div>
            ) : (
              <div className="font-mono text-[10px] text-slate-500">
                Standard Issue gear carries 0 affixes. Acquire Uncommon+ drops to roll affixes.
              </div>
            )}
            {selectedItem.legendaryPerk && (
              <div className="mt-1.5 pt-1.5 border-t border-slate-800 font-mono text-[10px] text-[#ff9d00]">
                ★ PROTOTYPE PERK: {selectedItem.legendaryPerk}
              </div>
            )}
          </div>

          {/* Upgrade & Reforge Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="forge-upgrade-btn"
              disabled={!canAffordUpgrade}
              onClick={() => onUpgradeItem(selectedItem.uid)}
              className={`px-3.5 py-2.5 border font-mono text-left transition-colors ${
                canAffordUpgrade
                  ? 'bg-[#ff6a00]/18 hover:bg-[#ff6a00]/30 border-[#ff6a00] text-slate-50 cursor-pointer'
                  : 'bg-[#070b13] border-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.12em]">
                <span className="flex items-center gap-1.5">
                  <Hammer className="w-3.5 h-3.5 text-[#ff8a24]" />
                  {isMaxRank ? 'MAX ENHANCEMENT' : `UPGRADE TO +${selectedItem.upgradeRank + 1}`}
                </span>
                {!isMaxRank && <span className="text-[#10b981]">+8% PWR</span>}
              </div>
              {!isMaxRank && (
                <div className="mt-1 text-[9.5px] text-slate-300 tabular-nums">
                  COST: {upgradeCost.credits} CR · {upgradeCost.scrap} SCRAP
                  {upgradeCost.riftCores > 0 ? ` · ${upgradeCost.riftCores} CORE` : ''}
                </div>
              )}
            </button>

            <button
              type="button"
              data-testid="forge-reforge-btn"
              disabled={!canAffordReforge}
              onClick={() => onReforgeItem(selectedItem.uid)}
              className={`px-3.5 py-2.5 border font-mono text-left transition-colors ${
                canAffordReforge
                  ? 'bg-[#00e5ff]/14 hover:bg-[#00e5ff]/24 border-[#00e5ff] text-slate-50 cursor-pointer'
                  : 'bg-[#070b13] border-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.12em]">
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-[#00e5ff]" />
                  REFORGE AFFIXES
                </span>
                <span className="text-[#00e5ff]">REROLL</span>
              </div>
              <div className="mt-1 text-[9.5px] text-slate-300 tabular-nums">
                {selectedItem.affixes.length > 0
                  ? `COST: ${reforgeCost.credits} CR · ${reforgeCost.scrap} SCRAP${
                      reforgeCost.riftCores > 0 ? ` · ${reforgeCost.riftCores} CORE` : ''
                    }`
                  : 'UNCOMMON+ REQUIRED'}
              </div>
            </button>
          </div>
        </div>

        {/* Weapon Mod Sockets & Mod Stash */}
        {selectedItem.kind === 'weapon' ? (
          <div className="bg-[#0a101b] border border-slate-800 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="font-mono text-[10px] tracking-[0.16em] text-[#00e5ff] font-bold flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5" />
                <span>WEAPON MOD SOCKETS ({selectedItem.name.toUpperCase()})</span>
              </div>
              <div className="font-mono text-[9.5px] text-slate-400">
                STASH: {rpg.modStash.length} MODS
              </div>
            </div>

            {/* 3 Mod Socket Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {MOD_CATEGORIES.map((cat) => {
                const installed = selectedItem.mods[cat.key];
                const mMeta = installed ? RARITY_META[installed.rarity] : null;
                return (
                  <div
                    key={cat.key}
                    data-testid={`forge-socket-${cat.key}`}
                    onClick={() => setModCategoryFilter(cat.key)}
                    className="bg-[#070b13] border p-2.5 cursor-pointer transition-colors"
                    style={{
                      borderColor: installed
                        ? `${mMeta!.hex}88`
                        : modCategoryFilter === cat.key
                          ? '#00e5ff'
                          : '#1e293b',
                    }}
                  >
                    <div className="flex items-center justify-between font-mono text-[8.5px] tracking-[0.14em] text-slate-400">
                      <span>{cat.label}</span>
                      {installed && (
                        <button
                          type="button"
                          data-testid={`forge-mod-remove-${cat.key}`}
                          aria-label={`Remove ${installed.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveMod(selectedItem.weaponId, cat.key);
                          }}
                          className="text-slate-400 hover:text-[#ff526b] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {installed ? (
                      <div className="mt-1">
                        <div
                          className="font-mono text-[10.5px] font-bold truncate"
                          style={{ color: mMeta!.hex }}
                        >
                          {installed.name}
                        </div>
                        <div className="font-mono text-[9px] text-slate-300 mt-0.5 leading-snug">
                          {installed.description}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 font-mono text-[9.5px] text-slate-500">
                        EMPTY — SELECT MOD BELOW
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Mod Stash Filter & List */}
            <div className="border-t border-slate-800 pt-2.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-mono text-[9px] tracking-[0.16em] text-slate-400">
                  AVAILABLE WEAPON MODS
                </span>
                <div className="flex items-center gap-1 font-mono text-[9px]">
                  {(['all', 'barrel', 'capacitor', 'core'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setModCategoryFilter(cat)}
                      className={`px-2 py-0.5 border uppercase cursor-pointer ${
                        modCategoryFilter === cat
                          ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff] font-bold'
                          : 'bg-[#070b13] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {filteredMods.length === 0 ? (
                <div className="p-3 border border-dashed border-slate-800 font-mono text-[10px] text-slate-500 text-center">
                  NO MATCHING MODS IN STASH. COLLECT MOD CAPSULES FROM DROPS OR [B] LAB.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[190px] overflow-y-auto pr-1">
                  {filteredMods.map((mod, idx) => {
                    const mm = RARITY_META[mod.rarity];
                    return (
                      <div
                        key={mod.uid}
                        className="bg-[#070b13] border p-2.5 flex flex-col justify-between gap-1.5"
                        style={{ borderColor: `${mm.hex}60` }}
                      >
                        <div>
                          <div className="flex items-center justify-between font-mono text-[8.5px] tracking-[0.12em]">
                            <span style={{ color: mm.hex }} className="font-bold">
                              {mm.label} · {mod.category.toUpperCase()}
                            </span>
                            <span className="text-slate-500">LVL {mod.level}</span>
                          </div>
                          <div className="font-mono text-[10.5px] font-bold text-slate-100 mt-0.5">
                            {mod.name}
                          </div>
                          <div className="font-mono text-[9px] text-slate-300 mt-0.5 leading-snug">
                            {mod.description}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                          <button
                            type="button"
                            data-testid={`forge-mod-install-${idx}`}
                            onClick={() => onInstallMod(selectedItem.weaponId, mod.uid)}
                            className="px-2.5 py-1 bg-[#00e5ff] hover:bg-[#38f2ff] text-[#080b11] font-mono text-[9.5px] font-bold tracking-[0.12em] cursor-pointer"
                          >
                            INSTALL ({mod.category.toUpperCase()})
                          </button>
                          <button
                            type="button"
                            aria-label={`Scrap ${mod.name}`}
                            onClick={() => onScrapMod(mod.uid)}
                            className="p-1 border border-slate-800 hover:border-[#ff526b] text-slate-400 hover:text-[#ff6b81] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-[#0a101b] border border-slate-800 p-4 font-mono text-[10.5px] text-slate-400">
            EXO-RIG MODULES SUPPORT FORGE ENHANCEMENT (+0..+10) AND AFFIX REFORGING. SELECT ANY WEAPON ON THE LEFT TO MANAGE BARREL, CAPACITOR &amp; CORE MOD SOCKETS.
          </div>
        )}
      </div>
    </div>
  );
};
