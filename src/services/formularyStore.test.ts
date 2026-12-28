import { describe, it, expect, beforeEach } from 'vitest';
import {
  createFormularyStore,
  clearFormularyStore,
  seedFormularyStore,
} from './formularyStore';
import type { Medication } from '../types/formulary';

const SAMPLE_MED: Medication = {
  id: 'med-mdc001-amlodipine-5mg',
  name: 'Amlodipine 5mg',
  malBrands: 'MAL19984123A',
  fukkmSystemGroup: 'Cardiovascular',
  mdc: 'MDC001',
  neml: 'Yes',
  methodOfPurchase: 'APPL',
  prescriberCategory: 'B',
  indications: 'Hypertension',
  prescribingRestrictions: '',
  dosage: '5mg daily',
  adverseReaction: '',
  contraindications: '',
  interactions: '',
  precautions: '',
  isQuota: false,
};

const SAMPLE_CSV = `Generic Name,MAL Registration / Brand Names,MDC Code,Clinical Indications,Quota Control
"Amlodipine 5mg","MAL19984123A","MDC001","Hypertension","No"`;

function csvResponse(body: string, contentType = 'text/csv'): Response {
  return new Response(body, {
    status: 200,
    headers: { 'content-type': contentType },
  });
}

describe('Medication Reference Store', () => {
  beforeEach(async () => {
    await clearFormularyStore();
  });

  it('requires initial remote seed when IndexedDB is empty and offline, then seeds and hydrates offline once online', async () => {
    const offlineStore = createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => false,
      fetchFn: async () => {
        throw new Error('network should not be called while offline');
      },
    });

    const offlineBoot = await offlineStore.loadOnBoot();
    expect(offlineBoot).toEqual({ status: 'initial-load-required' });

    const fetchedUrls: string[] = [];
    const onlineStore = createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async (input) => {
        const url = String(input);
        fetchedUrls.push(url);
        if (url.includes('version.csv')) {
          return csvResponse('data_version,1785409094');
        }
        return csvResponse(SAMPLE_CSV);
      },
    });

    const seededBoot = await onlineStore.loadOnBoot();
    expect(seededBoot.status).toBe('ready');
    if (seededBoot.status !== 'ready') return;

    expect(seededBoot.source).toBe('remote');
    expect(seededBoot.medications).toHaveLength(1);
    expect(seededBoot.medications[0].name).toBe('Amlodipine 5mg');
    expect(seededBoot.versionInfo?.version).toBe('1785409094');
    expect(fetchedUrls.some((url) => url.includes('_t='))).toBe(true);

    // Subsequent offline cold boot reads directly from IndexedDB without network
    const hydratedOfflineBoot = await offlineStore.loadOnBoot();
    expect(hydratedOfflineBoot.status).toBe('ready');
    if (hydratedOfflineBoot.status !== 'ready') return;

    expect(hydratedOfflineBoot.source).toBe('indexeddb');
    expect(hydratedOfflineBoot.medications).toHaveLength(1);
    expect(hydratedOfflineBoot.versionInfo?.version).toBe('1785409094');
  });

  it('extracts version from A1/B1 data_version and two-row fallbacks, compares timestamps/placeholders, and handles offline/error responses', async () => {
    await seedFormularyStore([SAMPLE_MED], {
      version: '1785414466',
      contentHash: 'abc',
      lastChecked: 1000,
    });

    // Offline short-circuits without calling fetch
    const offlineCheck = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => false,
      fetchFn: async () => {
        throw new Error('should not fetch while offline');
      },
    }).checkForUpdate();
    expect(offlineCheck).toEqual({
      hasUpdate: false,
      remoteVersion: null,
      isOffline: true,
      error: true,
    });

    // B1 newer timestamp (with extra notes row below A1/B1)
    let capturedInit: RequestInit | undefined;
    const newerStore = createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async (_url, init) => {
        capturedInit = init;
        return csvResponse('"data_version","1785414792"\n"updated_by","Apps Script"');
      },
    });
    const newerCheck = await newerStore.checkForUpdate();
    expect(newerCheck).toEqual({
      hasUpdate: true,
      remoteVersion: '1785414792',
      isOffline: false,
      error: false,
    });
    expect(capturedInit?.cache).toBe('no-store');

    // Older lagging CDN node timestamp does not flap
    const olderCheck = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse('data_version,1785414000'),
    }).checkForUpdate();
    expect(olderCheck).toEqual({
      hasUpdate: false,
      remoteVersion: '1785414000',
      isOffline: false,
      error: false,
    });

    // Two-row fallback CSV format (including non-version column B header text)
    const twoRowCheck = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse('Version,Timestamp\n1785414999,2026-11-15'),
    }).checkForUpdate();
    expect(twoRowCheck).toEqual({
      hasUpdate: true,
      remoteVersion: '1785414999',
      isOffline: false,
      error: false,
    });

    // HTML fallback and HTTP error report error without crashing
    const htmlCheck = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse('<!DOCTYPE html><html>Login</html>', 'text/html'),
    }).checkForUpdate();
    expect(htmlCheck).toEqual({
      hasUpdate: false,
      remoteVersion: null,
      isOffline: false,
      error: true,
    });

    const httpErrorCheck = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => new Response('Server Error', { status: 503 }),
    }).checkForUpdate();
    expect(httpErrorCheck).toEqual({
      hasUpdate: false,
      remoteVersion: null,
      isOffline: false,
      error: true,
    });

    // Placeholder local version upgrades even to an earlier numeric version
    await seedFormularyStore([SAMPLE_MED], {
      version: '2.0.0-initial',
      lastChecked: 1000,
    });
    const placeholderUpgrade = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse('data_version,1'),
    }).checkForUpdate();
    expect(placeholderUpgrade.hasUpdate).toBe(true);
    expect(placeholderUpgrade.remoteVersion).toBe('1');
  });

  it('guards against stale CDN CSV responses using a 15-field hash and only commits once fresh data arrives', async () => {
    const baseCsv = `Generic Name,MAL Registration / Brand Names,FUKKM System/Group,MDC Code,NEML,Method of Purchase,Prescriber Category,Clinical Indications,Prescribing Restrictions,Dosage,Adverse Reaction,Contraindications,Interactions,Precautions,Quota Control
"Amlodipine 5mg","MAL19984123A","Cardio","MDC001","Yes","APPL","B","Hypertension","None","5mg daily","Edema","Hypotension","CYP3A4","Hepatic","No"`;

    const updatedPrecautionsCsv = `Generic Name,MAL Registration / Brand Names,FUKKM System/Group,MDC Code,NEML,Method of Purchase,Prescriber Category,Clinical Indications,Prescribing Restrictions,Dosage,Adverse Reaction,Contraindications,Interactions,Precautions,Quota Control
"Amlodipine 5mg","MAL19984123A","Cardio","MDC001","Yes","APPL","B","Hypertension","None","5mg daily","Edema","Hypotension","CYP3A4","Monitor hepatic impairment closely","No"`;

    let serveFreshData = false;
    let remoteVersion = '1785409094';

    const store = createFormularyStore({
      now: () => 1785409095_000 + 60_000,
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes('version.csv')) {
          return csvResponse(`data_version,${remoteVersion}`);
        }
        return csvResponse(serveFreshData ? updatedPrecautionsCsv : baseCsv);
      },
    });

    // Initial online boot seeds version 1785409094 + baseCsv
    const boot = await store.loadOnBoot();
    expect(boot.status).toBe('ready');

    // Upstream version sheet bumps B1 to 1785409095, but Google CDN still serves cached baseCsv
    remoteVersion = '1785409095';
    const check1 = await store.checkForUpdate();
    expect(check1.hasUpdate).toBe(true);
    expect(check1.remoteVersion).toBe('1785409095');

    const staleAttempt = await store.applyUpdate(check1.remoteVersion);
    expect(staleAttempt).toEqual({
      status: 'stale-cdn',
      remoteVersion: '1785409095',
    });

    // VersionInfo MUST NOT advance on stale-cdn, so checkForUpdate still reports update pending
    const recheck = await store.checkForUpdate();
    expect(recheck.hasUpdate).toBe(true);
    expect(recheck.remoteVersion).toBe('1785409095');

    // CDN refreshes and serves updated Precautions field (one of the non-headline 15 fields)
    serveFreshData = true;
    const freshAttempt = await store.applyUpdate(check1.remoteVersion);
    expect(freshAttempt.status).toBe('updated');
    if (freshAttempt.status !== 'updated') return;

    expect(freshAttempt.versionInfo.version).toBe('1785409095');
    expect(freshAttempt.medications[0].precautions).toBe(
      'Monitor hepatic impairment closely'
    );

    const hydrated = await store.loadOnBoot();
    expect(hydrated.status).toBe('ready');
    if (hydrated.status !== 'ready') return;
    expect(hydrated.versionInfo?.version).toBe('1785409095');
    expect(hydrated.medications[0].precautions).toBe(
      'Monitor hepatic impairment closely'
    );
  });

  it('derives deterministic (mdc, name) IDs immune to row reordering and suffixes only colliding pairs', async () => {
    const csvOrderA = `Generic Name,MDC Code,Nama Generik,Jenama MAL,Kawalan Kuota,Sekatan Preskripsi
"Metformin 850mg","MDC-A10",,"MAL19910457A","1","Kawalan Kuota PKD"
"Amlodipine 5mg","MDC-C08",,"MAL19984123A","No",""
"Metformin 850mg","MDC-A10",,"MAL20000001A","No",""`;

    const csvReordered = `Generic Name,MDC Code,Nama Generik,Jenama MAL,Kawalan Kuota,Sekatan Preskripsi
"Amlodipine 5mg","MDC-C08",,"MAL19984123A","No",""
"Metformin 850mg","MDC-A10",,"MAL19910457A","1","Kawalan Kuota PKD"
"Metformin 850mg","MDC-A10",,"MAL20000001A","No",""`;

    let version = '1785409094';
    let payload = csvOrderA;
    const store = createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async (input) =>
        csvResponse(String(input).includes('version.csv') ? `data_version,${version}` : payload),
    });

    const boot = await store.loadOnBoot();
    expect(boot.status).toBe('ready');
    if (boot.status !== 'ready') return;

    const firstMetformin = boot.medications[0];
    const amlodipine = boot.medications[1];
    const dupMetformin = boot.medications[2];

    expect(firstMetformin.id).toBe('med-mdc-a10-metformin-850mg');
    expect(amlodipine.id).toBe('med-mdc-c08-amlodipine-5mg');
    expect(dupMetformin.id).toBe('med-mdc-a10-metformin-850mg-2');
    expect(firstMetformin.isQuota).toBe(true);
    expect(amlodipine.isQuota).toBe(false);

    // Reorder rows and edit a brand to trigger update
    version = '1785409095';
    payload = csvReordered.replace('MAL19984123A', 'MAL19984123A-UPDATED');
    const updated = await store.applyUpdate(version);
    expect(updated.status).toBe('updated');
    if (updated.status !== 'updated') return;

    expect(updated.medications[0].id).toBe('med-mdc-c08-amlodipine-5mg');
    expect(updated.medications[1].id).toBe('med-mdc-a10-metformin-850mg');
    expect(updated.medications[2].id).toBe('med-mdc-a10-metformin-850mg-2');
  });

  it('commits placeholder upgrades with identical content, while rejecting HTML/empty/HTTP errors without altering IndexedDB', async () => {
    const csv = `Generic Name,MAL Registration / Brand Names\n"Paracetamol 500mg",""`;
    await seedFormularyStore(
      [
        {
          ...SAMPLE_MED,
          id: 'med-no-mdc-paracetamol-500mg',
          name: 'Paracetamol 500mg',
          malBrands: 'N/A',
          fukkmSystemGroup: '',
          mdc: '',
          neml: '',
          methodOfPurchase: '',
          prescriberCategory: '',
          indications: '',
          prescribingRestrictions: '',
          dosage: '',
          adverseReaction: '',
          contraindications: '',
          interactions: '',
          precautions: '',
          isQuota: false,
        },
      ],
      { version: '2.0.0-initial', lastChecked: 1000 }
    );

    // Placeholder baseline commits remote timestamp cleanly even when CSV matches
    const placeholderCommit = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse(csv),
    }).applyUpdate('1785409094');

    expect(placeholderCommit.status).toBe('updated');
    if (placeholderCommit.status !== 'updated') return;
    expect(placeholderCommit.versionInfo.version).toBe('1785409094');
    expect(placeholderCommit.medications[0].malBrands).toBe('N/A');

    // Failing remote responses return structured error and preserve IndexedDB state
    const badResponses = [
      new Response('Bad Request', { status: 400, statusText: 'Bad Request' }),
      csvResponse('<html>Blocked</html>', 'text/html'),
      csvResponse('<!DOCTYPE html><html>Interstitial</html>', 'text/csv'),
      csvResponse(''),
    ];

    for (const badResponse of badResponses) {
      const errorResult = await createFormularyStore({
        versionUrl: 'https://example.test/version.csv',
        dataUrl: 'https://example.test/data.csv',
        isOnline: () => true,
        fetchFn: async () => badResponse,
      }).applyUpdate('1785409099');
      expect(errorResult.status).toBe('error');
    }

    const hydratedAfterFailures = await createFormularyStore({
      isOnline: () => false,
    }).loadOnBoot();
    expect(hydratedAfterFailures.status).toBe('ready');
    if (hydratedAfterFailures.status !== 'ready') return;
    expect(hydratedAfterFailures.versionInfo?.version).toBe('1785409094');
    expect(hydratedAfterFailures.medications[0].name).toBe('Paracetamol 500mg');
  });

  it('detects changes across all 15 Medication fields and rolls back IndexedDB if a write transaction fails', async () => {
    const fieldColumns: Array<[string, string, string]> = [
      ['Generic Name', 'Drug A', 'Drug B'],
      ['MAL Registration / Brand Names', 'MAL1', 'MAL2'],
      ['FUKKM System/Group', 'Cardio', 'Endocrine'],
      ['MDC Code', 'MDC1', 'MDC2'],
      ['NEML', 'Yes', 'No'],
      ['Method of Purchase', 'APPL', 'LPO'],
      ['Prescriber Category', 'A', 'B'],
      ['Clinical Indications', 'HTN', 'DM'],
      ['Prescribing Restrictions', 'None', 'Specialist only'],
      ['Dosage', '5mg OD', '10mg OD'],
      ['Adverse Reaction', 'Mild', 'Severe'],
      ['Contraindications', 'None', 'Pregnancy'],
      ['Interactions', 'None', 'Warfarin'],
      ['Precautions', 'None', 'Renal dose'],
      ['Quota Control', 'No', 'Yes'],
    ];

    const headers = fieldColumns.map(([h]) => h).join(',');
    const buildCsv = (overrideIndex?: number) => {
      const values = fieldColumns.map(([, base, changed], idx) =>
        `"${idx === overrideIndex ? changed : base}"`
      );
      return `${headers}\n${values.join(',')}`;
    };

    for (let i = 0; i < fieldColumns.length; i++) {
      await clearFormularyStore();
      let remoteVersion = '1785409094';
      let changedIdx: number | undefined;
      const store = createFormularyStore({
        versionUrl: 'https://example.test/version.csv',
        dataUrl: 'https://example.test/data.csv',
        isOnline: () => true,
        fetchFn: async (input) =>
          csvResponse(
            String(input).includes('version.csv')
              ? `data_version,${remoteVersion}`
              : buildCsv(changedIdx)
          ),
      });

      await store.loadOnBoot();
      remoteVersion = '1785409095';
      changedIdx = i;
      const res = await store.applyUpdate(remoteVersion);
      expect(res.status, `field ${fieldColumns[i][0]} should invalidate hash`).toBe('updated');
    }

    // Abort mid-transaction after medications clear/put to verify atomic rollback
    await clearFormularyStore();
    await seedFormularyStore([SAMPLE_MED], { version: '1785409094', lastChecked: 1000 });

    const originalTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof originalTransaction>) {
      const tx = originalTransaction.apply(this, args);
      if (args[1] === 'readwrite') {
        const origObjectStore = tx.objectStore.bind(tx);
        tx.objectStore = ((name: string) => {
          const objStore = origObjectStore(name);
          if (name === 'meta') {
            objStore.put = () => {
              tx.abort();
              throw new Error('Simulated transaction failure');
            };
          }
          return objStore;
        }) as typeof tx.objectStore;
      }
      return tx;
    };

    try {
      const failResult = await createFormularyStore({
        versionUrl: 'https://example.test/version.csv',
        dataUrl: 'https://example.test/data.csv',
        isOnline: () => true,
        fetchFn: async () => csvResponse(buildCsv(0)),
      }).applyUpdate('1785409099');
      expect(failResult.status).toBe('error');
    } finally {
      IDBDatabase.prototype.transaction = originalTransaction;
    }

    const rolledBack = await createFormularyStore({ isOnline: () => false }).loadOnBoot();
    expect(rolledBack.status).toBe('ready');
    if (rolledBack.status !== 'ready') return;
    expect(rolledBack.medications).toHaveLength(1);
    expect(rolledBack.medications[0].name).toBe('Amlodipine 5mg');
    expect(rolledBack.versionInfo?.version).toBe('1785409094');
  });

  it('validates CSV headers, rejects any drug row without a name, ignores empty rows, and allows legitimate catalog shrinking (SEC-04)', async () => {
    const cachedMeds: Medication[] = [
      { ...SAMPLE_MED, id: 'med-1', name: 'Drug 1' },
      { ...SAMPLE_MED, id: 'med-2', name: 'Drug 2' },
      { ...SAMPLE_MED, id: 'med-3', name: 'Drug 3' },
      { ...SAMPLE_MED, id: 'med-4', name: 'Drug 4' },
      { ...SAMPLE_MED, id: 'med-5', name: 'Drug 5' },
    ];
    await seedFormularyStore(cachedMeds, { version: '1785409094', lastChecked: 1000 });

    // 1. Missing required medication name column rejects update & preserves IndexedDB
    const missingHeaderResult = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse('MDC Code,Clinical Indications\n"MDC001","Hypertension"'),
    }).applyUpdate('1785409100');
    expect(missingHeaderResult.status).toBe('error');
    if (missingHeaderResult.status === 'error') {
      expect(missingHeaderResult.error).toMatch(/missing a required medication name column/i);
    }

    // 2. A single drug row without a name rejects the update, so no drug disappears silently
    const corruptedCsv = `Generic Name,MDC Code,Clinical Indications
"Amlodipine 5mg","MDC001","Hypertension"
"Metformin 500mg","MDC002","Diabetes"
"   ","MDC003","Asthma"`;
    const corruptedResult = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse(corruptedCsv),
    }).applyUpdate('1785409101');
    expect(corruptedResult.status).toBe('error');
    if (corruptedResult.status === 'error') {
      expect(corruptedResult.error).toMatch(/1 row is missing a medication name/i);
    }

    // Verify cached 5 medications remain intact after both rejections
    const stillCached = await createFormularyStore({ isOnline: () => false }).loadOnBoot();
    expect(stillCached.status).toBe('ready');
    if (stillCached.status === 'ready') {
      expect(stillCached.medications).toHaveLength(5);
    }

    // 3. Smaller CSV commits cleanly; empty rows are ignored, including ones holding only an unticked checkbox
    const smallerValidCsv = `Generic Name,MDC Code,Clinical Indications,is_quota
"Amlodipine 5mg","MDC001","Hypertension",FALSE
"Metformin 500mg","MDC002","Diabetes",TRUE
"","","",FALSE
"","","",""`;
    const shrunkResult = await createFormularyStore({
      versionUrl: 'https://example.test/version.csv',
      dataUrl: 'https://example.test/data.csv',
      isOnline: () => true,
      fetchFn: async () => csvResponse(smallerValidCsv),
    }).applyUpdate('1785409102');
    expect(shrunkResult.status).toBe('updated');
    if (shrunkResult.status === 'updated') {
      expect(shrunkResult.medications).toHaveLength(2);
      expect(shrunkResult.medications.some((m) => m.name === 'Unknown Medication')).toBe(false);
    }
  });

  describe('rechecking data saved while the CDN may have been lagging', () => {
    const VERSION = '1785409094';
    const STALE_CSV = 'Generic Name,Dosage\n"Amlodipine 5mg","5mg daily"';
    const FRESH_CSV = 'Generic Name,Dosage\n"Amlodipine 5mg","10mg daily"';
    const MINUTE = 60 * 1000;

    function setup(initialCsv: string) {
      const remote = { csv: initialCsv, dataFails: false, dataFetches: 0, now: 1_000_000_000 };
      const store = createFormularyStore({
        versionUrl: 'https://example.test/version.csv',
        dataUrl: 'https://example.test/data.csv',
        isOnline: () => true,
        now: () => remote.now,
        fetchFn: async (input) => {
          if (String(input).includes('version.csv')) return csvResponse(`data_version,${VERSION}`);
          remote.dataFetches += 1;
          if (remote.dataFails) return new Response('Server Error', { status: 503 });
          return csvResponse(remote.csv);
        },
      });
      return { remote, store };
    }

    it('offers the fresh data when first load saved a stale CSV under the current version', async () => {
      const { remote, store } = setup(STALE_CSV);
      await store.loadOnBoot();

      remote.csv = FRESH_CSV;
      remote.now += 15 * MINUTE;
      const check = await store.checkForUpdate();
      expect(check).toEqual({
        hasUpdate: true,
        remoteVersion: VERSION,
        isOffline: false,
        error: false,
      });

      const applied = await store.applyUpdate(check.remoteVersion);
      expect(applied.status).toBe('updated');
      if (applied.status !== 'updated') return;
      expect(applied.medications[0].dosage).toBe('10mg daily');

      remote.now += 15 * MINUTE;
      expect((await store.checkForUpdate()).hasUpdate).toBe(false);
    });

    it('waits for the CDN to settle, then confirms matching data only once', async () => {
      const { remote, store } = setup(FRESH_CSV);
      await store.loadOnBoot();
      expect(remote.dataFetches).toBe(1);

      // A lagging edge must not offer older data over a fresh first load
      remote.csv = STALE_CSV;
      remote.now += MINUTE;
      expect((await store.checkForUpdate()).hasUpdate).toBe(false);
      expect(remote.dataFetches).toBe(1);

      remote.csv = FRESH_CSV;
      remote.now += 15 * MINUTE;
      expect((await store.checkForUpdate()).hasUpdate).toBe(false);
      expect(remote.dataFetches).toBe(2);

      remote.now += 15 * MINUTE;
      expect((await store.checkForUpdate()).hasUpdate).toBe(false);
      expect(remote.dataFetches).toBe(2);
    });

    it('retries on the next check when the recheck fetch fails', async () => {
      const { remote, store } = setup(STALE_CSV);
      await store.loadOnBoot();

      remote.csv = FRESH_CSV;
      remote.dataFails = true;
      remote.now += 15 * MINUTE;
      expect(await store.checkForUpdate()).toMatchObject({ hasUpdate: false, error: false });

      remote.dataFails = false;
      expect((await store.checkForUpdate()).hasUpdate).toBe(true);
    });

    describe('when CSV row order differs from ID order', () => {
      const UNSORTED_CSV = `Generic Name,MDC
"Aciclovir 200mg","J05AB01"
"Amlodipine 5mg","C08CA01"`;

      it('confirms unchanged data with a single recheck', async () => {
        const { remote, store } = setup(UNSORTED_CSV);
        await store.loadOnBoot();

        for (let i = 0; i < 3; i++) {
          remote.now += 15 * MINUTE;
          expect((await store.checkForUpdate()).hasUpdate).toBe(false);
        }
        expect(remote.dataFetches).toBe(2);
        const boot = await store.loadOnBoot();
        expect(boot.status === 'ready' && boot.versionInfo?.dataConfirmed).toBe(true);
      });

      it('holds a recent version bump as stale, then accepts identical data once the CDN has settled', async () => {
        const { remote, store } = setup(UNSORTED_CSV);
        await store.loadOnBoot();

        const bumped = 1785409200;
        remote.now = bumped * 1000 + MINUTE;
        expect((await store.applyUpdate(String(bumped))).status).toBe('stale-cdn');

        remote.now = bumped * 1000 + 15 * MINUTE;
        const applied = await store.applyUpdate(String(bumped));
        expect(applied.status).toBe('updated');
        expect(applied.status === 'updated' && applied.versionInfo.version).toBe(String(bumped));
      });
    });

    it('repairs installs saved before rechecking existed', async () => {
      await seedFormularyStore([SAMPLE_MED], { version: VERSION, lastChecked: 1000 });
      const { store } = setup(FRESH_CSV);
      expect((await store.checkForUpdate()).hasUpdate).toBe(true);
    });
  });
});
