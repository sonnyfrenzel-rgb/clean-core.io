/**
 * UX-189 (e109169217f5) — the custom code analysis page promised that the tool decouples the system and prevents
 * upgrade blockages. It reads source and recommends; it changes nothing in a system.
 * UX-190 (04d04594dae4) — steps 3 and 6 of the first-run guide packed signature, model behaviour, source size, gaps and
 * every tool into one paragraph. Each step now leads with action and result; background is in labelled hints.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

test.describe('UX-189 · the analysis page claims what the tool does', () => {
  const s = read('app/(app)/abap-custom-code-analysis/page.tsx');

  test('no promise of a performed decoupling or a prevented upgrade problem', () => {
    expect(s).not.toMatch(/decoupling the system/i);
    expect(s).not.toMatch(/preventing upgrade/i);
    expect(s).not.toMatch(/isolates modifications/i);
    expect(s).not.toMatch(/router decides whether/i);
    // QA d13b749a20c9: the lead paragraph promised the same.
    expect(s).not.toMatch(/Decouple legacy systems|upgrade-safe/i);
    expect(s).toContain('identified deterministically');
    expect(s).toContain('potential upgrade blockers');
  });
});

test.describe('UX-190 · first-run steps lead with action and result', () => {
  const s = read('app/(app)/first-run/page.tsx');

  /** The `detail` string of the step whose `n` is given. */
  function detailOf(n: number): string {
    const at = s.indexOf(`n: ${n},`);
    expect(at).toBeGreaterThan(-1);
    const m = /detail:\s*'((?:[^'\\]|\\.)*)'/.exec(s.slice(at));
    expect(m).not.toBeNull();
    return m![1];
  }

  test('steps 3 and 6 keep the action paragraph short', () => {
    expect(detailOf(3).length).toBeLessThanOrEqual(160);
    expect(detailOf(6).length).toBeLessThanOrEqual(260);
  });

  test('the background moved into labelled hints, nothing dropped', () => {
    expect(s).toContain('data-step-facts');
    for (const label of ['The signature', 'The example', 'Honest gaps', 'Transformation', 'Documentation', 'Testing', 'Economics', 'Delivery']) {
      expect(s).toContain(`label: '${label}'`);
    }
    expect(s).toContain('marked Not determined, never guessed');
    expect(s).toContain('never in your system');
    expect(s).toContain('ABAP Unit result from your own SAP system');
  });
});
