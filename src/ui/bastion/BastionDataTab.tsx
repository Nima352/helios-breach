import React, { useState } from 'react';
import { Save, Download, Upload, ShieldAlert, Filter } from 'lucide-react';
import {
  DIFFICULTY_CONFIGS,
  RARITY_META,
  RARITY_ORDER,
  type DifficultyTier,
  type LootFilterConfig,
  type PlayerRPGState,
  type Rarity,
  type SaveSlotMeta,
} from '../../types/rpg';

interface BastionDataTabProps {
  rpg: PlayerRPGState;
  saveSlots: SaveSlotMeta[];
  activeSlotIndex: number;
  onSetDifficulty: (tier: DifficultyTier) => void;
  onToggleNgPlusOverdrive: () => void;
  onSetLootFilter: (filter: LootFilterConfig) => void;
  onSaveNow: () => void;
  onSwitchSaveSlot: (slotIndex: number) => void;
  onExportSaveJson: () => string;
  onImportSaveJson: (json: string) => { ok: boolean; error?: string };
}

const DIFFICULTY_LIST: DifficultyTier[] = ['normal', 'veteran', 'nightmare'];

export const BastionDataTab: React.FC<BastionDataTabProps> = ({
  rpg,
  saveSlots,
  activeSlotIndex,
  onSetDifficulty,
  onToggleNgPlusOverdrive,
  onSetLootFilter,
  onSaveNow,
  onSwitchSaveSlot,
  onExportSaveJson,
  onImportSaveJson,
}) => {
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const endingsUnlocked = rpg.campaignState.endingsUnlocked ?? [];
  const ngPlusEligible = endingsUnlocked.length > 0 || Boolean(rpg.campaignState.ngPlusOverdrive);
  const ngPlusActive = Boolean(rpg.campaignState.ngPlusOverdrive);

  const handleDownloadExport = () => {
    const json = onExportSaveJson();
    setImportText(json);
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `helios-breach-slot${activeSlotIndex + 1}-lvl${rpg.level}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg({ ok: true, text: 'SAVE JSON EXPORTED & LOADED INTO CLIPBOARD BOX.' });
    } catch {
      setStatusMsg({ ok: true, text: 'SAVE JSON GENERATED BELOW.' });
    }
  };

  const handleImport = () => {
    if (!importText.trim()) {
      setStatusMsg({ ok: false, text: 'PASTE VALID HELIOS BREACH JSON FIRST.' });
      return;
    }
    const res = onImportSaveJson(importText);
    if (res.ok) {
      setStatusMsg({ ok: true, text: 'OPERATIVE PROFILE RESTORED & SAVED.' });
    } else {
      setStatusMsg({ ok: false, text: res.error ?? 'INVALID SAVE PAYLOAD.' });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0 overflow-y-auto pr-1">
      {/* LEFT: Difficulty Tiers + Loot Filter */}
      <div className="lg:col-span-6 flex flex-col gap-3">
        <div className="bg-[#0a101b] border border-slate-800 p-4">
          <div className="font-mono text-[10px] tracking-[0.18em] text-[#ff8a24] font-bold flex items-center gap-1.5 mb-2.5">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>SECTOR DIFFICULTY TIER</span>
          </div>
          <div className="space-y-2">
            {DIFFICULTY_LIST.map((tierId) => {
              const cfg = DIFFICULTY_CONFIGS[tierId];
              const active = rpg.difficulty === tierId;
              return (
                <button
                  key={tierId}
                  type="button"
                  data-testid={`difficulty-${tierId}`}
                  onClick={() => onSetDifficulty(tierId)}
                  className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                    active ? 'bg-[#121d2f]' : 'bg-[#070b13] hover:bg-[#0d1522]'
                  }`}
                  style={{
                    borderColor: active ? cfg.accentHex : '#1e293b',
                  }}
                >
                  <div className="flex items-center justify-between font-mono">
                    <span
                      className="text-xs font-bold tracking-[0.14em]"
                      style={{ color: cfg.accentHex }}
                    >
                      {cfg.label}
                    </span>
                    <span className="text-[10px] text-slate-300 tabular-nums">
                      {active ? 'ACTIVE PROTOCOL' : `XP x${cfg.xpMult.toFixed(2)}`}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 mt-1">
                    {cfg.subtitle}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[9.5px] text-slate-300 tabular-nums">
                    <span>HP x{cfg.enemyHpMult.toFixed(2)}</span>
                    <span>DMG x{cfg.enemyDamageMult.toFixed(2)}</span>
                    <span>ELITE +{Math.round(cfg.eliteChanceBonus * 100)}%</span>
                    <span>LUCK +{Math.round(cfg.rarityLuckBonus * 100)}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Protocol Overdrive (NG+) Campaign Scaling */}
        <div className="bg-[#0a101b] border border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="font-mono text-[10px] tracking-[0.18em] text-[#ffd700] font-bold">
              PROTOCOL OVERDRIVE (NG+)
            </div>
            <div className="flex items-center gap-1 font-mono text-[9.5px]">
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('purge')
                    ? 'border-[#ff7a18] text-[#ff9d4d]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [A]
              </span>
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('ascension')
                    ? 'border-[#a855f7] text-[#c084fc]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [B]
              </span>
              <span
                className={`px-1.5 py-0.5 border font-bold ${
                  endingsUnlocked.includes('ghost_exit')
                    ? 'border-[#00e5ff] text-[#38f2ff]'
                    : 'border-slate-800 text-slate-600'
                }`}
              >
                [C]
              </span>
            </div>
          </div>
          <p className="font-mono text-[10px] text-slate-400 leading-relaxed mb-3">
            {ngPlusEligible
              ? 'Scales all 9 Campaign Missions to Level 35+ (or Operative Level) with promoted Elite squads for endgame Overlord builds.'
              : 'Complete Mission 9 and execute any Final Protocol Override ending to unlock Protocol Overdrive (NG+).'}
          </p>
          <button
            type="button"
            data-testid="bastion-ngplus-toggle"
            disabled={!ngPlusEligible}
            onClick={onToggleNgPlusOverdrive}
            className={`w-full py-2 px-3 border font-mono text-[10.5px] font-bold tracking-[0.14em] transition-colors ${
              !ngPlusEligible
                ? 'bg-[#070b13] border-slate-800 text-slate-600 cursor-not-allowed'
                : ngPlusActive
                  ? 'bg-[#ffd700]/20 border-[#ffd700] text-[#ffd700] cursor-pointer'
                  : 'bg-[#121826] hover:bg-[#1e1a0c] border-[#ffd700]/70 text-[#ffd700] cursor-pointer'
            }`}
          >
            {ngPlusActive
              ? 'PROTOCOL OVERDRIVE: ACTIVE (CLICK TO DISABLE)'
              : ngPlusEligible
                ? 'ENABLE PROTOCOL OVERDRIVE (NG+)'
                : 'LOCKED — COMPLETE ANY ACT III ENDING'}
          </button>
        </div>

        {/* Loot Auto-Pickup & Auto-Scrap Filter */}
        <div className="bg-[#0a101b] border border-slate-800 p-4">
          <div className="font-mono text-[10px] tracking-[0.18em] text-[#00e5ff] font-bold flex items-center gap-1.5 mb-2.5">
            <Filter className="w-3.5 h-3.5" />
            <span>TACTICAL LOOT FILTER</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block font-mono text-[9.5px] tracking-[0.12em] text-slate-400 mb-1">
                AUTO-PICKUP MIN RARITY
              </span>
              <select
                value={rpg.lootFilter.autoPickupMinRarity}
                onChange={(e) =>
                  onSetLootFilter({
                    ...rpg.lootFilter,
                    autoPickupMinRarity: e.target.value as Rarity | 'none',
                  })
                }
                className="w-full bg-[#070b13] border border-slate-700 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-100 focus:outline-none focus:border-[#00e5ff]"
              >
                <option value="none">MANUAL [E] ONLY</option>
                {RARITY_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {RARITY_META[r].label}+
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-mono text-[9.5px] tracking-[0.12em] text-slate-400 mb-1">
                AUTO-SCRAP BELOW RARITY
              </span>
              <select
                value={rpg.lootFilter.autoScrapBelowRarity}
                onChange={(e) =>
                  onSetLootFilter({
                    ...rpg.lootFilter,
                    autoScrapBelowRarity: e.target.value as Rarity | 'none',
                  })
                }
                className="w-full bg-[#070b13] border border-slate-700 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-100 focus:outline-none focus:border-[#00e5ff]"
              >
                <option value="none">DISABLED (KEEP ALL)</option>
                <option value="uncommon">SCRAP COMMON</option>
                <option value="rare">SCRAP UNCOMMON &amp; BELOW</option>
                <option value="epic">SCRAP RARE &amp; BELOW</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* RIGHT: 3 Persistent Save Slots + JSON Export/Import */}
      <div className="lg:col-span-6 flex flex-col gap-3">
        <div className="bg-[#0a101b] border border-slate-800 p-4">
          <div className="flex items-center justify-between mb-2.5">
            <div className="font-mono text-[10px] tracking-[0.18em] text-[#10b981] font-bold flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" />
              <span>OPERATIVE SAVE SLOTS (SCHEMA V1)</span>
            </div>
            <button
              type="button"
              data-testid="save-now-btn"
              onClick={onSaveNow}
              className="px-2.5 py-1 bg-[#10b981]/20 hover:bg-[#10b981]/30 border border-[#10b981] text-[#10b981] font-mono text-[9.5px] font-bold tracking-[0.12em] cursor-pointer"
            >
              SAVE NOW
            </button>
          </div>

          <div className="space-y-2">
            {saveSlots.map((slot) => {
              const isCurrent = slot.slotIndex === activeSlotIndex;
              return (
                <div
                  key={slot.slotIndex}
                  data-testid={`save-slot-${slot.slotIndex}`}
                  className={`p-2.5 border flex items-center justify-between gap-2 ${
                    isCurrent
                      ? 'bg-[#101c2d] border-[#00e5ff]'
                      : 'bg-[#070b13] border-slate-800'
                  }`}
                >
                  <div className="font-mono">
                    <div className="text-[11px] font-bold text-slate-100 flex items-center gap-2">
                      <span>SLOT 0{slot.slotIndex + 1}</span>
                      {isCurrent && (
                        <span className="text-[9px] text-[#00e5ff] tracking-[0.12em]">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-[9.5px] text-slate-400 tabular-nums mt-0.5">
                      {slot.exists ? (
                        <>
                          LVL {slot.level} · PS {slot.powerScore} ·{' '}
                          <span className="uppercase">{slot.difficulty}</span> ·{' '}
                          {(slot.sizeBytes / 1024).toFixed(1)} KB
                        </>
                      ) : (
                        'EMPTY PROFILE SLOT'
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => onSwitchSaveSlot(slot.slotIndex)}
                    className={`px-2.5 py-1 border font-mono text-[9.5px] font-bold tracking-[0.12em] ${
                      isCurrent
                        ? 'border-slate-700 text-slate-500 cursor-default'
                        : 'border-slate-600 hover:border-[#00e5ff] text-slate-200 hover:text-[#00e5ff] cursor-pointer'
                    }`}
                  >
                    {isCurrent ? 'LOADED' : 'LOAD SLOT'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* JSON Export / Import */}
        <div className="bg-[#0a101b] border border-slate-800 p-4 flex flex-col gap-2.5">
          <div className="font-mono text-[10px] tracking-[0.18em] text-slate-300 font-bold">
            PORTABLE JSON BACKUP / RESTORE
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="save-export-btn"
              onClick={handleDownloadExport}
              className="px-3 py-1.5 bg-[#070b13] hover:bg-[#142033] border border-slate-700 hover:border-[#00e5ff] text-slate-100 font-mono text-[10px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#00e5ff]" />
              <span>EXPORT .JSON</span>
            </button>
            <button
              type="button"
              data-testid="save-import-btn"
              onClick={handleImport}
              className="px-3 py-1.5 bg-[#070b13] hover:bg-[#1f160c] border border-slate-700 hover:border-[#ff8a24] text-slate-100 font-mono text-[10px] font-bold tracking-[0.12em] flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#ff8a24]" />
              <span>IMPORT JSON</span>
            </button>
          </div>
          <textarea
            data-testid="save-import-textarea"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Exported save JSON appears here, or paste a backup JSON payload to import..."
            rows={4}
            className="w-full bg-[#05080f] border border-slate-800 p-2 font-mono text-[9.5px] text-slate-300 focus:outline-none focus:border-[#00e5ff] resize-none"
          />
          {statusMsg && (
            <div
              className={`font-mono text-[10px] tracking-[0.1em] ${
                statusMsg.ok ? 'text-[#10b981]' : 'text-[#ff526b]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
