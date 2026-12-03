import * as THREE from 'three';

export interface AnimStateDef {
  id: string;
  index: number; // 1..108
  category: 'Locomotion & Flight' | 'Melee & Superpowers' | 'Traversal & World' | 'Reactions & NPC';
  loop: boolean;
  duration: number;
  keywords: string[];
}

const RAW_STATES: Array<{
  id: string;
  category: AnimStateDef['category'];
  loop: boolean;
  duration: number;
  keywords: string[];
}> = [
  // [01-28] Locomotion & Flight (28)
  { id: 'idle_neutral', category: 'Locomotion & Flight', loop: true, duration: 2.4, keywords: ['idle', 'stand', 'breath'] },
  { id: 'idle_heroic', category: 'Locomotion & Flight', loop: true, duration: 2.6, keywords: ['hero_idle', 'idle_hero', 'pose'] },
  { id: 'idle_combat', category: 'Locomotion & Flight', loop: true, duration: 1.6, keywords: ['combat_idle', 'fight_idle', 'ready'] },
  { id: 'idle_exhausted', category: 'Locomotion & Flight', loop: true, duration: 1.8, keywords: ['exhaust', 'tired', 'pant'] },
  { id: 'walk_fwd', category: 'Locomotion & Flight', loop: true, duration: 0.9, keywords: ['walk', 'walk_fwd', 'forward'] },
  { id: 'walk_bwd', category: 'Locomotion & Flight', loop: true, duration: 0.95, keywords: ['walk_back', 'bwd', 'backward'] },
  { id: 'walk_strafe_l', category: 'Locomotion & Flight', loop: true, duration: 0.9, keywords: ['strafe_l', 'walk_left'] },
  { id: 'walk_strafe_r', category: 'Locomotion & Flight', loop: true, duration: 0.9, keywords: ['strafe_r', 'walk_right'] },
  { id: 'jog_fwd', category: 'Locomotion & Flight', loop: true, duration: 0.72, keywords: ['jog', 'run'] },
  { id: 'sprint_fwd', category: 'Locomotion & Flight', loop: true, duration: 0.54, keywords: ['sprint', 'fast_run', 'dash_run'] },
  { id: 'sprint_turn_l', category: 'Locomotion & Flight', loop: true, duration: 0.55, keywords: ['turn_l', 'bank_l'] },
  { id: 'sprint_turn_r', category: 'Locomotion & Flight', loop: true, duration: 0.55, keywords: ['turn_r', 'bank_r'] },
  { id: 'jump_charge', category: 'Locomotion & Flight', loop: false, duration: 0.22, keywords: ['crouch', 'jump_prep'] },
  { id: 'jump_launch', category: 'Locomotion & Flight', loop: false, duration: 0.45, keywords: ['jump', 'leap'] },
  { id: 'fall_loop', category: 'Locomotion & Flight', loop: true, duration: 1.0, keywords: ['fall', 'air_idle'] },
  { id: 'fall_fast', category: 'Locomotion & Flight', loop: true, duration: 0.7, keywords: ['freefall', 'dive_fall'] },
  { id: 'land_soft', category: 'Locomotion & Flight', loop: false, duration: 0.3, keywords: ['land', 'touchdown'] },
  { id: 'land_heavy_roll', category: 'Locomotion & Flight', loop: false, duration: 0.48, keywords: ['roll', 'heavy_land'] },
  { id: 'land_superhero_crater', category: 'Locomotion & Flight', loop: false, duration: 0.75, keywords: ['slam', 'superhero_land', 'crater'] },
  { id: 'hover_idle', category: 'Locomotion & Flight', loop: true, duration: 2.0, keywords: ['hover', 'float', 'levitate'] },
  { id: 'hover_strafe_l', category: 'Locomotion & Flight', loop: true, duration: 1.2, keywords: ['hover_l', 'float_l'] },
  { id: 'hover_strafe_r', category: 'Locomotion & Flight', loop: true, duration: 1.2, keywords: ['hover_r', 'float_r'] },
  { id: 'fly_cruise', category: 'Locomotion & Flight', loop: true, duration: 1.0, keywords: ['fly', 'flight', 'glide'] },
  { id: 'fly_supersonic_boost', category: 'Locomotion & Flight', loop: true, duration: 0.6, keywords: ['boost', 'supersonic', 'fast_fly'] },
  { id: 'fly_bank_left', category: 'Locomotion & Flight', loop: true, duration: 0.8, keywords: ['fly_left', 'bank_left'] },
  { id: 'fly_bank_right', category: 'Locomotion & Flight', loop: true, duration: 0.8, keywords: ['fly_right', 'bank_right'] },
  { id: 'fly_ascend_vertical', category: 'Locomotion & Flight', loop: true, duration: 0.9, keywords: ['ascend', 'fly_up'] },
  { id: 'fly_nose_dive', category: 'Locomotion & Flight', loop: true, duration: 0.7, keywords: ['nosedive', 'fly_down'] },

  // [29-64] Melee & Superpowers (36)
  { id: 'punch_jab_l', category: 'Melee & Superpowers', loop: false, duration: 0.3, keywords: ['jab', 'punch_l', 'punch1', 'attack1'] },
  { id: 'punch_cross_r', category: 'Melee & Superpowers', loop: false, duration: 0.34, keywords: ['cross', 'punch_r', 'punch2', 'attack2'] },
  { id: 'kick_roundhouse', category: 'Melee & Superpowers', loop: false, duration: 0.42, keywords: ['kick', 'roundhouse', 'attack3'] },
  { id: 'uppercut_launch', category: 'Melee & Superpowers', loop: false, duration: 0.52, keywords: ['uppercut', 'heavy_punch', 'attack4'] },
  { id: 'ground_pound_slam', category: 'Melee & Superpowers', loop: false, duration: 0.6, keywords: ['pound', 'smash'] },
  { id: 'air_combo_1', category: 'Melee & Superpowers', loop: false, duration: 0.34, keywords: ['air_attack1', 'air_punch'] },
  { id: 'air_combo_2', category: 'Melee & Superpowers', loop: false, duration: 0.38, keywords: ['air_attack2', 'air_kick'] },
  { id: 'air_meteor_strike', category: 'Melee & Superpowers', loop: false, duration: 0.55, keywords: ['meteor', 'dive_kick'] },
  { id: 'thermal_beam_charge', category: 'Melee & Superpowers', loop: false, duration: 0.25, keywords: ['beam_charge', 'aim'] },
  { id: 'thermal_beam_fire_loop', category: 'Melee & Superpowers', loop: true, duration: 0.8, keywords: ['beam', 'laser', 'shoot'] },
  { id: 'thermal_beam_sweep', category: 'Melee & Superpowers', loop: true, duration: 1.0, keywords: ['sweep', 'beam_sweep'] },
  { id: 'freeze_ray_cast', category: 'Melee & Superpowers', loop: false, duration: 0.45, keywords: ['freeze', 'cast', 'ice'] },
  { id: 'freeze_ray_loop', category: 'Melee & Superpowers', loop: true, duration: 0.8, keywords: ['freeze_loop', 'spray'] },
  { id: 'freeze_nova_burst', category: 'Melee & Superpowers', loop: false, duration: 0.5, keywords: ['nova', 'burst'] },
  { id: 'fire_orb_charge', category: 'Melee & Superpowers', loop: false, duration: 0.28, keywords: ['charge', 'fire_prep'] },
  { id: 'fire_orb_throw', category: 'Melee & Superpowers', loop: false, duration: 0.45, keywords: ['fireball', 'throw_orb', 'spell'] },
  { id: 'fire_rain_barrage', category: 'Melee & Superpowers', loop: false, duration: 0.7, keywords: ['barrage', 'rain'] },
  { id: 'wind_slice_l', category: 'Melee & Superpowers', loop: false, duration: 0.38, keywords: ['slash_l', 'wind_l'] },
  { id: 'wind_slice_r', category: 'Melee & Superpowers', loop: false, duration: 0.38, keywords: ['slash_r', 'wind_r'] },
  { id: 'wind_tornado_push', category: 'Melee & Superpowers', loop: false, duration: 0.5, keywords: ['push', 'shockwave', 'force'] },
  { id: 'electric_dash', category: 'Melee & Superpowers', loop: false, duration: 0.35, keywords: ['dash', 'blitz'] },
  { id: 'kinetic_shield_up', category: 'Melee & Superpowers', loop: false, duration: 0.25, keywords: ['block_start', 'shield'] },
  { id: 'kinetic_shield_block', category: 'Melee & Superpowers', loop: true, duration: 1.0, keywords: ['block', 'guard'] },
  { id: 'kinetic_shield_parry', category: 'Melee & Superpowers', loop: false, duration: 0.35, keywords: ['parry', 'deflect'] },
  { id: 'grab_enemy_hold', category: 'Melee & Superpowers', loop: true, duration: 1.4, keywords: ['hold', 'carry_enemy'] },
  { id: 'grab_enemy_throw', category: 'Melee & Superpowers', loop: false, duration: 0.45, keywords: ['throw', 'hurl'] },
  { id: 'grab_vehicle_lift', category: 'Melee & Superpowers', loop: true, duration: 1.6, keywords: ['lift', 'carry_heavy', 'overhead'] },
  { id: 'grab_vehicle_hurl', category: 'Melee & Superpowers', loop: false, duration: 0.5, keywords: ['hurl_heavy', 'throw_car'] },
  { id: 'ultimate_apex_overdrive_start', category: 'Melee & Superpowers', loop: false, duration: 0.85, keywords: ['powerup', 'overdrive', 'transform'] },
  { id: 'ultimate_apex_beam', category: 'Melee & Superpowers', loop: true, duration: 0.8, keywords: ['unibeam', 'ultimate'] },
  { id: 'finisher_ground', category: 'Melee & Superpowers', loop: false, duration: 0.7, keywords: ['finisher', 'execute'] },
  { id: 'finisher_air', category: 'Melee & Superpowers', loop: false, duration: 0.7, keywords: ['air_finisher'] },
  { id: 'power_reload_recharge', category: 'Melee & Superpowers', loop: true, duration: 1.2, keywords: ['recharge', 'meditate'] },
  { id: 'out_of_energy_gasp', category: 'Melee & Superpowers', loop: false, duration: 0.6, keywords: ['gasp', 'no_energy'] },
  { id: 'clash_recoil', category: 'Melee & Superpowers', loop: false, duration: 0.45, keywords: ['recoil', 'clash'] },
  { id: 'guard_break', category: 'Melee & Superpowers', loop: false, duration: 0.55, keywords: ['guard_break', 'stagger'] },

  // [65-86] Traversal, Parkour & World Interactions (22)
  { id: 'dodge_roll_fwd', category: 'Traversal & World', loop: false, duration: 0.42, keywords: ['dodge', 'roll_fwd'] },
  { id: 'dodge_roll_bwd', category: 'Traversal & World', loop: false, duration: 0.42, keywords: ['roll_bwd', 'backflip'] },
  { id: 'dodge_step_l', category: 'Traversal & World', loop: false, duration: 0.32, keywords: ['sidestep_l', 'evade_l'] },
  { id: 'dodge_step_r', category: 'Traversal & World', loop: false, duration: 0.32, keywords: ['sidestep_r', 'evade_r'] },
  { id: 'air_dash_fwd', category: 'Traversal & World', loop: false, duration: 0.35, keywords: ['air_dash'] },
  { id: 'air_dash_bwd', category: 'Traversal & World', loop: false, duration: 0.35, keywords: ['air_backdash'] },
  { id: 'grapple_shoot', category: 'Traversal & World', loop: false, duration: 0.3, keywords: ['grapple'] },
  { id: 'grapple_zip_loop', category: 'Traversal & World', loop: true, duration: 0.8, keywords: ['zipline'] },
  { id: 'wall_run_l', category: 'Traversal & World', loop: true, duration: 0.6, keywords: ['wallrun_l', 'wall_run'] },
  { id: 'wall_run_r', category: 'Traversal & World', loop: true, duration: 0.6, keywords: ['wallrun_r'] },
  { id: 'wall_climb_up', category: 'Traversal & World', loop: true, duration: 0.8, keywords: ['climb', 'wall_climb'] },
  { id: 'ledge_grab', category: 'Traversal & World', loop: true, duration: 1.0, keywords: ['ledge', 'hang'] },
  { id: 'ledge_vault', category: 'Traversal & World', loop: false, duration: 0.45, keywords: ['vault', 'mantle'] },
  { id: 'slide_under', category: 'Traversal & World', loop: false, duration: 0.5, keywords: ['slide'] },
  { id: 'coin_magnet_absorb', category: 'Traversal & World', loop: false, duration: 0.35, keywords: ['pickup', 'absorb'] },
  { id: 'chest_open_kick', category: 'Traversal & World', loop: false, duration: 0.5, keywords: ['open', 'chest'] },
  { id: 'terminal_hack_type', category: 'Traversal & World', loop: false, duration: 0.8, keywords: ['hack', 'type', 'interact'] },
  { id: 'civilian_carry_walk', category: 'Traversal & World', loop: true, duration: 0.9, keywords: ['carry', 'rescue'] },
  { id: 'civilian_rescue_setdown', category: 'Traversal & World', loop: false, duration: 0.5, keywords: ['setdown', 'drop'] },
  { id: 'door_breach', category: 'Traversal & World', loop: false, duration: 0.5, keywords: ['breach', 'bash'] },
  { id: 'switch_pull', category: 'Traversal & World', loop: false, duration: 0.45, keywords: ['pull', 'lever'] },
  { id: 'fast_travel_teleport', category: 'Traversal & World', loop: false, duration: 0.65, keywords: ['teleport', 'warp'] },

  // [87-108] Hit Reactions, Emotes & NPC/Boss States (22)
  { id: 'hit_flinch_front', category: 'Reactions & NPC', loop: false, duration: 0.32, keywords: ['hit', 'damage', 'flinch'] },
  { id: 'hit_flinch_back', category: 'Reactions & NPC', loop: false, duration: 0.32, keywords: ['hit_back'] },
  { id: 'hit_flinch_left', category: 'Reactions & NPC', loop: false, duration: 0.32, keywords: ['hit_left'] },
  { id: 'hit_flinch_right', category: 'Reactions & NPC', loop: false, duration: 0.32, keywords: ['hit_right'] },
  { id: 'knockback_air_spin', category: 'Reactions & NPC', loop: true, duration: 0.6, keywords: ['knockback', 'launch_spin'] },
  { id: 'knockdown_back', category: 'Reactions & NPC', loop: false, duration: 0.65, keywords: ['knockdown'] },
  { id: 'knockdown_front', category: 'Reactions & NPC', loop: false, duration: 0.65, keywords: ['fall_front'] },
  { id: 'getup_kipup', category: 'Reactions & NPC', loop: false, duration: 0.55, keywords: ['kipup', 'getup'] },
  { id: 'getup_slow', category: 'Reactions & NPC', loop: false, duration: 0.85, keywords: ['standup'] },
  { id: 'stunned_dizzy', category: 'Reactions & NPC', loop: true, duration: 1.2, keywords: ['stun', 'dizzy'] },
  { id: 'death_collapse', category: 'Reactions & NPC', loop: false, duration: 1.2, keywords: ['death', 'die', 'defeat'] },
  { id: 'revive_surge', category: 'Reactions & NPC', loop: false, duration: 0.9, keywords: ['revive', 'respawn'] },
  { id: 'emote_cape_flourish', category: 'Reactions & NPC', loop: false, duration: 1.4, keywords: ['flourish', 'cape'] },
  { id: 'emote_arms_crossed', category: 'Reactions & NPC', loop: true, duration: 2.0, keywords: ['arms_crossed', 'stoic'] },
  { id: 'emote_victory_fist', category: 'Reactions & NPC', loop: false, duration: 1.3, keywords: ['victory', 'cheer', 'fist'] },
  { id: 'emote_taunt_beckon', category: 'Reactions & NPC', loop: false, duration: 1.2, keywords: ['taunt', 'beckon'] },
  { id: 'npc_civilian_walk', category: 'Reactions & NPC', loop: true, duration: 1.0, keywords: ['npc_walk'] },
  { id: 'npc_civilian_cower', category: 'Reactions & NPC', loop: true, duration: 1.2, keywords: ['cower'] },
  { id: 'npc_civilian_flee', category: 'Reactions & NPC', loop: true, duration: 0.6, keywords: ['flee', 'panic'] },
  { id: 'npc_civilian_cheer', category: 'Reactions & NPC', loop: true, duration: 1.0, keywords: ['npc_cheer', 'clap'] },
  { id: 'enemy_aim_rifle', category: 'Reactions & NPC', loop: true, duration: 1.0, keywords: ['aim_rifle', 'shoot_rifle'] },
  { id: 'boss_enrage_roar', category: 'Reactions & NPC', loop: false, duration: 1.4, keywords: ['roar', 'enrage', 'boss'] },

  // [109-120] Signature K-Man Heroic & Aerial States (12)
  { id: 'cape_glide_spread', category: 'Locomotion & Flight', loop: true, duration: 1.4, keywords: ['cape_glide', 'soar'] },
  { id: 'heroic_fist_charge', category: 'Melee & Superpowers', loop: true, duration: 0.9, keywords: ['fist_charge', 'power_fist'] },
  { id: 'super_hover_arms_crossed', category: 'Locomotion & Flight', loop: true, duration: 2.0, keywords: ['hover_crossed', 'float_stoic'] },
  { id: 'supersonic_barrel_roll', category: 'Locomotion & Flight', loop: false, duration: 0.65, keywords: ['barrel_roll', 'spin_fly'] },
  { id: 'carry_civilian_hover', category: 'Traversal & World', loop: true, duration: 1.6, keywords: ['carry_hover', 'rescue_float'] },
  { id: 'carry_civilian_fly_cruise', category: 'Traversal & World', loop: true, duration: 1.1, keywords: ['carry_fly', 'rescue_fly'] },
  { id: 'vehicle_overhead_walk', category: 'Melee & Superpowers', loop: true, duration: 0.9, keywords: ['overhead_walk', 'carry_car_walk'] },
  { id: 'building_wall_perch', category: 'Traversal & World', loop: true, duration: 2.2, keywords: ['perch', 'gargoyle', 'wall_perch'] },
  { id: 'laser_eye_sweep_air', category: 'Melee & Superpowers', loop: true, duration: 1.0, keywords: ['air_laser', 'eye_sweep'] },
  { id: 'sonic_clap_shockwave', category: 'Melee & Superpowers', loop: false, duration: 0.55, keywords: ['thunderclap', 'sonic_clap'] },
  { id: 'victory_sky_salute', category: 'Reactions & NPC', loop: false, duration: 1.5, keywords: ['sky_salute', 'hero_salute'] },
  { id: 'landing_dust_brush', category: 'Reactions & NPC', loop: false, duration: 1.1, keywords: ['brush_off', 'dust_off'] },
];

export const ANIM_STATES_108: AnimStateDef[] = RAW_STATES.map((s, idx) => ({
  ...s,
  index: idx + 1,
}));

export const ANIM_STATE_MAP: Map<string, AnimStateDef> = new Map(
  ANIM_STATES_108.map((s) => [s.id, s]),
);

export interface RigJoints {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  visor: THREE.Object3D;
  cape: THREE.Object3D;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  carryAnchor: THREE.Group;
}

interface JointPose {
  pelvisY: number;
  pelvisPitch: number;
  pelvisRoll: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headPitch: number;
  headYaw: number;
  lShoulderX: number;
  lShoulderY: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderY: number;
  rShoulderZ: number;
  rElbowX: number;
  lHipX: number;
  lHipZ: number;
  lKneeX: number;
  rHipX: number;
  rHipZ: number;
  rKneeX: number;
  capePitch: number;
}

const NEUTRAL_POSE: JointPose = {
  pelvisY: 0,
  pelvisPitch: 0,
  pelvisRoll: 0,
  spinePitch: 0,
  spineYaw: 0,
  spineRoll: 0,
  headPitch: 0,
  headYaw: 0,
  lShoulderX: 0,
  lShoulderY: 0,
  lShoulderZ: 0.14,
  lElbowX: -0.18,
  rShoulderX: 0,
  rShoulderY: 0,
  rShoulderZ: -0.14,
  rElbowX: -0.18,
  lHipX: 0,
  lHipZ: 0.04,
  lKneeX: 0.06,
  rHipX: 0,
  rHipZ: -0.04,
  rKneeX: 0.06,
  capePitch: 0.12,
};

export class AnimationStateMachine {
  public currentState: AnimStateDef = ANIM_STATES_108[1]; // idle_heroic
  public stateTime = 0;
  private oneShotTimer = 0;
  private currentPose: JointPose = { ...NEUTRAL_POSE };
  private targetPose: JointPose = { ...NEUTRAL_POSE };

  // Optional GLTF AnimationMixer support
  private mixer: THREE.AnimationMixer | null = null;
  private mappedActions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private glbClipCount = 0;

  public bindGLTFClips(root: THREE.Object3D, clips: THREE.AnimationClip[]): number {
    this.mappedActions.clear();
    this.activeAction = null;
    this.mixer = null;
    this.glbClipCount = clips.length;
    if (clips.length === 0) return 0;

    this.mixer = new THREE.AnimationMixer(root);
    let mappedStates = 0;

    for (const state of ANIM_STATES_108) {
      const lowerId = state.id.toLowerCase();
      let bestClip: THREE.AnimationClip | null = null;
      let bestScore = 0;

      for (const clip of clips) {
        const cn = clip.name.toLowerCase();
        if (cn === lowerId) {
          bestClip = clip;
          bestScore = 100;
          break;
        }
        let score = 0;
        if (cn.includes(lowerId)) score += 50;
        for (const kw of state.keywords) {
          if (cn.includes(kw)) score += 20;
        }
        if (score > bestScore) {
          bestScore = score;
          bestClip = clip;
        }
      }

      if (bestClip && bestScore >= 20) {
        const action = this.mixer.clipAction(bestClip);
        action.loop = state.loop ? THREE.LoopRepeat : THREE.LoopOnce;
        action.clampWhenFinished = !state.loop;
        this.mappedActions.set(state.id, action);
        mappedStates++;
      }
    }

    return mappedStates;
  }

  public getClipStats(): { totalClips: number; mappedStates: number } {
    return { totalClips: this.glbClipCount, mappedStates: this.mappedActions.size };
  }

  public getActiveSource(): 'GLB' | 'Procedural' {
    return this.mappedActions.has(this.currentState.id) ? 'GLB' : 'Procedural';
  }

  public setState(stateId: string, forceRestart = false): void {
    const next = ANIM_STATE_MAP.get(stateId);
    if (!next) return;
    if (this.currentState.id === next.id && !forceRestart) return;

    this.currentState = next;
    this.stateTime = 0;
    this.oneShotTimer = next.loop ? 0 : next.duration;

    if (this.mixer) {
      const nextAction = this.mappedActions.get(next.id) || null;
      if (nextAction !== this.activeAction) {
        if (this.activeAction) {
          this.activeAction.fadeOut(0.16);
        }
        if (nextAction) {
          nextAction.reset().fadeIn(0.16).play();
        }
        this.activeAction = nextAction;
      } else if (nextAction && forceRestart) {
        nextAction.reset().play();
      }
    }
  }

  public isOneShotPlaying(): boolean {
    return !this.currentState.loop && this.oneShotTimer > 0;
  }

  public update(
    dt: number,
    joints: RigJoints | null,
    context: {
      bankAngle: number;
      aimPitch: number;
      upperBodyLaser: boolean;
      holdingHeavy: boolean;
      carryingPerson?: boolean;
      speedNorm: number;
    },
  ): void {
    this.stateTime += dt;
    if (this.oneShotTimer > 0) {
      this.oneShotTimer = Math.max(0, this.oneShotTimer - dt);
    }

    if (this.mixer && this.activeAction) {
      this.mixer.update(dt);
    }

    if (!joints) return;

    // Synthesize pose for ANY of the 108 states cleanly
    this.computeProceduralPose(this.currentState.id, this.stateTime, context, this.targetPose);

    const dampLambda = this.currentState.loop ? 14 : 22;
    const p = this.currentPose;
    const t = this.targetPose;

    p.pelvisY = THREE.MathUtils.damp(p.pelvisY, t.pelvisY, dampLambda, dt);
    p.pelvisPitch = THREE.MathUtils.damp(p.pelvisPitch, t.pelvisPitch, dampLambda, dt);
    p.pelvisRoll = THREE.MathUtils.damp(p.pelvisRoll, t.pelvisRoll, dampLambda, dt);
    p.spinePitch = THREE.MathUtils.damp(p.spinePitch, t.spinePitch, dampLambda, dt);
    p.spineYaw = THREE.MathUtils.damp(p.spineYaw, t.spineYaw, dampLambda, dt);
    p.spineRoll = THREE.MathUtils.damp(p.spineRoll, t.spineRoll, dampLambda, dt);
    p.headPitch = THREE.MathUtils.damp(p.headPitch, t.headPitch, dampLambda, dt);
    p.headYaw = THREE.MathUtils.damp(p.headYaw, t.headYaw, dampLambda, dt);
    p.lShoulderX = THREE.MathUtils.damp(p.lShoulderX, t.lShoulderX, dampLambda, dt);
    p.lShoulderY = THREE.MathUtils.damp(p.lShoulderY, t.lShoulderY, dampLambda, dt);
    p.lShoulderZ = THREE.MathUtils.damp(p.lShoulderZ, t.lShoulderZ, dampLambda, dt);
    p.lElbowX = THREE.MathUtils.damp(p.lElbowX, t.lElbowX, dampLambda, dt);
    p.rShoulderX = THREE.MathUtils.damp(p.rShoulderX, t.rShoulderX, dampLambda, dt);
    p.rShoulderY = THREE.MathUtils.damp(p.rShoulderY, t.rShoulderY, dampLambda, dt);
    p.rShoulderZ = THREE.MathUtils.damp(p.rShoulderZ, t.rShoulderZ, dampLambda, dt);
    p.rElbowX = THREE.MathUtils.damp(p.rElbowX, t.rElbowX, dampLambda, dt);
    p.lHipX = THREE.MathUtils.damp(p.lHipX, t.lHipX, dampLambda, dt);
    p.lHipZ = THREE.MathUtils.damp(p.lHipZ, t.lHipZ, dampLambda, dt);
    p.lKneeX = THREE.MathUtils.damp(p.lKneeX, t.lKneeX, dampLambda, dt);
    p.rHipX = THREE.MathUtils.damp(p.rHipX, t.rHipX, dampLambda, dt);
    p.rHipZ = THREE.MathUtils.damp(p.rHipZ, t.rHipZ, dampLambda, dt);
    p.rKneeX = THREE.MathUtils.damp(p.rKneeX, t.rKneeX, dampLambda, dt);
    p.capePitch = THREE.MathUtils.damp(p.capePitch, t.capePitch, 10, dt);

    // Apply pose to articulated rig joints (unless overridden by an active GLB clip)
    if (!this.activeAction) {
      joints.pelvis.position.y = 0.98 + p.pelvisY;
      joints.pelvis.rotation.set(p.pelvisPitch, 0, p.pelvisRoll);
      joints.spine.rotation.set(p.spinePitch, p.spineYaw, p.spineRoll);
      joints.head.rotation.set(p.headPitch, p.headYaw, 0);
      joints.leftShoulder.rotation.set(p.lShoulderX, p.lShoulderY, p.lShoulderZ);
      joints.leftElbow.rotation.set(p.lElbowX, 0, 0);
      joints.rightShoulder.rotation.set(p.rShoulderX, p.rShoulderY, p.rShoulderZ);
      joints.rightElbow.rotation.set(p.rElbowX, 0, 0);
      joints.leftHip.rotation.set(p.lHipX, 0, p.lHipZ);
      joints.leftKnee.rotation.set(p.lKneeX, 0, 0);
      joints.rightHip.rotation.set(p.rHipX, 0, p.rHipZ);
      joints.rightKnee.rotation.set(p.rKneeX, 0, 0);
      joints.cape.rotation.x = p.capePitch;

      // Dynamic Unreal-style cape cloth flutter
      const capeMesh = joints.cape as THREE.Mesh;
      const capeGeo = capeMesh.geometry;
      if (capeGeo?.attributes?.position) {
        const pos = capeGeo.attributes.position;
        const windAmp = 0.03 + context.speedNorm * 0.11;
        const freq = 4.5 + context.speedNorm * 11;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          const x = pos.getX(i);
          const vNorm = Math.min(1, Math.max(0, -y / 1.38));
          const wave = Math.sin(this.stateTime * freq - vNorm * 5.2 + x * 3.8) * windAmp * vNorm;
          pos.setZ(i, -Math.sin(vNorm * Math.PI * 0.5) * 0.06 + wave);
        }
        pos.needsUpdate = true;
      }
    }
  }

  private computeProceduralPose(
    id: string,
    t: number,
    ctx: { bankAngle: number; aimPitch: number; upperBodyLaser: boolean; holdingHeavy: boolean; carryingPerson?: boolean; speedNorm: number },
    out: JointPose,
  ): void {
    Object.assign(out, NEUTRAL_POSE);
    const s = Math.sin(t * 2.5);
    const c = Math.cos(t * 2.5);

    // Locomotion & Flight [01-28]
    if (id === 'idle_neutral' || id === 'idle_heroic') {
      out.pelvisY = Math.max(0, s * 0.015);
      out.spinePitch = 0.03 + s * 0.015;
      out.lShoulderZ = 0.18;
      out.rShoulderZ = -0.18;
      out.lElbowX = -0.25;
      out.rElbowX = -0.25;
      out.lHipZ = 0.06;
      out.rHipZ = -0.06;
      out.capePitch = 0.18 + Math.sin(t * 1.9) * 0.04;
    } else if (id === 'idle_combat') {
      out.pelvisY = -0.05 + Math.sin(t * 4.5) * 0.02;
      out.spinePitch = 0.16;
      out.spineYaw = 0.25;
      out.lShoulderX = -0.85;
      out.lElbowX = -1.2;
      out.rShoulderX = -0.75;
      out.rElbowX = -1.35;
      out.lHipX = -0.25;
      out.lKneeX = 0.45;
      out.rHipX = 0.2;
      out.rKneeX = 0.35;
    } else if (id === 'idle_exhausted' || id === 'out_of_energy_gasp') {
      out.pelvisY = -0.12;
      out.spinePitch = 0.38 + Math.sin(t * 6) * 0.04;
      out.headPitch = 0.25;
      out.lShoulderX = 0.25;
      out.rShoulderX = 0.25;
      out.lKneeX = 0.25;
      out.rKneeX = 0.25;
    } else if (id.startsWith('walk_') || id === 'civilian_carry_walk' || id === 'npc_civilian_walk') {
      const freq = 7.5;
      const w = Math.sin(t * freq) * (id === 'walk_bwd' ? -1 : 1);
      const wc = Math.cos(t * freq);
      out.pelvisY = Math.abs(wc) * 0.035;
      out.spinePitch = id === 'walk_bwd' ? -0.05 : 0.08;
      out.lHipX = w * 0.55;
      out.rHipX = -w * 0.55;
      out.lKneeX = Math.max(0.05, -wc * 0.55);
      out.rKneeX = Math.max(0.05, wc * 0.55);
      if (id === 'civilian_carry_walk') {
        out.lShoulderX = -1.15;
        out.rShoulderX = -1.15;
        out.lElbowX = -1.25;
        out.rElbowX = -1.25;
        out.lShoulderZ = 0.25;
        out.rShoulderZ = -0.25;
      } else {
        out.lShoulderX = -w * 0.4;
        out.rShoulderX = w * 0.4;
        out.lElbowX = -0.35;
        out.rElbowX = -0.35;
      }
      out.capePitch = 0.25 + Math.sin(t * freq * 0.5) * 0.08;
    } else if (id === 'jog_fwd' || id.startsWith('sprint_') || id === 'npc_civilian_flee') {
      const isSprint = id.startsWith('sprint_');
      const freq = isSprint ? 13.5 : 10.0;
      const w = Math.sin(t * freq);
      const wc = Math.cos(t * freq);
      out.pelvisY = Math.abs(wc) * (isSprint ? 0.07 : 0.045);
      out.spinePitch = isSprint ? 0.34 : 0.2;
      out.pelvisRoll = ctx.bankAngle * 0.4;
      out.lHipX = w * (isSprint ? 1.05 : 0.78);
      out.rHipX = -w * (isSprint ? 1.05 : 0.78);
      out.lKneeX = Math.max(0.08, -wc * 1.15);
      out.rKneeX = Math.max(0.08, wc * 1.15);
      out.lShoulderX = -w * 0.95;
      out.rShoulderX = w * 0.95;
      out.lElbowX = -1.2;
      out.rElbowX = -1.2;
      out.capePitch = isSprint ? 0.95 + Math.sin(t * 18) * 0.14 : 0.55;
    } else if (id === 'jump_charge') {
      out.pelvisY = -0.22;
      out.spinePitch = 0.42;
      out.lHipX = -0.7;
      out.lKneeX = 1.25;
      out.rHipX = -0.7;
      out.rKneeX = 1.25;
      out.lShoulderX = 0.55;
      out.rShoulderX = 0.55;
    } else if (id === 'jump_launch' || id === 'fly_ascend_vertical') {
      out.pelvisY = 0.05;
      out.spinePitch = -0.1;
      out.lShoulderX = -2.6;
      out.rShoulderX = -0.3;
      out.lHipX = -0.45;
      out.lKneeX = 0.95;
      out.rHipX = 0.12;
      out.rKneeX = 0.18;
      out.capePitch = 0.45 + Math.sin(t * 14) * 0.12;
    } else if (id === 'fall_loop' || id === 'fall_fast') {
      out.spinePitch = id === 'fall_fast' ? 0.4 : 0.12;
      out.lShoulderZ = 0.75;
      out.rShoulderZ = -0.75;
      out.lShoulderX = -0.4;
      out.rShoulderX = -0.4;
      out.lHipX = -0.35;
      out.lKneeX = 0.65;
      out.rHipX = -0.15;
      out.rKneeX = 0.35;
      out.capePitch = 1.35 + Math.sin(t * 22) * 0.18;
    } else if (id === 'land_soft' || id === 'land_heavy_roll') {
      out.pelvisY = -0.2;
      out.spinePitch = 0.45;
      out.lHipX = -0.65;
      out.lKneeX = 1.1;
      out.rHipX = -0.4;
      out.rKneeX = 0.85;
    } else if (id === 'land_superhero_crater' || id === 'ground_pound_slam') {
      out.pelvisY = -0.42;
      out.spinePitch = 0.62;
      out.headPitch = -0.35;
      out.rShoulderX = -0.85;
      out.rElbowX = -0.35;
      out.lShoulderX = 0.65;
      out.lShoulderZ = 0.45;
      out.lHipX = -0.95;
      out.lKneeX = 1.55;
      out.rHipX = 0.35;
      out.rKneeX = 1.1;
      out.capePitch = 0.85;
    } else if (id.startsWith('hover_')) {
      out.pelvisY = 0.12 + Math.sin(t * 3.0) * 0.05;
      out.pelvisRoll = id === 'hover_strafe_l' ? 0.18 : id === 'hover_strafe_r' ? -0.18 : 0;
      out.spinePitch = 0.08;
      out.lShoulderZ = 0.32;
      out.rShoulderZ = -0.32;
      out.lHipX = -0.16;
      out.lKneeX = 0.32;
      out.rHipX = 0.08;
      out.rKneeX = 0.12;
      out.capePitch = 0.32 + Math.sin(t * 5) * 0.08;
    } else if (id.startsWith('fly_')) {
      const turbo = id === 'fly_supersonic_boost' || id === 'fly_nose_dive';
      out.pelvisY = 0.25;
      out.pelvisPitch = id === 'fly_nose_dive' ? 1.52 : 1.18;
      out.pelvisRoll = ctx.bankAngle;
      out.headPitch = -0.85;
      out.spinePitch = 0.1;
      out.lShoulderX = turbo ? -2.9 : 0.25;
      out.rShoulderX = -2.9;
      out.lShoulderZ = 0.1;
      out.rShoulderZ = -0.1;
      out.lElbowX = -0.1;
      out.rElbowX = -0.1;
      out.lHipX = 0.08;
      out.rHipX = 0.02;
      out.lKneeX = 0.18;
      out.rKneeX = 0.08;
      out.capePitch = 0.24 + Math.sin(t * 22) * 0.1;
    }
    // Melee & Superpowers [29-64]
    else if (id === 'punch_jab_l' || id === 'air_combo_1') {
      const k = Math.sin(Math.min(1, t / 0.28) * Math.PI);
      out.spineYaw = -0.55 * k;
      out.spinePitch = 0.22 * k;
      out.lShoulderX = -1.55 * k;
      out.lElbowX = -0.1 * k;
      out.rShoulderX = -0.5;
      out.rElbowX = -1.4;
      out.lHipX = -0.25;
      out.rHipX = 0.25;
    } else if (id === 'punch_cross_r' || id === 'air_combo_2') {
      const k = Math.sin(Math.min(1, t / 0.32) * Math.PI);
      out.spineYaw = 0.72 * k;
      out.spinePitch = 0.28 * k;
      out.rShoulderX = -1.62 * k;
      out.rElbowX = -0.08;
      out.lShoulderX = 0.35;
      out.lElbowX = -1.2;
    } else if (id === 'kick_roundhouse' || id === 'air_meteor_strike' || id === 'chest_open_kick') {
      const k = Math.sin(Math.min(1, t / 0.38) * Math.PI);
      out.pelvisRoll = -0.45 * k;
      out.spineYaw = 0.55 * k;
      out.rHipX = -1.45 * k;
      out.rHipZ = -0.65 * k;
      out.rKneeX = 0.2;
      out.lShoulderZ = 0.7;
      out.rShoulderZ = -0.6;
    } else if (id === 'uppercut_launch' || id === 'finisher_ground' || id === 'finisher_air') {
      const k = Math.sin(Math.min(1, t / 0.48) * Math.PI);
      out.pelvisY = 0.18 * k;
      out.spinePitch = -0.25 * k;
      out.spineYaw = 0.65 * k;
      out.rShoulderX = -2.45 * k;
      out.rElbowX = -0.45;
      out.lShoulderX = 0.4;
      out.capePitch = 0.9 * k;
    } else if (id.startsWith('thermal_beam') || id === 'ultimate_apex_beam') {
      out.headPitch = ctx.aimPitch * 0.75;
      out.spinePitch = 0.08 + ctx.aimPitch * 0.25;
      out.lShoulderZ = 0.35;
      out.rShoulderZ = -0.35;
      out.lShoulderX = -0.25;
      out.rShoulderX = -0.25;
      out.capePitch = 0.45 + Math.sin(t * 16) * 0.08;
    } else if (id.startsWith('freeze_') || id === 'fire_orb_charge' || id === 'fire_orb_throw' || id === 'fire_rain_barrage') {
      const k = Math.sin(Math.min(1, t / 0.4) * Math.PI);
      out.spinePitch = 0.2 * k;
      out.lShoulderX = -1.45;
      out.rShoulderX = -1.45;
      out.lElbowX = -0.25;
      out.rElbowX = -0.25;
      out.lShoulderZ = 0.18;
      out.rShoulderZ = -0.18;
    } else if (id.startsWith('wind_')) {
      const k = Math.sin(Math.min(1, t / 0.45) * Math.PI);
      out.spinePitch = -0.15;
      out.lShoulderZ = 1.35 * k;
      out.rShoulderZ = -1.35 * k;
      out.lShoulderX = -0.5;
      out.rShoulderX = -0.5;
      out.capePitch = 1.1;
    } else if (id === 'grab_vehicle_lift' || id === 'grab_enemy_hold') {
      out.lShoulderX = -2.85;
      out.rShoulderX = -2.85;
      out.lElbowX = -0.3;
      out.rElbowX = -0.3;
      out.lShoulderZ = 0.15;
      out.rShoulderZ = -0.15;
      out.spinePitch = -0.08;
    } else if (id === 'grab_vehicle_hurl' || id === 'grab_enemy_throw') {
      const pProg = Math.min(1, t / 0.35);
      out.spinePitch = THREE.MathUtils.lerp(-0.2, 0.45, pProg);
      out.lShoulderX = THREE.MathUtils.lerp(-2.8, -0.8, pProg);
      out.rShoulderX = THREE.MathUtils.lerp(-2.8, -0.8, pProg);
      out.capePitch = 0.7;
    } else if (id === 'ultimate_apex_overdrive_start' || id === 'boss_enrage_roar' || id === 'revive_surge') {
      out.pelvisY = 0.15;
      out.spinePitch = -0.32;
      out.headPitch = -0.45;
      out.lShoulderZ = 1.15;
      out.rShoulderZ = -1.15;
      out.lShoulderX = -0.35;
      out.rShoulderX = -0.35;
      out.lElbowX = -0.9;
      out.rElbowX = -0.9;
      out.capePitch = 1.35 + Math.sin(t * 25) * 0.2;
    } else if (id.startsWith('kinetic_shield_')) {
      out.spineYaw = -0.35;
      out.lShoulderX = -1.1;
      out.lShoulderZ = -0.4;
      out.lElbowX = -1.1;
      out.rShoulderX = -0.6;
      out.rElbowX = -1.2;
    }
    // Traversal & World [65-86]
    else if (id.startsWith('dodge_') || id.startsWith('air_dash_') || id === 'electric_dash') {
      out.spinePitch = 0.55;
      out.pelvisPitch = id === 'dodge_roll_fwd' ? t * 14 : 0.25;
      out.pelvisRoll = id === 'dodge_step_l' ? 0.35 : id === 'dodge_step_r' ? -0.35 : 0;
      out.lShoulderX = 0.4;
      out.rShoulderX = 0.4;
      out.capePitch = 1.3;
    } else if (id.startsWith('wall_run_')) {
      const freq = 13;
      const w = Math.sin(t * freq);
      out.pelvisRoll = id === 'wall_run_l' ? -0.48 : 0.48;
      out.spinePitch = 0.3;
      out.lHipX = w * 0.9;
      out.rHipX = -w * 0.9;
      out.lKneeX = 0.6;
      out.rKneeX = 0.6;
    } else if (id === 'wall_climb_up' || id === 'ledge_grab' || id === 'ledge_vault') {
      const w = Math.sin(t * 8);
      out.spinePitch = 0.2;
      out.lShoulderX = -2.2 + w * 0.4;
      out.rShoulderX = -2.2 - w * 0.4;
      out.lHipX = -0.5 - w * 0.3;
      out.rHipX = -0.5 + w * 0.3;
      out.lKneeX = 0.9;
      out.rKneeX = 0.9;
    } else if (id === 'terminal_hack_type' || id === 'switch_pull') {
      out.spinePitch = 0.14;
      out.lShoulderX = -0.9 + Math.sin(t * 14) * 0.15;
      out.rShoulderX = -0.9 + Math.cos(t * 14) * 0.15;
      out.lElbowX = -0.9;
      out.rElbowX = -0.9;
    }
    // Reactions & Emotes & NPC [87-108]
    else if (id.startsWith('hit_flinch_') || id === 'clash_recoil' || id === 'guard_break') {
      out.spinePitch = id === 'hit_flinch_back' ? 0.42 : -0.38;
      out.spineRoll = id === 'hit_flinch_left' ? 0.35 : id === 'hit_flinch_right' ? -0.35 : 0;
      out.headPitch = -0.3;
      out.lShoulderZ = 0.65;
      out.rShoulderZ = -0.65;
    } else if (id === 'knockback_air_spin') {
      out.pelvisPitch = t * 10;
      out.lShoulderZ = 0.9;
      out.rShoulderZ = -0.9;
    } else if (id.startsWith('knockdown_') || id === 'death_collapse') {
      out.pelvisY = -0.78;
      out.pelvisPitch = -1.45;
      out.lShoulderZ = 0.6;
      out.rShoulderZ = -0.6;
    } else if (id === 'stunned_dizzy') {
      out.spineRoll = Math.sin(t * 5) * 0.22;
      out.spinePitch = 0.22;
      out.headYaw = Math.sin(t * 7) * 0.35;
    } else if (id === 'emote_arms_crossed') {
      out.lShoulderX = -0.75;
      out.rShoulderX = -0.75;
      out.lShoulderZ = -0.55;
      out.rShoulderZ = 0.55;
      out.lElbowX = -1.3;
      out.rElbowX = -1.3;
    } else if (id === 'emote_victory_fist' || id === 'npc_civilian_cheer') {
      out.rShoulderX = -2.7;
      out.rElbowX = -0.25 + Math.sin(t * 10) * 0.15;
      out.lShoulderZ = 0.3;
    } else if (id === 'emote_cape_flourish') {
      out.spineYaw = Math.sin(t * 4) * 0.45;
      out.lShoulderZ = 1.1;
      out.rShoulderZ = -1.1;
      out.capePitch = 1.25;
    } else if (id === 'emote_taunt_beckon') {
      out.rShoulderX = -1.2;
      out.rElbowX = -0.7 + Math.sin(t * 10) * 0.4;
    } else if (id === 'npc_civilian_cower') {
      out.pelvisY = -0.35;
      out.spinePitch = 0.65;
      out.lShoulderX = -1.8;
      out.rShoulderX = -1.8;
      out.lElbowX = -1.4;
      out.rElbowX = -1.4;
      out.lHipX = -0.7;
      out.rHipX = -0.7;
      out.lKneeX = 1.2;
      out.rKneeX = 1.2;
    } else if (id === 'enemy_aim_rifle') {
      out.spineYaw = 0.35;
      out.rShoulderX = -1.4;
      out.rElbowX = -0.4;
      out.lShoulderX = -1.3;
      out.lElbowX = -0.8;
    } else if (id === 'cape_glide_spread') {
      out.pelvisPitch = 0.92;
      out.lShoulderZ = 1.25;
      out.rShoulderZ = -1.25;
      out.lShoulderX = -0.35;
      out.rShoulderX = -0.35;
      out.capePitch = 1.45 + Math.sin(t * 10) * 0.08;
    } else if (id === 'heroic_fist_charge') {
      out.spineYaw = 0.45;
      out.rShoulderX = -0.5;
      out.rElbowX = -1.35;
      out.lShoulderX = -0.9;
      out.lElbowX = -0.6;
      out.capePitch = 0.65 + Math.sin(t * 14) * 0.1;
    } else if (id === 'super_hover_arms_crossed') {
      out.pelvisY = Math.sin(t * 2.5) * 0.08;
      out.lShoulderX = -0.78;
      out.rShoulderX = -0.78;
      out.lShoulderZ = -0.55;
      out.rShoulderZ = 0.55;
      out.lElbowX = -1.32;
      out.rElbowX = -1.32;
      out.capePitch = 0.5 + Math.sin(t * 5) * 0.12;
    } else if (id === 'supersonic_barrel_roll') {
      out.pelvisPitch = 1.32;
      out.pelvisRoll = t * 19.5;
      out.rShoulderX = -2.8;
      out.lShoulderX = 0.28;
      out.capePitch = 1.55;
    } else if (id === 'carry_civilian_hover' || id === 'carry_civilian_fly_cruise') {
      out.pelvisPitch = id === 'carry_civilian_fly_cruise' ? 0.85 : 0.08;
      out.lShoulderX = -1.15;
      out.rShoulderX = -1.15;
      out.lElbowX = -1.25;
      out.rElbowX = -1.25;
      out.lShoulderZ = 0.25;
      out.rShoulderZ = -0.25;
      out.capePitch = id === 'carry_civilian_fly_cruise' ? 1.25 : 0.48;
    } else if (id === 'vehicle_overhead_walk') {
      const w = Math.sin(t * 7);
      out.lShoulderX = -2.85;
      out.rShoulderX = -2.85;
      out.lElbowX = -0.25;
      out.rElbowX = -0.25;
      out.lHipX = w * 0.45;
      out.rHipX = -w * 0.45;
      out.lKneeX = Math.max(0.08, -w * 0.45);
      out.rKneeX = Math.max(0.08, w * 0.45);
    } else if (id === 'building_wall_perch') {
      out.pelvisY = -0.38;
      out.spinePitch = 0.52;
      out.lHipX = -1.15;
      out.rHipX = -1.15;
      out.lKneeX = 1.55;
      out.rKneeX = 1.55;
      out.lShoulderX = -0.9;
      out.rShoulderX = -0.9;
      out.capePitch = 0.95;
    } else if (id === 'laser_eye_sweep_air') {
      out.pelvisPitch = 0.35;
      out.headPitch = ctx.aimPitch * 0.7;
      out.headYaw = Math.sin(t * 5.2) * 0.48;
      out.lShoulderZ = 0.55;
      out.rShoulderZ = -0.55;
      out.capePitch = 1.05;
    } else if (id === 'sonic_clap_shockwave') {
      const k = Math.sin(Math.min(1, t / 0.45) * Math.PI);
      out.lShoulderX = -1.4;
      out.rShoulderX = -1.4;
      out.lShoulderZ = 1.15 * (1 - k) - 0.15 * k;
      out.rShoulderZ = -1.15 * (1 - k) + 0.15 * k;
      out.capePitch = 0.95 * k;
    } else if (id === 'victory_sky_salute') {
      out.rShoulderX = -2.95;
      out.rElbowX = -0.1;
      out.lShoulderZ = 0.32;
      out.headPitch = -0.28;
      out.capePitch = 0.72;
    } else if (id === 'landing_dust_brush') {
      out.rShoulderX = -0.9;
      out.rShoulderZ = 0.65;
      out.rElbowX = -1.1;
      out.spineYaw = Math.sin(t * 8) * 0.25;
    } else {
      // Safe dynamic heroic fallback for remaining sub-states
      out.pelvisY = s * 0.02;
      out.spinePitch = 0.12 + c * 0.04;
    }

    // Upper-body blending: if firing laser beams OR carrying a heavy object while moving/flying!
    if (ctx.upperBodyLaser && !id.startsWith('thermal_beam') && id !== 'ultimate_apex_beam') {
      out.headPitch = ctx.aimPitch * 0.65;
      out.lShoulderX = -0.25;
      out.rShoulderX = -0.25;
      out.lShoulderZ = 0.3;
      out.rShoulderZ = -0.3;
    }
    if (ctx.holdingHeavy && !id.startsWith('grab_')) {
      out.lShoulderX = -2.85;
      out.rShoulderX = -2.85;
      out.lShoulderZ = 0.15;
      out.rShoulderZ = -0.15;
      out.lElbowX = -0.25;
      out.rElbowX = -0.25;
    } else if (ctx.carryingPerson && !ctx.upperBodyLaser && id !== 'civilian_carry_walk') {
      out.lShoulderX = -1.15;
      out.rShoulderX = -1.15;
      out.lElbowX = -1.25;
      out.rElbowX = -1.25;
      out.lShoulderZ = 0.25;
      out.rShoulderZ = -0.25;
    }
  }
}
