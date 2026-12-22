import type { SkillBranchId, SkillNodeDef, SkillNodeId } from '../../types/rpg';

export interface SkillBranchMeta {
  id: SkillBranchId;
  name: string;
  subtitle: string;
  accentHex: string;
}

export const SKILL_BRANCHES: readonly SkillBranchMeta[] = [
  {
    id: 'vanguard',
    name: 'VANGUARD',
    subtitle: 'BALLISTICS · CRIT · SOLAR OVERDRIVE',
    accentHex: '#ff8c1a',
  },
  {
    id: 'specter',
    name: 'SPECTER',
    subtitle: 'MOBILITY · BLADE · PHASE CLOAK',
    accentHex: '#00e5ff',
  },
  {
    id: 'engineer',
    name: 'ENGINEER',
    subtitle: 'SHIELDS · ORDNANCE · AUTO-TURRET',
    accentHex: '#10b981',
  },
] as const;

export const SKILL_NODES: readonly SkillNodeDef[] = [
  // ── VANGUARD BRANCH ──────────────────────────────────────────────
  {
    id: 'V1',
    branch: 'vanguard',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Tungsten Core',
    shortTag: 'BALLISTIC',
    col: 0,
    row: 0,
    summary: '+12% Weapon Damage & +10% Armor Penetration per rank.',
    rankDetails: [
      'R1: +12% Weapon DMG · +10% Armor Pen',
      'R2: +24% Weapon DMG · +20% Armor Pen',
      'R3: +36% Weapon DMG · +30% Armor Pen',
    ],
  },
  {
    id: 'V2',
    branch: 'vanguard',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Precision Optics',
    shortTag: 'CRIT',
    col: 1,
    row: 0,
    summary: '+7% Crit Chance & +18% Crit Damage per rank.',
    rankDetails: [
      'R1: +7% Crit Chance · +18% Crit DMG',
      'R2: +14% Crit Chance · +36% Crit DMG',
      'R3: +21% Crit Chance · +54% Crit DMG',
    ],
  },
  {
    id: 'V3',
    branch: 'vanguard',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'V1',
    name: 'Kinetic Ricochet',
    shortTag: 'BOUNCE',
    col: 0,
    row: 1,
    summary: 'Critical hits ricochet a golden tracer bolt to the nearest hostile within 7m.',
    rankDetails: [
      'R1: Ricochet bolt deals 45% crit DMG',
      'R2: Ricochet bolt deals 65% crit DMG',
      'R3: Ricochet bolt deals 85% crit DMG',
    ],
  },
  {
    id: 'V4',
    branch: 'vanguard',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'V2',
    name: 'Overpressure Mag',
    shortTag: 'OVERCHARGE',
    col: 1,
    row: 1,
    summary: '+18% Mag Size per rank; boosts Active Reload overcharge damage & duration.',
    rankDetails: [
      'R1: +18% Mag · +10% Overcharge DMG · +1.2s',
      'R2: +36% Mag · +20% Overcharge DMG · +2.4s',
      'R3: +54% Mag · +30% Overcharge DMG · +3.6s',
    ],
  },
  {
    id: 'V5',
    branch: 'vanguard',
    tier: 3,
    gatePoints: 6,
    maxRank: 2,
    prereq: 'V3',
    name: 'Execute Protocol',
    shortTag: 'FINISHER',
    col: 0,
    row: 2,
    summary: 'Massive bonus damage vs targets below 30% HP; execute kills refill 15% magazine.',
    rankDetails: [
      'R1: +28% DMG below 30% HP · +15% Mag refill',
      'R2: +45% DMG below 30% HP · +15% Mag refill',
    ],
  },
  {
    id: 'V6',
    branch: 'vanguard',
    tier: 4,
    gatePoints: 9,
    maxRank: 1,
    prereq: 'V5',
    isCapstone: true,
    name: 'Solar Breach',
    shortTag: 'CAPSTONE',
    col: 0,
    row: 3,
    summary: 'Every 6th Crit or multi-pierce Railgun kill detonates a 4.2m Thermal Solar Burst + burn + shockwave.',
    rankDetails: [
      'CAPSTONE: 4.2m Solar Burst (140 thermal DMG + Burn + Hit-Stop)',
    ],
  },

  // ── SPECTER BRANCH ───────────────────────────────────────────────
  {
    id: 'S1',
    branch: 'specter',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Thruster Overdrive',
    shortTag: 'MOBILITY',
    col: 0,
    row: 0,
    summary: '-14% Jet-Dash cooldown & +8% movement speed per rank.',
    rankDetails: [
      'R1: -14% Dash CD · +8% Move Speed',
      'R2: -28% Dash CD · +16% Move Speed',
      'R3: -42% Dash CD · +24% Move Speed',
    ],
  },
  {
    id: 'S2',
    branch: 'specter',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Monomolecular Edge',
    shortTag: 'BLADE',
    col: 1,
    row: 0,
    summary: '+20% Kinetic Blade damage & +12% slash arc radius per rank.',
    rankDetails: [
      'R1: +20% Blade DMG · +12% Arc Radius',
      'R2: +40% Blade DMG · +24% Arc Radius',
      'R3: +60% Blade DMG · +36% Arc Radius',
    ],
  },
  {
    id: 'S3',
    branch: 'specter',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'S1',
    name: 'Afterimage Wake',
    shortTag: 'DECOY',
    col: 0,
    row: 1,
    summary: 'Jet-Dash drops a cyan Holographic Decoy Charge that detonates after 0.6s for Arc damage & stun.',
    rankDetails: [
      'R1: 42 Arc DMG · 0.65s stun · 3.4m blast',
      'R2: 68 Arc DMG · 0.85s stun · 3.8m blast',
      'R3: 96 Arc DMG · 1.05s stun · 4.2m blast',
    ],
  },
  {
    id: 'S4',
    branch: 'specter',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'S2',
    name: 'Reflex Dilation',
    shortTag: 'BULLET-TIME',
    col: 1,
    row: 1,
    summary: 'EVADED or DEFLECTED triggers 0.42x Bullet-Time dilation & +40% crit chance.',
    rankDetails: [
      'R1: 0.40s Bullet-Time · +40% Crit Chance',
      'R2: 0.58s Bullet-Time · +40% Crit Chance',
      'R3: 0.75s Bullet-Time · +40% Crit Chance',
    ],
  },
  {
    id: 'S5',
    branch: 'specter',
    tier: 3,
    gatePoints: 6,
    maxRank: 2,
    prereq: 'S3',
    name: 'Ghost Shroud',
    shortTag: 'CLOAK',
    col: 0,
    row: 2,
    summary: 'Elite kill or Blade 3rd-hit Finisher grants Phase Cloak; enemies drop aggro; breaking cloak deals guaranteed 2.0x Ambush Crit.',
    rankDetails: [
      'R1: 2.2s Phase Cloak · 2.0x Ambush Crit',
      'R2: 2.8s Phase Cloak · 2.0x Ambush Crit',
    ],
  },
  {
    id: 'S6',
    branch: 'specter',
    tier: 4,
    gatePoints: 9,
    maxRank: 1,
    prereq: 'S5',
    isCapstone: true,
    name: 'Aether Reaper',
    shortTag: 'CAPSTONE',
    col: 0,
    row: 3,
    summary: 'Deflect emits a 6m cyan knockback shockwave & Blade 3rd-hit launches a piercing 12m Crescent Energy Wave.',
    rankDetails: [
      'CAPSTONE: 6m Deflect Shockwave + 12m Piercing Crescent Wave',
    ],
  },

  // ── ENGINEER BRANCH ──────────────────────────────────────────────
  {
    id: 'E1',
    branch: 'engineer',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Salvage Algorithms',
    shortTag: 'SALVAGE',
    col: 0,
    row: 0,
    summary: '+22% loot magnet radius, +14% credits & scrap, and +15% Rare+ drop luck per rank.',
    rankDetails: [
      'R1: +22% Magnet · +14% Currency · +15% Luck',
      'R2: +44% Magnet · +28% Currency · +30% Luck',
      'R3: +66% Magnet · +42% Currency · +45% Luck',
    ],
  },
  {
    id: 'E2',
    branch: 'engineer',
    tier: 1,
    gatePoints: 0,
    maxRank: 3,
    name: 'Conductive Capacitors',
    shortTag: 'SHIELD',
    col: 1,
    row: 0,
    summary: '+16% Elemental/DoT damage & +20% Max Shield per rank.',
    rankDetails: [
      'R1: +16% Elemental DMG · +20% Max Shield',
      'R2: +32% Elemental DMG · +40% Max Shield',
      'R3: +48% Elemental DMG · +60% Max Shield',
    ],
  },
  {
    id: 'E3',
    branch: 'engineer',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'E2',
    name: 'Reactive Aegis',
    shortTag: 'CRYO NOVA',
    col: 1,
    row: 1,
    summary: 'Shield break emits a 5m Cryo Nova Pulse chilling attackers & cuts shield regen delay.',
    rankDetails: [
      'R1: 5m Cryo Nova · -20% Regen Delay',
      'R2: 5m Cryo Nova · -32% Regen Delay',
      'R3: 5m Cryo Nova · -45% Regen Delay',
    ],
  },
  {
    id: 'E4',
    branch: 'engineer',
    tier: 2,
    gatePoints: 3,
    maxRank: 3,
    prereq: 'E1',
    name: 'Ordnance Recycler',
    shortTag: 'GRENADE',
    col: 0,
    row: 1,
    summary: '-18% Grenade CD & +15% blast radius per rank; every 5 kills shaves 1.5s off active grenade CD.',
    rankDetails: [
      'R1: -18% CD · +15% Radius · -1.5s / 5 kills',
      'R2: -36% CD · +30% Radius · -1.5s / 5 kills',
      'R3: -54% CD · +45% Radius · -1.5s / 5 kills',
    ],
  },
  {
    id: 'E5',
    branch: 'engineer',
    tier: 3,
    gatePoints: 6,
    maxRank: 2,
    prereq: 'E3',
    isActiveSkill: true,
    name: 'Sentinel Auto-Turret',
    shortTag: 'ACTIVE [C]',
    col: 1,
    row: 2,
    summary: 'Active [C]: Deploys an articulated 3D Rotary Sentry Turret with cyan targeting laser & autonomous dual-barrel fire.',
    rankDetails: [
      'R1: 18s Duration · 24s CD · Dual-Barrel Fire',
      'R2: 22s Duration · 21s CD · +32% Turret DMG',
    ],
  },
  {
    id: 'E6',
    branch: 'engineer',
    tier: 4,
    gatePoints: 9,
    maxRank: 1,
    prereq: 'E5',
    isCapstone: true,
    name: 'Singularity Mesh',
    shortTag: 'CAPSTONE',
    col: 1,
    row: 3,
    summary: 'Allows 2 simultaneous Auto-Turrets, upgrades turret rounds to Arc-Conductive puddle chain lightning, & Singularity grenades double-implode + pull loose loot.',
    rankDetails: [
      'CAPSTONE: 2 Max Turrets · Arc-Chain Rounds · Double Singularity Loot Pull',
    ],
  },
] as const;

export const SKILL_NODE_MAP: Record<SkillNodeId, SkillNodeDef> = SKILL_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<SkillNodeId, SkillNodeDef>,
);

export function getBranchPointsSpent(
  ranks: Partial<Record<SkillNodeId, number>>,
  branch: SkillBranchId,
): number {
  let sum = 0;
  for (const node of SKILL_NODES) {
    if (node.branch === branch) {
      sum += ranks[node.id] ?? 0;
    }
  }
  return sum;
}

export function getTotalPointsSpent(ranks: Partial<Record<SkillNodeId, number>>): number {
  let sum = 0;
  for (const node of SKILL_NODES) {
    sum += ranks[node.id] ?? 0;
  }
  return sum;
}

export function canUnlockSkillNode(
  nodeId: SkillNodeId,
  ranks: Partial<Record<SkillNodeId, number>>,
  availablePoints: number,
): { ok: boolean; reason?: string } {
  const def = SKILL_NODE_MAP[nodeId];
  if (!def) return { ok: false, reason: 'Invalid skill node' };
  const currentRank = ranks[nodeId] ?? 0;
  if (currentRank >= def.maxRank) {
    return { ok: false, reason: 'MAX RANK' };
  }
  if (availablePoints <= 0) {
    return { ok: false, reason: 'NO SKILL POINTS' };
  }
  const spentInBranch = getBranchPointsSpent(ranks, def.branch);
  if (spentInBranch < def.gatePoints) {
    return { ok: false, reason: `REQUIRES ${def.gatePoints} PTS IN ${def.branch.toUpperCase()}` };
  }
  if (def.prereq && (ranks[def.prereq] ?? 0) <= 0) {
    const prereqDef = SKILL_NODE_MAP[def.prereq];
    return { ok: false, reason: `UNLOCK ${prereqDef.name.toUpperCase()} FIRST` };
  }
  return { ok: true };
}
