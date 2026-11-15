# `src/services/` - Pure Domain & Data Services

## 1. Purpose & Boundary
Contains the consolidated **Medication Reference Store**, pure domain query computation, and MiniSearch indexing. Completely decoupled from React and DOM rendering.

## 2. File Manifest
| File | Responsibility | Key Exports |
| :--- | :--- | :--- |
| [`formularyStore.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/formularyStore.ts) | Consolidated **Medication Reference Store**: cold-boot seeding, `version` sheet `B1` checking (**Version Sentinel**), CSV parsing with deterministic IDs, 15-field FNV hashing, `stale-cdn` detection, and atomic `IndexedDB` persistence. | `createFormularyStore`, `clearFormularyStore`, `seedFormularyStore`, `DEFAULT_VERSION_URL`, `DEFAULT_DATA_URL` |
| [`searchEngine.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/searchEngine.ts) | Configures MiniSearch fuzzy & prefix indexing with weighted scoring across name, brand, MDC, and indications. | `createSearchIndex`, `searchMedications` |
| [`formularyQueryEngine.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/formularyQueryEngine.ts) | Combines MiniSearch text queries and Category filtering (`ALL` vs `QUOTA_ONLY`) with memoized counts. | `FormularyQueryEngine`, `QueryResult` |
| `*.test.ts` | Integration and unit tests covering the store seam (`fake-indexeddb`), search, and query engine. | Vitest test suites |

## 3. Invariants & Dependencies
- **No UI Coupling:** Never import React hooks, JSX, or browser UI components here.
- **Atomic Persistence:** Remote data sync commits `medications` and `VersionInfo` inside one read-write `IndexedDB` transaction only when valid rows (>0) are parsed without errors, and skips writes on `stale-cdn`.
- **Cache-Busting:** Remote fetch calls always append timestamp queries (`_t=Date.now()`) and `no-store` / `no-cache` headers.

## 4. Read Triggers
- *Read [`formularyStore.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/formularyStore.ts)* if modifying IndexedDB stores, Google Sheets endpoints, `B1` version extraction, `stale-cdn` guard, CSV column mappings, deterministic IDs, or Quota Control detection heuristics.
- *Read [`searchEngine.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/searchEngine.ts)* if tuning MiniSearch field boosts (name, MAL, MDC, indications) or fuzzy matching tolerance.
- *Read [`formularyQueryEngine.ts`](file:///Users/nina/development/projects/fupkdkl/src/services/formularyQueryEngine.ts)* if adding new filter categories or altering query result structures.
