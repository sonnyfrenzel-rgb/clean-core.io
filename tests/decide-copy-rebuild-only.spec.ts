import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { ANALYZE_BUSINESS_MESSAGES as MESSAGES } from '../lib/messages/analyze-business';
import { CAPABILITIES } from '../lib/clean-core-capabilities';

/**
 * QA review of 2df446911113 (4ddd08e2cd52, f56c5a767f03, fbb355049b66, 83b0b52792a9): only a Rebuild asks the
 * business questions and leads to a model's drafts; keep, move to SAP standard or retire builds nothing, and a
 * choice that departs from the indication asks for a reason (`reasonRequired`, lib/decide.ts). The options are
 * priced on the reader's own Economics figures where they price all four, otherwise as a simulation. No public
 * sentence says otherwise. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\s+/g, ' ');

test('the Analyze ending ties the rule questions to a rebuild, short and long', () => {
  expect(MESSAGES['abiz.redesignShort']).toMatch(/For a rebuild, each business rule is kept, changed or dropped/);
  expect(MESSAGES['abiz.redesignShort']).not.toMatch(/^Decide in one go: the options priced, each business rule/);
  expect(MESSAGES['abiz.redesignHappens']).toMatch(/For a rebuild it asks/);
});

test('the capability summary names when the costs are simulated and when the questions are asked', () => {
  const decide = CAPABILITIES.find((c) => c.stage === 'Re-design');
  expect(decide).toBeTruthy();
  expect(decide!.effort).not.toContain('priced as a simulation, the business questions');
  expect(decide!.effort).toContain('on your own Economics figures where they price all four, otherwise as a simulation');
  expect(decide!.effort).toContain('the business questions for a rebuild');
});

test('no public page says a model drafts design and code after every decision', () => {
  for (const file of ['app/(app)/clean-core-explained/page.tsx', 'lib/landing-faq.ts', 'app/page.tsx', 'app/llms.txt/route.ts']) {
    const src = read(file);
    expect(src, file).not.toMatch(/From there a model drafts/);
    expect(src, file).not.toMatch(/records the decision; a model then drafts/);
    expect(src, file).not.toMatch(/From that evidence it drafts the target design/);
  }
  expect(read('app/(app)/clean-core-explained/page.tsx')).toContain('retire builds nothing');
  expect(read('lib/landing-faq.ts')).toContain('retire builds nothing');
});
