import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader';
import type { MaterialLibrary } from './MaterialLibrary';
import { AnimationStateMachine, type RigJoints } from './AnimationSystem';
import type { PrismWorld, WorldProp } from './World';
import type { CivilianNPC, EnemyAIManager, EnemyUnit } from './EnemyAI';
import type { CombatLasersAndStrength } from './CombatLasersAndStrength';
import type { EconomyAndShop } from './EconomyAndShop';
import type { AudioSynth } from './AudioSynth';
import type { CameraMode, TouchInputState } from './types';

const _heroMid = new THREE.Vector3();

export class PlayerController {
  public heroRoot = new THREE.Group();
  public rigJoints: RigJoints | null = null;
  public customGlbRoot: THREE.Group | null = null;
  public visorNode: THREE.Object3D | null = null;
  public anim = new AnimationStateMachine();

  public position = new THREE.Vector3(0, 0, 8);
  public velocity = new THREE.Vector3(0, 0, 0);
  public yaw = Math.PI; // facing -Z toward Times Pride Plaza
  public camYaw = Math.PI;
  public camPitch = 0.24;
  public cameraMode: CameraMode = 'standard';

  // Vitals & Resources
  public hp = 250;
  public maxHp = 250;
  public energy = 150;
  public maxEnergy = 150;
  public apexMeter = 35;
  public overdriveActive = false;
  public overdriveTimer = 0;

  // State Flags
  public isGrounded = true;
  public isFlying = false;
  public isSupersonic = false;
  public isAiming = false;
  public isFiringLaser = false;
  public isSprinting = false;
  public comboCount = 0;
  private comboResetTimer = 0;
  private diveSlamActive = false;
  private coyoteTimer = 0;
  private lastSpaceTapTime = -10;

  // Cooldowns (Super Strength Shockwave Smash & Dodge)
  public cooldowns = { megaPunch: 0, dodge: 0 };
  public maxCooldowns = { megaPunch: 3.2, dodge: 1.4 };

  // Rescue / Carry People
  public carriedCivilian: CivilianNPC | null = null;
  public lockTarget: EnemyUnit | null = null;
  private emoteIndex = 0;
  private statusBanner: string | null = null;
  private statusTimer = 0;
  private contactShadow: THREE.Mesh;
  private sonicCone: THREE.Mesh;

  // Input tracking
  public heldKeys = new Set<string>();
  public mouseButtons = { left: false, right: false };

  constructor(
    private scene: THREE.Scene,
    private assets: AssetLoader,
    private mats: MaterialLibrary,
    private world: PrismWorld,
    private enemies: EnemyAIManager,
    private combat: CombatLasersAndStrength,
    private economy: EconomyAndShop,
    private audio: AudioSynth,
  ) {
    this.heroRoot.position.copy(this.position);
    this.scene.add(this.heroRoot);

    const shadowGeo = new THREE.CircleGeometry(0.62, 18);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.scene.add(this.contactShadow);

    const coneGeo = new THREE.ConeGeometry(1.15, 2.2, 20, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    this.sonicCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: 0xa5f3fc,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.sonicCone.position.set(0, 1.15, 0.85);
    this.sonicCone.visible = false;
    this.heroRoot.add(this.sonicCone);

    this.rebuildHeroModel();
    this.syncMaxStats();
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
  }

  public syncMaxStats(): void {
    this.maxHp = 250 + (this.economy.upgrades.armorLevel - 1) * 45;
    this.maxEnergy = 150 + (this.economy.upgrades.reactorLevel - 1) * 30;
    this.hp = Math.min(this.hp, this.maxHp);
    this.energy = Math.min(this.energy, this.maxEnergy);
    const cdr = Math.max(0.55, 1 - (this.economy.upgrades.powersLevel - 1) * 0.07);
    this.maxCooldowns = {
      megaPunch: 3.2 * cdr,
      dodge: 1.4,
    };
  }

  public rebuildHeroModel(): void {
    if (this.rigJoints) {
      this.heroRoot.remove(this.rigJoints.root);
      this.rigJoints = null;
    }
    if (this.customGlbRoot) {
      this.heroRoot.remove(this.customGlbRoot);
      this.customGlbRoot = null;
    }
    this.visorNode = null;

    const custom = this.assets.cloneCustomInstance('hero');
    if (custom) {
      this.customGlbRoot = custom.scene;
      this.visorNode = custom.visorNode;
      this.heroRoot.add(this.customGlbRoot);
      const mapped = this.anim.bindGLTFClips(this.customGlbRoot, custom.animations);
      this.assets.updateSlotClipStats('hero', custom.animations.length, mapped);
    } else {
      this.rigJoints = this.assets.buildProceduralHeroRig(this.mats);
      this.visorNode = this.rigJoints.visor;
      this.heroRoot.add(this.rigJoints.root);
      this.anim.bindGLTFClips(this.rigJoints.root, []);
      this.assets.updateSlotClipStats('hero', 0, 0);
    }
    this.anim.setState('idle_heroic', true);
  }

  public setBanner(text: string, duration = 2.6): void {
    this.statusBanner = text;
    this.statusTimer = duration;
  }

  public getStatusBanner(): string | null {
    return this.statusTimer > 0 ? this.statusBanner : null;
  }

  public cycleCameraMode(): void {
    this.cameraMode =
      this.cameraMode === 'standard' ? 'close' : this.cameraMode === 'close' ? 'wide' : 'standard';
    const label =
      this.cameraMode === 'close'
        ? 'Close Character View'
        : this.cameraMode === 'wide'
          ? 'Wide City View'
          : 'Standard Hero View';
    this.setBanner(`Camera: ${label}`, 1.6);
  }

  public toggleFlight(): void {
    this.isFlying = !this.isFlying;
    if (this.isFlying) {
      this.isGrounded = false;
      this.velocity.y = Math.max(this.velocity.y, 10);
      this.anim.setState('fly_ascend_vertical', true);
      this.audio.playWhoosh(true);
      this.setBanner('Flight Engaged — Drag screen to fly Up / Down / Left / Right', 2.4);
    } else {
      this.anim.setState('fall_loop', true);
    }
  }

  public resetForNewRun(): void {
    if (this.carriedCivilian) {
      this.carriedCivilian.carried = false;
      this.carriedCivilian.mesh.rotation.set(0, 0, 0);
      this.carriedCivilian.position.y = 0;
      this.carriedCivilian.mesh.position.copy(this.carriedCivilian.position);
      this.carriedCivilian = null;
    }
    this.combat.releaseHeldObjects();
    this.lockTarget = null;
    this.isFiringLaser = false;
    this.isAiming = false;
    this.audio.setLaserActive(false, false);
    this.audio.setFlightWind(0);

    this.position.set(0, 0, 8);
    this.velocity.set(0, 0, 0);
    this.yaw = Math.PI;
    this.camYaw = Math.PI;
    this.camPitch = 0.24;
    this.isFlying = false;
    this.isSupersonic = false;
    this.isGrounded = true;
    this.diveSlamActive = false;
    this.overdriveActive = false;
    this.overdriveTimer = 0;
    this.syncMaxStats();
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.anim.setState('revive_surge', true);
  }

  public handleKeyDown(
    code: string,
    nowSec: number,
    camera: THREE.Camera,
    callbacks: {
      onEnemyDefeated: (e: EnemyUnit) => void;
      onHitStop: () => void;
      onHeavyShake: () => void;
    },
  ): void {
    const firstPress = !this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (!firstPress) return;

    if (code === 'Space') {
      if (nowSec - this.lastSpaceTapTime < 0.32) {
        this.lastSpaceTapTime = -10;
        this.toggleFlight();
      } else {
        this.lastSpaceTapTime = nowSec;
        if (!this.isFlying && (this.isGrounded || this.coyoteTimer > 0)) {
          this.isGrounded = false;
          this.coyoteTimer = 0;
          this.velocity.y = 14.5;
          this.anim.setState('jump_launch', true);
          this.audio.playWhoosh(false);
        }
      }
    } else if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyC') {
      if (!this.isGrounded && this.position.y > 2.6 && !this.isFlying) {
        // Seismic Crater Dive-Bomb!
        this.diveSlamActive = true;
        this.velocity.y = -46;
        this.anim.setState('fly_nose_dive', true);
        this.audio.playWhoosh(true);
      }
    } else if (code === 'KeyE') {
      this.triggerStrengthGrabOrThrow(camera, callbacks);
    } else if (code === 'Digit2' || code === 'KeyK') {
      this.triggerSuperStrengthSmash(callbacks.onEnemyDefeated, callbacks.onHeavyShake);
    } else if (code === 'KeyV') {
      this.cycleCameraMode();
    } else if (code === 'KeyQ') {
      this.triggerDodge();
    } else if (code === 'KeyF') {
      this.triggerInteract(callbacks.onEnemyDefeated);
    } else if (code === 'KeyR' || code === 'KeyX') {
      this.triggerOverdrive();
    } else if (code === 'Tab') {
      this.toggleLockOn();
    } else if (code === 'KeyG') {
      const emotes = ['emote_cape_flourish', 'emote_arms_crossed', 'emote_victory_fist', 'emote_taunt_beckon'];
      this.anim.setState(emotes[this.emoteIndex % emotes.length], true);
      this.emoteIndex++;
    }
  }

  public handleKeyUp(code: string): void {
    this.heldKeys.delete(code);
  }

  public triggerPrimaryAttack(
    camera: THREE.Camera,
    callbacks: { onEnemyDefeated: (e: EnemyUnit) => void; onHitStop: () => void },
  ): void {
    if (this.combat.heldProp || this.combat.heldEnemy || this.combat.heldCivilian) {
      const wasProp = Boolean(this.combat.heldProp);
      this.combat.throwHeldObject(this.position, camera, this.getLockPos(), this.economy.upgrades);
      this.anim.setState(wasProp ? 'grab_vehicle_hurl' : 'grab_enemy_throw', true);
      return;
    }

    if (this.isAiming) return; // Right-click + Left-click fires lasers instead

    this.comboCount = (this.comboCount % 4) + 1;
    this.comboResetTimer = 1.1;

    const anims = this.isFlying || !this.isGrounded
      ? ['air_combo_1', 'air_combo_2', 'kick_roundhouse', 'air_meteor_strike']
      : ['punch_jab_l', 'punch_cross_r', 'kick_roundhouse', 'uppercut_launch'];
    this.anim.setState(anims[this.comboCount - 1], true);

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    const hit = this.combat.performMeleeStrike(
      this.comboCount,
      this.position,
      forward,
      this.isSprinting,
      this.overdriveActive,
      this.economy.upgrades,
      callbacks.onEnemyDefeated,
      callbacks.onHitStop,
    );
    if (hit) {
      this.gainApex(6);
    }
  }

  public triggerSuperStrengthSmash(
    onEnemyDefeated: (e: EnemyUnit) => void,
    onHeavyShake: () => void,
  ): void {
    if (this.cooldowns.megaPunch > 0 || this.energy < 16) return;
    this.energy -= 16;
    this.cooldowns.megaPunch = this.maxCooldowns.megaPunch;
    this.anim.setState(this.isFlying ? 'air_meteor_strike' : 'ground_pound_slam', true);
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    this.combat.performSuperStrengthSmash(
      this.position,
      fwd,
      this.overdriveActive,
      this.economy.upgrades,
      onEnemyDefeated,
      onHeavyShake,
    );
    this.gainApex(10);
  }

  public triggerStrengthGrabOrThrow(
    camera: THREE.Camera,
    _callbacks?: { onEnemyDefeated: (e: EnemyUnit) => void },
  ): void {
    const res = this.combat.tryGrabOrThrow(this.position, camera, this.getLockPos(), this.economy.upgrades);
    if (res === 'grabbed_prop') {
      this.anim.setState('grab_vehicle_lift', true);
      this.setBanner(`Lifting ${this.combat.heldProp?.name || 'Object'} — Attack or [E] to Hurl`, 2.2);
    } else if (res === 'grabbed_enemy') {
      this.anim.setState('grab_enemy_hold', true);
      this.setBanner('Enemy Grabbed — Attack or [E] to Throw', 2.0);
    } else if (res === 'grabbed_civilian') {
      this.anim.setState('grab_enemy_hold', true);
      this.setBanner('Citizen Grabbed — Attack or [E] to Hurl', 2.0);
    } else if (res === 'thrown') {
      this.anim.setState('grab_vehicle_hurl', true);
    }
  }

  public triggerDodge(): void {
    if (this.cooldowns.dodge > 0) return;
    this.cooldowns.dodge = this.maxCooldowns.dodge;
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    this.velocity.x = fwd.x * (this.isFlying ? 42 : 24);
    this.velocity.z = fwd.z * (this.isFlying ? 42 : 24);
    this.anim.setState(this.isFlying ? 'air_dash_fwd' : 'dodge_roll_fwd', true);
    this.audio.playWhoosh(false);
  }

  public triggerOverdrive(): void {
    if (this.overdriveActive) return;
    if (this.apexMeter < 100) {
      this.setBanner(`Pride Surge at ${Math.floor(this.apexMeter)}% — Need 100% for Overdrive`, 1.8);
      return;
    }
    this.apexMeter = 0;
    this.overdriveActive = true;
    this.overdriveTimer = 14.0;
    this.energy = this.maxEnergy;
    this.hp = Math.min(this.maxHp, this.hp + 60);
    this.anim.setState('ultimate_apex_overdrive_start', true);
    this.audio.playOverdrive();
    this.setBanner('PRIDE OVERDRIVE ENGAGED — TRIPLE-BEAM UNLOCKED', 3.0);
  }

  public toggleLockOn(): void {
    if (this.lockTarget && !this.lockTarget.dead) {
      this.lockTarget = null;
      return;
    }
    let best: EnemyUnit | null = null;
    let bestD = 75;
    for (const e of this.enemies.enemies) {
      if (e.dead || e.heldByPlayer) continue;
      const d = e.position.distanceTo(this.position);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    this.lockTarget = best;
  }

  private getNearestCarriableCivilian(): CivilianNPC | null {
    let best: CivilianNPC | null = null;
    let bestDist = 4.8;
    for (const civ of this.enemies.civilians) {
      if (civ.carried || civ.dead || civ.heldByPlayer || civ.ragdollActive) continue;
      const d = civ.position.distanceTo(this.position);
      if (d < bestDist) {
        if (!best || (civ.needsRescue && !best.needsRescue) || d < bestDist) {
          bestDist = d;
          best = civ;
        }
      }
    }
    return best;
  }

  public triggerInteract(onEnemyDefeated?: (e: EnemyUnit) => void): void {
    // 1. If carrying a person, set them down at Med-Pad (full rescue reward) or safely anywhere on the ground/roof!
    if (this.carriedCivilian) {
      const civ = this.carriedCivilian;
      this.carriedCivilian = null;
      civ.carried = false;
      civ.mesh.rotation.set(0, this.yaw, 0);

      const atMedPad = this.position.distanceTo(this.world.medPadPosition) < 9.5;
      const dropY = this.world.getGroundHeightAt(this.position.x, this.position.z, this.position.y + 0.5);
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      civ.position.set(this.position.x + fwd.x * 1.3, dropY, this.position.z + fwd.z * 1.3);
      civ.mesh.position.copy(civ.position);
      this.anim.setState('civilian_rescue_setdown', true);

      if (atMedPad || civ.needsRescue) {
        civ.needsRescue = false;
        civ.rescuedTimer = 6;
        this.economy.addCoins(atMedPad ? 110 : 60);
        this.economy.addReputation(atMedPad ? 150 : 80);
        const res = atMedPad ? this.economy.recordEvent('civilian_rescued', 1) : { completedMission: null };
        this.audio.playUpgrade();
        this.setBanner(
          res.completedMission
            ? `MISSION COMPLETE: ${res.completedMission.title} (+${res.completedMission.rewardCoins}c · +${res.completedMission.rewardRep} Rep)!`
            : atMedPad
              ? 'Citizen Rescued at Med-Pad! +110 Coins · +150 Rep'
              : 'Citizen Carried to Safety! +60 Coins · +80 Rep',
          3.0,
        );
      } else {
        civ.rescuedTimer = 3.5;
        this.economy.addCoins(30);
        this.economy.addReputation(35);
        this.audio.playCoin();
        this.setBanner('Citizen Set Down Safely! +30 Coins · +35 Rep', 2.0);
      }
      return;
    }

    // 2. Check nearby person to pick up & carry!
    const nearestCiv = this.getNearestCarriableCivilian();
    if (nearestCiv) {
      this.carriedCivilian = nearestCiv;
      nearestCiv.carried = true;
      this.anim.setState('civilian_carry_walk', true);
      this.setBanner(
        nearestCiv.needsRescue
          ? 'Carrying Citizen — Bring to green Med-Pad or press [F] / DROP!'
          : 'Carrying Citizen — Fly anywhere or press [F] / DROP to set down!',
        3.0,
      );
      return;
    }

    // 3. Check interactable chests / terminals / medpad
    for (const node of this.world.interactables) {
      if (node.used && node.kind !== 'medpad') continue;
      if (node.position.distanceTo(this.position) < 4.8) {
        if (node.kind === 'medpad') {
          this.hp = this.maxHp;
          this.energy = this.maxEnergy;
          this.audio.playUpgrade();
          this.setBanner('Times Pride Med-Pad: Health & Energy Restored!', 2.0);
          return;
        }
        if (node.kind === 'chest') {
          node.used = true;
          node.cooldown = 30;
          this.anim.setState('chest_open_kick', true);
          this.economy.addCoins(120);
          this.audio.playCoin();
          this.setBanner('Supply Chest Opened! +120 Coins', 2.4);
          return;
        }
        if (node.kind === 'terminal') {
          node.used = true;
          node.cooldown = 25;
          this.anim.setState('terminal_hack_type', true);
          this.economy.addCoins(150);
          this.economy.addReputation(100);
          const res = this.economy.recordEvent('dock_action', 2);
          this.audio.playUpgrade();
          this.setBanner(
            res.completedMission
              ? `MISSION COMPLETE: ${res.completedMission.title} (+${res.completedMission.rewardCoins}c · +${res.completedMission.rewardRep} Rep)!`
              : 'Security Terminal Hacked! +150 Coins · +100 Rep',
            3.0,
          );
          if (onEnemyDefeated) void onEnemyDefeated;
          return;
        }
      }
    }
  }

  public canCarryNearbyPerson(): boolean {
    return Boolean(!this.carriedCivilian && this.getNearestCarriableCivilian());
  }

  public getActionPrompt(): string | null {
    if (this.carriedCivilian) {
      if (this.position.distanceTo(this.world.medPadPosition) < 9.5) {
        return '[F] Set Down Citizen at Med-Pad';
      }
      return '[F] Drop Citizen Safely (or fly to green Med-Pad)';
    }
    const nearCiv = this.getNearestCarriableCivilian();
    if (nearCiv) {
      return nearCiv.needsRescue ? '[F] Rescue & Carry Citizen' : '[F] Carry Citizen';
    }
    for (const node of this.world.interactables) {
      if ((!node.used || node.kind === 'medpad') && node.position.distanceTo(this.position) < 4.8) {
        return node.label;
      }
    }
    for (const p of this.world.props) {
      if (!p.exploded && !p.heldByPlayer && Math.hypot(p.body.position.x - this.position.x, p.body.position.z - this.position.z) < 5.5) {
        return `[E] Lift ${p.name}`;
      }
    }
    return null;
  }

  public gainApex(amount: number): void {
    if (this.overdriveActive) return;
    this.apexMeter = Math.min(100, this.apexMeter + amount);
  }

  public takeDamage(amount: number): boolean {
    const dmgReduction = 1 - Math.min(0.45, (this.economy.upgrades.armorLevel - 1) * 0.08);
    this.hp = Math.max(0, this.hp - amount * dmgReduction);
    if (!this.anim.isOneShotPlaying() && !this.isFiringLaser) {
      this.anim.setState('hit_flinch_front', true);
    }
    return this.hp <= 0;
  }

  private getLockPos(): THREE.Vector3 | null {
    if (!this.lockTarget || this.lockTarget.dead) {
      this.lockTarget = null;
      return null;
    }
    return this.lockTarget.position.clone().add(new THREE.Vector3(0, this.lockTarget.height * 0.55, 0));
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    touchInput: TouchInputState,
    callbacks: {
      onEnemyDefeated: (e: EnemyUnit) => void;
      onVehicleExploded: (prop: WorldProp) => void;
      onHeavyShake: () => void;
    },
  ): void {
    this.cooldowns.megaPunch = Math.max(0, this.cooldowns.megaPunch - dt);
    this.cooldowns.dodge = Math.max(0, this.cooldowns.dodge - dt);
    if (this.statusTimer > 0) this.statusTimer -= dt;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboCount = 0;
    }

    if (this.overdriveActive) {
      this.overdriveTimer -= dt;
      if (this.overdriveTimer <= 0) {
        this.overdriveActive = false;
      }
    }

    // Energy regeneration
    const regenRate = (14 + (this.economy.upgrades.reactorLevel - 1) * 4) * (this.overdriveActive ? 2.5 : 1);
    if (!this.isFiringLaser) {
      this.energy = Math.min(this.maxEnergy, this.energy + regenRate * dt);
    }

    // Read movement input
    let inX = touchInput.moveX;
    let inZ = touchInput.moveY;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inX += 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inZ += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inZ -= 1;

    const inputLen = Math.hypot(inX, inZ);
    if (inputLen > 1) {
      inX /= inputLen;
      inZ /= inputLen;
    }

    this.isSprinting = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || touchInput.sprint;
    this.isAiming = this.mouseButtons.right;

    // Laser Firing Check: Hold [1] OR [Right-Click + Left-Click] OR Touch Laser button
    const wantsLaser =
      this.heldKeys.has('Digit1') ||
      (this.mouseButtons.right && this.mouseButtons.left) ||
      touchInput.firingLaser;

    if (wantsLaser && (this.overdriveActive || this.energy > 2)) {
      this.isFiringLaser = true;
      if (!this.overdriveActive) {
        this.energy = Math.max(0, this.energy - 18 * dt);
      }
    } else {
      this.isFiringLaser = false;
    }
    this.audio.setLaserActive(this.isFiringLaser, this.overdriveActive);

    // Camera-relative movement direction
    const camFwd = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    const camRight = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();
    const moveDir = new THREE.Vector3()
      .addScaledVector(camFwd, inZ)
      .addScaledVector(camRight, inX);

    const hasMove = moveDir.lengthSq() > 0.01;
    if (hasMove) moveDir.normalize();

    let bankAngle = 0;

    if (this.isFlying) {
      const flySpeed = (this.isSprinting ? 46 : 24) * (this.overdriveActive ? 1.25 : 1);
      this.isSupersonic = this.isSprinting && hasMove;

      const targetVx = moveDir.x * flySpeed;
      const targetVz = moveDir.z * flySpeed;
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, targetVx, 7, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, targetVz, 7, dt);

      // Flight Up/Down: Space / Ctrl / C / Screen UP-DN buttons + Camera-pitch steering (look up/down on screen while moving to fly up/down!)
      let targetVy = touchInput.flyVert * 22;
      if (this.heldKeys.has('Space')) targetVy += 20;
      if (this.heldKeys.has('ControlLeft') || this.heldKeys.has('ControlRight') || this.heldKeys.has('KeyC')) targetVy -= 20;
      if (Math.abs(inZ) > 0.08) {
        // Screen look pitch (-camPitch because positive camPitch looks down from above hero)
        targetVy += Math.sin(-this.camPitch + 0.16) * flySpeed * 0.92 * inZ;
      }
      this.velocity.y = THREE.MathUtils.damp(this.velocity.y, targetVy, 6.5, dt);

      if (this.isFiringLaser || this.isAiming) {
        this.yaw = this.lerpAngle(this.yaw, this.camYaw + Math.PI, 14 * dt);
      } else if (hasMove) {
        const targetYaw = Math.atan2(moveDir.x, moveDir.z);
        bankAngle = THREE.MathUtils.clamp(this.angleDiff(targetYaw, this.yaw) * 1.4, -0.55, 0.55);
        this.yaw = this.lerpAngle(this.yaw, targetYaw, 10 * dt);
      }
      this.audio.setFlightWind(this.isSupersonic ? 1.0 : hasMove ? 0.45 : 0.15);
    } else {
      this.isSupersonic = false;
      this.audio.setFlightWind(0);
      const groundSpeed = (this.isSprinting ? 17.5 : 8.5) * (this.overdriveActive ? 1.2 : 1);
      const targetVx = moveDir.x * groundSpeed;
      const targetVz = moveDir.z * groundSpeed;
      const accel = this.isGrounded ? 14 : 6;
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, targetVx, accel, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, targetVz, accel, dt);

      if (!this.isGrounded) {
        this.velocity.y -= 32 * dt;
      }

      if (this.isFiringLaser || this.isAiming) {
        this.yaw = this.lerpAngle(this.yaw, this.camYaw + Math.PI, 16 * dt);
      } else if (hasMove) {
        const targetYaw = Math.atan2(moveDir.x, moveDir.z);
        bankAngle = THREE.MathUtils.clamp(this.angleDiff(targetYaw, this.yaw) * 0.9, -0.35, 0.35);
        this.yaw = this.lerpAngle(this.yaw, targetYaw, 13 * dt);
      }
    }

    // Integrate position & resolve skyscraper/ground collisions
    this.position.addScaledVector(this.velocity, dt);
    this.position.y = Math.min(185, this.position.y);

    const col = this.world.resolveHorizontalCollision(this.position, 0.55);
    const groundY = this.world.getGroundHeightAt(this.position.x, this.position.z, this.position.y);

    // Wall-run boost if sprinting & airborne against building wall!
    let isWallRunning = false;
    if (col.hitWall && !this.isGrounded && !this.isFlying && this.isSprinting && hasMove) {
      this.velocity.y = Math.max(this.velocity.y, 6.5);
      isWallRunning = true;
    }

    if (this.position.y <= groundY) {
      const impactSpeed = -this.velocity.y;
      this.position.y = groundY;
      this.velocity.y = 0;

      if (!this.isGrounded) {
        this.isGrounded = true;
        this.isFlying = false;
        if (this.diveSlamActive || impactSpeed > 26) {
          this.diveSlamActive = false;
          this.anim.setState('land_superhero_crater', true);
          this.combat.performSeismicCraterSlam(
            this.position,
            this.economy.upgrades,
            callbacks.onEnemyDefeated,
            callbacks.onHeavyShake,
          );
          this.gainApex(12);
        } else if (impactSpeed > 13) {
          this.anim.setState('land_heavy_roll', true);
          this.audio.playImpact(0.65);
        } else {
          this.anim.setState('land_soft', true);
        }
      }
      this.coyoteTimer = 0.14;
    } else {
      if (this.isGrounded) {
        this.isGrounded = false;
      }
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (this.isFlying && this.position.y < 1.2) {
        this.position.y = 1.2;
      }
    }

    // Update Hero Transform, Contact Shadow & Supersonic Shock-Cone
    this.heroRoot.position.copy(this.position);
    this.heroRoot.rotation.y = this.yaw;
    this.sonicCone.visible = this.isSupersonic;
    if (this.isSupersonic) {
      const pulse = 0.94 + Math.sin(elapsed * 28) * 0.08;
      this.sonicCone.scale.set(pulse, pulse, 1.15);
    }

    this.contactShadow.position.set(this.position.x, groundY + 0.04, this.position.z);
    const heightAbove = Math.max(0, this.position.y - groundY);
    this.contactShadow.visible = heightAbove < 12;
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.05, 0.42 - heightAbove * 0.035);

    // Update Held Object / Carried Person (cradled cleanly across K Man's arms)
    this.combat.updateHeldObject(this.position, this.yaw);
    if (this.carriedCivilian) {
      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      this.carriedCivilian.position.set(
        this.position.x + fwdX * 0.48,
        this.position.y + 1.05,
        this.position.z + fwdZ * 0.48,
      );
      this.carriedCivilian.mesh.position.copy(this.carriedCivilian.position);
      this.carriedCivilian.mesh.rotation.set(0, this.yaw + Math.PI / 2, Math.PI * 0.42);
    }

    // Magnetic Apex Coin Collection
    const magnetRange = this.isFlying ? 8.5 : 5.5;
    _heroMid.set(this.position.x, this.position.y + 1.05, this.position.z);
    for (const coin of this.world.coins) {
      if (coin.collected) continue;
      const d = coin.mesh.position.distanceTo(_heroMid);
      if (d < magnetRange) {
        coin.mesh.position.lerp(_heroMid, Math.min(1, dt * 12));
        if (d < 1.5) {
          coin.collected = true;
          coin.mesh.visible = false;
          if (coin.respawnTimer >= 0) coin.respawnTimer = 28;
          this.economy.addCoins(coin.value);
          this.gainApex(4);
          this.audio.playCoin();
          const res = this.economy.recordEvent('coin_collected', 1);
          if (res.completedMission) {
            this.audio.playUpgrade();
            this.setBanner(
              `MISSION COMPLETE: ${res.completedMission.title} (+${res.completedMission.rewardCoins}c · +${res.completedMission.rewardRep} Rep)!`,
              3.2,
            );
          }
        }
      }
    }

    // Select Active Animation State out of 108!
    this.selectLocomotionState(hasMove, isWallRunning);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.anim.update(dt, this.rigJoints, {
      bankAngle,
      aimPitch: this.camPitch,
      upperBodyLaser: this.isFiringLaser,
      holdingHeavy: Boolean(this.combat.heldProp || this.combat.heldEnemy || this.combat.heldCivilian),
      carryingPerson: Boolean(this.carriedCivilian),
      speedNorm: Math.min(1, horizSpeed / 20),
    });

    // Update Dual/Triple Thermal Laser Beams from actual eye/visor positions!
    this.heroRoot.updateMatrixWorld(true);
    const visorWorld = new THREE.Vector3(this.position.x, this.position.y + 1.65, this.position.z);
    if (this.visorNode) {
      this.visorNode.getWorldPosition(visorWorld);
    }
    const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const eyeL = visorWorld.clone().addScaledVector(rightVec, -0.06);
    const eyeR = visorWorld.clone().addScaledVector(rightVec, 0.06);
    const chestPos = this.position.clone().add(new THREE.Vector3(0, 1.25, 0));

    this.combat.updateLaserBeams(
      this.isFiringLaser,
      this.overdriveActive,
      dt,
      elapsed,
      eyeL,
      eyeR,
      chestPos,
      camera,
      this.getLockPos(),
      this.economy.upgrades,
      callbacks.onEnemyDefeated,
      callbacks.onVehicleExploded,
      () => this.gainApex(2.2 * dt),
    );
  }

  private selectLocomotionState(hasMove: boolean, isWallRunning: boolean): void {
    if (this.anim.isOneShotPlaying()) return;

    if (this.isFiringLaser) {
      if (this.overdriveActive) {
        this.anim.setState('ultimate_apex_beam');
      } else if (this.isFlying) {
        this.anim.setState('laser_eye_sweep_air');
      } else {
        this.anim.setState('thermal_beam_fire_loop');
      }
      return;
    }

    if (this.combat.heldProp) {
      this.anim.setState(hasMove && this.isGrounded ? 'vehicle_overhead_walk' : 'grab_vehicle_lift');
      return;
    }
    if (this.combat.heldEnemy || this.combat.heldCivilian) {
      this.anim.setState('grab_enemy_hold');
      return;
    }
    if (this.carriedCivilian) {
      if (this.isFlying) {
        this.anim.setState(hasMove ? 'carry_civilian_fly_cruise' : 'carry_civilian_hover');
      } else {
        this.anim.setState('civilian_carry_walk');
      }
      return;
    }

    if (this.isFlying) {
      if (this.velocity.y > 6 && !hasMove) {
        this.anim.setState('fly_ascend_vertical');
      } else if (this.velocity.y < -6 && !hasMove) {
        this.anim.setState('fly_nose_dive');
      } else if (this.isSupersonic) {
        this.anim.setState('fly_supersonic_boost');
      } else if (hasMove) {
        this.anim.setState('fly_cruise');
      } else {
        this.anim.setState(this.overdriveActive ? 'super_hover_arms_crossed' : 'hover_idle');
      }
      return;
    }

    if (!this.isGrounded) {
      if (isWallRunning) {
        this.anim.setState('wall_run_l');
      } else if (this.velocity.y < -16) {
        this.anim.setState('fall_fast');
      } else {
        this.anim.setState('fall_loop');
      }
      return;
    }

    if (hasMove) {
      this.anim.setState(this.isSprinting ? 'sprint_fwd' : 'jog_fwd');
    } else if (this.energy < 20) {
      this.anim.setState('idle_exhausted');
    } else if (this.lockTarget) {
      this.anim.setState('idle_combat');
    } else {
      this.anim.setState('idle_heroic');
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    const diff = this.angleDiff(b, a);
    return a + diff * Math.min(1, t);
  }

  private angleDiff(target: number, current: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }
}
