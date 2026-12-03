import { useEffect } from 'react';
import { Award, FolderUp, Gamepad2, Play, Settings } from 'lucide-react';

interface MainMenuProps {
  onStart: () => void;
  onOpenControls: () => void;
  onOpenAssets: () => void;
  onOpenSettings: () => void;
  onOpenCredits: () => void;
}

export function MainMenu({
  onStart,
  onOpenControls,
  onOpenAssets,
  onOpenSettings,
  onOpenCredits,
}: MainMenuProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-10">
      {/* Left gradient scrim for clean contrast over live 3D New York skyline */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-full max-w-2xl"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,9,16,0.92) 0%, rgba(7,9,16,0.68) 55%, rgba(7,9,16,0) 100%)',
        }}
      />

      {/* Top Branding */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="text-[11px] font-semibold tracking-[0.2em] text-violet-300 sm:text-xs">
          DILSHANZ GAMES ORIGINAL
        </div>
      </div>

      {/* Main Title & Navigation (Left-aligned so center/right showcases the 3D Hero) */}
      <div className="pointer-events-auto relative z-10 max-w-lg">
        <div className="mb-2 inline-flex items-center gap-2 border-b border-violet-500/50 pb-1 text-[11px] font-medium tracking-wide text-slate-300 sm:mb-3 sm:pb-1.5 sm:text-xs">
          <span>Developed & Published by Dilshanz Games</span>
        </div>

        <div className="flex items-center gap-3">
          <svg className="h-9 w-9 shrink-0 text-violet-400 sm:h-11 sm:w-11" viewBox="0 0 36 36" fill="none">
            <path d="M18 3L31 11V25L18 33L5 25V11L18 3Z" stroke="currentColor" strokeWidth="2.2" />
            <path d="M19 8L25 18H19L21 28L11 17H17L19 8Z" fill="currentColor" />
          </svg>
          <div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              K MAN
            </h1>
            <p className="font-display text-base font-bold tracking-[0.28em] text-amber-400 sm:text-lg">
              THE PRIDE
            </p>
          </div>
        </div>

        <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-300 sm:mt-4 sm:text-sm">
          Soar across the New York skyline, patrol Central Park and South Beach, unleash thermal eye lasers, lift yellow cabs with super strength, and defeat the Apex Titan Mech.
        </p>

        <div className="mt-4 flex flex-col gap-2 sm:mt-6 sm:max-w-xs sm:gap-2.5">
          <button
            onClick={onStart}
            className="flex items-center justify-center gap-2.5 rounded-lg bg-violet-600 px-6 py-3 font-display text-xs font-bold tracking-wider text-white transition-colors hover:bg-violet-500 cursor-pointer sm:py-3.5 sm:text-sm"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>PLAY K MAN: THE PRIDE</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onOpenControls}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white cursor-pointer sm:px-4 sm:py-2.5"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-amber-400" />
              <span>Controls</span>
            </button>
            <button
              onClick={onOpenAssets}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white cursor-pointer sm:px-4 sm:py-2.5"
            >
              <FolderUp className="h-3.5 w-3.5 text-cyan-400" />
              <span>Asset Manager</span>
            </button>
            <button
              onClick={onOpenSettings}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white cursor-pointer sm:px-4 sm:py-2.5"
            >
              <Settings className="h-3.5 w-3.5 text-slate-300" />
              <span>Options</span>
            </button>
            <button
              onClick={onOpenCredits}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white cursor-pointer sm:px-4 sm:py-2.5"
            >
              <Award className="h-3.5 w-3.5 text-violet-400" />
              <span>Credits</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400 sm:text-xs">
        <span className="font-mono-num">v1.0 • Dilshanz Games</span>
        <span className="hidden sm:inline text-slate-400">
          WASD Move · Double-Space Fly · 1 / R-Click Laser · E Lift/Throw · Esc Pause
        </span>
      </div>
    </div>
  );
}
