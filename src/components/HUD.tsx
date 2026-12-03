import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, Pause, ShoppingBag, Volume2, VolumeX, Wind } from 'lucide-react';
import type { GameSettings, HudSnapshot, TouchInputState } from '../game/types';
import { ANIM_STATES_108 } from '../game/AnimationSystem';

interface MinimapLayout {
  buildings: Array<{ x: number; z: number; w: number; d: number }>;
  grass: Array<{ x: number; z: number; w: number; d: number }>;
}

interface HUDProps {
  hud: HudSnapshot;
  settings: GameSettings;
  minimapLayout: MinimapLayout;
  autoRotatedLandscape?: boolean;
  onPause: () => void;
  onOpenShop: () => void;
  onToggleSound: () => void;
  onToggleAnimDebugger: () => void;
  onPreviewAnim: (stateId: string) => void;
  onTouchAction: (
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
  ) => void;
  touchInputRef: TouchInputState;
}

export function HUD({
  hud,
  settings,
  minimapLayout,
  autoRotatedLandscape = false,
  onPause,
  onOpenShop,
  onToggleSound,
  onToggleAnimDebugger,
  onPreviewAnim,
  onTouchAction,
  touchInputRef,
}: HUDProps) {
  const [animDropdownOpen, setAnimDropdownOpen] = useState(false);
  const [joystickPos, setJoystickPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [touchSprint, setTouchSprint] = useState(false);
  const joyOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const lookOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const enPct = Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100));
  const apexPct = hud.overdriveActive ? 100 : Math.max(0, Math.min(100, hud.apexMeter));

  // Render live New York City minimap
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const px = hud.minimap.playerX;
    const pz = hud.minimap.playerZ;
    const range = 140; // meters half-width visible around hero
    const scale = half / range;

    const toMapX = (wx: number) => half + (wx - px) * scale;
    const toMapY = (wz: number) => half + (wz - pz) * scale;

    // 1. Atlantic Ocean backdrop
    ctx.fillStyle = '#0c2742';
    ctx.fillRect(0, 0, size, size);

    // 2. Manhattan Island concrete base & West Harbor Bridge (-270..295, -270..258)
    ctx.fillStyle = '#1e2533';
    ctx.fillRect(toMapX(-270), toMapY(-270), 565 * scale, 528 * scale);
    ctx.fillStyle = '#141b27';
    ctx.fillRect(toMapX(-485), toMapY(-8), 220 * scale, 16 * scale);

    // 3. Road grid avenues matching World.ts (-180, -90, 0, 90, 180 / 182)
    ctx.fillStyle = '#101520';
    for (const r of [-180, -90, 90, 180]) {
      ctx.fillRect(toMapX(r - 8), toMapY(-258), 16 * scale, 444 * scale);
    }
    ctx.fillRect(toMapX(-8), toMapY(-256), 16 * scale, 304 * scale); // Central avenue stops at Central Park
    for (const r of [-180, -90, 0, 182]) {
      ctx.fillRect(toMapX(-260), toMapY(r - 8), 520 * scale, 16 * scale);
    }
    // Split 90S around Central Park
    ctx.fillRect(toMapX(-260), toMapY(82), 220 * scale, 16 * scale);
    ctx.fillRect(toMapX(40), toMapY(82), 220 * scale, 16 * scale);

    // 4. South Beach golden sand & boardwalk (z >= 192)
    ctx.fillStyle = '#c8a96e';
    ctx.fillRect(toMapX(-265), toMapY(202), 530 * scale, 60 * scale);
    ctx.fillStyle = '#78563a';
    ctx.fillRect(toMapX(-265), toMapY(192), 530 * scale, 10 * scale);

    // 5. Lush Grass (Central Park + Pocket Parks)
    ctx.fillStyle = '#2d6a3e';
    for (const g of minimapLayout.grass) {
      ctx.fillRect(toMapX(g.x - g.w / 2), toMapY(g.z - g.d / 2), g.w * scale, g.d * scale);
    }
    // Central Park Lake (x = 0, z = 126, r = 14)
    ctx.fillStyle = '#1b6ca8';
    ctx.beginPath();
    ctx.arc(toMapX(0), toMapY(126), 14 * scale, 0, Math.PI * 2);
    ctx.fill();

    // 6. City Buildings
    ctx.fillStyle = '#475569';
    for (const b of minimapLayout.buildings) {
      ctx.fillRect(toMapX(b.x - b.w / 2), toMapY(b.z - b.d / 2), Math.max(2, b.w * scale), Math.max(2, b.d * scale));
    }

    // 7. Blips (with edge-clamping for Boss and active Mission)
    for (const blip of hud.minimap.blips) {
      let mx = toMapX(blip.x);
      let my = toMapY(blip.z);
      const dx = mx - half;
      const dy = my - half;
      const dist = Math.hypot(dx, dy);
      const maxR = half - 6;

      if (dist > maxR) {
        if (blip.kind !== 'boss' && blip.kind !== 'mission' && blip.kind !== 'mini_mission') continue;
        mx = half + (dx / dist) * maxR;
        my = half + (dy / dist) * maxR;
      }

      if (blip.kind === 'mission' || blip.kind === 'mini_mission') {
        const isMini = blip.kind === 'mini_mission';
        ctx.fillStyle = isMini ? '#22d3ee' : '#fbbf24';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, my - 4.8);
        ctx.lineTo(mx + 4.8, my);
        ctx.lineTo(mx, my + 4.8);
        ctx.lineTo(mx - 4.8, my);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (blip.kind === 'boss') {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (blip.kind === 'enemy') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'rescue') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(mx, my, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'medpad') {
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      }
    }

    // 8. Hero Directional Arrow at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-hud.minimap.playerYaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#7c3aed';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud.minimap, minimapLayout]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-5">
      {/* TOP BAR ROW */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Vitals & Live NYC Minimap */}
        <div className="flex items-start gap-2">
          <div className="w-48 rounded-lg border border-slate-700/80 bg-slate-950/88 p-2.5 sm:w-60 sm:p-3">
            <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
              <span className="font-display font-bold tracking-wider text-white">K MAN SUIT</span>
              <span className="font-mono-num text-amber-400">{hud.coins.toLocaleString()}c</span>
            </div>

            {/* Health */}
            <div className="mt-1.5">
              <div className="flex justify-between text-[10px] text-slate-300 sm:text-[11px]">
                <span>HP</span>
                <span className="font-mono-num">{hud.hp}/{hud.maxHp}</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800 sm:h-2">
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-100"
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            {/* Energy */}
            <div className="mt-1">
              <div className="flex justify-between text-[10px] text-slate-300 sm:text-[11px]">
                <span>Solar</span>
                <span className="font-mono-num">{hud.energy}/{hud.maxEnergy}</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-100"
                  style={{ width: `${enPct}%` }}
                />
              </div>
            </div>

            {/* Apex Meter */}
            <div className="mt-1">
              <div className="flex justify-between text-[10px] text-slate-300 sm:text-[11px]">
                <span>{hud.overdriveActive ? 'OVERDRIVE' : 'Pride Surge [R]'}</span>
                <span className="font-mono-num text-violet-300">
                  {hud.overdriveActive ? `${hud.overdriveTimer}s` : `${apexPct}%`}
                </span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className="h-full bg-violet-500 transition-[width] duration-100"
                  style={{ width: `${apexPct}%` }}
                />
              </div>
            </div>

            {/* Unboxed Metadata Line */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-1 text-[10px] text-slate-400 sm:text-[11px]">
              <span className="font-semibold text-slate-200">{hud.district}</span>
              <span>·</span>
              <span className="font-mono-num">{hud.speedKmh} km/h</span>
              {hud.isFlying && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-cyan-300">
                    {hud.isSupersonic ? 'SUPERSONIC' : `${hud.altitudeM}m`}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Minimap */}
          <div className="relative overflow-hidden rounded-lg border border-slate-700/90 bg-slate-950/90 p-1">
            <canvas
              ref={minimapCanvasRef}
              width={120}
              height={120}
              className="block h-24 w-24 rounded sm:h-28 sm:w-28"
            />
            <span className="pointer-events-none absolute top-1.5 left-1.5 font-mono-num text-[9px] font-bold text-white/80">
              N
            </span>
          </div>
        </div>

        {/* Top-Center: Boss Bar & Status Banner */}
        <div className="hidden max-w-md flex-1 flex-col items-center gap-2 md:flex">
          {hud.bossInfo && (
            <div className="w-full rounded-lg border border-rose-500/50 bg-slate-950/90 px-4 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold tracking-wider text-rose-400">
                  {hud.bossInfo.name} {hud.bossInfo.enraged ? '· ENRAGED' : ''}
                </span>
                <span className="font-mono-num text-slate-300">
                  {Math.round(hud.bossInfo.hp)} / {hud.bossInfo.maxHp}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className="h-full bg-rose-500 transition-[width] duration-100"
                  style={{ width: `${(hud.bossInfo.hp / hud.bossInfo.maxHp) * 100}%` }}
                />
              </div>
            </div>
          )}

          {hud.statusBanner && (
            <div className="rounded-md border border-amber-400/50 bg-slate-950/92 px-4 py-1.5 text-center font-display text-xs font-bold tracking-wide text-amber-300">
              {hud.statusBanner}
            </div>
          )}
        </div>

        {/* Top-Right: Mission Tracker + Action Buttons */}
        <div className="flex flex-col items-end gap-1.5 sm:gap-2">
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5" data-hud-interactive="true">
            <button
              onClick={() => onTouchAction('fly')}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer sm:px-3 sm:text-xs ${
                hud.isFlying
                  ? 'border-cyan-400 bg-cyan-600 text-white'
                  : 'border-slate-700 bg-slate-950/90 text-cyan-300 hover:border-cyan-400'
              }`}
              title="Toggle Flight Mode (Double-Space)"
            >
              <Wind className="h-3.5 w-3.5" />
              <span>{hud.isFlying ? 'FLY ON' : 'FLY'}</span>
            </button>
            <button
              onClick={() => onTouchAction('cycleCamera')}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer sm:px-3 sm:text-xs ${
                hud.cameraMode === 'close'
                  ? 'border-violet-400 bg-violet-600 text-white'
                  : 'border-slate-700 bg-slate-950/90 text-slate-200 hover:border-violet-400'
              }`}
              title="Cycle Camera Distance [V]"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{hud.cameraMode === 'close' ? 'CLOSE' : hud.cameraMode === 'wide' ? 'WIDE' : 'VIEW'}</span>
            </button>
            <button
              onClick={onOpenShop}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:border-amber-400 cursor-pointer sm:px-3 sm:text-xs"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Shop</span>
            </button>
            <button
              onClick={onToggleSound}
              aria-label="Toggle Audio"
              className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-950/90 p-1.5 text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              {settings.soundEnabled ? <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <VolumeX className="h-3.5 w-3.5 text-rose-400 sm:h-4 sm:w-4" />}
            </button>
            <button
              onClick={onToggleAnimDebugger}
              className="hidden rounded-md border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 font-mono-num text-[11px] font-semibold text-slate-300 hover:border-violet-400 cursor-pointer sm:block"
            >
              Anim {hud.animIndex}/120
            </button>
            <button
              onClick={onPause}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-slate-500 cursor-pointer sm:px-3 sm:text-xs"
            >
              <Pause className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Esc</span>
            </button>
          </div>

          {hud.activeMission && (
            <div className="w-48 rounded-lg border border-slate-700/80 bg-slate-950/88 p-2 text-right sm:w-64 sm:p-2.5">
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold tracking-wide">
                <span className={hud.activeMission.started ? 'text-emerald-400' : 'text-amber-300'}>
                  {hud.activeMission.started
                    ? hud.activeMission.isMini
                      ? 'MINI-MISSION'
                      : 'ACTIVE MISSION'
                    : 'GO TO MAP MARKER'}
                </span>
                <span className="truncate text-cyan-300">{hud.activeMission.district}</span>
              </div>
              <div className="mt-0.5 font-display text-[11px] font-bold text-white sm:text-xs">
                {hud.activeMission.started ? hud.activeMission.title : (hud.nearestMarkerHint || hud.activeMission.title)}
              </div>
              <p className="mt-0.5 hidden text-[11px] leading-snug text-slate-400 sm:block">
                {hud.activeMission.started
                  ? hud.activeMission.description
                  : 'Follow Gold (Mission) or Cyan (Mini) beacon markers on map.'}
              </p>
              <div className="mt-1 flex items-center justify-between text-[10px] text-amber-300 sm:text-[11px]">
                <span>+{hud.activeMission.rewardCoins}c · +{hud.activeMission.rewardRep}r</span>
                <span className="font-mono-num font-bold">
                  {hud.activeMission.started ? `${hud.activeMission.progress} / ${hud.activeMission.target}` : 'Beacon Ready'}
                </span>
              </div>
            </div>
          )}

          {/* Collapsible Anim Debugger Badge */}
          {settings.showAnimDebugger && (
            <div
              className="pointer-events-auto w-56 rounded-lg border border-violet-500/40 bg-slate-950/92 p-2.5 text-left sm:w-64"
              data-hud-interactive="true"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[11px] font-bold text-violet-300">
                  [{String(hud.animIndex).padStart(3, '0')}/120] {hud.animSource}
                </span>
                <button
                  onClick={() => setAnimDropdownOpen((v) => !v)}
                  className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                >
                  <span>Test</span>
                  {animDropdownOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              </div>
              <div className="mt-0.5 truncate font-mono-num text-xs text-white">{hud.animName}</div>
              {animDropdownOpen && (
                <div className="mt-2 max-h-44 overflow-y-auto border-t border-slate-800 pt-1.5">
                  {ANIM_STATES_108.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => onPreviewAnim(st.id)}
                      className={`block w-full truncate px-1.5 py-0.5 text-left font-mono-num text-[11px] rounded cursor-pointer ${
                        st.id === hud.animName ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {String(st.index).padStart(3, '0')} {st.id}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compact Boss / Banner on small mobile screens */}
      {(hud.bossInfo || hud.statusBanner) && (
        <div className="pointer-events-none fixed top-2 left-1/2 z-10 flex w-64 -translate-x-1/2 flex-col items-center gap-1 md:hidden">
          {hud.bossInfo && (
            <div className="w-full rounded border border-rose-500/50 bg-slate-950/90 px-2.5 py-1">
              <div className="flex justify-between text-[10px] font-bold text-rose-400">
                <span>{hud.bossInfo.name}</span>
                <span className="font-mono-num">{Math.round(hud.bossInfo.hp)}</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className="h-full bg-rose-500"
                  style={{ width: `${(hud.bossInfo.hp / hud.bossInfo.maxHp) * 100}%` }}
                />
              </div>
            </div>
          )}
          {hud.statusBanner && (
            <div className="rounded border border-amber-400/50 bg-slate-950/92 px-2.5 py-1 text-center font-display text-[10px] font-bold text-amber-300">
              {hud.statusBanner}
            </div>
          )}
        </div>
      )}

      {/* CENTER CROSSHAIR & LOCK-ON BRACKET */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        <div
          className={`relative flex items-center justify-center transition-transform duration-75 ${
            hud.isFiringLaser ? 'scale-125' : hud.isAiming ? 'scale-90' : 'scale-100'
          }`}
        >
          <div
            className={`h-1.5 w-1.5 rounded-full ${
              hud.isFiringLaser ? 'bg-rose-400' : 'bg-white/90'
            }`}
          />
          <div
            className={`absolute h-6 w-6 rounded-full border ${
              hud.isFiringLaser
                ? 'border-rose-500/90'
                : hud.isAiming
                  ? 'border-cyan-400/80'
                  : 'border-white/35'
            }`}
          />
        </div>

        {hud.lockTarget && hud.lockTarget.visible && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${hud.lockTarget.screenX}%`, top: `${hud.lockTarget.screenY}%` }}
          >
            <div className="h-10 w-10 rounded border-2 border-amber-400" />
            <div className="mt-1 whitespace-nowrap bg-slate-950/85 px-1.5 py-0.5 text-center font-mono-num text-[10px] text-amber-300">
              {hud.lockTarget.name} · {hud.lockTarget.distance}m
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM BAR: Prompts, Superpower Hotbar & Desktop Hints */}
      <div className="flex flex-col items-center gap-1.5">
        {hud.carryingPerson && (
          <div className="rounded-md border border-emerald-400/60 bg-slate-950/90 px-3 py-1 text-[11px] font-semibold text-emerald-300 sm:text-xs">
            Carrying Citizen — Bring to green Med-Pad or press [F] / DROP to set down
          </div>
        )}

        {hud.heldObjectName && !hud.carryingPerson && (
          <div className="rounded-md border border-amber-400/60 bg-slate-950/90 px-3 py-1 text-[11px] font-semibold text-amber-300 sm:text-xs">
            Holding: {hud.heldObjectName} — Attack or Lift to Hurl
          </div>
        )}

        {hud.actionPrompt && !hud.heldObjectName && !hud.carryingPerson && (
          <div className="rounded-md border border-cyan-400/50 bg-slate-950/90 px-3 py-1 text-[11px] font-semibold text-cyan-300 sm:text-xs">
            {hud.actionPrompt}
          </div>
        )}

        {/* Compact Superpower Hotbar (Desktop: Super Strength Punch, Thermal Lasers, Lift, Carry, Cam View, Surge) */}
        {!settings.touchControls && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/88 px-3 py-2">
            <AbilitySlot keyLabel="LMB" name="Punch" active={hud.comboCount > 0} cooldown={0} maxCooldown={1} accent="violet" />
            <AbilitySlot keyLabel="2/K" name="Smash" active={false} cooldown={hud.cooldowns.megaPunch} maxCooldown={hud.maxCooldowns.megaPunch} accent="amber" />
            <AbilitySlot keyLabel="1" name={hud.overdriveActive ? 'Triple Beam' : 'Thermal'} active={hud.isFiringLaser} cooldown={0} maxCooldown={1} accent="rose" />
            <AbilitySlot keyLabel="E" name={hud.heldObjectName ? 'Hurl' : 'Lift'} active={Boolean(hud.heldObjectName)} cooldown={0} maxCooldown={1} accent="cyan" />
            <AbilitySlot keyLabel="F" name={hud.carryingPerson ? 'Drop' : 'Carry'} active={hud.carryingPerson || hud.canCarryPerson} cooldown={0} maxCooldown={1} accent="emerald" />
            <AbilitySlot keyLabel="V" name={hud.cameraMode === 'close' ? 'Close' : hud.cameraMode === 'wide' ? 'Wide' : 'View'} active={hud.cameraMode === 'close'} cooldown={0} maxCooldown={1} accent="sky" />
            <AbilitySlot keyLabel="R" name="Surge" active={hud.overdriveActive} cooldown={hud.apexMeter >= 100 || hud.overdriveActive ? 0 : 1} maxCooldown={1} accent="fuchsia" />
          </div>
        )}

        {!settings.touchControls && (
          <div className="hidden text-[11px] text-slate-400 md:block">
            L-Click Super Punch · 2/K Smash · Hold 1/R+L Lasers · E Lift/Hurl · F Carry People · V Close View · Double-Space/FLY Flight (Drag screen to steer)
          </div>
        )}
      </div>

      {/* MOBILE / TOUCH ON-SCREEN CONTROLS OVERLAY */}
      {settings.touchControls && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-between p-3 sm:p-5">
          {/* Left Thumb Cluster: Sprint Toggle + Carry People / Interact + Virtual Movement Joystick */}
          <div className="pointer-events-auto flex flex-col items-start gap-2" data-hud-interactive="true">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => {
                  const next = !touchSprint;
                  setTouchSprint(next);
                  touchInputRef.sprint = next;
                }}
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold tracking-wide cursor-pointer ${
                  touchSprint
                    ? 'border-cyan-300 bg-cyan-600 text-white'
                    : 'border-slate-600 bg-slate-900/90 text-slate-200'
                }`}
              >
                {touchSprint ? 'SPRINT ON' : 'SPRINT'}
              </button>
              {(hud.carryingPerson || hud.canCarryPerson) && (
                <button
                  onClick={() => onTouchAction('carry')}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer ${
                    hud.carryingPerson ? 'border-amber-300 bg-amber-600' : 'border-emerald-300 bg-emerald-600'
                  }`}
                >
                  {hud.carryingPerson ? 'DROP PERSON' : 'CARRY PERSON'}
                </button>
              )}
              {hud.actionPrompt && !hud.carryingPerson && !hud.canCarryPerson && (
                <button
                  onClick={() => onTouchAction('interact')}
                  className="rounded-lg border border-emerald-400 bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                >
                  ACTION
                </button>
              )}
            </div>

            <div
              className="touch-none relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-slate-500/70 bg-slate-950/75 sm:h-32 sm:w-32"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
              }}
              onPointerMove={(e) => {
                if (!joyOrigin.current || joyOrigin.current.id !== e.pointerId) return;
                const rawDx = e.clientX - joyOrigin.current.x;
                const rawDy = e.clientY - joyOrigin.current.y;
                const dx = autoRotatedLandscape ? rawDy : rawDx;
                const dy = autoRotatedLandscape ? -rawDx : rawDy;
                const maxR = 38;
                const dist = Math.hypot(dx, dy);
                const clamped = dist > maxR ? maxR / dist : 1;
                const nx = dx * clamped;
                const ny = dy * clamped;
                setJoystickPos({ x: nx, y: ny });
                touchInputRef.moveX = nx / maxR;
                touchInputRef.moveY = -ny / maxR;
              }}
              onPointerUp={(e) => {
                if (joyOrigin.current?.id === e.pointerId) {
                  joyOrigin.current = null;
                  setJoystickPos({ x: 0, y: 0 });
                  touchInputRef.moveX = 0;
                  touchInputRef.moveY = 0;
                }
              }}
              onPointerCancel={() => {
                joyOrigin.current = null;
                setJoystickPos({ x: 0, y: 0 });
                touchInputRef.moveX = 0;
                touchInputRef.moveY = 0;
              }}
            >
              <div
                className="h-10 w-10 rounded-full border border-white/60 bg-violet-500/90 sm:h-12 sm:w-12"
                style={{ transform: `translate(${joystickPos.x}px, ${joystickPos.y}px)` }}
              />
            </div>
          </div>

          {/* Right Thumb Camera / Flight Steering Pad + Up/Down Flight Buttons + Action Grid */}
          <div className="pointer-events-auto flex items-end gap-2 sm:gap-3" data-hud-interactive="true">
            <div className="flex flex-col items-center gap-1.5">
              {hud.isFlying && (
                <div className="flex items-center gap-1.5">
                  <button
                    onPointerDown={() => { touchInputRef.flyVert = 1; }}
                    onPointerUp={() => { touchInputRef.flyVert = 0; }}
                    onPointerLeave={() => { touchInputRef.flyVert = 0; }}
                    onPointerCancel={() => { touchInputRef.flyVert = 0; }}
                    className="touch-none rounded-lg border border-cyan-400/70 bg-cyan-700/90 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    FLY UP
                  </button>
                  <button
                    onPointerDown={() => { touchInputRef.flyVert = -1; }}
                    onPointerUp={() => { touchInputRef.flyVert = 0; }}
                    onPointerLeave={() => { touchInputRef.flyVert = 0; }}
                    onPointerCancel={() => { touchInputRef.flyVert = 0; }}
                    className="touch-none rounded-lg border border-cyan-400/70 bg-slate-800/95 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    FLY DN
                  </button>
                </div>
              )}

              <div
                className="touch-none flex h-24 w-24 items-center justify-center rounded-xl border border-slate-600/60 bg-slate-950/55 text-center text-[10px] font-medium text-slate-300 sm:h-28 sm:w-28 sm:text-[11px]"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  lookOrigin.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
                }}
                onPointerMove={(e) => {
                  if (!lookOrigin.current || lookOrigin.current.id !== e.pointerId) return;
                  const rawDx = e.clientX - lookOrigin.current.x;
                  const rawDy = e.clientY - lookOrigin.current.y;
                  const dx = autoRotatedLandscape ? rawDy : rawDx;
                  const dy = autoRotatedLandscape ? -rawDx : rawDy;
                  touchInputRef.lookDeltaX += dx;
                  touchInputRef.lookDeltaY += dy;
                  lookOrigin.current.x = e.clientX;
                  lookOrigin.current.y = e.clientY;
                }}
                onPointerUp={(e) => {
                  if (lookOrigin.current?.id === e.pointerId) lookOrigin.current = null;
                }}
                onPointerCancel={() => {
                  lookOrigin.current = null;
                }}
              >
                {hud.isFlying ? 'Steer U/D/L/R' : 'Drag Aim'}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <button
                onClick={() => onTouchAction('fly')}
                className={`h-10 w-12 rounded-lg text-[11px] font-bold text-white cursor-pointer sm:h-11 sm:w-14 sm:text-xs ${
                  hud.isFlying ? 'bg-cyan-500' : 'bg-cyan-800/90'
                }`}
              >
                FLY
              </button>
              <button onClick={() => onTouchAction('jump')} className="h-10 w-12 rounded-lg bg-slate-800/90 text-[11px] font-bold text-white cursor-pointer sm:h-11 sm:w-14 sm:text-xs">
                JUMP
              </button>
              <button onClick={() => onTouchAction('slam')} className="h-10 w-12 rounded-lg bg-amber-700/90 text-[11px] font-bold text-white cursor-pointer sm:h-11 sm:w-14 sm:text-xs">
                SLAM
              </button>

              <button
                onPointerDown={() => { touchInputRef.firingLaser = true; }}
                onPointerUp={() => { touchInputRef.firingLaser = false; }}
                onPointerLeave={() => { touchInputRef.firingLaser = false; }}
                onPointerCancel={() => { touchInputRef.firingLaser = false; }}
                className="touch-none h-11 w-12 rounded-lg bg-rose-600 text-[11px] font-bold text-white cursor-pointer sm:h-12 sm:w-14 sm:text-xs"
              >
                LASER
              </button>
              <button onClick={() => onTouchAction('melee')} className="h-11 w-12 rounded-lg bg-violet-600 text-[11px] font-bold text-white cursor-pointer sm:h-12 sm:w-14 sm:text-xs">
                PUNCH
              </button>
              <button
                onClick={() => onTouchAction('smash')}
                className={`h-11 w-12 rounded-lg text-[10px] font-bold text-white cursor-pointer sm:h-12 sm:w-14 sm:text-xs ${
                  hud.cooldowns.megaPunch > 0.1 ? 'bg-slate-700 text-slate-300' : 'bg-amber-500 text-slate-950'
                }`}
              >
                {hud.cooldowns.megaPunch > 0.1 ? `${hud.cooldowns.megaPunch.toFixed(1)}s` : 'SMASH'}
              </button>

              <button onClick={() => onTouchAction('grab')} className="h-10 w-12 rounded-lg bg-amber-600 text-[10px] font-bold text-white cursor-pointer sm:w-14 sm:text-[11px]">
                {hud.heldObjectName ? 'HURL' : 'LIFT'}
              </button>
              <button
                onClick={() => onTouchAction('carry')}
                className={`h-10 w-12 rounded-lg text-[10px] font-bold text-white cursor-pointer sm:w-14 sm:text-[11px] ${
                  hud.carryingPerson ? 'bg-amber-600' : 'bg-emerald-600'
                }`}
              >
                {hud.carryingPerson ? 'DROP' : 'CARRY'}
              </button>
              <button
                onClick={() => onTouchAction(hud.apexMeter >= 100 && !hud.overdriveActive ? 'overdrive' : 'dodge')}
                className={`h-10 w-12 rounded-lg text-[10px] font-bold text-white cursor-pointer sm:w-14 sm:text-[11px] ${
                  hud.apexMeter >= 100 && !hud.overdriveActive ? 'bg-fuchsia-600' : 'bg-sky-700'
                }`}
              >
                {hud.apexMeter >= 100 && !hud.overdriveActive ? 'SURGE' : 'DASH'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ACCENT_BORDER_CLASSES: Record<string, string> = {
  violet: 'border-violet-500/60 bg-slate-900',
  amber: 'border-amber-500/60 bg-slate-900',
  rose: 'border-rose-500/60 bg-slate-900',
  cyan: 'border-cyan-500/60 bg-slate-900',
  emerald: 'border-emerald-500/60 bg-slate-900',
  sky: 'border-sky-500/60 bg-slate-900',
  fuchsia: 'border-fuchsia-500/60 bg-slate-900',
};

function AbilitySlot({
  keyLabel,
  name,
  active,
  cooldown,
  maxCooldown,
  accent,
}: {
  keyLabel: string;
  name: string;
  active: boolean;
  cooldown: number;
  maxCooldown: number;
  accent: string;
}) {
  const ready = cooldown <= 0.05;
  const pct = maxCooldown > 0 ? Math.min(100, (cooldown / maxCooldown) * 100) : 0;
  const borderClass = active
    ? 'border-white bg-violet-600/40'
    : ready
      ? (ACCENT_BORDER_CLASSES[accent] ?? 'border-slate-600 bg-slate-900')
      : 'border-slate-700 bg-slate-900/60 opacity-70';

  return (
    <div className={`relative flex w-16 flex-col items-center overflow-hidden rounded border px-1.5 py-1 ${borderClass}`}>
      {!ready && (
        <div
          className="absolute inset-x-0 bottom-0 bg-slate-950/80"
          style={{ height: `${pct}%` }}
        />
      )}
      <span className="relative z-10 font-mono-num text-[10px] font-bold text-amber-300">[{keyLabel}]</span>
      <span className="relative z-10 truncate text-[10px] font-semibold text-white">
        {ready ? name : `${cooldown.toFixed(1)}s`}
      </span>
    </div>
  );
}
