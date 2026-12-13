import { engineVersionAtLeast } from '../score-rule';

/**
 * The engine version gate of release 3.5.8 — the owner's decisions of 13.12.2026 ("SAP folgen" on all four rows of
 * `docs/design/abcd-vs-atc.md` §8 that contradicted SAP's clean core skills, plus the partner classifications in the
 * engine). One gate for five readings; each cites the `ccs-*` row of `lib/sap-reference-citations.ts` it follows:
 *
 *   1. **Level A only through the ABAP language version** (`ccs-atc-priority-levels`; SAP's rendition of Note 3761018
 *      v3 and of the level concept FAQ, QC1/QC3). The per-object grade stays — a released object is A — but the level
 *      of a step or a program written in classic ABAP is at most B (`codeLevel`, `lib/abap/abcd-classification.ts`;
 *      the Level A–D overlay, `lib/process-overlays.ts`). A only where the code's language version is ABAP for Cloud
 *      Development or ABAP for Key Users.
 *   2. **A deprecated object keeps its classification** (`ccs-deprecated-priority`; FAQ QG3): a released object SAP
 *      marks deprecated stays level A — it "remains fully available and supported" — instead of C (successor) or D
 *      (none). The engine adds one finding per object of kind `deprecated-api`, severity Info, "deprecated, successor
 *      X" — the information message (priority 3) `expectedAtcMessage` names; a read of a deprecated released view is
 *      no table-read finding any more, as a read of a released one never was.
 *   3. **Internal objects** (`ccs-framework-levels`; SAP's rendition of Note 3578329 v21, "internal SAP objects not
 *      classified as classic API" = C, D = not-recommended technologies): `notToBeReleased` beside `classicAPI` is B,
 *      `notToBeReleased` alone (called or named) is C; D stays for `noAPI`. A class listed `notToBeReleased` and
 *      `classicAPI` is no `unreleased-class` finding any more but a `classic-api` one, like a classic function module;
 *      an internal function module's `unreleased-api` finding is Medium (level C) instead of High.
 *   4. **Finding wording by Note 3578329** (`ccs-framework-levels`): a kernel-based BAdI is level A (`GET BADI` /
 *      `CALL BADI`, with what SAP's release file says about the BAdI), batch input is B through the BDC function
 *      modules and C as a session on an SAP transaction, SD/LE user exits and VOFM routines are B or D (Note
 *      3589866) — each sentence cites the note.
 *   5. **Partner classifications in the engine**: a local `CALL FUNCTION` of, and a class reference to, an object a
 *      partner's file classifies (`classicAPI` → B, `noAPI` → D) is graded from that file, always worded as the
 *      partner's statement with file and commit, never as SAP's; SAP's files win any overlap
 *      (`getSapObjectStates`). The coverage report answers such a call the same way.
 *
 * Level A–D itself stays out of every signed field: findings carry SAP's (or the partner's) state and the note's
 * technology level in prose, never the grade the level rule derives (`CLAUDE.md`; `lib/audit-pack-build.ts` imports
 * neither the rule nor the overlay).
 *
 * A run of an older engine keeps what it signed: whatever rebuilds evidence passes the run's engine version to
 * `buildAbapEvidence`, which hands it to every catalog lookup it makes (`gradeSapObject`,
 * `functionModuleCatalogAnswer`, `readSapClassReferences`). The level rule a display surface shows follows the same
 * gate — the run's engine version where there is one, `APP_VERSION` otherwise (`levelRuleFor`,
 * `lib/abap/catalog-service.ts`). The readings go live when `APP_VERSION` (`lib/version.ts`) reaches this version;
 * the frozen digests of every earlier release stay as they are (`tests/engine-frozen-digests.spec.ts`).
 * Repro spec: `tests/engine-358-sap-levels.spec.ts`.
 *
 * Pure: no imports beyond the version comparison.
 */
export const ENGINE_READS_358_FROM = '3.5.8';

/** True when a run of this engine version carries the 3.5.8 readings. A missing or unreadable version does not. */
export function engineReads358Apply(engineVersion: string | null | undefined): boolean {
  return engineVersionAtLeast(engineVersion, ENGINE_READS_358_FROM);
}
