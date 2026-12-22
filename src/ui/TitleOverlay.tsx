import React from 'react';
import { Sliders, Keyboard, Play, Crosshair, Map, Zap, Trophy, Shield, Film } from 'lucide-react';
import type { EndingId } from '../types/bosses';
import type { GraphicsPreset } from '../types/game';
import type { BossRushRecords, ExtractionRecords } from '../types/endgame';
import { DIFFICULTY_CONFIGS, type DifficultyTier } from '../types/rpg';
import { formatSpeedrunTime } from '../engine/modes/ApexBossRushMode';

interface TitleOverlayProps {
  preset: GraphicsPreset;
  level: number;
  powerScore: number;
  difficulty: DifficultyTier;
  missionsCompleted: number;
  logsCollected: number;
  endingsUnlocked: EndingId[];
  ngPlusOverdrive: boolean;
  achievementsCount: number;
  extractionRecords?: ExtractionRecords;
  bossRushRecords?: BossRushRecords;
  onSetDifficulty: (tier: DifficultyTier) => void;
  onOpenCampaignMap: () => void;
  onStartExtraction: () => void;
  onStartBossRush: () => void;
  onDeploySkirmish: () => void;
  onDeployRange: () => void;
  onOpenBastion: () => void;
  onOpenArchives: () => void;
  onReplayIntro: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
}

const DIFF_TIERS: DifficultyTier[] = ['normal', 'veteran', 'nightmare'];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  preset,
  level,
  powerScore,
  difficulty,
  missionsCompleted,
  logsCollected,
  endingsUnlocked,
  ngPlusOverdrive,
  achievementsCount,
  extractionRecords,
  bossRushRecords,
  onSetDifficulty,
  onOpenCampaignMap,
  onStartExtraction,
  onStartBossRush,
  onDeploySkirmish,
  onDeployRange,
  onOpenBastion,
  onOpenArchives,
  onReplayIntro,
  onOpenSettings,
  onOpenControls,
}) => {
  const hasA = endingsUnlocked.includes('purge');
  const hasB = endingsUnlocked.includes('ascension');
  const hasC = endingsUnlocked.includes('ghost_exit');
  const bestRushStr =
    bossRushRecords?.bestTotalTimeMs != null
      ? formatSpeedrunTime(bossRushRecords.bestTotalTimeMs)
      : 'UNRANKED';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Calm left-half contrast scrim over live Rain Deck 01 */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(6, 9, 15, 0.92) 0%, rgba(6, 9, 15, 0.72) 44%, rgba(6, 9, 15, 0.18) 72%, rgba(6, 9, 15, 0.0) 100%)',
        }}
      />

      {/* Top safe margin minimal metadata */}
      <div className="relative z-10 flex items-center justify-between px-8 md:px-14 pt-7">
        <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.2em] text-slate-400">
          <span className="text-[#ff8a24] font-bold">RELEASE v1.0</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>STATION HELIOS-9 // RAIN DECK 01</span>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] tracking-[0.16em] text-slate-400">
          <span>
            ACH <span className="text-[#ffd700] font-bold">{achievementsCount}/20</span>
          </span>
          <span>
            PRESET <span className="text-[#00e5ff] uppercase">{preset}</span>
          </span>
        </div>
      </div>

      {/* Left-Half Executive v1.0 Hero & 4 Mode Cards */}
      <main className="relative z-10 px-8 md:px-14 my-auto max-w-[700px] pointer-events-auto">
        <div className="mb-4 flex items-center gap-3">
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
            <polygon
              points="18,2 33,10.5 33,25.5 18,34 3,25.5 3,10.5"
              stroke="#ff6a00"
              strokeWidth="1.5"
              fill="rgba(255, 106, 0, 0.08)"
            />
            <polygon
              points="18,8 27,13 27,23 18,28 9,23 9,13"
              stroke="#00e5ff"
              strokeWidth="1.2"
              fill="none"
            />
            <rect x="16" y="13" width="4" height="10" fill="#e2e8f0" />
            <rect x="13" y="17" width="10" height="2" fill="#ff8a24" />
          </svg>
          <div className="h-px w-14 bg-slate-600/70" />
          <span className="font-mono text-[10px] tracking-[0.24em] text-slate-400">
            VANGUARD DROP PROTOCOL · GOLD MASTER
          </span>
        </div>

        <h1 className="text-5xl sm:text-6xl font-bold tracking-[0.12em] text-slate-50 leading-[0.96]">
          HELIOS <span className="text-[#ff7a18]">BREACH</span>
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-[11px] tracking-[0.14em] text-slate-300">
          <span className="h-[2px] w-8 bg-[#00e5ff] shrink-0" />
          <span>
            KAEL-04 · LVL {String(level).padStart(2, '0')} · PS {powerScore} · SECTORS {missionsCompleted}/9 · LOGS {logsCollected}/6
          </span>
        </div>

        {/* Endings Unlocked & Difficulty Tier Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div data-testid="title-endings-badges" className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em]">
            <span className="text-slate-500 mr-1">ENDINGS:</span>
            <span className={`px-1.5 py-0.5 border font-bold ${hasA ? 'border-[#ff7a18] bg-[#ff7a18]/20 text-[#ff9d4d]' : 'border-slate-800 text-slate-600'}`}>[A]</span>
            <span className={`px-1.5 py-0.5 border font-bold ${hasB ? 'border-[#a855f7] bg-[#a855f7]/20 text-[#c084fc]' : 'border-slate-800 text-slate-600'}`}>[B]</span>
            <span className={`px-1.5 py-0.5 border font-bold ${hasC ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#38f2ff]' : 'border-slate-800 text-slate-600'}`}>[C]</span>
            {ngPlusOverdrive && (
              <span className="ml-1 px-2 py-0.5 border border-[#ffd700] bg-[#ffd700]/16 text-[#ffd700] font-bold">
                NG+
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {DIFF_TIERS.map((tier) => {
              const cfg = DIFFICULTY_CONFIGS[tier];
              const active = difficulty === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => onSetDifficulty(tier)}
                  className={`px-2.5 py-1 border font-mono text-[9.5px] font-bold tracking-[0.12em] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#121d2e] text-slate-50'
                      : 'bg-[#0a101b]/85 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                  style={{ borderColor: active ? cfg.accentHex : undefined }}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 Mode Selector Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-start="true"
            data-testid="deploy-campaign-button"
            onClick={onOpenCampaignMap}
            className="text-left p-3.5 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] transition-colors cursor-pointer flex flex-col justify-between min-h-[82px]"
          >
            <div className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[0.16em]">
              <span>01 // CAMPAIGN</span>
              <Map className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-[0.1em]">STORY WAR-MAP</div>
              <div className="font-mono text-[10px] opacity-85">9 Missions · 3 Acts · 3 Endings</div>
            </div>
          </button>

          <button
            type="button"
            data-testid="deploy-extraction-button"
            onClick={onStartExtraction}
            className="text-left p-3.5 bg-[#0a131c]/95 hover:bg-[#10202e] border border-[#10b981]/70 hover:border-[#10b981] text-slate-100 transition-colors cursor-pointer flex flex-col justify-between min-h-[82px]"
          >
            <div className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[0.16em] text-[#10b981]">
              <span>02 // EXTRACTION</span>
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-[0.1em]">RIFT EXTRACTION</div>
              <div className="font-mono text-[10px] text-slate-400">
                Endless Risk/Reward · BEST W{extractionRecords?.bestWave ?? 0}
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="deploy-bossrush-button"
            onClick={onStartBossRush}
            className="text-left p-3.5 bg-[#12100a]/95 hover:bg-[#1e1a0e] border border-[#ffd700]/65 hover:border-[#ffd700] text-slate-100 transition-colors cursor-pointer flex flex-col justify-between min-h-[82px]"
          >
            <div className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[0.16em] text-[#ffd700]">
              <span>03 // GAUNTLET</span>
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-[0.1em]">APEX BOSS RUSH</div>
              <div className="font-mono text-[10px] text-slate-400">
                3-Boss Splits · PB {bestRushStr}
              </div>
            </div>
          </button>

          <div className="p-3.5 bg-[#0b111c]/95 border border-slate-700/80 flex flex-col justify-between min-h-[82px]">
            <div className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[0.16em] text-[#00e5ff]">
              <span>04 // SANDBOX</span>
              <Crosshair className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <button
                type="button"
                data-testid="deploy-skirmish-button"
                onClick={onDeploySkirmish}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-[#152030] hover:bg-[#1f2e45] border border-[#ff8a24]/60 text-[#ffaa5c] font-mono text-[10px] font-bold tracking-[0.1em] cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>SKIRMISH</span>
              </button>
              <button
                type="button"
                data-testid="deploy-range-button"
                onClick={onDeployRange}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-[#101c2a] hover:bg-[#182a3f] border border-[#00e5ff]/60 text-[#00e5ff] font-mono text-[10px] font-bold tracking-[0.1em] cursor-pointer"
              >
                <Crosshair className="w-3 h-3" />
                <span>RANGE</span>
              </button>
            </div>
          </div>
        </div>

        {/* Utility Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="title-bastion-button"
            onClick={onOpenBastion}
            className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d131d]/92 hover:bg-[#162030] border border-slate-700 hover:border-[#ff8a24] text-slate-200 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-[#ff8a24]" />
            <span>THE BASTION</span>
          </button>
          <button
            type="button"
            data-testid="title-archives-button"
            onClick={onOpenArchives}
            className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d131d]/92 hover:bg-[#162030] border border-slate-700 hover:border-[#ffd700] text-slate-200 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-[#ffd700]" />
            <span>ARCHIVES ({achievementsCount}/20)</span>
          </button>
          <button
            type="button"
            data-testid="title-replay-intro-button"
            onClick={onReplayIntro}
            className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d131d]/92 hover:bg-[#162030] border border-slate-700 hover:border-[#00e5ff] text-slate-200 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>DROP INTRO</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d131d]/92 hover:bg-[#162030] border border-slate-700 hover:border-[#00e5ff] text-slate-200 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>SETTINGS</span>
          </button>
          <button
            type="button"
            onClick={onOpenControls}
            className="flex items-center gap-1.5 px-2.5 py-2 bg-[#0d131d]/92 hover:bg-[#162030] border border-slate-700 hover:border-slate-500 text-slate-300 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            <span>CONTROLS</span>
          </button>
        </div>
      </main>

      {/* Bottom Hint Bar */}
      <div
        className="relative z-10 px-8 md:px-14 pt-5 pb-6 flex flex-wrap items-center justify-between gap-4 font-mono text-[10.5px] tracking-[0.12em] text-slate-300"
        style={{
          background:
            'linear-gradient(0deg, rgba(6, 9, 15, 0.88) 0%, rgba(6, 9, 15, 0.35) 65%, rgba(6, 9, 15, 0) 100%)',
        }}
      >
        <div>
          WASD Move · 1–6 Weapons · RMB/F Blade · Space Evade · G Grenade · C Turret · Tab Bastion · B Lab · P Photo · F3 Profiler
        </div>
        <div className="text-slate-200">100% PROCEDURAL WEBGL2 &amp; WEB AUDIO</div>
      </div>
    </div>
  );
};
