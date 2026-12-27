import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface UnifiedGameInputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimActive: boolean;
  throwBall: boolean;
  reload: boolean;
  interact: boolean;
  usingTouch: boolean;
}

interface UseGameInputOptions {
  enabled?: boolean;
  onPauseToggle?: () => void;
  onActionKey?: (action: 'left' | 'right' | 'jump' | 'slide' | 'interact' | 'reload') => void;
}

export function useIsTouchDevice(): boolean {
  const detect = () => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const narrow = window.innerWidth < 1024;
    const touchPoints = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
    return coarse || narrow || touchPoints;
  };

  const [isTouch, setIsTouch] = useState<boolean>(detect);

  useEffect(() => {
    const update = () => setIsTouch(detect());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return isTouch;
}

/**
 * Unified reusable input system combining desktop keyboard controls,
 * virtual movement/aim joysticks, and multi-touch action buttons.
 *
 * Reads live state via ref (`getInput()`) to avoid React re-renders inside
 * 60fps animation loops while guaranteeing full cleanup on blur/cancel/unmount.
 */
export function useGameInput(options: UseGameInputOptions = {}) {
  const { enabled = true, onPauseToggle, onActionKey } = options;

  const keysRef = useRef<Set<string>>(new Set());
  const virtualMoveRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const virtualAimRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const virtualActionsRef = useRef<{
    throwBall: boolean;
    reload: boolean;
    interact: boolean;
  }>({
    throwBall: false,
    reload: false,
    interact: false,
  });
  const pointerDownRef = useRef(false);
  const onPauseToggleRef = useRef(onPauseToggle);
  const onActionKeyRef = useRef(onActionKey);

  useEffect(() => {
    onPauseToggleRef.current = onPauseToggle;
  }, [onPauseToggle]);

  useEffect(() => {
    onActionKeyRef.current = onActionKey;
  }, [onActionKey]);

  const resetAllInputs = useCallback(() => {
    keysRef.current.clear();
    virtualMoveRef.current = { x: 0, y: 0, active: false };
    virtualAimRef.current = { x: 0, y: 0, active: false };
    virtualActionsRef.current = { throwBall: false, reload: false, interact: false };
    pointerDownRef.current = false;
  }, []);

  useEffect(() => {
    if (!enabled) {
      resetAllInputs();
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        e.preventDefault();
      }

      if ((key === 'escape' || key === 'p') && !e.repeat) {
        onPauseToggleRef.current?.();
        return;
      }

      if (!e.repeat && onActionKeyRef.current) {
        if (key === 'arrowleft' || key === 'a') onActionKeyRef.current('left');
        else if (key === 'arrowright' || key === 'd') onActionKeyRef.current('right');
        else if (key === 'arrowup' || key === 'w' || key === ' ') onActionKeyRef.current('jump');
        else if (key === 'arrowdown' || key === 's') onActionKeyRef.current('slide');
        else if (key === 'r') onActionKeyRef.current('reload');
        else if (key === 'e' || key === 'enter') onActionKeyRef.current('interact');
      }

      keysRef.current.add(key);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const handleVisibilityChange = () => {
      if (document.hidden) resetAllInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', resetAllInputs);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', resetAllInputs);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resetAllInputs();
    };
  }, [enabled, resetAllInputs]);

  const setVirtualMove = useCallback((x: number, y: number, active: boolean) => {
    const len = Math.hypot(x, y);
    if (len > 1) {
      virtualMoveRef.current = { x: x / len, y: y / len, active };
    } else {
      virtualMoveRef.current = { x, y, active };
    }
  }, []);

  const setVirtualAim = useCallback((x: number, y: number, active: boolean) => {
    const len = Math.hypot(x, y);
    if (len > 1) {
      virtualAimRef.current = { x: x / len, y: y / len, active };
    } else {
      virtualAimRef.current = { x, y, active };
    }
  }, []);

  const setVirtualThrow = useCallback((pressed: boolean) => {
    virtualActionsRef.current.throwBall = pressed;
  }, []);

  const setVirtualReload = useCallback((pressed: boolean) => {
    virtualActionsRef.current.reload = pressed;
  }, []);

  const setVirtualInteract = useCallback((pressed: boolean) => {
    virtualActionsRef.current.interact = pressed;
  }, []);

  const setPointerFire = useCallback((pressed: boolean) => {
    pointerDownRef.current = pressed;
  }, []);

  const getInput = useCallback((): UnifiedGameInputState => {
    let moveX = virtualMoveRef.current.x;
    let moveY = virtualMoveRef.current.y;

    const keys = keysRef.current;
    if (keys.has('w') || keys.has('arrowup')) moveY -= 1;
    if (keys.has('s') || keys.has('arrowdown')) moveY += 1;
    if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
    if (keys.has('d') || keys.has('arrowright')) moveX += 1;

    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    const usingTouch =
      virtualMoveRef.current.active ||
      virtualAimRef.current.active ||
      virtualActionsRef.current.throwBall ||
      virtualActionsRef.current.reload ||
      virtualActionsRef.current.interact;

    return {
      moveX,
      moveY,
      aimX: virtualAimRef.current.x,
      aimY: virtualAimRef.current.y,
      aimActive: virtualAimRef.current.active,
      throwBall: pointerDownRef.current || keys.has(' ') || virtualActionsRef.current.throwBall,
      reload: keys.has('r') || virtualActionsRef.current.reload,
      interact: keys.has('e') || keys.has('enter') || virtualActionsRef.current.interact,
      usingTouch,
    };
  }, []);

  return useMemo(
    () => ({
      getInput,
      resetAllInputs,
      setVirtualMove,
      setVirtualAim,
      setVirtualThrow,
      setVirtualReload,
      setVirtualInteract,
      setPointerFire,
    }),
    [
      getInput,
      resetAllInputs,
      setVirtualMove,
      setVirtualAim,
      setVirtualThrow,
      setVirtualReload,
      setVirtualInteract,
      setPointerFire,
    ]
  );
}
