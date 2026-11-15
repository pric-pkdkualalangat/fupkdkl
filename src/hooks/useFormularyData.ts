import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Medication, VersionInfo } from '../types/formulary';
import { createFormularyStore } from '../services/formularyStore';

export interface UseFormularyDataOptions {
  versionUrl?: string;
  dataUrl?: string;
  enableSentinel?: boolean;
}

const POLL_INTERVAL_MS = 15 * 60 * 1000;
const TOAST_DURATION_MS = 3500;

/** Thin React lifecycle bridge over Medication Reference Store. */
export function useFormularyData(options: UseFormularyDataOptions = {}) {
  const { versionUrl, dataUrl, enableSentinel = true } = options;

  const store = useMemo(
    () => createFormularyStore({ versionUrl, dataUrl }),
    [versionUrl, dataUrl]
  );

  const [medications, setMedications] = useState<Medication[]>([]);
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isInitialLoadRequired, setIsInitialLoadRequired] = useState<boolean>(false);
  const [isDataUpdateAvailable, setIsDataUpdateAvailable] = useState<boolean>(false);
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);
  const [isStaleCdn, setIsStaleCdn] = useState<boolean>(false);
  const [isSuccessToastVisible, setIsSuccessToastVisible] = useState<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const loadBootData = useCallback(async () => {
    setIsLoading(true);
    setIsInitialLoadRequired(false);
    try {
      const boot = await store.loadOnBoot();
      if (boot.status === 'ready') {
        setMedications(boot.medications);
        setVersionInfo(boot.versionInfo);
      } else {
        setIsInitialLoadRequired(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [store]);

  const runVersionSentinel = useCallback(async () => {
    if (!enableSentinel) {
      return { hasUpdate: false, isOffline: false, error: false };
    }
    const result = await store.checkForUpdate();
    if (result.hasUpdate && result.remoteVersion) {
      setPendingVersion(result.remoteVersion);
      setIsStaleCdn(false);
      setIsDataUpdateAvailable(true);
    }
    return {
      hasUpdate: result.hasUpdate,
      isOffline: result.isOffline,
      error: result.error,
    };
  }, [enableSentinel, store]);

  const applyDataUpdate = useCallback(async () => {
    const result = await store.applyUpdate(pendingVersion);
    if (result.status === 'stale-cdn') {
      setIsStaleCdn(true);
      return;
    }

    setMedications(result.medications);
    setVersionInfo(result.versionInfo);
    setIsStaleCdn(false);
    setIsDataUpdateAvailable(false);
    setIsSuccessToastVisible(true);

    clearToastTimer();
    toastTimerRef.current = setTimeout(() => {
      setIsSuccessToastVisible(false);
      toastTimerRef.current = null;
    }, TOAST_DURATION_MS);
  }, [clearToastTimer, pendingVersion, store]);

  const dismissDataUpdatePrompt = useCallback(() => {
    setIsDataUpdateAvailable(false);
    setIsStaleCdn(false);
  }, []);

  const dismissSuccessToast = useCallback(() => {
    clearToastTimer();
    setIsSuccessToastVisible(false);
  }, [clearToastTimer]);

  useEffect(() => {
    loadBootData();
  }, [loadBootData]);

  useEffect(() => clearToastTimer, [clearToastTimer]);

  const hasMedications = medications.length > 0;

  useEffect(() => {
    if (isLoading || !hasMedications) return;

    runVersionSentinel();

    const interval = setInterval(runVersionSentinel, POLL_INTERVAL_MS);
    const triggerCheck = () => {
      runVersionSentinel();
    };
    window.addEventListener('focus', triggerCheck);
    window.addEventListener('online', triggerCheck);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', triggerCheck);
      window.removeEventListener('online', triggerCheck);
    };
  }, [isLoading, hasMedications, runVersionSentinel]);

  return {
    medications,
    versionInfo,
    isLoading,
    isInitialLoadRequired,
    isDataUpdateAvailable,
    pendingVersion,
    isStaleCdn,
    isSuccessToastVisible,
    applyDataUpdate,
    retryInitialLoad: loadBootData,
    dismissDataUpdatePrompt,
    dismissSuccessToast,
    refreshData: runVersionSentinel,
  };
}
