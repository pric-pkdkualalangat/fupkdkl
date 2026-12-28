import { openDB, IDBPDatabase } from 'idb';
import Papa from 'papaparse';
import { Medication, VersionInfo } from '../types/formulary';

/** Published Google Sheets CSV endpoint for the `version` sheet (`gid=411569782`). */
export const DEFAULT_VERSION_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTFA9lhUhdSk7L_t0XnGtGzrIMw1g9EXrNjmRfaBaQ8naqAy7ua8r_lpeth-LPQQS2pOMlKKSbvYQuB/pub?gid=411569782&single=true&output=csv';

/** Published Google Sheets CSV endpoint for the primary FUKKM formulary dataset. */
export const DEFAULT_DATA_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vTFA9lhUhdSk7L_t0XnGtGzrIMw1g9EXrNjmRfaBaQ8naqAy7ua8r_lpeth-LPQQS2pOMlKKSbvYQuB/pub?gid=1786132140&single=true&output=csv';

const DB_NAME = 'formulary_db';
const DB_VERSION = 1;
const STORE_MEDICATIONS = 'medications';
const STORE_META = 'meta';
const META_KEY_VERSION = 'version_info';

/** How long after a save to wait before trusting the CDN to serve the current CSV. */
const CDN_SETTLE_MS = 10 * 60 * 1000;

interface FormularyDBSchema {
  medications: {
    key: string;
    value: Medication;
    indexes: { name: string; isQuota: number; prescriberCategory: string };
  };
  meta: {
    key: string;
    value: { key: string; value: VersionInfo };
  };
}

export interface FormularyStoreOptions {
  versionUrl?: string;
  dataUrl?: string;
  fetchFn?: typeof fetch;
  isOnline?: () => boolean;
  now?: () => number;
}

export type ColdBootResult =
  | {
      status: 'ready';
      source: 'indexeddb' | 'remote';
      medications: Medication[];
      versionInfo: VersionInfo | null;
    }
  | { status: 'initial-load-required' };

export interface VersionCheckResult {
  hasUpdate: boolean;
  remoteVersion: string | null;
  isOffline: boolean;
  error: boolean;
}

export type ApplyUpdateResult =
  | { status: 'updated'; medications: Medication[]; versionInfo: VersionInfo }
  | { status: 'stale-cdn'; remoteVersion: string }
  | { status: 'error'; error: string };

export interface MedicationReferenceStore {
  loadOnBoot(): Promise<ColdBootResult>;
  checkForUpdate(): Promise<VersionCheckResult>;
  applyUpdate(pendingVersion?: string | null): Promise<ApplyUpdateResult>;
}

let dbPromise: Promise<IDBPDatabase<FormularyDBSchema>> | null = null;

function getDB(): Promise<IDBPDatabase<FormularyDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<FormularyDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_MEDICATIONS)) {
          const medStore = db.createObjectStore(STORE_MEDICATIONS, { keyPath: 'id' });
          medStore.createIndex('name', 'name');
          medStore.createIndex('isQuota', 'isQuota');
          medStore.createIndex('prescriberCategory', 'prescriberCategory');
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

async function readLocalSnapshot(): Promise<{
  medications: Medication[];
  versionInfo: VersionInfo | null;
}> {
  const db = await getDB();
  const [medications, versionRecord] = await Promise.all([
    db.getAll(STORE_MEDICATIONS),
    db.get(STORE_META, META_KEY_VERSION),
  ]);
  return {
    medications,
    versionInfo: versionRecord ? versionRecord.value : null,
  };
}

async function commitAtomically(
  medications: Medication[],
  versionInfo: VersionInfo | null
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([STORE_MEDICATIONS, STORE_META], 'readwrite');
  const donePromise = tx.done;
  donePromise.catch(() => {});
  const medStore = tx.objectStore(STORE_MEDICATIONS);
  const metaStore = tx.objectStore(STORE_META);
  await medStore.clear();
  for (const med of medications) {
    await medStore.put(med);
  }
  if (versionInfo) {
    await metaStore.put({ key: META_KEY_VERSION, value: versionInfo });
  } else {
    await metaStore.delete(META_KEY_VERSION);
  }
  await donePromise;
}

/** Marks the saved data as confirmed, unless another commit has replaced it meanwhile. */
async function markDataConfirmed(checked: VersionInfo): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(STORE_META, 'readwrite');
  const current = (await tx.store.get(META_KEY_VERSION))?.value;
  if (
    current &&
    current.version === checked.version &&
    current.contentHash === checked.contentHash &&
    current.lastChecked === checked.lastChecked
  ) {
    await tx.store.put({ key: META_KEY_VERSION, value: { ...current, dataConfirmed: true } });
  }
  await tx.done;
}

/** Seeds IndexedDB directly with a test/bootstrap snapshot inside one atomic transaction. */
export async function seedFormularyStore(
  medications: Medication[],
  versionInfo: VersionInfo | null = null
): Promise<void> {
  await commitAtomically(medications, versionInfo);
}

/** Clears all stored medications and version metadata from Medication Reference Store. */
export async function clearFormularyStore(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([STORE_MEDICATIONS, STORE_META], 'readwrite');
  await tx.objectStore(STORE_MEDICATIONS).clear();
  await tx.objectStore(STORE_META).clear();
  await tx.done;
}

function withCacheBuster(url: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}_t=${Date.now()}`;
}

async function fetchCsvText(url: string, fetchFn: typeof fetch): Promise<string> {
  const response = await fetchFn(withCacheBuster(url), {
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch remote CSV: ${response.statusText || response.status}`);
  }
  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Remote URL returned HTML fallback instead of CSV dataset');
  }
  const text = await response.text();
  if (text.trim().startsWith('<')) {
    throw new Error('Remote URL returned HTML fallback instead of CSV dataset');
  }
  return text;
}

const VERSION_KEYS = ['data_version', 'formulary_version', 'version'] as const;

function extractVersionFromCSV(csvText: string): string | null {
  const trimmed = csvText.trim();
  if (!trimmed || trimmed.startsWith('<')) return null;

  const { data } = Papa.parse<string[]>(trimmed, { header: false, skipEmptyLines: true });
  if (!data || data.length === 0) return null;

  const firstRow = data[0].map((cell) => (cell ?? '').trim());
  const a1 = firstRow[0] ?? '';
  const b1 = firstRow[1] ?? '';
  const a1Lower = a1.toLowerCase();

  // Google Sheets `version` sheet puts `data_version` in A1 and the Apps Script timestamp in B1
  if (a1Lower === 'data_version' && isValidVersionToken(b1)) return b1;

  if (data.length >= 2) {
    const colIndex = firstRow.findIndex((cell) =>
      VERSION_KEYS.includes(cell.toLowerCase() as (typeof VERSION_KEYS)[number])
    );
    const candidate = (data[1][colIndex >= 0 ? colIndex : 0] ?? '').trim();
    return isValidVersionToken(candidate) ? candidate : null;
  }

  const isKnownKey = VERSION_KEYS.includes(a1Lower as (typeof VERSION_KEYS)[number]);
  if (isKnownKey) return isValidVersionToken(b1) ? b1 : null;
  return isValidVersionToken(a1) ? a1 : null;
}

function isValidVersionToken(token: string): boolean {
  return Boolean(token) && !token.startsWith('<') && token.length <= 50;
}

function isPlaceholderVersion(version: string | null | undefined): boolean {
  if (!version || !version.trim()) return true;
  const clean = version.trim();
  return (
    clean === '2.0.0-initial' ||
    clean === 'initial' ||
    clean.startsWith('remote-') ||
    clean.startsWith('manual-') ||
    clean.startsWith('temp-') ||
    clean === 'dev' ||
    clean === 'unknown'
  );
}

function isRemoteVersionNewer(
  localVer: string | null,
  remoteVer: string | null
): boolean {
  if (!remoteVer || !remoteVer.trim()) return false;
  if (isPlaceholderVersion(localVer)) return true;

  const cleanLocal = localVer!.trim();
  const cleanRemote = remoteVer.trim();
  if (cleanLocal === cleanRemote) return false;

  const numLocal = Number(cleanLocal.replace(/^v\.?/i, ''));
  const numRemote = Number(cleanRemote.replace(/^v\.?/i, ''));
  if (!Number.isNaN(numLocal) && !Number.isNaN(numRemote)) {
    return numRemote > numLocal;
  }

  return cleanRemote.localeCompare(cleanLocal, undefined, { numeric: true }) > 0;
}

/** True when a UNIX-timestamp version was published long enough ago for the CDN to have caught up. */
function isVersionSettled(version: string, nowMs: number): boolean {
  const publishedMs = Number(version) * 1000;
  return publishedMs >= 1e12 && nowMs - publishedMs >= CDN_SETTLE_MS;
}

function readRowField(row: Record<string, string>, keys: string[]): string {
  const lowerMap = new Map<string, string>();
  for (const [rawKey, value] of Object.entries(row)) {
    lowerMap.set(rawKey.toLowerCase(), value);
  }
  for (const key of keys) {
    const direct = row[key] ?? lowerMap.get(key.toLowerCase());
    if (direct !== undefined && direct !== null) return direct.trim();
  }
  return '';
}

function detectQuotaStatus(quotaRaw: string, restrictions: string, name: string): boolean {
  const normalizedQuota = quotaRaw.toLowerCase();
  if (normalizedQuota === 'yes' || normalizedQuota === 'true' || normalizedQuota === '1') {
    return true;
  }
  const combined = `${normalizedQuota} ${restrictions} ${name}`.toLowerCase();
  return (
    combined.includes('kawalan kuota') ||
    combined.includes('kuota pkd') ||
    combined.includes('quota control')
  );
}

function slugifySegment(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const NAME_HEADER_ALIASES = [
  'Generic Name',
  'Name',
  'Medication Name',
  'Nama Generik',
] as const;

interface ParsedMedicationsResult {
  medications: Medication[];
  error?: string;
}

function validateAndParseMedicationsCSV(csvText: string): ParsedMedicationsResult {
  const trimmed = csvText.trim();
  if (!trimmed) {
    return { medications: [], error: 'CSV dataset is empty' };
  }

  const parsed = Papa.parse<Record<string, string>>(trimmed, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });
  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return { medications: [], error: 'Failed to parse CSV dataset' };
  }

  const headerSet = new Set(
    (parsed.meta.fields ?? []).map((field) => field.trim().toLowerCase())
  );
  const hasNameHeader = NAME_HEADER_ALIASES.some((alias) =>
    headerSet.has(alias.toLowerCase())
  );
  if (!hasNameHeader) {
    return {
      medications: [],
      error: 'CSV dataset is missing a required medication name column',
    };
  }

  // Google Sheets exports an unticked checkbox as FALSE, even in otherwise empty rows
  const nonEmptyRows = parsed.data.filter(
    (row) =>
      row &&
      Object.values(row).some(
        (value) =>
          typeof value === 'string' && !['', 'false'].includes(value.trim().toLowerCase())
      )
  );
  if (nonEmptyRows.length === 0) {
    return { medications: [], error: 'Parsed CSV returned 0 valid medication records' };
  }

  const seenPairs = new Map<string, number>();
  const medications: Medication[] = [];
  let unnamedCount = 0;

  for (const row of nonEmptyRows) {
    const name = readRowField(row, [...NAME_HEADER_ALIASES]);
    if (!name) {
      unnamedCount += 1;
      continue;
    }

    const mdc = readRowField(row, ['MDC Code', 'MDC', 'Kod MDC']);
    const restrictions = readRowField(row, ['Prescribing Restrictions', 'Restrictions', 'Sekatan Preskripsi']);
    const quotaRaw = readRowField(row, ['is_quota', 'Quota Control', 'Is Quota', 'Kawalan Kuota']);
    const pairKey = `${slugifySegment(mdc) || 'no-mdc'}-${slugifySegment(name) || 'drug'}`;
    const count = (seenPairs.get(pairKey) ?? 0) + 1;
    seenPairs.set(pairKey, count);

    medications.push({
      id: count === 1 ? `med-${pairKey}` : `med-${pairKey}-${count}`,
      name,
      malBrands: readRowField(row, ['MAL Registration / Brand Names', 'MAL_Brands', 'MAL Brands', 'MAL Registration Number', 'MAL Number', 'Jenama MAL']) || 'N/A',
      fukkmSystemGroup: readRowField(row, ['FUKKM System/Group', 'FUKKM System Group', 'System Group', 'Kumpulan Sistem']),
      mdc,
      neml: readRowField(row, ['NEML', 'Status NEML']),
      methodOfPurchase: readRowField(row, ['Method of Purchase', 'Cara Pembelian']),
      prescriberCategory: readRowField(row, ['Prescriber Category', 'Category', 'Kategori Preskriber']),
      indications: readRowField(row, ['Clinical Indications', 'Indications', 'Indikasi Klinikal']),
      prescribingRestrictions: restrictions,
      dosage: readRowField(row, ['Dosage', 'Dosage / Administration', 'Dos']),
      adverseReaction: readRowField(row, ['Adverse Reaction', 'Adverse Reactions', 'Kesan Sampingan']),
      contraindications: readRowField(row, ['Contraindications', 'Kontraindikasi']),
      interactions: readRowField(row, ['Interactions', 'Drug Interactions', 'Interaksi Ubat']),
      precautions: readRowField(row, ['Precautions', 'Langkah Berjaga-jaga']),
      isQuota: detectQuotaStatus(quotaRaw, restrictions, name),
    });
  }

  // Reject the whole dataset rather than let a drug disappear without warning
  if (unnamedCount > 0) {
    const rows = unnamedCount === 1 ? '1 row is' : `${unnamedCount} rows are`;
    return { medications: [], error: `${rows} missing a medication name in the dataset` };
  }

  return { medications };
}

function computeMedicationsHash(medications: Medication[]): string {
  if (medications.length === 0) return '0';
  // IndexedDB returns records in ID order, not CSV order, so hash in one fixed order
  const sorted = [...medications].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let hash = 0x811c9dc5;
  for (const med of sorted) {
    const serialized = [
      med.name,
      med.malBrands,
      med.fukkmSystemGroup,
      med.mdc,
      med.neml,
      med.methodOfPurchase,
      med.prescriberCategory,
      med.indications,
      med.prescribingRestrictions,
      med.dosage,
      med.adverseReaction,
      med.contraindications,
      med.interactions,
      med.precautions,
      med.isQuota,
    ].join('|');
    for (let i = 0; i < serialized.length; i++) {
      hash ^= serialized.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return (hash >>> 0).toString(16);
}

/**
 * Creates a Medication Reference Store encapsulating cold-boot seeding,
 * Version Sentinel polling checks, Prompt-First Update commits, and IndexedDB persistence.
 */
export function createFormularyStore(
  options: FormularyStoreOptions = {}
): MedicationReferenceStore {
  const {
    versionUrl = DEFAULT_VERSION_URL,
    dataUrl = DEFAULT_DATA_URL,
    fetchFn = (input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init),
    isOnline = () => navigator.onLine,
    now = () => Date.now(),
  } = options;

  async function resolveTargetVersion(fallbackVersion: string): Promise<string> {
    try {
      const versionCsv = await fetchCsvText(versionUrl, fetchFn);
      return extractVersionFromCSV(versionCsv) ?? fallbackVersion;
    } catch {
      return fallbackVersion;
    }
  }

  /**
   * Detects data that a lagging CDN served under the current version number.
   * Waits for the CDN to settle so a stale edge cannot offer older data, then
   * compares once; matching data is confirmed and never downloaded again.
   */
  async function hasStaleSavedData(
    medications: Medication[],
    versionInfo: VersionInfo
  ): Promise<boolean> {
    if (versionInfo.dataConfirmed) return false;
    const elapsed = now() - versionInfo.lastChecked;
    if (elapsed >= 0 && elapsed < CDN_SETTLE_MS) return false;

    try {
      const remote = validateAndParseMedicationsCSV(await fetchCsvText(dataUrl, fetchFn));
      if (remote.error || remote.medications.length === 0) return false;
      if (computeMedicationsHash(remote.medications) !== computeMedicationsHash(medications)) {
        return true;
      }
      await markDataConfirmed(versionInfo);
    } catch {
      // Left unconfirmed, so the next check retries
    }
    return false;
  }

  return {
    async loadOnBoot(): Promise<ColdBootResult> {
      try {
        const snapshot = await readLocalSnapshot();
        if (snapshot.medications.length > 0) {
          return {
            status: 'ready',
            source: 'indexeddb',
            medications: snapshot.medications,
            versionInfo: snapshot.versionInfo,
          };
        }
        if (!isOnline()) return { status: 'initial-load-required' };

        const targetVersion = await resolveTargetVersion('1');
        const csvText = await fetchCsvText(dataUrl, fetchFn);
        const parsed = validateAndParseMedicationsCSV(csvText);
        if (parsed.error || parsed.medications.length === 0) {
          return { status: 'initial-load-required' };
        }
        const { medications } = parsed;

        const versionInfo: VersionInfo = {
          version: targetVersion,
          contentHash: computeMedicationsHash(medications),
          lastChecked: now(),
        };
        await commitAtomically(medications, versionInfo);
        return { status: 'ready', source: 'remote', medications, versionInfo };
      } catch {
        return { status: 'initial-load-required' };
      }
    },

    async checkForUpdate(): Promise<VersionCheckResult> {
      if (!isOnline()) {
        return { hasUpdate: false, remoteVersion: null, isOffline: true, error: true };
      }

      try {
        const [{ medications, versionInfo }, versionCsv] = await Promise.all([
          readLocalSnapshot(),
          fetchCsvText(versionUrl, fetchFn),
        ]);
        const remoteVersion = extractVersionFromCSV(versionCsv);
        if (!remoteVersion) {
          return { hasUpdate: false, remoteVersion: null, isOffline: false, error: true };
        }
        const hasUpdate =
          isRemoteVersionNewer(versionInfo?.version ?? null, remoteVersion) ||
          (versionInfo?.version === remoteVersion &&
            (await hasStaleSavedData(medications, versionInfo)));
        return {
          hasUpdate,
          remoteVersion,
          isOffline: false,
          error: false,
        };
      } catch {
        return { hasUpdate: false, remoteVersion: null, isOffline: false, error: true };
      }
    },

    async applyUpdate(pendingVersion?: string | null): Promise<ApplyUpdateResult> {
      try {
        const snapshot = await readLocalSnapshot();
        const targetVersion =
          pendingVersion && pendingVersion.trim()
            ? pendingVersion.trim()
            : await resolveTargetVersion(snapshot.versionInfo?.version || '1');

        const csvText = await fetchCsvText(dataUrl, fetchFn);
        const parsed = validateAndParseMedicationsCSV(csvText);
        if (parsed.error || parsed.medications.length === 0) {
          return {
            status: 'error',
            error: parsed.error || 'Parsed CSV returned 0 valid medication records',
          };
        }
        const { medications } = parsed;

        const newContentHash = computeMedicationsHash(medications);
        const hasCommittedBaseline =
          snapshot.medications.length > 0 &&
          !isPlaceholderVersion(snapshot.versionInfo?.version);

        // Once the CDN has settled, identical data means the version changed without a drug edit
        if (
          hasCommittedBaseline &&
          !isVersionSettled(targetVersion, now()) &&
          newContentHash === computeMedicationsHash(snapshot.medications)
        ) {
          return { status: 'stale-cdn', remoteVersion: targetVersion };
        }

        const versionInfo: VersionInfo = {
          version: targetVersion,
          contentHash: newContentHash,
          lastChecked: now(),
        };
        await commitAtomically(medications, versionInfo);
        return { status: 'updated', medications, versionInfo };
      } catch (err) {
        return {
          status: 'error',
          error: err instanceof Error ? err.message : 'Failed to apply formulary update',
        };
      }
    },
  };
}
