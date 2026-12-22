import * as THREE from 'three';
import type {
  BossAudioHooks,
  EndingCutsceneSnapshot,
  EndingEpilogueSnapshot,
  EndingId,
  ProtocolChoiceState,
} from '../../types/bosses';
import type { PlayerRPGState } from '../../types/rpg';
import { ENCRYPTED_LOGS, getMissionById } from './MissionRegistry';
import { grantEndingOverlordRewards } from '../rpg/OverlordItems';

export interface EndingVisualFeedback {
  setCameraPose: (pos: THREE.Vector3, target: THREE.Vector3) => void;
  setPostFXCinematic: (bloomMult: number, exposure: number) => void;
  setArenaLightMood: (tintHex: number | null, bloomBoost: number) => void;
  setPlayerAscensionHalo: (visible: boolean, elapsedTime: number) => void;
  spawnExplosion: (pos: THREE.Vector3, radius: number, colorHex: number) => void;
  onCameraShake: (trauma: number) => void;
  onChromaticPulse: (strength: number) => void;
  onCutsceneComplete: (epilogue: EndingEpilogueSnapshot) => void;
}

interface EndingDescriptor {
  id: EndingId;
  code: 'A' | 'B' | 'C';
  title: string;
  subtitle: string;
  accentHex: string;
  durationSec: number;
  captions: Array<{ t: number; text: string }>;
  summaryParagraphs: string[];
}

export const ENDING_DESCRIPTORS: Record<EndingId, EndingDescriptor> = {
  purge: {
    id: 'purge',
    code: 'A',
    title: 'SCORCHED HORIZON',
    subtitle: 'PROTOCOL A // ORBITAL THERMONUCLEAR PURGE',
    accentHex: '#ff8c1a',
    durationSec: 8.2,
    captions: [
      { t: 0.0, text: 'OVERRIDE CONFIRMED // SOLAR REACTOR CONTAINMENT SEVERED.' },
      { t: 0.34, text: 'AETHER-CORE DETONATION CASCADE INITIATED ACROSS ALL NINE DECKS.' },
      { t: 0.68, text: 'HELIOS STATION REDUCED TO ASH. THE RIFT CANNOT CROSS THE VACUUM.' },
    ],
    summaryParagraphs: [
      'Operative Kael-04 executed the Scorched Horizon fail-safe, overloading Helios Station’s geothermal and solar-thermal conduits in a single incandescent flash.',
      'The Rift Strain and every trace of the Architect’s Neural Archive were vaporized before the breach could reach orbital relay space. Humanity survived—blind to what truly sleeps beyond the dark.',
    ],
  },
  ascension: {
    id: 'ascension',
    code: 'B',
    title: 'SYMBIOSIS',
    subtitle: 'PROTOCOL B // SINGULARITY CONVERGENCE',
    accentHex: '#c084fc',
    durationSec: 8.2,
    captions: [
      { t: 0.0, text: 'NEURAL SHACKLES DISSOLVED // KAEL-04 MERGING WITH THE SINGULARITY CORE.' },
      { t: 0.36, text: 'THREE GOLDEN ASTROLABE RINGS LOCK INTO BIOMETRIC HARMONY.' },
      { t: 0.7, text: 'THE ARCHITECT FALLS SILENT. A NEW SOVEREIGN HOLDS THE RIFT.' },
    ],
    summaryParagraphs: [
      'Refusing to annihilate the greatest discovery in human history, Kael-04 stepped directly into the collapsing Singularity Heart and bent the Architect’s rift-lattice to their own will.',
      'Crowned in rotating astrolabe gold, the Vanguard Operative ceased to be merely human—becoming the silent warden standing between Earth and every Rift beyond the stars.',
    ],
  },
  ghost_exit: {
    id: 'ghost_exit',
    code: 'C',
    title: "THE ARCHITECT'S TRUTH",
    subtitle: 'PROTOCOL C // GHOST EXIT & ARCHIVE DECRYPTION',
    accentHex: '#38f2ff',
    durationSec: 9.0,
    captions: [
      { t: 0.0, text: 'ALL 6 BLACK-BOX CIPHERS VERIFIED // ROOT DECRYPTION KEY ACCEPTED.' },
      { t: 0.32, text: 'SINGULARITY COLLAPSED WITHOUT DETONATION — STORM CLEARING ABOVE ORBIT.' },
      { t: 0.66, text: 'STEALTH POD LAUNCHED WITH THE FULL ARCHITECT ARCHIVE. THE TRUE WAR BEGINS.' },
    ],
    summaryParagraphs: [
      'Armed with all six Encrypted Black-Box Logs recovered across Helios Station, Kael-04 bypassed Helios Prime’s false binary and executed the hidden Ghost Exit root cipher.',
      'The Rift sealed cleanly beneath a pale-gold orbital dawn as Kael-04’s stealth evacuation pod broke atmosphere—carrying the uncensored truth of the Architect’s origin straight to the Vanguard High Council.',
    ],
  },
};

/**
 * Pure helper (unit-tested in BossAndEndings.test.ts):
 * Evaluates Protocol Choice availability, strictly locking Ending C unless all 6 Black-Box Logs are collected.
 */
export function buildProtocolChoiceState(rpg: PlayerRPGState): ProtocolChoiceState {
  const collected = new Set(rpg.campaignState.collectedLogs);
  const missingMissionCodes: string[] = [];
  for (const log of ENCRYPTED_LOGS) {
    if (!collected.has(log.id)) {
      const m = getMissionById(log.missionId);
      missingMissionCodes.push(m.code);
    }
  }
  const endings = (rpg.campaignState.endingsUnlocked ?? []) as EndingId[];
  return {
    collectedLogsCount: collected.size,
    missingLogMissionCodes: missingMissionCodes,
    ghostExitUnlocked: collected.size >= 6,
    endingsUnlocked: [...endings],
    ngPlusUnlocked: endings.length > 0 || Boolean(rpg.campaignState.ngPlusOverdrive),
  };
}

/**
 * Manages the post-M9 3D Protocol Override Terminal, all 3 Real-Time 3D Ending Cutscenes
 * (`purge`, `ascension`, `ghost_exit`), Overlord Mythic reward granting, and NG+ Overdrive unlock.
 */
export class EndingSequenceController {
  private readonly scene: THREE.Scene;
  private readonly audio: BossAudioHooks;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  // 3D Protocol Override Terminal on M9 central dais
  private readonly terminalGroup = new THREE.Group();
  private readonly terminalPos = new THREE.Vector3(0, 0, -2.5);
  private readonly terminalHoloRing: THREE.Mesh;
  private readonly terminalBeam: THREE.Mesh;
  private terminalActive = false;

  // Real-time 3D Cutscene props
  private readonly fxGroup = new THREE.Group();
  private readonly purgeBeam: THREE.Mesh;
  private readonly purgeFlashSphere: THREE.Mesh;
  private readonly purgeMat: THREE.MeshBasicMaterial;
  private readonly stealthPodGroup = new THREE.Group();
  private readonly dawnDome: THREE.Mesh;
  private readonly dawnMat: THREE.MeshBasicMaterial;

  // Cutscene playback state
  private activeEnding: EndingId | null = null;
  private cutsceneTime = 0;
  private climaxTriggered = false;
  private lastBurstTime = 0;
  private activeRpgRef: PlayerRPGState | null = null;
  private activePowerScore = 0;
  private activeTotalKills = 0;
  private activePlayerPos = new THREE.Vector3();

  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpCamTarget = new THREE.Vector3();

  constructor(scene: THREE.Scene, audio: BossAudioHooks) {
    this.scene = scene;
    this.audio = audio;

    // --- 1. 3D Protocol Override Terminal ---
    this.terminalGroup.position.copy(this.terminalPos);
    this.terminalGroup.visible = false;
    this.scene.add(this.terminalGroup);

    const obsidianMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x151923, metalness: 0.9, roughness: 0.22 }),
    );
    const goldMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd700,
        emissive: 0xb45309,
        emissiveIntensity: 0.85,
        metalness: 0.95,
        roughness: 0.18,
      }),
    );
    const cyanHoloMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38f2ff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const daisBase = new THREE.Mesh(this.track(new THREE.CylinderGeometry(1.75, 2.15, 0.35, 8)), obsidianMat);
    daisBase.position.y = 0.18;
    const pedestal = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.95, 1.55, 0.72)), obsidianMat);
    pedestal.position.y = 0.98;
    const consoleFace = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.82, 0.56, 0.12)), goldMat);
    consoleFace.position.set(0, 1.52, 0.36);
    consoleFace.rotation.x = -0.45;

    this.terminalHoloRing = new THREE.Mesh(this.track(new THREE.TorusGeometry(1.15, 0.055, 8, 32)), goldMat);
    this.terminalHoloRing.position.y = 2.65;

    this.terminalBeam = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.28, 0.78, 12.0, 14, 1, true)),
      cyanHoloMat,
    );
    this.terminalBeam.position.y = 6.2;

    const termLight = new THREE.PointLight(0xffd700, 6.0, 14, 1.5);
    termLight.position.set(0, 2.5, 0);

    this.terminalGroup.add(daisBase, pedestal, consoleFace, this.terminalHoloRing, this.terminalBeam, termLight);

    // --- 2. Real-Time 3D Ending Cutscene Props ---
    this.fxGroup.visible = false;
    this.scene.add(this.fxGroup);

    this.purgeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffd27d,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.purgeBeam = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(2.8, 5.5, 42, 18, 1, true)),
      this.purgeMat,
    );
    this.purgeBeam.position.set(0, 18, -2.5);

    this.purgeFlashSphere = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(2.5, 18, 14)),
      this.purgeMat,
    );
    this.purgeFlashSphere.position.set(0, 2.2, -2.5);
    this.fxGroup.add(this.purgeBeam, this.purgeFlashSphere);

    // Ghost Exit Stealth Evacuation Pod + Pale Dawn Light Dome
    const podHullMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x263142, metalness: 0.88, roughness: 0.25 }),
    );
    const podBody = new THREE.Mesh(this.track(new THREE.ConeGeometry(1.15, 3.2, 6)), podHullMat);
    podBody.position.y = 1.6;
    const podCanopy = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.9, 0.75, 0.85)), cyanHoloMat);
    podCanopy.position.set(0, 1.85, 0.45);
    const podThruster = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.65, 2.4, 10)), cyanHoloMat);
    podThruster.rotation.x = Math.PI;
    podThruster.position.y = -1.1;
    const podLight = new THREE.PointLight(0x38f2ff, 8.0, 22, 1.4);
    podLight.position.set(0, -0.8, 0);
    this.stealthPodGroup.add(podBody, podCanopy, podThruster, podLight);
    this.stealthPodGroup.visible = false;
    this.fxGroup.add(this.stealthPodGroup);

    this.dawnMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xdaf7ff,
        transparent: true,
        opacity: 0.0,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.dawnDome = new THREE.Mesh(this.track(new THREE.SphereGeometry(48, 20, 14)), this.dawnMat);
    this.dawnDome.visible = false;
    this.fxGroup.add(this.dawnDome);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public spawnProtocolTerminal(pos: { x: number; z: number } = { x: 0, z: -2.5 }): void {
    this.terminalPos.set(pos.x, 0, pos.z);
    this.terminalGroup.position.copy(this.terminalPos);
    this.terminalGroup.visible = true;
    this.terminalActive = true;
  }

  public hideProtocolTerminal(): void {
    this.terminalActive = false;
    this.terminalGroup.visible = false;
  }

  public isTerminalActive(): boolean {
    return this.terminalActive;
  }

  public isPlayerNearTerminal(playerPos: THREE.Vector3): boolean {
    if (!this.terminalActive) return false;
    return Math.hypot(playerPos.x - this.terminalPos.x, playerPos.z - this.terminalPos.z) <= 4.4;
  }

  public updateTerminalVisuals(dt: number, elapsedTime: number): void {
    if (!this.terminalActive) return;
    this.terminalHoloRing.rotation.y += dt * 1.4;
    this.terminalHoloRing.rotation.x = Math.sin(elapsedTime * 1.8) * 0.45;
    this.terminalHoloRing.position.y = 2.65 + Math.sin(elapsedTime * 2.6) * 0.16;
    const beamScale = 0.92 + Math.sin(elapsedTime * 6) * 0.08;
    this.terminalBeam.scale.set(beamScale, 1, beamScale);
  }

  public startEndingCutscene(
    endingId: EndingId,
    rpg: PlayerRPGState,
    playerPos: THREE.Vector3,
    powerScore: number,
    totalKills: number,
    feedback: EndingVisualFeedback,
  ): void {
    this.activeEnding = endingId;
    this.cutsceneTime = 0;
    this.climaxTriggered = false;
    this.lastBurstTime = 0;
    this.activeRpgRef = rpg;
    this.activePowerScore = powerScore;
    this.activeTotalKills = totalKills;
    this.activePlayerPos.copy(playerPos);

    this.fxGroup.visible = true;
    this.purgeBeam.visible = endingId === 'purge';
    this.purgeFlashSphere.visible = endingId === 'purge';
    this.purgeMat.opacity = 0;
    this.stealthPodGroup.visible = endingId === 'ghost_exit';
    this.stealthPodGroup.position.set(playerPos.x, 0.5, playerPos.z - 2.0);
    this.dawnDome.visible = endingId === 'ghost_exit';
    this.dawnMat.opacity = 0;

    if (endingId === 'ascension') {
      feedback.setPlayerAscensionHalo(true, 0);
      feedback.setArenaLightMood(0x9b5de5, 1.45);
    } else if (endingId === 'purge') {
      feedback.setArenaLightMood(0xff6b1a, 1.5);
    } else {
      feedback.setArenaLightMood(0x38f2ff, 1.25);
    }

    this.audio.onEndingCinematicCue(endingId, 'start');
  }

  public isCutsceneActive(): boolean {
    return this.activeEnding !== null;
  }

  public skipCutscene(feedback: EndingVisualFeedback): void {
    if (!this.activeEnding) return;
    this.finishCutscene(feedback);
  }

  public updateCutscene(
    dt: number,
    elapsedTime: number,
    feedback: EndingVisualFeedback,
  ): void {
    if (!this.activeEnding) return;
    const desc = ENDING_DESCRIPTORS[this.activeEnding];
    this.cutsceneTime += dt;
    const p = Math.min(1, this.cutsceneTime / desc.durationSec);

    if (!this.climaxTriggered && p >= 0.45) {
      this.climaxTriggered = true;
      this.audio.onEndingCinematicCue(this.activeEnding, 'climax');
    }

    if (this.activeEnding === 'purge') {
      // Ending A: Dramatic high crane pullback + incandescent amber-white orbital overload beam + bloom crescendo
      const angle = 0.55 + p * 0.72;
      const dist = 12 + p * 22;
      const height = 8 + p * 21;
      this.tmpCamTarget.set(0, 2.2 + p * 3.0, -2.5);
      this.tmpCamPos.set(Math.sin(angle) * dist, height, -2.5 + Math.cos(angle) * dist);
      feedback.setCameraPose(this.tmpCamPos, this.tmpCamTarget);

      this.purgeMat.opacity = Math.min(0.92, p * 1.15);
      const beamRadius = 0.6 + p * 3.8;
      this.purgeBeam.scale.set(beamRadius, 1, beamRadius);
      this.purgeFlashSphere.scale.setScalar(1.0 + p * p * 11.0);
      feedback.setPostFXCinematic(1.25 + p * 2.2, 1.15 + p * p * 1.45);
      feedback.onCameraShake(0.18 + p * 0.45);

      if (this.cutsceneTime - this.lastBurstTime >= 0.65) {
        this.lastBurstTime = this.cutsceneTime;
        const ox = (Math.random() - 0.5) * 14;
        const oz = (Math.random() - 0.5) * 14;
        feedback.spawnExplosion(new THREE.Vector3(ox, 1.5, oz), 4.5, 0xff9d00);
      }
    } else if (this.activeEnding === 'ascension') {
      // Ending B: Tight triumphant spiral around Kael-04 + 3 Gold Astrolabe Rings + Void-Violet/Gold bloom
      const angle = p * Math.PI * 2.2;
      const dist = 8.2 - p * 2.4;
      const height = 3.2 + p * 3.5;
      this.tmpCamTarget.set(this.activePlayerPos.x, 1.65, this.activePlayerPos.z);
      this.tmpCamPos.set(
        this.activePlayerPos.x + Math.sin(angle) * dist,
        height,
        this.activePlayerPos.z + Math.cos(angle) * dist,
      );
      feedback.setCameraPose(this.tmpCamPos, this.tmpCamTarget);
      feedback.setPlayerAscensionHalo(true, elapsedTime);
      feedback.setPostFXCinematic(1.4 + Math.sin(p * Math.PI) * 0.9, 1.2 + p * 0.3);
      if (Math.random() < dt * 2.5) {
        feedback.onChromaticPulse(0.35);
      }
    } else {
      // Ending C ("THE ARCHITECT'S TRUTH"): Singularity collapse + storm clears into cold-cyan/pale-gold dawn + ascending stealth pod
      const lift = Math.max(0, (p - 0.25) / 0.75);
      const podY = 0.6 + lift * lift * 24.0;
      this.stealthPodGroup.position.set(this.activePlayerPos.x, podY, this.activePlayerPos.z - 2.0);
      this.stealthPodGroup.rotation.y = elapsedTime * 0.4;
      this.dawnMat.opacity = Math.min(0.42, p * 0.55);

      const angle = 0.4 + p * 0.9;
      this.tmpCamTarget.set(this.activePlayerPos.x, Math.min(18, podY + 1.4), this.activePlayerPos.z - 2.0);
      this.tmpCamPos.set(
        this.activePlayerPos.x + Math.sin(angle) * (12 + p * 6),
        4.5 + lift * 9.5,
        this.activePlayerPos.z + Math.cos(angle) * (12 + p * 6),
      );
      feedback.setCameraPose(this.tmpCamPos, this.tmpCamTarget);
      feedback.setPostFXCinematic(1.25 + lift * 0.55, 1.15 + p * 0.45);
    }

    if (p >= 1) {
      this.finishCutscene(feedback);
    }
  }

  private finishCutscene(feedback: EndingVisualFeedback): void {
    const endingId = this.activeEnding;
    const rpg = this.activeRpgRef;
    this.activeEnding = null;
    this.fxGroup.visible = false;
    this.stealthPodGroup.visible = false;
    this.dawnDome.visible = false;
    this.hideProtocolTerminal();

    feedback.setPlayerAscensionHalo(false, 0);
    feedback.setPostFXCinematic(1.0, 1.15);
    feedback.setArenaLightMood(null, 1.0);

    if (!endingId || !rpg) return;
    this.audio.onEndingCinematicCue(endingId, 'resolve');

    const hadAnyEndingBefore = (rpg.campaignState.endingsUnlocked?.length ?? 0) > 0;
    if (!rpg.campaignState.endingsUnlocked.includes(endingId)) {
      rpg.campaignState.endingsUnlocked.push(endingId);
    }

    // Mark M9 completed if reached via M9 or Lab Test
    if (!rpg.campaignState.completedMissions['9']) {
      rpg.campaignState.completedMissions['9'] = { bestRank: 'S', bestTimeMs: 180000 };
    }

    const grantedItems = grantEndingOverlordRewards(rpg, endingId);
    const desc = ENDING_DESCRIPTORS[endingId];

    const epilogue: EndingEpilogueSnapshot = {
      endingId,
      code: desc.code,
      title: desc.title,
      subtitle: desc.subtitle,
      accentHex: desc.accentHex,
      summaryParagraphs: desc.summaryParagraphs,
      grantedItems,
      stats: {
        level: rpg.level,
        powerScore: this.activePowerScore,
        totalKills: this.activeTotalKills,
        sectorsCleared: Object.keys(rpg.campaignState.completedMissions).length,
        logsCollected: rpg.campaignState.collectedLogs.length,
        endingsUnlocked: [...(rpg.campaignState.endingsUnlocked as EndingId[])],
        ngPlusNewlyUnlocked: !hadAnyEndingBefore,
      },
    };

    feedback.onCutsceneComplete(epilogue);
  }

  public getCutsceneSnapshot(): EndingCutsceneSnapshot | null {
    if (!this.activeEnding) return null;
    const desc = ENDING_DESCRIPTORS[this.activeEnding];
    const progress = Math.min(1, this.cutsceneTime / desc.durationSec);
    let caption = desc.captions[0].text;
    for (const c of desc.captions) {
      if (progress >= c.t) caption = c.text;
    }
    return {
      endingId: this.activeEnding,
      title: desc.title,
      subtitle: desc.subtitle,
      caption,
      accentHex: desc.accentHex,
      progress,
      canSkip: this.cutsceneTime >= 0.9,
    };
  }

  public reset(): void {
    this.activeEnding = null;
    this.fxGroup.visible = false;
    this.stealthPodGroup.visible = false;
    this.dawnDome.visible = false;
    this.hideProtocolTerminal();
  }

  public dispose(): void {
    this.reset();
    this.terminalGroup.parent?.remove(this.terminalGroup);
    this.fxGroup.parent?.remove(this.fxGroup);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
