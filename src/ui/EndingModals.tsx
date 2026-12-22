import React from 'react';
import type {
  EndingCutsceneSnapshot,
  EndingEpilogueSnapshot,
  EndingId,
  ProtocolChoiceState,
} from '../types/bosses';

interface EndingModalsProps {
  protocolChoice: ProtocolChoiceState | null;
  cutscene: EndingCutsceneSnapshot | null;
  epilogue: EndingEpilogueSnapshot | null;
  onSelectProtocol: (endingId: EndingId) => void;
  onCloseProtocolChoice: () => void;
  onSkipCutscene: () => void;
  onCloseEpilogue: () => void;
}

const ProtocolEmblem: React.FC<{ id: EndingId; locked?: boolean }> = ({ id, locked }) => {
  const stroke = locked
    ? '#475569'
    : id === 'purge'
      ? '#ff8c1a'
      : id === 'ascension'
        ? '#c084fc'
        : '#38f2ff';
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      {id === 'purge' && (
        <>
          <polygon points="21,4 38,34 4,34" stroke={stroke} strokeWidth="2" />
          <circle cx="21" cy="24" r="5" stroke={stroke} strokeWidth="2" />
          <line x1="21" y1="11" x2="21" y2="17" stroke={stroke} strokeWidth="2" />
        </>
      )}
      {id === 'ascension' && (
        <>
          <circle cx="21" cy="21" r="15" stroke={stroke} strokeWidth="1.8" />
          <ellipse cx="21" cy="21" rx="15" ry="6" stroke={stroke} strokeWidth="1.6" />
          <ellipse cx="21" cy="21" rx="6" ry="15" stroke={stroke} strokeWidth="1.6" />
          <circle cx="21" cy="21" r="3" fill={stroke} />
        </>
      )}
      {id === 'ghost_exit' && (
        <>
          <polygon points="21,3 37,21 21,39 5,21" stroke={stroke} strokeWidth="2" />
          <polygon points="21,11 29,21 21,31 13,21" stroke={stroke} strokeWidth="1.6" />
          <circle cx="21" cy="21" r="2.5" fill={stroke} />
        </>
      )}
    </svg>
  );
};

export const EndingModals: React.FC<EndingModalsProps> = ({
  protocolChoice,
  cutscene,
  epilogue,
  onSelectProtocol,
  onCloseProtocolChoice,
  onSkipCutscene,
  onCloseEpilogue,
}) => {
  // 1. REAL-TIME 3D ENDING CUTSCENE LETTERBOX OVERLAY
  if (cutscene) {
    return (
      <div
        data-testid="ending-cutscene-overlay"
        className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between select-none"
      >
        {/* Top Cinema Bar */}
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#05070c]/95 px-8">
          <div className="flex items-center gap-3">
            <span
              className="h-2.5 w-2.5 rotate-45"
              style={{ backgroundColor: cutscene.accentHex }}
            />
            <span className="font-mono text-xs font-black tracking-[0.24em] text-slate-100">
              {cutscene.title}
            </span>
            <span className="font-mono text-[10px] tracking-[0.2em] text-slate-400">
              // {cutscene.subtitle}
            </span>
          </div>
          {cutscene.canSkip && (
            <button
              type="button"
              data-testid="btn-skip-cutscene"
              onClick={onSkipCutscene}
              className="pointer-events-auto border border-slate-600/80 bg-slate-900/90 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.2em] text-slate-200 hover:border-amber-400 hover:text-amber-300"
            >
              SKIP CUTSCENE [SPACE]
            </button>
          )}
        </div>

        {/* Bottom Cinema Bar + Live Caption + Progress Bar */}
        <div className="border-t border-slate-800/80 bg-[#05070c]/95 px-8 py-4">
          <div className="mx-auto max-w-3xl text-center font-mono text-xs font-bold tracking-[0.18em] text-slate-100">
            {cutscene.caption}
          </div>
          <div className="mx-auto mt-3 h-1 max-w-2xl overflow-hidden bg-slate-900">
            <div
              className="h-full transition-[width] duration-100"
              style={{
                width: `${Math.round(cutscene.progress * 100)}%`,
                backgroundColor: cutscene.accentHex,
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  // 2. FINAL PROTOCOL OVERRIDE DECISION MODAL
  if (protocolChoice) {
    const cards: Array<{
      id: EndingId;
      code: 'A' | 'B' | 'C';
      title: string;
      subtitle: string;
      desc: string;
      rewardText: string;
      accentHex: string;
      locked: boolean;
    }> = [
      {
        id: 'purge',
        code: 'A',
        title: 'SCORCHED HORIZON',
        subtitle: 'PROTOCOL A // ORBITAL PURGE',
        desc: 'Sever Helios thermal containment and annihilate the station in a solar detonation, burying the Rift permanently.',
        rewardText: 'REWARD: SOLAR PURGE (OVERLORD CARBINE)',
        accentHex: '#ff8c1a',
        locked: false,
      },
      {
        id: 'ascension',
        code: 'B',
        title: 'SYMBIOSIS',
        subtitle: 'PROTOCOL B // SINGULARITY CONVERGENCE',
        desc: 'Merge Kael-04’s neural lattice directly with the Singularity Heart and claim sovereign command over the Architect’s Rift.',
        rewardText: 'REWARD: VOIDREAVER (RAILGUN) + SINGULARITY EDGE (BLADE)',
        accentHex: '#c084fc',
        locked: false,
      },
      {
        id: 'ghost_exit',
        code: 'C',
        title: "THE ARCHITECT'S TRUTH",
        subtitle: 'PROTOCOL C // SECRET GHOST EXIT',
        desc: 'Inject all six decrypted Black-Box root ciphers to collapse the Rift cleanly and escape with the uncensored Architect Archive.',
        rewardText: 'REWARD: AEGIS-ZERO (OVERLORD NEURAL IMPLANT)',
        accentHex: '#38f2ff',
        locked: !protocolChoice.ghostExitUnlocked,
      },
    ];

    return (
      <div
        data-testid="protocol-choice-modal"
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#04070d]/92 p-6 select-none"
      >
        <div className="w-full max-w-5xl border border-amber-500/50 bg-[#0b101b] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="font-mono text-[10px] font-bold tracking-[0.26em] text-amber-400">
                HELIOS PRIME NEUTRALIZED // CENTRAL SINGULARITY DAIS
              </div>
              <h2 className="mt-1 font-mono text-2xl font-black tracking-[0.16em] text-slate-100">
                FINAL PROTOCOL OVERRIDE TERMINAL
              </h2>
            </div>

            <div className="flex items-center gap-4">
              <div className="font-mono text-[10px] tracking-[0.18em] text-slate-400">
                BLACK-BOX LOGS:{' '}
                <span
                  className={
                    protocolChoice.ghostExitUnlocked
                      ? 'font-bold text-cyan-300'
                      : 'font-bold text-amber-400'
                  }
                >
                  {protocolChoice.collectedLogsCount}/6
                </span>
              </div>
              <button
                type="button"
                data-testid="protocol-close-btn"
                onClick={onCloseProtocolChoice}
                className="border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-[10px] font-bold tracking-[0.18em] text-slate-300 hover:border-slate-400 hover:text-white cursor-pointer"
              >
                RETURN [ESC]
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {cards.map((c) => {
              const completed = protocolChoice.endingsUnlocked.includes(c.id);
              return (
                <div
                  key={c.id}
                  data-testid={`protocol-card-${c.id}`}
                  className={`flex flex-col justify-between border p-4 transition-colors ${
                    c.locked
                      ? 'border-slate-800 bg-slate-950/75 opacity-75'
                      : 'border-slate-700 bg-[#0f1625] hover:border-amber-400/80'
                  }`}
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <ProtocolEmblem id={c.id} locked={c.locked} />
                      <div className="text-right">
                        <span
                          className="inline-block border px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.18em]"
                          style={{
                            borderColor: c.locked ? '#334155' : c.accentHex,
                            color: c.locked ? '#64748b' : c.accentHex,
                          }}
                        >
                          PROTOCOL {c.code}
                        </span>
                        {completed && (
                          <div className="mt-1 font-mono text-[9px] font-bold tracking-[0.16em] text-emerald-400">
                            COMPLETED
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="font-mono text-base font-black tracking-[0.14em] text-slate-100">
                      {c.title}
                    </div>
                    <div
                      className="mt-0.5 font-mono text-[10px] font-bold tracking-[0.16em]"
                      style={{ color: c.locked ? '#64748b' : c.accentHex }}
                    >
                      {c.subtitle}
                    </div>
                    <p className="mt-3 font-mono text-[11px] leading-relaxed text-slate-300">
                      {c.desc}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-slate-800 pt-3">
                    <div className="mb-3 font-mono text-[10px] font-bold tracking-[0.12em] text-yellow-300">
                      {c.rewardText}
                    </div>
                    {c.locked ? (
                      <div
                        data-testid="protocol-ghost-locked-notice"
                        className="border border-rose-900/80 bg-rose-950/40 px-3 py-2 font-mono text-[10px] tracking-[0.12em] text-rose-300"
                      >
                        LOCKED — REQUIRES 6/6 BLACK-BOX LOGS
                        {protocolChoice.missingLogMissionCodes.length > 0 && (
                          <div className="mt-1 text-[9px] text-slate-400">
                            MISSING: {protocolChoice.missingLogMissionCodes.join(', ')}
                          </div>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`btn-execute-${c.id}`}
                        onClick={() => onSelectProtocol(c.id)}
                        className="w-full border px-3 py-2 font-mono text-xs font-black tracking-[0.2em] text-slate-950 transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: c.accentHex,
                          borderColor: c.accentHex,
                        }}
                      >
                        EXECUTE PROTOCOL {c.code}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 3. EPILOGUE DOSSIER MODAL (POST-CUTSCENE + OVERLORD REWARDS + NG+ UNLOCK)
  if (epilogue) {
    return (
      <div
        data-testid="ending-epilogue-modal"
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#04060b]/94 p-6 select-none"
      >
        <div className="w-full max-w-4xl border border-yellow-500/60 bg-[#0b101b] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-4">
              <ProtocolEmblem id={epilogue.endingId} />
              <div>
                <div
                  className="font-mono text-[10px] font-bold tracking-[0.26em]"
                  style={{ color: epilogue.accentHex }}
                >
                  ENDING {epilogue.code} VERIFIED // {epilogue.subtitle}
                </div>
                <h2 className="mt-0.5 font-mono text-2xl font-black tracking-[0.16em] text-slate-100">
                  {epilogue.title}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em]">
              <span className="text-slate-400 mr-1">ENDINGS:</span>
              {(['purge', 'ascension', 'ghost_exit'] as EndingId[]).map((eid, idx) => {
                const unlocked = epilogue.stats.endingsUnlocked.includes(eid);
                const letter = idx === 0 ? 'A' : idx === 1 ? 'B' : 'C';
                return (
                  <span
                    key={eid}
                    className={`border px-2 py-0.5 font-bold ${
                      unlocked
                        ? 'border-yellow-400 bg-yellow-400/15 text-yellow-300'
                        : 'border-slate-700 bg-slate-900 text-slate-600'
                    }`}
                  >
                    {letter}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Epilogue Narrative Summary */}
          <div className="mt-4 space-y-2.5 font-mono text-xs leading-relaxed text-slate-300">
            {epilogue.summaryParagraphs.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>

          {/* Overlord Mythic Prototype Rewards */}
          <div className="mt-5">
            <div className="mb-2 font-mono text-[10px] font-black tracking-[0.24em] text-yellow-400">
              OVERLORD-TIER MYTHIC PROTOTYPE REWARDS
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {epilogue.grantedItems.map((item) => (
                <div
                  key={item.overlordId}
                  data-testid={`epilogue-reward-${item.overlordId}`}
                  className="border border-yellow-500/70 bg-[#14120a] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-black tracking-[0.14em] text-yellow-300">
                      {item.name}
                    </span>
                    <span className="border border-yellow-500/60 bg-yellow-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.16em] text-yellow-200">
                      {item.newlyGranted ? 'OVERLORD ACQUIRED' : 'ALREADY OWNED'}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] tracking-[0.16em] text-amber-400/90">
                    {item.slotLabel}
                  </div>
                  <p className="mt-2 font-mono text-[11px] leading-snug text-slate-200">
                    {item.perkSummary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* NG+ Protocol Overdrive Banner + Run Telemetry */}
          <div className="mt-5 grid grid-cols-2 gap-2 border-y border-slate-800 py-3 font-mono text-[11px] sm:grid-cols-5">
            <div>
              <div className="text-[9px] tracking-[0.16em] text-slate-500">OPERATIVE LVL</div>
              <div className="font-bold text-slate-100">{epilogue.stats.level}</div>
            </div>
            <div>
              <div className="text-[9px] tracking-[0.16em] text-slate-500">POWER SCORE</div>
              <div className="font-bold text-cyan-300">{epilogue.stats.powerScore}</div>
            </div>
            <div>
              <div className="text-[9px] tracking-[0.16em] text-slate-500">TOTAL KILLS</div>
              <div className="font-bold text-slate-100">{epilogue.stats.totalKills}</div>
            </div>
            <div>
              <div className="text-[9px] tracking-[0.16em] text-slate-500">SECTORS CLEARED</div>
              <div className="font-bold text-slate-100">{epilogue.stats.sectorsCleared}/9</div>
            </div>
            <div>
              <div className="text-[9px] tracking-[0.16em] text-slate-500">BLACK-BOX LOGS</div>
              <div className="font-bold text-amber-300">{epilogue.stats.logsCollected}/6</div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 font-mono text-[10px] font-bold tracking-[0.18em] text-amber-300">
              {epilogue.stats.ngPlusNewlyUnlocked
                ? 'NEW MODE UNLOCKED // PROTOCOL OVERDRIVE (NG+) AVAILABLE IN WAR-MAP & BASTION'
                : 'PROTOCOL OVERDRIVE (NG+) READY IN WAR-MAP & BASTION'}
            </div>
            <button
              type="button"
              data-testid="btn-epilogue-return-map"
              onClick={onCloseEpilogue}
              className="border border-yellow-400 bg-yellow-400 px-5 py-2 font-mono text-xs font-black tracking-[0.2em] text-slate-950 hover:bg-yellow-300"
            >
              RETURN TO ORBITAL WAR-MAP
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
