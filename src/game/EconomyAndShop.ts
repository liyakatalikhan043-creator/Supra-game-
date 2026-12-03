import * as THREE from 'three';
import type { MissionState, SuitFinishId, UpgradeState } from './types';
import { DEFAULT_UPGRADES } from './types';

export interface ShopItemDef {
  key: keyof Omit<UpgradeState, 'suitFinish'>;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  {
    key: 'armorLevel',
    name: 'Apex Titanium Plating',
    description: 'Increases Max Health (+45 HP per level) and reduces incoming damage.',
    maxLevel: 6,
    baseCost: 150,
    costStep: 120,
  },
  {
    key: 'reactorLevel',
    name: 'Solar Reactor Core',
    description: 'Boosts Max Energy (+30 EN) and accelerates energy regeneration.',
    maxLevel: 6,
    baseCost: 140,
    costStep: 110,
  },
  {
    key: 'opticsLevel',
    name: 'Thermal Optic Overclock',
    description: 'Amplifies Dual Laser & Triple-Beam damage (+28% per level).',
    maxLevel: 6,
    baseCost: 180,
    costStep: 140,
  },
  {
    key: 'hydraulicsLevel',
    name: 'Hyper-Strength Hydraulics',
    description: 'Boosts melee shockwave punches, launch impulse, and thrown vehicle blast.',
    maxLevel: 6,
    baseCost: 170,
    costStep: 130,
  },
  {
    key: 'powersLevel',
    name: 'Titan Shockwave Matrix',
    description: 'Increases Super Strength Smash & Slam shockwave damage and shortens cooldown.',
    maxLevel: 6,
    baseCost: 180,
    costStep: 140,
  },
];

const INITIAL_MISSIONS: MissionState[] = [
  {
    id: 'm1_downtown_patrol',
    title: 'Midtown Manhattan Patrol',
    description: 'Go to the Midtown marker to engage and defeat 4 rogue Drones & Enforcers.',
    district: 'Midtown Manhattan',
    progress: 0,
    target: 4,
    rewardCoins: 220,
    rewardRep: 180,
    started: false,
    completed: false,
    isMini: false,
    waypoint: [90, 2, -45],
  },
  {
    id: 'm2_dockyard_hack',
    title: 'Dockyard Overthrow',
    description: 'Reach the Industrial Docks marker and smash 3 raiders or hack the Security Terminal [F].',
    district: 'Industrial Docks',
    progress: 0,
    target: 3,
    rewardCoins: 260,
    rewardRep: 220,
    started: false,
    completed: false,
    isMini: false,
    waypoint: [-132, 2, 72],
  },
  {
    id: 'm3_civilian_rescue',
    title: 'Manhattan Rescue',
    description: 'Enter the Times Plaza Rescue marker and carry 2 citizens [F] safely to the green Med-Pad.',
    district: 'Times Pride Plaza',
    progress: 0,
    target: 2,
    rewardCoins: 300,
    rewardRep: 320,
    started: false,
    completed: false,
    isMini: false,
    waypoint: [22, 2, -8],
  },
  {
    id: 'm4_skyline_coins',
    title: 'Skyline Apex Surge',
    description: 'Reach the Park North marker and collect 8 Apex Coins across New York City.',
    district: 'New York City',
    progress: 0,
    target: 8,
    rewardCoins: 240,
    rewardRep: 200,
    started: false,
    completed: false,
    isMini: false,
    waypoint: [45, 2, 90],
  },
  {
    id: 'm5_titan_takedown',
    title: 'Protocol: Titan Takedown',
    description: 'Enter the Reactor District marker and destroy the Apex Titan Boss Mech.',
    district: 'Reactor District',
    progress: 0,
    target: 1,
    rewardCoins: 650,
    rewardRep: 600,
    started: false,
    completed: false,
    isMini: false,
    waypoint: [-145, 2, -145],
  },
];

const INITIAL_MINI_MISSIONS: MissionState[] = [
  {
    id: 'mini_beach_drones',
    title: 'Boardwalk Recon Sweep',
    description: 'Mini-Mission: Destroy 3 Assault Drones patrolling South Beach.',
    district: 'South Beach Boardwalk',
    progress: 0,
    target: 3,
    rewardCoins: 160,
    rewardRep: 140,
    started: false,
    completed: false,
    isMini: true,
    waypoint: [35, 2, 206],
  },
  {
    id: 'mini_park_squad',
    title: 'Central Park Ambush',
    description: 'Mini-Mission: Neutralize 3 Enforcers & Drones in Central Park.',
    district: 'Central Park',
    progress: 0,
    target: 3,
    rewardCoins: 180,
    rewardRep: 160,
    started: false,
    completed: false,
    isMini: true,
    waypoint: [16, 2, 108],
  },
  {
    id: 'mini_eastside_convoy',
    title: 'Eastside Strike Squad',
    description: 'Mini-Mission: Defeat 4 hostile units on the East Manhattan avenues.',
    district: 'Midtown East',
    progress: 0,
    target: 4,
    rewardCoins: 210,
    rewardRep: 190,
    started: false,
    completed: false,
    isMini: true,
    waypoint: [135, 2, -45],
  },
  {
    id: 'mini_skyline_ambush',
    title: 'Westside Rooftop Raid',
    description: 'Mini-Mission: Clear 3 Sky-Drones & Enforcers on West Midtown.',
    district: 'Midtown West',
    progress: 0,
    target: 3,
    rewardCoins: 175,
    rewardRep: 150,
    started: false,
    completed: false,
    isMini: true,
    waypoint: [-90, 2, -45],
  },
];

export class EconomyAndShop {
  public coins = 250;
  public reputation = 0;
  public upgrades: UpgradeState = { ...DEFAULT_UPGRADES };
  public missions: MissionState[] = INITIAL_MISSIONS.map((m) => ({ ...m }));
  public miniMissions: MissionState[] = INITIAL_MINI_MISSIONS.map((m) => ({ ...m }));
  public activeMissionIndex = 0;

  constructor() {
    this.load();
  }

  public getReputationRank(): string {
    if (this.reputation >= 1400) return 'Apex Legend';
    if (this.reputation >= 900) return 'Vanguard';
    if (this.reputation >= 500) return 'Guardian';
    if (this.reputation >= 200) return 'Protector';
    return 'Citizen';
  }

  public getActiveMission(): MissionState | null {
    const startedMain = this.missions.find((m) => m.started && !m.completed);
    if (startedMain) return startedMain;
    const startedMini = this.miniMissions.find((m) => m.started && !m.completed);
    if (startedMini) return startedMini;
    return this.missions.find((m) => !m.completed) || this.miniMissions.find((m) => !m.completed) || null;
  }

  public getAllMissionsList(): MissionState[] {
    return [...this.missions, ...this.miniMissions];
  }

  public getNearestMarkerHint(pos: THREE.Vector3): string | null {
    let best: MissionState | null = null;
    let bestD = Infinity;
    for (const m of this.getAllMissionsList()) {
      if (m.completed || m.started) continue;
      const d = Math.hypot(pos.x - m.waypoint[0], pos.z - m.waypoint[2]);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    if (!best) return null;
    const tag = best.isMini ? 'Mini' : 'Mission';
    return `${tag}: ${best.title} (${Math.round(bestD)}m)`;
  }

  public checkMarkerTrigger(pos: THREE.Vector3): MissionState | null {
    for (const m of this.getAllMissionsList()) {
      if (m.completed || m.started) continue;
      const d = Math.hypot(pos.x - m.waypoint[0], pos.z - m.waypoint[2]);
      if (d < 11.5) {
        m.started = true;
        if (!m.isMini) {
          const idx = this.missions.findIndex((x) => x.id === m.id);
          if (idx >= 0) this.activeMissionIndex = idx;
        }
        return m;
      }
    }
    return null;
  }

  public allMissionsCompleted(): boolean {
    return this.missions.every((m) => m.completed);
  }

  public addCoins(amount: number): void {
    this.coins += Math.max(0, Math.round(amount));
    this.save();
  }

  public addReputation(amount: number): void {
    this.reputation = Math.max(0, Math.round(this.reputation + amount));
    this.save();
  }

  public getUpgradeCost(def: ShopItemDef): number {
    const lvl = this.upgrades[def.key];
    return def.baseCost + (lvl - 1) * def.costStep;
  }

  public purchaseUpgrade(key: keyof Omit<UpgradeState, 'suitFinish'>): boolean {
    const def = SHOP_ITEMS.find((s) => s.key === key);
    if (!def) return false;
    const current = this.upgrades[key];
    if (current >= def.maxLevel) return false;
    const cost = this.getUpgradeCost(def);
    if (this.coins < cost) return false;
    this.coins -= cost;
    this.upgrades[key] = current + 1;
    this.save();
    return true;
  }

  public setSuitFinish(finish: SuitFinishId): void {
    this.upgrades.suitFinish = finish;
    this.save();
  }

  public recordMissionProgress(missionId: string, amount = 1): { completedMission: MissionState | null } {
    const targetMission = this.getAllMissionsList().find((m) => m.id === missionId && m.started && !m.completed);
    if (!targetMission) return { completedMission: null };

    targetMission.progress = Math.min(targetMission.target, targetMission.progress + amount);
    if (targetMission.progress >= targetMission.target) {
      targetMission.completed = true;
      this.addCoins(targetMission.rewardCoins);
      this.addReputation(targetMission.rewardRep);
      const nextIdx = this.missions.findIndex((m) => !m.completed);
      if (nextIdx >= 0) this.activeMissionIndex = nextIdx;
      this.save();
      return { completedMission: targetMission };
    }
    this.save();
    return { completedMission: null };
  }

  public recordEvent(
    event: 'enemy_downtown' | 'dock_action' | 'civilian_rescued' | 'coin_collected' | 'boss_defeated',
    amount = 1,
  ): { completedMission: MissionState | null } {
    const idMap: Record<typeof event, string> = {
      enemy_downtown: 'm1_downtown_patrol',
      dock_action: 'm2_dockyard_hack',
      civilian_rescued: 'm3_civilian_rescue',
      coin_collected: 'm4_skyline_coins',
      boss_defeated: 'm5_titan_takedown',
    };
    return this.recordMissionProgress(idMap[event], amount);
  }

  public resetMissions(): void {
    this.missions = INITIAL_MISSIONS.map((m) => ({ ...m }));
    this.miniMissions = INITIAL_MINI_MISSIONS.map((m) => ({ ...m }));
    this.activeMissionIndex = 0;
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(
        'overpeak_save_v1',
        JSON.stringify({
          coins: this.coins,
          reputation: this.reputation,
          upgrades: this.upgrades,
        }),
      );
    } catch {
      // ignore storage failure
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem('overpeak_save_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.coins === 'number') this.coins = parsed.coins;
      if (typeof parsed.reputation === 'number') this.reputation = parsed.reputation;
      if (parsed.upgrades) {
        this.upgrades = { ...DEFAULT_UPGRADES, ...parsed.upgrades };
      }
    } catch {
      // ignore parse errors
    }
  }
}
