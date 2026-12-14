import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { readProcess, readRules } from '../lib/first-look';
import { aroundTheMap, everySentence, type AroundTheMapText } from '../lib/around-the-map';
import { whatItDoesLead } from '../lib/what-it-does-lead';
import { plainLabels } from '../lib/abap/plain-language';
import { processStory, type ProcessStory, type StoryStep } from '../lib/process-story';
import { inShortSentencesOf } from '../lib/project-in-short';
import { programSummaryFactsOf } from '../lib/program-summary-facts';
import { businessJargon } from '../lib/program-summary-text';
import { STARTER_EXAMPLES } from '../lib/starter-examples';
import { APP_VERSION } from '../lib/version';

/**
 * "What this program does" says what the program is for before what it touches (owner, 14.12.2026: "the reader must
 * understand at once what the ABAP program is about"). The lead comes from the map's own step names and the object
 * words the summary already says (`whatItDoesLead`, `lib/what-it-does-lead.ts`), each sentence on the lines of the
 * steps it names. Server-free.
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const ENGINE = APP_VERSION.replace(/^v/, '');

function textOf(source: string, engineVersion = ENGINE): AroundTheMapText {
  const proc = readProcess(source);
  return aroundTheMap({ source, skeleton: proc.skeleton, ruleSet: readRules(source, proc, engineVersion), processFacts: proc.facts, engineVersion, narrative: null });
}

/**
 * Before → after, the whole block, for every shipped example (the demo is Z_MM_PO_APPROVAL). Before is the text
 * v3.6.0 showed.
 */
const EXPECTED: Record<string, { before: string; after: string }> = {
  'Z_MATERIAL_STOCK_CALC.txt': {
    before: 'A read-only report on materials, material plant data and storage location stock. [L39] The result is a list on screen. [L82]',
    after: 'Calculates valuations of materials, material plant data and storage location stock. [L31-32] The result is a list on screen. [L82]',
  },
  'Z_INVOICE_EXTRACTOR.txt': {
    before: 'A read-only report on billing documents and billing document items. [L38] The result is a list on screen; it can also write a file on the application server. [L68]',
    after: 'Exports billing documents and billing document items to the application server. [L31-32] A user starts it from a selection screen with 3 inputs, or it runs as a background job. [L25]',
  },
  'Z_SALES_ORDER_CREATOR.txt': {
    before: 'Creates sales orders in SAP. [L71] The result is a list on screen. [L67]',
    after: 'Creates sales orders in SAP. [L71] The result is a list on screen. [L67]',
  },
  'Z_SD_DELIVERY_PRIORITY.abap': {
    before: 'A read-only report on sales orders and 1 more table. [L55] The result is a list on screen. [L127]',
    after: 'Collects totals of the sales orders. [L95] The result is a list on screen. [L127]',
  },
  'Z_MM_PO_APPROVAL.abap': {
    before: 'Creates purchase orders and starts workflows in SAP. [L475] The result is a list on screen. [L542]',
    after:
      'Decides the approval of a purchase requisition after checking it, the vendor and the price. [L44-53] It asks the department head or the manager for approval; if approved, it creates a purchase order. [L326-337]',
  },
  'Z_SD_FREIGHT_RATE_CHECK.abap': {
    before: 'Records entries in a custom table in SAP. [L366] The result is a list on screen. [L384]',
    after: 'Checks the deliveries: it calculates the expected charge, requests the carrier quote and rates the deviation. [L137-144] Records entries in a custom table in SAP. [L366]',
  },
  'ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap': {
    before: "Changes sales orders in SAP. [L476] The result is a list on screen; it can also save it as a file on the user's PC and send it by mail. [L628]",
    after: 'Calculates risk scores and decides actions for each sales order. [L169-172] Changes sales orders in SAP. [L476]',
  },
};

const said = (text: AroundTheMapText) => text.does.sentences.map((s) => `${s.text} [${s.anchor}]`).join(' ');

test.describe('every shipped example: the first sentence says what the program is for', () => {
  test('the list of examples is the list this spec pins', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(STARTER_EXAMPLES.map((e) => e.file).sort());
  });

  for (const example of STARTER_EXAMPLES) {
    test(`${example.file}: after, in the 40 words, without jargon, every line inside the source`, () => {
      const source = read(`public/starter-examples/${example.file}`);
      const text = textOf(source);
      expect(text.does.by).toBe('engine');
      expect(said(text)).toBe(EXPECTED[example.file].after);
      expect(text.does.sentences.reduce((n, s) => n + s.text.split(/\s+/).length, 0)).toBeLessThanOrEqual(40);
      for (const s of text.does.sentences) expect(businessJargon(s.text), s.text).toEqual([]);
      const max = source.split('\n').length;
      for (const s of everySentence(text)) {
        const m = /^L(\d+)(?:-(\d+))?$/.exec(s.anchor);
        expect(m, s.text).not.toBeNull();
        expect(Number(m![2] ?? m![1])).toBeLessThanOrEqual(max);
      }
      // The home card stores the same sentences for a new run.
      expect(inShortSentencesOf(source, ENGINE)).toEqual(text.does.sentences);
    });
  }
});

test.describe('Z_MM_PO_APPROVAL: every clause stands on the lines that show it', () => {
  const source = read('public/starter-examples/Z_MM_PO_APPROVAL.abap');
  const lines = source.split('\n');
  const at = (n: number) => lines[n - 1];

  test('the checks and the decision: CHECK_REQUISITION, CHECK_VENDOR, CHECK_PRICE, DECIDE_APPROVAL in START-OF-SELECTION', () => {
    expect(at(44)).toMatch(/PERFORM check_requisition\./);
    expect(at(48)).toMatch(/PERFORM check_vendor\./);
    expect(at(51)).toMatch(/PERFORM check_price\./);
    expect(at(53)).toMatch(/PERFORM decide_approval\./);
  });

  test('whom it asks and what an approval leads to: inside DECIDE_APPROVAL', () => {
    expect(at(326)).toMatch(/PERFORM find_department_head/);
    expect(at(327)).toMatch(/PERFORM request_approval/);
    expect(at(330)).toMatch(/PERFORM find_manager/);
    expect(at(336)).toMatch(/IF gv_approved = abap_true/);
    expect(at(337)).toMatch(/PERFORM create_purchase_order/);
  });

  test('the case it decides on is a read object: purchase requisitions (EBAN)', () => {
    const facts = programSummaryFactsOf(source, { engineVersion: ENGINE });
    expect(facts.reads.some((o) => o.name === 'EBAN' && /purchase requisitions/i.test(o.word ?? ''))).toBe(true);
  });
});

test.describe('the rules speak only where the steps carry it', () => {
  const step = (text: string, anchor: string | null): StoryStep => ({ text, within: null, checks: [], stops: [], anchor, nodeId: text });
  const storyOf = (...steps: StoryStep[]): ProcessStory => ({ steps, proposedNames: false });
  const lead = (story: ProcessStory) => whatItDoesLead({ story, skeleton: null, labelOf: () => '', facts: null });

  test('a decision after two business checks; merged steps split at "then"', () => {
    expect(lead(storyOf(step('Check authority', 'L10'), step('Check order', 'L11'), step('Read stock, then check stock', 'L12'), step('Decide release', 'L14')))?.sentences).toEqual([
      { text: 'Decides the release after checking the order and the stock.', anchor: 'L11-14' },
    ]);
  });

  test('a check of the run itself does not count, and one business check is not enough', () => {
    expect(lead(storyOf(step('Check authority', 'L10'), step('Check input', 'L11'), step('Check order', 'L12'), step('Decide release', 'L14')))).toBeNull();
    expect(lead(storyOf(step('Check order', 'L11'), step('Decide release', 'L14')))).toBeNull();
    expect(lead(storyOf(step('Check order', null), step('Check stock', null), step('Decide release', null)))).toBeNull();
  });

  test('a program with no such step keeps its summary sentences: Z_SALES_ORDER_CREATOR', () => {
    const source = read('public/starter-examples/Z_SALES_ORDER_CREATOR.txt');
    const proc = readProcess(source);
    const labels = plainLabels(proc.skeleton, source, { engineVersion: ENGINE });
    const facts = programSummaryFactsOf(source, { engineVersion: ENGINE });
    expect(whatItDoesLead({ story: processStory(proc.skeleton, source, null, ENGINE), skeleton: proc.skeleton, labelOf: (id) => labels.nodes.get(id) ?? '', facts })).toBeNull();
  });
});
