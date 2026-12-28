import { useState, useCallback, useMemo, useEffect } from 'react';
import { Medication } from '../types/formulary';

const RECENT_MEDS_KEY = 'formulary_recent_meds';
const MAX_RECENT_MEDS = 5;

interface StoredRecentIdsResult {
  ids: string[];
  needsMigration: boolean;
}

function loadStoredRecentIds(): StoredRecentIdsResult {
  if (typeof window === 'undefined') {
    return { ids: [], needsMigration: false };
  }

  try {
    const raw = localStorage.getItem(RECENT_MEDS_KEY);
    if (!raw) {
      return { ids: [], needsMigration: false };
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { ids: [], needsMigration: true };
    }

    const seen = new Set<string>();
    const ids: string[] = [];
    let needsMigration = false;

    for (const item of parsed) {
      let id: string | null = null;
      if (typeof item === 'string' && item.trim()) {
        id = item.trim();
      } else if (
        item !== null &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        (item as { id: string }).id.trim()
      ) {
        id = (item as { id: string }).id.trim();
        needsMigration = true;
      } else {
        needsMigration = true;
      }

      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      } else if (id && seen.has(id)) {
        needsMigration = true;
      }

      if (ids.length >= MAX_RECENT_MEDS) {
        if (parsed.length > MAX_RECENT_MEDS) {
          needsMigration = true;
        }
        break;
      }
    }

    return { ids, needsMigration };
  } catch {
    return { ids: [], needsMigration: true };
  }
}

function persistRecentIds(ids: string[]): void {
  try {
    if (ids.length === 0) {
      localStorage.removeItem(RECENT_MEDS_KEY);
    } else {
      localStorage.setItem(RECENT_MEDS_KEY, JSON.stringify(ids));
    }
  } catch {
    // Ignored if storage full or restricted
  }
}

export function useRecentMeds(medications: Medication[] = []) {
  const [initialState] = useState<StoredRecentIdsResult>(() => loadStoredRecentIds());
  const [recentIds, setRecentIds] = useState<string[]>(initialState.ids);

  useEffect(() => {
    if (initialState.needsMigration) {
      persistRecentIds(initialState.ids);
    }
  }, [initialState]);

  const recentMeds = useMemo(() => {
    if (medications.length === 0 || recentIds.length === 0) {
      return [];
    }
    const medById = new Map(medications.map((m) => [m.id, m]));
    const resolved: Medication[] = [];
    for (const id of recentIds) {
      const med = medById.get(id);
      if (med) {
        resolved.push(med);
      }
    }
    return resolved;
  }, [medications, recentIds]);

  const addRecentMed = useCallback((medication: Medication) => {
    const id = medication.id?.trim();
    if (!id) return;

    // Drop delisted IDs so they cannot take up slots
    const listedIds = new Set(medications.map((m) => m.id));
    setRecentIds((prev) => {
      const filtered = prev.filter(
        (existingId) => existingId !== id && listedIds.has(existingId)
      );
      const updated = [id, ...filtered].slice(0, MAX_RECENT_MEDS);
      persistRecentIds(updated);
      return updated;
    });
  }, [medications]);

  const clearRecentMeds = useCallback(() => {
    setRecentIds([]);
    try {
      localStorage.removeItem(RECENT_MEDS_KEY);
    } catch {
      // Ignored
    }
  }, []);

  return { recentMeds, addRecentMed, clearRecentMeds };
}
