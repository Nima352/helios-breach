import React from 'react';
import { Radio, SkipForward } from 'lucide-react';
import type { ActiveCommsState, CommsSpeakerId } from '../types/campaign';

interface CommsFeedProps {
  comms: ActiveCommsState | null;
  onSkip: () => void;
}

const SPEAKER_WAVE_BARS: Record<CommsSpeakerId, number[]> = {
  vance: [4, 11, 7, 14, 9, 5, 12, 6],
  solaris: [8, 8, 13, 6, 13, 8, 8, 11],
  voss: [5, 9, 12, 10, 6, 14, 8, 4],
  kael: [6, 10, 8, 11, 7, 9, 5, 8],
  system: [14, 4, 15, 3, 13, 5, 14, 6],
};

export const CommsFeed: React.FC<CommsFeedProps> = ({ comms, onSkip }) => {
  if (!comms) return null;

  const bars = SPEAKER_WAVE_BARS[comms.speaker] ?? SPEAKER_WAVE_BARS.system;
  const isGlitch = comms.glitch;
  const borderCol = isGlitch ? '#ff2e4c' : comms.accentHex;

  return (
    <div
      data-testid="comms-feed"
      role="status"
      aria-live="polite"
      className="w-[376px] max-w-[calc(100vw-3rem)] bg-[#060a12]/94 border border-slate-700/90 pointer-events-auto shadow-2xl overflow-hidden"
      style={{
        borderLeftWidth: '3px',
        borderLeftColor: borderCol,
      }}
    >
      {/* Header Bar */}
      <div className="px-3 py-1.5 bg-[#0b111d] border-b border-slate-800/90 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-3.5 h-3.5 shrink-0" style={{ color: borderCol }} />
          <span
            className="font-mono text-[10.5px] font-bold tracking-[0.14em] truncate"
            style={{ color: borderCol }}
          >
            {comms.speakerLabel}
          </span>
          <span className="font-mono text-[9px] tracking-[0.14em] text-slate-500 hidden sm:inline truncate">
            // {comms.speakerRole}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Procedural SVG Radio Waveform */}
          <svg
            width="38"
            height="16"
            viewBox="0 0 38 16"
            aria-hidden="true"
            className="shrink-0"
          >
            {bars.map((h, i) => {
              const phaseShift = Math.sin(comms.progress * 18 + i * 1.4) * 3.2;
              const barH = Math.max(2, Math.min(14, h * 0.72 + phaseShift));
              const y = (16 - barH) * 0.5;
              return (
                <rect
                  key={i}
                  x={i * 4.8}
                  y={y}
                  width="2.6"
                  height={barH}
                  fill={borderCol}
                  fillOpacity={0.85}
                />
              );
            })}
          </svg>

          <button
            type="button"
            tabIndex={-1}
            data-testid="comms-skip-btn"
            aria-label="Skip Radio Transmission"
            onClick={(e) => {
              e.currentTarget.blur();
              onSkip();
            }}
            className="px-1.5 py-0.5 bg-[#111927] hover:bg-[#1c283d] border border-slate-700/80 text-slate-300 hover:text-white font-mono text-[9px] tracking-[0.1em] flex items-center gap-1 cursor-pointer"
          >
            <span>[X]</span>
            <SkipForward className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>

      {/* Body with subtle glitch scanline styling on twisted/corrupted transmissions */}
      <div
        className="px-3.5 py-2.5 relative"
        style={
          isGlitch
            ? {
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(255,46,76,0.06) 0px, rgba(255,46,76,0.06) 1px, transparent 1px, transparent 3px)',
              }
            : undefined
        }
      >
        <p
          className={`font-mono text-[11.5px] leading-relaxed ${
            isGlitch ? 'text-rose-100' : 'text-slate-100'
          }`}
        >
          {comms.revealedText}
          {comms.revealedText.length < comms.fullText.length && (
            <span
              className="inline-block w-1.5 h-3 ml-0.5 align-middle"
              style={{ backgroundColor: borderCol }}
            />
          )}
        </p>

        {/* Subtle Footer Progress & Queue Counter */}
        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="h-[2px] flex-1 bg-slate-800 overflow-hidden">
            <div
              className="h-full"
              style={{
                width: `${Math.min(100, Math.round(comms.progress * 100))}%`,
                backgroundColor: borderCol,
              }}
            />
          </div>
          {comms.queueRemaining > 0 && (
            <span className="font-mono text-[9px] tracking-[0.14em] text-slate-400 tabular-nums shrink-0">
              +{comms.queueRemaining} QUEUED
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
