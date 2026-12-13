import { engineVersionAtLeast } from '../score-rule';

/**
 * The engine version gate of release 3.6.0 — **engine 4's process reading** (L6, `lib/engine4/process.ts`) draws the
 * process map (owner 25.11.2026: "do everything so that engine 4 can go live"; `docs/design/engine4-go-live.md`).
 *
 * From this version `buildProcessSkeleton` (`lib/abap/process-skeleton.ts`) returns L6 put into today's
 * `ProcessSkeleton` shape (`lib/abap/engine4-process.ts`) instead of today's skeleton builder, so the Business view's
 * map, the BPMN export, the rules, the business statements, the documentation and the tests read engine 4 without a
 * change of their own. The reading was frozen on 23.11.2026, reviewed externally
 * (`docs/design/engine4-external-review.md`) and measured once on the holdout halves of waves 1–3 on 24.11.2026
 * (`docs/prozess-benchmark/holdout-log.md`: steps 77.3 → 96.3 %, arrows 71.7 → 96.1 %, whole maps 4 → 63). After the
 * owner decisions of 25.11.2026 (F29, the flag step) the reading was frozen again and measured once on the wave-4
 * holdout: all nodes 89.1 → 95.7 %, business steps 85.6 → 89.5 %, both criteria passed.
 *
 * A run of an older engine keeps its map: whatever rebuilds one passes its engine version (`engineVersionOfProject`)
 * to `buildProcessSkeleton`, or holds a skeleton and asks `skeletonReadFor`. The reading goes live when `APP_VERSION`
 * (`lib/version.ts`) reaches this version; until then it is inert. The 3.5.x releases keep reading as before (owner 25.11.2026: 3.5.2 ships without
 * engine 4).
 *
 * Pure: no imports beyond the version comparison.
 */
export const ENGINE_READS_360_FROM = '3.6.0';

/** True when a run of this engine version draws its process map with engine 4. A missing or unreadable version does not. */
export function engineReads360Apply(engineVersion: string | null | undefined): boolean {
  return engineVersionAtLeast(engineVersion, ENGINE_READS_360_FROM);
}
