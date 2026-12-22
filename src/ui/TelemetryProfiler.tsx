import React from 'react';
import type { EngineTelemetry } from '../types/game';

interface TelemetryProfilerProps {
  telemetry: EngineTelemetry;
}

export const TelemetryProfiler: React.FC<TelemetryProfilerProps> = ({ telemetry }) => {
  const width = 216;
  const height = 28;
  const history = telemetry.frameHistory;

  // Build live SVG sparkline path scaled against 33.3ms (30fps) ceiling
  const points =
    history.length > 1
      ? history
          .map((ms, i) => {
            const x = (i / (history.length - 1)) * width;
            const norm = Math.min(1, ms / 36);
            const y = height - norm * (height - 4) - 2;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : `0,${height - 6} ${width},${height - 6}`;

  const target16msY = height - (16.67 / 36) * (height - 4) - 2;

  return (
    <aside
      data-testid="engineering-profiler"
      aria-label="Engineering Telemetry Profiler"
      className="fixed top-4 left-6 z-30 w-[252px] max-h-[calc(100vh-250px)] overflow-y-auto bg-[#080c14]/92 border border-slate-700/80 px-3 py-2.5 font-mono text-[10.5px] pointer-events-auto"
    >
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-800">
        <span className="text-[#00e5ff] tracking-[0.16em] font-semibold">ENGINE PROFILER</span>
        <span className="text-slate-400 text-[10px]">F3</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 tabular-nums mb-1.5">
        <div>
          <div className="text-[8.5px] tracking-[0.14em] text-slate-500">FPS</div>
          <div className="text-sm font-bold text-slate-100 leading-tight">{telemetry.fps}</div>
        </div>
        <div>
          <div className="text-[8.5px] tracking-[0.14em] text-slate-500">FRAME TIME</div>
          <div className="text-sm font-bold text-[#ff8a24] leading-tight">
            {telemetry.frameTimeMs.toFixed(1)} ms
          </div>
        </div>
      </div>

      {/* Live Frame-Time Sparkline Graph */}
      <div className="bg-[#05080f] border border-slate-800/90 p-1 mb-1.5">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block w-full">
          {/* 16.67ms (60 FPS) reference line */}
          <line
            x1="0"
            y1={target16msY}
            x2={width}
            y2={target16msY}
            stroke="rgba(255, 138, 36, 0.35)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <polyline
            fill="none"
            stroke="#00e5ff"
            strokeWidth="1.5"
            points={points}
          />
        </svg>
      </div>

      <div className="space-y-0.5 text-[9.5px] tabular-nums leading-snug">
        <div className="flex justify-between">
          <span className="text-slate-400">DRAW CALLS</span>
          <span className="text-slate-100">{telemetry.drawCalls}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">TRIANGLES</span>
          <span className="text-slate-100">{telemetry.triangles.toLocaleString()}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">ACTIVE PARTICLES</span>
          <span className="text-slate-100">{telemetry.activeParticles.toLocaleString()}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">ACTIVE PROJECTILES</span>
          <span className="text-slate-100">{telemetry.activeProjectiles}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">ACTIVE DECALS</span>
          <span className="text-slate-100">{telemetry.activeDecals}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">SHELLS / DEBRIS</span>
          <span className="text-slate-100">{telemetry.activeShellsDebris}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">ACTIVE LIGHTS</span>
          <span className="text-slate-100">{telemetry.activeLights}</span>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-800/90 space-y-0.5">
          <div className="flex justify-between">
            <span className="text-slate-400">ACTIVE ENEMIES</span>
            <span className="text-[#ff526b] font-semibold">{telemetry.activeEnemies}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">ENEMY PROJECTILES</span>
            <span className="text-[#ff8a24]">{telemetry.enemyProjectiles}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">FLOW-FIELD (MS)</span>
            <span className="text-[#00e5ff]">{telemetry.flowFieldMs.toFixed(2)} ms</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">SPATIAL GRID NODES</span>
            <span className="text-slate-100">{telemetry.spatialGridNodes}</span>
          </div>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-800/90 space-y-0.5">
          <div className="flex justify-between">
            <span className="text-slate-400">ACTIVE LOOT DROPS</span>
            <span data-testid="prof-loot-drops" className="text-[#ff9d00]">
              {telemetry.activeLootDrops}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">ACTIVE TURRETS</span>
            <span data-testid="prof-active-turrets" className="text-[#10b981] font-semibold">
              {telemetry.activeTurrets}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">TIME SCALE</span>
            <span className="text-[#00e5ff]">{telemetry.timeScale.toFixed(2)}x</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">SAVE SIZE (KB)</span>
            <span className="text-slate-100">{telemetry.saveSizeKb.toFixed(1)} KB</span>
          </div>
        </div>
        <div className="pt-1 mt-1 border-t border-slate-800/90 space-y-0.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 shrink-0">MISSION</span>
            <span data-testid="prof-mission" className="text-[#ff9d00] font-semibold truncate text-right">
              {telemetry.activeMissionLabel}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 shrink-0">BIOME</span>
            <span data-testid="prof-biome" className="text-[#00e5ff] truncate text-right">
              {telemetry.activeBiome}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 shrink-0">OBJECTIVE</span>
            <span className="text-slate-200 truncate text-right">
              {telemetry.activeObjectiveLabel}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">SECTOR / GPU GEOS</span>
            <span data-testid="prof-gpu-geos" className="text-[#10b981] font-semibold">
              {telemetry.sectorGeometries} / {telemetry.geometries}
            </span>
          </div>
        </div>
        <div
          data-testid="prof-audio-block"
          className="pt-1 mt-1 border-t border-slate-800/90 space-y-0.5"
        >
          <div className="flex justify-between">
            <span className="text-slate-400">AUDIO CTX</span>
            <span data-testid="prof-audio-ctx" className="text-[#00e5ff] uppercase font-semibold">
              {telemetry.audio.contextState}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">VOICES</span>
            <span data-testid="prof-audio-voices" className="text-slate-100">
              {telemetry.audio.activeVoices} / {telemetry.audio.maxVoices}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 shrink-0">MUSIC</span>
            <span data-testid="prof-audio-theme" className="text-[#ff9d00] truncate text-right uppercase">
              {telemetry.audio.currentTheme} · {telemetry.audio.musicIntensity}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">BPM / MODE</span>
            <span className="text-slate-200 uppercase">
              {telemetry.audio.currentBpm} · {telemetry.audio.spatialMode}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400 shrink-0">REVERB IR</span>
            <span className="text-slate-300 truncate text-right text-[9px]">
              {telemetry.audio.activeReverbProfile}
            </span>
          </div>
          <div className="pt-0.5">
            <div className="flex justify-between text-[8.5px] text-slate-400 mb-0.5">
              <span>PEAK dBFS</span>
              <span data-testid="prof-audio-peak">{telemetry.audio.peakDb.toFixed(1)} dB</span>
            </div>
            <div className="h-1.5 w-full bg-[#05080f] border border-slate-800 overflow-hidden">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${Math.max(0, Math.min(100, ((telemetry.audio.peakDb + 60) / 60) * 100))}%`,
                  backgroundColor:
                    telemetry.audio.peakDb > -3
                      ? '#ff2e4c'
                      : telemetry.audio.peakDb > -12
                        ? '#ff8a24'
                        : '#00e5ff',
                }}
              />
            </div>
          </div>
        </div>
        <div className="flex justify-between pt-1 mt-1 border-t border-slate-800/90">
          <span className="text-slate-400">PRESET / DPR</span>
          <span className="text-[#00e5ff] uppercase">
            {telemetry.preset} · {telemetry.effectiveDpr.toFixed(2)}x
          </span>
        </div>
      </div>
    </aside>
  );
};
