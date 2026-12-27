import { useMemo } from 'react';

interface SnowfallProps {
  enabled: boolean;
}

export function SnowfallLayer({ enabled }: SnowfallProps) {
  const flakes = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 4.3 + (idx % 3) * 2.1) % 100}%`,
        size: idx % 4 === 0 ? 4 : idx % 2 === 0 ? 3 : 2,
        duration: `${16 + (idx % 7) * 3}s`,
        delay: `${-(idx * 1.4)}s`,
        opacity: 0.16 + (idx % 4) * 0.08,
      })),
    []
  );

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="snowflake-drift absolute top-0 rounded-full bg-[#F4F7FB]"
          style={{
            left: flake.left,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
          }}
        />
      ))}
    </div>
  );
}
