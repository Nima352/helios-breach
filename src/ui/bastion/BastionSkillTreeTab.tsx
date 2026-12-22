import React, { useMemo, useState } from 'react';
import { RotateCcw, Zap, Lock } from 'lucide-react';
import type { PlayerRPGState, SkillBranchId, SkillNodeDef, SkillNodeId } from '../../types/rpg';
import {
  SKILL_BRANCHES,
  SKILL_NODES,
  SKILL_NODE_MAP,
  canUnlockSkillNode,
  getBranchPointsSpent,
  getTotalPointsSpent,
} from '../../engine/rpg/SkillTreeRegistry';
import { RESPEC_CREDIT_COST } from '../../engine/rpg/RPGCalculator';

interface BastionSkillTreeTabProps {
  rpg: PlayerRPGState;
  onUnlockSkill: (nodeId: SkillNodeId) => void;
  onRespecSkills: () => void;
}

// Circuit-line connector coordinates inside each branch column SVG (viewBox 260 x 366)
function getNodeCenter(node: SkillNodeDef): { x: number; y: number } {
  const x = node.col === 0 ? 64 : 196;
  const y = 44 + node.row * 90;
  return { x, y };
}

export const BastionSkillTreeTab: React.FC<BastionSkillTreeTabProps> = ({
  rpg,
  onUnlockSkill,
  onRespecSkills,
}) => {
  const [selectedId, setSelectedId] = useState<SkillNodeId>('E5');
  const selectedDef = SKILL_NODE_MAP[selectedId];
  const selectedRank = rpg.skillRanks[selectedId] ?? 0;
  const unlockCheck = canUnlockSkillNode(selectedId, rpg.skillRanks, rpg.skillPoints);
  const totalSpent = getTotalPointsSpent(rpg.skillRanks);
  const canRespec = totalSpent > 0 && rpg.currencies.credits >= RESPEC_CREDIT_COST;

  const nodesByBranch = useMemo(() => {
    const map: Record<SkillBranchId, SkillNodeDef[]> = {
      vanguard: [],
      specter: [],
      engineer: [],
    };
    for (const node of SKILL_NODES) {
      map[node.branch].push(node);
    }
    return map;
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0">
      {/* 3-Branch Interactive Circuit Skill Tree */}
      <div className="lg:col-span-9 grid grid-cols-1 md:grid-cols-3 gap-3 min-h-0 overflow-y-auto pr-1">
        {SKILL_BRANCHES.map((branch) => {
          const branchNodes = nodesByBranch[branch.id];
          const spent = getBranchPointsSpent(rpg.skillRanks, branch.id);
          return (
            <div
              key={branch.id}
              className="bg-[#0a101b] border border-slate-800 p-3 flex flex-col"
            >
              {/* Branch Header */}
              <div className="pb-2 mb-2 border-b border-slate-800 flex items-baseline justify-between gap-2">
                <div>
                  <div
                    className="font-mono text-xs font-bold tracking-[0.16em]"
                    style={{ color: branch.accentHex }}
                  >
                    {branch.name}
                  </div>
                  <div className="font-mono text-[8.5px] tracking-[0.1em] text-slate-400">
                    {branch.subtitle}
                  </div>
                </div>
                <div className="font-mono text-[10px] tabular-nums text-slate-200 font-bold shrink-0">
                  {spent} PTS
                </div>
              </div>

              {/* Tier Gate Labels + SVG Circuit Tree Canvas */}
              <div className="relative w-full h-[366px] bg-[#060a12] border border-slate-800/90 overflow-hidden">
                {/* Horizontal Tier Gate Lines */}
                {[
                  { y: 88, gate: 3 },
                  { y: 178, gate: 6 },
                  { y: 268, gate: 9 },
                ].map((tierLine) => {
                  const unlockedGate = spent >= tierLine.gate;
                  return (
                    <div
                      key={tierLine.gate}
                      className="absolute left-0 right-0 flex items-center pointer-events-none"
                      style={{ top: `${tierLine.y}px` }}
                    >
                      <div
                        className="flex-1 h-px"
                        style={{
                          backgroundColor: unlockedGate
                            ? `${branch.accentHex}55`
                            : 'rgba(51, 65, 85, 0.45)',
                        }}
                      />
                      <span
                        className="px-1.5 font-mono text-[8px] tracking-[0.14em]"
                        style={{
                          color: unlockedGate ? branch.accentHex : '#475569',
                        }}
                      >
                        {tierLine.gate} PTS
                      </span>
                    </div>
                  );
                })}

                {/* SVG Circuit Connectors */}
                <svg
                  viewBox="0 0 260 366"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  {branchNodes.map((node) => {
                    if (!node.prereq) return null;
                    const parent = SKILL_NODE_MAP[node.prereq];
                    const p1 = getNodeCenter(parent);
                    const p2 = getNodeCenter(node);
                    const lit = (rpg.skillRanks[node.id] ?? 0) > 0;
                    const parentLit = (rpg.skillRanks[parent.id] ?? 0) > 0;
                    const midY = (p1.y + p2.y) * 0.5;
                    const pathD = `M ${p1.x} ${p1.y} L ${p1.x} ${midY} L ${p2.x} ${midY} L ${p2.x} ${p2.y}`;
                    return (
                      <path
                        key={`${parent.id}-${node.id}`}
                        d={pathD}
                        fill="none"
                        stroke={
                          lit
                            ? branch.accentHex
                            : parentLit
                              ? `${branch.accentHex}70`
                              : '#1e293b'
                        }
                        strokeWidth={lit ? 2.5 : 1.5}
                      />
                    );
                  })}
                </svg>

                {/* Skill Node Buttons */}
                {branchNodes.map((node) => {
                  const pos = getNodeCenter(node);
                  const rank = rpg.skillRanks[node.id] ?? 0;
                  const maxed = rank >= node.maxRank;
                  const check = canUnlockSkillNode(node.id, rpg.skillRanks, rpg.skillPoints);
                  const isSelected = selectedId === node.id;

                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`skill-node-${node.id}`}
                      data-rank={rank}
                      onClick={() => {
                        setSelectedId(node.id);
                        onUnlockSkill(node.id);
                      }}
                      onMouseEnter={() => setSelectedId(node.id)}
                      style={{
                        left: `${(pos.x / 260) * 100}%`,
                        top: `${pos.y}px`,
                        borderColor:
                          rank > 0 || isSelected
                            ? branch.accentHex
                            : check.ok
                              ? '#64748b'
                              : '#1e293b',
                        backgroundColor:
                          rank > 0
                            ? '#0f1a2b'
                            : isSelected
                              ? '#0c1524'
                              : '#080d16',
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-[122px] px-2 py-1.5 border text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[8px] tracking-[0.08em] whitespace-nowrap">
                        <span
                          className="font-bold truncate"
                          style={{
                            color:
                              rank > 0 || check.ok ? branch.accentHex : '#64748b',
                          }}
                        >
                          {node.id} · {node.shortTag}
                        </span>
                        <span
                          className={`tabular-nums font-bold shrink-0 ${
                            maxed
                              ? 'text-[#ff9d00]'
                              : rank > 0
                                ? 'text-slate-100'
                                : 'text-slate-500'
                          }`}
                        >
                          {rank}/{node.maxRank}
                        </span>
                      </div>
                      <div className="font-mono text-[9.5px] font-bold text-slate-100 truncate mt-0.5">
                        {node.name}
                      </div>
                      {/* Rank Pips */}
                      <div className="flex items-center gap-1 mt-1">
                        {Array.from({ length: node.maxRank }).map((_, idx) => (
                          <span
                            key={idx}
                            className="h-1 flex-1"
                            style={{
                              backgroundColor:
                                idx < rank ? branch.accentHex : '#1e293b',
                            }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* RIGHT INSPECTOR PANEL */}
      <div className="lg:col-span-3 bg-[#0a101b] border border-slate-800 p-3.5 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-800 font-mono">
            <span className="text-[9.5px] tracking-[0.16em] text-slate-400">NODE INSPECTOR</span>
            <span
              data-testid="skill-points-available"
              className="text-xs font-bold text-[#ff9d00] tabular-nums"
            >
              {rpg.skillPoints} SP FREE
            </span>
          </div>

          <div className="font-mono text-[9.5px] tracking-[0.16em] text-[#00e5ff] uppercase">
            {selectedDef.branch} · TIER {selectedDef.tier} ({selectedDef.gatePoints} PTS GATE)
          </div>
          <h3 className="font-mono text-base font-bold text-slate-50 mt-0.5">
            {selectedDef.name}
          </h3>
          <div className="font-mono text-[10px] text-slate-400 mt-1 tabular-nums">
            RANK{' '}
            <strong className="text-slate-100">
              {selectedRank} / {selectedDef.maxRank}
            </strong>
            {selectedDef.isActiveSkill && (
              <span className="ml-2 text-[#10b981] font-bold">ACTIVE SKILL [C]</span>
            )}
            {selectedDef.isCapstone && (
              <span className="ml-2 text-[#ff9d00] font-bold">BRANCH CAPSTONE</span>
            )}
          </div>

          <p className="font-mono text-[10.5px] text-slate-200 leading-relaxed mt-3 bg-[#070b13] border border-slate-800 p-2.5">
            {selectedDef.summary}
          </p>

          <div className="mt-3 space-y-1.5">
            <div className="font-mono text-[9px] tracking-[0.14em] text-slate-400">
              RANK PROGRESSION
            </div>
            {selectedDef.rankDetails.map((detail, idx) => {
              const unlocked = idx < selectedRank;
              return (
                <div
                  key={idx}
                  className={`px-2 py-1.5 border font-mono text-[9.5px] ${
                    unlocked
                      ? 'bg-[#0f1d2e] border-[#00e5ff]/60 text-slate-100'
                      : 'bg-[#070b13] border-slate-800/80 text-slate-400'
                  }`}
                >
                  {detail}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            data-testid="skill-unlock-btn"
            disabled={!unlockCheck.ok}
            onClick={() => onUnlockSkill(selectedDef.id)}
            className={`w-full px-3 py-2.5 border font-mono text-[11px] font-bold tracking-[0.14em] flex items-center justify-center gap-1.5 transition-colors ${
              unlockCheck.ok
                ? 'bg-[#ff6a00] hover:bg-[#ff852e] border-[#ff8a24] text-[#080b11] cursor-pointer'
                : 'bg-[#070b13] border-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            {unlockCheck.ok ? (
              <>
                <Zap className="w-3.5 h-3.5" />
                <span>UNLOCK RANK {selectedRank + 1} (1 SP)</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>{unlockCheck.reason ?? 'LOCKED'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="skill-respec-btn"
            disabled={!canRespec}
            onClick={onRespecSkills}
            className={`w-full px-3 py-2 border font-mono text-[10px] tracking-[0.12em] flex items-center justify-center gap-1.5 transition-colors ${
              canRespec
                ? 'bg-[#070b13] hover:bg-[#162030] border-slate-700 hover:border-[#00e5ff] text-slate-200 cursor-pointer'
                : 'bg-[#070b13] border-slate-800/70 text-slate-600 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>RESPEC ALL ({RESPEC_CREDIT_COST} CR)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
