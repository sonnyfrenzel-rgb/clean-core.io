import { test, expect } from '@playwright/test';
import { evidenceDigest } from '../lib/run-evidence-digest';
import { deriveDecisionDraft, type DecisionDraftFacts } from '../lib/decision-draft';

/**
 * Owner decision 03.12.2026: a need that was "not determined" when the decision was recorded — the process not
 * reconstructed yet, or no business answer confirmed — does not make the decision out of date once the process is
 * reconstructed or the need is first stated. Only a real change after recording does: a confirmed need revision that
 * moves, or anything else the record binds. Server-free, over the one derivation every route reads
 * (`deriveDecisionDraft`, `lib/decision-draft.ts`).
 */
const DIGEST = evidenceDigest({ evidence: { findings: [] }, analysis: { cleanCoreScore: 40 } });
const OTHER = evidenceDigest({ evidence: { findings: [{ id: 'x' }] }, analysis: { cleanCoreScore: 41 } });
const AT = '2026-12-03T10:00:00.000Z';

const facts = (over: Partial<DecisionDraftFacts> = {}): DecisionDraftFacts => ({
  runId: 'run-1',
  evidenceDigest: DIGEST,
  runSignedAt: '2026-12-01T08:00:00.000Z',
  contract: null,
  signedOffArchitecture: 'retire',
  signOff: { by: 'owner@example.invalid', at: AT, reason: 'Nobody runs it.', notCurrent: null },
  need: { revision: null, confirmedDrops: 0, undecided: null },
  handedOver: false,
  stored: undefined,
  now: AT,
  ...over,
});

/** The record as `confirm-decision` stores it, on the facts it was derived from. */
function confirmedOn(f: DecisionDraftFacts) {
  const { draft } = deriveDecisionDraft(f);
  return { ...draft, status: 'confirmed', confirmation: { account: 'owner@example.invalid', at: AT } };
}

test.describe('a need that was not determined when the decision was recorded', () => {
  test('recorded before the process was reconstructed: the reconstruction, open answers or a first need revision leave it current', () => {
    const stored = confirmedOn(facts());
    expect(stored.bindings.find((b) => b.key === 'need')?.revision).toBeNull();
    for (const need of [
      { revision: null, confirmedDrops: 0, undecided: 4, open: { rules: 3, decisions: 1 } },
      { revision: null, confirmedDrops: 0, undecided: 0 },
      { revision: 2, confirmedDrops: 0, undecided: 0 },
    ]) {
      const answer = deriveDecisionDraft(facts({ need, stored, now: '2026-12-04T09:00:00.000Z' }));
      expect(answer.unchanged, JSON.stringify(need)).toBe(true);
      expect(answer.outdated, JSON.stringify(need)).toEqual([]);
    }
  });

  test('recorded with the process reconstructed and answers still open: answers given since leave it current', () => {
    const stored = confirmedOn(facts({ need: { revision: null, confirmedDrops: 0, undecided: 5, open: { rules: 4, decisions: 1 } } }));
    const answer = deriveDecisionDraft(facts({ need: { revision: 1, confirmedDrops: 0, undecided: 1, open: { rules: 1, decisions: 0 } }, stored }));
    expect(answer).toMatchObject({ unchanged: true, outdated: [] });
  });

  test('the tolerance is the need\'s only: a new run with an undetermined need is still out of date', () => {
    const stored = confirmedOn(facts());
    const answer = deriveDecisionDraft(facts({ runId: 'run-2', evidenceDigest: OTHER, need: { revision: 2, confirmedDrops: 0, undecided: 0 }, stored }));
    expect(answer.unchanged).toBe(false);
    expect(answer.outdated).toEqual(['evidence']);
  });
});

test('a need the record did bind: a change of it is a real change, and the record is out of date', () => {
  const stored = confirmedOn(facts({ need: { revision: 2, confirmedDrops: 0, undecided: 0 } }));
  expect(stored.bindings.find((b) => b.key === 'need')?.revision).toBe('need/r2');
  // The same revision: current.
  expect(deriveDecisionDraft(facts({ need: { revision: 2, confirmedDrops: 0, undecided: 0 }, stored }))).toMatchObject({ unchanged: true, outdated: [] });
  // A newer one, or none any more: out of date.
  for (const need of [
    { revision: 3, confirmedDrops: 0, undecided: 0 },
    { revision: null, confirmedDrops: 0, undecided: null },
  ]) {
    const answer = deriveDecisionDraft(facts({ need, stored }));
    expect(answer.unchanged, JSON.stringify(need)).toBe(false);
    expect(answer.outdated, JSON.stringify(need)).toEqual(['evidence']);
  }
});
