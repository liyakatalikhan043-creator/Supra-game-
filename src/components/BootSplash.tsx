import { useEffect, useRef } from 'react';

interface BootSplashProps {
  onFinish: () => void;
}

export function BootSplash({ onFinish }: BootSplashProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(onFinish, 2500);
    const onKey = () => onFinish();
    window.addEventListener('keydown', onKey);

    const canvas = canvasRef.current;
    let raf = 0;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.parentElement?.clientWidth || window.innerWidth;
      canvas.height = canvas.parentElement?.clientHeight || window.innerHeight;
      const particles = Array.from({ length: 56 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.9,
        vy: -0.3 - Math.random() * 1.1,
        r: 1.2 + Math.random() * 2.4,
        alpha: 0.25 + Math.random() * 0.65,
      }));

      const draw = () => {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = canvas.height + 10;
            p.x = Math.random() * canvas.width;
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(167, 139, 250, ${p.alpha})`;
          ctx.fill();
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
    }

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
    };
  }, [onFinish]);

  return (
    <div
      onClick={onFinish}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-slate-950 px-6"
    >
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-xl border border-violet-500/50 bg-slate-900">
          <svg className="h-9 w-9 text-violet-400" viewBox="0 0 36 36" fill="none">
            <path
              d="M18 3L31 11V25L18 33L5 25V11L18 3Z"
              stroke="currentColor"
              strokeWidth="2.2"
            />
            <path d="M18 9L24 18H19L21 27L12 18H17L18 9Z" fill="currentColor" />
          </svg>
        </div>
        <p className="font-display text-xs font-bold tracking-[0.36em] text-violet-300 sm:text-sm">
          DILSHANZ GAMES PRESENTS
        </p>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[0.16em] text-white sm:text-6xl">
          K MAN
        </h1>
        <p className="mt-1 font-display text-base font-bold tracking-[0.34em] text-amber-400 sm:text-xl">
          THE PRIDE
        </p>
        <p className="mt-8 text-xs text-slate-500">Tap, click, or press any key to continue</p>
      </div>
    </div>
  );
}
