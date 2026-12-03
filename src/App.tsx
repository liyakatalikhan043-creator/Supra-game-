import { useCallback, useEffect, useRef, useState } from 'react';
import { OverpeakEngine } from './game/Engine';
import {
  DEFAULT_SETTINGS,
  DEFAULT_UPGRADES,
  type AssetSlot,
  type AssetSlotInfo,
  type GameScreen,
  type GameSettings,
  type HudSnapshot,
  type MissionState,
  type SuitFinishId,
  type TouchInputState,
  type UpgradeState,
} from './game/types';
import { BootSplash } from './components/BootSplash';
import { MainMenu } from './components/MainMenu';
import { HUD } from './components/HUD';
import { Modals, type ActiveModalTab } from './components/Modals';

const INITIAL_HUD: HudSnapshot = {
  hp: 250,
  maxHp: 250,
  energy: 150,
  maxEnergy: 150,
  apexMeter: 35,
  overdriveActive: false,
  overdriveTimer: 0,
  coins: 250,
  reputation: 0,
  reputationRank: 'Citizen',
  district: 'Times Pride Plaza',
  speedKmh: 0,
  altitudeM: 0,
  isFlying: false,
  isSupersonic: false,
  isAiming: false,
  isFiringLaser: false,
  cameraMode: 'standard',
  heldObjectName: null,
  carryingPerson: false,
  canCarryPerson: false,
  actionPrompt: null,
  comboCount: 0,
  cooldowns: { megaPunch: 0, dodge: 0 },
  maxCooldowns: { megaPunch: 3.2, dodge: 1.4 },
  activeMission: null,
  miniMissions: [],
  nearestMarkerHint: null,
  allMissionsCompleted: false,
  lockTarget: null,
  bossInfo: null,
  minimap: { playerX: 0, playerZ: 8, playerYaw: Math.PI, blips: [] },
  animIndex: 2,
  animName: 'idle_heroic',
  animSource: 'Procedural',
  fps: 60,
  statusBanner: null,
};

const EMPTY_TOUCH: TouchInputState = {
  moveX: 0,
  moveY: 0,
  lookDeltaX: 0,
  lookDeltaY: 0,
  flyVert: 0,
  sprint: false,
  firingLaser: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OverpeakEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('splash');
  const [modalTab, setModalTab] = useState<ActiveModalTab>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>(() => {
    try {
      const saved = localStorage.getItem('overpeak_settings_v1');
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return { ...DEFAULT_SETTINGS };
  });
  const [upgrades, setUpgrades] = useState<UpgradeState>({ ...DEFAULT_UPGRADES });
  const [missions, setMissions] = useState<MissionState[]>([]);
  const [assetSlots, setAssetSlots] = useState<AssetSlotInfo[]>([]);
  const [minimapLayout, setMinimapLayout] = useState<{
    buildings: Array<{ x: number; z: number; w: number; d: number }>;
    grass: Array<{ x: number; z: number; w: number; d: number }>;
  }>({ buildings: [], grass: [] });
  const [autoRotatedLandscape, setAutoRotatedLandscape] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth && window.innerWidth < 900,
  );

  const tryLockLandscape = useCallback(async (withFullscreen = false) => {
    try {
      if (withFullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      const ori = window.screen?.orientation as unknown as { lock?: (o: string) => Promise<void> };
      if (ori?.lock) {
        await ori.lock('landscape');
      }
    } catch {
      // Orientation lock not supported on all desktop browsers/iframes
    }
  }, []);

  useEffect(() => {
    const checkOrientation = () => {
      const autoRot = window.innerHeight > window.innerWidth && window.innerWidth < 900;
      setAutoRotatedLandscape(autoRot);
      engineRef.current?.setAutoRotatedLandscape(autoRot);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);

    const onFirstGesture = () => {
      void tryLockLandscape(false);
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [tryLockLandscape]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new OverpeakEngine(mount, {
      onHudUpdate: (snap) => setHud(snap),
      onScreenChange: (next) => {
        setScreen(next);
        if (next === 'paused') {
          setModalTab((prev) => prev || 'pause');
          setMissions([...engine.getMissions()]);
          setUpgrades(engine.getUpgrades());
        } else if (next === 'playing') {
          setModalTab(null);
        }
      },
      onAssetsChanged: (slots) => setAssetSlots([...slots]),
    });

    engineRef.current = engine;
    const initAutoRot = window.innerHeight > window.innerWidth && window.innerWidth < 900;
    engine.setAutoRotatedLandscape(initAutoRot);
    engine.applySettings(settings);
    setAssetSlots(engine.assets.getSlotInfos());
    setUpgrades(engine.getUpgrades());
    setMissions([...engine.getMissions()]);
    setMinimapLayout(engine.getMinimapLayout());

    const onKeyB = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' && engineRef.current) {
        if (document.pointerLockElement) document.exitPointerLock?.();
        engineRef.current.setScreen('paused');
        setModalTab('shop');
      }
    };
    window.addEventListener('keydown', onKeyB);

    return () => {
      window.removeEventListener('keydown', onKeyB);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFinishSplash = useCallback(() => {
    engineRef.current?.setScreen('menu');
  }, []);

  const handleStartGame = useCallback(() => {
    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playUiClick();
    const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
    void tryLockLandscape(Boolean(isCoarse));
    setModalTab(null);
    engineRef.current?.setScreen('playing');
  }, [tryLockLandscape]);

  const handleResume = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    setModalTab(null);
    engineRef.current?.setScreen('playing');
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    setModalTab('pause');
    engineRef.current?.setScreen('paused');
  }, []);

  const handleOpenShop = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    setModalTab('shop');
    engineRef.current?.setScreen('paused');
  }, []);

  const handleQuitToMenu = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    setModalTab(null);
    engineRef.current?.setScreen('menu');
  }, []);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.applySettings(next);
    try {
      localStorage.setItem('overpeak_settings_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    handleUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled });
  }, [handleUpdateSettings, settings]);

  const handleToggleAnimDebugger = useCallback(() => {
    handleUpdateSettings({ ...settings, showAnimDebugger: !settings.showAnimDebugger });
  }, [handleUpdateSettings, settings]);

  const handlePurchaseUpgrade = useCallback((key: keyof Omit<UpgradeState, 'suitFinish'>) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.purchaseUpgrade(key)) {
      setUpgrades(eng.getUpgrades());
    }
  }, []);

  const handleSelectSuitFinish = useCallback((finish: SuitFinishId) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setSuitFinish(finish);
    setUpgrades(eng.getUpgrades());
  }, []);

  const handleUploadAsset = useCallback(async (slot: AssetSlot, file: File) => {
    if (!engineRef.current) return;
    const infos = await engineRef.current.uploadAssetSlot(slot, file);
    setAssetSlots([...infos]);
  }, []);

  const handleClearAsset = useCallback(async (slot: AssetSlot) => {
    if (!engineRef.current) return;
    const infos = await engineRef.current.clearAssetSlot(slot);
    setAssetSlots([...infos]);
  }, []);

  const handleRespawn = useCallback(() => {
    engineRef.current?.respawnHero();
  }, []);

  const handleRestartCampaign = useCallback(() => {
    engineRef.current?.restartCampaign();
    if (engineRef.current) {
      setMissions([...engineRef.current.getMissions()]);
    }
  }, []);

  return (
    <div
      style={
        autoRotatedLandscape
          ? {
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100dvh',
              height: '100dvw',
              transform: 'rotate(90deg) translateY(-100%)',
              transformOrigin: 'top left',
            }
          : undefined
      }
      className={
        autoRotatedLandscape
          ? 'overflow-hidden bg-slate-950'
          : 'relative h-dvh w-dvw overflow-hidden bg-slate-950'
      }
    >
      {/* Isolated WebGL Mount Container (never re-rendered by HUD state) */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Animated Studio Boot Splash */}
      {screen === 'splash' && <BootSplash onFinish={handleFinishSplash} />}

      {/* Live 3D Main Menu */}
      {screen === 'menu' && (
        <MainMenu
          onStart={handleStartGame}
          onOpenControls={() => setModalTab('controls')}
          onOpenAssets={() => setModalTab('assets')}
          onOpenSettings={() => setModalTab('settings')}
          onOpenCredits={() => setModalTab('credits')}
        />
      )}

      {/* Active Gameplay HUD */}
      {screen === 'playing' && (
        <HUD
          hud={hud}
          settings={settings}
          minimapLayout={minimapLayout}
          autoRotatedLandscape={autoRotatedLandscape}
          onPause={handlePause}
          onOpenShop={handleOpenShop}
          onToggleSound={handleToggleSound}
          onToggleAnimDebugger={handleToggleAnimDebugger}
          onPreviewAnim={(id) => engineRef.current?.previewAnimationState(id)}
          onTouchAction={(act) => engineRef.current?.triggerTouchAction(act)}
          touchInputRef={engineRef.current ? engineRef.current.touchInput : EMPTY_TOUCH}
        />
      )}

      {/* Pause / Shop / Missions / Asset Manager / Settings / Credits / GameOver / Victory */}
      <Modals
        screen={screen}
        modalTab={modalTab}
        setModalTab={setModalTab}
        onResume={handleResume}
        onQuitToMenu={handleQuitToMenu}
        onRespawn={handleRespawn}
        onRestartCampaign={handleRestartCampaign}
        coins={hud.coins}
        reputation={hud.reputation}
        reputationRank={hud.reputationRank}
        upgrades={upgrades}
        onPurchaseUpgrade={handlePurchaseUpgrade}
        onSelectSuitFinish={handleSelectSuitFinish}
        missions={missions}
        assetSlots={assetSlots}
        onUploadAsset={handleUploadAsset}
        onClearAsset={handleClearAsset}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
      />
    </div>
  );
}
