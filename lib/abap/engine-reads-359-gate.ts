import { engineVersionAtLeast } from '../score-rule';

/**
 * The engine version gate of release 3.5.9. One gate for the readings of that release; each names its own site and
 * repro spec where it reads this gate.
 *
 * A run of an older engine keeps what it signed and the map it was drawn with: whatever rebuilds a reading passes the
 * run's engine version. The readings go live when `APP_VERSION` (`lib/version.ts`) reaches this version; the frozen
 * digests of every earlier release stay as they are (`tests/engine-frozen-digests.spec.ts`,
 * `tests/skeleton-frozen-digests.spec.ts`).
 *
 * Pure: no imports beyond the version comparison.
 */
export const ENGINE_READS_359_FROM = '3.5.9';

/** True when a run of this engine version carries the 3.5.9 readings. A missing or unreadable version does not. */
export function engineReads359Apply(engineVersion: string | null | undefined): boolean {
  return engineVersionAtLeast(engineVersion, ENGINE_READS_359_FROM);
}
