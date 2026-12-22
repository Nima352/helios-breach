import React from 'react';
import {
  RotateCcw,
  Settings,
  Activity,
  Volume2,
  VolumeX,
  Infinity as InfinityIcon,
  SlidersHorizontal,
  Shield,
  Flame,
  Radio,
} from 'lucide-react';
import type { WeaponId } from '../types/combat';
import type { ArenaMode } from '../types/enemies';
import type { HudSnapshot } from '../types/game';
import { DIFFICULTY_CONFIGS, type BastionTab } from '../types/rpg';
import { WeaponHud } from './WeaponHud';
import { BossThreatBar } from './BossThreatBar';
import { BossHUD } from './BossHUD';
import { CommsFeed } from './CommsFeed';

interface TacticalHudProps {
  snapshot: HudSnapshot;
  profilerOpen: boolean;
  labOpen: boolean;
  onSelectWeapon: (id: WeaponId) => void;
  onToggleOrdnance: () => void;
  onDeployTurret: () => void;
  onOpenBastion: (tab?: BastionTab) => void;
  onOpenCampaignMap: () => void;
  onSkipComms: () => void;
  onToggleInfiniteAmmo: () => void;
  onResetArena: () => void;
  onSetArenaMode: (mode: ArenaMode) => void;
  onToggleLab: () => void;
  onOpenSettings: () => void;
  onToggleProfiler: () => void;
  onToggleMute: () => void;
}

export const TacticalHud: React.FC<TacticalHudProps> = ({
  snapshot,
  profilerOpen,
  labOpen,
  onSelectWeapon,
  onToggleOrdnance,
  onDeployTurret,
  onOpenBastion,
  onOpenCampaignMap,
  onSkipComms,
  onToggleInfiniteAmmo,
  onResetArena,
  onSetArenaMode,
  onToggleLab,
  onOpenSettings,
  onToggleProfiler,
  onToggleMute,
}) => {
  const {
    stats,
    arsenal,
    director,
    bossBar,
    playerHpHitFlash,
    playerShieldHitFlash,
    targetsCleared,
    targetsTotal,
    hazardsCleared,
    hazardsTotal,
    rollingDps,
    muted,
    rpg,
    effectiveStats,
    turretState,
    toasts,
    difficulty,
    recommendedWaveLevel,
    isGhostShroudActive,
    isBulletTimeActive,
    campaign,
    comms,
    bespokeBoss,
    bossIntroBanner,
    protocolPromptVisible,
  } = snapshot;

  const hpPct = Math.max(0, Math.min(100, (stats.hp / stats.maxHp) * 100));
  const shieldPct = Math.max(0, Math.min(100, (stats.shield / stats.maxShield) * 100));
  const xpPct = stats.nextLevelXp > 0 ? Math.max(0, Math.min(100, (stats.xp / stats.nextLevelXp) * 100)) : 100;
  const isLowHp = hpPct <= 30 && stats.hp > 0;
  const isCampaign = director.arenaMode === 'campaign' && campaign !== null;
  const isSkirmish = director.arenaMode === 'skirmish';
  const threatDelta = recommendedWaveLevel - rpg.level;
  const diffCfg = DIFFICULTY_CONFIGS[difficulty];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Player Shield Hit Edge Ripple (Cyan) */}
      {playerShieldHitFlash > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(1, playerShieldHitFlash),
            boxShadow: 'inset 0 0 68px 10px rgba(0, 229, 255, 0.42)',
            border: '2px solid rgba(0, 229, 255, 0.5)',
          }}
        />
      )}

      {/* Player HP Hit Corner Vignette (Crimson) & Low-HP Frame Warning */}
      {(playerHpHitFlash > 0.01 || isLowHp) && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.max(isLowHp ? 0.55 : 0, Math.min(1, playerHpHitFlash)),
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(255, 46, 76, 0.48) 100%)',
            boxShadow: 'inset 0 0 54px 8px rgba(255, 46, 76, 0.35)',
          }}
        />
      )}

      {/* TOP-CENTER: Phase 6 Bespoke Multi-Phase Boss HUD OR Skirmish Boss Bar OR Wave Breather */}
      {bespokeBoss || bossIntroBanner ? (
        <BossHUD boss={bespokeBoss} introBanner={bossIntroBanner} />
      ) : bossBar ? (
        <BossThreatBar bossBar={bossBar} />
      ) : (
        isSkirmish &&
        director.wavePhase === 'breather' &&
        !snapshot.extractionDecision && (
          <div
            data-testid="wave-breather-banner"
            className="fixed top-5 left-1/2 -translate-x-1/2 z-20 px-5 py-2 bg-[#080c14]/92 border border-[#00e5ff]/60 font-mono text-xs tracking-[0.18em] text-[#00e5ff]"
          >
            WAVE {String(director.wave).padStart(2, '0')} CLEARED · NEXT DROP IN{' '}
            <span className="text-slate-50 font-bold tabular-nums">
              {director.breatherRemaining.toFixed(1)}S
            </span>
          </div>
        )
      )}

      {toasts.length > 0 && (
        <div
          data-testid="hud-toast-stack"
          className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none ${
            bespokeBoss ? 'top-[164px]' : bossBar ? 'top-[116px]' : 'top-16'
          }`}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              data-testid={`hud-toast-${toast.kind}`}
              className="px-5 py-2 bg-[#060a12]/94 border-y border-x-2 text-center shadow-lg"
              style={{ borderColor: toast.accentHex }}
            >
              <div
                className="font-mono text-xs font-bold tracking-[0.2em]"
                style={{ color: toast.accentHex }}
              >
                {toast.title}
              </div>
              <div className="font-mono text-[10px] tracking-[0.14em] text-slate-200 mt-0.5">
                {toast.subtitle}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* FINAL PROTOCOL OVERRIDE TERMINAL INTERACTION PROMPT */}
      {protocolPromptVisible && (
        <div
          data-testid="hud-protocol-prompt"
          className="fixed bottom-32 left-1/2 -translate-x-1/2 z-25 px-6 py-3 bg-[#090c14]/95 border-2 border-[#ffd700] shadow-2xl text-center pointer-events-none"
        >
          <div className="font-mono text-[9.5px] tracking-[0.24em] text-[#ffd700] font-bold">
            SINGULARITY CORE OVERRIDE READY
          </div>
          <div className="font-mono text-xs font-bold tracking-[0.16em] text-slate-50 mt-0.5">
            PRESS <span className="text-[#ffd700]">[E]</span> TO ACCESS FINAL PROTOCOL OVERRIDE TERMINAL
          </div>
        </div>
      )}

      {/* CAMPAIGN OBJECTIVE TRACKER (Top-Left normally; docks cleanly Top-Right under bar when F3 Profiler is open) */}
      {isCampaign && campaign && (
        <div
          className={`fixed z-20 flex flex-col gap-2.5 pointer-events-none ${
            profilerOpen
              ? labOpen
                ? 'top-[106px] right-[324px]'
                : 'top-[106px] right-6'
              : 'top-5 left-6'
          }`}
        >
          <div
            data-testid="campaign-objective-tracker"
            data-mission-id={campaign.missionId}
            data-stage-index={campaign.stageIndex}
            className="w-[304px] bg-[#060a12]/92 border border-slate-700/90 border-l-2 border-l-[#ff8a24] px-3.5 py-2.5 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.16em]">
              <span className="text-[#ff8a24] font-bold truncate">
                {campaign.missionCode} // {campaign.missionName}
              </span>
              <span className="text-slate-400 shrink-0 tabular-nums">
                STAGE {campaign.stageIndex + 1}/{campaign.stageCount}
              </span>
            </div>

            <div className="font-mono text-xs font-bold tracking-[0.08em] text-slate-50 mt-1">
              {campaign.objectiveTitle}
            </div>
            <div className="font-mono text-[10px] text-slate-400 mt-0.5">
              {campaign.objectiveSubtitle}
            </div>

            {/* Objective Progress Bar */}
            <div className="mt-2">
              <div className="flex items-center justify-between font-mono text-[9.5px] tabular-nums mb-1">
                <span className="text-[#00e5ff]">
                  {campaign.extracting ? 'EXTRACTING...' : campaign.stageType.replace('_', ' ').toUpperCase()}
                </span>
                <span className="text-slate-200 font-semibold">
                  {campaign.stageType === 'clear_sector' || campaign.stageType === 'destroy_nodes'
                    ? `${Math.floor(campaign.progressCurrent)} / ${campaign.progressTarget}`
                    : `${Math.round(campaign.progressFraction * 100)}%`}
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#00e5ff]"
                  style={{ width: `${Math.min(100, Math.round(campaign.progressFraction * 100))}%` }}
                />
              </div>
            </div>

            {/* M5 Reactor Core Integrity + Thermal Vent Prompt */}
            {campaign.coreHp !== null && campaign.coreMaxHp !== null && (
              <div
                data-testid="hud-reactor-core"
                className="mt-2.5 pt-2 border-t border-slate-800/90 space-y-1.5"
              >
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                  <span className="text-[#ff9d00] font-bold flex items-center gap-1">
                    <Flame className="w-3 h-3" />
                    <span>CORE INTEGRITY</span>
                  </span>
                  <span className="text-white font-bold">
                    {campaign.coreHp} / {campaign.coreMaxHp}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-900 border border-slate-800 overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, (campaign.coreHp / Math.max(1, campaign.coreMaxHp)) * 100))}%`,
                      backgroundColor:
                        campaign.coreHp / Math.max(1, campaign.coreMaxHp) < 0.35
                          ? '#ff2e4c'
                          : '#ff9d00',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[9.5px]">
                  <span className={campaign.ventReady ? 'text-[#ff9d00] font-bold' : 'text-slate-500'}>
                    {campaign.ventReady
                      ? '[E] THERMAL VENT READY (APPROACH CORE)'
                      : `VENT RECHARGING · ${campaign.ventCooldownSec.toFixed(1)}s`}
                  </span>
                </div>
              </div>
            )}

            {/* Amber Black-Box 16m Proximity Sonar */}
            {campaign.blackBoxPresent &&
              !campaign.blackBoxCollected &&
              campaign.blackBoxDistance !== null && (
                <div
                  data-testid="hud-blackbox-sonar"
                  className="mt-2 px-2.5 py-1.5 bg-[#ff9d00]/14 border border-[#ff9d00]/80 flex items-center justify-between font-mono text-[10px]"
                >
                  <span className="text-[#ffbe55] font-bold flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-[#ff9d00]" />
                    <span>
                      {campaign.blackBoxCanInteract
                        ? '[E] DECRYPT BLACK-BOX LOG'
                        : 'BLACK-BOX SIGNAL DETECTED'}
                    </span>
                  </span>
                  <span className="text-[#ff9d00] font-bold tabular-nums">
                    {campaign.blackBoxDistance.toFixed(1)}m
                  </span>
                </div>
              )}
          </div>

          {!profilerOpen && comms && <CommsFeed comms={comms} onSkip={onSkipComms} />}
        </div>
      )}

      {/* TACTICAL RADIO COMMS FEED (Standalone dock when profiler is open or outside campaign) */}
      {comms && (profilerOpen || !isCampaign) && (
        <div
          className={`fixed z-20 pointer-events-none ${
            profilerOpen ? 'bottom-5 left-[360px]' : 'top-5 left-6'
          }`}
        >
          <CommsFeed comms={comms} onSkip={onSkipComms} />
        </div>
      )}

      {/* TOP-RIGHT: Mode Switch, Lab Drawer Toggle, Wave/Range/Campaign Telemetry & Utility Controls */}
      <div className="fixed top-5 right-6 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {/* Clean WAR MAP / SKIRMISH / RANGE Toggle */}
          <div
            role="group"
            aria-label="Arena Mode Switch"
            className="flex items-center bg-[#0a0f18]/90 border border-slate-700/80 p-0.5 font-mono text-[10px] tracking-[0.12em]"
          >
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-mode-campaign"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenCampaignMap();
              }}
              className={`px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isCampaign
                  ? 'bg-[#ff9d00] text-[#080b11] font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              WAR MAP
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-mode-skirmish"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetArenaMode('skirmish');
              }}
              className={`px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isSkirmish
                  ? 'bg-[#ff6a00] text-[#080b11] font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              SKIRMISH
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-mode-range"
              onClick={(e) => {
                e.currentTarget.blur();
                onSetArenaMode('range');
              }}
              className={`px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                !isSkirmish && !isCampaign && !bespokeBoss
                  ? 'bg-[#00e5ff] text-[#080b11] font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              RANGE
            </button>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-bastion-toggle"
            aria-label="Open The Bastion Armory and Skill Tree"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenBastion('loadout');
            }}
            className="px-2.5 py-2 bg-[#0a0f18]/90 border border-[#ff9d00]/70 hover:border-[#ff9d00] text-[#ffbe55] hover:text-white font-mono text-[11px] tracking-[0.12em] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>[TAB] BASTION</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-lab-toggle"
            aria-label={labOpen ? 'Close Tactical Lab Drawer' : 'Open Tactical Lab Drawer'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLab();
            }}
            className={`px-2.5 py-2 border font-mono text-[11px] tracking-[0.12em] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              labOpen
                ? 'bg-[#ff6a00]/20 border-[#ff6a00] text-[#ff9a42]'
                : 'bg-[#0a0f18]/90 border-slate-700/80 text-slate-200 hover:border-[#ff8a24]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>[B] LAB</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-profiler-toggle"
            aria-label={profilerOpen ? 'Hide F3 Telemetry Profiler' : 'Show F3 Telemetry Profiler'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleProfiler();
            }}
            className={`px-2.5 py-2 border font-mono text-[11px] tracking-[0.12em] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              profilerOpen
                ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff]'
                : 'bg-[#0a0f18]/90 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>F3</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="p-2 bg-[#0a0f18]/90 border border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-[#00e5ff]" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Graphics and Engine Settings"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="p-2 bg-[#0a0f18]/90 border border-slate-700/80 text-slate-300 hover:border-[#ff8a24] hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* Row 2: Campaign / Skirmish / Range Telemetry Readout */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {isCampaign && campaign ? (
            <div
              data-testid="campaign-counters"
              data-mission-id={campaign.missionId}
              data-biome={campaign.biome}
              className="px-3.5 py-1.5 bg-[#0a0f18]/90 border border-slate-800/90 flex items-center gap-3 font-mono text-[11px] tabular-nums whitespace-nowrap"
            >
              <span className="text-[#ff9d00] font-bold">{campaign.missionCode}</span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                HOSTILES{' '}
                <strong className={director.activeHostiles > 0 ? 'text-[#ff526b]' : 'text-[#10b981]'}>
                  {director.activeHostiles}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                TIME{' '}
                <strong className="text-slate-100">
                  {String(Math.floor(campaign.elapsedSec / 60)).padStart(2, '0')}:
                  {String(campaign.elapsedSec % 60).padStart(2, '0')}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                DPS{' '}
                <strong className={rollingDps > 0 ? 'text-[#00e5ff]' : 'text-slate-200'}>
                  {rollingDps}
                </strong>
              </span>
            </div>
          ) : isSkirmish ? (
            <div
              data-testid="skirmish-counters"
              data-wave={director.wave}
              data-hostiles={director.activeHostiles}
              data-kills={director.totalKills}
              data-combo={director.comboCount}
              data-dps={rollingDps}
              className="px-3.5 py-1.5 bg-[#0a0f18]/90 border border-slate-800/90 flex items-center gap-3 font-mono text-[11px] tabular-nums whitespace-nowrap"
            >
              <span className="text-slate-400">
                WAVE{' '}
                <strong className="text-[#ff8a24]">
                  {String(director.wave).padStart(2, '0')}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                HOSTILES{' '}
                <strong className={director.activeHostiles > 0 ? 'text-[#ff526b]' : 'text-[#00e5ff]'}>
                  {director.activeHostiles}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                COMBO{' '}
                <strong className={director.comboCount >= 3 ? 'text-[#fbbf24]' : 'text-slate-200'}>
                  x{director.comboMultiplier.toFixed(1)}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                DPS{' '}
                <strong className={rollingDps > 0 ? 'text-[#00e5ff]' : 'text-slate-200'}>
                  {rollingDps}
                </strong>
              </span>
              {difficulty !== 'normal' && (
                <>
                  <span className="text-slate-700">|</span>
                  <span className="font-bold" style={{ color: diffCfg.accentHex }}>
                    {diffCfg.label}
                  </span>
                </>
              )}
              {threatDelta >= 3 && (
                <>
                  <span className="text-slate-700">|</span>
                  <span className="px-1.5 py-0.5 bg-[#ff2e4c]/20 border border-[#ff2e4c] text-[#ff526b] text-[9.5px] font-bold">
                    THREAT +{threatDelta}
                  </span>
                </>
              )}
            </div>
          ) : bespokeBoss ? (
            <div
              data-testid="boss-arena-counters"
              className="px-3.5 py-1.5 bg-[#0a0f18]/90 border border-slate-800/90 flex items-center gap-3 font-mono text-[11px] tabular-nums whitespace-nowrap"
            >
              <span className="text-[#ffd700] font-bold">ACT {bespokeBoss.act} BOSS</span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                DPS{' '}
                <strong className={rollingDps > 0 ? 'text-[#00e5ff]' : 'text-slate-200'}>
                  {rollingDps}
                </strong>
              </span>
            </div>
          ) : (
            <div
              data-testid="range-counters"
              data-targets-cleared={targetsCleared}
              data-hazards-cleared={hazardsCleared}
              data-dps={rollingDps}
              className="px-3.5 py-1.5 bg-[#0a0f18]/90 border border-slate-800/90 flex items-center gap-3 font-mono text-[11px] tabular-nums whitespace-nowrap"
            >
              <span className="text-slate-400">
                TARGETS{' '}
                <strong className={targetsCleared >= targetsTotal ? 'text-[#00e5ff]' : 'text-slate-100'}>
                  {targetsCleared}/{targetsTotal}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                HAZARDS{' '}
                <strong className={hazardsCleared >= hazardsTotal ? 'text-[#ff8a24]' : 'text-slate-100'}>
                  {hazardsCleared}/{hazardsTotal}
                </strong>
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                DPS{' '}
                <strong className={rollingDps > 0 ? 'text-[#00e5ff]' : 'text-slate-200'}>
                  {rollingDps}
                </strong>
              </span>
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-pressed={arsenal.infiniteAmmo}
            aria-label="Toggle Infinite Ammo"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleInfiniteAmmo();
            }}
            className={`px-2.5 py-1.5 border font-mono text-[11px] tracking-[0.1em] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              arsenal.infiniteAmmo
                ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff]'
                : 'bg-[#0a0f18]/90 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
            <span>INF</span>
          </button>

          {!isSkirmish && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Reset Ballistic Test Range"
              onClick={(e) => {
                e.currentTarget.blur();
                onResetArena();
              }}
              className="px-2.5 py-1.5 bg-[#0a0f18]/90 hover:bg-[#172233] border border-slate-700/80 hover:border-[#ff8a24]/80 text-slate-200 font-mono text-[11px] tracking-[0.1em] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 text-[#ff8a24] shrink-0" />
              <span>RESET</span>
            </button>
          )}
        </div>
      </div>

      {/* BOTTOM-LEFT: Operative Integrity, Aegis Shield, Thruster Pips & Level/XP/PS */}
      <div className="fixed bottom-6 left-6 w-[328px] bg-[#0a0f18]/90 border border-slate-700/80 px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-2 mb-1.5">
          <span
            data-testid="hud-player-level"
            className="font-mono text-[11px] tracking-[0.12em] text-slate-100 font-semibold whitespace-nowrap"
          >
            LVL {String(rpg.level).padStart(2, '0')} ·{' '}
            <span className="text-[#ff9d00]">PS {effectiveStats.powerScore}</span>
          </span>
          <span className="font-mono text-[10px] tracking-[0.1em] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            {stats.nextLevelXp > 0 ? `XP ${stats.xp}/${stats.nextLevelXp}` : 'MAX LEVEL'}
          </span>
        </div>

        <div className="h-[3px] w-full bg-slate-800 mb-2.5 overflow-hidden">
          <div className="h-full bg-[#ff8a24]" style={{ width: `${xpPct}%` }} />
        </div>

        {/* Active Skill Status & Unspent Skill Points Banner */}
        {(rpg.skillPoints > 0 || isGhostShroudActive || isBulletTimeActive) && (
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            {rpg.skillPoints > 0 && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-skill-points-badge"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenBastion('skills');
                }}
                className="pointer-events-auto px-2 py-0.5 bg-[#ff6a00] hover:bg-[#ff852e] text-[#080b11] font-mono text-[9.5px] font-bold tracking-[0.12em] cursor-pointer"
              >
                [TAB] {rpg.skillPoints} SKILL {rpg.skillPoints === 1 ? 'PT' : 'PTS'}
              </button>
            )}
            {isGhostShroudActive && (
              <span className="px-2 py-0.5 bg-[#00e5ff]/20 border border-[#00e5ff] text-[#00e5ff] font-mono text-[9.5px] font-bold tracking-[0.12em]">
                GHOST SHROUD 2× CRIT
              </span>
            )}
            {isBulletTimeActive && (
              <span className="px-2 py-0.5 bg-[#a855f7]/20 border border-[#a855f7] text-[#c084fc] font-mono text-[9.5px] font-bold tracking-[0.12em]">
                REFLEX DILATION
              </span>
            )}
          </div>
        )}

        <div className="mb-2">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em] mb-1">
            <span className="text-[#38bdf8]">AEGIS SHIELD</span>
            <span className="text-slate-200 tabular-nums font-semibold">
              {Math.round(stats.shield)} / {stats.maxShield}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="h-full bg-[#00e5ff]" style={{ width: `${shieldPct}%` }} />
          </div>
        </div>

        <div className="mb-3">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em] mb-1">
            <span className={isLowHp ? 'text-[#ff2e4c] font-bold' : 'text-slate-300'}>
              {director.godMode ? 'INTEGRITY · GOD MODE' : 'INTEGRITY'}
            </span>
            <span className="text-white tabular-nums font-semibold">
              {Math.round(stats.hp)} / {stats.maxHp}
            </span>
          </div>
          <div className="grid grid-cols-10 gap-1 h-2">
            {Array.from({ length: 10 }).map((_, idx) => {
              const segThreshold = (idx + 1) * 10;
              const filled = hpPct >= segThreshold;
              const critical = hpPct <= 30;
              return (
                <div
                  key={idx}
                  className={`h-full border ${
                    filled
                      ? critical
                        ? 'bg-[#ff2e4c] border-[#ff6b81]'
                        : 'bg-slate-100 border-slate-200'
                      : 'bg-slate-900/90 border-slate-800'
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-800/90">
          <span className="font-mono text-[10px] tracking-[0.14em] text-slate-400 whitespace-nowrap">
            THRUSTER [SPACE]
          </span>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: stats.maxThrusterCharges }).map((_, idx) => {
              const isFull = idx < stats.thrusterCharges;
              const isCharging = idx === stats.thrusterCharges;
              const pct = isFull ? 100 : isCharging ? Math.round(stats.thrusterRechargeProgress * 100) : 0;
              return (
                <div
                  key={idx}
                  className="w-12 h-2 bg-slate-900 border border-slate-700/80 overflow-hidden"
                >
                  <div
                    className={`h-full ${isFull ? 'bg-[#00e5ff]' : 'bg-[#00e5ff]/45'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Phase 2/4 6-Weapon Arsenal Dock, Tactical Grenade & Sentinel Auto-Turret */}
      <WeaponHud
        arsenal={arsenal}
        turretState={turretState}
        currencies={rpg.currencies}
        onSelectWeapon={onSelectWeapon}
        onToggleOrdnance={onToggleOrdnance}
        onDeployTurret={onDeployTurret}
      />
    </div>
  );
};
