import { useCallback, useEffect, useRef, useState } from 'react';

export type LandscapeLockStatus =
  | 'idle'
  | 'requesting'
  | 'locked'
  | 'fullscreen-only'
  | 'manual-required';

export interface LandscapeLockState {
  /** True when a touch/phone viewport is currently held in portrait orientation. */
  isPortraitMobile: boolean;
  /** True when currently in a compact landscape viewport (e.g., phone sideways). */
  isShortLandscape: boolean;
  /** Current status of automatic fullscreen/orientation lock. */
  lockStatus: LandscapeLockStatus;
  /** Human-readable fallback/error explanation when automatic rotation fails or is unsupported. */
  lockMessage: string | null;
  /** True while fullscreen/orientation lock promises are currently pending. */
  isLocking: boolean;
  /** True when the document is currently in fullscreen mode. */
  isFullscreen: boolean;
  /** User-gesture handler: requests fullscreen (when supported), then screen.orientation.lock('landscape'). */
  attemptLandscapeLock: () => Promise<boolean>;
}

interface WebKitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebKitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

type OrientationWithLock = Omit<ScreenOrientation, 'lock'> & {
  lock?: (orientation: OrientationLockType) => Promise<void>;
};

// Track active Snowball Fight lock owners across Lobby -> Character Select -> Arena
// so transitioning between screens does not flicker out of fullscreen, while leaving
// Snowball Fight completely unlocks orientation and exits fullscreen cleanly.
let activeLockOwners = 0;
let enteredFullscreenByHook = false;

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebKitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function requestDocFullscreen(): Promise<{ ok: boolean; error?: string }> {
  if (typeof document === 'undefined') {
    return { ok: false, error: 'Document unavailable.' };
  }
  if (getFullscreenElement()) {
    return { ok: true };
  }
  const el = document.documentElement as WebKitElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      enteredFullscreenByHook = true;
      return { ok: true };
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await Promise.resolve(el.webkitRequestFullscreen());
      enteredFullscreenByHook = true;
      return { ok: true };
    }
    return { ok: false, error: 'Fullscreen mode is not supported in this browser.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg || 'Fullscreen request was blocked.' };
  }
}

async function exitDocFullscreenIfOwned(): Promise<void> {
  if (!enteredFullscreenByHook || typeof document === 'undefined') return;
  enteredFullscreenByHook = false;
  if (!getFullscreenElement()) return;
  const doc = document as WebKitDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await Promise.resolve(doc.webkitExitFullscreen());
    }
  } catch {
    // Ignore exit errors if browser already exited fullscreen
  }
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: fullscreen)').matches === true ||
    nav.standalone === true
  );
}

function describeLockFailure(err: unknown, fullscreenOk: boolean): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('not supported') || lower.includes('not available') || lower.includes('notsupported')) {
    return fullscreenOk
      ? 'Fullscreen opened, but this browser does not support automatic rotation. Enable Auto-Rotate and turn your phone sideways.'
      : 'Automatic rotation is not supported here. Enable Auto-Rotate on your phone and rotate it sideways manually.';
  }
  if (lower.includes('fullscreen')) {
    return 'Your browser requires fullscreen or an installed app to auto-rotate. Enable Auto-Rotate and turn your phone sideways manually.';
  }
  if (lower.includes('denied') || lower.includes('security') || lower.includes('sandbox')) {
    return 'Auto-rotation was blocked by the browser or frame settings. Turn off Portrait Lock and rotate your phone sideways manually.';
  }
  return fullscreenOk
    ? 'Fullscreen opened, but automatic rotation was blocked. Turn off Portrait Lock and rotate your phone sideways.'
    : 'Could not rotate automatically. Turn off Portrait Lock / enable Auto-Rotate and rotate your phone sideways manually.';
}

/**
 * Manages fullscreen + landscape screen orientation locking for Snowball Fight.
 * Preserves desktop behavior, surfaces real API rejections visibly, avoids
 * spamming lock requests on every render, and exits fullscreen/unlocks on leave.
 */
export function useLandscapeLock(enabled: boolean): LandscapeLockState {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isShortLandscape, setIsShortLandscape] = useState(false);
  const [lockStatus, setLockStatus] = useState<LandscapeLockStatus>('idle');
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const autoTriedRef = useRef(false);

  const syncViewport = useCallback(() => {
    if (typeof window === 'undefined') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const touchLike =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches;
    const portrait = touchLike && h > w && w < 768;
    setIsPortraitMobile(portrait);
    setIsShortLandscape(w > h && h <= 520);
    setIsFullscreen(Boolean(getFullscreenElement()));
    if (!portrait && w > h) {
      setLockStatus((prev) => (prev === 'locked' ? prev : 'idle'));
      setLockMessage(null);
    }
  }, []);

  const runLandscapeLock = useCallback(
    async (withFullscreen: boolean): Promise<boolean> => {
      if (!enabled || typeof window === 'undefined' || inFlightRef.current) return false;

      // Already landscape — no need to request lock again.
      if (window.innerWidth > window.innerHeight) {
        setLockStatus('locked');
        setLockMessage(null);
        return true;
      }

      inFlightRef.current = true;
      if (mountedRef.current) {
        setLockStatus('requesting');
        setLockMessage(null);
      }

      try {
        let fullscreenOk = Boolean(getFullscreenElement());

        // On Android Chrome, screen.orientation.lock() requires fullscreen in regular browser tabs.
        // Calling requestFullscreen() synchronously before any await preserves the user gesture token.
        if (withFullscreen && !fullscreenOk) {
          const fsResult = await requestDocFullscreen();
          fullscreenOk = fsResult.ok;
          if (mountedRef.current) {
            setIsFullscreen(fullscreenOk);
          }
        }

        const ori = window.screen?.orientation as OrientationWithLock | undefined;
        if (!ori || typeof ori.lock !== 'function') {
          if (mountedRef.current) {
            setLockStatus(fullscreenOk ? 'fullscreen-only' : 'manual-required');
            setLockMessage(describeLockFailure('not supported', fullscreenOk));
          }
          return false;
        }

        try {
          await ori.lock('landscape');
          if (mountedRef.current) {
            setLockStatus('locked');
            setLockMessage(null);
            syncViewport();
          }
          return true;
        } catch (err) {
          if (mountedRef.current) {
            setLockStatus(fullscreenOk ? 'fullscreen-only' : 'manual-required');
            setLockMessage(describeLockFailure(err, fullscreenOk));
            syncViewport();
          }
          return false;
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [enabled, syncViewport]
  );

  const attemptLandscapeLock = useCallback((): Promise<boolean> => {
    return runLandscapeLock(true);
  }, [runLandscapeLock]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setIsPortraitMobile(false);
      setIsShortLandscape(false);
      setLockStatus('idle');
      setLockMessage(null);
      setIsFullscreen(false);
      autoTriedRef.current = false;
      return;
    }

    activeLockOwners += 1;
    syncViewport();

    // Only attempt a single silent auto-lock in installed standalone/fullscreen PWA mode.
    // In regular Android Chrome tabs, wait for the real "Switch to Landscape" button tap so
    // requestFullscreen() + orientation.lock() receive a valid user gesture token.
    if (!autoTriedRef.current && isStandalonePwa() && window.innerHeight > window.innerWidth) {
      autoTriedRef.current = true;
      void runLandscapeLock(false);
    }

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
      syncViewport();
    };

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.screen?.orientation?.addEventListener?.('change', syncViewport);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.screen?.orientation?.removeEventListener?.('change', syncViewport);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);

      activeLockOwners = Math.max(0, activeLockOwners - 1);
      if (activeLockOwners === 0) {
        try {
          window.screen?.orientation?.unlock?.();
        } catch {
          // Ignore unlock errors on browsers that do not implement unlock()
        }
        void exitDocFullscreenIfOwned();
      }
    };
  }, [enabled, syncViewport, runLandscapeLock]);

  return {
    isPortraitMobile,
    isShortLandscape,
    lockStatus,
    lockMessage,
    isLocking: lockStatus === 'requesting',
    isFullscreen,
    attemptLandscapeLock,
  };
}
