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

test('QA 1a7d3bf25cfe: the knowledge FAQ, the dated summary and the Analyze ending say the same, once', () => {
  // 8c268538a79f, 996b24d624be: both FAQ copies and the release summary read the shared phrases (lib/decide-copy.ts).
  for (const file of ['app/(app)/knowledge/page.tsx', 'components/KnowledgeClient.tsx', 'lib/release-summary.ts']) {
    const src = read(file);
    expect(src, file).not.toMatch(/with the options priced as a simulation/);
    expect(src, file).toContain('${DECIDE_COST_BASIS}');
    expect(src, file).toContain('${DECIDE_BUILDS_NOTHING}');
    expect(src, file).toMatch(/For a rebuild, when you choose to write the design, Design, Transformation and Testing carry/);
  }
  // 04a7e509d249: a Rebuild recorded with "Record only", or with the design step off, drafts nothing.
  expect(MESSAGES['abiz.redesignHappens']).not.toContain('and Design then drafts');
  expect(MESSAGES['abiz.redesignHappens']).toContain('when you choose to write the design, Design drafts');
});

test('QA 2dc879a2c170: every description of the drafts names their condition — a rebuild, and the design written', () => {
  // e433b8cb6051: the FAQ of How it works ties the drafts to a rebuild and says the other three build nothing.
  const howItWorks = read('app/(app)/how-it-works/page.tsx');
  expect(howItWorks).toContain('for a rebuild when you choose to write the design, Design, Transformation and Testing carry');
  expect(howItWorks).toContain('retire builds nothing');
  // 9af056402601, 100b5d9dc284: the landing FAQ, the landing section and the dated summary name the design step.
  for (const file of ['lib/landing-faq.ts', 'app/page.tsx', 'app/(app)/clean-core-explained/page.tsx', 'lib/release-summary.ts', 'app/(app)/knowledge/page.tsx', 'components/KnowledgeClient.tsx']) {
    const src = read(file);
    expect(src, file).not.toMatch(/For a rebuild, a model then drafts|for a rebuild, a model then drafts|For a rebuild, Design, Transformation and Testing carry/);
  }
  // e4a2f1170a05: Management's cost facet says the basis the cost line was computed on.
  const management = read('components/analyze/AnalyzeManagement.tsx');
  expect(management).toContain("${costLine.basis === 'stored' ? 'your Economics figures' : 'typical assumptions'}");
  expect(management).not.toMatch(/\[focus\.option\]\}, typical assumptions/);
});
