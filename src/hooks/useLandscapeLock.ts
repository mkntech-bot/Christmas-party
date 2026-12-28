import { useCallback, useEffect, useState } from 'react';

export interface LandscapeLockState {
  /** True when a touch/phone viewport is currently held in portrait orientation. */
  isPortraitMobile: boolean;
  /** True when currently in a compact landscape viewport (e.g., phone sideways). */
  isShortLandscape: boolean;
  /** Manually request landscape orientation (safe no-op if unsupported). */
  attemptLandscapeLock: () => void;
}

/**
 * Requests landscape screen orientation for the active Snowball Fight experience
 * and restores normal orientation on exit. Also reports portrait-phone state so
 * screens can show a clean rotate-your-phone fallback only when needed.
 */
export function useLandscapeLock(enabled: boolean): LandscapeLockState {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isShortLandscape, setIsShortLandscape] = useState(false);

  const attemptLandscapeLock = useCallback(() => {
    if (!enabled || typeof window === 'undefined') return;
    try {
      const ori = window.screen?.orientation as { lock?: (o: string) => Promise<void> } | undefined;
      if (ori && typeof ori.lock === 'function') {
        ori.lock('landscape').catch(() => {
          // Browsers / non-installed PWAs may block orientation.lock; fallback prompt handles it.
        });
      }
    } catch {
      // Gracefully ignore unsupported Screen Orientation API implementations
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setIsPortraitMobile(false);
      setIsShortLandscape(false);
      return;
    }

    const syncViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const touchLike =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches;
      setIsPortraitMobile(touchLike && h > w && w < 768);
      setIsShortLandscape(w > h && h <= 520);
    };

    syncViewport();
    attemptLandscapeLock();

    const handleGestureLock = () => {
      attemptLandscapeLock();
    };

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.screen?.orientation?.addEventListener?.('change', syncViewport);
    window.addEventListener('pointerdown', handleGestureLock, { once: true, passive: true });

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.screen?.orientation?.removeEventListener?.('change', syncViewport);
      window.removeEventListener('pointerdown', handleGestureLock);
      try {
        window.screen?.orientation?.unlock?.();
      } catch {
        // Ignore unlock errors on browsers that do not implement unlock()
      }
    };
  }, [enabled, attemptLandscapeLock]);

  return { isPortraitMobile, isShortLandscape, attemptLandscapeLock };
}
