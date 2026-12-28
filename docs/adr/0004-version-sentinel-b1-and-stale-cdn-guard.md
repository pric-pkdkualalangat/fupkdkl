# 4. Medication Reference Store, Version Sentinel B1 Contract, and Stale CDN Guard

Date: 2026-11-15

## Status

Accepted

## Context

Palmedex's offline formulary lifecycle was fragmented across four shallow modules (`versionSentinel.ts`, `formularySync.ts`, `db.ts`, and `csvParser.ts`) with duplicated version-parsing and hashing helpers. In production, the Google Sheets `version` sheet (`gid=411569782`) stores `"data_version"` in cell `A1` and an Apps Script-maintained UNIX timestamp in cell `B1`, while published Google Sheets CSV endpoints (`pub?output=csv`) can lag behind `version` updates due to upstream CDN edge caching. Previously, header-based parsing (`header: true`), a partial 6-field content hash, non-atomic IndexedDB writes, and row-index medication IDs risked missed version comparisons, silent advancement of local version metadata when CDN served a stale CSV, and torn IndexedDB state.

## Decisions

1. **Consolidated Deep Module (`Medication Reference Store`)**:
   - Collapse version checking, remote CSV retrieval, CSV parsing, content hashing, cold-boot hydration/initial remote seeding, and IndexedDB persistence into a single `Medication Reference Store` module (`src/services/formularyStore.ts`).
   - Expose optional `fetchFn` (default `globalThis.fetch`) and `isOnline` (default `() => navigator.onLine`) seams at the store interface, keeping cache-busting, `no-store` headers, HTTP/HTML error guards, and IndexedDB access (`DB_NAME = 'formulary_db'`, `DB_VERSION = 1`) internal.

2. **`version` Sheet `B1` Parsing Contract**:
   - Parse the `version` sheet CSV with `header: false` and read cell `B1` directly when `A1` holds `data_version`, preserving a two-row header/value fallback for tabular exports.

3. **Full-Record Hash and `stale-cdn` Guard**:
   - Compute `contentHash` across all 15 non-ID `Medication` fields so edits to any clinical field (e.g., `prescribingRestrictions`, `contraindications`, `interactions`, `precautions`, `mdc`, `neml`) register as distinct data.
   - When executing a Prompt-First Update from a non-placeholder local UNIX timestamp and the fetched formulary yields an identical `contentHash`, return `stale-cdn` without updating `VersionInfo.version` or rewriting IndexedDB, leaving `DataUpdatePrompt` open with an inline retry notice so clinicians can re-attempt once Google Sheets CDN propagation completes.

4. **Single-Transaction Commit and Deterministic Medication IDs**:
   - Commit both `medications` and `VersionInfo` metadata inside one read-write IndexedDB transaction across `[medications, metadata]`.
   - Derive each `Medication.id` deterministically from `mdc` and `name`, appending an occurrence suffix only when `(mdc, name)` pairs collide.

5. **Recheck of Saved Data (added 2026-12-28)**:
   - A first load has no baseline to compare against, so it can save a stale CSV under the current version. Every commit is therefore unconfirmed until rechecked.
   - Once 10 minutes have passed since the commit, `checkForUpdate` downloads the formulary again when versions match. Different data raises the normal Prompt-First Update; identical data sets `dataConfirmed` and stops further rechecks. Existing installs have no `dataConfirmed` flag, so they are rechecked once too.

6. **Order-Independent Hash and Settled Versions (added 2026-12-28)**:
   - IndexedDB returns records in `id` order, not CSV row order, so `contentHash` is computed over records sorted by `id`. Previously, unchanged multi-row data never matched and the `stale-cdn` guard did not trigger.
   - `stale-cdn` applies only while the version timestamp is under 10 minutes old. After that, identical data means the version changed without a drug edit, so the new version is saved and the prompt closes.

## Consequences

- Prevents false-positive "Formulary updated" state and lost update opportunities when Google Sheets CDN serves cached formulary CSV after `version` `B1` advances.
- Preserves existing `formulary_db` IndexedDB compatibility on existing client installations while eliminating partial-write drift and row-reorder ID churn.
- Centralizes formulary integration testing around one module boundary using `fake-indexeddb` and injected `fetchFn`.
