import React from 'react';
import { Camera, Eye, EyeOff, LogOut, Trophy, AlertTriangle, CheckCircle2, Zap } from 'lucide-react';
import type {
  AchievementToast,
  BossRushResultSnapshot,
  BossRushRuntimeState,
  DropPodIntroState,
  ExtractionDecisionState,
  ExtractionResultSnapshot,
  ExtractionStashState,
  PhotoModeSettings,
} from '../types/endgame';
import { RIFT_MUTATOR_CATALOG } from '../engine/modes/RiftExtractionMode';
import { formatDeltaSeconds, formatSpeedrunTime } from '../engine/modes/ApexBossRushMode';

interface EndgameOverlaysProps {
  dropPodIntro: DropPodIntroState | null;
  onSkipIntro: () => void;
  showQuickBriefing: boolean;
  extractionStash: ExtractionStashState | null;
  extractionDecision: ExtractionDecisionState | null;
  extractionResult: ExtractionResultSnapshot | null;
  onExtractNow: () => void;
  onPushDeeper: () => void;
  onCloseExtractionResult: () => void;
  bossRush: BossRushRuntimeState | null;
  bossRushResult: BossRushResultSnapshot | null;
  onSkipIntermission: () => void;
  onCloseBossRushResult: () => void;
  photoMode: PhotoModeSettings;
  onUpdatePhotoSettings: (partial: Partial<PhotoModeSettings>) => void;
  onCapturePhotoPng: () => void;
  onExitPhotoMode: () => void;
  achievementToasts: AchievementToast[];
}

export const EndgameOverlays: React.FC<EndgameOverlaysProps> = ({
  dropPodIntro,
  onSkipIntro,
  showQuickBriefing,
  extractionStash,
  extractionDecision,
  extractionResult,
  onExtractNow,
  onPushDeeper,
  onCloseExtractionResult,
  bossRush,
  bossRushResult,
  onSkipIntermission,
  onCloseBossRushResult,
  photoMode,
  onUpdatePhotoSettings,
  onCapturePhotoPng,
  onExitPhotoMode,
  achievementToasts,
}) => {
  return (
    <>
      {/* 1. Drop-Pod Cold Open Cinematic Letterbox & Skip Bar */}
      {dropPodIntro?.active && (
        <div
          data-testid="drop-pod-intro-overlay"
          className="fixed inset-0 z-40 flex flex-col justify-between pointer-events-none"
        >
          <div className="h-[11vh] bg-[#04070d]/95 border-b border-slate-800/70 flex items-end justify-between px-8 pb-3">
            <span className="font-mono text-[11px] tracking-[0.22em] text-[#ff8a24]">
              {dropPodIntro.phaseLabel}
            </span>
            <span className="font-mono text-[10px] tracking-[0.16em] text-slate-400">
              ORBITAL INSERTION · RAIN DECK 01
            </span>
          </div>
          <div className="h-[11vh] bg-[#04070d]/95 border-t border-slate-800/70 flex items-center justify-between px-8 gap-6 pointer-events-auto">
            <div className="flex-1 max-w-md h-1 bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#ff7a18]"
                style={{ width: `${Math.round(dropPodIntro.progress * 100)}%` }}
              />
            </div>
            <button
              type="button"
              data-testid="skip-drop-intro-button"
              onClick={onSkipIntro}
              className="px-4 py-1.5 border border-slate-600 hover:border-[#00e5ff] bg-[#0a101b] text-slate-200 hover:text-white font-mono text-[11px] font-bold tracking-[0.14em] cursor-pointer"
            >
              SKIP INTRO [SPACE / ESC]
            </button>
          </div>
        </div>
      )}

      {/* 2. Quick Tactical Briefing Strip (Mission 1 First Spawn) */}
      {showQuickBriefing && !photoMode.active && !dropPodIntro?.active && (
        <div
          data-testid="quick-briefing-strip"
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#080c14]/90 border border-[#00e5ff]/55 font-mono text-[10px] tracking-[0.12em] text-slate-200 pointer-events-none whitespace-nowrap"
        >
          <span className="text-[#00e5ff] font-bold mr-2">BRIEFING</span>
          WASD Move · LMB Fire · RMB/F Blade Parry · Space Jet-Dash · 1–6 Weapons · [R] Active Reload · [P] Photo
        </div>
      )}

      {/* 3. Rift Extraction Live Stash Pill (Top-Right Below Utility Bar) */}
      {extractionStash?.active && !photoMode.active && (
        <div
          data-testid="extraction-stash-pill"
          className="fixed top-[108px] right-6 z-20 w-64 bg-[#080d16]/94 border border-[#10b981]/65 p-3 font-mono pointer-events-none"
        >
          <div className="flex items-center justify-between text-[10px] tracking-[0.14em]">
            <span className="text-[#10b981] font-bold">UNSECURED STASH</span>
            <span className="px-1.5 py-0.5 bg-[#10b981]/20 border border-[#10b981]/70 text-[#34d399] font-bold">
              {extractionStash.riskMultiplier.toFixed(2)}×
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[10px] text-slate-200 tabular-nums">
            <div>
              <span className="text-slate-500 block text-[8.5px]">CREDITS</span>
              {extractionStash.credits.toLocaleString()}
            </div>
            <div>
              <span className="text-slate-500 block text-[8.5px]">SCRAP</span>
              {extractionStash.scrap}
            </div>
            <div>
              <span className="text-slate-500 block text-[8.5px]">CORES</span>
              {extractionStash.riftCores}
            </div>
          </div>
          <div className="mt-1.5 text-[9.5px] text-slate-400 flex items-center justify-between">
            <span>WAVE {extractionStash.wave}</span>
            <span>{extractionStash.items.length} GEAR ITEMS</span>
          </div>
          {extractionStash.activeMutators.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {extractionStash.activeMutators.map((id) => {
                const def = RIFT_MUTATOR_CATALOG[id];
                return (
                  <span
                    key={id}
                    className="px-1.5 py-0.5 border text-[8.5px] font-bold"
                    style={{ borderColor: def.accentHex, color: def.accentHex }}
                  >
                    {def.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. Wave-5 Extraction Beacon Decision Banner */}
      {extractionDecision && !photoMode.active && (
        <div
          data-testid="extraction-decision-banner"
          className="fixed top-28 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,540px)] bg-[#08101a]/95 border border-[#10b981] shadow-2xl p-4 font-mono pointer-events-auto"
        >
          <div className="flex items-center justify-between text-[11px] tracking-[0.16em]">
            <span className="text-[#10b981] font-bold">
              WAVE {extractionDecision.waveCleared} CLEARED — BEACON ONLINE
            </span>
            <span className="text-slate-200 font-bold tabular-nums">
              {Math.ceil(extractionDecision.countdownSec)}S
            </span>
          </div>
          <div className="mt-1.5 h-1.5 bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-[#10b981] transition-all"
              style={{
                width: `${Math.round(
                  (extractionDecision.countdownSec / extractionDecision.maxCountdownSec) * 100,
                )}%`,
              }}
            />
          </div>
          {extractionDecision.nextMutatorPreview && (
            <div className="mt-2.5 flex items-center gap-2 text-[10px] text-slate-300">
              <Zap className="w-3.5 h-3.5 text-[#ff8a24] shrink-0" />
              <span>
                NEXT MUTATOR:{' '}
                <strong style={{ color: RIFT_MUTATOR_CATALOG[extractionDecision.nextMutatorPreview].accentHex }}>
                  {RIFT_MUTATOR_CATALOG[extractionDecision.nextMutatorPreview].label}
                </strong>{' '}
                — {RIFT_MUTATOR_CATALOG[extractionDecision.nextMutatorPreview].shortDesc}
              </span>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="extraction-extract-now"
              onClick={onExtractNow}
              className="py-2.5 px-3 bg-[#10b981] hover:bg-[#34d399] text-[#04100b] font-bold text-xs tracking-[0.12em] cursor-pointer"
            >
              EXTRACT NOW (BANK 100%)
            </button>
            <button
              type="button"
              data-testid="extraction-push-deeper"
              onClick={onPushDeeper}
              className="py-2.5 px-3 bg-[#1a1308] hover:bg-[#2a1d0b] border border-[#ff8a24] text-[#ffaa5c] font-bold text-xs tracking-[0.12em] cursor-pointer"
            >
              PUSH DEEPER ({extractionDecision.nextRiskMultiplier.toFixed(2)}×)
            </button>
          </div>
        </div>
      )}

      {/* 5. Extraction Result Manifest Modal */}
      {extractionResult && (
        <div
          data-testid="extraction-result-modal"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#04070d]/92 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md bg-[#080d16] border border-slate-700 p-6 font-mono shadow-2xl">
            <div className="flex items-center gap-2 text-xs tracking-[0.18em]">
              {extractionResult.extracted ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                  <span className="text-[#10b981] font-bold">EXTRACTION COMPLETE</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-[#ff2e4c]" />
                  <span className="text-[#ff2e4c] font-bold">EMERGENCY SALVAGE (50%)</span>
                </>
              )}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-[0.1em] text-slate-50">
              WAVE {extractionResult.waveReached}
              {extractionResult.newBestWave && (
                <span className="ml-2 text-xs text-[#ffd700] align-middle">NEW BEST</span>
              )}
            </h2>
            <div className="mt-4 space-y-2 text-xs border-y border-slate-800 py-3">
              <div className="flex justify-between">
                <span className="text-slate-400">RISK MULTIPLIER</span>
                <span className="text-[#10b981] font-bold">{extractionResult.riskMultiplier.toFixed(2)}×</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">CREDITS BANKED</span>
                <span className="text-slate-100 font-bold">+{extractionResult.creditsAwarded.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">ALLOY SCRAP</span>
                <span className="text-slate-100 font-bold">+{extractionResult.scrapAwarded}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">RIFT CORES</span>
                <span className="text-[#00e5ff] font-bold">+{extractionResult.riftCoresAwarded}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">GEAR RECOVERED</span>
                <span className="text-[#ff9d00] font-bold">{extractionResult.itemsAwardedCount}</span>
              </div>
              {extractionResult.keptBestItemName && (
                <div className="text-[10px] text-slate-400 pt-1">
                  TOP ITEM: <span className="text-[#ffbe55]">{extractionResult.keptBestItemName}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              data-testid="extraction-result-close"
              onClick={onCloseExtractionResult}
              className="mt-5 w-full py-3 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] font-bold text-xs tracking-[0.16em] cursor-pointer"
            >
              RETURN TO COMMAND
            </button>
          </div>
        </div>
      )}

      {/* 6. Apex Boss Rush Live Speedrun Split Timer HUD */}
      {bossRush?.active && !photoMode.active && (
        <div
          data-testid="boss-rush-hud"
          className="fixed top-[108px] right-6 z-20 w-64 bg-[#080c14]/94 border border-[#ffd700]/65 p-3 font-mono pointer-events-none"
        >
          <div className="flex items-center justify-between text-[10px] tracking-[0.14em]">
            <span className="text-[#ffd700] font-bold">APEX BOSS RUSH</span>
            <span className="text-slate-400">DEATHS: {bossRush.deaths}</span>
          </div>
          <div className="mt-1 text-xl font-bold text-slate-50 tabular-nums tracking-[0.06em]">
            {formatSpeedrunTime(bossRush.totalElapsedMs)}
          </div>
          <div className="mt-2 space-y-1 text-[10px] border-t border-slate-800 pt-2">
            {bossRush.splits.map((sp, i) => {
              const active = i === bossRush.stageIndex && !bossRush.isIntermission;
              return (
                <div
                  key={sp.bossId}
                  className={`flex items-center justify-between ${active ? 'text-[#ffd700]' : 'text-slate-300'}`}
                >
                  <span>{sp.label}</span>
                  <span className="tabular-nums flex items-center gap-1.5">
                    <span>{sp.elapsedMs !== null ? formatSpeedrunTime(sp.elapsedMs) : '--:--.---'}</span>
                    {sp.deltaMs !== null && (
                      <span className={sp.deltaMs <= 0 ? 'text-[#10b981]' : 'text-[#ff2e4c]'}>
                        {formatDeltaSeconds(sp.deltaMs)}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Boss Rush Intermission Banner */}
      {bossRush?.isIntermission && !photoMode.active && (
        <div
          data-testid="boss-rush-intermission"
          className="fixed top-28 left-1/2 -translate-x-1/2 z-30 px-6 py-4 bg-[#09111c]/95 border border-[#00e5ff] font-mono text-center pointer-events-auto"
        >
          <div className="text-xs font-bold tracking-[0.18em] text-[#00e5ff]">
            INTERMISSION RESUPPLY · {Math.ceil(bossRush.intermissionRemainingSec)}S
          </div>
          <div className="mt-1 text-[11px] text-slate-300">
            Vitals &amp; ammunition restored. Prepare for next Apex encounter.
          </div>
          <button
            type="button"
            onClick={onSkipIntermission}
            className="mt-3 px-4 py-1.5 bg-[#00e5ff] hover:bg-[#38f2ff] text-[#041016] font-bold text-[11px] tracking-[0.14em] cursor-pointer"
          >
            ENGAGE NOW [SPACE]
          </button>
        </div>
      )}

      {/* 7. Apex Boss Rush Result Modal */}
      {bossRushResult && (
        <div
          data-testid="boss-rush-result-modal"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#04070d]/92 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md bg-[#080d16] border border-[#ffd700]/75 p-6 font-mono shadow-2xl">
            <div className="text-xs tracking-[0.2em] text-[#ffd700] font-bold">
              APEX BOSS RUSH COMPLETE {bossRushResult.isNewPb ? '· NEW PB' : ''}
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <div className="text-3xl font-bold text-slate-50 tabular-nums">
                {formatSpeedrunTime(bossRushResult.totalTimeMs)}
              </div>
              <span className="px-2.5 py-1 border border-[#ffd700] bg-[#ffd700]/15 text-[#ffd700] text-xs font-bold uppercase">
                {bossRushResult.medal} MEDAL
              </span>
            </div>
            <div className="mt-4 space-y-1.5 text-xs border-y border-slate-800 py-3">
              {bossRushResult.splits.map((sp) => (
                <div key={sp.bossId} className="flex justify-between tabular-nums">
                  <span className="text-slate-400">{sp.label}</span>
                  <span className="text-slate-100">
                    {sp.elapsedMs !== null ? formatSpeedrunTime(sp.elapsedMs) : '--:--.---'}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-between text-xs">
              <span className="text-slate-400">REWARD</span>
              <span className="text-[#10b981] font-bold">
                +{bossRushResult.rewardCredits} CR · +{bossRushResult.rewardRiftCores} CORES
              </span>
            </div>
            <button
              type="button"
              onClick={onCloseBossRushResult}
              className="mt-5 w-full py-3 bg-[#ffd700] hover:bg-[#ffe033] text-[#080b11] font-bold text-xs tracking-[0.16em] cursor-pointer"
            >
              RETURN TO COMMAND
            </button>
          </div>
        </div>
      )}

      {/* 8. [P] Photo / Portfolio Showcase Mode Minimal Bar */}
      {photoMode.active && !photoMode.hideUi && (
        <div
          data-testid="photo-mode-bar"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(96vw,880px)] bg-[#070b12]/94 border border-slate-700 px-4 py-3 font-mono pointer-events-auto"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 text-[10px] text-slate-300">
              <label className="flex items-center gap-2">
                <span>FOV {Math.round(photoMode.fov)}°</span>
                <input
                  type="range"
                  min={22}
                  max={70}
                  value={photoMode.fov}
                  onChange={(e) => onUpdatePhotoSettings({ fov: Number(e.target.value) })}
                  className="w-20 accent-[#00e5ff] cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>BLOOM {photoMode.bloomBoost.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={photoMode.bloomBoost}
                  onChange={(e) => onUpdatePhotoSettings({ bloomBoost: Number(e.target.value) })}
                  className="w-20 accent-[#ff7a18] cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>EXP {photoMode.exposure.toFixed(2)}</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={photoMode.exposure}
                  onChange={(e) => onUpdatePhotoSettings({ exposure: Number(e.target.value) })}
                  className="w-20 accent-[#ffd700] cursor-pointer"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>ROLL {Math.round(photoMode.rollDeg)}°</span>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  value={photoMode.rollDeg}
                  onChange={(e) => onUpdatePhotoSettings({ rollDeg: Number(e.target.value) })}
                  className="w-20 accent-[#a855f7] cursor-pointer"
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdatePhotoSettings({ hideUi: true })}
                className="flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-700 hover:border-slate-500 text-slate-300 text-[10px] cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>[H] HIDE</span>
              </button>
              <button
                type="button"
                data-testid="photo-capture-png"
                onClick={onCapturePhotoPng}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00e5ff] hover:bg-[#38f2ff] text-[#051018] font-bold text-[10px] tracking-[0.1em] cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>CAPTURE PNG</span>
              </button>
              <button
                type="button"
                data-testid="photo-exit-button"
                onClick={onExitPhotoMode}
                className="flex items-center gap-1.5 px-2.5 py-1.5 border border-[#ff2e4c]/70 hover:bg-[#ff2e4c]/20 text-[#ff6b81] text-[10px] font-bold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>EXIT [P]</span>
              </button>
            </div>
          </div>
          <div className="mt-1.5 text-[9px] text-slate-500 tracking-[0.12em]">
            LMB DRAG ORBIT · RMB DRAG PAN · SCROLL ZOOM · WASD DOLLY · Q/E ROLL
          </div>
        </div>
      )}
      {photoMode.active && photoMode.hideUi && (
        <button
          type="button"
          onClick={() => onUpdatePhotoSettings({ hideUi: false })}
          className="fixed bottom-4 right-4 z-40 px-2.5 py-1 bg-[#080c14]/70 border border-slate-700 text-slate-400 font-mono text-[9px] flex items-center gap-1 cursor-pointer"
        >
          <Eye className="w-3 h-3" /> [H] UI
        </button>
      )}

      {/* 9. Achievement Unlock Toasts (clean non-overlapping left safe zone) */}
      {achievementToasts.length > 0 && !photoMode.hideUi && (
        <div
          data-testid="achievement-toast-stack"
          className="fixed top-[116px] left-6 z-50 flex flex-col gap-2 pointer-events-none"
        >
          {achievementToasts.map((t) => (
            <div
              key={t.id}
              className="w-72 bg-[#080d16]/96 border border-slate-600 p-3 shadow-2xl flex items-start gap-2.5 font-mono"
              style={{ borderLeftWidth: 3, borderLeftColor: t.accentHex }}
            >
              <Trophy className="w-4 h-4 shrink-0 mt-0.5" style={{ color: t.accentHex }} />
              <div className="min-w-0">
                <div className="text-[9px] tracking-[0.18em]" style={{ color: t.accentHex }}>
                  ACHIEVEMENT UNLOCKED
                </div>
                <div className="text-xs font-bold text-slate-100 truncate">{t.title}</div>
                <div className="text-[10px] text-slate-400 leading-snug">{t.description}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
