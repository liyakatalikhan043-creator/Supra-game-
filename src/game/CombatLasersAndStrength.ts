import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { BuildingCollider, PrismWorld, WorldProp } from './World';
import type { CivilianNPC, EnemyAIManager, EnemyUnit } from './EnemyAI';
import type { AudioSynth } from './AudioSynth';
import type { UpgradeState } from './types';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale0: number;
  gravity: number;
  bounceGround: boolean;
  rotSpeed?: THREE.Vector3;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  targetScale: number;
  growSpeed: number;
  baseOpacity: number;
}

const _tmpVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _screenCenter = new THREE.Vector2(0, 0);

function isObjectChainVisible(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

export class CombatLasersAndStrength {
  private group = new THREE.Group();

  // Laser Beams (Left Eye, Right Eye, Chest Uni-Beam for Overdrive)
  private beamGroup = new THREE.Group();
  private coreMeshes: THREE.Mesh[] = [];
  private sheathMeshes: THREE.Mesh[] = [];
  private sheathMats: THREE.ShaderMaterial[] = [];
  private impactLight: THREE.PointLight;
  private impactGlowMesh: THREE.Mesh;
  private raycaster = new THREE.Raycaster();

  // Super Strength Carry State
  public heldProp: WorldProp | null = null;
  public heldEnemy: EnemyUnit | null = null;
  public heldCivilian: CivilianNPC | null = null;

  // VFX Pools
  private particles: Particle[] = [];
  private rings: ShockwaveRing[] = [];
  private decals: ScorchDecal[] = [];
  private decalTimer = 0;
  private buildingLaserTimer = 0;

  // Shared Geometries / Materials
  private sparkGeo = new THREE.SphereGeometry(0.14, 6, 6);
  private gibGeo = new THREE.BoxGeometry(0.15, 0.13, 0.17);
  private debrisGeo = new THREE.BoxGeometry(0.32, 0.24, 0.3);
  private decalGeo = new THREE.CircleGeometry(1.0, 18);

  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
  private smokeMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.72 });
  private explosionMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private bloodBrightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
  private bloodDarkMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  private concreteDebrisMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  private glassDebrisMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.2, metalness: 0.6 });

  constructor(
    private scene: THREE.Scene,
    private world: PrismWorld,
    private enemies: EnemyAIManager,
    private audio: AudioSynth,
  ) {
    this.scene.add(this.group);
    this.group.add(this.beamGroup);

    this.impactLight = new THREE.PointLight(0xff3b30, 0, 26);
    this.group.add(this.impactLight);

    this.impactGlowMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }),
    );
    this.impactGlowMesh.visible = false;
    this.group.add(this.impactGlowMesh);

    this.initLaserMeshes();
  }

  private createSheathShader(colorHex: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(colorHex) },
        uIntensity: { value: 1.65 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float pulse = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 38.0);
          float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
          float alpha = pow(clamp(edge, 0.0, 1.0), 0.7) * pulse;
          gl_FragColor = vec4(uColor * uIntensity, alpha * 0.88);
        }
      `,
    });
  }

  private initLaserMeshes(): void {
    const coreGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8, 1, true);
    coreGeo.translate(0, 0.5, 0);
    const sheathGeo = new THREE.CylinderGeometry(0.11, 0.14, 1, 10, 1, true);
    sheathGeo.translate(0, 0.5, 0);

    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // 0: Left eye, 1: Right eye, 2: Chest Uni-beam (Overdrive)
    for (let i = 0; i < 3; i++) {
      const core = new THREE.Mesh(coreGeo, coreMat);
      const sMat = this.createSheathShader(i === 2 ? 0xc084fc : 0xff2a4b);
      const sheath = new THREE.Mesh(sheathGeo, sMat);
      core.visible = false;
      sheath.visible = false;
      this.beamGroup.add(core, sheath);
      this.coreMeshes.push(core);
      this.sheathMeshes.push(sheath);
      this.sheathMats.push(sMat);
    }
  }

  private getAimHit(
    camera: THREE.Camera,
    lockTargetPos: THREE.Vector3 | null,
    maxDist = 180,
  ): { point: THREE.Vector3; object: THREE.Object3D | null } {
    if (lockTargetPos) {
      return { point: lockTargetPos.clone(), object: null };
    }
    this.raycaster.setFromCamera(_screenCenter, camera);
    this.raycaster.far = maxDist;
    const hits = this.raycaster.intersectObjects(this.world.raycastTargets, true);
    for (const h of hits) {
      if (h.distance > 2.0 && isObjectChainVisible(h.object)) {
        return { point: h.point.clone(), object: h.object };
      }
    }
    return {
      point: this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, maxDist),
      object: null,
    };
  }

  public getAimPoint(camera: THREE.Camera, lockTargetPos: THREE.Vector3 | null, maxDist = 180): THREE.Vector3 {
    return this.getAimHit(camera, lockTargetPos, maxDist).point;
  }

  public updateLaserBeams(
    active: boolean,
    overdrive: boolean,
    dt: number,
    elapsed: number,
    eyeOriginL: THREE.Vector3,
    eyeOriginR: THREE.Vector3,
    chestOrigin: THREE.Vector3,
    camera: THREE.Camera,
    lockTargetPos: THREE.Vector3 | null,
    upgrades: UpgradeState,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onVehicleExploded: (prop: WorldProp) => void,
    onHitFeedback: () => void,
  ): void {
    if (!active) {
      this.coreMeshes.forEach((m) => (m.visible = false));
      this.sheathMeshes.forEach((m) => (m.visible = false));
      this.impactLight.intensity = 0;
      this.impactGlowMesh.visible = false;
      return;
    }

    const aimHit = this.getAimHit(camera, lockTargetPos, 170);
    const target = aimHit.point;
    const origins = overdrive ? [eyeOriginL, eyeOriginR, chestOrigin] : [eyeOriginL, eyeOriginR];

    const dir = _tmpDir.copy(target).sub(eyeOriginL).normalize();
    const maxLen = Math.min(170, eyeOriginL.distanceTo(target));
    let hitPoint = target.clone();
    let closestDist = maxLen;
    let hitEnemy: EnemyUnit | null = null;
    let hitCiv: CivilianNPC | null = null;
    let hitProp: WorldProp | null = null;
    let hitObj: THREE.Object3D | null = aimHit.object;

    // 1. Ray-sphere test against Enemies
    for (const e of this.enemies.enemies) {
      if (e.dead || e.heldByPlayer) continue;
      const center = _tmpVec.copy(e.position).add(new THREE.Vector3(0, e.height * 0.55, 0));
      const toCenter = center.clone().sub(eyeOriginL);
      const proj = toCenter.dot(dir);
      if (proj < 0 || proj > closestDist) continue;
      const perpSq = toCenter.lengthSq() - proj * proj;
      const hitRad = e.radius + (overdrive ? 0.9 : 0.45);
      if (perpSq <= hitRad * hitRad) {
        closestDist = proj;
        hitPoint = eyeOriginL.clone().addScaledVector(dir, proj);
        hitEnemy = e;
        hitCiv = null;
        hitProp = null;
        hitObj = null;
      }
    }

    // 2. Ray-sphere test against Civilians (brutal thermal laser disintegration!)
    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;
      const center = _tmpVec.copy(civ.position).add(new THREE.Vector3(0, 0.95, 0));
      const toCenter = center.clone().sub(eyeOriginL);
      const proj = toCenter.dot(dir);
      if (proj < 0 || proj > closestDist) continue;
      const perpSq = toCenter.lengthSq() - proj * proj;
      const hitRad = overdrive ? 0.85 : 0.55;
      if (perpSq <= hitRad * hitRad) {
        closestDist = proj;
        hitPoint = eyeOriginL.clone().addScaledVector(dir, proj);
        hitCiv = civ;
        hitEnemy = null;
        hitProp = null;
        hitObj = null;
      }
    }

    // 3. Ray-sphere test against Vehicles/Props
    for (const p of this.world.props) {
      if (p.heldByPlayer || p.exploded) continue;
      const center = new THREE.Vector3(p.body.position.x, p.body.position.y, p.body.position.z);
      const toCenter = center.clone().sub(eyeOriginL);
      const proj = toCenter.dot(dir);
      if (proj < 0 || proj > closestDist) continue;
      const perpSq = toCenter.lengthSq() - proj * proj;
      const hitRad = Math.max(p.halfExtents.x, p.halfExtents.z) * 0.9;
      if (perpSq <= hitRad * hitRad) {
        closestDist = proj;
        hitPoint = eyeOriginL.clone().addScaledVector(dir, proj);
        hitProp = p;
        hitEnemy = null;
        hitCiv = null;
        hitObj = null;
      }
    }

    // Position Dual/Triple beam meshes
    for (let i = 0; i < 3; i++) {
      const show = i < origins.length;
      this.coreMeshes[i].visible = show;
      this.sheathMeshes[i].visible = show;
      if (!show) continue;

      const orig = origins[i];
      const delta = _tmpVec.copy(hitPoint).sub(orig);
      const len = Math.max(0.2, delta.length());
      delta.normalize();
      _quat.setFromUnitVectors(_up, delta);

      const widthScale = overdrive ? (i === 2 ? 3.2 : 1.9) : 1.0;

      this.coreMeshes[i].position.copy(orig);
      this.coreMeshes[i].quaternion.copy(_quat);
      this.coreMeshes[i].scale.set(widthScale, len, widthScale);

      this.sheathMeshes[i].position.copy(orig);
      this.sheathMeshes[i].quaternion.copy(_quat);
      this.sheathMeshes[i].scale.set(widthScale, len, widthScale);

      this.sheathMats[i].uniforms.uTime.value = elapsed;
      this.sheathMats[i].uniforms.uColor.value.setHex(overdrive ? 0xd946ef : 0xff2a4b);
      this.sheathMats[i].uniforms.uIntensity.value = overdrive ? 2.15 : 1.65;
    }

    // Impact Light + Scorch Decals + Sparks
    this.impactLight.position.copy(hitPoint);
    this.impactLight.color.setHex(overdrive ? 0xd946ef : 0xff3b30);
    this.impactLight.intensity = overdrive ? 9 : 5;

    this.impactGlowMesh.visible = true;
    this.impactGlowMesh.position.copy(hitPoint);
    this.impactGlowMesh.scale.setScalar((overdrive ? 1.45 : 0.78) + Math.sin(elapsed * 45) * 0.16);

    this.decalTimer -= dt;
    if (this.decalTimer <= 0) {
      this.decalTimer = 0.08;
      this.spawnSparks(hitPoint, 2, overdrive ? 0xe879f9 : 0xfbbf24);
      if (hitPoint.y < 0.8) {
        this.spawnScorchDecal(hitPoint.x, 0.045, hitPoint.z, overdrive ? 1.4 : 0.75);
      }
    }

    // Apply Continuous Laser Damage
    const dps = (85 + (upgrades.opticsLevel - 1) * 26) * (overdrive ? 2.6 : 1.0);
    if (hitEnemy) {
      this.enemies.damageEnemy(hitEnemy, dps * dt, dir.clone().multiplyScalar(8 * dt), onEnemyDefeated, overdrive);
      onHitFeedback();
    } else if (hitCiv) {
      const push = dir.clone().multiplyScalar(overdrive ? 28 : 16);
      push.y = 6;
      const killed = this.enemies.damageCivilian(hitCiv, dps * 1.65 * dt, push, true);
      if (killed) {
        this.spawnBloodAndGore(hitPoint, dir, 2.2, true);
        this.audio.playImpact(1.1);
      }
      onHitFeedback();
    } else if (hitProp) {
      hitProp.heat += dt * (overdrive ? 1.3 : 0.65);
      if (hitProp.heat >= 1.0 && !hitProp.exploded) {
        this.explodeProp(hitProp, onEnemyDefeated, onVehicleExploded);
      }
    } else if (hitObj || hitPoint.y > 0.6) {
      // Continuous Thermal Laser slices & collapses Manhattan buildings!
      this.buildingLaserTimer -= dt;
      const collapsed = this.world.damageBuildingAtPoint(hitPoint, dps * 1.15 * dt, hitObj);
      if (this.buildingLaserTimer <= 0) {
        this.buildingLaserTimer = 0.12;
        this.spawnBuildingDebris(hitPoint, overdrive);
      }
      if (collapsed) {
        onHitFeedback();
      }
    }
  }

  public tryGrabOrThrow(
    heroPos: THREE.Vector3,
    camera: THREE.Camera,
    lockTargetPos: THREE.Vector3 | null,
    upgrades: UpgradeState,
  ): 'grabbed_prop' | 'grabbed_enemy' | 'grabbed_civilian' | 'thrown' | 'none' {
    if (this.heldProp || this.heldEnemy || this.heldCivilian) {
      this.throwHeldObject(heroPos, camera, lockTargetPos, upgrades);
      return 'thrown';
    }

    // 1. Search nearest liftable prop (vehicle/container/barrier) within 5.8m
    let bestProp: WorldProp | null = null;
    let bestDist = 5.8;
    for (const p of this.world.props) {
      if (p.exploded) continue;
      const d = Math.hypot(p.body.position.x - heroPos.x, p.body.position.z - heroPos.z);
      if (d < bestDist) {
        bestDist = d;
        bestProp = p;
      }
    }

    if (bestProp) {
      this.heldProp = bestProp;
      bestProp.heldByPlayer = true;
      bestProp.thrownActive = false;
      bestProp.body.type = CANNON.Body.KINEMATIC;
      bestProp.body.velocity.set(0, 0, 0);
      bestProp.body.angularVelocity.set(0, 0, 0);
      this.audio.playWhoosh(true);
      return 'grabbed_prop';
    }

    // 2. Search nearest non-boss enemy within 4.6m
    let bestEnemy: EnemyUnit | null = null;
    let bestEDist = 4.6;
    for (const e of this.enemies.enemies) {
      if (e.dead || e.kind === 'boss') continue;
      const d = e.position.distanceTo(heroPos);
      if (d < bestEDist) {
        bestEDist = d;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      this.heldEnemy = bestEnemy;
      bestEnemy.heldByPlayer = true;
      bestEnemy.telegraphTimer = 0;
      bestEnemy.telegraphRing.visible = false;
      this.audio.playWhoosh(true);
      return 'grabbed_enemy';
    }

    // 3. Search nearest civilian to grab & hurl brutally with [E]
    let bestCiv: CivilianNPC | null = null;
    let bestCDist = 4.2;
    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;
      const d = civ.position.distanceTo(heroPos);
      if (d < bestCDist) {
        bestCDist = d;
        bestCiv = civ;
      }
    }

    if (bestCiv) {
      this.heldCivilian = bestCiv;
      bestCiv.heldByPlayer = true;
      bestCiv.carried = false;
      bestCiv.ragdollActive = true;
      this.audio.playWhoosh(true);
      return 'grabbed_civilian';
    }

    return 'none';
  }

  public throwHeldObject(
    heroPos: THREE.Vector3,
    camera: THREE.Camera,
    lockTargetPos: THREE.Vector3 | null,
    upgrades: UpgradeState,
  ): boolean {
    const aim = this.getAimPoint(camera, lockTargetPos, 150);
    const launchOrigin = heroPos.clone().add(new THREE.Vector3(0, 2.5, 0));
    const dir = aim.sub(launchOrigin).normalize();
    const speed = 58 + (upgrades.hydraulicsLevel - 1) * 9;

    if (this.heldProp) {
      const p = this.heldProp;
      this.heldProp = null;
      p.heldByPlayer = false;
      p.thrownActive = true;
      p.throwTimer = 0;
      p.body.type = CANNON.Body.DYNAMIC;
      p.body.mass = p.mass;
      p.body.updateMassProperties();
      p.body.position.set(launchOrigin.x + dir.x * 2, launchOrigin.y, launchOrigin.z + dir.z * 2);
      p.body.velocity.set(dir.x * speed, dir.y * speed + 4, dir.z * speed);
      p.body.angularVelocity.set(6, 4, 3);
      this.audio.playWhoosh(true);
      return true;
    }

    if (this.heldEnemy) {
      const e = this.heldEnemy;
      this.heldEnemy = null;
      e.heldByPlayer = false;
      e.thrownActive = true;
      e.ragdollActive = true;
      e.ragdollSpin.set(12, 8, 10);
      e.position.copy(launchOrigin).addScaledVector(dir, 1.8);
      e.velocity.copy(dir).multiplyScalar(speed * 0.92);
      this.audio.playWhoosh(true);
      return true;
    }

    if (this.heldCivilian) {
      const civ = this.heldCivilian;
      this.heldCivilian = null;
      civ.heldByPlayer = false;
      civ.thrownActive = true;
      civ.ragdollActive = true;
      civ.euphoriaTimer = 3.0;
      civ.ragdollSpin.set(14, 9, 12);
      civ.position.copy(launchOrigin).addScaledVector(dir, 1.6);
      civ.velocity.copy(dir).multiplyScalar(speed * 0.95);
      this.audio.playWhoosh(true);
      return true;
    }

    return false;
  }

  public updateHeldObject(heroPos: THREE.Vector3, heroYaw: number): void {
    if (this.heldProp) {
      const p = this.heldProp;
      const overhead = new THREE.Vector3(heroPos.x, heroPos.y + 2.55 + p.halfExtents.y, heroPos.z);
      p.body.position.set(overhead.x, overhead.y, overhead.z);
      p.body.quaternion.setFromEuler(0, heroYaw + Math.PI / 2, 0);
      p.mesh.position.set(overhead.x, overhead.y, overhead.z);
      p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
    }
    if (this.heldEnemy) {
      const e = this.heldEnemy;
      e.position.set(heroPos.x, heroPos.y + 2.45, heroPos.z);
      e.mesh.position.copy(e.position);
      e.mesh.rotation.set(Math.PI / 2, heroYaw, 0);
    }
    if (this.heldCivilian) {
      const civ = this.heldCivilian;
      civ.position.set(heroPos.x, heroPos.y + 2.35, heroPos.z);
      civ.mesh.position.copy(civ.position);
      civ.mesh.rotation.set(Math.PI / 2, heroYaw, 0);
    }
  }

  public releaseHeldObjects(): void {
    if (this.heldProp) {
      const p = this.heldProp;
      this.heldProp = null;
      p.heldByPlayer = false;
      p.thrownActive = false;
      p.body.type = CANNON.Body.DYNAMIC;
      p.body.mass = p.mass;
      p.body.updateMassProperties();
      p.body.velocity.set(0, 0, 0);
    }
    if (this.heldEnemy) {
      this.heldEnemy.heldByPlayer = false;
      this.heldEnemy = null;
    }
    if (this.heldCivilian) {
      this.heldCivilian.heldByPlayer = false;
      this.heldCivilian = null;
    }
  }

  public performMeleeStrike(
    comboStep: number,
    heroPos: THREE.Vector3,
    heroForward: THREE.Vector3,
    isSprinting: boolean,
    overdrive: boolean,
    upgrades: UpgradeState,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onHitStop: () => void,
  ): boolean {
    const isMega = comboStep === 4 || isSprinting || overdrive;
    const baseDmg = (42 + (upgrades.hydraulicsLevel - 1) * 15) * (isMega ? 2.25 : 1.0) * (overdrive ? 1.5 : 1.0);
    const reach = isMega ? 4.8 : 3.5;
    let landed = false;

    // 1. Melee vs Mission Enemies
    for (const e of this.enemies.enemies) {
      if (e.dead || e.heldByPlayer) continue;
      const toE = e.position.clone().sub(heroPos);
      const dist = toE.length();
      if (dist <= reach + e.radius) {
        const dot = toE.setY(0).normalize().dot(heroForward);
        if (dot > 0.05 || dist < 1.9) {
          const launchDir = heroForward.clone().multiplyScalar(isMega ? 52 : 14);
          launchDir.y = isMega ? 18 : 4;
          this.enemies.damageEnemy(e, baseDmg, launchDir, onEnemyDefeated, isMega);
          this.spawnSparks(e.position.clone().add(new THREE.Vector3(0, 1.1, 0)), isMega ? 14 : 6, isMega ? 0xc084fc : 0xfacc15);
          landed = true;
        }
      }
    }

    // 2. Brutal Melee vs Civilians (punches & finishers shatter & launch with Euphoria ragdoll + blood!)
    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;
      const toC = civ.position.clone().sub(heroPos);
      const dist = toC.length();
      if (dist <= reach + 0.65) {
        const dot = toC.setY(0).normalize().dot(heroForward);
        if (dot > 0.05 || dist < 1.9) {
          const launchDir = heroForward.clone().multiplyScalar(isMega ? 48 : 16);
          launchDir.y = isMega ? 17 : 5.5;
          this.enemies.damageCivilian(civ, baseDmg * 1.25, launchDir, isMega);
          this.spawnSparks(civ.position.clone().add(new THREE.Vector3(0, 1.05, 0)), isMega ? 10 : 4, 0xdc2626);
          landed = true;
        }
      }
    }

    // 3. Punching Skyscrapers & Buildings continuously cracks & demolishes them!
    const punchPoint = heroPos.clone().addScaledVector(heroForward, 2.0);
    punchPoint.y = heroPos.y + 1.25;
    for (let i = 0; i < this.world.colliders.length; i++) {
      const b = this.world.colliders[i];
      if (!b.destructible || b.destroyed) continue;
      if (heroPos.y > b.maxY + 1.5) continue;
      const nx = Math.max(b.minX, Math.min(punchPoint.x, b.maxX));
      const nz = Math.max(b.minZ, Math.min(punchPoint.z, b.maxZ));
      if (Math.hypot(punchPoint.x - nx, punchPoint.z - nz) < 2.1) {
        const wallPt = new THREE.Vector3(nx, Math.max(1.0, heroPos.y + 1.2), nz);
        this.world.damageBuilding(i, baseDmg * 1.45, wallPt);
        this.spawnBuildingDebris(wallPt, isMega);
        landed = true;
      }
    }

    // 4. Mega punch also knocks nearby cars!
    if (isMega) {
      for (const p of this.world.props) {
        if (p.heldByPlayer || p.exploded) continue;
        const pos = new THREE.Vector3(p.body.position.x, p.body.position.y, p.body.position.z);
        if (pos.distanceTo(heroPos) < 5.4) {
          p.body.velocity.set(heroForward.x * 40, 13, heroForward.z * 40);
          p.body.angularVelocity.set(4, 3, 2);
          p.thrownActive = true;
          p.throwTimer = 0;
          landed = true;
        }
      }
    }

    if (landed) {
      this.audio.playImpact(isMega ? 1.85 : 1.05);
      if (isMega) {
        this.spawnShockwaveRing(heroPos.clone().addScaledVector(heroForward, 1.5), 6.5, 0xa855f7);
        onHitStop();
      }
    } else {
      this.audio.playWhoosh(isMega);
    }
    return landed;
  }

  public performSeismicCraterSlam(
    heroPos: THREE.Vector3,
    upgrades: UpgradeState,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onHeavyShake: () => void,
  ): void {
    const radius = 15 + (upgrades.hydraulicsLevel - 1) * 2;
    const damage = 135 + (upgrades.hydraulicsLevel - 1) * 32;

    this.audio.playShockwaveBoom();
    this.spawnShockwaveRing(heroPos, radius, 0xf59e0b);
    this.spawnScorchDecal(heroPos.x, 0.05, heroPos.z, 4.2);
    this.spawnSparks(heroPos, 24, 0xfbbf24);
    this.world.damageBuildingsInRadius(heroPos, radius + 3, damage * 1.8);
    onHeavyShake();

    for (const e of this.enemies.enemies) {
      if (e.dead || e.heldByPlayer) continue;
      const d = e.position.distanceTo(heroPos);
      if (d <= radius) {
        const push = e.position.clone().sub(heroPos).setY(0).normalize().multiplyScalar(28);
        push.y = 22;
        this.enemies.damageEnemy(e, damage * (1 - (d / radius) * 0.45), push, onEnemyDefeated, true);
      }
    }

    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;
      const d = civ.position.distanceTo(heroPos);
      if (d <= radius) {
        const push = civ.position.clone().sub(heroPos).setY(0).normalize().multiplyScalar(32);
        push.y = 24;
        this.enemies.damageCivilian(civ, damage * 1.4, push, true);
      }
    }

    for (const p of this.world.props) {
      if (p.heldByPlayer) continue;
      const pos = new THREE.Vector3(p.body.position.x, p.body.position.y, p.body.position.z);
      const d = pos.distanceTo(heroPos);
      if (d <= radius) {
        const away = pos.sub(heroPos).setY(0).normalize();
        p.body.velocity.set(away.x * 24, 15, away.z * 24);
        p.body.angularVelocity.set((Math.random() - 0.5) * 9, 4, (Math.random() - 0.5) * 9);
        p.thrownActive = true;
        p.throwTimer = 0;
      }
    }
  }

  public performSuperStrengthSmash(
    heroPos: THREE.Vector3,
    heroForward: THREE.Vector3,
    overdrive: boolean,
    upgrades: UpgradeState,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onHeavyShake: () => void,
  ): void {
    const impactCenter = heroPos.clone().addScaledVector(heroForward, 3.0);
    const radius = (11.5 + (upgrades.powersLevel - 1) * 1.4) * (overdrive ? 1.25 : 1);
    const damage = (115 + (upgrades.hydraulicsLevel - 1) * 24 + (upgrades.powersLevel - 1) * 22) * (overdrive ? 1.4 : 1);

    this.audio.playShockwaveBoom();
    this.spawnShockwaveRing(impactCenter, radius, 0xa855f7);
    this.spawnShockwaveRing(impactCenter, radius * 0.65, 0xfbbf24);
    this.spawnSparks(impactCenter.clone().add(new THREE.Vector3(0, 1.0, 0)), 22, 0xfbbf24);
    if (heroPos.y < 1.5) {
      this.spawnScorchDecal(impactCenter.x, 0.05, impactCenter.z, 2.8);
    }
    this.world.damageBuildingsInRadius(impactCenter, radius + 3.5, damage * 1.9);
    onHeavyShake();

    for (const e of this.enemies.enemies) {
      if (e.dead || e.heldByPlayer) continue;
      const d = e.position.distanceTo(impactCenter);
      if (d <= radius) {
        const push = e.position.clone().sub(heroPos).setY(0).normalize().multiplyScalar(38);
        push.y = 19;
        this.enemies.damageEnemy(e, damage * (1 - (d / radius) * 0.35), push, onEnemyDefeated, true);
      }
    }

    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;
      const d = civ.position.distanceTo(impactCenter);
      if (d <= radius) {
        const push = civ.position.clone().sub(heroPos).setY(0).normalize().multiplyScalar(42);
        push.y = 21;
        this.enemies.damageCivilian(civ, damage * 1.5, push, true);
      }
    }

    for (const p of this.world.props) {
      if (p.heldByPlayer || p.exploded) continue;
      const pos = new THREE.Vector3(p.body.position.x, p.body.position.y, p.body.position.z);
      if (pos.distanceTo(impactCenter) <= radius) {
        const away = pos.sub(heroPos).setY(0).normalize();
        p.body.velocity.set(away.x * 34, 15, away.z * 34);
        p.body.angularVelocity.set(5, 4, 3);
        p.thrownActive = true;
        p.throwTimer = 0;
      }
    }
  }

  public explodeProp(
    prop: WorldProp,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onVehicleExploded: (prop: WorldProp) => void,
  ): void {
    if (prop.exploded) return;
    prop.exploded = true;
    prop.thrownActive = false;
    const pos = new THREE.Vector3(prop.body.position.x, prop.body.position.y, prop.body.position.z);
    this.audio.playInferno();
    this.spawnShockwaveRing(pos, 14, 0xf97316);
    this.spawnSparks(pos, 26, 0xf97316);
    this.spawnScorchDecal(pos.x, 0.05, pos.z, 3.5);
    this.world.damageBuildingsInRadius(pos, 11, 185);
    prop.body.velocity.set((Math.random() - 0.5) * 12, 14, (Math.random() - 0.5) * 12);
    prop.body.angularVelocity.set(6, 5, 4);

    for (const e of this.enemies.enemies) {
      if (e.dead) continue;
      const d = e.position.distanceTo(pos);
      if (d < 14) {
        const push = e.position.clone().sub(pos).setY(0).normalize().multiplyScalar(25);
        push.y = 14;
        this.enemies.damageEnemy(e, 180 * (1 - d / 16), push, onEnemyDefeated, true);
      }
    }

    for (const civ of this.enemies.civilians) {
      if (civ.carried) continue;
      const d = civ.position.distanceTo(pos);
      if (d < 13) {
        const push = civ.position.clone().sub(pos).setY(0).normalize().multiplyScalar(28);
        push.y = 16;
        this.enemies.damageCivilian(civ, 165 * (1 - d / 15), push, true);
      }
    }

    onVehicleExploded(prop);
  }

  public spawnBloodAndGore(origin: THREE.Vector3, dir: THREE.Vector3, intensity = 1.0, spawnPool = true): void {
    const dropCount = Math.min(24, Math.round(8 * intensity));
    const sprayDir = dir.clone().normalize();
    for (let i = 0; i < dropCount; i++) {
      const vel = new THREE.Vector3(
        sprayDir.x * (5 + Math.random() * 10) + (Math.random() - 0.5) * 9,
        2 + Math.random() * 8 * Math.min(1.8, intensity),
        sprayDir.z * (5 + Math.random() * 10) + (Math.random() - 0.5) * 9,
      );
      this.spawnParticleInternal(
        origin,
        vel,
        0.55 + Math.random() * 0.45,
        0.2 + Math.random() * 0.22,
        i % 3 === 0 ? this.bloodDarkMat : this.bloodBrightMat,
        this.sparkGeo,
        22,
        false,
      );
    }

    // Brutal Gore Gibs on heavy finishers / slams / car crushes / laser kills
    if (intensity >= 1.2) {
      const gibCount = Math.min(7, Math.round(3 * intensity));
      for (let i = 0; i < gibCount; i++) {
        const vel = new THREE.Vector3(
          sprayDir.x * (6 + Math.random() * 11) + (Math.random() - 0.5) * 11,
          4.5 + Math.random() * 8,
          sprayDir.z * (6 + Math.random() * 11) + (Math.random() - 0.5) * 11,
        );
        this.spawnParticleInternal(
          origin,
          vel,
          1.4 + Math.random() * 0.8,
          0.75 + Math.random() * 0.55,
          this.bloodDarkMat,
          this.gibGeo,
          24,
          true,
          new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        );
      }
    }

    if (spawnPool) {
      const groundY = this.world.getGroundHeightAt(origin.x, origin.z, origin.y + 0.5);
      this.spawnBloodPoolDecal(origin.x, groundY + 0.04, origin.z, THREE.MathUtils.clamp(0.85 * intensity, 0.75, 2.0));
    }
  }

  public spawnBuildingDebris(origin: THREE.Vector3, heavy = false): void {
    const count = heavy ? 12 : 6;
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (heavy ? 18 : 11),
        3 + Math.random() * (heavy ? 12 : 7),
        (Math.random() - 0.5) * (heavy ? 18 : 11),
      );
      this.spawnParticleInternal(
        origin,
        vel,
        0.95 + Math.random() * 0.65,
        heavy ? 0.9 + Math.random() * 0.9 : 0.55 + Math.random() * 0.6,
        i % 3 === 0 ? this.glassDebrisMat : this.concreteDebrisMat,
        this.debrisGeo,
        24,
        true,
        new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10),
      );
    }
  }

  public triggerBuildingCollapseFX(b: BuildingCollider): void {
    const center = new THREE.Vector3(b.x, 1.0, b.z);
    this.audio.playShockwaveBoom();
    this.spawnShockwaveRing(center, Math.max(b.w, b.d) * 1.15, 0xf59e0b);
    this.spawnShockwaveRing(center, Math.max(b.w, b.d) * 0.75, 0x94a3b8);
    this.spawnScorchDecal(b.x, 0.055, b.z, Math.max(b.w, b.d) * 0.65);
    this.spawnBuildingDebris(new THREE.Vector3(b.x, 4, b.z), true);
    this.spawnSparks(new THREE.Vector3(b.x, 3, b.z), 28, 0xf97316);
  }

  private spawnSparks(origin: THREE.Vector3, count: number, colorHex: number): void {
    const mat =
      colorHex === 0xf97316
        ? this.explosionMat
        : colorHex === 0xdc2626
          ? this.bloodBrightMat
          : this.sparkMat;
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 16,
        3 + Math.random() * 12,
        (Math.random() - 0.5) * 16,
      );
      this.spawnParticleInternal(origin, vel, 0.45 + Math.random() * 0.25, 0.25, mat, this.sparkGeo, 18, false);
    }
  }

  private spawnParticleInternal(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    life: number,
    scale: number,
    mat: THREE.Material,
    geo: THREE.BufferGeometry,
    gravity: number,
    bounceGround: boolean,
    rotSpeed?: THREE.Vector3,
  ): void {
    if (this.particles.length > 220) {
      const old = this.particles.shift();
      if (old) this.group.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.scale.setScalar(scale);
    this.group.add(mesh);
    this.particles.push({ mesh, vel, life, maxLife: life, scale0: scale, gravity, bounceGround, rotSpeed });
  }

  private spawnShockwaveRing(pos: THREE.Vector3, maxRadius: number, colorHex: number): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, Math.max(0.12, pos.y + 0.12), pos.z);
    this.group.add(ring);
    this.rings.push({ mesh: ring, life: 0.45, maxLife: 0.45, maxRadius });
  }

  private spawnScorchDecal(x: number, y: number, z: number, radius: number): void {
    if (this.decals.length > 48) {
      const old = this.decals.shift();
      if (old) {
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
    const mesh = new THREE.Mesh(
      this.decalGeo,
      new THREE.MeshBasicMaterial({
        color: 0x111111,
        transparent: true,
        opacity: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(radius);
    this.group.add(mesh);
    this.decals.push({
      mesh,
      life: 12,
      maxLife: 12,
      startScale: radius,
      targetScale: radius,
      growSpeed: 0,
      baseOpacity: 0.72,
    });
  }

  private spawnBloodPoolDecal(x: number, y: number, z: number, targetRadius: number): void {
    if (this.decals.length > 56) {
      const old = this.decals.shift();
      if (old) {
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
    const mesh = new THREE.Mesh(
      this.decalGeo,
      new THREE.MeshBasicMaterial({
        color: 0x5c0303,
        transparent: true,
        opacity: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    const startScale = 0.28;
    mesh.scale.setScalar(startScale);
    this.group.add(mesh);
    this.decals.push({
      mesh,
      life: 22,
      maxLife: 22,
      startScale,
      targetScale: targetRadius,
      growSpeed: 2.8,
      baseOpacity: 0.88,
    });
  }

  public update(
    dt: number,
    onEnemyDefeated: (e: EnemyUnit) => void,
    onVehicleExploded: (prop: WorldProp) => void,
    onHeavyImpactShake: () => void,
  ): void {
    // Check thrown props colliding with enemies, civilians, buildings, or ground
    for (const p of this.world.props) {
      if (!p.thrownActive) continue;
      const pPos = new THREE.Vector3(p.body.position.x, p.body.position.y, p.body.position.z);
      const speed = p.body.velocity.length();

      for (const e of this.enemies.enemies) {
        if (e.dead || e.heldByPlayer) continue;
        if (e.position.distanceTo(pPos) < e.radius + 2.4 && speed > 10) {
          this.explodeProp(p, onEnemyDefeated, onVehicleExploded);
          onHeavyImpactShake();
          break;
        }
      }

      if (p.thrownActive && speed > 10) {
        for (const civ of this.enemies.civilians) {
          if (civ.carried || civ.heldByPlayer) continue;
          if (civ.position.distanceTo(pPos) < 2.6) {
            const push = new THREE.Vector3(p.body.velocity.x, 12, p.body.velocity.z);
            this.enemies.damageCivilian(civ, 180, push, true);
            this.explodeProp(p, onEnemyDefeated, onVehicleExploded);
            onHeavyImpactShake();
            break;
          }
        }
      }

      // Check thrown vehicle smashing destructible building!
      if (p.thrownActive && speed > 11) {
        for (let bi = 0; bi < this.world.colliders.length; bi++) {
          const b = this.world.colliders[bi];
          if (!b.destructible || b.destroyed || pPos.y > b.maxY + 2) continue;
          const nx = Math.max(b.minX, Math.min(pPos.x, b.maxX));
          const nz = Math.max(b.minZ, Math.min(pPos.z, b.maxZ));
          if (Math.hypot(pPos.x - nx, pPos.z - nz) < 2.2) {
            const hitPt = new THREE.Vector3(nx, Math.max(1.2, pPos.y), nz);
            this.world.damageBuilding(bi, 240, hitPt);
            this.spawnBuildingDebris(hitPt, true);
            this.explodeProp(p, onEnemyDefeated, onVehicleExploded);
            onHeavyImpactShake();
            break;
          }
        }
      }

      if (p.thrownActive && p.throwTimer > 0.25 && (pPos.y <= p.halfExtents.y + 0.3 || speed < 7)) {
        this.explodeProp(p, onEnemyDefeated, onVehicleExploded);
        onHeavyImpactShake();
      }
    }

    // Update Particles & Gibs
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vel.y -= pt.gravity * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      if (pt.rotSpeed) {
        pt.mesh.rotation.x += pt.rotSpeed.x * dt;
        pt.mesh.rotation.y += pt.rotSpeed.y * dt;
        pt.mesh.rotation.z += pt.rotSpeed.z * dt;
      }
      if (pt.bounceGround && pt.mesh.position.y <= 0.1) {
        pt.mesh.position.y = 0.1;
        pt.vel.y = Math.abs(pt.vel.y) * 0.32;
        pt.vel.x *= 0.65;
        pt.vel.z *= 0.65;
      }
      const frac = Math.max(0, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(pt.bounceGround ? pt.scale0 * Math.min(1, frac * 2.5) : pt.scale0 * frac);
      if (pt.life <= 0) {
        this.group.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Update Shockwave Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.mesh.scale.setScalar(1 + t * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (r.life <= 0) {
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }

    // Update Scorch & Blood Pool Decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.growSpeed > 0 && d.mesh.scale.x < d.targetScale) {
        const nextScale = Math.min(d.targetScale, d.mesh.scale.x + d.growSpeed * dt);
        d.mesh.scale.setScalar(nextScale);
      }
      if (d.life < 2.5) {
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (d.life / 2.5) * d.baseOpacity);
      }
      if (d.life <= 0) {
        this.group.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.decals.splice(i, 1);
      }
    }
  }

  public getUnusedSmokeMaterial(): THREE.MeshBasicMaterial {
    return this.smokeMat;
  }
}
