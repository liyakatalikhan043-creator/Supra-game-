import { useState, type DragEvent } from 'react';
import { Award, Check, FolderUp, RotateCcw, Shield, Trash2, X } from 'lucide-react';
import type {
  AssetSlot,
  AssetSlotInfo,
  AtmospherePreset,
  GameScreen,
  GameSettings,
  MissionState,
  SuitFinishId,
  UpgradeState,
} from '../game/types';
import { SHOP_ITEMS } from '../game/EconomyAndShop';
import { SUIT_PALETTES } from '../game/MaterialLibrary';

export type ActiveModalTab = 'pause' | 'shop' | 'missions' | 'assets' | 'controls' | 'settings' | 'credits' | null;

interface ModalsProps {
  screen: GameScreen;
  modalTab: ActiveModalTab;
  setModalTab: (tab: ActiveModalTab) => void;
  onResume: () => void;
  onQuitToMenu: () => void;
  onRespawn: () => void;
  onRestartCampaign: () => void;
  coins: number;
  reputation: number;
  reputationRank: string;
  upgrades: UpgradeState;
  onPurchaseUpgrade: (key: keyof Omit<UpgradeState, 'suitFinish'>) => void;
  onSelectSuitFinish: (finish: SuitFinishId) => void;
  missions: MissionState[];
  assetSlots: AssetSlotInfo[];
  onUploadAsset: (slot: AssetSlot, file: File) => Promise<void>;
  onClearAsset: (slot: AssetSlot) => Promise<void>;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
}

export function Modals({
  screen,
  modalTab,
  setModalTab,
  onResume,
  onQuitToMenu,
  onRespawn,
  onRestartCampaign,
  coins,
  reputation,
  reputationRank,
  upgrades,
  onPurchaseUpgrade,
  onSelectSuitFinish,
  missions,
  assetSlots,
  onUploadAsset,
  onClearAsset,
  settings,
  onUpdateSettings,
}: ModalsProps) {
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  if (screen === 'gameover') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/92 p-6">
        <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-slate-900 p-7 text-center">
          <h2 className="font-display text-3xl font-extrabold text-rose-400">SUIT CRITICAL FAILURE</h2>
          <p className="mt-2 text-sm text-slate-300">
            New York City still needs K Man. Reboot your solar core and rejoin the fight.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              onClick={onRespawn}
              className="rounded-lg bg-violet-600 px-5 py-3 font-display text-sm font-bold text-white hover:bg-violet-500 cursor-pointer"
            >
              REVIVE AT TIMES PRIDE PLAZA
            </button>
            <button
              onClick={onQuitToMenu}
              className="rounded-lg border border-slate-700 bg-slate-800 px-5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              Return to Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'victory') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/92 p-6">
        <div className="w-full max-w-lg rounded-xl border border-amber-400/50 bg-slate-900 p-7 text-center">
          <Award className="mx-auto h-12 w-12 text-amber-400" />
          <h2 className="mt-3 font-display text-3xl font-extrabold text-white">
            NEW YORK SECURED
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            All Pride Protocol directives completed! Your reputation rank is <strong className="text-amber-300">{reputationRank}</strong> ({reputation} Rep).
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              onClick={onResume}
              className="rounded-lg bg-violet-600 px-5 py-3 font-display text-sm font-bold text-white hover:bg-violet-500 cursor-pointer"
            >
              CONTINUE FREE ROAM
            </button>
            <button
              onClick={onRestartCampaign}
              className="rounded-lg border border-slate-700 bg-slate-800 px-5 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              Reset Missions
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!modalTab && screen !== 'paused') return null;
  const activeTab: ActiveModalTab = modalTab || 'pause';

  const handleFile = async (slot: AssetSlot, file: File) => {
    if (!file.name.toLowerCase().endsWith('.glb') && !file.name.toLowerCase().endsWith('.gltf')) {
      setUploadStatus('Please select a valid .glb or .gltf 3D model file.');
      return;
    }
    try {
      setUploadStatus(`Loading & normalizing ${file.name}...`);
      await onUploadAsset(slot, file);
      setUploadStatus(`Loaded ${file.name} into ${slot} slot.`);
    } catch {
      setUploadStatus(`Failed to parse ${file.name}. Ensure valid binary GLB format.`);
    }
  };

  const onDropSlot = (slot: AssetSlot) => (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(slot, f);
  };

  const navTabs: Array<{ id: Exclude<ActiveModalTab, null>; label: string }> =
    screen === 'paused'
      ? [
          { id: 'pause', label: 'Pause' },
          { id: 'shop', label: 'Upgrade Shop' },
          { id: 'missions', label: 'Missions' },
          { id: 'assets', label: 'Asset Manager' },
          { id: 'controls', label: 'Controls' },
          { id: 'settings', label: 'Options' },
          { id: 'credits', label: 'Credits' },
        ]
      : [
          { id: 'controls', label: 'Controls' },
          { id: 'assets', label: 'Asset Manager' },
          { id: 'settings', label: 'Options' },
          { id: 'credits', label: 'Credits' },
        ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/90 p-4 sm:p-6">
      <div className="relative flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {navTabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setModalTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono-num text-xs font-bold text-amber-400">
              {coins.toLocaleString()} COINS
            </span>
            <button
              onClick={() => (screen === 'paused' ? onResume() : setModalTab(null))}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>{screen === 'paused' ? 'Resume' : 'Close'}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {activeTab === 'pause' && (
            <div className="flex flex-col items-center py-6 text-center">
              <Shield className="h-12 w-12 text-violet-400" />
              <h2 className="mt-3 font-display text-2xl font-bold text-white">PROTOCOL PAUSED</h2>
              <p className="mt-1 text-sm text-slate-400">
                Rank: <span className="text-slate-200">{reputationRank}</span> · Reputation: <span className="font-mono-num text-slate-200">{reputation}</span>
              </p>
              <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
                <button
                  onClick={onResume}
                  className="rounded-lg bg-violet-600 px-5 py-3 font-display text-sm font-bold text-white hover:bg-violet-500 cursor-pointer"
                >
                  RESUME GAME
                </button>
                <button
                  onClick={() => setModalTab('shop')}
                  className="rounded-lg border border-amber-500/40 bg-slate-800 px-5 py-2.5 text-xs font-semibold text-amber-300 hover:bg-slate-700 cursor-pointer"
                >
                  Open Upgrade Shop
                </button>
                <button
                  onClick={onQuitToMenu}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Exit to Main Menu
                </button>
              </div>
            </div>
          )}

          {activeTab === 'shop' && (
            <div>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Apex Suit & Power Upgrades</h2>
                  <p className="text-xs text-slate-400">Enhance your cybernetic armor, thermal eye lasers, and super-strength punches.</p>
                </div>
                <span className="font-mono-num text-sm font-bold text-amber-400">{coins.toLocaleString()} Coins</span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {SHOP_ITEMS.map((item) => {
                  const level = upgrades[item.key];
                  const maxed = level >= item.maxLevel;
                  const cost = item.baseCost + (level - 1) * item.costStep;
                  const canAfford = coins >= cost && !maxed;
                  return (
                    <div key={item.key} className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-4">
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="font-display text-sm font-bold text-white">{item.name}</h3>
                          <span className="font-mono-num text-xs text-violet-300">Lv.{level}/{item.maxLevel}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{item.description}</p>
                      </div>
                      <button
                        disabled={!canAfford}
                        onClick={() => onPurchaseUpgrade(item.key)}
                        className={`mt-3 rounded-md px-3 py-2 text-xs font-bold transition-colors ${
                          maxed
                            ? 'bg-emerald-900/40 text-emerald-300 cursor-default'
                            : canAfford
                              ? 'bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? 'MAXED OUT' : `Upgrade · ${cost} Coins`}
                      </button>
                    </div>
                  );
                })}
              </div>

              <h3 className="mt-6 font-display text-sm font-bold text-white">Suit PBR Finish Variants</h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(Object.keys(SUIT_PALETTES) as SuitFinishId[]).map((fid) => {
                  const pal = SUIT_PALETTES[fid];
                  const active = upgrades.suitFinish === fid;
                  return (
                    <button
                      key={fid}
                      onClick={() => onSelectSuitFinish(fid)}
                      className={`flex items-center gap-2 rounded-lg border p-2.5 text-left text-xs font-semibold cursor-pointer ${
                        active ? 'border-violet-400 bg-violet-950/50 text-white' : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/30"
                        style={{ backgroundColor: `#${pal.energy.toString(16).padStart(6, '0')}` }}
                      />
                      <span className="truncate">{pal.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'missions' && (
            <div>
              <h2 className="font-display text-xl font-bold text-white">New York City Missions &amp; Mini-Missions</h2>
              <p className="text-xs text-slate-400">
                Enter Gold (Main) or Cyan (Mini) markers across NYC to start battles &amp; earn rewards ({reputation} Rep · {reputationRank}).
              </p>
              <div className="mt-4 space-y-2.5">
                {missions.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between rounded-lg border p-3.5 ${
                      m.completed
                        ? 'border-emerald-500/40 bg-emerald-950/20'
                        : m.started
                          ? 'border-amber-500/50 bg-amber-950/15'
                          : 'border-slate-800 bg-slate-950/70'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className={m.isMini ? 'font-bold text-cyan-300' : 'font-bold text-amber-300'}>
                          {m.isMini ? 'MINI-MISSION' : 'MAIN MISSION'}
                        </span>
                        <span>·</span>
                        <span>{m.district}</span>
                        <span>·</span>
                        <span className="text-amber-300">{m.rewardCoins} Coins</span>
                        <span>·</span>
                        <span className="text-cyan-300">+{m.rewardRep} Rep</span>
                      </div>
                      <h3 className="mt-0.5 font-display text-sm font-bold text-white">{m.title}</h3>
                      <p className="text-xs text-slate-400">{m.description}</p>
                    </div>
                    <div className="ml-4 shrink-0 text-right">
                      {m.completed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                          <Check className="h-4 w-4" /> Complete
                        </span>
                      ) : m.started ? (
                        <span className="font-mono-num text-sm font-bold text-amber-300">
                          {m.progress} / {m.target}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-cyan-300">
                          At Map Marker
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'assets' && (
            <div>
              <h2 className="font-display text-xl font-bold text-white">Multi-Slot .GLB Asset Manager</h2>
              <p className="mt-1 text-xs text-slate-400">
                Drag and drop custom binary .glb models below. Models are auto-scaled (1.85m characters, 4.6m boss, 4.2m vehicles), grounded to y = 0, shadow-enabled, and auto-mapped into the 120-state animation system.
              </p>

              {uploadStatus && (
                <div className="mt-3 rounded-md border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs text-cyan-200">
                  {uploadStatus}
                </div>
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {assetSlots.map((slot) => (
                  <div
                    key={slot.slot}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDropSlot(slot.slot)}
                    className="flex flex-col justify-between rounded-lg border border-dashed border-slate-700 bg-slate-950/70 p-4 hover:border-violet-400"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-bold text-white">{slot.label}</h3>
                        <span className="text-[11px] text-slate-400">
                          {slot.source === 'default' ? 'Procedural PBR' : slot.source === 'public_glb' ? '/models/hero.glb' : 'Custom GLB'}
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono-num text-xs text-violet-300">
                        {slot.fileName || 'Built-in multi-part articulated rig active'}
                      </p>
                      {slot.clipCount > 0 && (
                        <p className="mt-1 text-[11px] text-emerald-400">
                          {slot.clipCount} GLB clips · {slot.mappedCount}/120 states mapped
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">
                        <FolderUp className="h-3.5 w-3.5 text-cyan-400" />
                        <span>Upload .GLB</span>
                        <input
                          type="file"
                          accept=".glb,.gltf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFile(slot.slot, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {slot.source !== 'default' && (
                        <button
                          onClick={() => void onClearAsset(slot.slot)}
                          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-rose-400 hover:bg-slate-800 cursor-pointer"
                          title="Reset to default procedural rig"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'controls' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['WASD / Arrows / Joystick', 'Move / Directional Flight'],
                ['Shift / SPRINT', 'Sprint / Supersonic Flight Boost'],
                ['Space x2 / FLY Button', 'Toggle Flight Mode — Drag screen Up/Down/Left/Right to steer'],
                ['Ctrl or C (Airborne)', 'Descend / Seismic Crater Ground Slam'],
                ['Hold [1] or R-Click + L-Click', 'Dual Thermal Eye Lasers (Triple-Beam in Overdrive)'],
                ['Left-Click / PUNCH', '4-Hit Super Strength Combo & Shockwave Punch / Hurl Held Prop'],
                ['[2] or [K] / SMASH', 'Super Strength Shockwave Smash (360° Ground Impact)'],
                ['Right-Click', 'Over-the-Shoulder Precision Aim Zoom'],
                ['E / LIFT', 'Super Strength Lift & Hurl Cars, Containers or Enemies'],
                ['F / CARRY', 'Pick Up & Carry Any Citizen (Med-Pad or Drop Safely)'],
                ['V / VIEW Button', 'Cycle Close Character View / Standard / Wide Camera'],
                ['Q / Tab / R / G', 'Dodge-Dash / Lock-On / Pride Overdrive / Hero Emote'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
                  <span className="font-mono-num text-xs font-bold text-amber-300">{k}</span>
                  <span className="ml-3 text-right text-xs text-slate-300">{desc}</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Mobile Touch Controls</div>
                    <div className="text-[11px] text-slate-400">Virtual joystick, sprint toggle & power buttons</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.touchControls}
                    onChange={(e) => onUpdateSettings({ ...settings, touchControls: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Phone Performance Mode</div>
                    <div className="text-[11px] text-slate-400">Caps pixel ratio & shadow size for smooth mobile FPS</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.mobileOptimized}
                    onChange={(e) => onUpdateSettings({ ...settings, mobileOptimized: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">120-State Anim Debugger</div>
                    <div className="text-[11px] text-slate-400">Show live animation index & state tester in HUD</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showAnimDebugger}
                    onChange={(e) => onUpdateSettings({ ...settings, showAnimDebugger: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Procedural Synth Audio</div>
                    <div className="text-[11px] text-slate-400">Laser hum, shockwaves, flight wind & impacts</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => onUpdateSettings({ ...settings, soundEnabled: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">Post-Processing Bloom</div>
                    <div className="text-[11px] text-slate-400">Glow on thermal lasers, coins, and explosions</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.bloomEnabled}
                    onChange={(e) => onUpdateSettings({ ...settings, bloomEnabled: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
                <div className="text-xs font-bold text-white">New York Skyline Atmosphere</div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {(
                    [
                      ['apex_noon', 'NYC Bright Noon'],
                      ['golden_hour', 'Golden Sunset'],
                      ['midnight_neon', 'Midnight Neon'],
                    ] as Array<[AtmospherePreset, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => onUpdateSettings({ ...settings, atmosphere: id })}
                      className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                        settings.atmosphere === id
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
                  <div className="flex justify-between text-xs font-bold text-white">
                    <span>Master Volume</span>
                    <span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.masterVolume}
                    onChange={(e) => onUpdateSettings({ ...settings, masterVolume: Number(e.target.value) })}
                    className="mt-2 w-full accent-violet-500"
                  />
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
                  <div className="flex justify-between text-xs font-bold text-white">
                    <span>Camera Sensitivity</span>
                    <span className="font-mono-num">{settings.cameraSensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.1}
                    value={settings.cameraSensitivity}
                    onChange={(e) => onUpdateSettings({ ...settings, cameraSensitivity: Number(e.target.value) })}
                    className="mt-2 w-full accent-violet-500"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={onRestartCampaign}
                  className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Mission Progress</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'credits' && (
            <div className="mx-auto max-w-lg py-2 text-center">
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">
                K MAN: THE PRIDE
              </h2>
              <p className="mt-1 text-xs font-semibold tracking-[0.2em] text-violet-400">
                DEVELOPED & PUBLISHED BY DILSHANZ GAMES
              </p>

              <div className="mt-6 space-y-3 text-left text-xs">
                {[
                  ['Game Direction, Concept & Production', 'Dilshanz Games'],
                  ['Lead Engineering, 3D World & Physics Architecture', 'Dilshanz Games Studio'],
                  ['Character Rigging, 120-Animation System & PBR Shaders', 'Dilshanz Games Art Team'],
                  ['Sound Design & Procedural Synth Score', 'Dilshanz Games Audio'],
                  ['Engine & Physics Stack', 'Built with Three.js & Cannon Physics'],
                ].map(([role, team]) => (
                  <div key={role} className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <span className="text-slate-400">{role}</span>
                    <span className="font-semibold text-white">{team}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Watermark */}
        <div className="flex items-center justify-between border-t border-slate-800 px-5 py-2.5 text-xs text-slate-500">
          <span className="font-mono-num">v1.0 • Dilshanz Games</span>
          <span>New York Open World</span>
        </div>
      </div>
    </div>
  );
}
