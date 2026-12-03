import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader';
import type { MaterialLibrary } from './MaterialLibrary';
import type { PrismWorld } from './World';

const _tmpPlayerMid = new THREE.Vector3();
const _tmpCivDir = new THREE.Vector3();
const _tmpImpulseDir = new THREE.Vector3();
const _tmpHitPos = new THREE.Vector3();

export type EnemyKind = 'drone' | 'soldier' | 'boss';

export interface EnemyUnit {
  id: string;
  kind: EnemyKind;
  name: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  homePos: THREE.Vector3;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  dead: boolean;
  respawnTimer: number;
  frozenTimer: number;
  stunTimer: number;
  heldByPlayer: boolean;
  thrownActive: boolean;
  iceMesh: THREE.Mesh | null;
  attackCooldown: number;
  telegraphTimer: number;
  telegraphRing: THREE.Mesh;
  enraged: boolean;
  district: string;
  missionId?: string;
  hitFlashTimer: number;
  ragdollActive: boolean;
  ragdollTimer: number;
  ragdollSpin: THREE.Vector3;
  corpseTimer: number;
}

export interface EnemyProjectile {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
  fromBoss: boolean;
}

export interface CivilianNPC {
  id: string;
  mesh: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  targetPos: THREE.Vector3;
  spawnX: number;
  spawnZ: number;
  roamMinX: number;
  roamMaxX: number;
  roamMinZ: number;
  roamMaxZ: number;
  needsRescue: boolean;
  carried: boolean;
  heldByPlayer: boolean;
  thrownActive: boolean;
  rescuedTimer: number;
  state: 'walk' | 'cower' | 'flee' | 'cheer' | 'ragdoll' | 'dead';
  shirtColor: number;
  walkPhase: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  respawnTimer: number;
  ragdollActive: boolean;
  ragdollSpin: THREE.Vector3;
  euphoriaTimer: number;
  crawlTimer: number;
  collapsePitch: number;
  collapseRoll: number;
  bleedTimer: number;
  bloodPoolSpawned: boolean;
}

export class EnemyAIManager {
  public enemies: EnemyUnit[] = [];
  public projectiles: EnemyProjectile[] = [];
  public civilians: CivilianNPC[] = [];

  public onGoreImpact?: (pos: THREE.Vector3, dir: THREE.Vector3, intensity: number, spawnPool: boolean) => void;
  public onNpcKilled?: (civ: CivilianNPC, brutal: boolean) => void;

  private group = new THREE.Group();
  private projGeo = new THREE.SphereGeometry(0.24, 8, 8);
  private projMat = new THREE.MeshBasicMaterial({ color: 0xff3355 });
  private bossProjMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

  constructor(
    private scene: THREE.Scene,
    private world: PrismWorld,
    private assets: AssetLoader,
    private mats: MaterialLibrary,
  ) {
    this.scene.add(this.group);
    // City begins peaceful — enemies only appear when Mission / Mini-Mission markers are entered
    this.spawnCivilians();
  }

  private createTelegraphRing(radius: number): THREE.Mesh {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.75, radius, 24),
      new THREE.MeshBasicMaterial({
        color: 0xff2a55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    ring.visible = false;
    return ring;
  }

  private spawnEnemy(
    id: string,
    kind: EnemyKind,
    x: number,
    y: number,
    z: number,
    district: string,
    missionId?: string,
  ): void {
    let mesh: THREE.Group;
    if (kind === 'boss') {
      const custom = this.assets.cloneCustomInstance('boss');
      mesh = custom ? custom.scene : this.assets.buildProceduralBossMech();
    } else if (kind === 'drone') {
      const custom = this.assets.cloneCustomInstance('enemy');
      mesh = custom ? custom.scene : this.assets.buildProceduralDrone();
    } else {
      const custom = this.assets.cloneCustomInstance('enemy');
      mesh = custom ? custom.scene : this.assets.buildProceduralSoldier();
    }

    const pos = new THREE.Vector3(x, y, z);
    const radius = kind === 'boss' ? 1.85 : 0.7;
    if (kind !== 'boss') {
      this.world.resolveHorizontalCollision(pos, radius + 0.4);
    }

    mesh.position.copy(pos);
    this.group.add(mesh);

    const maxHp = kind === 'boss' ? 1500 : kind === 'drone' ? 130 : 170;
    const height = kind === 'boss' ? 4.6 : kind === 'drone' ? 1.4 : 1.85;
    const ring = this.createTelegraphRing(kind === 'boss' ? 2.6 : 1.1);
    mesh.add(ring);

    this.enemies.push({
      id,
      kind,
      name: kind === 'boss' ? 'APEX TITAN MECH' : kind === 'drone' ? 'Assault Drone' : 'Armored Enforcer',
      mesh,
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      homePos: pos.clone(),
      hp: maxHp,
      maxHp,
      radius,
      height,
      dead: false,
      respawnTimer: -1,
      frozenTimer: 0,
      stunTimer: 0,
      heldByPlayer: false,
      thrownActive: false,
      iceMesh: null,
      attackCooldown: 1.4 + Math.random() * 1.4,
      telegraphTimer: 0,
      telegraphRing: ring,
      enraged: false,
      district,
      missionId,
      hitFlashTimer: 0,
      ragdollActive: false,
      ragdollTimer: 0,
      ragdollSpin: new THREE.Vector3(),
      corpseTimer: -1,
    });
  }

  public clearAllEnemies(): void {
    for (const e of this.enemies) {
      this.group.remove(e.mesh);
    }
    this.enemies = [];
    for (const p of this.projectiles) {
      this.group.remove(p.mesh);
    }
    this.projectiles = [];
    for (const civ of this.civilians) {
      civ.needsRescue = false;
      civ.carried = false;
      civ.heldByPlayer = false;
      civ.thrownActive = false;
      this.respawnCivilian(civ);
      const badge = civ.mesh.getObjectByName('rescue_beacon');
      if (badge) civ.mesh.remove(badge);
    }
  }

  public spawnMissionWave(missionId: string, center: [number, number, number]): void {
    const alreadyAlive = this.enemies.some((e) => e.missionId === missionId && !e.dead);
    if (alreadyAlive) return;

    const [cx, , cz] = center;
    if (missionId === 'm1_downtown_patrol') {
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx - 10, 3.6, cz - 8, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_d2`, 'drone', cx + 12, 4.0, cz + 6, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx - 8, 0, cz + 10, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_s2`, 'soldier', cx + 10, 0, cz - 10, 'Midtown Manhattan', missionId);
    } else if (missionId === 'm2_dockyard_hack') {
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx - 10, 0, cz + 10, 'Industrial Docks', missionId);
      this.spawnEnemy(`${missionId}_s2`, 'soldier', cx + 12, 0, cz + 6, 'Industrial Docks', missionId);
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx + 4, 3.8, cz - 12, 'Industrial Docks', missionId);
    } else if (missionId === 'm5_titan_takedown') {
      this.spawnEnemy('boss_apex_titan', 'boss', cx, 0, cz, 'Reactor District', missionId);
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx + 16, 4.2, cz + 12, 'Reactor District', 'escort');
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx - 16, 0, cz + 14, 'Reactor District', 'escort');
    } else if (missionId === 'mini_beach_drones') {
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx - 12, 3.5, cz, 'South Beach Boardwalk', missionId);
      this.spawnEnemy(`${missionId}_d2`, 'drone', cx, 4.2, cz + 10, 'South Beach Boardwalk', missionId);
      this.spawnEnemy(`${missionId}_d3`, 'drone', cx + 12, 3.6, cz - 4, 'South Beach Boardwalk', missionId);
    } else if (missionId === 'mini_park_squad') {
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx - 10, 0, cz - 6, 'Central Park', missionId);
      this.spawnEnemy(`${missionId}_s2`, 'soldier', cx + 10, 0, cz + 6, 'Central Park', missionId);
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx, 4.0, cz + 10, 'Central Park', missionId);
    } else if (missionId === 'mini_eastside_convoy') {
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx - 11, 0, cz - 7, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_s2`, 'soldier', cx + 11, 0, cz + 7, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx - 8, 3.8, cz + 11, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_d2`, 'drone', cx + 8, 4.2, cz - 11, 'Midtown Manhattan', missionId);
    } else if (missionId === 'mini_skyline_ambush') {
      this.spawnEnemy(`${missionId}_d1`, 'drone', cx - 10, 4.2, cz - 8, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_d2`, 'drone', cx + 10, 4.5, cz + 8, 'Midtown Manhattan', missionId);
      this.spawnEnemy(`${missionId}_s1`, 'soldier', cx, 0, cz + 12, 'Midtown Manhattan', missionId);
    }
  }

  public ensureRescueCivilians(): void {
    const rescueTargets = this.civilians.slice(0, 3);
    const rescueCoords: Array<[number, number]> = [
      [24, -10],
      [30, -4],
      [18, -14],
    ];
    rescueTargets.forEach((civ, idx) => {
      this.respawnCivilian(civ);
      civ.needsRescue = true;
      civ.carried = false;
      civ.rescuedTimer = 0;
      civ.state = 'cower';
      const [rx, rz] = rescueCoords[idx];
      civ.position.set(rx, 0, rz);
      civ.mesh.position.copy(civ.position);
      if (!civ.mesh.getObjectByName('rescue_beacon')) {
        const beacon = new THREE.Mesh(
          new THREE.RingGeometry(0.75, 1.0, 16),
          new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide }),
        );
        beacon.name = 'rescue_beacon';
        beacon.rotation.x = -Math.PI / 2;
        beacon.position.y = 0.08;
        civ.mesh.add(beacon);
      }
    });
  }

  private spawnCivilians(): void {
    const spots: Array<{
      x: number;
      z: number;
      rescue: boolean;
      style: 'business' | 'jogger' | 'beach' | 'casual';
      bounds: [number, number, number, number];
    }> = [
      // Times Pride Plaza & Midtown Sidewalks (right around hero!)
      { x: 10, z: 4, rescue: false, style: 'business', bounds: [-38, 38, -38, 42] },
      { x: -10, z: 2, rescue: false, style: 'casual', bounds: [-38, 38, -38, 42] },
      { x: 14, z: 18, rescue: false, style: 'business', bounds: [-38, 38, -38, 42] },
      { x: -14, z: 22, rescue: false, style: 'casual', bounds: [-38, 38, -38, 42] },
      { x: 24, z: -12, rescue: false, style: 'business', bounds: [-38, 38, -38, 42] },
      { x: -26, z: 12, rescue: false, style: 'business', bounds: [-38, 38, -38, 42] },
      { x: 28, z: -10, rescue: false, style: 'casual', bounds: [-38, 38, -38, 42] },
      { x: 68, z: 42, rescue: false, style: 'business', bounds: [40, 120, -40, 80] },
      { x: 82, z: -72, rescue: false, style: 'casual', bounds: [40, 120, -120, -20] },
      { x: 80, z: 10, rescue: false, style: 'business', bounds: [65, 115, -60, 60] },
      { x: -78, z: 15, rescue: false, style: 'casual', bounds: [-105, -55, -50, 50] },
      // Central Park Joggers & Strollers
      { x: -18, z: 88, rescue: false, style: 'jogger', bounds: [-32, 32, 62, 155] },
      { x: 16, z: 102, rescue: false, style: 'jogger', bounds: [-32, 32, 62, 155] },
      { x: -12, z: 142, rescue: false, style: 'casual', bounds: [-32, 32, 62, 155] },
      { x: 22, z: 138, rescue: false, style: 'casual', bounds: [-32, 32, 62, 155] },
      // South Beach & Boardwalk Visitors
      { x: -65, z: 198, rescue: false, style: 'beach', bounds: [-160, 160, 194, 234] },
      { x: -15, z: 212, rescue: false, style: 'beach', bounds: [-160, 160, 194, 234] },
      { x: 35, z: 222, rescue: false, style: 'beach', bounds: [-160, 160, 194, 234] },
      { x: 85, z: 202, rescue: false, style: 'beach', bounds: [-160, 160, 194, 234] },
      { x: 135, z: 218, rescue: false, style: 'beach', bounds: [-160, 160, 194, 234] },
    ];
    const colors = [0x38bdf8, 0xfbbf24, 0x34d399, 0xf472b6, 0xa78bfa, 0xfb923c, 0x1e293b, 0xef4444];

    spots.forEach((cfg, i) => {
      const col = colors[i % colors.length];
      const rig = this.assets.buildProceduralCivilian(col, cfg.style);
      rig.group.position.set(cfg.x, 0, cfg.z);
      this.group.add(rig.group);

      this.civilians.push({
        id: `civ_${i}`,
        mesh: rig.group,
        headGroup: rig.headGroup,
        leftArm: rig.leftArm,
        rightArm: rig.rightArm,
        leftLeg: rig.leftLeg,
        rightLeg: rig.rightLeg,
        position: new THREE.Vector3(cfg.x, 0, cfg.z),
        velocity: new THREE.Vector3(),
        targetPos: new THREE.Vector3(
          THREE.MathUtils.clamp(cfg.x + (Math.random() - 0.5) * 20, cfg.bounds[0], cfg.bounds[1]),
          0,
          THREE.MathUtils.clamp(cfg.z + (Math.random() - 0.5) * 20, cfg.bounds[2], cfg.bounds[3]),
        ),
        spawnX: cfg.x,
        spawnZ: cfg.z,
        roamMinX: cfg.bounds[0],
        roamMaxX: cfg.bounds[1],
        roamMinZ: cfg.bounds[2],
        roamMaxZ: cfg.bounds[3],
        needsRescue: cfg.rescue,
        carried: false,
        heldByPlayer: false,
        thrownActive: false,
        rescuedTimer: 0,
        state: cfg.rescue ? 'cower' : 'walk',
        shirtColor: col,
        walkPhase: Math.random() * Math.PI * 2,
        hp: 85,
        maxHp: 85,
        dead: false,
        respawnTimer: -1,
        ragdollActive: false,
        ragdollSpin: new THREE.Vector3(),
        euphoriaTimer: 0,
        crawlTimer: 0,
        collapsePitch: (Math.random() > 0.5 ? 1 : -1) * (Math.PI * 0.48),
        collapseRoll: (Math.random() - 0.5) * 0.5,
        bleedTimer: 0,
        bloodPoolSpawned: false,
      });
    });
  }

  private respawnCivilian(civ: CivilianNPC): void {
    civ.hp = civ.maxHp;
    civ.dead = false;
    civ.respawnTimer = -1;
    civ.ragdollActive = false;
    civ.euphoriaTimer = 0;
    civ.crawlTimer = 0;
    civ.bleedTimer = 0;
    civ.bloodPoolSpawned = false;
    civ.state = 'walk';
    civ.velocity.set(0, 0, 0);
    civ.ragdollSpin.set(0, 0, 0);
    civ.position.set(civ.spawnX, 0, civ.spawnZ);
    civ.mesh.visible = true;
    civ.mesh.position.copy(civ.position);
    civ.mesh.rotation.set(0, 0, 0);
    civ.headGroup.rotation.set(0, 0, 0);
    civ.leftArm.rotation.set(0, 0, 0);
    civ.rightArm.rotation.set(0, 0, 0);
    civ.leftLeg.rotation.set(0, 0, 0);
    civ.rightLeg.rotation.set(0, 0, 0);
  }

  public damageCivilian(
    civ: CivilianNPC,
    amount: number,
    impulse: THREE.Vector3 | null,
    brutal = false,
  ): boolean {
    if (civ.dead) {
      // Allow juggling/blasting corpses with brutal physics!
      if (impulse) {
        civ.velocity.add(impulse.clone().multiplyScalar(0.65));
        civ.ragdollSpin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14);
        _tmpHitPos.copy(civ.position).setY(civ.position.y + 0.4);
        _tmpImpulseDir.copy(impulse).normalize();
        this.onGoreImpact?.(_tmpHitPos, _tmpImpulseDir, 1.0, false);
      }
      return false;
    }

    civ.hp = Math.max(0, civ.hp - amount);
    civ.needsRescue = false;
    civ.carried = false;
    civ.heldByPlayer = false;
    const badge = civ.mesh.getObjectByName('rescue_beacon');
    if (badge) civ.mesh.remove(badge);

    civ.ragdollActive = true;
    civ.euphoriaTimer = Math.max(civ.euphoriaTimer, brutal ? 2.4 : 1.4);

    if (impulse) {
      civ.velocity.add(impulse);
      const torque = Math.min(18, impulse.length() * 0.42);
      civ.ragdollSpin.set(
        (Math.random() - 0.5) * torque,
        (Math.random() - 0.5) * torque * 0.8,
        (Math.random() - 0.5) * torque,
      );
      _tmpImpulseDir.copy(impulse).normalize();
    } else {
      _tmpImpulseDir.set(Math.random() - 0.5, 0.5, Math.random() - 0.5).normalize();
    }

    const died = civ.hp <= 0;
    _tmpHitPos.copy(civ.position).setY(civ.position.y + 1.05);
    const intensity = died ? (brutal ? 2.4 : 1.7) : brutal ? 1.45 : 0.85;
    this.onGoreImpact?.(_tmpHitPos, _tmpImpulseDir, intensity, died || brutal);

    if (died) {
      civ.dead = true;
      civ.state = 'dead';
      civ.respawnTimer = 16.0;
      civ.bleedTimer = 4.5;
      this.onNpcKilled?.(civ, brutal);

      // Nearby pedestrians witness brutality & panic-flee!
      for (const other of this.civilians) {
        if (other !== civ && !other.dead && !other.ragdollActive && other.position.distanceTo(civ.position) < 16) {
          other.state = 'flee';
          const away = other.position.clone().sub(civ.position).setY(0).normalize();
          other.targetPos.set(
            THREE.MathUtils.clamp(other.position.x + away.x * 36, other.roamMinX, other.roamMaxX),
            0,
            THREE.MathUtils.clamp(other.position.z + away.z * 36, other.roamMinZ, other.roamMaxZ),
          );
        }
      }
      return true;
    }

    civ.state = 'ragdoll';
    if (civ.hp < 35) {
      civ.crawlTimer = 2.6;
      civ.bleedTimer = 3.0;
    }
    return false;
  }

  public refreshEnemySlot(): void {
    for (const e of this.enemies) {
      if (e.kind === 'boss') continue;
      this.group.remove(e.mesh);
      const custom = this.assets.cloneCustomInstance('enemy');
      const newMesh = custom
        ? custom.scene
        : e.kind === 'drone'
          ? this.assets.buildProceduralDrone()
          : this.assets.buildProceduralSoldier();
      newMesh.position.copy(e.position);
      newMesh.add(e.telegraphRing);
      if (e.iceMesh) newMesh.add(e.iceMesh);
      this.group.add(newMesh);
      e.mesh = newMesh;
    }
  }

  public refreshBossSlot(): void {
    for (const e of this.enemies) {
      if (e.kind !== 'boss') continue;
      this.group.remove(e.mesh);
      const custom = this.assets.cloneCustomInstance('boss');
      const newMesh = custom ? custom.scene : this.assets.buildProceduralBossMech();
      newMesh.position.copy(e.position);
      newMesh.add(e.telegraphRing);
      this.group.add(newMesh);
      e.mesh = newMesh;
    }
  }

  public applyFreeze(enemy: EnemyUnit, duration = 4.5): void {
    if (enemy.dead) return;
    enemy.frozenTimer = enemy.kind === 'boss' ? duration * 0.45 : duration;
    enemy.telegraphTimer = 0;
    enemy.telegraphRing.visible = false;
    if (!enemy.iceMesh) {
      const ice = new THREE.Mesh(
        new THREE.BoxGeometry(enemy.radius * 2.2, enemy.height * 1.05, enemy.radius * 2.2),
        this.mats.iceMat,
      );
      ice.position.y = enemy.height * 0.5;
      enemy.mesh.add(ice);
      enemy.iceMesh = ice;
    }
    enemy.iceMesh.visible = true;
  }

  public damageEnemy(
    enemy: EnemyUnit,
    amount: number,
    impulse: THREE.Vector3 | null,
    onDefeated: (enemy: EnemyUnit) => void,
    brutal = false,
  ): boolean {
    if (enemy.dead) return false;
    enemy.hp = Math.max(0, enemy.hp - amount);
    enemy.hitFlashTimer = 0.14;
    if (impulse && enemy.kind !== 'boss') {
      enemy.velocity.add(impulse);
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.85);
      if (enemy.kind === 'soldier') {
        enemy.ragdollActive = true;
        enemy.ragdollTimer = 1.1;
        enemy.ragdollSpin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 10);
      }
    }

    if (enemy.kind === 'soldier') {
      _tmpHitPos.copy(enemy.position).setY(enemy.position.y + 1.1);
      _tmpImpulseDir.copy(impulse ?? new THREE.Vector3(0, 1, 0)).normalize();
      this.onGoreImpact?.(_tmpHitPos, _tmpImpulseDir, brutal ? 1.8 : 0.8, enemy.hp <= 0);
    }

    if (enemy.kind === 'boss' && !enemy.enraged && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.enraged = true;
      enemy.attackCooldown = 0.6;
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.respawnTimer = -1;
      enemy.telegraphRing.visible = false;
      if (enemy.iceMesh) enemy.iceMesh.visible = false;

      if (enemy.kind === 'soldier') {
        // Soldier stays visible as a collapsing Euphoria ragdoll corpse for 5s!
        enemy.ragdollActive = true;
        enemy.corpseTimer = 5.0;
        if (!impulse) {
          enemy.velocity.set((Math.random() - 0.5) * 8, 5, (Math.random() - 0.5) * 8);
        }
      } else {
        enemy.mesh.visible = false;
      }
      onDefeated(enemy);
      return true;
    }
    return false;
  }

  public getBossHudInfo(playerPos: THREE.Vector3): { name: string; hp: number; maxHp: number; enraged: boolean; distance: number } | null {
    const boss = this.enemies.find((e) => e.kind === 'boss' && !e.dead);
    if (!boss) return null;
    const dist = boss.position.distanceTo(playerPos);
    if (dist > 130) return null;
    return {
      name: boss.name,
      hp: boss.hp,
      maxHp: boss.maxHp,
      enraged: boss.enraged,
      distance: dist,
    };
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    reputation: number,
    onHitPlayer: (damage: number, attackerPos: THREE.Vector3) => void,
    onDefeated: (enemy: EnemyUnit) => void,
  ): void {
    // 1. Update Active Mission Enemies (including Soldier Euphoria ragdoll corpses)
    for (const e of this.enemies) {
      if (e.dead) {
        if (e.kind === 'soldier' && e.corpseTimer > 0) {
          e.corpseTimer -= dt;
          const groundY = this.world.getGroundHeightAt(e.position.x, e.position.z, e.position.y);
          if (e.position.y > groundY || e.velocity.y > 0) {
            e.velocity.y -= 24 * dt;
            e.mesh.rotation.x += e.ragdollSpin.x * dt;
            e.mesh.rotation.z += e.ragdollSpin.z * dt;
          }
          e.position.addScaledVector(e.velocity, dt);
          const col = this.world.resolveHorizontalCollision(e.position, e.radius);
          if (col.hitWall && e.velocity.length() > 7) {
            e.velocity.x *= -0.35;
            e.velocity.z *= -0.35;
            _tmpHitPos.copy(e.position).setY(e.position.y + 1.0);
            this.onGoreImpact?.(_tmpHitPos, col.wallNormal, 1.3, true);
          }
          if (e.position.y <= groundY) {
            if (e.velocity.y < -6) {
              e.velocity.y = Math.abs(e.velocity.y) * 0.25;
            } else {
              e.position.y = groundY + 0.16;
              e.velocity.y = 0;
              e.velocity.x *= Math.max(0, 1 - 9 * dt);
              e.velocity.z *= Math.max(0, 1 - 9 * dt);
              e.mesh.rotation.x = THREE.MathUtils.lerp(e.mesh.rotation.x, Math.PI * 0.48, 10 * dt);
              e.mesh.rotation.z = THREE.MathUtils.lerp(e.mesh.rotation.z, 0.2, 10 * dt);
            }
          }
          e.mesh.position.copy(e.position);
          if (e.corpseTimer <= 0) {
            e.mesh.visible = false;
          }
        }
        continue;
      }

      if (e.heldByPlayer) continue;

      if (e.hitFlashTimer > 0) e.hitFlashTimer -= dt;

      if (e.frozenTimer > 0) {
        e.frozenTimer -= dt;
        if (e.frozenTimer <= 0 && e.iceMesh) {
          e.iceMesh.visible = false;
        }
        e.mesh.position.copy(e.position);
        continue;
      }

      if (e.stunTimer > 0) e.stunTimer -= dt;
      if (e.ragdollTimer > 0) {
        e.ragdollTimer -= dt;
        if (e.ragdollTimer <= 0) e.ragdollActive = false;
      }

      // Physics integration (knockback / thrown across blocks)
      if (e.kind !== 'drone' || e.thrownActive || e.velocity.lengthSq() > 0.2) {
        const groundY = this.world.getGroundHeightAt(e.position.x, e.position.z, e.position.y);
        if (e.position.y > groundY || e.velocity.y > 0) {
          e.velocity.y -= 24 * dt;
        }
        e.position.addScaledVector(e.velocity, dt);
        if (e.position.y <= groundY) {
          e.position.y = groundY;
          if (e.thrownActive && e.velocity.length() > 14) {
            e.thrownActive = false;
            this.damageEnemy(e, 140, null, onDefeated, true);
          }
          e.velocity.y = 0;
          e.velocity.x *= Math.max(0, 1 - 6 * dt);
          e.velocity.z *= Math.max(0, 1 - 6 * dt);
        }
        const col = this.world.resolveHorizontalCollision(e.position, e.radius);
        if (col.hitWall && (e.thrownActive || e.ragdollActive) && e.velocity.length() > 10) {
          e.thrownActive = false;
          this.damageEnemy(e, 150, null, onDefeated, true);
          e.velocity.multiplyScalar(-0.28);
        }
      }

      // AI Movement & Attack Telegraph
      const toPlayer = new THREE.Vector3().subVectors(playerPos, e.position);
      const dist = toPlayer.length();
      const aggroRange = e.kind === 'boss' ? 85 : 52;

      if (e.stunTimer <= 0 && !e.ragdollActive && dist < aggroRange && !e.thrownActive) {
        const yaw = Math.atan2(toPlayer.x, toPlayer.z);
        e.mesh.rotation.y = yaw;
        e.mesh.rotation.x = THREE.MathUtils.lerp(e.mesh.rotation.x, 0, 10 * dt);
        e.mesh.rotation.z = THREE.MathUtils.lerp(e.mesh.rotation.z, 0, 10 * dt);

        if (e.kind === 'drone') {
          const targetY = Math.max(2.6, playerPos.y + 1.4 + Math.sin(elapsed * 2.2 + e.homePos.x) * 0.6);
          e.position.y = THREE.MathUtils.lerp(e.position.y, targetY, 3 * dt);
          if (dist > 14) {
            toPlayer.y = 0;
            toPlayer.normalize();
            e.position.addScaledVector(toPlayer, 7.5 * dt);
          } else {
            e.position.x += Math.cos(elapsed * 1.4 + e.homePos.z) * 4.5 * dt;
            e.position.z += Math.sin(elapsed * 1.4 + e.homePos.z) * 4.5 * dt;
          }
        } else if (e.kind === 'soldier') {
          if (dist > 16) {
            toPlayer.y = 0;
            toPlayer.normalize();
            e.position.addScaledVector(toPlayer, 5.2 * dt);
          }
        } else if (e.kind === 'boss') {
          if (dist > 18) {
            toPlayer.y = 0;
            toPlayer.normalize();
            e.position.addScaledVector(toPlayer, (e.enraged ? 8.2 : 5.4) * dt);
          }
        }

        // Attack telegraph & projectile firing
        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0 && e.telegraphTimer <= 0) {
          e.telegraphTimer = e.kind === 'boss' ? 0.65 : 0.45;
          e.telegraphRing.visible = true;
        }
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          const pulse = 1 + Math.sin(elapsed * 24) * 0.15;
          e.telegraphRing.scale.setScalar(pulse);
          if (e.telegraphTimer <= 0) {
            e.telegraphRing.visible = false;
            this.fireEnemyProjectile(e, playerPos);
            e.attackCooldown = e.kind === 'boss' ? (e.enraged ? 1.15 : 1.75) : 2.2 + Math.random();
          }
        }
      } else {
        e.telegraphRing.visible = false;
      }

      e.mesh.position.copy(e.position);
      if (e.thrownActive || e.ragdollActive) {
        e.mesh.rotation.x += e.ragdollSpin.x * dt;
        e.mesh.rotation.z += e.ragdollSpin.z * dt;
      }
    }

    // 2. Update Enemy Projectiles (with Skyscraper Building Occlusion!)
    _tmpPlayerMid.set(playerPos.x, playerPos.y + 1.0, playerPos.z);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      const dPlayer = p.position.distanceTo(_tmpPlayerMid);
      if (dPlayer < 1.05) {
        onHitPlayer(p.damage, p.position);
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      let hitBuilding = false;
      for (const c of this.world.colliders) {
        if (
          p.position.x >= c.minX &&
          p.position.x <= c.maxX &&
          p.position.z >= c.minZ &&
          p.position.z <= c.maxZ &&
          p.position.y <= c.maxY
        ) {
          hitBuilding = true;
          break;
        }
      }

      if (hitBuilding || p.life <= 0 || p.position.y < 0) {
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 3. Speeding Vehicle / Thrown Prop Crush vs Civilians
    for (const p of this.world.props) {
      if (p.heldByPlayer || p.exploded) continue;
      const vx = p.body.velocity.x;
      const vy = p.body.velocity.y;
      const vz = p.body.velocity.z;
      const speedSq = vx * vx + vy * vy + vz * vz;
      if (speedSq < 52) continue; // > ~7.2 m/s impacts brutally!

      const px = p.body.position.x;
      const py = p.body.position.y;
      const pz = p.body.position.z;
      const hitRadius = p.kind === 'container' ? 3.2 : 2.35;

      for (const civ of this.civilians) {
        if (civ.carried || civ.heldByPlayer) continue;
        if (Math.abs(civ.position.y - py) > 2.4) continue;
        const d = Math.hypot(civ.position.x - px, civ.position.z - pz);
        if (d < hitRadius) {
          const speed = Math.sqrt(speedSq);
          const launch = new THREE.Vector3(vx * 0.9 + (civ.position.x - px) * 5, Math.max(8, speed * 0.55), vz * 0.9 + (civ.position.z - pz) * 5);
          this.damageCivilian(civ, speed * 6.5, launch, true);
        }
      }
    }

    // 4. Update Articulated Civilians + Euphoria Active Ragdoll Solver
    for (const civ of this.civilians) {
      if (civ.carried || civ.heldByPlayer) continue;

      // Corpse respawn countdown
      if (civ.dead) {
        civ.respawnTimer -= dt;
        if (civ.respawnTimer <= 0) {
          this.respawnCivilian(civ);
          continue;
        }
      }

      // Bleeding drops while injured or dying
      if (civ.bleedTimer > 0) {
        civ.bleedTimer -= dt;
        if (Math.random() < dt * 4.5) {
          _tmpHitPos.copy(civ.position).setY(civ.position.y + 0.35);
          this.onGoreImpact?.(_tmpHitPos, new THREE.Vector3(0, -1, 0), 0.45, false);
        }
      }

      // Euphoria Active Ragdoll Simulation
      if (civ.ragdollActive || civ.dead) {
        const groundY = this.world.getGroundHeightAt(civ.position.x, civ.position.z, civ.position.y);
        const airborne = civ.position.y > groundY + 0.05 || civ.velocity.y > 0.1;

        if (airborne) {
          civ.velocity.y -= 25 * dt;
          civ.mesh.rotation.x += civ.ragdollSpin.x * dt;
          civ.mesh.rotation.z += civ.ragdollSpin.z * dt;
          civ.mesh.rotation.y += civ.ragdollSpin.y * dt;

          // Euphoria airborne self-righting flail: arms reach out & windmill, knees curl, head snaps!
          const flail = elapsed * 20 + civ.walkPhase;
          civ.leftArm.rotation.x = -2.2 + Math.sin(flail) * 0.95;
          civ.rightArm.rotation.x = -2.2 - Math.cos(flail) * 0.95;
          civ.leftArm.rotation.z = -0.55 + Math.cos(flail * 0.8) * 0.4;
          civ.rightArm.rotation.z = 0.55 - Math.sin(flail * 0.8) * 0.4;
          civ.leftLeg.rotation.x = Math.sin(flail * 1.1) * 0.85;
          civ.rightLeg.rotation.x = -Math.sin(flail * 1.1) * 0.85;
          civ.headGroup.rotation.x = Math.sin(flail * 0.7) * 0.45;
        }

        civ.position.addScaledVector(civ.velocity, dt);
        const col = this.world.resolveHorizontalCollision(civ.position, 0.42);
        if (col.hitWall) {
          const wallSpd = Math.hypot(civ.velocity.x, civ.velocity.z);
          if (wallSpd > 8) {
            _tmpHitPos.copy(civ.position).setY(civ.position.y + 1.0);
            this.onGoreImpact?.(_tmpHitPos, col.wallNormal, 1.55, true);
            if (!civ.dead) {
              this.damageCivilian(civ, wallSpd * 3.8, col.wallNormal.clone().multiplyScalar(wallSpd * 0.4), true);
            }
          }
          civ.velocity.x *= -0.35;
          civ.velocity.z *= -0.35;
        }

        // Ground impact bounce & collapse pose
        if (civ.position.y <= groundY) {
          const downSpd = -civ.velocity.y;
          if (downSpd > 9) {
            _tmpHitPos.copy(civ.position).setY(groundY + 0.2);
            this.onGoreImpact?.(_tmpHitPos, new THREE.Vector3(0, 1, 0), 1.35, true);
            if (civ.thrownActive && !civ.dead) {
              civ.thrownActive = false;
              this.damageCivilian(civ, downSpd * 5.2, null, true);
            }
            civ.velocity.y = downSpd * (civ.dead ? 0.25 : 0.34);
            civ.velocity.x *= 0.68;
            civ.velocity.z *= 0.68;
            civ.position.y = groundY + 0.06;
          } else {
            civ.velocity.y = 0;
            civ.velocity.x *= Math.max(0, 1 - 9 * dt);
            civ.velocity.z *= Math.max(0, 1 - 9 * dt);
            civ.thrownActive = false;

            if (civ.dead) {
              civ.position.y = groundY + 0.16;
              civ.mesh.rotation.x = THREE.MathUtils.lerp(civ.mesh.rotation.x, civ.collapsePitch, 10 * dt);
              civ.mesh.rotation.z = THREE.MathUtils.lerp(civ.mesh.rotation.z, civ.collapseRoll, 10 * dt);
              // Limp splayed corpse pose
              civ.leftArm.rotation.set(-0.4, 0, -0.85);
              civ.rightArm.rotation.set(0.3, 0, 0.95);
              civ.leftLeg.rotation.set(0.18, 0, -0.22);
              civ.rightLeg.rotation.set(-0.24, 0, 0.18);
              civ.headGroup.rotation.x = 0.38;
              if (!civ.bloodPoolSpawned) {
                civ.bloodPoolSpawned = true;
                _tmpHitPos.copy(civ.position).setY(groundY + 0.1);
                this.onGoreImpact?.(_tmpHitPos, new THREE.Vector3(0, 1, 0), 1.0, true);
              }
            } else {
              civ.position.y = groundY;
              if (civ.crawlTimer > 0) {
                // Wounded Euphoria stagger / crouch before recovering!
                civ.crawlTimer -= dt;
                civ.mesh.rotation.x = THREE.MathUtils.lerp(civ.mesh.rotation.x, 0.45, 8 * dt);
                civ.mesh.rotation.z = THREE.MathUtils.lerp(civ.mesh.rotation.z, Math.sin(elapsed * 8) * 0.15, 8 * dt);
                civ.leftArm.rotation.x = -0.8 + Math.sin(elapsed * 9) * 0.3;
                civ.rightArm.rotation.x = -0.9;
                civ.leftLeg.rotation.x = -0.35;
                civ.rightLeg.rotation.x = 0.2;
              } else {
                civ.euphoriaTimer -= dt;
                civ.mesh.rotation.x = THREE.MathUtils.lerp(civ.mesh.rotation.x, 0, 9 * dt);
                civ.mesh.rotation.z = THREE.MathUtils.lerp(civ.mesh.rotation.z, 0, 9 * dt);
                if (civ.euphoriaTimer <= 0 && civ.velocity.lengthSq() < 1.2) {
                  civ.ragdollActive = false;
                  civ.state = 'flee';
                  civ.mesh.rotation.x = 0;
                  civ.mesh.rotation.z = 0;
                  civ.headGroup.rotation.set(0, 0, 0);
                  civ.leftArm.rotation.set(0, 0, 0);
                  civ.rightArm.rotation.set(0, 0, 0);
                }
              }
            }
          }
        }

        civ.mesh.position.copy(civ.position);
        continue;
      }

      if (civ.rescuedTimer > 0) {
        civ.rescuedTimer -= dt;
        civ.state = 'cheer';
        civ.mesh.position.y = Math.abs(Math.sin(elapsed * 8)) * 0.25;
        civ.leftArm.rotation.x = -2.4 + Math.sin(elapsed * 12) * 0.25;
        civ.rightArm.rotation.x = -2.4 - Math.sin(elapsed * 12) * 0.25;
        civ.leftLeg.rotation.x = 0;
        civ.rightLeg.rotation.x = 0;
        continue;
      }

      const dHero = civ.position.distanceTo(playerPos);
      if (civ.needsRescue) {
        civ.state = 'cower';
        civ.mesh.rotation.y = Math.sin(elapsed * 3) * 0.25;
        civ.leftArm.rotation.x = -1.6;
        civ.rightArm.rotation.x = -1.6;
        civ.leftLeg.rotation.x = -0.35;
        civ.rightLeg.rotation.x = -0.35;
        continue;
      }

      if (civ.state !== 'flee' && dHero < 11 && reputation >= 200) {
        civ.state = 'cheer';
        civ.mesh.lookAt(playerPos.x, civ.position.y, playerPos.z);
        civ.mesh.position.y = Math.abs(Math.sin(elapsed * 7)) * 0.16;
        civ.leftArm.rotation.x = -2.5 + Math.sin(elapsed * 11) * 0.3;
        civ.rightArm.rotation.x = -2.5 - Math.sin(elapsed * 11) * 0.3;
        civ.leftLeg.rotation.x = 0;
        civ.rightLeg.rotation.x = 0;
      } else {
        const isFlee = civ.state === 'flee';
        const moveSpd = isFlee ? 5.6 : 2.3;
        const groundY = this.world.getGroundHeightAt(civ.position.x, civ.position.z, civ.position.y);
        civ.position.y = THREE.MathUtils.lerp(civ.position.y, groundY, 10 * dt);
        _tmpCivDir.subVectors(civ.targetPos, civ.position);
        _tmpCivDir.y = 0;
        if (_tmpCivDir.length() < 1.2) {
          if (isFlee && dHero > 24) civ.state = 'walk';
          civ.targetPos.set(
            THREE.MathUtils.clamp(civ.position.x + (Math.random() - 0.5) * 34, civ.roamMinX, civ.roamMaxX),
            0,
            THREE.MathUtils.clamp(civ.position.z + (Math.random() - 0.5) * 34, civ.roamMinZ, civ.roamMaxZ),
          );
        } else {
          _tmpCivDir.normalize();
          civ.position.addScaledVector(_tmpCivDir, moveSpd * dt);
          this.world.resolveHorizontalCollision(civ.position, 0.45);
          civ.mesh.position.copy(civ.position);
          civ.mesh.rotation.y = Math.atan2(_tmpCivDir.x, _tmpCivDir.z);

          // Articulated walking / fleeing stride
          civ.walkPhase += dt * (isFlee ? 14.5 : 7.5);
          const swing = Math.sin(civ.walkPhase) * (isFlee ? 0.85 : 0.55);
          civ.leftLeg.rotation.x = swing;
          civ.rightLeg.rotation.x = -swing;
          civ.leftArm.rotation.x = isFlee ? -2.2 + swing * 0.5 : -swing * 0.65;
          civ.rightArm.rotation.x = isFlee ? -2.2 - swing * 0.5 : swing * 0.65;
        }
      }
    }
  }

  private fireEnemyProjectile(e: EnemyUnit, playerPos: THREE.Vector3): void {
    const start = e.position.clone().add(new THREE.Vector3(0, e.height * 0.65, 0));
    const target = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0));
    const dir = target.sub(start).normalize();

    const shots = e.kind === 'boss' && e.enraged ? 3 : 1;
    for (let i = 0; i < shots; i++) {
      const spreadDir = dir.clone();
      if (shots > 1) {
        spreadDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - 1) * 0.14);
      }
      const mesh = new THREE.Mesh(this.projGeo, e.kind === 'boss' ? this.bossProjMat : this.projMat);
      mesh.position.copy(start);
      if (e.kind === 'boss') mesh.scale.setScalar(1.8);
      this.group.add(mesh);

      this.projectiles.push({
        mesh,
        position: start.clone(),
        velocity: spreadDir.multiplyScalar(e.kind === 'boss' ? 38 : 28),
        damage: e.kind === 'boss' ? 18 : 8,
        life: 3.2,
        fromBoss: e.kind === 'boss',
      });
    }
  }
}
