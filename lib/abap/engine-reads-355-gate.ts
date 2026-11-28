import { engineVersionAtLeast } from '../score-rule';

/**
 * The engine version gate of release 3.5.5 (roadmap row "3.5.5 — trust and facts patch", item (2)): one sentence of
 * the coverage report (`lib/abap/coverage.ts`), and with it signed evidence.
 *
 *   - **the `local-function-call` gap says why it is one.** Since 3.0.6 the catalog answers a local call of a function
 *     module SAP's published files list (`functionModuleCatalogAnswer`), so the gap is left only for a local call no
 *     file lists. Its sentence still said "Only CALL FUNCTION with DESTINATION is assessed, as an RFC. A local call — a
 *     BAPI among them — is not looked at", which the engine had stopped doing. From this version it names both groups
 *     that are assessed and says the call is in neither. The gap, its label, its line and its count stay as they were.
 *
 * A run of an older engine keeps the sentence it signed: whatever rebuilds evidence passes the run's engine version to
 * `buildAbapEvidence`. The reading goes live when `APP_VERSION` (`lib/version.ts`) reaches this version; the frozen
 * digests of every earlier release stay as they are (`tests/engine-frozen-digests.spec.ts`,
 * `tests/engine-version-rebuild.spec.ts`).
 *
 * Pure: no imports beyond the version comparison.
 */
export const ENGINE_READS_355_FROM = '3.5.5';

/** True when a run of this engine version carries the 3.5.5 reading. A missing or unreadable version does not. */
export function engineReads355Apply(engineVersion: string | null | undefined): boolean {
  return engineVersionAtLeast(engineVersion, ENGINE_READS_355_FROM);
}
