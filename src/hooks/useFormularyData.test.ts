import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useFormularyData,
} from './useFormularyData';
import {
  clearFormularyStore,
  seedFormularyStore,
  DEFAULT_DATA_URL,
  DEFAULT_VERSION_URL,
} from '../services/formularyStore';
import { Medication } from '../types/formulary';

const mockMed: Medication = {
  id: 'med-1',
  name: 'Amlodipine 5mg',
  malBrands: 'MAL123',
  fukkmSystemGroup: 'Cardio',
  mdc: 'MDC001',
  neml: 'Yes',
  methodOfPurchase: 'APPL',
  prescriberCategory: 'B',
  indications: 'Hypertension',
  prescribingRestrictions: '',
  dosage: '5mg',
  adverseReaction: '',
  contraindications: '',
  interactions: '',
  precautions: '',
  isQuota: false,
};

describe('useFormularyData hook', () => {
  beforeEach(async () => {
    await clearFormularyStore();
    vi.restoreAllMocks();
  });

  it('exports correct DEFAULT_DATA_URL and DEFAULT_VERSION_URL', () => {
    expect(DEFAULT_DATA_URL).toContain('gid=1786132140');
    expect(DEFAULT_DATA_URL).toContain('single=true');
    expect(DEFAULT_DATA_URL).toContain('output=csv');

    expect(DEFAULT_VERSION_URL).toContain('gid=411569782');
    expect(DEFAULT_VERSION_URL).toContain('single=true');
    expect(DEFAULT_VERSION_URL).toContain('output=csv');
  });

  it('loads medications from IndexedDB when present', async () => {
    await seedFormularyStore([mockMed]);

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.medications).toHaveLength(1);
    expect(result.current.medications[0].name).toBe('Amlodipine 5mg');
    expect(result.current.isInitialLoadRequired).toBe(false);
  });

  it('fetches remote data on first boot when IndexedDB is empty', async () => {
    const mockCSV = `Generic Name,MAL Registration / Brand Names,Clinical Indications,Quota Control
"Paracetamol 500mg","MAL999","Fever","No"`;

    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => mockCSV,
      } as Response)
    );

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isInitialLoadRequired).toBe(false);
    expect(result.current.medications).toHaveLength(1);
    expect(result.current.medications[0].name).toBe('Paracetamol 500mg');
  });

  it('sets isInitialLoadRequired when DB is empty and network fetch fails', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isInitialLoadRequired).toBe(true);
    expect(result.current.medications).toHaveLength(0);
  });

  it('retries initial load successfully via retryInitialLoad', async () => {
    const mockCSV = `Generic Name,MAL Registration / Brand Names,Clinical Indications,Quota Control
"Aspirin 100mg","MAL888","Pain","No"`;

    // First call fails
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('Network error'));

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isInitialLoadRequired).toBe(true);

    // Setup fetch to succeed on retry
    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => mockCSV,
      } as Response)
    );

    await act(async () => {
      await result.current.retryInitialLoad();
    });

    expect(result.current.isInitialLoadRequired).toBe(false);
    expect(result.current.medications).toHaveLength(1);
    expect(result.current.medications[0].name).toBe('Aspirin 100mg');
  });

  it('handles data update dismissal and success toast dismissal', async () => {
    await seedFormularyStore([mockMed]);

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.dismissDataUpdatePrompt();
      result.current.dismissSuccessToast();
    });

    expect(result.current.isDataUpdateAvailable).toBe(false);
    expect(result.current.isSuccessToastVisible).toBe(false);
  });

  it('applies prompt-first data update when applyDataUpdate is called', async () => {
    const mockCSV = `Generic Name,MAL Registration / Brand Names,Clinical Indications,Quota Control
"Metformin 500mg","MAL456","Diabetes","No"`;

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('gid=411569782')) {
        return Promise.resolve({
          ok: true,
          headers: new Headers({ 'content-type': 'text/csv' }),
          text: async () => 'data_version,1785409099',
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => mockCSV,
      } as Response);
    });

    await seedFormularyStore([mockMed]);

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: false })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.applyDataUpdate();
    });

    expect(result.current.isDataUpdateAvailable).toBe(false);
    expect(result.current.isSuccessToastVisible).toBe(true);
    expect(result.current.medications).toHaveLength(1);
    expect(result.current.medications[0].name).toBe('Metformin 500mg');
  });

  it('runs version sentinel check on background interval and window focus', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('gid=411569782')) {
        return Promise.resolve({
          ok: true,
          headers: new Headers({ 'content-type': 'text/csv' }),
          text: async () => 'data_version,1785409099',
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => 'Generic Name\n"Amlodipine 5mg"',
      } as Response);
    });

    await seedFormularyStore([mockMed]);

    const { result } = renderHook(() =>
      useFormularyData({ enableSentinel: true })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Trigger focus & online events
    act(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => {
      expect(result.current.isDataUpdateAvailable).toBe(true);
    });
  });

  it('detects update when version datasheet changes after initial remote boot', async () => {
    // 1. Initial boot: version sheet is 1787036813, data sheet has Paracetamol
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('gid=411569782')) {
        return Promise.resolve({
          ok: true,
          headers: new Headers({ 'content-type': 'text/csv' }),
          text: async () => 'data_version,1787036813',
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => 'Generic Name\n"Paracetamol 500mg"',
      } as Response);
    });

    const { result } = renderHook(() => useFormularyData());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.medications).toHaveLength(1);

    // 2. Now datasheet is updated on Google Sheets to 1787036814
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('gid=411569782')) {
        return Promise.resolve({
          ok: true,
          headers: new Headers({ 'content-type': 'text/csv' }),
          text: async () => 'data_version,1787036814',
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () => 'Generic Name\n"Paracetamol 500mg"\n"Ibuprofen 200mg"',
      } as Response);
    });

    // 3. Trigger manual/background refresh
    let checkResult: { hasUpdate: boolean } | undefined;
    await act(async () => {
      checkResult = await result.current.refreshData();
    });

    expect(checkResult?.hasUpdate).toBe(true);
    expect(result.current.isDataUpdateAvailable).toBe(true);
    expect(result.current.pendingVersion).toBe('1787036814');

    // 4. Apply update
    await act(async () => {
      await result.current.applyDataUpdate();
    });

    expect(result.current.isDataUpdateAvailable).toBe(false);
    expect(result.current.medications).toHaveLength(2);
    expect(result.current.versionInfo?.version).toBe('1787036814');
  });

  it('keeps prompt open with isStaleCdn and suppresses toast when CDN serves cached CSV, then succeeds on retry', async () => {
    // Just published, so the CDN may still be lagging
    const newVersion = String(Math.floor(Date.now() / 1000));
    let remoteVersion = '1787036813';
    let serveUpdatedCsv = false;

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('gid=411569782')) {
        return Promise.resolve({
          ok: true,
          headers: new Headers({ 'content-type': 'text/csv' }),
          text: async () => `data_version,${remoteVersion}`,
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'text/csv' }),
        text: async () =>
          serveUpdatedCsv
            ? 'Generic Name\n"Paracetamol 500mg"\n"Ibuprofen 200mg"'
            : 'Generic Name\n"Paracetamol 500mg"',
      } as Response);
    });

    const { result } = renderHook(() => useFormularyData());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    remoteVersion = newVersion;
    await act(async () => {
      await result.current.refreshData();
    });
    expect(result.current.isDataUpdateAvailable).toBe(true);

    // First attempt hits stale CDN response
    await act(async () => {
      await result.current.applyDataUpdate();
    });
    expect(result.current.isDataUpdateAvailable).toBe(true);
    expect(result.current.isStaleCdn).toBe(true);
    expect(result.current.isSuccessToastVisible).toBe(false);
    expect(result.current.versionInfo?.version).toBe('1787036813');

    // Focus/background check for the SAME pending version preserves the stale-cdn retry notice
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.isStaleCdn).toBe(true);
    expect(result.current.isDataUpdateAvailable).toBe(true);

    // Second attempt once CDN refreshes succeeds
    serveUpdatedCsv = true;
    await act(async () => {
      await result.current.applyDataUpdate();
    });
    expect(result.current.isDataUpdateAvailable).toBe(false);
    expect(result.current.isStaleCdn).toBe(false);
    expect(result.current.isSuccessToastVisible).toBe(true);
    expect(result.current.medications).toHaveLength(2);
    expect(result.current.versionInfo?.version).toBe(newVersion);
  });

  it('does not recreate polling interval across updates and cleans up toast timer on unmount', async () => {
    await seedFormularyStore([mockMed], { version: '1787036813', lastChecked: 1000 });
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes('gid=411569782')) {
        return Promise.resolve(
          new Response('data_version,1787036814', {
            status: 200,
            headers: { 'content-type': 'text/csv' },
          })
        );
      }
      return Promise.resolve(
        new Response('Generic Name\n"Paracetamol 500mg"\n"Ibuprofen 200mg"', {
          status: 200,
          headers: { 'content-type': 'text/csv' },
        })
      );
    });

    const { result, unmount } = renderHook(() =>
      useFormularyData({ enableSentinel: true })
    );
    await waitFor(() => expect(result.current.isDataUpdateAvailable).toBe(true));

    const intervalsBeforeUpdate = setIntervalSpy.mock.calls.length;
    await act(async () => {
      await result.current.applyDataUpdate();
    });

    expect(setIntervalSpy).toHaveBeenCalledTimes(intervalsBeforeUpdate);
    expect(result.current.isSuccessToastVisible).toBe(true);

    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();
  });
});

