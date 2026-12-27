import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

export interface ActionButtonProps {
  label?: string;
  sublabel?: string;
  icon?: ReactNode;
  variant?: 'gold' | 'sky' | 'purple' | 'crimson' | 'evergreen' | 'frost' | 'slate';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'pill';
  badge?: string | number;
  /** Center big bold number (like cooldown/ammo count inside purple ring button) */
  centerValue?: string | number;
  /** 0..1 progress ring drawn around the outside edge of circular buttons */
  ringProgress?: number;
  ringColor?: string;
  highlight?: boolean;
  disabled?: boolean;
  onPressStart?: () => void;
  onPressEnd?: () => void;
  onTap?: () => void;
  className?: string;
  'aria-label'?: string;
}

const VARIANT_CLASSES: Record<NonNullable<ActionButtonProps['variant']>, string> = {
  gold:
    'bg-gradient-to-b from-[#FFE675] via-[#FFBE24] to-[#E58A00] border-[#783E00] text-[#4A2500] shadow-[0_5px_0_#663400,0_12px_26px_rgba(0,0,0,0.34)]',
  sky:
    'bg-gradient-to-b from-[#45BCFF] via-[#2194F0] to-[#1268CC] border-[#0A3066] text-white shadow-[0_5px_0_#08254F,0_10px_22px_rgba(0,0,0,0.34)]',
  purple:
    'bg-gradient-to-b from-[#B27BFF] via-[#8346E8] to-[#5822B5] border-[#260D59] text-white shadow-[0_5px_0_#1D0945,0_10px_22px_rgba(0,0,0,0.38)]',
  crimson:
    'bg-gradient-to-b from-[#FF6E72] via-[#E1383D] to-[#AA1E23] border-[#5B0C10] text-white shadow-[0_5px_0_#4A0A0D,0_10px_22px_rgba(0,0,0,0.36)]',
  evergreen:
    'bg-gradient-to-b from-[#48DE91] via-[#20AD67] to-[#107845] border-[#083F24] text-white shadow-[0_5px_0_#06301B,0_10px_22px_rgba(0,0,0,0.36)]',
  frost:
    'bg-gradient-to-b from-[#FFFFFF] via-[#DEEEFF] to-[#A9CDF0] border-[#1A437A] text-[#0E2B54] shadow-[0_5px_0_#12315C,0_10px_20px_rgba(0,0,0,0.3)]',
  slate:
    'bg-[rgba(16,44,82,0.78)] border-[#0A2245] text-white shadow-[0_4px_0_rgba(7,20,40,0.85),0_8px_18px_rgba(0,0,0,0.3)]',
};

const SIZE_CIRCLE: Record<NonNullable<ActionButtonProps['size']>, { cls: string; px: number }> = {
  xs: { cls: 'w-11 h-11 text-[10px]', px: 44 },
  sm: { cls: 'w-14 h-14 text-[10px]', px: 56 },
  md: { cls: 'w-16 h-16 text-[11px]', px: 64 },
  lg: { cls: 'w-[76px] h-[76px] text-xs', px: 76 },
  xl: { cls: 'w-[92px] h-[92px] text-xs', px: 92 },
};

/**
 * Glossy cartoon beveled multi-touch button inspired by mobile party brawlers.
 * Pointer-capture safe with optional outer radial progress ring.
 */
export function ActionButton({
  label,
  sublabel,
  icon,
  variant = 'gold',
  size = 'md',
  shape = 'circle',
  badge,
  centerValue,
  ringProgress,
  ringColor = '#E09EFF',
  highlight = false,
  disabled = false,
  onPressStart,
  onPressEnd,
  onTap,
  className = '',
  'aria-label': ariaLabel,
}: ActionButtonProps) {
  const pointerIdRef = useRef<number | null>(null);
  const onPressEndRef = useRef(onPressEnd);
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    onPressEndRef.current = onPressEnd;
  }, [onPressEnd]);

  const release = useCallback(() => {
    if (pointerIdRef.current !== null || pressed) {
      pointerIdRef.current = null;
      setPressed(false);
      onPressEndRef.current?.();
    }
  }, [pressed]);

  useEffect(() => {
    const handleClear = () => {
      pointerIdRef.current = null;
      setPressed(false);
      onPressEndRef.current?.();
    };
    const handleVisibility = () => {
      if (document.hidden) handleClear();
    };
    window.addEventListener('blur', handleClear);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleClear);
      document.removeEventListener('visibilitychange', handleVisibility);
      pointerIdRef.current = null;
      onPressEndRef.current?.();
    };
  }, []);

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || pointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
    setPressed(true);
    onPressStart?.();
    onTap?.();
  };

  const handlePointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    release();
  };

  const circleMeta = SIZE_CIRCLE[size];
  const shapeCls =
    shape === 'circle' ? `rounded-full ${circleMeta.cls}` : 'rounded-2xl px-5 py-3.5 text-xs';

  const ringR = 45;
  const ringCirc = 2 * Math.PI * ringR;
  const clampedRing = ringProgress !== undefined ? Math.max(0, Math.min(1, ringProgress)) : null;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel || label || (centerValue !== undefined ? String(centerValue) : 'Action button')}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={handlePointerUp}
      style={{ touchAction: 'none' }}
      className={`relative select-none border-[3.5px] font-extrabold uppercase tracking-wider flex flex-col items-center justify-center transition-transform duration-75 ${shapeCls} ${
        VARIANT_CLASSES[variant]
      } ${pressed ? 'translate-y-[3px] scale-93 brightness-108 !shadow-[0_2px_0_rgba(0,0,0,0.55)]' : ''} ${
        highlight ? 'ring-4 ring-white/90' : ''
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      {/* Cartoon glossy inner shine rim */}
      <span
        className={`pointer-events-none absolute inset-[2px] border-[1.5px] border-white/45 ${
          shape === 'circle' ? 'rounded-full' : 'rounded-[12px]'
        }`}
      />
      <span
        className={`pointer-events-none absolute top-[5px] left-[22%] right-[22%] h-[20%] bg-white/35 ${
          shape === 'circle' ? 'rounded-full' : 'rounded-md'
        }`}
      />

      {/* Optional radial progress ring around circle button */}
      {shape === 'circle' && clampedRing !== null && (
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute -inset-[6px] w-[calc(100%+12px)] h-[calc(100%+12px)] -rotate-90"
        >
          <circle
            cx="50"
            cy="50"
            r={ringR}
            fill="none"
            stroke="rgba(12, 24, 52, 0.55)"
            strokeWidth="7"
          />
          <circle
            cx="50"
            cy="50"
            r={ringR}
            fill="none"
            stroke={ringColor}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={ringCirc}
            strokeDashoffset={ringCirc * (1 - clampedRing)}
          />
        </svg>
      )}

      {badge !== undefined && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[24px] h-[24px] px-1 rounded-full bg-[#133C75] border-[2.5px] border-[#091F3E] text-[#FFE169] text-[11px] font-black tabular-nums flex items-center justify-center shadow z-20">
          {badge}
        </span>
      )}

      <span className="relative z-10 flex flex-col items-center justify-center gap-0.5 leading-none">
        {icon}
        {centerValue !== undefined && (
          <span className="text-xl sm:text-2xl font-black text-white party-stroke-text tabular-nums leading-none">
            {centerValue}
          </span>
        )}
        {label && (
          <span
            className={`leading-none ${
              variant === 'gold' || variant === 'frost'
                ? 'text-[10px] font-black'
                : 'text-[10px] font-black party-stroke-text'
            }`}
          >
            {label}
          </span>
        )}
        {sublabel && (
          <span className="text-[9px] opacity-90 leading-none font-mono">{sublabel}</span>
        )}
      </span>
    </button>
  );
}
