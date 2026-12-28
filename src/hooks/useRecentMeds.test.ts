import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useRecentMeds } from './useRecentMeds';
import { Medication } from '../types/formulary';

const makeMed = (id: string, name: string, overrides: Partial<Medication> = {}): Medication => ({
  id,
  name,
  malBrands: 'MAL123',
  fukkmSystemGroup: 'Group',
  mdc: 'MDC001',
  neml: 'Yes',
  methodOfPurchase: 'APPL',
  prescriberCategory: 'B',
  indications: 'Indication',
  prescribingRestrictions: '',
  dosage: 'Dosage',
  adverseReaction: '',
  contraindications: '',
  interactions: '',
  precautions: '',
  isQuota: false,
  ...overrides,
});

describe('useRecentMeds hook', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores IDs only, caps at 5 items, deduplicates, and keeps most recent first', () => {
    const meds = ['1', '2', '3', '4', '5', '6'].map((id) => makeMed(id, `Med ${id}`));
    const { result } = renderHook(() => useRecentMeds(meds));

    act(() => {
      meds.forEach((m) => result.current.addRecentMed(m));
    });

    expect(result.current.recentMeds).toHaveLength(5);
    expect(result.current.recentMeds[0].name).toBe('Med 6');

    const stored = JSON.parse(localStorage.getItem('formulary_recent_meds') || '[]');
    expect(stored).toEqual(['6', '5', '4', '3', '2']);

    // Deduplication check: re-add Med 2
    act(() => {
      result.current.addRecentMed(meds[1]);
    });

    expect(result.current.recentMeds[0].name).toBe('Med 2');
    expect(result.current.recentMeds.filter((m) => m.id === '2')).toHaveLength(1);
  });

  it('resolves live medication updates and prunes delisted IDs (BUG-01)', () => {
    const initialMeds = [
      makeMed('med-a', 'Drug A', { dosage: '5mg daily', isQuota: false }),
      makeMed('med-b', 'Drug B'),
    ];
    const { result, rerender } = renderHook(
      ({ catalog }) => useRecentMeds(catalog),
      { initialProps: { catalog: initialMeds } }
    );

    act(() => {
      result.current.addRecentMed(initialMeds[0]);
      result.current.addRecentMed(initialMeds[1]);
    });

    const updatedMeds = [
      makeMed('med-a', 'Drug A', { dosage: '10mg BD (updated)', isQuota: true }),
    ];
    rerender({ catalog: updatedMeds });

    expect(result.current.recentMeds).toHaveLength(1);
    expect(result.current.recentMeds[0].dosage).toBe('10mg BD (updated)');
    expect(result.current.recentMeds[0].isQuota).toBe(true);
  });

  it('drops delisted IDs when adding so they cannot push out drugs still listed', () => {
    localStorage.setItem(
      'formulary_recent_meds',
      JSON.stringify(['gone-1', 'gone-2', 'gone-3', 'gone-4', 'med-a'])
    );
    const listed = [makeMed('med-a', 'Drug A'), makeMed('med-b', 'Drug B')];
    const { result } = renderHook(() => useRecentMeds(listed));

    act(() => {
      result.current.addRecentMed(listed[1]);
    });

    expect(result.current.recentMeds.map((m) => m.id)).toEqual(['med-b', 'med-a']);
    expect(JSON.parse(localStorage.getItem('formulary_recent_meds') || '[]')).toEqual([
      'med-b',
      'med-a',
    ]);
  });

  it('migrates legacy full Medication objects in localStorage to ID strings once', () => {
    localStorage.setItem(
      'formulary_recent_meds',
      JSON.stringify([
        makeMed('med-1', 'Stale Name', { dosage: 'Old dose' }),
        'med-2',
        { bad: true },
        42,
      ])
    );

    const liveMeds = [
      makeMed('med-1', 'Live Name', { dosage: 'New dose' }),
      makeMed('med-2', 'Drug 2'),
    ];
    const { result } = renderHook(() => useRecentMeds(liveMeds));

    expect(result.current.recentMeds.map((m) => m.name)).toEqual(['Live Name', 'Drug 2']);
    expect(result.current.recentMeds[0].dosage).toBe('New dose');
    expect(JSON.parse(localStorage.getItem('formulary_recent_meds') || '[]')).toEqual([
      'med-1',
      'med-2',
    ]);
  });

  it('safely recovers from corrupted or non-array localStorage JSON (SEC-05)', () => {
    localStorage.setItem('formulary_recent_meds', '{not valid json');
    const { result: corrupt } = renderHook(() => useRecentMeds([makeMed('1', 'Med 1')]));
    expect(corrupt.current.recentMeds).toEqual([]);
    expect(localStorage.getItem('formulary_recent_meds')).toBeNull();

    localStorage.setItem('formulary_recent_meds', JSON.stringify({ id: '1' }));
    const { result: nonArray } = renderHook(() => useRecentMeds([makeMed('1', 'Med 1')]));
    expect(nonArray.current.recentMeds).toEqual([]);
    expect(localStorage.getItem('formulary_recent_meds')).toBeNull();
  });

  it('clears recent medications', () => {
    const med = makeMed('1', 'Med 1');
    const { result } = renderHook(() => useRecentMeds([med]));

    act(() => {
      result.current.addRecentMed(med);
      result.current.clearRecentMeds();
    });

    expect(result.current.recentMeds).toHaveLength(0);
    expect(localStorage.getItem('formulary_recent_meds')).toBeNull();
  });
});
