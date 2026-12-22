import React, { useState } from 'react';
import { X, RotateCcw, Home, Play, Volume2, VolumeX, Headphones } from 'lucide-react';
import type { AudioSettings } from '../types/audio';
import type { GameMode, GraphicsPreset, GraphicsSettings } from '../types/game';

interface SettingsModalProps {
  mode: GameMode;
  initialTab: 'graphics' | 'audio' | 'controls';
  settings: GraphicsSettings;
  audioSettings: AudioSettings;
  onSelectPreset: (preset: GraphicsPreset) => void;
  onUpdateSettings: (partial: Partial<GraphicsSettings>) => void;
  onUpdateAudioSettings: (partial: Partial<AudioSettings>) => void;
  onTest3DSweep: () => void;
  onClose: () => void;
  onResetArena: () => void;
  onReturnToTitle: () => void;
}

const PRESET_LIST: Array<{ id: GraphicsPreset; label: string; desc: string }> = [
  { id: 'low', label: 'LOW', desc: '1.0x DPR · No Shadows · 400 Rain' },
  { id: 'medium', label: 'MEDIUM', desc: '1.25x · 1024 PCF · Bloom' },
  { id: 'high', label: 'HIGH', desc: '1.5x · 1024 Soft · Bloom + GLSL' },
  { id: 'ultra', label: 'ULTRA', desc: '2.0x · 2048 Soft · RTX-Tier Full FX' },
];

const CONTROL_BINDINGS: Array<{ keys: string; action: string }> = [
  { keys: 'W A S D / Arrows', action: 'Tactical Strafe Movement' },
  { keys: 'Mouse Cursor', action: '360° Aim + Adaptive Reticle' },
  { keys: 'Left-Click (Hold)', action: 'Fire / Charge Railgun / 6-Lock Pod' },
  { keys: '1 – 6 / Wheel / Q', action: 'Switch 6 Weapons / Previous Slot' },
  { keys: 'Right-Click / F / V', action: 'Plasma Blade Combo + Deflect Bolts' },
  { keys: 'G (Hold & Release)', action: 'Aim Arc & Throw Tactical Grenade' },
  { keys: 'T', action: 'Swap HE-Frag / Singularity Pulse' },
  { keys: 'R (Tap in Cyan Zone)', action: 'Active Reload (+20% Overcharge)' },
  { keys: 'Space / Shift', action: 'Jet-Dash (Perfect Evade Restores Pip)' },
  { keys: 'Tab / E / C', action: 'The Bastion / Collect Loot / Auto-Turret' },
  { keys: 'B / Z X / F3 / Esc', action: 'Combat Lab / Camera / Profiler / Menu' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  mode,
  initialTab,
  settings,
  audioSettings,
  onSelectPreset,
  onUpdateSettings,
  onUpdateAudioSettings,
  onTest3DSweep,
  onClose,
  onResetArena,
  onReturnToTitle,
}) => {
  const [tab, setTab] = useState<'graphics' | 'audio' | 'controls'>(initialTab);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Graphics and Engine Settings"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#04070d]/82 p-4"
    >
      <div className="w-full max-w-2xl bg-[#0c111b] border border-slate-700/90 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <div className="font-mono text-[10px] tracking-[0.2em] text-[#ff8a24]">
              HELIOS ENGINE CONFIGURATION
            </div>
            <h2 className="text-lg font-semibold tracking-[0.08em] text-slate-50">
              {mode === 'paused' ? 'MISSION PAUSED' : 'ENGINE SETTINGS'}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close Settings"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="flex border-b border-slate-800 px-6 gap-6">
          <button
            type="button"
            data-testid="settings-tab-graphics"
            onClick={() => setTab('graphics')}
            className={`py-3 font-mono text-xs tracking-[0.16em] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'graphics'
                ? 'border-[#00e5ff] text-[#00e5ff]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            GRAPHICS &amp; POSTFX
          </button>
          <button
            type="button"
            data-testid="settings-tab-audio"
            onClick={() => setTab('audio')}
            className={`py-3 font-mono text-xs tracking-[0.16em] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'audio'
                ? 'border-[#ff8a24] text-[#ff8a24]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            AUDIO
          </button>
          <button
            type="button"
            data-testid="settings-tab-controls"
            onClick={() => setTab('controls')}
            className={`py-3 font-mono text-xs tracking-[0.16em] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'controls'
                ? 'border-[#00e5ff] text-[#00e5ff]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            CONTROLS REFERENCE
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-6 py-5">
          {tab === 'graphics' ? (
            <div className="space-y-5">
              {/* Quality Presets */}
              <div>
                <div className="font-mono text-[11px] tracking-[0.16em] text-slate-400 mb-2.5">
                  QUALITY PRESET (LIVE HOT-SWAP)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESET_LIST.map((p) => {
                    const active = settings.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPreset(p.id)}
                        className={`px-3 py-2.5 text-left border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#00e5ff]/12 border-[#00e5ff] text-slate-50'
                            : 'bg-[#090d16] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                        }`}
                      >
                        <div className="font-mono text-xs font-bold tracking-[0.14em] flex items-center justify-between">
                          <span>{p.label}</span>
                          {p.id === 'ultra' && (
                            <span className="text-[9px] text-[#ff8a24]">RTX</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1 leading-snug">{p.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resolution Scale Slider */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-1">
                <div>
                  <div className="flex items-center justify-between font-mono text-xs mb-2">
                    <label htmlFor="res-scale-slider" className="text-slate-300 tracking-[0.1em]">
                      RESOLUTION SCALE
                    </label>
                    <span className="text-[#00e5ff] tabular-nums">
                      {Math.round(settings.resolutionScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="res-scale-slider"
                    type="range"
                    min={0.6}
                    max={1.0}
                    step={0.05}
                    value={settings.resolutionScale}
                    onChange={(e) =>
                      onUpdateSettings({ resolutionScale: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#00e5ff] cursor-pointer"
                  />
                </div>

                {/* Bloom Intensity Slider */}
                <div>
                  <div className="flex items-center justify-between font-mono text-xs mb-2">
                    <label htmlFor="bloom-slider" className="text-slate-300 tracking-[0.1em]">
                      BLOOM INTENSITY
                    </label>
                    <span className="text-[#ff8a24] tabular-nums">
                      {settings.bloomEnabled ? settings.bloomStrength.toFixed(2) : 'OFF'}
                    </span>
                  </div>
                  <input
                    id="bloom-slider"
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.05}
                    value={settings.bloomEnabled ? settings.bloomStrength : 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onUpdateSettings({
                        bloomEnabled: val > 0.01,
                        bloomStrength: val,
                      });
                    }}
                    className="w-full accent-[#ff7a18] cursor-pointer"
                  />
                </div>
              </div>

              {/* Toggle Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.cameraShakeEnabled}
                  onClick={() =>
                    onUpdateSettings({ cameraShakeEnabled: !settings.cameraShakeEnabled })
                  }
                  className="flex items-center justify-between px-3.5 py-2.5 bg-[#090d16] border border-slate-800 hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-[11px] tracking-[0.1em] text-slate-300">
                    CAMERA SHAKE
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      settings.cameraShakeEnabled ? 'text-[#00e5ff]' : 'text-slate-500'
                    }`}
                  >
                    {settings.cameraShakeEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.vignetteGrainEnabled}
                  onClick={() =>
                    onUpdateSettings({
                      vignetteGrainEnabled: !settings.vignetteGrainEnabled,
                      cinematicShaderEnabled:
                        !settings.vignetteGrainEnabled || settings.cinematicShaderEnabled,
                    })
                  }
                  className="flex items-center justify-between px-3.5 py-2.5 bg-[#090d16] border border-slate-800 hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-[11px] tracking-[0.1em] text-slate-300">
                    VIGNETTE / GRAIN
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      settings.vignetteGrainEnabled ? 'text-[#00e5ff]' : 'text-slate-500'
                    }`}
                  >
                    {settings.vignetteGrainEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.shadowsEnabled}
                  onClick={() =>
                    onUpdateSettings({
                      shadowsEnabled: !settings.shadowsEnabled,
                      shadowMapSize: !settings.shadowsEnabled
                        ? settings.shadowMapSize || 1024
                        : 0,
                    })
                  }
                  className="flex items-center justify-between px-3.5 py-2.5 bg-[#090d16] border border-slate-800 hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-[11px] tracking-[0.1em] text-slate-300">
                    REAL-TIME SHADOWS
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      settings.shadowsEnabled ? 'text-[#00e5ff]' : 'text-slate-500'
                    }`}
                  >
                    {settings.shadowsEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            </div>
          ) : tab === 'audio' ? (
            <div data-testid="settings-audio-panel" className="space-y-4">
              {/* Volume Sub-Mix Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                {(
                  [
                    { key: 'masterVolume', label: 'MASTER OUTPUT', accent: 'accent-[#ff7a18]', color: 'text-[#ff8a24]', id: 'audio-master-slider' },
                    { key: 'musicVolume', label: 'ADAPTIVE MUSIC', accent: 'accent-[#00e5ff]', color: 'text-[#00e5ff]', id: 'audio-music-slider' },
                    { key: 'sfxVolume', label: 'WEAPONS & SFX', accent: 'accent-[#00e5ff]', color: 'text-[#00e5ff]', id: 'audio-sfx-slider' },
                    { key: 'ambienceVolume', label: 'BIOME AMBIENCE', accent: 'accent-[#10b981]', color: 'text-[#34d399]', id: 'audio-ambience-slider' },
                    { key: 'uiVolume', label: 'UI & RADIO COMMS', accent: 'accent-[#ff7a18]', color: 'text-[#ff8a24]', id: 'audio-ui-slider' },
                  ] as const
                ).map((item) => {
                  const val = audioSettings[item.key];
                  return (
                    <div key={item.key}>
                      <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                        <label htmlFor={item.id} className="text-slate-300 tracking-[0.1em]">
                          {item.label}
                        </label>
                        <span
                          data-testid={`${item.id}-val`}
                          className={`${item.color} tabular-nums font-semibold`}
                        >
                          {Math.round(val * 100)}%
                        </span>
                      </div>
                      <input
                        id={item.id}
                        data-testid={item.id}
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={val}
                        onChange={(e) =>
                          onUpdateAudioSettings({ [item.key]: parseFloat(e.target.value) })
                        }
                        className={`w-full ${item.accent} cursor-pointer`}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Spatialization, Dynamic Range & Mute */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  data-testid="audio-spatial-toggle"
                  onClick={() =>
                    onUpdateAudioSettings({
                      spatialMode: audioSettings.spatialMode === 'hrtf' ? 'stereo' : 'hrtf',
                    })
                  }
                  className="flex flex-col items-start px-3.5 py-2.5 bg-[#090d16] border border-slate-800 hover:border-[#00e5ff]/70 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-[10px] tracking-[0.12em] text-slate-400">
                    SPATIALIZATION
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#00e5ff] mt-0.5">
                    {audioSettings.spatialMode === 'hrtf' ? 'HRTF (HEADPHONES)' : 'STEREO PAN'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="audio-range-toggle"
                  onClick={() =>
                    onUpdateAudioSettings({
                      dynamicRange: audioSettings.dynamicRange === 'full' ? 'night' : 'full',
                    })
                  }
                  className="flex flex-col items-start px-3.5 py-2.5 bg-[#090d16] border border-slate-800 hover:border-[#ff8a24]/70 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-[10px] tracking-[0.12em] text-slate-400">
                    DYNAMIC RANGE
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#ff8a24] mt-0.5">
                    {audioSettings.dynamicRange === 'full' ? 'FULL CINEMA' : 'NIGHT MODE'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="audio-mute-toggle"
                  onClick={() => onUpdateAudioSettings({ muted: !audioSettings.muted })}
                  className={`flex items-center justify-between px-3.5 py-2.5 border transition-colors cursor-pointer ${
                    audioSettings.muted
                      ? 'bg-[#2a1116] border-[#ff2e4c] text-[#ff6b81]'
                      : 'bg-[#090d16] border-slate-800 hover:border-slate-600 text-slate-200'
                  }`}
                >
                  <span className="font-mono text-[11px] tracking-[0.1em]">MUTE [M]</span>
                  {audioSettings.muted ? (
                    <VolumeX className="w-4 h-4 text-[#ff6b81]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#00e5ff]" />
                  )}
                </button>
              </div>

              {/* 3D Calibration Sweep */}
              <div className="pt-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-[#090d16] border border-slate-800/90 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold tracking-[0.12em] text-slate-100">
                    360° HRTF AUDIO CALIBRATION
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                    Orbits a procedural beacon around Kael-04 to verify spatial panning &amp; limiter.
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="audio-test-3d-sweep"
                  onClick={onTest3DSweep}
                  className="shrink-0 flex items-center gap-2 px-4 py-2 bg-[#0b1f29] hover:bg-[#113142] border border-[#00e5ff] text-[#00e5ff] font-mono text-[11px] font-bold tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>TEST 3D AUDIO SWEEP</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CONTROL_BINDINGS.map((b) => (
                <div
                  key={b.keys}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#090d16] border border-slate-800/90"
                >
                  <span className="text-xs text-slate-300">{b.action}</span>
                  <span className="font-mono text-[11px] font-semibold text-[#00e5ff] whitespace-nowrap">
                    {b.keys}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 bg-[#080c14]">
          <div className="flex items-center gap-2.5">
            {mode === 'paused' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onResetArena();
                    onClose();
                  }}
                  className="flex items-center gap-2 px-4 py-2 bg-[#121927] hover:bg-[#1a2436] border border-slate-700 text-slate-200 font-mono text-xs tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#ff8a24]" />
                  <span>RESET ARENA</span>
                </button>

                <button
                  type="button"
                  onClick={onReturnToTitle}
                  className="flex items-center gap-2 px-4 py-2 bg-[#121927] hover:bg-[#1a2436] border border-slate-700 text-slate-300 font-mono text-xs tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Home className="w-3.5 h-3.5 text-slate-400" />
                  <span>TITLE SCREEN</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-2 px-6 py-2.5 bg-[#ff6a00] hover:bg-[#ff7f24] text-[#080b11] font-semibold text-xs tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap"
          >
            {mode === 'paused' && <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{mode === 'paused' ? 'RESUME DEPLOYMENT' : 'CLOSE'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
