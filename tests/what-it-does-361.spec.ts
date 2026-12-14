import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { readProcess, readRules } from '../lib/first-look';
import { aroundTheMap, decidingSentenceOf, everySentence, type AroundTheMapText } from '../lib/around-the-map';
import { processStory, type ProcessStory, type StoryStep } from '../lib/process-story';
import { inShortSentencesOf } from '../lib/project-in-short';
import { STARTER_EXAMPLES } from '../lib/starter-examples';
import { APP_VERSION } from '../lib/version';
import { businessJargon } from '../lib/program-summary-text';

/**
 * "What this program does" says what the program is for before its side effects (owner, 14.12.2026). For the starter
 * example Z_MM_PO_APPROVAL — an emergency purchase approval of 552 lines — the block read "Creates purchase orders and
 * starts workflows in SAP. The result is a list on screen.": what it touches, not what it decides. Where the story
 * has a step that decides after business checks, the first sentence now says that, in the story's own step names and
 * on the lines those steps stand on (`decidingSentenceOf`, `lib/around-the-map.ts`). Server-free.
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const PO_FILE = 'Z_MM_PO_APPROVAL.abap';
const ENGINE = APP_VERSION.replace(/^v/, '');

function readingOf(source: string): { text: AroundTheMapText; story: ProcessStory } {
  const proc = readProcess(source);
  const text = aroundTheMap({
    source,
    skeleton: proc.skeleton,
    ruleSet: readRules(source, proc, ENGINE),
    processFacts: proc.facts,
    engineVersion: ENGINE,
    narrative: null,
  });
  return { text, story: processStory(proc.skeleton, source, null, ENGINE) };
}

const step = (text: string, anchor: string | null): StoryStep => ({ text, within: null, checks: [], stops: [], anchor, nodeId: text });
const storyOf = (...steps: StoryStep[]): ProcessStory => ({ steps, proposedNames: false });

test.describe('Z_MM_PO_APPROVAL: the first sentence says what it decides and what it checks', () => {
  test('approval first, after its checks — the side effects follow, shorter', () => {
    const source = read(`public/starter-examples/${PO_FILE}`);
    const { text } = readingOf(source);
    const [first, second] = text.does.sentences;
    expect(text.does.by).toBe('engine');
    expect(first.text).toBe('Decides the approval after checking the requisition, the vendor and the price.');
    expect(second.text).toBe('Creates purchase orders and starts workflows in SAP.');
    // The range the deciding steps stand on: CHECK_REQUISITION (L44) to DECIDE_APPROVAL (L53) in START-OF-SELECTION.
    expect(first.anchor).toBe('L44-53');
    const lines = source.split('\n');
    expect(lines[43]).toMatch(/PERFORM check_requisition\./);
    expect(lines[47]).toMatch(/PERFORM check_vendor\./);
    expect(lines[50]).toMatch(/PERFORM check_price\./);
    expect(lines[52]).toMatch(/PERFORM decide_approval\./);
    expect(businessJargon(first.text)).toEqual([]);
    // The before text no longer leads.
    expect(first.text).not.toMatch(/^Creates purchase orders/);
    expect(text.does.sentences.map((s) => s.text)).not.toContain('The result is a list on screen.');
  });

  test('the home card stores the same sentences as the Business page (`inShortSentencesOf`)', () => {
    const source = read(`public/starter-examples/${PO_FILE}`);
    const { text } = readingOf(source);
    expect(inShortSentencesOf(source, ENGINE)).toEqual(text.does.sentences);
  });
});

test.describe('every shipped example: the deciding sentence claims only what its story says', () => {
  for (const example of STARTER_EXAMPLES) {
    test(`${example.file}`, () => {
      const source = read(`public/starter-examples/${example.file}`);
      const { text, story } = readingOf(source);
      const deciding = decidingSentenceOf(story);
      // Only the PO approval has a deciding step after two business checks among the shipped examples; the others
      // keep the text they had (before/after table of the 3.6.1 change).
      if (example.file !== PO_FILE) {
        expect(deciding, example.file).toBeNull();
        return;
      }
      expect(deciding).not.toBeNull();
      expect(text.does.sentences[0]).toEqual(deciding);
      // Every word it names is a step name of "How it runs".
      const said = text.runs.flatMap((r) => r.steps.map((s) => s.step.text.toLowerCase())).join(' ');
      for (const noun of ['approval', 'requisition', 'vendor', 'price']) expect(said, noun).toContain(noun);
      // Every sentence still has its line (held for all blocks in analyze-around-the-map.spec.ts too).
      const max = source.split('\n').length;
      for (const s of everySentence(text)) {
        const m = /^L(\d+)(?:-(\d+))?$/.exec(s.anchor);
        expect(m, s.text).not.toBeNull();
        expect(Number(m![2] ?? m![1])).toBeLessThanOrEqual(max);
      }
    });
  }
});

test.describe('decidingSentenceOf — when it speaks and when it stays silent', () => {
  test('a decision after two business checks, merged steps split at "then"', () => {
    const s = decidingSentenceOf(storyOf(step('Check authority', 'L10'), step('Check order', 'L11'), step('Read stock, then check stock', 'L12'), step('Decide release', 'L14')));
    expect(s).toEqual({ text: 'Decides the release after checking the order and the stock.', anchor: 'L11-14' });
  });

  test('a check of the run itself (authority, inputs, a file) is not a business check', () => {
    expect(decidingSentenceOf(storyOf(step('Check authority', 'L10'), step('Check input', 'L11'), step('Check order', 'L12'), step('Decide release', 'L14')))).toBeNull();
  });

  test('silent without a deciding step, with fewer than two checks, or without lines', () => {
    expect(decidingSentenceOf(storyOf(step('Check order', 'L11'), step('Check stock', 'L12'), step('Post goods issue', 'L14')))).toBeNull();
    expect(decidingSentenceOf(storyOf(step('Check order', 'L11'), step('Decide release', 'L14')))).toBeNull();
    expect(decidingSentenceOf(storyOf(step('Check order', null), step('Check stock', null), step('Decide release', null)))).toBeNull();
    expect(decidingSentenceOf(null)).toBeNull();
  });

  test('at most three checks are named; the rest stand in "How it runs"', () => {
    const s = decidingSentenceOf(storyOf(step('Check a', 'L1'), step('Check b', 'L2'), step('Check c', 'L3'), step('Check d', 'L4'), step('Decide payment', 'L5')));
    expect(s?.text).toBe('Decides the payment after checking the a, the b and the c.');
    expect(s?.anchor).toBe('L1-5');
  });
});
