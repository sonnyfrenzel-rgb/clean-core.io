import { test, expect } from '@playwright/test';
import { guardCaseAnswer, type CaseFact } from '../lib/case-answer';

/**
 * Findings of the QA full review of release v3.5.8 (a715901aafed), server-free.
 */

test.describe('a refusal is a refusal only when it states nothing else (48309f783b20)', () => {
  const facts: CaseFact[] = [
    { id: 'a', kind: 'element', title: 'Show the report', detail: 'WRITE / gv_title', anchor: 'L2' },
  ];

  test('a reason given inside the refusal is read as a claim of its own', () => {
    for (const text of [
      'The evidence does not answer this because the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
      'The evidence does not answer this, since the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
      'The evidence does not answer this, the program calls Z_OTHER_MODULE [L2]. It displays the report [L2].',
    ]) {
      const g = guardCaseAnswer(text, facts);
      expect(g.sentences[0].verdict, text).toBe('unsupported');
      expect(g.sentences[0].missing, text).toContain('Z_OTHER_MODULE');
      expect(g.outcome).toBe('shown');
      if (g.outcome === 'shown') expect(g.text, text).not.toContain('Z_OTHER_MODULE');
    }
  });

  test('a reason without a name of the code is read as a claim too, and dropped without an anchor', () => {
    const g = guardCaseAnswer('The evidence does not answer this because it deletes every customer record. It displays the report [L2].', facts);
    expect(g.sentences[0].verdict).toBe('unanchored');
    expect(g.outcome).toBe('shown');
    if (g.outcome === 'shown') expect(g.text).not.toContain('customer record');
  });

  test('a refusal that names what its anchor holds, or nothing at all, stays a decline or an anchored claim', () => {
    const plain = guardCaseAnswer('The facts do not say who calls the report [L2].', facts);
    expect(plain.sentences[0].verdict).toBe('declined');
    const named = guardCaseAnswer('The evidence does not say when GV_TITLE is filled [L2].', facts);
    expect(named.sentences[0].verdict).toBe('anchored');
  });
});
