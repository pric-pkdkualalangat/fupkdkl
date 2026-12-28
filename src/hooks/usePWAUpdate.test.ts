import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { usePWAUpdate } from './usePWAUpdate';

const mockUpdateServiceWorker = vi.fn().mockResolvedValue(undefined);
const mockSetNeedRefresh = vi.fn();
let capturedOptions: {
  onRegisteredSW?: (url: string, reg: ServiceWorkerRegistration | undefined) => void;
  onRegisterError?: (error: unknown) => void;
} = {};

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: typeof capturedOptions) => {
    capturedOptions = options;
    return {
      needRefresh: [true, mockSetNeedRefresh],
      updateServiceWorker: mockUpdateServiceWorker,
    };
  },
}));

describe('usePWAUpdate hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    capturedOptions = {};
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('registers periodic/focus update polling, respects offline state, and cleans up on unmount', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => usePWAUpdate());

    expect(result.current.needRefresh).toBe(true);
    expect((window as unknown as { checkPWAUpdate?: unknown }).checkPWAUpdate).toBeUndefined();

    act(() => {
      capturedOptions.onRegisteredSW?.('/sw.js', { update } as unknown as ServiceWorkerRegistration);
    });

    // Periodic poll fires when online
    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(update).toHaveBeenCalledTimes(1);

    // Focus triggers update when online
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(update).toHaveBeenCalledTimes(2);

    // Does not poll when offline
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    vi.advanceTimersByTime(30 * 60 * 1000);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(update).toHaveBeenCalledTimes(2);

    // Manual check uses registered SW reference
    await act(async () => {
      await result.current.checkForAppUpdate();
    });
    expect(update).toHaveBeenCalledTimes(3);

    // Unmount cleans up interval & focus listener
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    unmount();
    vi.advanceTimersByTime(30 * 60 * 1000);
    window.dispatchEvent(new Event('focus'));
    expect(update).toHaveBeenCalledTimes(3);
  });

  it('falls back to navigator.serviceWorker.getRegistration and handles apply/dismiss/errors', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { getRegistration: vi.fn().mockResolvedValue({ update }) },
      configurable: true,
    });

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => usePWAUpdate());

    await act(async () => {
      await result.current.checkForAppUpdate();
    });
    expect(update).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.applyAppUpdate();
    });
    expect(mockUpdateServiceWorker).toHaveBeenCalledWith(true);

    act(() => {
      result.current.dismissAppUpdate();
    });
    expect(mockSetNeedRefresh).toHaveBeenCalledWith(false);

    act(() => {
      capturedOptions.onRegisterError?.(new Error('SW failed'));
    });
    expect(consoleSpy).toHaveBeenCalled();

    update.mockRejectedValueOnce(new Error('Network down'));
    await act(async () => {
      await result.current.checkForAppUpdate();
    });
    expect(consoleSpy).toHaveBeenCalledTimes(2);
    consoleSpy.mockRestore();
  });
});
