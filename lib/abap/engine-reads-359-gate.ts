import { engineVersionAtLeast } from '../score-rule';

/**
 * The engine version gate of release 3.5.9 ("false certainty out of the chain"). One gate for three readings of
 * signed output; each keeps an uncertainty the engine has instead of reading it away:
 *
 *   1. **A possible write stays possible** (`extractDataCoupling`, `lib/abap/code-assessment.ts`). A table the source
 *      reads for certain and that a dynamic statement may also write (`MODIFY (p_tab)`, where `p_tab` only shows the
 *      table as a DEFAULT or an assignment) was one entry "Read/Write", High risk, with nothing saying the write was
 *      only possible. From this version the access type, the counts and the risk come from the established accesses;
 *      the possible ones are listed on the entry (`possibleWriteOf`, `possibleReadOf`) and named first in its
 *      recommendation.
 *   2. **A material coverage gap caps the verdict** (`routeExtensibility`, `lib/abap/extensibility-router.ts`). A
 *      reading with statements no detector assessed only lowered the confidence; both tracks could still come out
 *      "Highly Compatible", "Excellent fit", and the ABAP Cloud checkpoint "High compatibility". From this version a
 *      track that would be "Highly Compatible" is "Partially Compatible" while a gap that can hide a database or API
 *      access went unassessed (`MATERIAL_COVERAGE_GAPS`, `lib/abap/coverage.ts`), and its sentence names it.
 *      Classic list output alone caps nothing; the ABAP Cloud track names it as not assessed.
 *   3. **Wrapper advice follows the edition** (`routeExtensibility` and the `classic-api`, `unreleased-api` and
 *      `unreleased-class` findings of `buildAbapEvidence`). SAP S/4HANA Cloud Public Edition has no classic ABAP tier
 *      a wrapper could live in, and the router's own assumption says an unreleased API cannot be wrapped there; the
 *      rationale and the finding recommendations still offered "keep it in classic ABAP behind a wrapper". From this
 *      version a Public Edition target is told to use a released API or to ask SAP for one; SAP Cloud ERP Private
 *      keeps the wrapper.
 *   4. **The exported BPMN is exact under BPMN 2.0 semantics** (`buildBpmnExport`, `businessLevelOf`, option
 *      `exactBranches`). A bypass around a folded run switch excludes the other ways out of the same step, and a
 *      collapsed run of checks names every leaving condition with the way on as the default.
 *   5. **A deviation does not deny the route's drivers** (`buildArchitectureContract`, `lib/architecture-contract.ts`).
 *      With a deviation to the on-stack route, the side-by-side alternative was "rejected as a setting: no construct
 *      of this run requires a decoupled runtime" even when the run's drivers were the reason it was recommended. From
 *      this version it is set aside by the declared deviation and names the drivers with their lines (QA full review
 *      of a715901aafed). A contract of an older run keeps its bytes, so nothing bound to its fingerprint moves.
 *
 * A run of an older engine keeps what it signed: whatever rebuilds evidence, a route or the data coupling passes the
 * run's engine version (`buildAbapEvidence`, `routeExtensibility`, `extractDataCoupling`). The readings go live when
 * `APP_VERSION` (`lib/version.ts`) reaches this version; the frozen digests of every earlier release stay as they are
 * (`tests/engine-frozen-digests.spec.ts`, `tests/skeleton-frozen-digests.spec.ts`). Repro specs:
 * `tests/engine-359-certainty.spec.ts`, `tests/bpmn-gateway-semantics-359.spec.ts`.
 *
 * Pure: no imports beyond the version comparison.
 */
export const ENGINE_READS_359_FROM = '3.5.9';

/** True when a run of this engine version carries the 3.5.9 readings. A missing or unreadable version does not. */
export function engineReads359Apply(engineVersion: string | null | undefined): boolean {
  return engineVersionAtLeast(engineVersion, ENGINE_READS_359_FROM);
}
