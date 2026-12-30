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
  /** Human-readable explanation when automatic rotation fails or is unsupported. */
  lockMessage: string | null;
  /** True while fullscreen/orientation lock promises are currently pending. */
  isLocking: boolean;
  /** True when the document is currently in fullscreen mode. */
  isFullscreen: boolean;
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

// Track active Snowball Fight lock owners across Main Menu -> Character/Ability Select ->
// Lobby -> Loading Screen -> Arena so transitioning between screens never flickers out of
// landscape/fullscreen, while leaving Snowball Fight unlocks orientation & exits cleanly.
let activeLockOwners = 0;
let enteredFullscreenByHook = false;
let globalLockInFlight = false;

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebKitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function isTouchPhonePortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const touchLike =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches;
  return touchLike && h > w && w < 768;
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

function describeLockFailure(err: unknown, fullscreenOk: boolean): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('not supported') || lower.includes('not available') || lower.includes('notsupported')) {
    return fullscreenOk
      ? 'This browser does not support automatic rotation. Enable Auto-Rotate and turn your phone sideways.'
      : 'Automatic rotation is not supported in this browser. Enable Auto-Rotate and turn your phone sideways.';
  }
  if (lower.includes('fullscreen')) {
    return 'Turn off Portrait Lock / enable Auto-Rotate and rotate your phone sideways to play Snowball Fight.';
  }
  if (lower.includes('denied') || lower.includes('security') || lower.includes('sandbox')) {
    return 'Automatic rotation was blocked by the browser. Turn off Portrait Lock and rotate your phone sideways.';
  }
  return fullscreenOk
    ? 'Could not rotate automatically. Turn off Portrait Lock and rotate your phone sideways.'
    : 'Turn off Portrait Lock / enable Auto-Rotate and rotate your phone sideways to play Snowball Fight.';
}

/**
 * Call synchronously inside a user tap that opens Snowball Fight (e.g. PLAY, START,
 * Multiplayer Room) so Android Chrome grants fullscreen + landscape orientation lock
 * immediately without requiring a separate "Switch to Landscape" button.
 * Only invoke for Snowball Fight — never for African Christmas Runner or other games.
 */
export async function requestSnowballLandscapeNow(): Promise<{
  ok: boolean;
  fullscreenOk: boolean;
  message: string | null;
}> {
  if (typeof window === 'undefined') {
    return { ok: false, fullscreenOk: false, message: null };
  }
  if (window.innerWidth > window.innerHeight) {
    // Still attempt to lock if already landscape on a touch device so it stays locked across screens.
    const ori = window.screen?.orientation as OrientationWithLock | undefined;
    if (ori && typeof ori.lock === 'function' && isTouchDeviceNow()) {
      try {
        await ori.lock('landscape');
      } catch {
        // Non-fatal: device is already landscape.
      }
    }
    return { ok: true, fullscreenOk: Boolean(getFullscreenElement()), message: null };
  }
  if (!isTouchPhonePortrait() || globalLockInFlight) {
    return { ok: false, fullscreenOk: Boolean(getFullscreenElement()), message: null };
  }

  globalLockInFlight = true;
  try {
    let fullscreenOk = Boolean(getFullscreenElement());
    if (!fullscreenOk) {
      const fsResult = await requestDocFullscreen();
      fullscreenOk = fsResult.ok;
    }

    const ori = window.screen?.orientation as OrientationWithLock | undefined;
    if (!ori || typeof ori.lock !== 'function') {
      return {
        ok: false,
        fullscreenOk,
        message: describeLockFailure('not supported', fullscreenOk),
      };
    }

    try {
      await ori.lock('landscape');
      return { ok: true, fullscreenOk, message: null };
    } catch (err) {
      return {
        ok: false,
        fullscreenOk,
        message: describeLockFailure(err, fullscreenOk),
      };
    }
  } finally {
    globalLockInFlight = false;
  }
}

function isTouchDeviceNow(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * Automatically forces and maintains landscape orientation for Snowball Fight across
 * its main menu, character select, ability select, lobby, loading screen, and arena.
 * Preserves desktop behavior and unlocks orientation / exits fullscreen when leaving.
 */
export function useLandscapeLock(enabled: boolean): LandscapeLockState {
  const [isPortraitMobile, setIsPortraitMobile] = useState(() =>
    enabled ? isTouchPhonePortrait() : false
  );
  const [isShortLandscape, setIsShortLandscape] = useState(() =>
    enabled && typeof window !== 'undefined' ? window.innerWidth > window.innerHeight && window.innerHeight <= 520 : false
  );
  const [lockStatus, setLockStatus] = useState<LandscapeLockStatus>('idle');
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const mountedRef = useRef(true);
  const autoTriedRef = useRef(false);
  const gestureRetryAttachedRef = useRef(false);
  const inFlightRef = useRef(false);

  const syncViewport = useCallback(() => {
    if (typeof window === 'undefined') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const portrait = isTouchPhonePortrait();
    setIsPortraitMobile(portrait);
    setIsShortLandscape(w > h && h <= 520);
    setIsFullscreen(Boolean(getFullscreenElement()));
    if (!portrait && w > h) {
      setLockStatus((prev) => (prev === 'locked' ? prev : 'idle'));
      setLockMessage(null);
      autoTriedRef.current = false;
    }
  }, []);

  const attemptAutoLock = useCallback(
    async (withFullscreen: boolean) => {
      if (!enabled || typeof window === 'undefined' || inFlightRef.current) return;
      if (!isTouchPhonePortrait()) return;

      inFlightRef.current = true;
      if (mountedRef.current) {
        setLockStatus('requesting');
      }

      try {
        const res = withFullscreen
          ? await requestSnowballLandscapeNow()
          : await (async () => {
              const ori = window.screen?.orientation as OrientationWithLock | undefined;
              if (!ori || typeof ori.lock !== 'function') {
                return {
                  ok: false,
                  fullscreenOk: Boolean(getFullscreenElement()),
                  message: describeLockFailure('not supported', Boolean(getFullscreenElement())),
                };
              }
              try {
                await ori.lock('landscape');
                return { ok: true, fullscreenOk: Boolean(getFullscreenElement()), message: null };
              } catch (err) {
                return {
                  ok: false,
                  fullscreenOk: Boolean(getFullscreenElement()),
                  message: describeLockFailure(err, Boolean(getFullscreenElement())),
                };
              }
            })();

        if (!mountedRef.current) return;
        setIsFullscreen(res.fullscreenOk);
        if (res.ok) {
          setLockStatus('locked');
          setLockMessage(null);
        } else {
          setLockStatus(res.fullscreenOk ? 'fullscreen-only' : 'manual-required');
          setLockMessage(res.message);
        }
        syncViewport();
      } finally {
        inFlightRef.current = false;
      }
    },
    [enabled, syncViewport]
  );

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

    // Immediately attempt automatic landscape orientation on mount.
    // Even if a browser blocks fullscreen outside a tap gesture (e.g. direct URL load),
    // installed PWAs succeed immediately, and the first user touch retries automatically.
    if (!autoTriedRef.current && isTouchPhonePortrait()) {
      autoTriedRef.current = true;
      void attemptAutoLock(true);
    }

    const handleFirstGestureRetry = () => {
      if (!isTouchPhonePortrait()) {
        removeGestureListeners();
        return;
      }
      removeGestureListeners();
      void attemptAutoLock(true);
    };

    const removeGestureListeners = () => {
      if (!gestureRetryAttachedRef.current) return;
      gestureRetryAttachedRef.current = false;
      window.removeEventListener('pointerdown', handleFirstGestureRetry, true);
      window.removeEventListener('touchend', handleFirstGestureRetry, true);
    };

    const ensureGestureRetryArmed = () => {
      if (gestureRetryAttachedRef.current || !isTouchPhonePortrait()) return;
      gestureRetryAttachedRef.current = true;
      window.addEventListener('pointerdown', handleFirstGestureRetry, { capture: true, passive: true });
      window.addEventListener('touchend', handleFirstGestureRetry, { capture: true, passive: true });
    };

    ensureGestureRetryArmed();

    const handleViewportChange = () => {
      syncViewport();
      if (isTouchPhonePortrait()) {
        ensureGestureRetryArmed();
        if (!autoTriedRef.current) {
          autoTriedRef.current = true;
          void attemptAutoLock(true);
        }
      } else {
        removeGestureListeners();
      }
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
      syncViewport();
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.screen?.orientation?.addEventListener?.('change', handleViewportChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      removeGestureListeners();
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.screen?.orientation?.removeEventListener?.('change', handleViewportChange);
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
  }, [enabled, syncViewport, attemptAutoLock]);

  return {
    isPortraitMobile,
    isShortLandscape,
    lockStatus,
    lockMessage,
    isLocking: lockStatus === 'requesting',
    isFullscreen,
  };
}
