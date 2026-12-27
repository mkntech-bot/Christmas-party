import { useEffect, useState } from 'react';
import { WifiOff, Wifi, RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    let timer: number | undefined;

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      timer = window.setTimeout(() => setShowReconnected(false), 2600);
    };

    const handleOffline = () => {
      if (timer) window.clearTimeout(timer);
      setShowReconnected(false);
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !showReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-3 w-full max-w-[360px] flex justify-center"
    >
      {!isOnline ? (
        <div className="flex items-center gap-2 rounded-full bg-[#1a1306]/95 border-2 border-[#f0ad22] px-3.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)] text-[#ffe399] text-[11px] font-extrabold tracking-[0.03em] whitespace-nowrap">
          <WifiOff className="w-3.5 h-3.5 text-[#ffd154] shrink-0" />
          <span>Offline · Multiplayer paused</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-full bg-[#092419]/95 border-2 border-[#34d08c] px-3.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)] text-[#b8ffe1] text-[11px] font-extrabold tracking-[0.03em] whitespace-nowrap">
          <Wifi className="w-3.5 h-3.5 text-[#4ef0a4] shrink-0" />
          <span>Back online</span>
        </div>
      )}
    </div>
  );
}

export function PWAUpdateToast({ suppressed = false }: { suppressed?: boolean }) {
  const [controllerUpdated, setControllerUpdated] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const checkForUpdate = () => {
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate();
        }
      };

      const intervalId = window.setInterval(checkForUpdate, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('online', checkForUpdate);

      // Clean up listeners when the page unloads
      window.addEventListener(
        'pagehide',
        () => {
          window.clearInterval(intervalId);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
          window.removeEventListener('online', checkForUpdate);
        },
        { once: true }
      );
    },
    onRegisterError(error) {
      console.warn('Service worker registration skipped:', error);
    },
  });

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    const handleControllerChange = () => {
      // Only prompt to reload when replacing an existing active deployment, not on first install
      if (hadController) {
        setControllerUpdated(true);
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const showToast = (needRefresh || controllerUpdated) && !suppressed;
  if (!showToast) return null;

  const applyUpdate = () => {
    if (needRefresh) {
      void updateServiceWorker(true);
    } else {
      window.location.reload();
    }
  };

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[95] flex justify-center sm:justify-end pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-[18px] bg-gradient-to-b from-[#172b56] to-[#0a1632] border-2 border-[#FFD859]/85 px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.6)] text-white max-w-[340px]">
        <RefreshCw className="w-4 h-4 text-[#FFD859] shrink-0" />
        <span className="text-xs font-extrabold tracking-[0.03em] text-[#fff6d6]">
          New update ready
        </span>
        <button
          type="button"
          onClick={applyUpdate}
          className="ml-1 rounded-[10px] bg-gradient-to-b from-[#34d08c] to-[#13744a] border border-[#c6ffe6] px-2.5 py-1 text-[10.5px] font-black tracking-[0.06em] text-white shadow-[0_2px_0_#0b472d] active:translate-y-[1px]"
        >
          UPDATE
        </button>
        <button
          type="button"
          aria-label="Dismiss update notice"
          onClick={() => {
            setNeedRefresh(false);
            setControllerUpdated(false);
          }}
          className="p-1 text-[#a9bddf] hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
