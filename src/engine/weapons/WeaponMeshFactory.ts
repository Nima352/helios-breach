import * as THREE from 'three';
import type { WeaponId } from '../../types/combat';

export interface ProceduralWeaponRig {
  id: WeaponId;
  group: THREE.Group;
  muzzleSocket: THREE.Object3D;
  ejectSocket: THREE.Object3D;
  chargeGlowMat: THREE.MeshStandardMaterial;
  overchargeTrimMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function buildWeaponRig(id: WeaponId): ProceduralWeaponRig {
  const group = new THREE.Group();
  const muzzleSocket = new THREE.Object3D();
  const ejectSocket = new THREE.Object3D();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const darkMetal = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c2534,
      roughness: 0.42,
      metalness: 0.78,
      envMapIntensity: 1.35,
    }),
  );
  const gunSteel = track(
    new THREE.MeshStandardMaterial({
      color: 0x35445b,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.45,
    }),
  );
  const amberAccent = track(
    new THREE.MeshStandardMaterial({
      color: 0xe66b14,
      roughness: 0.46,
      metalness: 0.42,
    }),
  );
  const crimsonAccent = track(
    new THREE.MeshStandardMaterial({
      color: 0xb9221c,
      roughness: 0.44,
      metalness: 0.35,
    }),
  );

  // Per-weapon dynamic emissives for charge glow & active-reload overcharge
  const chargeGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8ef3ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );
  const overchargeTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a364a,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 0.0,
      roughness: 0.32,
      metalness: 0.8,
    }),
  );

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  const addCyl = (
    rt: number,
    rb: number,
    h: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = Math.PI / 2,
    seg = 8,
  ) => {
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(rt, rb, h, seg)), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    group.add(m);
    return m;
  };

  if (id === 'carbine') {
    chargeGlowMat.color.setHex(0x8ef3ff);
    chargeGlowMat.emissive.setHex(0x00e5ff);
    // M9-Pulse Carbine: crisp angular assault receiver + capacitor rail + amber mag
    addBox(0.11, 0.16, 0.62, gunSteel, 0, 0, 0.24);
    addBox(0.095, 0.12, 0.44, darkMetal, 0, 0.02, 0.64);
    addBox(0.125, 0.04, 0.38, overchargeTrimMat, 0, 0.06, 0.46);
    addCyl(0.026, 0.032, 0.18, gunSteel, 0, 0.02, 0.92);
    addBox(0.068, 0.22, 0.12, amberAccent, 0, -0.14, 0.34, 0.22);
    addBox(0.06, 0.06, 0.18, darkMetal, 0, 0.11, 0.24); // holographic optic
    addBox(0.118, 0.026, 0.44, chargeGlowMat, 0, 0.045, 0.56);
    muzzleSocket.position.set(0, 0.02, 1.04);
    ejectSocket.position.set(0.08, 0.03, 0.28);
  } else if (id === 'shotgun') {
    chargeGlowMat.color.setHex(0xffb566);
    chargeGlowMat.emissive.setHex(0xff6a00);
    chargeGlowMat.emissiveIntensity = 2.6;
    // Pyre-12 Incendiary: wide heat-shroud dual-tube thermal shotgun + drum mag
    addBox(0.16, 0.18, 0.56, darkMetal, 0, 0, 0.2);
    addBox(0.17, 0.13, 0.46, gunSteel, 0, 0.025, 0.62);
    addBox(0.18, 0.04, 0.38, overchargeTrimMat, 0, 0.09, 0.56);
    // Twin heavy barrels
    addCyl(0.034, 0.036, 0.52, darkMetal, -0.042, 0.03, 0.72);
    addCyl(0.034, 0.036, 0.52, darkMetal, 0.042, 0.03, 0.72);
    // Thermal drum magazine
    addCyl(0.115, 0.115, 0.16, crimsonAccent, 0, -0.13, 0.36, 0, 12);
    // Glowing orange thermal cooling vents
    addBox(0.185, 0.032, 0.34, chargeGlowMat, 0, 0.03, 0.62);
    addBox(0.08, 0.14, 0.22, amberAccent, 0, -0.03, -0.12);
    muzzleSocket.position.set(0, 0.03, 1.02);
    ejectSocket.position.set(0.11, 0.04, 0.3);
  } else if (id === 'railgun') {
    chargeGlowMat.color.setHex(0xcffafe);
    chargeGlowMat.emissive.setHex(0x00e5ff);
    chargeGlowMat.emissiveIntensity = 1.6;
    // Valkyrie Railgun: long twin electromagnetic accelerator rails + crimson targeter
    addBox(0.14, 0.18, 0.54, darkMetal, 0, 0, 0.14);
    addBox(0.18, 0.14, 0.24, gunSteel, 0, -0.02, 0.32); // capacitor core block
    addBox(0.08, 0.09, 0.26, crimsonAccent, 0, 0.12, 0.18); // precision rail optic
    // Twin extended parallel rails
    addBox(0.036, 0.07, 0.98, gunSteel, -0.055, 0.02, 0.84);
    addBox(0.036, 0.07, 0.98, gunSteel, 0.055, 0.02, 0.84);
    // Central exposed luminous electromagnetic accelerator core
    addBox(0.045, 0.038, 0.94, chargeGlowMat, 0, 0.02, 0.82);
    // Cooling collar bridges
    for (const cz of [0.56, 0.82, 1.08]) {
      addBox(0.145, 0.095, 0.04, overchargeTrimMat, 0, 0.02, cz);
    }
    muzzleSocket.position.set(0, 0.02, 1.38);
    ejectSocket.position.set(0.1, 0.02, 0.28);
  } else if (id === 'arc_smg') {
    chargeGlowMat.color.setHex(0x9ff6ff);
    chargeGlowMat.emissive.setHex(0x00e5ff);
    chargeGlowMat.emissiveIntensity = 3.0;
    // Tempest Arc-SMG: compact PDW body + side battery cell + forked Tesla emitters
    addBox(0.12, 0.16, 0.46, darkMetal, 0, 0, 0.22);
    addBox(0.135, 0.06, 0.34, overchargeTrimMat, 0, 0.07, 0.28);
    // Side-mounted glowing cyan capacitor cell
    addCyl(0.048, 0.048, 0.26, chargeGlowMat, -0.095, 0.0, 0.3, Math.PI / 2, 10);
    // Twin forked Tesla discharge prongs
    addBox(0.026, 0.032, 0.34, gunSteel, -0.048, 0.025, 0.6);
    addBox(0.026, 0.032, 0.34, gunSteel, 0.048, 0.025, 0.6);
    // Glowing arc bridge between prongs
    addBox(0.09, 0.022, 0.05, chargeGlowMat, 0, 0.025, 0.72);
    addBox(0.09, 0.022, 0.05, chargeGlowMat, 0, 0.025, 0.54);
    addBox(0.06, 0.16, 0.09, gunSteel, 0, -0.12, 0.16, 0.15);
    muzzleSocket.position.set(0, 0.025, 0.8);
    ejectSocket.position.set(0.08, 0.02, 0.22);
  } else if (id === 'plasma_blade') {
    chargeGlowMat.color.setHex(0xcffafe);
    chargeGlowMat.emissive.setHex(0x00e5ff);
    chargeGlowMat.emissiveIntensity = 3.6;
    // Helios Plasma Blade: double-emitter brushed-steel combat hilt + luminous cyan blade
    addCyl(0.036, 0.042, 0.34, gunSteel, 0, 0, 0.06);
    addBox(0.15, 0.05, 0.08, amberAccent, 0, 0, 0.24); // handguard
    addBox(0.06, 0.06, 0.12, overchargeTrimMat, 0, 0, 0.32); // emitter shroud
    // Plasma edge core + outer beam envelope
    addBox(0.024, 0.065, 1.08, chargeGlowMat, 0, 0, 0.9);
    addBox(0.044, 0.022, 0.98, chargeGlowMat, 0, 0, 0.86);
    muzzleSocket.position.set(0, 0, 1.44);
    ejectSocket.position.set(0, 0, 0.2);
  } else {
    // micro_pod: Oblivion Micro-Pod 4-cell armored swarm launcher
    chargeGlowMat.color.setHex(0xfde68a);
    chargeGlowMat.emissive.setHex(0xff7a14);
    chargeGlowMat.emissiveIntensity = 2.6;
    addBox(0.24, 0.24, 0.56, darkMetal, 0, 0.05, 0.24);
    addBox(0.26, 0.05, 0.44, amberAccent, 0, 0.18, 0.26);
    addBox(0.26, 0.04, 0.44, overchargeTrimMat, 0, -0.07, 0.26);
    // Side target painter module
    addBox(0.08, 0.08, 0.26, crimsonAccent, 0.15, 0.11, 0.34);
    // 4 armed micro-missile warhead cones peeking from launch tubes
    const offsets: Array<[number, number]> = [
      [-0.06, 0.11],
      [0.06, 0.11],
      [-0.06, -0.01],
      [0.06, -0.01],
    ];
    for (const [ox, oy] of offsets) {
      addCyl(0.04, 0.04, 0.1, gunSteel, ox, oy, 0.52, Math.PI / 2, 8);
      addCyl(0.008, 0.032, 0.08, chargeGlowMat, ox, oy, 0.57, Math.PI / 2, 8);
    }
    muzzleSocket.position.set(0, 0.06, 0.65);
    ejectSocket.position.set(-0.14, 0.06, 0.0);
  }

  group.add(muzzleSocket, ejectSocket);

  return {
    id,
    group,
    muzzleSocket,
    ejectSocket,
    chargeGlowMat,
    overchargeTrimMat,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
