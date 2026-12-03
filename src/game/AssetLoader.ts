import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetSlot, AssetSlotInfo } from './types';
import type { MaterialLibrary } from './MaterialLibrary';
import type { RigJoints } from './AnimationSystem';

export interface LoadedModelAsset {
  slot: AssetSlot;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  visorNode: THREE.Object3D | null;
  fileName: string | null;
  source: 'default' | 'public_glb' | 'custom_glb';
}

const DB_NAME = 'overpeak_assets_db';
const STORE_NAME = 'glb_slots';

export class AssetLoader {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private customAssets = new Map<AssetSlot, LoadedModelAsset>();
  private slotInfoMap = new Map<AssetSlot, AssetSlotInfo>();

  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    const defaults: Array<[AssetSlot, string]> = [
      ['hero', 'Hero Character (.glb)'],
      ['enemy', 'Enemy Drone / Soldier (.glb)'],
      ['boss', 'Boss Mech (.glb)'],
      ['vehicle', 'City Vehicle (.glb)'],
    ];
    for (const [slot, label] of defaults) {
      this.slotInfoMap.set(slot, {
        slot,
        label,
        fileName: null,
        source: 'default',
        clipCount: 0,
        mappedCount: 0,
      });
    }
  }

  public getSlotInfos(): AssetSlotInfo[] {
    return Array.from(this.slotInfoMap.values());
  }

  public updateSlotClipStats(slot: AssetSlot, clipCount: number, mappedCount: number): void {
    const info = this.slotInfoMap.get(slot);
    if (info) {
      info.clipCount = clipCount;
      info.mappedCount = mappedCount;
    }
  }

  public async tryLoadStartupAssets(): Promise<LoadedModelAsset | null> {
    // 1. Check IndexedDB for persisted user uploads
    const slots: AssetSlot[] = ['hero', 'enemy', 'boss', 'vehicle'];
    for (const slot of slots) {
      try {
        const stored = await this.readFromDb(slot);
        if (stored) {
          const parsed = await this.parseGlbBuffer(slot, stored.buffer, stored.fileName, 'custom_glb');
          this.customAssets.set(slot, parsed);
        }
      } catch {
        // ignore corrupt storage
      }
    }

    if (this.customAssets.has('hero')) {
      return this.customAssets.get('hero')!;
    }

    // 2. Check for /models/hero.glb without triggering HTML SPA parse errors
    try {
      const res = await fetch('/models/hero.glb');
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('text/html')) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength >= 12) {
            const magic = new DataView(buf).getUint32(0, true);
            // 'glTF' little-endian = 0x46546C67
            if (magic === 0x46546c67) {
              const asset = await this.parseGlbBuffer('hero', buf, 'hero.glb', 'public_glb');
              this.customAssets.set('hero', asset);
              return asset;
            }
          }
        }
      }
    } catch {
      // Fall back smoothly to procedural hero rig
    }

    return null;
  }

  public async uploadGlbFile(slot: AssetSlot, file: File): Promise<LoadedModelAsset> {
    const buffer = await file.arrayBuffer();
    const asset = await this.parseGlbBuffer(slot, buffer, file.name, 'custom_glb');
    this.customAssets.set(slot, asset);
    try {
      await this.writeToDb(slot, file.name, buffer);
    } catch {
      // ignore storage quota errors
    }
    return asset;
  }

  public async clearSlot(slot: AssetSlot): Promise<void> {
    this.customAssets.delete(slot);
    const info = this.slotInfoMap.get(slot);
    if (info) {
      info.fileName = null;
      info.source = 'default';
      info.clipCount = 0;
      info.mappedCount = 0;
    }
    try {
      await this.deleteFromDb(slot);
    } catch {
      // ignore
    }
  }

  public getCustomAsset(slot: AssetSlot): LoadedModelAsset | null {
    return this.customAssets.get(slot) || null;
  }

  public cloneCustomInstance(slot: AssetSlot): { scene: THREE.Group; animations: THREE.AnimationClip[]; visorNode: THREE.Object3D | null } | null {
    const asset = this.customAssets.get(slot);
    if (!asset) return null;
    const cloned = cloneSkinned(asset.scene) as THREE.Group;
    let visorNode: THREE.Object3D | null = null;
    cloned.traverse((obj) => {
      const n = obj.name.toLowerCase();
      if (!visorNode && (n.includes('visor') || n.includes('eye') || n.includes('head'))) {
        visorNode = obj;
      }
    });
    return { scene: cloned, animations: asset.animations, visorNode };
  }

  private async parseGlbBuffer(
    slot: AssetSlot,
    buffer: ArrayBuffer,
    fileName: string,
    source: 'public_glb' | 'custom_glb',
  ): Promise<LoadedModelAsset> {
    const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
      this.gltfLoader.parse(
        buffer,
        '',
        (res) => resolve({ scene: res.scene, animations: res.animations || [] }),
        (err) => reject(err),
      );
    });

    const root = new THREE.Group();
    const model = gltf.scene;
    root.add(model);

    // Normalize scale & align bottom bounding box to y = 0
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());

    if (slot === 'vehicle') {
      const maxXZ = Math.max(size.x, size.z, 0.001);
      const scale = 4.2 / maxXZ;
      model.scale.multiplyScalar(scale);
    } else if (slot === 'boss') {
      const h = Math.max(size.y, 0.001);
      const scale = 4.6 / h;
      model.scale.multiplyScalar(scale);
    } else {
      const h = Math.max(size.y, 0.001);
      const scale = 1.85 / h;
      model.scale.multiplyScalar(scale);
    }

    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBox.min.y;

    let visorNode: THREE.Object3D | null = null;

    model.traverse((child) => {
      const nameLow = child.name.toLowerCase();
      if (!visorNode && (nameLow.includes('visor') || nameLow.includes('eye') || nameLow.includes('head'))) {
        visorNode = child;
      }
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'envMapIntensity' in m) {
            (m as THREE.MeshStandardMaterial).envMapIntensity = 0.75;
          }
          const std = m as THREE.MeshStandardMaterial;
          [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap].forEach((tex) => {
            if (tex) tex.anisotropy = 8;
          });
        }
      }
    });

    const info = this.slotInfoMap.get(slot);
    if (info) {
      info.fileName = fileName;
      info.source = source;
      info.clipCount = gltf.animations.length;
    }

    return {
      slot,
      scene: root,
      animations: gltf.animations,
      visorNode,
      fileName,
      source,
    };
  }

  // IndexedDB persistence helpers
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async writeToDb(slot: AssetSlot, fileName: string, buffer: ArrayBuffer): Promise<void> {
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ fileName, buffer }, slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  private async readFromDb(slot: AssetSlot): Promise<{ fileName: string; buffer: ArrayBuffer } | null> {
    const db = await this.openDb();
    const res = await new Promise<{ fileName: string; buffer: ArrayBuffer } | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slot);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  }

  private async deleteFromDb(slot: AssetSlot): Promise<void> {
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  // =========================================================================
  // HIGH-DETAIL PROCEDURAL ARTICULATED PBR HUMANOID HERO RIG (16+ PARTS)
  // =========================================================================
  public buildProceduralHeroRig(mats: MaterialLibrary): RigJoints {
    const root = new THREE.Group();
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.98, 0);
    root.add(pelvis);

    const makeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      return m;
    };

    // Pelvis + Armored Tactical Belt + Side Pouches
    const pelvisMesh = makeMesh(new THREE.CylinderGeometry(0.165, 0.145, 0.19, 14), mats.heroSuitMat);
    pelvis.add(pelvisMesh);
    const hipArmor = makeMesh(new THREE.BoxGeometry(0.37, 0.12, 0.25), mats.heroArmorMat);
    hipArmor.position.y = 0.04;
    pelvis.add(hipArmor);
    const beltMesh = makeMesh(new THREE.CylinderGeometry(0.185, 0.185, 0.065, 16), mats.heroArmorMat);
    beltMesh.position.y = 0.07;
    pelvis.add(beltMesh);
    const beltCore = makeMesh(new THREE.BoxGeometry(0.095, 0.052, 0.055), mats.heroEnergyMat, false);
    beltCore.position.set(0, 0.07, 0.175);
    pelvis.add(beltCore);
    for (const sx of [-0.18, 0.18]) {
      const pouch = makeMesh(new THREE.BoxGeometry(0.05, 0.08, 0.11), mats.heroArmorMat);
      pouch.position.set(sx, 0.06, 0.02);
      pelvis.add(pouch);
    }

    // Spine & Sculpted Muscular Torso
    const spine = new THREE.Group();
    spine.position.set(0, 0.09, 0);
    pelvis.add(spine);

    const abdomen = makeMesh(new THREE.CylinderGeometry(0.175, 0.15, 0.24, 14), mats.heroSuitMat);
    abdomen.position.y = 0.12;
    spine.add(abdomen);
    for (let r = 0; r < 3; r++) {
      const abPlate = makeMesh(new THREE.BoxGeometry(0.24, 0.048, 0.21), mats.heroArmorMat);
      abPlate.position.set(0, 0.06 + r * 0.062, 0.015);
      spine.add(abPlate);
    }

    const chest = new THREE.Group();
    chest.position.set(0, 0.24, 0);
    spine.add(chest);

    const torsoCore = makeMesh(new THREE.CylinderGeometry(0.245, 0.175, 0.32, 16), mats.heroSuitMat);
    torsoCore.scale.set(1.2, 1, 0.8);
    torsoCore.position.y = 0.15;
    chest.add(torsoCore);

    // Layered Unreal-style Chest & Collarbone Armor Plates
    const chestPlate = makeMesh(new THREE.BoxGeometry(0.45, 0.25, 0.27), mats.heroArmorMat);
    chestPlate.position.set(0, 0.16, 0.025);
    chest.add(chestPlate);
    for (const sx of [-0.13, 0.13]) {
      const pec = makeMesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), mats.heroArmorMat);
      pec.position.set(sx, 0.18, 0.145);
      pec.rotation.y = sx * -0.5;
      chest.add(pec);
      const collar = makeMesh(new THREE.BoxGeometry(0.16, 0.07, 0.24), mats.heroArmorMat);
      collar.position.set(sx * 1.15, 0.29, 0.02);
      collar.rotation.z = sx * -0.45;
      chest.add(collar);
    }
    const backReactor = makeMesh(new THREE.CylinderGeometry(0.08, 0.095, 0.07, 12), mats.heroArmorMat);
    backReactor.rotation.x = Math.PI / 2;
    backReactor.position.set(0, 0.19, -0.15);
    chest.add(backReactor);

    // Glowing Chest Pride Emblem + Backing Housing
    const emblemHousing = makeMesh(new THREE.OctahedronGeometry(0.086, 0), mats.heroSuitMat);
    emblemHousing.scale.set(1.25, 1.4, 0.4);
    emblemHousing.position.set(0, 0.18, 0.165);
    chest.add(emblemHousing);
    const crest = makeMesh(new THREE.OctahedronGeometry(0.068, 0), mats.heroEnergyMat, false);
    crest.scale.set(1.2, 1.35, 0.48);
    crest.position.set(0, 0.18, 0.18);
    chest.add(crest);

    // Signature Flowing Jet-Black Cape (high-resolution cloth plane + tapered vertices + shoulder clasps)
    const capeGeo = new THREE.PlaneGeometry(0.76, 1.38, 10, 14);
    capeGeo.translate(0, -0.69, 0);
    const cPos = capeGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const y = cPos.getY(i);
      const x = cPos.getX(i);
      const vNorm = Math.min(1, Math.max(0, -y / 1.38));
      // Taper slightly narrower at shoulders, wider flowing hem at bottom, slight natural curve
      const widthScale = 0.62 + vNorm * 0.56;
      cPos.setX(i, x * widthScale);
      cPos.setZ(i, -Math.sin(vNorm * Math.PI * 0.5) * 0.06);
    }
    capeGeo.computeVertexNormals();
    const cape = makeMesh(capeGeo, mats.heroCapeMat);
    cape.position.set(0, 0.28, -0.195);
    cape.rotation.x = 0.14;
    chest.add(cape);

    for (const sx of [-0.18, 0.18]) {
      const clasp = makeMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10), mats.heroEnergyMat, false);
      clasp.rotation.x = Math.PI / 2;
      clasp.position.set(sx, 0.27, 0.12);
      chest.add(clasp);
    }

    // Head + Sculpted Helmet + Glowing Visor + Aero Fins
    const head = new THREE.Group();
    head.position.set(0, 0.33, 0);
    chest.add(head);

    const neck = makeMesh(new THREE.CylinderGeometry(0.072, 0.082, 0.11, 12), mats.heroSuitMat);
    neck.position.y = 0.04;
    head.add(neck);

    const cranium = makeMesh(new THREE.SphereGeometry(0.128, 20, 16), mats.heroArmorMat);
    cranium.scale.set(0.92, 1.09, 1.04);
    cranium.position.y = 0.165;
    head.add(cranium);

    const browRidge = makeMesh(new THREE.BoxGeometry(0.19, 0.035, 0.13), mats.heroArmorMat);
    browRidge.position.set(0, 0.205, 0.078);
    browRidge.rotation.x = 0.14;
    head.add(browRidge);

    const jaw = makeMesh(new THREE.BoxGeometry(0.135, 0.088, 0.145), mats.heroSkinMat);
    jaw.position.set(0, 0.105, 0.035);
    head.add(jaw);

    const visor = makeMesh(new THREE.BoxGeometry(0.175, 0.04, 0.085), mats.heroEnergyMat, false);
    visor.position.set(0, 0.175, 0.102);
    head.add(visor);

    const finL = makeMesh(new THREE.ConeGeometry(0.026, 0.14, 8), mats.heroArmorMat);
    finL.position.set(-0.115, 0.23, -0.02);
    finL.rotation.set(-0.42, 0, 0.26);
    head.add(finL);
    const finR = makeMesh(new THREE.ConeGeometry(0.026, 0.14, 8), mats.heroArmorMat);
    finR.position.set(0.115, 0.23, -0.02);
    finR.rotation.set(-0.42, 0, -0.26);
    head.add(finR);

    // Carry anchor above head for Super Strength Vehicle/Container Lift
    const carryAnchor = new THREE.Group();
    carryAnchor.position.set(0, 2.38, 0.1);
    root.add(carryAnchor);

    // Sculpted Muscular Arms + Gauntlets
    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.29, 0.24, 0);
      chest.add(shoulder);

      const pauldron = makeMesh(new THREE.SphereGeometry(0.105, 14, 12), mats.heroArmorMat);
      pauldron.scale.set(1.15, 0.92, 1.05);
      shoulder.add(pauldron);
      const pauldronTrim = makeMesh(new THREE.BoxGeometry(0.03, 0.08, 0.15), mats.heroEnergyMat, false);
      pauldronTrim.position.set(side * 0.09, 0.02, 0);
      shoulder.add(pauldronTrim);

      const upperArm = makeMesh(new THREE.CylinderGeometry(0.068, 0.056, 0.28, 12), mats.heroSuitMat);
      upperArm.position.y = -0.14;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.28, 0);
      shoulder.add(elbow);

      const elbowGuard = makeMesh(new THREE.SphereGeometry(0.058, 10, 10), mats.heroArmorMat);
      elbow.add(elbowGuard);

      const gauntlet = makeMesh(new THREE.CylinderGeometry(0.062, 0.048, 0.26, 12), mats.heroArmorMat);
      gauntlet.position.y = -0.13;
      elbow.add(gauntlet);

      const wristGlow = makeMesh(new THREE.CylinderGeometry(0.063, 0.063, 0.035, 12), mats.heroEnergyMat, false);
      wristGlow.position.y = -0.21;
      elbow.add(wristGlow);

      const fist = makeMesh(new THREE.BoxGeometry(0.088, 0.09, 0.105), mats.heroArmorMat);
      fist.position.y = -0.28;
      elbow.add(fist);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    // Sculpted Armored Legs + Thruster Boots
    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.115, -0.04, 0);
      pelvis.add(hip);

      const thigh = makeMesh(new THREE.CylinderGeometry(0.094, 0.072, 0.42, 12), mats.heroSuitMat);
      thigh.position.y = -0.21;
      hip.add(thigh);

      const thighArmor = makeMesh(new THREE.BoxGeometry(0.115, 0.24, 0.155), mats.heroArmorMat);
      thighArmor.position.set(side * 0.026, -0.19, 0.015);
      hip.add(thighArmor);

      const knee = new THREE.Group();
      knee.position.set(0, -0.43, 0);
      hip.add(knee);

      const kneePad = makeMesh(new THREE.BoxGeometry(0.1, 0.1, 0.09), mats.heroArmorMat);
      kneePad.position.set(0, 0.01, 0.062);
      knee.add(kneePad);

      const shin = makeMesh(new THREE.CylinderGeometry(0.072, 0.058, 0.4, 12), mats.heroArmorMat);
      shin.position.y = -0.2;
      knee.add(shin);

      const shinRidge = makeMesh(new THREE.BoxGeometry(0.055, 0.34, 0.07), mats.heroArmorMat);
      shinRidge.position.set(0, -0.2, 0.055);
      knee.add(shinRidge);

      const boot = makeMesh(new THREE.BoxGeometry(0.118, 0.105, 0.24), mats.heroArmorMat);
      boot.position.set(0, -0.44, 0.048);
      knee.add(boot);

      const thrusterSole = makeMesh(new THREE.CylinderGeometry(0.045, 0.055, 0.025, 10), mats.heroEnergyMat, false);
      thrusterSole.position.set(0, -0.498, 0.02);
      knee.add(thrusterSole);

      return { hip, knee };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    return {
      root,
      pelvis,
      spine,
      chest,
      head,
      visor,
      cape,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      carryAnchor,
    };
  }

  // =========================================================================
  // UNREAL-GRADE COMPOSITE PROCEDURAL ENEMIES, BOSS MECH & CITY VEHICLES
  // =========================================================================
  public buildProceduralDrone(): THREE.Group {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshPhysicalMaterial({ color: 0x222938, metalness: 0.84, roughness: 0.28, clearcoat: 0.4, envMapIntensity: 0.7 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.28, envMapIntensity: 0.7 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xff2a55, emissive: 0xff1e4d, emissiveIntensity: 1.35, roughness: 0.2 });

    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 1), hullMat);
    body.scale.set(1.25, 0.7, 1.45);
    body.position.y = 0.52;
    body.castShadow = true;
    g.add(body);

    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 16), trimMat);
    eyeRing.position.set(0, 0.52, 0.66);
    g.add(eyeRing);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), coreMat);
    eye.position.set(0, 0.52, 0.68);
    g.add(eye);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.085, 0.42), hullMat);
    wing.position.set(0, 0.58, -0.05);
    wing.castShadow = true;
    g.add(wing);

    for (const sx of [-0.94, 0.94]) {
      const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 16), trimMat);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(sx, 0.56, -0.05);
      g.add(shroud);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.24, 12), hullMat);
      pod.position.set(sx, 0.56, -0.05);
      pod.castShadow = true;
      g.add(pod);

      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), coreMat);
      thruster.position.set(sx, 0.42, -0.05);
      g.add(thruster);
    }
    return g;
  }

  public buildProceduralSoldier(): THREE.Group {
    const g = new THREE.Group();
    const armor = new THREE.MeshPhysicalMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3, clearcoat: 0.35, envMapIntensity: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.45, roughness: 0.58 });
    const visor = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.25 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.28), armor);
    torso.position.y = 1.2;
    torso.castShadow = true;
    g.add(torso);

    const chestRig = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.32), dark);
    chestRig.position.y = 1.24;
    g.add(chestRig);

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), visor);
    core.position.set(0, 1.26, 0.16);
    g.add(core);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), armor);
    head.position.y = 1.66;
    head.castShadow = true;
    g.add(head);

    const v = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.09), visor);
    v.position.set(0, 1.66, 0.115);
    g.add(v);

    for (const sx of [-0.14, 0.14]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.86, 10), dark);
      leg.position.set(sx, 0.44, 0);
      leg.castShadow = true;
      g.add(leg);
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.11), armor);
      knee.position.set(sx, 0.48, 0.04);
      g.add(knee);
    }
    for (const sx of [-0.31, 0.31]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), armor);
      pad.position.set(sx, 1.42, 0);
      g.add(pad);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.58, 10), armor);
      arm.position.set(sx, 1.18, 0.12);
      arm.rotation.x = -0.6;
      arm.castShadow = true;
      g.add(arm);
    }
    const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.72), dark);
    rifle.position.set(0.18, 1.16, 0.44);
    rifle.castShadow = true;
    g.add(rifle);
    const barrelCoil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.36), visor);
    barrelCoil.position.set(0.18, 1.19, 0.62);
    g.add(barrelCoil);

    return g;
  }

  public buildProceduralBossMech(): THREE.Group {
    const g = new THREE.Group();
    const steel = new THREE.MeshPhysicalMaterial({ color: 0x1b202c, metalness: 0.88, roughness: 0.26, clearcoat: 0.4, envMapIntensity: 0.75 });
    const accent = new THREE.MeshPhysicalMaterial({ color: 0x991b1b, metalness: 0.74, roughness: 0.32, clearcoat: 0.35, envMapIntensity: 0.7 });
    const pistonMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.24, envMapIntensity: 0.75 });
    const reactor = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xff1e4d, emissiveIntensity: 1.45 });

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.58, 0.96), steel);
    pelvis.position.y = 1.95;
    pelvis.castShadow = true;
    g.add(pelvis);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 1.4), steel);
    chest.position.y = 3.02;
    chest.castShadow = true;
    g.add(chest);

    const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 1.46), accent);
    chestTrim.position.y = 3.55;
    g.add(chestTrim);

    const coreHousing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 20), pistonMat);
    coreHousing.position.set(0, 3.05, 0.71);
    g.add(coreHousing);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18), reactor);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 3.05, 0.68);
    g.add(core);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.56, 0.78), accent);
    head.position.set(0, 4.08, 0.1);
    head.castShadow = true;
    g.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.12), reactor);
    visor.position.set(0, 4.08, 0.48);
    g.add(visor);

    for (const sx of [-0.64, 0.64]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.68), steel);
      leg.position.set(sx, 0.95, 0);
      leg.castShadow = true;
      g.add(leg);

      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 10), pistonMat);
      piston.position.set(sx, 1.0, -0.38);
      g.add(piston);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.28, 1.12), accent);
      foot.position.set(sx, 0.14, 0.14);
      foot.castShadow = true;
      g.add(foot);
    }

    for (const sx of [-1.45, 1.45]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.8, 1.0), accent);
      shoulder.position.set(sx, 3.42, 0);
      shoulder.castShadow = true;
      g.add(shoulder);

      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.12), reactor);
      vent.position.set(sx, 3.55, 0.52);
      g.add(vent);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.55, 0.58), steel);
      arm.position.set(sx, 2.3, 0.22);
      arm.rotation.x = -0.25;
      arm.castShadow = true;
      g.add(arm);

      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.9, 14), reactor);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(sx, 1.75, 0.66);
      g.add(cannon);
    }

    return g;
  }

  public buildProceduralVehicle(colorHex: number, variant: 'taxi' | 'sports' | 'suv' = 'sports'): THREE.Group {
    const g = new THREE.Group();
    const paint = new THREE.MeshPhysicalMaterial({
      color: variant === 'taxi' ? 0xf59e0b : colorHex,
      metalness: 0.76,
      roughness: 0.22,
      clearcoat: 0.52,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.72,
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x090f1d,
      metalness: 0.82,
      roughness: 0.1,
      clearcoat: 0.55,
      envMapIntensity: 0.75,
    });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18, envMapIntensity: 0.75 });
    const trimDark = new THREE.MeshStandardMaterial({ color: 0x111419, roughness: 0.72, metalness: 0.25 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.95 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 });

    const bodyH = variant === 'suv' ? 0.72 : variant === 'sports' ? 0.5 : 0.62;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, bodyH, 4.3), paint);
    chassis.position.y = 0.34 + bodyH / 2;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    // Lower aerodynamic side skirts & bumpers
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 4.34), trimDark);
    skirt.position.y = 0.34;
    g.add(skirt);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.2, 0.18), trimDark);
    frontBumper.position.set(0, 0.38, 2.18);
    g.add(frontBumper);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.24, 0.06), chrome);
    grille.position.set(0, 0.58, 2.16);
    g.add(grille);

    const cabinLen = variant === 'suv' ? 2.68 : variant === 'sports' ? 1.88 : 2.18;
    const cabinH = variant === 'suv' ? 0.68 : variant === 'sports' ? 0.46 : 0.54;
    const cabinZ = variant === 'suv' ? -0.35 : -0.18;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, cabinH, cabinLen), glass);
    cabin.position.set(0, 0.34 + bodyH + cabinH / 2 - 0.04, cabinZ);
    cabin.castShadow = true;
    g.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, cabinLen - 0.14), paint);
    roof.position.set(0, 0.34 + bodyH + cabinH - 0.02, cabinZ);
    roof.castShadow = true;
    g.add(roof);

    // Side mirrors + dual exhaust pipes
    for (const sx of [-0.98, 0.98]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.14), paint);
      mirror.position.set(sx, 0.34 + bodyH + 0.08, 0.64);
      g.add(mirror);
    }
    for (const ex of [-0.55, 0.55]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 8), chrome);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(ex, 0.32, -2.18);
      g.add(exhaust);
    }

    if (variant === 'taxi') {
      const signMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.95 });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.18, 0.28), signMat);
      sign.position.set(0, 0.34 + bodyH + cabinH + 0.1, cabinZ + 0.15);
      g.add(sign);
      const checker = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.12, 3.65), trimDark);
      checker.position.set(0, 0.64, 0);
      g.add(checker);
    } else if (variant === 'sports') {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.065, 0.34), paint);
      spoiler.position.set(0, 0.34 + bodyH + 0.24, -1.94);
      spoiler.castShadow = true;
      g.add(spoiler);
      for (const sx of [-0.55, 0.55]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.14), chrome);
        strut.position.set(sx, 0.34 + bodyH + 0.1, -1.94);
        g.add(strut);
      }
    } else if (variant === 'suv') {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 2.12), chrome);
      rack.position.set(0, 0.34 + bodyH + cabinH + 0.06, cabinZ);
      g.add(rack);
    }

    // Alloy wheels + brake calipers + rubber tires
    const wheelRad = variant === 'suv' ? 0.42 : 0.37;
    const wheelGeo = new THREE.CylinderGeometry(wheelRad, wheelRad, 0.28, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(wheelRad * 0.62, wheelRad * 0.62, 0.3, 14);
    rimGeo.rotateZ(Math.PI / 2);
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.7, roughness: 0.3 });

    const wheelOffsets: Array<[number, number]> = [
      [-0.95, 1.36],
      [0.95, 1.36],
      [-0.95, -1.36],
      [0.95, -1.36],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const wheel = new THREE.Mesh(wheelGeo, trimDark);
      wheel.position.set(wx, wheelRad, wz);
      wheel.castShadow = true;
      g.add(wheel);

      const rim = new THREE.Mesh(rimGeo, chrome);
      rim.position.set(wx, wheelRad, wz);
      g.add(rim);

      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.14), caliperMat);
      caliper.position.set(wx - Math.sign(wx) * 0.06, wheelRad, wz);
      g.add(caliper);

      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.31, 10), trimDark);
      hubCap.rotation.z = Math.PI / 2;
      hubCap.position.set(wx, wheelRad, wz);
      g.add(hubCap);
    }

    for (const hx of [-0.64, 0.64]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.06), headMat);
      hl.position.set(hx, 0.64, 2.17);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.06), tailMat);
      tl.position.set(hx, 0.66, -2.17);
      g.add(tl);
    }

    return g;
  }

  public buildProceduralCivilian(
    shirtColor: number,
    style: 'business' | 'jogger' | 'beach' | 'casual' = 'casual',
  ): {
    group: THREE.Group;
    headGroup: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
  } {
    const g = new THREE.Group();
    const shirt = new THREE.MeshPhysicalMaterial({ color: shirtColor, roughness: 0.64, sheen: 0.4 });
    const pants = new THREE.MeshStandardMaterial({
      color: style === 'beach' ? 0xd97706 : style === 'business' ? 0x0f172a : 0x1e293b,
      roughness: 0.8,
    });
    const skinColors = [0xd4a383, 0xc28e70, 0x8d5524, 0xf1c27d];
    const skin = new THREE.MeshPhysicalMaterial({
      color: skinColors[Math.abs(shirtColor) % skinColors.length],
      roughness: 0.58,
      sheen: 0.25,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.62 });

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.2), pants);
    pelvis.position.y = 0.84;
    g.add(pelvis);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.52, 0.23), shirt);
    torso.position.y = 1.16;
    torso.castShadow = true;
    g.add(torso);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 10), shirt);
    collar.position.y = 1.43;
    g.add(collar);

    if (style === 'business') {
      const tie = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.34, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
      );
      tie.position.set(0, 1.18, 0.125);
      g.add(tie);
    } else if (style === 'casual') {
      const backpack = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.34, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
      );
      backpack.position.set(0, 1.18, -0.16);
      backpack.castShadow = true;
      g.add(backpack);
    }

    const headGroup = new THREE.Group();
    headGroup.position.y = 1.46;
    g.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 14), skin);
    head.position.y = 0.1;
    head.castShadow = true;
    headGroup.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.134, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    hair.position.y = 0.11;
    headGroup.add(hair);

    if (style === 'beach') {
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.175, 0.045, 0.06),
        new THREE.MeshPhysicalMaterial({ color: 0x020617, metalness: 0.88, roughness: 0.08, clearcoat: 1.0 }),
      );
      shades.position.set(0, 0.11, 0.112);
      headGroup.add(shades);
    }

    const buildLeg = (sx: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.82, 0);
      g.add(pivot);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.056, 0.76, 10), pants);
      leg.position.y = -0.38;
      leg.castShadow = true;
      pivot.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.082, 0.2), shoeMat);
      shoe.position.set(0, -0.78, 0.032);
      pivot.add(shoe);
      return pivot;
    };

    const buildArm = (sx: number, hasBriefcase: boolean) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.38, 0);
      g.add(pivot);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.046, 0.5, 10), shirt);
      arm.position.y = -0.24;
      arm.castShadow = true;
      pivot.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 10), skin);
      hand.position.y = -0.5;
      pivot.add(hand);
      if (hasBriefcase) {
        const bag = new THREE.Mesh(
          new THREE.BoxGeometry(0.085, 0.25, 0.35),
          new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.55, metalness: 0.15 }),
        );
        bag.position.set(0, -0.62, 0);
        pivot.add(bag);
      }
      return pivot;
    };

    return {
      group: g,
      headGroup,
      leftArm: buildArm(-0.25, false),
      rightArm: buildArm(0.25, style === 'business'),
      leftLeg: buildLeg(-0.1),
      rightLeg: buildLeg(0.1),
    };
  }

  public dispose(): void {
    this.dracoLoader.dispose();
  }
}
