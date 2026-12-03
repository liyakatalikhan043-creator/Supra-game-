export type GameScreen = 'splash' | 'menu' | 'playing' | 'paused' | 'gameover' | 'victory';

export type AtmospherePreset = 'golden_hour' | 'midnight_neon' | 'apex_noon';

export type CameraMode = 'standard' | 'close' | 'wide';

export type SuitFinishId =
  | 'obsidian_violet'
  | 'crimson_vanguard'
  | 'arctic_titanium'
  | 'emerald_quantum';

export type AssetSlot = 'hero' | 'enemy' | 'boss' | 'vehicle';

export interface AssetSlotInfo {
  slot: AssetSlot;
  label: string;
  fileName: string | null;
  source: 'default' | 'public_glb' | 'custom_glb';
  clipCount: number;
  mappedCount: number;
}

export interface GameSettings {
  touchControls: boolean;
  mobileOptimized: boolean;
  showAnimDebugger: boolean;
  atmosphere: AtmospherePreset;
  soundEnabled: boolean;
  masterVolume: number;
  cameraSensitivity: number;
  invertY: boolean;
  bloomEnabled: boolean;
}

export interface UpgradeState {
  armorLevel: number;
  reactorLevel: number;
  opticsLevel: number;
  hydraulicsLevel: number;
  powersLevel: number;
  suitFinish: SuitFinishId;
}

export interface MissionState {
  id: string;
  title: string;
  description: string;
  district: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardRep: number;
  started: boolean;
  completed: boolean;
  isMini?: boolean;
  waypoint: [number, number, number];
}

export interface LockTargetHud {
  name: string;
  hp: number;
  maxHp: number;
  screenX: number;
  screenY: number;
  visible: boolean;
  distance: number;
}

export interface BossHudInfo {
  name: string;
  hp: number;
  maxHp: number;
  enraged: boolean;
  distance: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'civilian' | 'rescue' | 'vehicle' | 'medpad' | 'mission' | 'mini_mission';
}

export interface MinimapData {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  apexMeter: number;
  overdriveActive: boolean;
  overdriveTimer: number;
  coins: number;
  reputation: number;
  reputationRank: string;
  district: string;
  speedKmh: number;
  altitudeM: number;
  isFlying: boolean;
  isSupersonic: boolean;
  isAiming: boolean;
  isFiringLaser: boolean;
  cameraMode: CameraMode;
  heldObjectName: string | null;
  carryingPerson: boolean;
  canCarryPerson: boolean;
  actionPrompt: string | null;
  comboCount: number;
  cooldowns: {
    megaPunch: number;
    dodge: number;
  };
  maxCooldowns: {
    megaPunch: number;
    dodge: number;
  };
  activeMission: MissionState | null;
  miniMissions: MissionState[];
  nearestMarkerHint: string | null;
  allMissionsCompleted: boolean;
  lockTarget: LockTargetHud | null;
  bossInfo: BossHudInfo | null;
  minimap: MinimapData;
  animIndex: number;
  animName: string;
  animSource: 'GLB' | 'Procedural';
  fps: number;
  statusBanner: string | null;
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  flyVert: number;
  sprint: boolean;
  firingLaser: boolean;
}

const isTouchDevice =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900);

export const DEFAULT_SETTINGS: GameSettings = {
  touchControls: isTouchDevice,
  mobileOptimized: isTouchDevice,
  showAnimDebugger: false,
  atmosphere: 'apex_noon',
  soundEnabled: true,
  masterVolume: 0.7,
  cameraSensitivity: 1.0,
  invertY: false,
  bloomEnabled: true,
};

export const DEFAULT_UPGRADES: UpgradeState = {
  armorLevel: 1,
  reactorLevel: 1,
  opticsLevel: 1,
  hydraulicsLevel: 1,
  powersLevel: 1,
  suitFinish: 'obsidian_violet',
};
