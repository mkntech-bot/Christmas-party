import { useCallback, useEffect, useRef, useState } from 'react';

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

  const fullscreenRequestedByHook = useRef(false);

  const attemptLandscapeLock = useCallback(() => {
    if (!enabled || typeof window === 'undefined') return;

    const lockOrientation = () => {
      try {
        const ori = window.screen?.orientation as
          | { lock?: (o: string) => Promise<void> }
          | undefined;
        if (ori && typeof ori.lock === 'function') {
          void ori.lock('landscape').catch(() => {
            // Some Android/browser combinations still reject orientation locking.
            // The existing rotate-phone overlay remains the manual fallback.
          });
        }
      } catch {
        // Gracefully ignore unsupported Screen Orientation API implementations.
      }
    };

    // Android Chrome generally permits orientation locking only in fullscreen
    // (or an installed app context). Request fullscreen synchronously from the
    // user's tap, then lock orientation once fullscreen has been entered.
    try {
      if (document.fullscreenElement) {
        lockOrientation();
        return;
      }

      const root = document.documentElement;
      if (typeof root.requestFullscreen === 'function') {
        const fullscreenPromise = root.requestFullscreen();
        fullscreenRequestedByHook.current = true;
        void fullscreenPromise.then(lockOrientation).catch(() => {
          // Fullscreen may be denied by the browser; still try the orientation API.
          lockOrientation();
        });
        return;
      }
    } catch {
      // Continue with a direct orientation-lock attempt if fullscreen is unavailable.
    }

    lockOrientation();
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

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.screen?.orientation?.addEventListener?.('change', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.screen?.orientation?.removeEventListener?.('change', syncViewport);
      try {
        window.screen?.orientation?.unlock?.();
      } catch {
        // Ignore unlock errors on browsers that do not implement unlock().
      }
      if (fullscreenRequestedByHook.current && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {
          // The browser may already have exited fullscreen.
        });
      }
      fullscreenRequestedByHook.current = false;
    };
  }, [enabled, attemptLandscapeLock]);

  return { isPortraitMobile, isShortLandscape, attemptLandscapeLock };
}
