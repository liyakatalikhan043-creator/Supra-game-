import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';

import type {
  AssetSlot,
  AssetSlotInfo,
  GameScreen,
  GameSettings,
  HudSnapshot,
  MinimapBlip,
  MissionState,
  SuitFinishId,
  TouchInputState,
  UpgradeState,
} from './types';
import { DEFAULT_SETTINGS } from './types';
import { AudioSynth } from './AudioSynth';
import { MaterialLibrary } from './MaterialLibrary';
import { AssetLoader } from './AssetLoader';
import { PrismWorld, type WorldProp } from './World';
import { EnemyAIManager, type EnemyUnit } from './EnemyAI';
import { CombatLasersAndStrength } from './CombatLasersAndStrength';
import { EconomyAndShop } from './EconomyAndShop';
import { PlayerController } from './PlayerController';

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _projVec = new THREE.Vector3();

export class OverpeakEngine {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private vignettePass: ShaderPass | null = null;
  private isSoftwareGl = false;

  private physicsWorld!: CANNON.World;
  public audio = new AudioSynth();
  public mats!: MaterialLibrary;
  public assets = new AssetLoader();
  public world!: PrismWorld;
  public enemies!: EnemyAIManager;
  public combat!: CombatLasersAndStrength;
  public economy = new EconomyAndShop();
  public player!: PlayerController;

  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private screen: GameScreen = 'splash';
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private hitstopTimer = 0;
  private cameraShake = 0;
  private pointerLocked = false;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  public autoRotatedLandscape = false;

  public touchInput: TouchInputState = {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    flyVert: 0,
    sprint: false,
    firingLaser: false,
  };

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onScreenChange: (screen: GameScreen) => void;
  private onAssetsChanged: (slots: AssetSlotInfo[]) => void;

  constructor(
    private mountEl: HTMLDivElement,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onScreenChange: (screen: GameScreen) => void;
      onAssetsChanged: (slots: AssetSlotInfo[]) => void;
    },
  ) {
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onScreenChange = callbacks.onScreenChange;
    this.onAssetsChanged = callbacks.onAssetsChanged;

    this.initRendererAndScene();
    this.initGameSystems();
    this.bindInputEvents();
    void this.loadStartupModels();
    this.startLoop();
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = this.detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.mountEl.clientWidth || window.innerWidth, this.mountEl.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.mountEl.appendChild(canvas);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.25, 1300);

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.28, 1.35);
      this.composer.addPass(this.bloomPass);
      this.vignettePass = new ShaderPass(VignetteShader);
      this.vignettePass.uniforms['offset'].value = 0.95;
      this.vignettePass.uniforms['darkness'].value = 0.6;
      this.composer.addPass(this.vignettePass);
      this.composer.addPass(new OutputPass());
    }
  }

  private initGameSystems(): void {
    this.physicsWorld = new CANNON.World({
      gravity: new CANNON.Vec3(0, -24, 0),
    });
    this.physicsWorld.broadphase = new CANNON.SAPBroadphase(this.physicsWorld);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = new MaterialLibrary(maxAniso, this.isSoftwareGl);
    this.mats.applySuitFinish(this.economy.upgrades.suitFinish);

    this.world = new PrismWorld(this.scene, this.physicsWorld, this.mats, this.assets, this.isSoftwareGl);
    this.enemies = new EnemyAIManager(this.scene, this.world, this.assets, this.mats);
    this.combat = new CombatLasersAndStrength(this.scene, this.world, this.enemies, this.audio);
    this.player = new PlayerController(
      this.scene,
      this.assets,
      this.mats,
      this.world,
      this.enemies,
      this.combat,
      this.economy,
      this.audio,
    );

    this.enemies.onGoreImpact = (pos, dir, intensity, spawnPool) => {
      this.combat.spawnBloodAndGore(pos, dir, intensity, spawnPool);
    };
    this.enemies.onNpcKilled = () => {
      this.player.gainApex(5);
      this.cameraShake = Math.max(this.cameraShake, 0.28);
    };
    this.world.onBuildingDamaged = (pos, heavy) => {
      this.combat.spawnBuildingDebris(pos, heavy);
    };
    this.world.onBuildingCollapsed = (b) => {
      this.combat.triggerBuildingCollapseFX(b);
      this.cameraShake = Math.max(this.cameraShake, 1.35);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
      this.player.setBanner('BUILDING DEMOLISHED!', 2.4);
    };

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private async loadStartupModels(): Promise<void> {
    await this.assets.tryLoadStartupAssets();
    if (this.disposed) return;
    if (this.assets.getCustomAsset('hero')) {
      this.player.rebuildHeroModel();
    }
    if (this.assets.getCustomAsset('enemy')) {
      this.enemies.refreshEnemySlot();
    }
    if (this.assets.getCustomAsset('boss')) {
      this.enemies.refreshBossSlot();
    }
    if (this.assets.getCustomAsset('vehicle')) {
      this.world.refreshVehicleSlot(this.assets);
    }
    this.onAssetsChanged(this.assets.getSlotInfos());
  }

  private onKeyDownBound = (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.screen === 'playing') {
        e.preventDefault();
        this.setScreen('paused');
        return;
      } else if (this.screen === 'paused') {
        e.preventDefault();
        this.setScreen('playing');
        return;
      }
    }
    if (this.screen !== 'playing') return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    this.audio.unlock();
    this.player.handleKeyDown(e.code, this.elapsed, this.camera, {
      onEnemyDefeated: this.handleEnemyDefeated,
      onHitStop: () => {
        this.hitstopTimer = 0.045;
        this.cameraShake = Math.max(this.cameraShake, 0.55);
      },
      onHeavyShake: () => {
        this.hitstopTimer = 0.055;
        this.cameraShake = Math.max(this.cameraShake, 0.95);
      },
    });
  };

  private onKeyUpBound = (e: KeyboardEvent) => {
    this.player.handleKeyUp(e.code);
  };

  private onBlurBound = () => {
    this.player.heldKeys.clear();
    this.player.mouseButtons.left = false;
    this.player.mouseButtons.right = false;
  };

  private onMouseDownBound = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-hud-interactive="true"]')) return;

    this.audio.unlock();
    if (e.button === 0) {
      this.player.mouseButtons.left = true;
      this.isDraggingCamera = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.player.triggerPrimaryAttack(this.camera, {
        onEnemyDefeated: this.handleEnemyDefeated,
        onHitStop: () => {
          this.hitstopTimer = 0.045;
          this.cameraShake = Math.max(this.cameraShake, 0.5);
        },
      });
    } else if (e.button === 2) {
      this.player.mouseButtons.right = true;
      this.isDraggingCamera = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }

    // Attempt PointerLock seamlessly when clicking canvas in desktop mode
    if (!this.settings.touchControls && !this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        void (this.renderer.domElement.requestPointerLock() as unknown as Promise<void>)?.catch?.(() => {});
      } catch {
        // Fallback drag-look already active
      }
    }
  };

  private onMouseUpBound = (e: MouseEvent) => {
    if (e.button === 0) this.player.mouseButtons.left = false;
    if (e.button === 2) this.player.mouseButtons.right = false;
    if (!this.player.mouseButtons.left && !this.player.mouseButtons.right) {
      this.isDraggingCamera = false;
    }
  };

  private onMouseMoveBound = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    const sens = 0.0024 * this.settings.cameraSensitivity;
    const ySign = this.settings.invertY ? -1 : 1;

    if (this.pointerLocked) {
      this.player.camYaw -= e.movementX * sens;
      this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + e.movementY * sens * ySign, -0.55, 1.15);
    } else if (this.isDraggingCamera || e.buttons > 0) {
      const rawDx = e.clientX - this.lastPointerX;
      const rawDy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const dx = this.autoRotatedLandscape ? rawDy : rawDx;
      const dy = this.autoRotatedLandscape ? -rawDx : rawDy;
      this.player.camYaw -= dx * sens * 1.4;
      this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + dy * sens * 1.4 * ySign, -0.55, 1.15);
    }
  };

  private onContextMenuBound = (e: MouseEvent) => {
    if (this.screen === 'playing') e.preventDefault();
  };

  private onPointerLockChangeBound = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onResizeBound = () => {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private onTouchStartBound = (e: TouchEvent) => {
    if (this.screen !== 'playing') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-hud-interactive="true"]')) return;
    if (this.activeTouchId !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    this.audio.unlock();
    this.activeTouchId = t.identifier;
    this.lastTouchX = t.clientX;
    this.lastTouchY = t.clientY;
  };

  public setAutoRotatedLandscape(val: boolean): void {
    this.autoRotatedLandscape = val;
    this.onResizeBound();
    requestAnimationFrame(() => {
      if (!this.disposed) this.onResizeBound();
    });
  }

  private onTouchMoveBound = (e: TouchEvent) => {
    if (this.screen !== 'playing' || this.activeTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.activeTouchId) {
        const rawDx = t.clientX - this.lastTouchX;
        const rawDy = t.clientY - this.lastTouchY;
        this.lastTouchX = t.clientX;
        this.lastTouchY = t.clientY;
        const dx = this.autoRotatedLandscape ? rawDy : rawDx;
        const dy = this.autoRotatedLandscape ? -rawDx : rawDy;
        const sens = 0.0046 * this.settings.cameraSensitivity;
        const ySign = this.settings.invertY ? -1 : 1;
        this.player.camYaw -= dx * sens;
        this.player.camPitch = THREE.MathUtils.clamp(this.player.camPitch + dy * sens * ySign, -0.68, 1.15);
        break;
      }
    }
  };

  private onTouchEndBound = (e: TouchEvent) => {
    if (this.activeTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.activeTouchId) {
        this.activeTouchId = null;
        break;
      }
    }
  };

  private bindInputEvents(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('resize', this.onResizeBound);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('touchstart', this.onTouchStartBound, { passive: true });
    canvas.addEventListener('touchmove', this.onTouchMoveBound, { passive: true });
    canvas.addEventListener('touchend', this.onTouchEndBound, { passive: true });
    canvas.addEventListener('touchcancel', this.onTouchEndBound, { passive: true });
  }

  private handleEnemyDefeated = (e: EnemyUnit) => {
    const coins = e.kind === 'boss' ? 400 : e.kind === 'soldier' ? 45 : 35;
    const rep = e.kind === 'boss' ? 450 : 50;
    this.world.spawnDroppedCoins(e.position, e.kind === 'boss' ? 10 : 3, Math.round(coins / (e.kind === 'boss' ? 10 : 3)));
    this.economy.addReputation(rep);
    this.player.gainApex(e.kind === 'boss' ? 100 : 18);
    this.cameraShake = Math.max(this.cameraShake, e.kind === 'boss' ? 1.1 : 0.35);

    if (e.kind === 'boss') {
      const res = this.economy.recordEvent('boss_defeated', 1);
      this.audio.playOverdrive();
      this.player.setBanner(
        res.completedMission
          ? `MISSION COMPLETE: ${res.completedMission.title} (+${res.completedMission.rewardCoins}c · +${res.completedMission.rewardRep} Rep)!`
          : 'APEX TITAN DESTROYED! +400 Coins · +450 Rep',
        4.0,
      );
      if (this.economy.allMissionsCompleted()) {
        window.setTimeout(() => {
          if (!this.disposed && this.screen === 'playing') {
            this.setScreen('victory');
          }
        }, 1600);
      }
      return;
    }

    if (e.missionId && e.missionId !== 'escort') {
      const res = this.economy.recordMissionProgress(e.missionId, 1);
      if (res.completedMission) {
        const tag = res.completedMission.isMini ? 'MINI-MISSION COMPLETE' : 'MISSION COMPLETE';
        this.player.setBanner(
          `${tag}: ${res.completedMission.title} (+${res.completedMission.rewardCoins}c · +${res.completedMission.rewardRep} Rep)!`,
          3.4,
        );
        this.audio.playUpgrade();
        if (this.economy.allMissionsCompleted()) {
          window.setTimeout(() => {
            if (!this.disposed && this.screen === 'playing') {
              this.setScreen('victory');
            }
          }, 1600);
        }
      }
    }
  };

  private handleVehicleExploded = (_prop: WorldProp) => {
    this.cameraShake = Math.max(this.cameraShake, 0.7);
    this.economy.addReputation(15);
    this.player.gainApex(10);
  };

  public setScreen(next: GameScreen): void {
    this.screen = next;
    this.onScreenChange(next);
    if (next !== 'playing') {
      this.player.heldKeys.clear();
      this.player.mouseButtons.left = false;
      this.player.mouseButtons.right = false;
      this.audio.setLaserActive(false, false);
      this.audio.setFlightWind(0);
      this.audio.setMusicMode(next === 'gameover' ? 'off' : 'menu');
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } else {
      this.audio.unlock();
      this.audio.setMusicMode(this.enemies.enemies.some((e) => !e.dead) ? 'combat' : 'roam');
      this.emitHudSnapshot();
    }
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.world.setAtmosphere(next.atmosphere);
    this.world.setPhoneShadowBudget(next.mobileOptimized);
    this.audio.setConfig(next.soundEnabled, next.masterVolume);
    if (this.bloomPass) {
      this.bloomPass.enabled = next.bloomEnabled;
    }
    const targetDpr = this.isSoftwareGl
      ? 1
      : next.mobileOptimized
        ? Math.min(window.devicePixelRatio, 1.35)
        : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(targetDpr);
    this.onResizeBound();
  }

  public async uploadAssetSlot(slot: AssetSlot, file: File): Promise<AssetSlotInfo[]> {
    await this.assets.uploadGlbFile(slot, file);
    if (slot === 'hero') this.player.rebuildHeroModel();
    if (slot === 'enemy') this.enemies.refreshEnemySlot();
    if (slot === 'boss') this.enemies.refreshBossSlot();
    if (slot === 'vehicle') this.world.refreshVehicleSlot(this.assets);
    const infos = this.assets.getSlotInfos();
    this.onAssetsChanged(infos);
    return infos;
  }

  public async clearAssetSlot(slot: AssetSlot): Promise<AssetSlotInfo[]> {
    await this.assets.clearSlot(slot);
    if (slot === 'hero') this.player.rebuildHeroModel();
    if (slot === 'enemy') this.enemies.refreshEnemySlot();
    if (slot === 'boss') this.enemies.refreshBossSlot();
    if (slot === 'vehicle') this.world.refreshVehicleSlot(this.assets);
    const infos = this.assets.getSlotInfos();
    this.onAssetsChanged(infos);
    return infos;
  }

  public purchaseUpgrade(key: keyof Omit<UpgradeState, 'suitFinish'>): boolean {
    const ok = this.economy.purchaseUpgrade(key);
    if (ok) {
      this.audio.playUpgrade();
      this.player.syncMaxStats();
      this.emitHudSnapshot();
    }
    return ok;
  }

  public setSuitFinish(finish: SuitFinishId): void {
    this.economy.setSuitFinish(finish);
    this.mats.applySuitFinish(finish);
    this.audio.playUiClick();
  }

  public respawnHero(): void {
    this.player.resetForNewRun();
    this.setScreen('playing');
  }

  public restartCampaign(): void {
    this.world.resetWorldDestruction();
    this.enemies.clearAllEnemies();
    this.economy.resetMissions();
    this.player.resetForNewRun();
    this.setScreen('playing');
  }

  public previewAnimationState(stateId: string): void {
    this.player.anim.setState(stateId, true);
    this.emitHudSnapshot();
  }

  public triggerTouchAction(
    action:
      | 'jump'
      | 'fly'
      | 'slam'
      | 'melee'
      | 'smash'
      | 'grab'
      | 'carry'
      | 'cycleCamera'
      | 'dodge'
      | 'overdrive'
      | 'interact',
  ): void {
    this.audio.unlock();
    if (action === 'jump') {
      if (!this.player.isFlying && this.player.isGrounded) {
        this.player.isGrounded = false;
        this.player.velocity.y = 14.5;
        this.player.anim.setState('jump_launch', true);
      }
    } else if (action === 'fly') {
      this.player.toggleFlight();
    } else if (action === 'slam') {
      if (!this.player.isGrounded) {
        this.player.isFlying = false;
        this.player.velocity.y = -46;
        this.player.anim.setState('fly_nose_dive', true);
      }
    } else if (action === 'melee') {
      this.player.triggerPrimaryAttack(this.camera, {
        onEnemyDefeated: this.handleEnemyDefeated,
        onHitStop: () => {
          this.hitstopTimer = 0.045;
          this.cameraShake = Math.max(this.cameraShake, 0.5);
        },
      });
    } else if (action === 'smash') {
      this.player.triggerSuperStrengthSmash(this.handleEnemyDefeated, () => {
        this.hitstopTimer = 0.055;
        this.cameraShake = Math.max(this.cameraShake, 0.95);
      });
    } else if (action === 'grab') {
      this.player.triggerStrengthGrabOrThrow(this.camera);
    } else if (action === 'carry' || action === 'interact') {
      this.player.triggerInteract(this.handleEnemyDefeated);
    } else if (action === 'cycleCamera') {
      this.player.cycleCameraMode();
    } else if (action === 'dodge') {
      this.player.triggerDodge();
    } else if (action === 'overdrive') {
      this.player.triggerOverdrive();
    }
    this.emitHudSnapshot();
  }

  public getMissions(): MissionState[] {
    return this.economy.getAllMissionsList();
  }

  public getUpgrades(): UpgradeState {
    return { ...this.economy.upgrades };
  }

  public getMinimapLayout(): {
    buildings: Array<{ x: number; z: number; w: number; d: number }>;
    grass: Array<{ x: number; z: number; w: number; d: number }>;
  } {
    return this.world.getMinimapStaticLayout();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.stepSimulation(dt);
      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    if (this.screen === 'splash' || this.screen === 'menu') {
      // Atmospheric live-world orbital camera pan around the Hero & Apex Spire
      const orbitA = this.elapsed * 0.24;
      const hp = this.player.position;
      this.camera.position.set(
        hp.x + Math.sin(orbitA) * 4.5,
        hp.y + 1.9 + Math.sin(this.elapsed * 0.5) * 0.25,
        hp.z + Math.cos(orbitA) * 4.5,
      );
      this.camera.lookAt(hp.x, hp.y + 1.25, hp.z);
      this.player.anim.setState('idle_heroic');
      this.player.anim.update(dt, this.player.rigJoints, {
        bankAngle: 0,
        aimPitch: 0,
        upperBodyLaser: false,
        holdingHeavy: false,
        speedNorm: 0,
      });
      this.world.update(dt, this.elapsed, hp);
      this.world.updateSunAnchor(hp);
      return;
    }

    if (this.screen !== 'playing') return;

    // Touch camera look deltas
    if (this.touchInput.lookDeltaX !== 0 || this.touchInput.lookDeltaY !== 0) {
      const sens = 0.004 * this.settings.cameraSensitivity;
      this.player.camYaw -= this.touchInput.lookDeltaX * sens;
      this.player.camPitch = THREE.MathUtils.clamp(
        this.player.camPitch + this.touchInput.lookDeltaY * sens * (this.settings.invertY ? -1 : 1),
        -0.55,
        1.15,
      );
      this.touchInput.lookDeltaX = 0;
      this.touchInput.lookDeltaY = 0;
    }

    // Hitstop pause on mega-impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
      this.updateThirdPersonCamera(dt);
      return;
    }

    this.physicsWorld.step(1 / 60, dt, 3);
    this.world.update(dt, this.elapsed, this.player.position);
    this.world.updateMissionMarkers(this.elapsed, this.economy.getAllMissionsList());
    this.world.updateSunAnchor(this.player.position);

    const startedMission = this.economy.checkMarkerTrigger(this.player.position);
    if (startedMission) {
      if (startedMission.id === 'm3_civilian_rescue') {
        this.enemies.ensureRescueCivilians();
      } else if (startedMission.id === 'm4_skyline_coins') {
        this.world.spawnDroppedCoins(this.player.position.clone(), 8, 25);
      } else {
        this.enemies.spawnMissionWave(startedMission.id, startedMission.waypoint);
      }
      this.audio.playUpgrade();
      const tag = startedMission.isMini ? 'MINI-MISSION STARTED' : 'MISSION STARTED';
      this.player.setBanner(`${tag}: ${startedMission.title}!`, 3.2);
    }

    this.player.update(dt, this.elapsed, this.camera, this.touchInput, {
      onEnemyDefeated: this.handleEnemyDefeated,
      onVehicleExploded: this.handleVehicleExploded,
      onHeavyShake: () => {
        this.hitstopTimer = 0.05;
        this.cameraShake = Math.max(this.cameraShake, 0.95);
      },
    });

    this.enemies.update(
      dt,
      this.elapsed,
      this.player.position,
      this.economy.reputation,
      (dmg) => {
        const died = this.player.takeDamage(dmg);
        this.cameraShake = Math.max(this.cameraShake, 0.3);
        if (died) {
          this.player.anim.setState('death_collapse', true);
          this.setScreen('gameover');
        }
      },
      this.handleEnemyDefeated,
    );

    this.combat.update(dt, this.handleEnemyDefeated, this.handleVehicleExploded, () => {
      this.cameraShake = Math.max(this.cameraShake, 0.75);
    });

    this.updateThirdPersonCamera(dt);

    // Vignette intensity during supersonic flight or low health
    if (this.vignettePass) {
      const lowHp = this.player.hp < this.player.maxHp * 0.3 ? 1.25 : 0.65;
      const superV = this.player.isSupersonic ? 1.15 : lowHp;
      this.vignettePass.uniforms['darkness'].value = THREE.MathUtils.damp(
        this.vignettePass.uniforms['darkness'].value,
        superV,
        6,
        dt,
      );
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      const inCombat = this.enemies.enemies.some((e) => !e.dead);
      this.audio.setMusicMode(inCombat ? 'combat' : 'roam');
      this.emitHudSnapshot();
    }
  }

  private updateThirdPersonCamera(dt: number): void {
    const p = this.player;
    const isAim = p.isAiming || p.isFiringLaser;

    let dist = isAim ? 3.5 : p.isSupersonic ? 7.8 : p.isFlying ? 6.4 : 5.2;
    let shoulderOffset = isAim ? 0.85 : 0.42;
    let targetFov = p.isSupersonic ? 78 : isAim ? 50 : 62;
    let lookY = isAim ? 1.58 : 1.45;

    if (p.cameraMode === 'close') {
      dist = isAim ? 2.0 : p.isSupersonic ? 3.4 : 2.55;
      shoulderOffset = isAim ? 0.62 : 0.54;
      targetFov = p.isSupersonic ? 68 : 54;
      lookY = 1.52;
    } else if (p.cameraMode === 'wide') {
      dist = isAim ? 4.4 : p.isSupersonic ? 9.6 : 7.8;
      shoulderOffset = isAim ? 0.7 : 0.25;
      targetFov = p.isSupersonic ? 82 : 68;
      lookY = 1.45;
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }

    const camRightX = Math.cos(p.camYaw) * shoulderOffset;
    const camRightZ = -Math.sin(p.camYaw) * shoulderOffset;

    _camTarget.set(
      p.position.x + camRightX,
      p.position.y + lookY,
      p.position.z + camRightZ,
    );

    const horiz = Math.cos(p.camPitch) * dist;
    const vert = Math.sin(p.camPitch) * dist;
    _camDesired.set(
      _camTarget.x + Math.sin(p.camYaw) * horiz,
      Math.max(0.55, _camTarget.y + vert),
      _camTarget.z + Math.cos(p.camYaw) * horiz,
    );

    this.camera.position.lerp(_camDesired, 1 - Math.exp(-16 * dt));

    if (this.cameraShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.45;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.45;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);
    }

    this.camera.lookAt(_camTarget);
  }

  private renderFrame(): void {
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  public emitHudSnapshot(): void {
    const p = this.player;
    const speedKmh = Math.round(p.velocity.length() * 3.6);

    let lockTargetHud = null;
    if (p.lockTarget && !p.lockTarget.dead) {
      _projVec.set(
        p.lockTarget.position.x,
        p.lockTarget.position.y + p.lockTarget.height * 0.65,
        p.lockTarget.position.z,
      );
      _projVec.project(this.camera);
      const visible = _projVec.z < 1 && _projVec.x >= -1 && _projVec.x <= 1 && _projVec.y >= -1 && _projVec.y <= 1;
      lockTargetHud = {
        name: p.lockTarget.name,
        hp: p.lockTarget.hp,
        maxHp: p.lockTarget.maxHp,
        screenX: (_projVec.x * 0.5 + 0.5) * 100,
        screenY: (-_projVec.y * 0.5 + 0.5) * 100,
        visible,
        distance: Math.round(p.lockTarget.position.distanceTo(p.position)),
      };
    }

    const activeMission = this.economy.getActiveMission();
    const blips: MinimapBlip[] = [];
    for (const e of this.enemies.enemies) {
      if (e.dead) continue;
      blips.push({
        x: e.position.x,
        z: e.position.z,
        kind: e.kind === 'boss' ? 'boss' : 'enemy',
      });
    }
    for (const c of this.enemies.civilians) {
      if (c.carried || c.dead || c.heldByPlayer) continue;
      blips.push({
        x: c.position.x,
        z: c.position.z,
        kind: c.needsRescue ? 'rescue' : 'civilian',
      });
    }
    blips.push({
      x: this.world.medPadPosition.x,
      z: this.world.medPadPosition.z,
      kind: 'medpad',
    });
    for (const m of this.economy.missions) {
      if (m.completed) continue;
      blips.push({
        x: m.waypoint[0],
        z: m.waypoint[2],
        kind: 'mission',
      });
    }
    for (const mm of this.economy.miniMissions) {
      if (mm.completed) continue;
      blips.push({
        x: mm.waypoint[0],
        z: mm.waypoint[2],
        kind: 'mini_mission',
      });
    }

    this.onHudUpdate({
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      energy: Math.round(p.energy),
      maxEnergy: p.maxEnergy,
      apexMeter: Math.round(p.apexMeter),
      overdriveActive: p.overdriveActive,
      overdriveTimer: Math.max(0, Number(p.overdriveTimer.toFixed(1))),
      coins: this.economy.coins,
      reputation: this.economy.reputation,
      reputationRank: this.economy.getReputationRank(),
      district: this.world.getDistrictName(p.position),
      speedKmh,
      altitudeM: Math.max(0, Math.round(p.position.y)),
      isFlying: p.isFlying,
      isSupersonic: p.isSupersonic,
      isAiming: p.isAiming,
      isFiringLaser: p.isFiringLaser,
      cameraMode: p.cameraMode,
      heldObjectName:
        this.combat.heldProp?.name ||
        (this.combat.heldEnemy ? this.combat.heldEnemy.name : this.combat.heldCivilian ? 'Citizen' : null),
      carryingPerson: Boolean(p.carriedCivilian),
      canCarryPerson: p.canCarryNearbyPerson(),
      actionPrompt: p.getActionPrompt(),
      comboCount: p.comboCount,
      cooldowns: { ...p.cooldowns },
      maxCooldowns: { ...p.maxCooldowns },
      activeMission: activeMission ? { ...activeMission } : null,
      miniMissions: this.economy.miniMissions.map((m) => ({ ...m })),
      nearestMarkerHint: this.economy.getNearestMarkerHint(p.position),
      allMissionsCompleted: this.economy.allMissionsCompleted(),
      lockTarget: lockTargetHud,
      bossInfo: this.enemies.getBossHudInfo(p.position),
      minimap: {
        playerX: p.position.x,
        playerZ: p.position.z,
        playerYaw: p.yaw,
        blips,
      },
      animIndex: p.anim.currentState.index,
      animName: p.anim.currentState.id,
      animSource: p.anim.getActiveSource(),
      fps: this.currentFps,
      statusBanner: p.getStatusBanner(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('resize', this.onResizeBound);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('touchstart', this.onTouchStartBound);
    canvas.removeEventListener('touchmove', this.onTouchMoveBound);
    canvas.removeEventListener('touchend', this.onTouchEndBound);
    canvas.removeEventListener('touchcancel', this.onTouchEndBound);

    this.audio.dispose();
    this.world.dispose();
    this.mats.dispose();
    this.assets.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
