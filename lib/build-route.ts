/**
 * Which route a project builds on — the one answer for every place that has to know whether the code, the suite and
 * the hand-over are ABAP Cloud (RAP, ABAP Unit, abapGit) or side-by-side (CAP, Node, the isolated runner).
 *
 * Owner decision 13.12.2026 (roadmap row "later — owner question (from the 3.5.6 build, 03.12.2026)"): **the decided
 * target wins over the engine's route everywhere.** Until then the Testing page, Delivery, `lib/sap-test-results.ts`
 * and `POST /api/projects/{id}/test-results` read "ABAP Cloud route" off `extensibilityRoute` — the engine's
 * recommendation, written by `POST /api/runs/create` — while the Transformation generated for the decided target
 * (`lib/contract-build.ts`, `declaredDeviation` → `contract.route.chosen`). A project decided as CAP whose engine read
 * ABAP Cloud got CAP code, and then a Testing page that called its suite ABAP Unit, refused to run it and offered an
 * ADT import for a Node package.
 *
 * ## The rule
 *
 *   1. **A decided target on record wins.** `targetArchitecture` is `rap` or `cap` **and** `approvedByArchitect` is
 *      `true`. Both fields are server-only: written by `approve-architecture` and by `decide` (which records the
 *      sign-off and the confirmed decision record in one transaction), cleared together by `revoke-architecture`
 *      (`lib/project-commands.ts`; `firestore.rules` keeps them off the client allowlist). `rap` builds on ABAP Cloud
 *      (`IN_APP_ROUTE`), `cap` side by side (`SIDE_BY_SIDE_ROUTE`). The same reading `lib/transformation-chain.ts`
 *      (`routeLabel`) already makes for the chain's route.
 *   2. **Otherwise the engine's route**, exactly as stored — every caller keeps its own predicate over it, so a
 *      project without a decision behaves as it did before this module.
 *
 * ## An outdated decision still wins
 *
 * A confirmed decision whose evidence or costs moved since (`stage: 'outdated'` on the Decide page) keeps its route.
 * The code and the suite on record were generated for that target, and the Transformation keeps generating for it
 * (`targetArchitecture` is untouched until the account decides again); falling back to the engine here would test
 * and hand over CAP code as ABAP Unit — the very defect this module ends. "Out of date" is said where it belongs, on
 * the Decide page and in every next-step bar ("Decide again"), and deciding again rewrites `targetArchitecture`, which
 * moves the route here at the same moment. A withdrawn decision record leaves the sign-off in place for the same
 * reason; only `revoke-architecture` clears it.
 *
 * ## Decisions that build nothing
 *
 * `keep`, `standard`, `retire` (and `keyuser`, `integration`, `event`) name no code route: they fall through to the
 * engine's route. They build nothing — the Decide page ends the walk there and Transformation refuses an off-track
 * decision (`offTrackRefusal`) — so no Testing or Delivery code path is reached with a route they would have to pick.
 *
 * ## What it never changes
 *
 * The signed run and its contents. `extensibilityRoute` stays the engine's recommendation everywhere it is *shown* as
 * one (Analyze, the audit pack, the board deck); this module answers only where the project is *built*.
 *
 * Pure: no React, no Firestore, no Node built-ins — client components, hooks and server routes import it alike.
 */

import { IN_APP_ROUTE, SIDE_BY_SIDE_ROUTE } from './sap-naming';

/** The two decided targets that name a code route. */
export type DecidedBuildTarget = 'rap' | 'cap';

/** What the answer is read from — a project document, a hydrated project or the Admin SDK's raw data. */
export interface BuildRouteSubject {
  extensibilityRoute?: unknown;
  targetArchitecture?: unknown;
  approvedByArchitect?: unknown;
}

export interface BuildRoute {
  /** The route string the project builds on: the decided target's, or the engine's as stored (`null` when none). */
  route: string | null;
  /** Where it came from. */
  source: 'decision' | 'engine';
  /** The decided target that set it, or `null` when the engine's route stands. */
  decided: DecidedBuildTarget | null;
}

const ROUTE_OF_TARGET: Readonly<Record<DecidedBuildTarget, string>> = Object.freeze({
  rap: IN_APP_ROUTE,
  cap: SIDE_BY_SIDE_ROUTE,
});

/** The decided target on record, when it names a code route: `rap` or `cap` with a standing sign-off. */
export function decidedBuildTarget(project: BuildRouteSubject | null | undefined): DecidedBuildTarget | null {
  if (!project || project.approvedByArchitect !== true) return null;
  const target = project.targetArchitecture;
  return target === 'rap' || target === 'cap' ? target : null;
}

/** Which route this project builds on — see the header for the rule. */
export function buildRouteOf(project: BuildRouteSubject | null | undefined): BuildRoute {
  const decided = decidedBuildTarget(project);
  if (decided) return { route: ROUTE_OF_TARGET[decided], source: 'decision', decided };
  const engine = project?.extensibilityRoute;
  return { route: typeof engine === 'string' && engine ? engine : null, source: 'engine', decided: null };
}

/** The route string alone — what the callers' own predicates (`includes('ABAP Cloud')`, `isSideBySideRoute`) read. */
export function buildRouteString(project: BuildRouteSubject | null | undefined): string | null {
  return buildRouteOf(project).route;
}
