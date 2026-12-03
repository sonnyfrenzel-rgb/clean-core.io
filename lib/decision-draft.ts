/**
 * The decision draft of one project, as the workspace card reads it — roadmap
 * 8.4, the second half.
 *
 * `lib/project-decision-build.ts` derives a draft from its inputs; this file
 * decides *which* inputs a project has and *which revision* the draft is. Pure,
 * so that the revision rule below can be tested without a server, and kept out
 * of the client bundle all the same: it reaches the architecture contract, and
 * `GET /api/projects/{id}/decision` is the only caller.
 *
 * ## The revision rule
 *
 * The mockup's sentence is *"A later change is a new revision, not an edit."*
 * So the draft is derived twice when a decision is already on record: once
 * under the stored revision number and drafting time, and compared by
 * fingerprint. Equal means nothing moved and the stored record *is* the
 * current decision. Different means the evidence, the contract, the need or
 * the option moved since — and the draft becomes the next revision, drafted
 * now. A withdrawn decision is never re-confirmed under its old number either:
 * a confirmation after a withdrawal is a new act and gets a new revision.
 *
 * ## What the workspace binds, and what it leaves *not determined*
 *
 *   - **option** — the target architecture as `approve-architecture` signed it
 *     off (roadmap 0.7, bound to its run since 8.8). Nothing else in the
 *     product records a chosen option; a recommendation nobody signed off is
 *     not one, so it is not read.
 *   - **cost** — not bound into the fingerprint. The option comparison of
 *     7.4 is stored with the project since 03.10.2026
 *     (`lib/economics-record.ts`); a confirmation records the revision it was
 *     priced on beside the record (`costBasis`, ADR-092, `lib/decision-cost.ts`),
 *     outside the fingerprint, so that a cost change outdates a confirmed
 *     decision only when a different option is now the cheapest — never on
 *     every save in Economics, as a fingerprinted binding would.
 *   - **need** — the newest confirmed need revision (roadmap 3.5), counted
 *     against the subjects of the reconstructed process by the route.
 *   - **contract** — the architecture contract of the run; for an option that
 *     generates nothing (Retire) there is none, and the binding names the
 *     sign-off the decision rests on instead (G4-F1, `noContractBasis()`).
 */

import type { ArchitectureContract } from './architecture-contract';
import type { OptionKind } from './cost-assumptions';
import type { EconomicsRecord } from './economics-record';
import {
  costBasisOf,
  decisionCostCheck,
  outdatedReasons,
  readCostBasis,
  type DecisionCostBasis,
  type DecisionCostCheck,
  type OutdatedReason,
} from './decision-cost';
import { buildProjectDecision, type NeedOpenParts, type SignOffBasis } from './project-decision-build';
import { FINGERPRINTED_PLATFORM_SHORT as FORMER_SHORT } from './sap-naming';
import {
  normaliseProjectDecision,
  type DecisionConfirmation,
  type DecisionStatus,
  type ProjectDecision,
} from './project-decision';

/** The architecture codes `approve-architecture` accepts, with the words a reader sees. */
export const ARCHITECTURE_OPTION: Readonly<Record<string, { label: string; kind: OptionKind }>> = Object.freeze({
  rap: { label: 'In-App ABAP Cloud (RAP)', kind: 'rebuild' },
  // Fingerprinted bytes (roadmap 3.0.15): the label enters the decision's
  // summary and option binding, which are hashed. Shown through `sapNamesForDisplay()`.
  cap: { label: `Side-by-Side ${FORMER_SHORT} (CAP)`, kind: 'rebuild' },
  integration: { label: 'SAP Integration Suite', kind: 'rebuild' },
  event: { label: 'SAP Event Mesh', kind: 'rebuild' },
  retire: { label: 'Retire / Decommission', kind: 'retire' },
  // ADR-079: chosen in the Management view directly; both build nothing. Added,
  // never renamed — the labels above are fingerprinted bytes of stored decisions.
  keep: { label: 'Keep', kind: 'keep' },
  standard: { label: 'Move to SAP standard', kind: 'standard' },
  // Roadmap 3.0.19: rebuilt with SAP's key-user tools, configured in the system, no code generated.
  // Its own cost kind since the owner decision of 19.10.2026 (`OPTION_KINDS`), beside an unchanged Rebuild.
  keyuser: { label: 'Key-user extensibility (configured, no code)', kind: 'keyuser' },
});

export interface DecisionDraftFacts {
  /** The project's active run and `evidenceDigest()` of it; `null` when there is none or it cannot be read. */
  runId: string | null;
  evidenceDigest: string | null;
  runSignedAt: string | null;
  contract: ArchitectureContract | null;
  /** `targetArchitecture` — only when `approvedByArchitect` is true. */
  signedOffArchitecture: string | null;
  /**
   * The sign-off itself — who, when, why, and whether it is still current
   * (`lib/decision-facts.ts`). An option that generates nothing has no
   * contract and rests on this instead (G4-F1). `null` when nothing is signed off.
   */
  signOff: SignOffBasis | null;
  need: { revision: number | null; confirmedDrops: number; undecided: number | null; open?: NeedOpenParts | null };
  /** An audit pack has been exported for this project (roadmap 8.5). */
  handedOver: boolean;
  /** The decision record on the project, raw — normalised here, never trusted. */
  stored: unknown;
  /**
   * ADR-092 — the Economics record of the project as the server read it
   * (`null`: none stored). Absent when the caller did not read it; then no cost
   * check is made and nothing is said about costs.
   */
  economics?: EconomicsRecord | null;
  /** Server clock, ISO 8601. */
  now: string;
}

/** A stored decision as the card reads it: the normalised record plus the server's status and confirmation. */
export type StoredDecision = ProjectDecision & {
  status: DecisionStatus;
  confirmation: DecisionConfirmation | null;
  /** ADR-092 — the cost revision the confirmation was priced on; `null` when none is recorded (before 3.0.10, or never confirmed). */
  costBasis: DecisionCostBasis | null;
};

export interface DecisionDraftAnswer {
  /** The decision the evidence gives today — what a confirmation would bind. */
  draft: ProjectDecision;
  /** The record on the project, or `null` when there is none or it cannot be read back. */
  stored: StoredDecision | null;
  /** True when the stored record is exactly the draft: nothing moved since it was written. */
  unchanged: boolean;
  /** ADR-092 — the cost basis Economics gives now, what a confirmation records; `null` when it was not read. */
  costNow: DecisionCostBasis | null;
  /** ADR-092 — a confirmed record's cost revision against today's; `null` when nothing is confirmed or costs were not read. */
  cost: DecisionCostCheck | null;
  /** ADR-085 + ADR-092 — why the confirmed record is out of date; empty when it is not. */
  outdated: OutdatedReason[];
}

const STATUSES: readonly DecisionStatus[] = ['draft', 'confirmed', 'withdrawn', 'superseded'];

function readConfirmation(value: unknown): DecisionConfirmation | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.account !== 'string' || typeof v.at !== 'string' || typeof v.selfDeclaration !== 'string') return null;
  return { account: v.account, at: v.at, selfDeclaration: v.selfDeclaration };
}

/**
 * The stored record, read back the way `confirm-decision` reads it: normalised,
 * fingerprint recomputed. `status` and `confirmation` are the two fields the
 * normaliser drops on purpose (they are the server's), so they are re-attached
 * here from the document — which only the commands route writes.
 */
export function readStoredDecision(raw: unknown): StoredDecision | null {
  if (raw === undefined || raw === null) return null;
  const read = normaliseProjectDecision(raw);
  if (!read.ok) return null;
  const doc = raw as Record<string, unknown>;
  const status = STATUSES.includes(doc.status as DecisionStatus) ? (doc.status as DecisionStatus) : 'draft';
  return { ...read.decision, status, confirmation: readConfirmation(doc.confirmation), costBasis: readCostBasis(doc.costBasis) };
}

/** The one sentence a decision without a hand-written summary carries. Derived, like everything else in it. */
export function decisionSummary(signedOffArchitecture: string | null): string {
  const option = signedOffArchitecture ? ARCHITECTURE_OPTION[signedOffArchitecture] : undefined;
  if (!option) {
    return 'No target architecture is signed off yet, so this decision picks nothing.';
  }
  if (option.kind === 'keep') return 'Keep this object as it is, as the account chose.';
  if (option.kind === 'standard') return 'Move this object to SAP standard, as the account chose.';
  return option.kind === 'retire'
    ? 'Retire this object, as the signed-off target architecture says.'
    : `Build this object as ${option.label}, as the signed-off target architecture says.`;
}

function draftAt(facts: DecisionDraftFacts, revision: number, draftedAt: string): ProjectDecision {
  const option = facts.signedOffArchitecture ? ARCHITECTURE_OPTION[facts.signedOffArchitecture] : undefined;
  return buildProjectDecision({
    decisionId: 'DEC-1',
    revision,
    summary: decisionSummary(facts.signedOffArchitecture),
    runId: facts.runId,
    evidenceDigest: facts.evidenceDigest,
    contract: facts.contract,
    // Binding a revision of 7.4's stored comparison into a decision is not
    // built, so no cost revision is bound — see the header.
    assumptions: null,
    comparison: null,
    chosenOptionId: option ? `${facts.signedOffArchitecture} · ${option.label}` : null,
    chosenOptionKind: option ? option.kind : null,
    need: facts.need,
    handedOver: facts.handedOver,
    signOff: facts.signOff,
    timeline: {
      runSignedAt: facts.runSignedAt,
      draftedAt,
    },
  });
}

/** The draft of this project and the record it would replace — see "The revision rule" in the header. */
export function deriveDecisionDraft(facts: DecisionDraftFacts): DecisionDraftAnswer {
  const stored = readStoredDecision(facts.stored);
  const costNow = facts.economics === undefined ? null : costBasisOf(facts.economics);
  if (!stored) return { draft: draftAt(facts, 1, facts.now), stored: null, unchanged: false, costNow, cost: null, outdated: [] };

  // ADR-092: only a confirmed record was priced on anything.
  const confirmed = stored.status === 'confirmed';
  const cost = confirmed && costNow ? decisionCostCheck(stored.costBasis, costNow) : null;
  const draftedAt = stored.timeline.find((e) => e.kind === 'decision-drafted')?.at ?? facts.now;
  const same = sameOrTolerated(facts, stored, draftedAt);
  if (same.fingerprint === stored.fingerprint && stored.status !== 'withdrawn') {
    return { draft: same, stored, unchanged: true, costNow, cost, outdated: outdatedReasons({ confirmed, unchanged: true, cost }) };
  }
  return {
    draft: draftAt(facts, stored.revision + 1, facts.now),
    stored,
    unchanged: false,
    costNow,
    cost,
    outdated: outdatedReasons({ confirmed, unchanged: false, cost }),
  };
}

/**
 * The need as a record bound it when it was "not determined" (owner decision 03.12.2026): no confirmed need revision,
 * and the count of open rules and decision points when there was one. `null` when the record bound a confirmed need
 * revision — then any other revision is a real change.
 */
function undeterminedNeedOf(stored: ProjectDecision): DecisionDraftFacts['need'] | null {
  const binding = stored.bindings.find((b) => b.key === 'need');
  if (!binding || binding.revision !== null) return null;
  const condition = stored.conditions.find((c) => c.id === 'need:undecided');
  const m = condition ? /^undecided:(\d+)(?:;rules:(\d+);decisions:(\d+))?$/.exec(condition.evidence ?? '') : null;
  if (condition && !m) return null;
  return {
    revision: null,
    confirmedDrops: 0,
    undecided: m ? Number(m[1]) : null,
    open: m && m[2] !== undefined ? { rules: Number(m[2]), decisions: Number(m[3]) } : null,
  };
}

/**
 * The draft as it stands now, compared with the record. A need that was "not determined" when the record was written
 * — the process not reconstructed yet, or no business answer confirmed — is no reason to call the record out of date
 * once the process is reconstructed or the need first stated (owner decision 03.12.2026): the draft is compared with
 * the need the record bound, and everything else as it stands. Only a change of a need the record did bind, or of
 * anything else it binds, makes it different.
 */
function sameOrTolerated(facts: DecisionDraftFacts, stored: ProjectDecision, draftedAt: string): ProjectDecision {
  const same = draftAt(facts, stored.revision, draftedAt);
  if (same.fingerprint === stored.fingerprint) return same;
  const bound = undeterminedNeedOf(stored);
  if (!bound) return same;
  const tolerated = draftAt({ ...facts, need: bound }, stored.revision, draftedAt);
  return tolerated.fingerprint === stored.fingerprint ? tolerated : same;
}

