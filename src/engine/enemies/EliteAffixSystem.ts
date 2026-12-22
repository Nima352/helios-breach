import * as THREE from 'three';
import type { EliteAffixId } from '../../types/enemies';
import { ELITE_AFFIX_CATALOG } from './EnemyRegistry';

export interface EliteVisualAttachment {
  group: THREE.Group;
  auraRing: THREE.Mesh;
  chevronGroup: THREE.Group;
  chargeRing: THREE.Mesh;
  chargeRingMat: THREE.MeshBasicMaterial;
  auraMat: THREE.MeshBasicMaterial;
}

/**
 * Manages Elite visual signifiers (segmented amber/crimson floor aura rings,
 * floating angled chevron sigils, Cryo aura shimmer, Voltaic & Explosive Core countdown rings)
 * using shared geometries so even waves full of Elites keep draw calls minimal.
 */
export class EliteAffixSystem {
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly auraGeo: THREE.RingGeometry;
  private readonly outerTickGeo: THREE.RingGeometry;
  private readonly chevronGeo: THREE.BufferGeometry;
  private readonly chargeRingGeo: THREE.RingGeometry;

  constructor() {
    this.auraGeo = this.track(new THREE.RingGeometry(0.88, 1.04, 24));
    this.outerTickGeo = this.track(new THREE.RingGeometry(1.12, 1.18, 6));
    this.chargeRingGeo = this.track(new THREE.RingGeometry(0.25, 1.0, 28));

    // Crisp floating V-chevron geometry
    const shape = new THREE.Shape();
    shape.moveTo(-0.34, 0.14);
    shape.lineTo(0, -0.18);
    shape.lineTo(0.34, 0.14);
    shape.lineTo(0.24, 0.24);
    shape.lineTo(0, 0.02);
    shape.lineTo(-0.24, 0.24);
    shape.closePath();
    this.chevronGeo = this.track(
      new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }),
    );
    this.chevronGeo.center();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public createAttachment(radius: number, height: number): EliteVisualAttachment {
    const group = new THREE.Group();
    group.visible = false;

    const auraMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff7b00,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );

    const auraRing = new THREE.Mesh(this.auraGeo, auraMat);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.072;
    auraRing.scale.setScalar(Math.max(0.85, radius * 1.35));
    group.add(auraRing);

    const hexRing = new THREE.Mesh(this.outerTickGeo, auraMat);
    hexRing.rotation.x = -Math.PI / 2;
    hexRing.position.y = 0.073;
    hexRing.scale.setScalar(Math.max(0.85, radius * 1.35));
    auraRing.add(hexRing);

    const chevronGroup = new THREE.Group();
    chevronGroup.position.y = height + 0.52;
    const chevA = new THREE.Mesh(this.chevronGeo, auraMat);
    const chevB = new THREE.Mesh(this.chevronGeo, auraMat);
    chevB.position.y = 0.22;
    chevB.scale.setScalar(0.82);
    chevronGroup.add(chevA, chevB);
    group.add(chevronGroup);

    // Expanding warning ring for VOLTAIC shockwave or EXPLOSIVE_CORE death countdown
    const chargeRingMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff5500,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const chargeRing = new THREE.Mesh(this.chargeRingGeo, chargeRingMat);
    chargeRing.rotation.x = -Math.PI / 2;
    chargeRing.position.y = 0.08;
    chargeRing.visible = false;
    group.add(chargeRing);

    return {
      group,
      auraRing,
      chevronGroup,
      chargeRing,
      chargeRingMat,
      auraMat,
    };
  }

  public configureAttachment(
    att: EliteVisualAttachment,
    isElite: boolean,
    affixes: readonly EliteAffixId[],
    radius: number,
    height: number,
  ): void {
    att.group.visible = isElite;
    att.chargeRing.visible = false;
    att.chargeRingMat.opacity = 0;
    if (!isElite) return;

    const primaryColor =
      affixes.length > 0 ? ELITE_AFFIX_CATALOG[affixes[0]].colorHex : 0xff7b00;
    att.auraMat.color.setHex(primaryColor);

    const ringScale = Math.max(0.9, radius * 1.38);
    att.auraRing.scale.setScalar(ringScale);
    att.chevronGroup.position.y = height + 0.56;
  }

  public updateVisuals(
    att: EliteVisualAttachment,
    elapsedTime: number,
    cameraQuat: THREE.Quaternion,
    affixes: readonly EliteAffixId[],
    voltaicTelegraphProgress: number, // 0..1 when charging
    explosiveCountdownProgress: number, // 0..1 when overheating on death
  ): void {
    if (!att.group.visible) return;

    att.auraRing.rotation.z = elapsedTime * 1.2;
    att.chevronGroup.quaternion.copy(cameraQuat);
    att.chevronGroup.position.y += Math.sin(elapsedTime * 5.2) * 0.002;

    if (explosiveCountdownProgress > 0) {
      att.chargeRing.visible = true;
      att.chargeRingMat.color.setHex(0xff5500);
      const r = 1.2 + explosiveCountdownProgress * 3.8;
      att.chargeRing.scale.setScalar(r);
      att.chargeRingMat.opacity = 0.25 + explosiveCountdownProgress * 0.65;
    } else if (voltaicTelegraphProgress > 0) {
      att.chargeRing.visible = true;
      att.chargeRingMat.color.setHex(0x00d4ff);
      const r = 1.0 + voltaicTelegraphProgress * 3.4;
      att.chargeRing.scale.setScalar(r);
      att.chargeRingMat.opacity = 0.22 + voltaicTelegraphProgress * 0.6;
    } else if (affixes.includes('CRYO_CARAPACE')) {
      att.chargeRing.visible = true;
      att.chargeRingMat.color.setHex(0x38bdf8);
      att.chargeRing.scale.setScalar(4.0);
      att.chargeRingMat.opacity = 0.14 + Math.sin(elapsedTime * 3.5) * 0.04;
    } else {
      att.chargeRing.visible = false;
      att.chargeRingMat.opacity = 0;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
