import React, { useState } from 'react';
import { X, Shield, Hammer, GitBranch, Database, Map } from 'lucide-react';
import type { WeaponId } from '../types/combat';
import type {
  BastionTab,
  DifficultyTier,
  EffectivePlayerStats,
  LootFilterConfig,
  ModSlotCategory,
  PlayerRPGState,
  SaveSlotMeta,
  SkillNodeId,
} from '../types/rpg';
import { BastionLoadoutTab } from './bastion/BastionLoadoutTab';
import { BastionForgeTab } from './bastion/BastionForgeTab';
import { BastionSkillTreeTab } from './bastion/BastionSkillTreeTab';
import { BastionDataTab } from './bastion/BastionDataTab';

interface BastionModalProps {
  rpg: PlayerRPGState;
  effectiveStats: EffectivePlayerStats;
  saveSlots: SaveSlotMeta[];
  activeSlotIndex: number;
  initialTab?: BastionTab;
  onClose: () => void;
  onOpenWarMap: () => void;
  onEquipItem: (uid: string) => void;
  onToggleLock: (uid: string) => void;
  onScrapItem: (uid: string) => void;
  onUpgradeItem: (uid: string) => void;
  onReforgeItem: (uid: string) => void;
  onInstallMod: (weaponId: WeaponId, modUid: string) => void;
  onRemoveMod: (weaponId: WeaponId, category: ModSlotCategory) => void;
  onScrapMod: (modUid: string) => void;
  onUnlockSkill: (nodeId: SkillNodeId) => void;
  onRespecSkills: () => void;
  onSetDifficulty: (tier: DifficultyTier) => void;
  onToggleNgPlusOverdrive: () => void;
  onSetLootFilter: (filter: LootFilterConfig) => void;
  onSaveNow: () => void;
  onSwitchSaveSlot: (slotIndex: number) => void;
  onExportSaveJson: () => string;
  onImportSaveJson: (json: string) => { ok: boolean; error?: string };
}

const TABS: { id: BastionTab; label: string; icon: React.ReactNode }[] = [
  { id: 'loadout', label: 'LOADOUT', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'forge', label: 'FORGE & MODS', icon: <Hammer className="w-3.5 h-3.5" /> },
  { id: 'skills', label: 'SKILL TREE', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { id: 'data', label: 'DATA & TIER', icon: <Database className="w-3.5 h-3.5" /> },
];

export const BastionModal: React.FC<BastionModalProps> = ({
  rpg,
  effectiveStats,
  saveSlots,
  activeSlotIndex,
  initialTab = 'loadout',
  onClose,
  onOpenWarMap,
  onEquipItem,
  onToggleLock,
  onScrapItem,
  onUpgradeItem,
  onReforgeItem,
  onInstallMod,
  onRemoveMod,
  onScrapMod,
  onUnlockSkill,
  onRespecSkills,
  onSetDifficulty,
  onToggleNgPlusOverdrive,
  onSetLootFilter,
  onSaveNow,
  onSwitchSaveSlot,
  onExportSaveJson,
  onImportSaveJson,
}) => {
  const [activeTab, setActiveTab] = useState<BastionTab>(initialTab);
  const [forgeTargetUid, setForgeTargetUid] = useState<string | null>(null);

  const handleOpenInForge = (uid: string) => {
    setForgeTargetUid(uid);
    setActiveTab('forge');
  };

  return (
    <div
      data-testid="bastion-modal"
      role="dialog"
      aria-modal="true"
      aria-label="The Bastion Armory and Skill Tree"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 md:p-6 bg-[#04070d]/84 pointer-events-auto select-none"
    >
      <div className="relative w-full max-w-[1260px] h-[min(86vh,760px)] bg-[#060a12]/96 border border-slate-700/90 flex flex-col shadow-2xl overflow-hidden">
        {/* Top Architectural Bar */}
        <header className="px-5 py-3 bg-[#0a101b] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4">
            <div>
              <div className="font-mono text-[9.5px] tracking-[0.22em] text-[#ff8a24]">
                THE BASTION // TACTICAL ARMORY
              </div>
              <div className="font-mono text-sm font-bold tracking-[0.12em] text-slate-50 flex items-center gap-3">
                <span>OPERATIVE KAEL-04</span>
                <span className="text-slate-600">·</span>
                <span data-testid="bastion-level" className="text-[#00e5ff] tabular-nums">
                  LVL {String(rpg.level).padStart(2, '0')}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-[#ff9d00] tabular-nums">
                  PS {effectiveStats.powerScore.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Currencies Readout */}
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums">
            <div className="px-2.5 py-1 bg-[#060a12] border border-slate-800">
              <span className="text-slate-500 mr-1.5">CR</span>
              <strong data-testid="bastion-credits" className="text-[#ff9d00]">
                {rpg.currencies.credits.toLocaleString()}
              </strong>
            </div>
            <div className="px-2.5 py-1 bg-[#060a12] border border-slate-800">
              <span className="text-slate-500 mr-1.5">SCRAP</span>
              <strong className="text-slate-100">{rpg.currencies.scrap.toLocaleString()}</strong>
            </div>
            <div className="px-2.5 py-1 bg-[#060a12] border border-slate-800">
              <span className="text-slate-500 mr-1.5">CORES</span>
              <strong className="text-[#a855f7]">{rpg.currencies.riftCores}</strong>
            </div>

            <button
              type="button"
              data-testid="bastion-open-warmap"
              onClick={onOpenWarMap}
              className="px-3 py-1.5 bg-[#0d1522] hover:bg-[#19263b] border border-[#00e5ff]/60 hover:border-[#00e5ff] text-[#00e5ff] font-mono text-[10px] font-bold tracking-[0.14em] flex items-center gap-1.5 cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>WAR MAP</span>
            </button>

            <button
              type="button"
              data-testid="bastion-close"
              onClick={onClose}
              className="px-3 py-1.5 bg-[#0d1522] hover:bg-[#19263b] border border-slate-700 hover:border-[#00e5ff] text-slate-200 font-mono text-[10px] font-bold tracking-[0.14em] flex items-center gap-1.5 cursor-pointer"
            >
              <span>[TAB] RESUME</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Tab Bar */}
        <nav
          aria-label="Bastion Armory Sections"
          className="px-5 bg-[#080d17] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-1">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`bastion-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.14em] flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[#ff8a24] text-slate-50 bg-[#0e1624]'
                      : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0b111c]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.id === 'skills' && rpg.skillPoints > 0 && (
                    <span className="px-1.5 py-0.5 bg-[#ff6a00] text-[#080b11] text-[9px] font-bold tabular-nums">
                      {rpg.skillPoints} SP
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden md:block font-mono text-[9.5px] tracking-[0.14em] text-slate-500">
            DIFFICULTY: <span className="text-slate-300 uppercase">{rpg.difficulty}</span> · SLOT 0
            {activeSlotIndex + 1}
          </div>
        </nav>

        {/* Active Tab Content */}
        <main className="flex-1 min-h-0 p-4 overflow-hidden">
          {activeTab === 'loadout' && (
            <BastionLoadoutTab
              rpg={rpg}
              effectiveStats={effectiveStats}
              onEquipItem={onEquipItem}
              onToggleLock={onToggleLock}
              onScrapItem={onScrapItem}
              onOpenInForge={handleOpenInForge}
            />
          )}
          {activeTab === 'forge' && (
            <BastionForgeTab
              rpg={rpg}
              initialSelectedUid={forgeTargetUid}
              onUpgradeItem={onUpgradeItem}
              onReforgeItem={onReforgeItem}
              onInstallMod={onInstallMod}
              onRemoveMod={onRemoveMod}
              onScrapMod={onScrapMod}
            />
          )}
          {activeTab === 'skills' && (
            <BastionSkillTreeTab
              rpg={rpg}
              onUnlockSkill={onUnlockSkill}
              onRespecSkills={onRespecSkills}
            />
          )}
          {activeTab === 'data' && (
            <BastionDataTab
              rpg={rpg}
              saveSlots={saveSlots}
              activeSlotIndex={activeSlotIndex}
              onSetDifficulty={onSetDifficulty}
              onToggleNgPlusOverdrive={onToggleNgPlusOverdrive}
              onSetLootFilter={onSetLootFilter}
              onSaveNow={onSaveNow}
              onSwitchSaveSlot={onSwitchSaveSlot}
              onExportSaveJson={onExportSaveJson}
              onImportSaveJson={onImportSaveJson}
            />
          )}
        </main>
      </div>
    </div>
  );
};
