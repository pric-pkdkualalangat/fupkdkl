import { useCallback, useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const SW_UPDATE_POLL_INTERVAL_MS = 30 * 60 * 1000;

export interface UsePWAUpdateResult {
  needRefresh: boolean;
  checkForAppUpdate: () => Promise<void>;
  applyAppUpdate: () => Promise<void>;
  dismissAppUpdate: () => void;
}

/**
 * Manages Service Worker registration, periodic/focus update polling with proper
 * unmount cleanup, and manual update checks without leaking globals onto `window`.
 */
export function usePWAUpdate(): UsePWAUpdateResult {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const focusHandlerRef = useRef<(() => void) | null>(null);

  const cleanupListeners = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (focusHandlerRef.current !== null) {
      window.removeEventListener('focus', focusHandlerRef.current);
      focusHandlerRef.current = null;
    }
  }, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      cleanupListeners();
      if (!registration) return;

      registrationRef.current = registration;

      intervalRef.current = setInterval(() => {
        if (navigator.onLine) {
          void registration.update();
        }
      }, SW_UPDATE_POLL_INTERVAL_MS);

      const handleFocus = () => {
        if (navigator.onLine) {
          void registration.update();
        }
      };
      focusHandlerRef.current = handleFocus;
      window.addEventListener('focus', handleFocus);
    },
    onRegisterError(error) {
      console.error('Service worker registration error:', error);
    },
  });

  useEffect(() => cleanupListeners, [cleanupListeners]);

  const checkForAppUpdate = useCallback(async () => {
    try {
      if (registrationRef.current) {
        await registrationRef.current.update();
        return;
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
        }
      }
    } catch (error) {
      console.error('Service worker update check error:', error);
    }
  }, []);

  const applyAppUpdate = useCallback(async () => {
    await updateServiceWorker(true);
  }, [updateServiceWorker]);

  const dismissAppUpdate = useCallback(() => {
    setNeedRefresh(false);
  }, [setNeedRefresh]);

  return {
    needRefresh,
    checkForAppUpdate,
    applyAppUpdate,
    dismissAppUpdate,
  };
}
