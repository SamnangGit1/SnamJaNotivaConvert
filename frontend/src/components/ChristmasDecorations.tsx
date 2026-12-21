import { useMemo } from "react";

interface Snowflake {
  id: number;
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  drift: number;
}

export function SnowfallEffect({
  active,
  animate = true,
}: {
  active: boolean;
  animate?: boolean;
}) {
  const flakes = useMemo<Snowflake[]>(() => {
    return Array.from({ length: 36 }, (_, i) => ({
      id: i,
      left: (i * 27.3) % 100,
      size: 4 + (i % 5) * 1.8,
      duration: 7 + (i % 7) * 1.5,
      delay: -((i * 0.9) % 9),
      opacity: 0.4 + (i % 4) * 0.15,
      drift: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 8),
    }));
  }, []);

  if (!active || !animate) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="christmas-snowflake"
          style={
            {
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--drift": `${flake.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function ChristmasLights({ active }: { active: boolean }) {
  if (!active) return null;
  const bulbs = Array.from({ length: 18 }, (_, i) => i);
  const colors = ["#ef4444", "#22c55e", "#f59e0b", "#a855f7"];

  return (
    <div
      className="pointer-events-none relative z-20 flex w-full items-center justify-around overflow-hidden py-1"
      aria-hidden="true"
    >
      {bulbs.map((i) => {
        const color = colors[i % colors.length];
        return (
          <span
            key={i}
            className="christmas-bulb size-2.5 rounded-full"
            style={{
              backgroundColor: color,
              boxShadow: `0 0 10px ${color}`,
              animationDelay: `${(i % 4) * 0.35}s`,
            }}
          />
        );
      })}
    </div>
  );
}

export function ChristmasTreeDecoration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 80"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <polygon points="32,6 14,32 50,32" fill="#15803d" />
      <polygon points="32,20 10,48 54,48" fill="#166534" />
      <polygon points="32,34 6,64 58,64" fill="#14532d" />
      <rect x="27" y="64" width="10" height="10" rx="2" fill="#78350f" />
      <circle cx="32" cy="6" r="3.5" fill="#fbbf24" />
      <circle cx="24" cy="30" r="2.2" fill="#ef4444" />
      <circle cx="38" cy="40" r="2.2" fill="#fbbf24" />
      <circle cx="22" cy="54" r="2.4" fill="#ef4444" />
      <circle cx="42" cy="56" r="2.4" fill="#a855f7" />
    </svg>
  );
}

export function ChristmasGiftDecoration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <rect x="8" y="18" width="32" height="24" rx="4" fill="#dc2626" />
      <rect x="6" y="14" width="36" height="7" rx="2.5" fill="#b91c1c" />
      <rect x="21" y="14" width="6" height="28" fill="#fbbf24" />
      <rect x="8" y="27" width="32" height="5" fill="#fbbf24" />
      <circle cx="20" cy="12" r="3.5" stroke="#fbbf24" strokeWidth="2.5" />
      <circle cx="28" cy="12" r="3.5" stroke="#fbbf24" strokeWidth="2.5" />
    </svg>
  );
}

export function ChristmasStars({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`pointer-events-none select-none ${className}`}
      fill="#fbbf24"
      aria-hidden="true"
    >
      <path d="M12 2l2.4 6.6L21 9.2l-5 4.4 1.6 6.6L12 16.8 6.4 20.2 8 13.6 3 9.2l6.6-.6L12 2z" />
    </svg>
  );
}
