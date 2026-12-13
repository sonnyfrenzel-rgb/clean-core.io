import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildAbapEvidence } from '../lib/abap/evidence-model';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import { readProcess, readRules } from '../lib/first-look';
import { scoreBreakdown } from '../lib/clean-core-score';
import { scoreRuleFor } from '../lib/score-rule';
import { APP_VERSION } from '../lib/version';
import {
  FIXED_CHAPTERS,
  HANDOVER_PRESETS,
  PRESET_CHAPTERS,
  answerSentence,
  editionChapters,
  handoverBlocks,
  handoverDocument,
  lowerReportBlock,
  presetOfChapters,
  presetOfView,
  reportBlocks,
  reportRecommendation,
  type HandoverInput,
  type HandoverOptions,
  type ReportBlock,
} from '../lib/analysis-handover';
import { linkSteps, stepWords } from '../lib/analysis-report-links';
import { estimateHeight, pageNumbers, paginateReport, PAGE_CONTENT_HEIGHT } from '../lib/analysis-report-pages';
import { handoverDecisionOf, handoverNextStepOf } from '../lib/analysis-report-decision';
import { downloadLabel, REPORT_DEFAULT_FORMATS } from '../lib/analysis-report-formats';
import type { HandoverFormat } from '../lib/analysis-handover-files';
import type { DocBlock } from '../lib/requirements-export';

/**
 * The analysis report v2 (mockup `docs/roadmap/analysis-handover-v2-mockup.html`, owner 13.12.2026) — server-free: the
 * reader presets, the step ↔ rule ↔ finding derivation by line ranges, the executive summary, the finding cards, the
 * next-step page, the pages with their numbers, and what the report never says (a view, an address, a work package,
 * a signature of its own). The 3.5.5 half and the formats are `tests/analysis-handover.spec.ts` and
 * `tests/analysis-report-files.spec.ts`; the rendered page is `tests/analysis-handover-rendered.spec.ts`.
 */

const ROOT = path.resolve(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'public/starter-examples/Z_MM_PO_APPROVAL.abap'), 'utf8').replace(/\r\n/g, '\n');

let cached: HandoverInput | null = null;
/** The demo program as the page reads it, with the process steps of the engine's own reading. */
function exampleInput(): HandoverInput {
  if (cached) return cached;
  const evidence = buildAbapEvidence(SOURCE, 'Z_MM_PO_APPROVAL.abap', 'private', undefined, APP_VERSION);
  const route = routeExtensibility(evidence, 'private', APP_VERSION);
  const gaps = evidence.coverage.complete ? [] : evidence.coverage.gaps;
  const proc = readProcess(SOURCE);
  const rules = readRules(SOURCE, proc, APP_VERSION);
  cached = {
    program: 'Z_MM_PO_APPROVAL',
    title: 'Emergency purchase approval',
    source: { fileName: 'Z_MM_PO_APPROVAL.abap', lines: SOURCE.split('\n').length, sha256: 'b'.repeat(64) },
    run: { id: 'run_spec_2', signedAt: '2026-11-28T09:41:00.000Z', engineVersion: APP_VERSION, catalog: '2024.FPS02', target: 'private' },
    appVersion: APP_VERSION,
    createdOn: '2026-12-13',
    inShort: ['Approves an emergency purchase requisition and creates the purchase order.'],
    signedScore: route.cleanCoreScore,
    breakdown: scoreBreakdown(evidence.findings, gaps.length, scoreRuleFor('private', APP_VERSION)),
    findings: evidence.findings,
    coverage: { complete: evidence.coverage.complete, gaps, unassessed: evidence.coverage.unassessed.map((u) => ({ label: u.label, why: u.why, line: u.line })) },
    imports: { usage: false, atc: false },
    process: {
      trigger: 'It starts on a selection screen.',
      endsSentence: 'It runs to its end, or stops early.',
      steps: [
        { ref: '1', name: 'Read the requisition', sentence: 'Reads it.', anchors: [{ lineStart: 1, lineEnd: 200 }] },
        { ref: '2', name: 'Compare the price', sentence: 'Compares.', anchors: [{ lineStart: 201, lineEnd: 400 }] },
        { ref: '3', name: 'Create the order', sentence: 'Creates.', anchors: [{ lineStart: 401, lineEnd: 600 }] },
      ],
      ends: [],
      figure: null,
      elements: 40,
    },
    rules: rules.rules.map((r) => ({ id: r.id, text: r.text, values: [...new Set(r.parameters.map((p) => p.literal))], anchors: r.sentences.flatMap((s) => s.anchors) })),
    decisionPoints: [],
    levels: { 'EBAN@write': 'D', 'EBAN@read': 'C', 'LFA1@read': 'C' },
    questions: [
      { title: 'Supply the two includes', owner: 'IT', blocks: true, anchors: ['L363', 'L396'], state: 'open' },
      { title: 'Which notification module runs per plant?', owner: 'IT', blocks: false, anchors: [], state: 'open' },
    ],
    route: { route: route.recommendedRoute, artefact: route.targetArtifact, confidence: route.confidenceScore, rationale: route.rationale, holdsIf: route.assumptions, limits: [] },
    narrative: null,
    decision: { stage: 'not-decided', option: null },
    nextStep: { label: 'Decide: keep, rebuild, move or retire', place: 'Decide', note: null, quiet: false, decision: true },
  };
  return cached;
}

const opts = (chapters: Iterable<string>, o: Partial<HandoverOptions> = {}): HandoverOptions => ({ chapters: new Set(chapters) as HandoverOptions['chapters'], excerpts: false, ai: false, ...o });

function textOf(blocks: readonly DocBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.k) {
        case 'h': case 'p': case 'note': case 'rich': return b.text;
        case 'callout': return `${b.label ?? ''} ${b.text}`;
        case 'facts': return b.items.flat().join(' | ');
        case 'stats': return b.items.map((i) => `${i.value} ${i.label}`).join(' | ');
        case 'table': return [...b.head, ...b.rows.flat()].join(' | ');
        case 'ul': case 'ol': return b.items.join(' | ');
        case 'code': return b.items.map((i) => `${i.label} ${i.quote}`).join(' | ');
        case 'titlepage': return [b.eyebrow ?? '', b.title, b.subtitle, ...b.rows.flat(), b.note].join(' | ');
        case 'toc': return b.items.map((i) => i.text).join(' | ');
        default: return '';
      }
    })
    .join('\n');
}

const allText = (input: HandoverInput, o: HandoverOptions) => {
  const doc = handoverDocument(input, o);
  return `${textOf(handoverBlocks(doc))}\n${JSON.stringify(doc.coverReport)}\n${JSON.stringify(doc.chapters.flatMap((c) => reportBlocks(c)))}`;
};

test.describe('the reader presets (page state, never in the file)', () => {
  test('four presets by purpose; the view only preselects one; the summary, the next step and About are in every edition', () => {
    expect([...HANDOVER_PRESETS]).toEqual(['brief', 'process', 'technical', 'complete']);
    expect(presetOfView('management')).toBe('brief');
    expect(presetOfView('Business')).toBe('process');
    expect(presetOfView('it')).toBe('technical');
    expect(presetOfView(null)).toBe('process');
    for (const p of HANDOVER_PRESETS) {
      for (const k of FIXED_CHAPTERS) expect(PRESET_CHAPTERS[p]).toContain(k);
      expect(presetOfChapters(new Set(PRESET_CHAPTERS[p]))).toBe(p);
    }
    expect(presetOfChapters(new Set(['summary', 'next', 'about', 'objects']))).toBe('custom');
    // A fixed chapter cannot be left out, whatever the set says; the 3.5.5 keys still name their chapters.
    expect([...editionChapters(opts([]))].sort()).toEqual(['about', 'next', 'summary']);
    expect(editionChapters(opts(['route', 'score', 'questions', 'glance']))).toEqual(new Set(['summary', 'next', 'about', 'findings', 'limits']));
  });

  test('the file says what it contains, never for whom: no preset name, no view name', () => {
    for (const p of HANDOVER_PRESETS) {
      const text = allText(exampleInput(), opts(PRESET_CHAPTERS[p]));
      expect(text).not.toMatch(/Steering brief|Process handover|Technical evidence|Complete report/);
      expect(text).not.toMatch(/\b(Business|IT|Management) view\b/);
    }
    expect(allText(exampleInput(), opts(PRESET_CHAPTERS.process))).toContain('Chapters 1, 2, 3, 7 of the complete report.');
    expect(allText(exampleInput(), opts(PRESET_CHAPTERS.complete))).toContain('The complete report: chapters 1, 2, 3, 4, 5, 6, 7, A.');
  });

  test('Word + PDF by default; the download names what it saves', () => {
    expect([...REPORT_DEFAULT_FORMATS].sort()).toEqual(['docx', 'pdf']);
    expect(downloadLabel(REPORT_DEFAULT_FORMATS)).toBe('Download Word + PDF');
    expect(downloadLabel(new Set<HandoverFormat>(['md']))).toBe('Download Markdown');
    expect(downloadLabel(new Set<HandoverFormat>(['docx', 'pdf', 'bpmn', 'xlsx']))).toBe('Download 4 files as ZIP');
    expect(downloadLabel(new Set<HandoverFormat>(['docx', 'pdf', 'csv']))).toBe('Download 5 files');
    expect(downloadLabel(new Set())).toBe('Choose a format');
  });
});

test.describe('where clean core breaks along the process (pure derivation, no engine change)', () => {
  test('a rule or finding belongs to the step whose lines hold it; the narrowest range wins; the rest is counted outside', () => {
    const links = linkSteps({
      steps: [
        { ref: '1', name: 'Wide', anchors: [{ lineStart: 10, lineEnd: 100 }] },
        { ref: '2', name: 'Narrow', anchors: [{ lineStart: 40, lineEnd: 50 }] },
        { ref: '3', name: 'Split', anchors: [{ lineStart: 200, lineEnd: 210 }, { lineStart: 300, lineEnd: 310 }] },
      ],
      rules: [
        { id: 'BR-001', anchors: [{ lineStart: 3, lineEnd: 3 }] },
        { id: 'BR-002', anchors: [{ lineStart: 42, lineEnd: 44 }] },
        { id: 'BR-003', anchors: [{ lineStart: 20, lineEnd: 20 }, { lineStart: 305, lineEnd: 305 }] },
        { id: 'BR-004', anchors: [{ lineStart: 95, lineEnd: 205 }] },
      ],
      findings: [
        { kind: 'standard-table-write', severity: 'Critical', objectName: 'eban', lineStart: 45 },
        { kind: 'standard-table-read', severity: 'Medium', objectName: 'LFA1', lineStart: 12 },
        { kind: 'unreleased-class', severity: 'Medium', objectName: 'CL_X', lineStart: 201, lines: [201, 999] },
      ],
      unassessed: [{ label: 'Include not uploaded', line: 302 }, { label: 'Dynamic call', line: 500 }],
    });
    const by = Object.fromEntries(links.steps.map((s) => [s.ref, s]));
    expect(by['1'].rules).toEqual(['BR-003']);
    expect(by['2'].rules).toEqual(['BR-002']);
    expect(by['3'].rules).toEqual(['BR-003']);
    // A rule whose range crosses two steps belongs to neither; a rule before every step stands outside.
    expect(links.rulesOutside).toEqual(['BR-001', 'BR-004']);
    expect(by['2'].findings.map((f) => f.object)).toEqual(['EBAN']);
    expect(by['1'].findings.map((f) => f.object)).toEqual(['LFA1']);
    expect(by['3'].findings.map((f) => f.line)).toEqual([201]);
    expect(links.findingsOutside).toBe(1);
    expect(by['3'].unassessed.map((u) => u.line)).toEqual([302]);
    expect(links.unassessedOutside).toBe(1);
    expect(stepWords([12, 45, 201], links)).toBe('1–3');
    expect(stepWords([45, 201], links)).toBe('2, 3');
    expect(stepWords([999], links)).toBe('—');
  });

  test('the process chapter carries the step table with rules, findings and lines, and says what stands outside', () => {
    const doc = handoverDocument(exampleInput(), opts(PRESET_CHAPTERS.complete));
    const steps = doc.chapters.find((c) => c.key === 'process')!.report.find((b) => b.k === 'steps') as Extract<ReportBlock, { k: 'steps' }>;
    expect(steps.rows.map((r) => r.ref)).toEqual(['1', '2', '3']);
    const findingPlaces = steps.rows.reduce((n, r) => n + r.severities.length, 0);
    expect(findingPlaces).toBeGreaterThan(0);
    expect(steps.note).toContain('Linked by line ranges');
    expect(steps.rows.find((r) => r.ref === '2')!.lines).toBe('201–400');
    const text = textOf(handoverBlocks(doc));
    expect(text).toContain('# | Step | Rules | Findings | Lines');
  });
});

test.describe('the executive summary — in every edition', () => {
  test('the answer leads: band, score and what carries the distance, from the signed run\'s own deductions', () => {
    const input = exampleInput();
    const answer = answerSentence(input);
    expect(answer.startsWith(`Far from clean core: ${input.signedScore} of 100.`)).toBe(true);
    expect(answer).toMatch(/EBAN, line \d+/);
    expect(answer).toMatch(/could not be assessed and count against the score, never as clean\./);
    // A score the deductions do not arrive at is restated alone.
    expect(answerSentence({ ...input, breakdown: { ...input.breakdown!, score: input.breakdown!.score + 1 } })).toContain('only the score is restated');
    expect(answerSentence({ ...input, signedScore: null })).toMatch(/^Not determined/);

    const brief = handoverDocument(input, opts(PRESET_CHAPTERS.brief));
    expect(brief.chapters.map((c) => c.key)).toEqual(['summary', 'next', 'about']);
    const summary = brief.chapters[0].report;
    const kinds = summary.map((b) => b.k);
    for (const k of ['lead', 'figures', 'waterfall', 'levels', 'route', 'decision']) expect(kinds).toContain(k);
    const fall = summary.find((b) => b.k === 'waterfall') as Extract<ReportBlock, { k: 'waterfall' }>;
    expect(100 - fall.rows.reduce((n, r) => n + r.points, 0)).toBe(input.signedScore);
    expect(fall.rows.some((r) => r.hatched && r.label === 'Statements not assessed')).toBe(true);
  });

  test('level A–D is orientation wherever it appears; the decision is reported, never taken; the next step names a place, not an address', () => {
    const input = exampleInput();
    const doc = handoverDocument(input, opts(PRESET_CHAPTERS.brief));
    const summary = doc.chapters[0].report;
    const levelsHeading = summary.find((b) => b.k === 'sub' && b.text === 'Where the SAP objects stand') as Extract<ReportBlock, { k: 'sub' }>;
    expect(levelsHeading.mark).toBe('orientation');
    const decision = summary.find((b) => b.k === 'decision') as Extract<ReportBlock, { k: 'decision' }>;
    expect(decision.question).toBe('Keep, rebuild, move to SAP standard or retire Z_MM_PO_APPROVAL?');
    expect(decision.status).toBe('Open');
    expect(decision.blockers.map((b) => b.owner)).toEqual(['IT']);
    expect(decision.next).toBe('Answer the blocking question, then decide: keep, rebuild, move or retire — in Clean-Core.io › Decide.');
    const text = allText(input, opts(PRESET_CHAPTERS.complete));
    expect(text).not.toMatch(/\/project\/|redesign#|clean-core\.io\/project/);
    expect(text).not.toMatch(/levels?[^.]{0,40}\bare signed/i);
    expect(text).not.toMatch(/(this|the) (document|file|report) (itself )?is signed/i);
    // Not built and not shown (owner, 13.12.2026): work packages and per-question route sensitivity.
    expect(text).not.toMatch(/work package|needs engine work/i);
  });

  test('the decision and the next step come from the product\'s one rule table, in words', () => {
    expect(handoverDecisionOf({ stage: 'unknown', option: null, indicated: null })).toBeNull();
    expect(handoverDecisionOf({ stage: 'not-decided', option: null, indicated: null })).toEqual({ stage: 'not-decided', option: null });
    expect(handoverDecisionOf({ stage: 'confirmed', option: 'rebuild', indicated: null })).toEqual({ stage: 'confirmed', option: 'Rebuild' });
    expect(handoverNextStepOf({ kind: 'decide', key: 'decide', label: 'Decide: keep, rebuild, move or retire', path: 'redesign#decide', note: 'One page.', quiet: false, line: null, reader: false })).toEqual({ label: 'Decide: keep, rebuild, move or retire', place: 'Decide', note: 'One page.', quiet: false, decision: true });
    expect(handoverNextStepOf({ kind: 'write-design', key: 'design', label: 'Write the design', path: 'design', note: null, quiet: false, line: null, reader: false })!.place).toBe('Design');
    const quiet = handoverNextStepOf({ kind: 'done-nothing', key: 'decide', label: 'Open the decision', path: 'redesign#decide', note: null, quiet: true, line: 'Done: Retire builds nothing', reader: false });
    expect(quiet).toMatchObject({ label: 'Done: Retire builds nothing', quiet: true });
    const doc = handoverDocument({ ...exampleInput(), decision: null, nextStep: null }, opts([]));
    const text = textOf(handoverBlocks(doc));
    expect(text).toContain('Not read — the decision record could not be read');
  });
});

test.describe('findings — and what replaces them', () => {
  test('each card carries the engine\'s recommendation, SAP\'s successor, the level as orientation and the points', () => {
    const input = exampleInput();
    const doc = handoverDocument(input, opts(PRESET_CHAPTERS.technical));
    const cards = doc.chapters.find((c) => c.key === 'findings')!.report.find((b) => b.k === 'cards') as Extract<ReportBlock, { k: 'cards' }>;
    expect(cards.items.length).toBeGreaterThan(0);
    const write = cards.items.find((c) => /SAP standard table/.test(c.title) && /write/i.test(c.title))!;
    expect(write.points).toMatch(/^−\d+$/);
    expect(write.level).toContain('D');
    expect(write.level).toContain('orientation');
    expect(write.recommendation).not.toMatch(/IMMEDIATELY|\bNOT\b/);
    for (const c of cards.items) expect(c.recommendation.length).toBeGreaterThan(10);
    // Lowered for the files: a heading, the facts, the recommendation as a callout.
    const lowered = lowerReportBlock(cards);
    expect(lowered.map((b) => b.k).slice(0, 3)).toEqual(['h', 'facts', 'callout']);
    expect(textOf(handoverBlocks(doc))).toContain('Engine recommends');
  });

  test('the recommendation is quoted calmly, with the edition the run bound', () => {
    expect(reportRecommendation('REPLACE IMMEDIATELY with official SAP released APIs. Do NOT perform direct writes in S/4HANA.', 'private')).toBe('Replace with released SAP APIs. Do not perform direct writes in S/4HANA.');
    expect(reportRecommendation('Map it to an IAM app in S/4HANA Cloud.', 'private')).toBe('Map it to an IAM app in SAP Cloud ERP Private.');
  });

  test('the route\'s reasons are quoted the same way: an older engine\'s edition names read by today\'s', () => {
    const base = exampleInput();
    const input: HandoverInput = {
      ...base,
      route: {
        ...base.route!,
        rationale: 'Direct writes to standard SAP tables are strictly prohibited in S/4HANA Public Cloud. Do NOT write.',
        holdsIf: ['S/4HANA Private Cloud deployment model selected — Tier-2 unreleased API wrapping is available.'],
        limits: ['Map it in S/4HANA Cloud.'],
      },
    };
    const text = allText(input, opts(PRESET_CHAPTERS.complete));
    expect(text).toContain('SAP Cloud ERP Private deployment model selected');
    expect(text).toContain('strictly prohibited in SAP S/4HANA Cloud Public Edition. Do not write.');
    expect(text).toContain('Map it in SAP Cloud ERP Private.');
    expect(text).not.toMatch(/S\/4HANA (?:Public|Private) Cloud|Do NOT/);
  });
});

test.describe('the pages', () => {
  test('the cover is page 1; every chapter starts a page; a long table runs over with its head; page numbers feed the cross-references', () => {
    const input = exampleInput();
    const o = opts(PRESET_CHAPTERS.complete);
    const doc = handoverDocument(input, o);
    const pages = paginateReport(doc);
    expect(pages[0].chapter).toBe('cover');
    expect(pages.filter((p) => p.first).map((p) => p.chapter)).toEqual(['cover', ...doc.chapters.map((c) => c.key)]);
    for (const p of pages) {
      const used = p.blocks.reduce((n, b) => {
        const h = estimateHeight(b);
        return n + (typeof h === 'number' ? h : h.head + h.rows.reduce((a, r) => a + r, 0));
      }, 0);
      // A single block taller than a page may stand alone; otherwise every page fits.
      if (p.blocks.length > 1) expect(used).toBeLessThanOrEqual(PAGE_CONTENT_HEIGHT + 10 * p.blocks.length);
    }
    const numbers = pageNumbers(pages);
    expect(numbers.cover).toBe(1);
    expect(numbers.summary).toBe(2);
    const paged = handoverDocument(input, o, { pageOf: numbers });
    const text = textOf(handoverBlocks(paged));
    expect(text).toContain(`How to check every signed value: page ${numbers.about}.`);
    // Without page numbers (Word, Markdown, Confluence) a reference names the chapter.
    expect(textOf(handoverBlocks(doc))).toContain('How to check every signed value: About this document.');

    // A table longer than a page is split between rows, and its head goes with every part.
    const long: DocBlock = { k: 'table', head: ['A', 'B'], rows: Array.from({ length: 120 }, (_, i) => [`row ${i}`, 'x']) };
    const synthetic = { ...doc, chapters: [{ ...doc.chapters[0], report: [{ k: 'h', level: 2, text: '1 · X' } as ReportBlock, long] }] };
    const split = paginateReport(synthetic).slice(1);
    expect(split.length).toBeGreaterThan(1);
    const parts = split.flatMap((p) => p.blocks.filter((b): b is Extract<DocBlock, { k: 'table' }> => b.k === 'table'));
    expect(parts.length).toBe(split.length);
    expect(parts.every((t) => t.head.join() === 'A,B')).toBe(true);
    expect(parts.reduce((n, t) => n + t.rows.length, 0)).toBe(120);
  });

  test('the executive summary of Z_MM_PO_APPROVAL is estimated to fit one sheet in every preset, the decision box with it', () => {
    // 3.5.9: the process handover spilled the decision box alone onto a third sheet. The mockup (doc-2-summary) has
    // the answer, the figures, the waterfall, levels and route, and the decision on one sheet.
    const input = exampleInput();
    for (const preset of HANDOVER_PRESETS) {
      const pages = paginateReport(handoverDocument(input, opts(PRESET_CHAPTERS[preset]))).filter((p) => p.chapter === 'summary');
      expect(pages.length, preset).toBe(1);
      expect(pages[0].blocks.map((b) => b.k), preset).toContain('decision');
      expect(pages[0].blocks.map((b) => b.k), preset).toContain('waterfall');
    }
  });

  test('a block drawn as nothing takes no gap: the provenance mark under the chapter title costs no room', () => {
    const doc = handoverDocument(exampleInput(), opts(PRESET_CHAPTERS.process));
    const summary = doc.chapters[0];
    const blocks = reportBlocks(summary);
    expect(blocks.some((b) => b.k === 'mark')).toBe(true);
    // A budget that holds exactly the drawn blocks and their gaps: with a gap charged for the mark it would not fit.
    const heights = (b: ReportBlock) => (b.k === 'mark' ? 0 : 20);
    const drawn = blocks.filter((b) => b.k !== 'mark').length;
    const exact = drawn * 20 + (drawn - 1) * 10;
    const pages = paginateReport({ ...doc, chapters: [summary] }, { heightOf: heights, budget: exact }).filter((p) => p.chapter === 'summary');
    expect(pages.length).toBe(1);
  });
});

test.describe('screened in every spelling', () => {
  test('a literal that looks like personal data is masked in the report blocks, the cover and the new block kinds', () => {
    const base = exampleInput();
    const input: HandoverInput = {
      ...base,
      title: 'Mail max.mustermann@example.com',
      questions: [{ title: 'Ask max.mustermann@example.com', owner: 'IT', blocks: true, anchors: [], state: 'open' }],
      findings: base.findings.map((f, i) => (i === 0 ? { ...f, recommendation: 'Call DE89370400440532013000 first.' } : f)),
    };
    const text = allText(input, opts(PRESET_CHAPTERS.complete));
    const doc = handoverDocument(input, opts(PRESET_CHAPTERS.complete));
    const screened = JSON.stringify(doc.chapters.flatMap((c) => reportBlocks(c))) + JSON.stringify(handoverBlocks(doc));
    expect(screened).not.toContain('max.mustermann@example.com');
    expect(screened).not.toContain('DE89370400440532013000');
    // The raw document (before screening) still holds it, so the check above is not vacuous.
    expect(text).toContain('max.mustermann@example.com');
  });
});
