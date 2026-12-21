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

export function Snowfall({ active }: { active: boolean }) {
  const flakes = useMemo<Snowflake[]>(() => {
    return Array.from({ length: 42 }, (_, i) => ({
      id: i,
      left: (i * 23.7) % 100,
      size: 4 + (i % 5) * 2,
      duration: 6 + (i % 7) * 1.4,
      delay: -((i * 0.9) % 8),
      opacity: 0.45 + (i % 4) * 0.15,
      drift: (i % 2 === 0 ? 1 : -1) * (12 + (i % 4) * 8),
    }));
  }, []);

  if (!active) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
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
