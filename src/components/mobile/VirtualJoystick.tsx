import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

export interface VirtualJoystickProps {
  /** Outer joystick base diameter in pixels */
  size?: number;
  /** Thumb knob diameter in pixels */
  knobSize?: number;
  /** Fractional deadzone (0..0.4) */
  deadzone?: number;
  /** Visual style: 'arrows' matches bright sky-blue 4-arrow mobile party joystick, 'button' looks like a sleek floating circular action button that can also be dragged to aim */
  variant?: 'arrows' | 'aim-button';
  /** Accent palette */
  accent?: 'sky' | 'gold' | 'crimson' | 'evergreen' | 'frost';
  /** Optional custom icon rendered inside the knob */
  icon?: ReactNode;
  /** Optional short accessible label */
  label?: string;
  /** Disabled state */
  disabled?: boolean;
  /** Emits normalized direction vector (-1..1, -1..1) and active state */
  onChange: (x: number, y: number, active: boolean) => void;
  /** Optional quick tap handler (e.g. tap aim button to auto-lock nearest target) */
  onQuickTap?: () => void;
  /** Optional className for outer wrapper positioning */
  className?: string;
}

const ACCENT_PALETTE: Record<
  NonNullable<VirtualJoystickProps['accent']>,
  { ring: string; activeRing: string; inner: string; knob: string; border: string }
> = {
  sky: {
    ring: 'bg-[rgba(130,214,255,0.22)] border-[rgba(255,255,255,0.58)]',
    activeRing: 'bg-[rgba(86,196,255,0.34)] border-white',
    inner: 'bg-[rgba(12,68,128,0.22)] border-[rgba(255,255,255,0.48)]',
    knob: 'bg-gradient-to-b from-[#45B8FF] via-[#2192F0] to-[#1369CC] text-white',
    border: 'border-[#0B356B]',
  },
  gold: {
    ring: 'bg-[rgba(255,214,88,0.2)] border-[rgba(255,244,195,0.65)]',
    activeRing: 'bg-[rgba(255,204,54,0.3)] border-[#FFF4C2]',
    inner: 'bg-[rgba(130,78,8,0.22)] border-[rgba(255,244,195,0.5)]',
    knob: 'bg-gradient-to-b from-[#FFE169] via-[#FFC125] to-[#E68A00] text-[#4A2500]',
    border: 'border-[#6E3B00]',
  },
  crimson: {
    ring: 'bg-[rgba(255,112,118,0.22)] border-[rgba(255,220,222,0.58)]',
    activeRing: 'bg-[rgba(240,80,86,0.34)] border-white',
    inner: 'bg-[rgba(110,18,24,0.24)] border-[rgba(255,220,222,0.45)]',
    knob: 'bg-gradient-to-b from-[#FF6B70] to-[#C8282D] text-white',
    border: 'border-[#641014]',
  },
  evergreen: {
    ring: 'bg-[rgba(80,226,158,0.22)] border-[rgba(218,255,238,0.58)]',
    activeRing: 'bg-[rgba(48,200,132,0.34)] border-white',
    inner: 'bg-[rgba(12,78,50,0.22)] border-[rgba(218,255,238,0.45)]',
    knob: 'bg-gradient-to-b from-[#45D68E] to-[#178752] text-white',
    border: 'border-[#0A4026]',
  },
  frost: {
    ring: 'bg-[rgba(220,240,255,0.22)] border-[rgba(255,255,255,0.65)]',
    activeRing: 'bg-[rgba(180,222,255,0.36)] border-white',
    inner: 'bg-[rgba(22,52,92,0.22)] border-[rgba(255,255,255,0.45)]',
    knob: 'bg-gradient-to-b from-[#FFFFFF] to-[#BBD8F6] text-[#0D2A52]',
    border: 'border-[#12386B]',
  },
};

/**
 * Playful glossy mobile party-game virtual joystick with Pointer Capture.
 * Tracks its own pointerId so simultaneous thumb controls (move + aim + throw)
 * work independently without scrolling or cancelling each other.
 */
export function VirtualJoystick({
  size = 132,
  knobSize = 60,
  deadzone = 0.1,
  variant = 'arrows',
  accent = 'sky',
  icon,
  label,
  disabled = false,
  onChange,
  onQuickTap,
  className = '',
}: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const movedRef = useRef(false);
  const downPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const onChangeRef = useRef(onChange);
  const onQuickTapRef = useRef(onQuickTap);
  const [active, setActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onQuickTapRef.current = onQuickTap;
  }, [onQuickTap]);

  const maxRadius = Math.max(12, (size - knobSize) / 2);

  const applyVisualOffset = useCallback((dx: number, dy: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
  }, []);

  const resetStick = useCallback(() => {
    pointerIdRef.current = null;
    setActive(false);
    applyVisualOffset(0, 0);
    onChangeRef.current(0, 0, false);
  }, [applyVisualOffset]);

  useEffect(() => {
    if (disabled) resetStick();
  }, [disabled, resetStick]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) resetStick();
    };
    window.addEventListener('blur', resetStick);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', resetStick);
      document.removeEventListener('visibilitychange', handleVisibility);
      resetStick();
    };
  }, [resetStick]);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const rawDx = clientX - centerX;
      const rawDy = clientY - centerY;
      const dist = Math.hypot(rawDx, rawDy);

      const clampedDist = Math.min(maxRadius, dist);
      const angle = dist > 0 ? Math.atan2(rawDy, rawDx) : 0;
      applyVisualOffset(Math.cos(angle) * clampedDist, Math.sin(angle) * clampedDist);

      const normalizedMag = Math.min(1, dist / maxRadius);
      if (normalizedMag < deadzone) {
        if (variant !== 'aim-button') {
          onChangeRef.current(0, 0, true);
        }
      } else {
        const rescaled = (normalizedMag - deadzone) / (1 - deadzone);
        onChangeRef.current(Math.cos(angle) * rescaled, Math.sin(angle) * rescaled, true);
      }
    },
    [applyVisualOffset, deadzone, maxRadius, variant]
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || pointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    movedRef.current = false;
    downPosRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture issues
    }
    setActive(true);
    if (variant === 'arrows') {
      updateFromPointer(e.clientX, e.clientY);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (
      Math.hypot(e.clientX - downPosRef.current.x, e.clientY - downPosRef.current.y) >
      (variant === 'aim-button' ? 6 : 8)
    ) {
      movedRef.current = true;
    }
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerRelease = (e: PointerEvent<HTMLDivElement>) => {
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
    if (!movedRef.current && onQuickTapRef.current) {
      onQuickTapRef.current();
    }
    resetStick();
  };

  const pal = ACCENT_PALETTE[accent];

  return (
    <div
      className={`flex flex-col items-center gap-0.5 select-none touch-none ${
        disabled ? 'opacity-45 pointer-events-none' : ''
      } ${className}`}
    >
      <div
        ref={baseRef}
        role="application"
        aria-label={label ? `${label} virtual joystick` : 'Virtual joystick'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        onLostPointerCapture={handlePointerRelease}
        style={{ width: size, height: size, touchAction: 'none' }}
        className={`relative rounded-full flex items-center justify-center transition-colors duration-100 ${
          variant === 'arrows'
            ? `border-2 ${active ? pal.activeRing : pal.ring}`
            : active
              ? `border-2 ${pal.activeRing}`
              : 'bg-transparent border-2 border-transparent'
        }`}
      >
        {/* Translucent inner socket ring (only visible on movement joystick or while dragging aim) */}
        {(variant === 'arrows' || active) && (
          <span
            className={`absolute w-[42%] h-[42%] rounded-full border-2 pointer-events-none ${pal.inner}`}
          />
        )}

        {/* Solid glossy cartoon thumb knob */}
        <div
          ref={knobRef}
          style={{ width: knobSize, height: knobSize }}
          className={`relative rounded-full border-[3px] flex items-center justify-center pointer-events-none shadow-[0_5px_0_rgba(7,24,52,0.7),0_10px_22px_rgba(0,0,0,0.35)] ${
            active ? 'transition-none scale-105 brightness-105' : 'transition-transform duration-150 ease-out'
          } ${pal.knob} ${pal.border}`}
        >
          {/* Inner glossy rim highlight */}
          <span className="absolute inset-[2px] rounded-full border-[1.5px] border-white/45 pointer-events-none" />
          <span className="absolute top-[5px] left-[22%] right-[22%] h-[22%] rounded-full bg-white/35 pointer-events-none" />

          {variant === 'arrows' ? (
            <div className="relative w-full h-full pointer-events-none">
              {/* Up */}
              <svg
                viewBox="0 0 12 10"
                className="w-3 h-2.5 absolute top-[7px] left-1/2 -translate-x-1/2 fill-white drop-shadow-[0_1px_0_rgba(7,24,52,0.6)]"
              >
                <path d="M6 0L12 10H0L6 0Z" />
              </svg>
              {/* Down */}
              <svg
                viewBox="0 0 12 10"
                className="w-3 h-2.5 absolute bottom-[7px] left-1/2 -translate-x-1/2 fill-white drop-shadow-[0_1px_0_rgba(7,24,52,0.6)]"
              >
                <path d="M6 10L0 0H12L6 10Z" />
              </svg>
              {/* Left */}
              <svg
                viewBox="0 0 10 12"
                className="w-2.5 h-3 absolute left-[7px] top-1/2 -translate-y-1/2 fill-white drop-shadow-[0_1px_0_rgba(7,24,52,0.6)]"
              >
                <path d="M0 6L10 0V12L0 6Z" />
              </svg>
              {/* Right */}
              <svg
                viewBox="0 0 10 12"
                className="w-2.5 h-3 absolute right-[7px] top-1/2 -translate-y-1/2 fill-white drop-shadow-[0_1px_0_rgba(7,24,52,0.6)]"
              >
                <path d="M10 6L0 12V0L10 6Z" />
              </svg>
            </div>
          ) : (
            <div className="relative z-10 flex items-center justify-center">{icon}</div>
          )}
        </div>
      </div>

      {label && variant === 'aim-button' && (
        <span className="text-[10px] font-black uppercase tracking-wider text-white party-stroke-text -mt-2 pointer-events-none">
          {label}
        </span>
      )}
    </div>
  );
}
