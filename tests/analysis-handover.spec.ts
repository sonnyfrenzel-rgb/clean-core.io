import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { buildAbapEvidence } from '../lib/abap/evidence-model';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import { readProcess, readRules } from '../lib/first-look';
import { scoreBreakdown } from '../lib/clean-core-score';
import { scoreRuleFor } from '../lib/score-rule';
import { buildReadingExports } from '../lib/bpmn/export';
import { APP_VERSION } from '../lib/version';
import {
  DEFAULT_HANDOVER_OPTIONS,
  HANDOVER_CHAPTERS,
  coverStatement,
  handoverBlocks,
  handoverDocument,
  handoverObjects,
  handoverTables,
  type HandoverChapterKey,
  type HandoverInput,
  type HandoverOptions,
} from '../lib/analysis-handover';
import {
  DEFAULT_HANDOVER_FORMATS,
  handoverCsv,
  handoverDocxParts,
  handoverFileCount,
  handoverFileName,
  handoverHtml,
  handoverMarkdown,
  handoverWorkbook,
  handoverZipped,
  savedFormats,
  type HandoverExcel,
  type HandoverFormat,
} from '../lib/analysis-handover-files';
import { analysisHandoverHref } from '../lib/analysis-handover-href';
import { handoverSourceOf } from '../lib/analysis-handover-source';
import { sha256Hex } from '../lib/artefact-digest';
import type { DocBlock } from '../lib/requirements-export';

/**
 * "Take the analysis to your own tools" — release 3.5.5 (mockup `docs/roadmap/analysis-handover-mockup.html`, owner
 * 28.11.2026). Server-free: the document model (`lib/analysis-handover.ts`) on the shipped demo program read by the
 * engine as the server reads it, each format spelled from it (`lib/analysis-handover-files.ts`), and the source
 * guards that no model is called and nothing is written by the feature. The rendered half is
 * `tests/analysis-handover-rendered.spec.ts`.
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SOURCE = read('public/starter-examples/Z_MM_PO_APPROVAL.abap').replace(/\r\n/g, '\n');

let cached: HandoverInput | null = null;
/** The demo program as the handover page reads it: the evidence, the route, the rules and the process of the source. */
function exampleInput(): HandoverInput {
  if (cached) return cached;
  const evidence = buildAbapEvidence(SOURCE, 'Z_MM_PO_APPROVAL.abap', 'private', undefined, APP_VERSION);
  const route = routeExtensibility(evidence, 'private', APP_VERSION);
  const gaps = evidence.coverage.complete ? [] : evidence.coverage.gaps;
  const proc = readProcess(SOURCE);
  const rules = readRules(SOURCE, proc, APP_VERSION);
  const exports = buildReadingExports(SOURCE, { processName: 'Z_MM_PO_APPROVAL', sourceFileName: 'Z_MM_PO_APPROVAL.abap', exporterVersion: APP_VERSION });
  cached = {
    program: 'Z_MM_PO_APPROVAL',
    title: 'Emergency purchase approval',
    source: { fileName: 'Z_MM_PO_APPROVAL.abap', lines: SOURCE.split('\n').length, sha256: 'a'.repeat(64) },
    run: { id: 'run_spec_1', signedAt: '2026-11-28T09:41:00.000Z', engineVersion: APP_VERSION, catalog: '2024.FPS02', target: 'private' },
    appVersion: APP_VERSION,
    createdOn: '2026-11-28',
    inShort: ['Approves an emergency purchase requisition and creates the purchase order.'],
    signedScore: route.cleanCoreScore,
    breakdown: scoreBreakdown(evidence.findings, gaps.length, scoreRuleFor('private', APP_VERSION)),
    findings: evidence.findings,
    coverage: { complete: evidence.coverage.complete, gaps, unassessed: evidence.coverage.unassessed.map((u) => ({ label: u.label, why: u.why, line: u.line })) },
    imports: { usage: false, atc: false },
    process: {
      trigger: 'It starts on a selection screen.',
      endsSentence: 'It runs to its end, or stops early.',
      steps: [{ ref: '1', name: 'Check the person may approve', sentence: 'Only the purchasing group may run it.', anchors: [{ lineStart: 103, lineEnd: 121 }] }],
      ends: [{ label: 'Rejected', detail: null, count: 2 }],
      figure: null,
      elements: exports.bpmn.stats.flowNodes,
    },
    rules: rules.rules.map((r) => ({ id: r.id, text: r.text, values: [...new Set(r.parameters.map((p) => p.literal))], anchors: r.sentences.flatMap((s) => s.anchors) })),
    decisionPoints: [],
    levels: { 'EBAN@write': 'D', 'EBAN@read': 'C', 'LFA1@read': 'C' },
    questions: [{ title: 'Supply the two includes', owner: 'IT', blocks: true, anchors: ['L363', 'L396'], state: 'open' }],
    route: { route: route.recommendedRoute, artefact: route.targetArtifact, confidence: route.confidenceScore, rationale: route.rationale, holdsIf: route.assumptions, limits: ['The engine did not assess 7 statements.'] },
    narrative: null,
  };
  return cached;
}

const withNarrative = (): HandoverInput => ({
  ...exampleInput(),
  narrative: {
    paragraphs: ['The program approves emergency orders. Rebuilding it costs about EUR 50,000 and saves € 12.000 a year.'],
    ai: { provider: 'Google', modelId: 'gemini-test' },
    statement: 'Generated with AI assistance (Google gemini-test) by Clean-Core.io 3.5.4, 2026-11-28',
  },
});

const opts = (o: Partial<HandoverOptions> = {}): HandoverOptions => ({ ...DEFAULT_HANDOVER_OPTIONS, ...o });
/** Every text a reader sees in the blocks, the figure's markup aside. */
function textOf(blocks: readonly DocBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.k) {
        case 'h': case 'p': case 'note': case 'rich': return b.text;
        case 'table': return [...b.head, ...b.rows.flat()].join(' | ');
        case 'ul': case 'ol': return b.items.join(' | ');
        case 'code': return b.items.map((i) => `${i.label} ${i.quote}`).join(' | ');
        case 'titlepage': return [b.title, b.subtitle, ...b.rows.flat(), b.note].join(' | ');
        case 'toc': return b.items.map((i) => i.text).join(' | ');
        default: return '';
      }
    })
    .join('\n');
}

/* ------------------------------------------------------------ the document model */

test.describe('the document model (pure)', () => {
  test('every chapter is on by default, in the mockup order, each with its mark — once, beside the heading, no repeated source sentence', () => {
    const doc = handoverDocument(exampleInput());
    expect(doc.chapters.map((c) => c.key)).toEqual([...HANDOVER_CHAPTERS]);
    expect(doc.chapters.map((c) => c.provenance)).toEqual(['engine', 'reconstructed', 'engine', 'signed', 'orientation', 'not-determined', 'engine', 'engine', 'signed']);
    const text = textOf(handoverBlocks(doc));
    for (const word of ['Mark: From the engine', 'Mark: Reconstructed', 'Mark: Orientation · not signed', 'Mark: Signed run', 'Mark: Not determined']) expect(text).toContain(word);
    // Report v2 (mockup, finding 5): the legal sentence is said once, on the closing page — never per chapter.
    expect(text).not.toContain('Source: ');
    expect(DEFAULT_HANDOVER_OPTIONS.excerpts).toBe(false);
    expect(DEFAULT_HANDOVER_OPTIONS.ai).toBe(false);
  });

  test('the cover says what the file is: a restatement of the signed run, not signed itself; levels never signed; no model text', () => {
    const statement = coverStatement(exampleInput(), opts());
    expect(statement).toContain('restate the analysis run named on the cover');
    expect(statement).toContain('this document itself is not signed and can be edited');
    expect(statement).toContain('never part of a signature');
    expect(statement).toContain('Nothing here was written by a language model.');
    const text = textOf(handoverBlocks(handoverDocument(exampleInput())));
    // Nothing claims the document — or the levels — is signed.
    expect(text).not.toMatch(/(this|the) (document|file|handover) (itself )?is signed/i);
    expect(text).not.toMatch(/levels?[^.]{0,40}\bare signed/i);
    expect(text).toContain('No AI-written text.');
    // The cover keeps one line of it; the full statement is "About this document", in every edition.
    expect(text).toContain('This document restates the signed run and is not signed itself.');
    expect(text).toContain('this document itself is not signed and can be edited');
    const brief = textOf(handoverBlocks(handoverDocument(exampleInput(), opts({ chapters: new Set<HandoverChapterKey>(['summary']) }))));
    expect(brief).toContain('this document itself is not signed and can be edited');
    expect(brief).toContain('How to verify the signed values');
  });

  test('a chapter left out is gone from the document and named on the cover', () => {
    const chapters = new Set<HandoverChapterKey>(HANDOVER_CHAPTERS);
    chapters.delete('objects');
    chapters.delete('appendix');
    const doc = handoverDocument(exampleInput(), opts({ chapters }));
    expect(doc.chapters.map((c) => c.key)).not.toContain('objects');
    const text = textOf(handoverBlocks(doc));
    expect(text).toContain('Chapters 1, 2, 3, 4, 6, 7 of the complete report.');
    expect(text).not.toContain('Appendix A · Evidence list');
    // A reference to a chapter that is not there is not written.
    expect(text).not.toContain('appendix A');
    expect(text).not.toContain('in chapter 5');
    expect(text).not.toContain('— chapter 5');
  });

  test('the figures are the engine\'s: the signed score, the findings and places, the rules, the deductions adding up', () => {
    const input = exampleInput();
    const text = textOf(handoverBlocks(handoverDocument(input)));
    expect(text).toContain(`${input.signedScore} of 100`);
    expect(input.breakdown!.score).toBe(input.signedScore);
    expect(text).toContain(`Clean core score |  | ${input.signedScore}`);
    expect(text).toContain(`at ${input.findings.length} places`);
    expect(text).toContain(`${input.rules!.length} rules are fixed in the code`);
    expect(text).toContain(`${input.route!.route} · ${input.route!.artefact}. Confidence ${input.route!.confidence} %`);
    // The decision is not the document's.
    expect(text).toContain('This report records no decision.');
  });

  test('level A–D is orientation, never signed — in the chapter and in the table header', () => {
    const input = exampleInput();
    const objects = handoverObjects(input);
    const ebanWrite = objects.find((o) => o.name === 'EBAN' && o.use === 'writes');
    expect(ebanWrite?.level).toBe('D');
    expect(objects.filter((o) => o.own).every((o) => /^[ZY]/.test(o.name))).toBe(true);
    const [sheet] = handoverTables(input);
    expect(sheet.head).toContain('Level A–D (orientation, not signed)');
    const lookupFailed = handoverTables({ ...input, levels: null })[0];
    expect(lookupFailed.rows.some((r) => r[2] === 'Not determined — the lookup did not answer')).toBe(true);
  });

  test('code excerpts are off by default; switched on, the literals that look like personal data are masked — in every file', () => {
    const base = exampleInput();
    const finding = { ...base.findings[0], snippet: "lv_mail = 'max.mustermann@example.com'. lv_iban = 'DE89370400440532013000'." };
    const input: HandoverInput = { ...base, findings: [finding, ...base.findings.slice(1)], rules: [{ id: 'BR-900', text: 'Mail goes to max.mustermann@example.com.', values: ["'max.mustermann@example.com'"], anchors: [{ lineStart: 1, lineEnd: 1 }] }] };
    const off = handoverBlocks(handoverDocument(input));
    expect(off.some((b) => b.k === 'code')).toBe(false);
    expect(textOf(off)).toContain('Code excerpts left out');
    const on = handoverBlocks(handoverDocument(input, opts({ excerpts: true })));
    expect(on.some((b) => b.k === 'code')).toBe(true);
    for (const text of [textOf(off), textOf(on), JSON.stringify(handoverTables(input, { excerpts: true }))]) {
      expect(text).not.toContain('max.mustermann@example.com');
      expect(text).not.toContain('DE89370400440532013000');
    }
  });

  test('a stored narrative is off by default and, switched on, is chapter 8 — marked with provider and model, money masked', () => {
    // No narrative stored: nothing to switch on.
    expect(handoverDocument(exampleInput(), opts({ ai: true })).chapters.map((c) => c.key)).not.toContain('ai');
    const input = withNarrative();
    const off = handoverDocument(input);
    expect(off.chapters.map((c) => c.key)).not.toContain('ai');
    expect(textOf(handoverBlocks(off))).not.toContain('approves emergency orders');
    const on = handoverDocument(input, opts({ ai: true }));
    const ai = on.chapters.find((c) => c.key === 'ai');
    expect(ai?.provenance).toBe('ai');
    expect(ai?.number).toBe('8');
    const marked = ai!.blocks.filter((b) => b.k === 'p' && b.ai);
    expect(marked.length).toBe(1);
    expect(marked[0].k === 'p' && marked[0].ai).toEqual({ provider: 'Google', modelId: 'gemini-test' });
    const text = textOf(handoverBlocks(on));
    expect(text).toContain('Generated with AI assistance (Google gemini-test)');
    expect(text).toContain('Chapter 8 was written by a language model');
    expect(text).not.toMatch(/50,000|12\.000|EUR 50|€ 12/);
  });

  test('views are views only: no view name and no money in any file', () => {
    const text = textOf(handoverBlocks(handoverDocument(withNarrative(), opts({ ai: true, excerpts: true }))));
    expect(text).not.toMatch(/\b(Business|IT|Management) view\b/);
    expect(text).not.toMatch(/[€$£]\s?\d|\b(EUR|USD)\s?\d/);
  });
});

/* ------------------------------------------------------------ the formats */

test.describe('the formats, each spelled from the same blocks (server-free)', () => {
  const blocks = () => handoverBlocks(handoverDocument(exampleInput()));

  test('Word: title page, contents, the chapters as headings, real tables; the AI marking only with the narrative', () => {
    const parts = handoverDocxParts(blocks(), []);
    const xml = parts['word/document.xml'];
    expect(xml).toContain('<w:pStyle w:val="Title"/>');
    expect(xml).toContain('1 · Executive summary');
    expect(xml).toContain('7 · Ready to decide? The next step');
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('this document itself is not signed');
    expect(parts['docProps/core.xml']).toBeUndefined();
    expect(xml).not.toContain('cc:origin=ai');
    const input = withNarrative();
    const marked = handoverDocxParts(handoverBlocks(handoverDocument(input, opts({ ai: true }))), [input.narrative!.statement]);
    expect(marked['word/document.xml']).toContain('cc:origin=ai');
    expect(marked['docProps/core.xml']).toContain('Generated with AI assistance');
  });

  test('Markdown: the same chapters as text; the AI statement as a header comment only when the narrative is in', () => {
    const md = handoverMarkdown(blocks(), [], 'x.md');
    expect(md).toMatch(/^# Emergency purchase approval — Z_MM_PO_APPROVAL/m);
    expect(md).toContain('## 3 · Business rules fixed in the code');
    expect(md).toContain('| Rule | What the code decides | Value in code | Step | Lines |');
    expect(md).not.toContain('<!-- cc:origin');
    const input = withNarrative();
    const marked = handoverMarkdown(handoverBlocks(handoverDocument(input, opts({ ai: true }))), [input.narrative!.statement], 'x.md');
    expect(marked.split('\n')[0]).toContain('Generated with AI assistance');
    expect(marked).toContain('<!-- cc:origin');
  });

  test('Confluence HTML: a whole page, escaped, styled; data-origin on the model\'s paragraph', () => {
    const input = { ...exampleInput(), program: 'Z_<script>alert(1)</script>' };
    const html = handoverHtml(handoverBlocks(handoverDocument(input)), [], 'Z_<script> · Analysis handover');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<table');
    expect(html).toContain('<style>');
    const n = withNarrative();
    const marked = handoverHtml(handoverBlocks(handoverDocument(n, opts({ ai: true }))), [n.narrative!.statement], 'x');
    expect(marked).toContain('data-origin="ai"');
    expect(marked).toContain('<meta name="ai-generated"');
  });

  test('Workbook: three sheets — SAP objects, business rules, findings — formula-safe', async () => {
    const input = { ...exampleInput(), rules: [{ id: 'BR-001', text: '=HYPERLINK("http://x")', values: ['+1'], anchors: [{ lineStart: 17, lineEnd: 17 }] }] };
    const buffer = await handoverWorkbook(ExcelJS as unknown as HandoverExcel, handoverTables(input));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['SAP objects', 'Business rules', 'Findings']);
    expect(wb.getWorksheet('SAP objects')!.getRow(1).getCell(3).value).toBe('Level A–D (orientation, not signed)');
    const rule = wb.getWorksheet('Business rules')!.getRow(2);
    expect(String(rule.getCell(2).value).startsWith("'=")).toBe(true);
    expect(wb.getWorksheet('Findings')!.rowCount).toBe(1 + handoverTables(input)[2].rows.length);
    expect(wb.getWorksheet('Findings')!.rowCount).toBeGreaterThan(1);
  });

  test('CSV × 3: quoted, formula-safe, one per table', () => {
    const input = { ...exampleInput(), rules: [{ id: 'BR-001', text: '@SUM(A1)', values: ['-x'], anchors: [{ lineStart: 17, lineEnd: 17 }] }] };
    const tables = handoverTables(input);
    expect(tables.map((t) => handoverFileName('Z_MM_PO_APPROVAL', `csv:${t.slug}`))).toEqual([
      'Z_MM_PO_APPROVAL-sap-objects.csv',
      'Z_MM_PO_APPROVAL-business-rules.csv',
      'Z_MM_PO_APPROVAL-findings.csv',
    ]);
    const rules = handoverCsv(tables[1]);
    expect(rules.split('\r\n')[0]).toBe('"Rule","What the code decides","Value in code","Lines","Step","Signed run restated","Source SHA-256","This file"');
    // QA 2dc879a2c170 (319da6cdcccb): a CSV travels alone — every row names the run it restates, the source digest,
    // and that the file is not signed.
    for (const t of tables) {
      for (const row of handoverCsv(t).trim().split('\r\n').slice(1)) {
        expect(row).toContain('"run_spec_1"');
        expect(row).toContain(`"${'a'.repeat(64)}"`);
        expect(row).toContain('"Not signed — a restatement of the signed run; check it against the audit pack"');
      }
    }
    expect(rules).toContain(`"'@SUM(A1)"`);
    expect(rules).toContain(`"'-x"`);
    expect(handoverCsv(tables[2]).split('\r\n').length).toBe(tables[2].rows.length + 2);
  });

  test('BPMN 2.0: the plain reading of the signed source, the same file Documentation saves', () => {
    const { bpmn } = buildReadingExports(SOURCE, { processName: 'Z_MM_PO_APPROVAL', sourceFileName: 'Z_MM_PO_APPROVAL.abap', exporterVersion: APP_VERSION });
    expect(bpmn.xml).toContain('<bpmn:definitions');
    expect(bpmn.xml).toContain('Z_MM_PO_APPROVAL.abap');
    expect(bpmn.xml).not.toContain('cc:origin value="ai"');
    expect(exampleInput().process!.elements).toBe(bpmn.stats.flowNodes);
  });

  test('the bundle: Word, PDF, BPMN and the workbook by default; one ZIP from three saved formats on; the CSV is three files', () => {
    expect([...DEFAULT_HANDOVER_FORMATS].sort()).toEqual(['bpmn', 'docx', 'pdf', 'xlsx']);
    expect(handoverFileCount(DEFAULT_HANDOVER_FORMATS)).toBe(4);
    expect(savedFormats(DEFAULT_HANDOVER_FORMATS)).toEqual(['docx', 'bpmn', 'xlsx']);
    expect(handoverZipped(DEFAULT_HANDOVER_FORMATS)).toBe(true);
    expect(handoverZipped(new Set<HandoverFormat>(['docx', 'pdf']))).toBe(false);
    expect(handoverZipped(new Set<HandoverFormat>(['csv', 'md']))).toBe(false);
    expect(handoverFileCount(new Set<HandoverFormat>(['csv']))).toBe(3);
    expect(handoverFileName('Z MM/PO', 'zip')).toBe('Z_MM_PO-analysis-report.zip');
    // The names the CHANGELOG states: the documents carry the report's name, the workbook its own.
    expect(handoverFileName('Z MM/PO', 'docx')).toBe('Z_MM_PO-analysis-report.docx');
    expect(handoverFileName('Z MM/PO', 'xlsx')).toBe('Z_MM_PO-analysis-tables.xlsx');
    expect(analysisHandoverHref('p 1')).toBe('/project/p%201/analyze/handover');
    expect(analysisHandoverHref('p 1', 'it')).toBe('/project/p%201/analyze/handover?view=it');
  });
});

/* ------------------------------------------------------------ the source binding (QA 2dc879a2c170, 222c0bad3935) */

test.describe('the source is bound to the active signed run, or nothing is restated', () => {
  const signedText = 'REPORT zsigned.\nWRITE 1.';
  const signed = sha256Hex(signedText);
  const run = { sha256: signed, fileName: 'zsigned.abap' };
  const base = { legacyCode: signedText, activeRunId: 'r1', inputFingerprint: run, auditMetadata: { inputFingerprint: run } };

  test('the signed source with the run, its mirror and the evidence agreeing is handed over', () => {
    expect(handoverSourceOf(base, signed)).toEqual({ ok: true, source: signedText, fileName: 'zsigned.abap', sha256: signed });
    // An invited reader cannot read the run: the server's mirror on the project binds it.
    expect(handoverSourceOf({ ...base, inputFingerprint: null }, signed)).toMatchObject({ ok: true, sha256: signed });
  });

  test('a source edited after the run is refused — whichever fingerprint names it', () => {
    const edited = 'REPORT zsigned.\nWRITE 2.';
    const editedFp = { sha256: sha256Hex(edited), fileName: 'zsigned.abap' };
    // The edited source with the old run: refused.
    expect(handoverSourceOf({ ...base, legacyCode: edited }, signed)).toEqual({ ok: false, reason: 'source-changed' });
    // A top-level fingerprint naming the edited source while the run's mirror names the signed one: refused, not chosen.
    expect(handoverSourceOf({ ...base, legacyCode: edited, inputFingerprint: editedFp }, sha256Hex(edited))).toEqual({ ok: false, reason: 'fingerprints-differ' });
    // The evidence computed from another text than the signed one: refused.
    expect(handoverSourceOf(base, sha256Hex(edited))).toEqual({ ok: false, reason: 'evidence-differs' });
  });

  test('no run, no fingerprint, no source: refused with the reason', () => {
    expect(handoverSourceOf({ ...base, activeRunId: '' })).toEqual({ ok: false, reason: 'no-run' });
    expect(handoverSourceOf({ ...base, inputFingerprint: null, auditMetadata: null })).toEqual({ ok: false, reason: 'no-fingerprint' });
    expect(handoverSourceOf({ ...base, legacyCode: '  ' })).toEqual({ ok: false, reason: 'no-source' });
  });

  test('the hook builds nothing from a refused source, and the page says why', () => {
    const hook = read('hooks/useAnalysisHandover.ts');
    expect(hook).toContain('handoverSourceOf(project, evidenceSha)');
    expect(hook).toContain("const report = evidence.state === 'ready' && binding.ok ? evidence.value.evidence : null;");
    expect(hook).not.toMatch(/inputFingerprint \?\? project\.auditMetadata/);
    expect(read('app/(app)/project/[projectId]/analyze/handover/page.tsx')).toContain('data-handover-refused');
  });
});

/* ------------------------------------------------------------ the guards */

const FEATURE = [
  'lib/analysis-handover.ts',
  'lib/analysis-handover-files.ts',
  'lib/analysis-report-links.ts',
  'lib/analysis-report-pages.ts',
  'lib/analysis-report-decision.ts',
  'lib/analysis-report-formats.ts',
  'components/analyze/handover/ReportBlocks.tsx',
  'components/analyze/handover/ReportPages.tsx',
  'hooks/useAnalysisHandover.ts',
  'components/analyze/AnalysisHandover.tsx',
  'app/(app)/project/[projectId]/analyze/handover/page.tsx',
];

test.describe('no model call, nothing written (source guards)', () => {
  test('no file of the feature calls a model or the model route', () => {
    for (const rel of FEATURE) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/\/api\/gemini|callGemini|callModel|generateContent|usePlainWording|useStatementProposal|useAutoProcessNaming|fetchProcessNaming|runProjectCommand/);
    }
    // The text around the map is read with the model switched off, so not even a rewording is asked for.
    expect(read('hooks/useAnalysisHandover.ts')).toMatch(/useAroundTheMap\(\{[^}]*model: false/);
    // The map is drawn with no stored naming of a model: the engine's names only.
    expect(read('hooks/useAnalysisHandover.ts')).toContain('naming.applyNaming(naming.namingContextOf(signedSource.source, { engineVersion }), null, null)');
  });

  test('nothing is written: no Firestore write, no command, no store of an artefact', () => {
    for (const rel of FEATURE) {
      expect(read(rel), rel).not.toMatch(/\b(updateDoc|setDoc|addDoc|deleteDoc|writeBatch|storeArtefact|ensureQuote)\(|method: 'POST'/);
    }
  });

  test('the model and the files are pure: no fetch, no Firebase, no React', () => {
    for (const rel of ['lib/analysis-handover.ts', 'lib/analysis-handover-files.ts', 'lib/analysis-report-links.ts', 'lib/analysis-report-pages.ts', 'lib/analysis-report-decision.ts', 'lib/analysis-report-formats.ts']) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/fetch\(|firebase|from 'react'|localStorage/);
    }
  });

  test('the only server call the page may make on download is the signed audit pack, owner only, as in Delivery — and the page says so', () => {
    const ui = read('components/analyze/AnalysisHandover.tsx');
    // QA 2dc879a2c170 (de9b845c0f11, ccbb9c935d55): "nothing is sent" only when the audit pack is not chosen.
    expect(ui).toMatch(/formats\.has\('auditpack'\)\s*\?\s*'The signed audit pack is made by our server/);
    expect(ui).toContain("formats.has('auditpack') ? 'They go to your device only. The signed audit pack was made by our server");
    expect(ui).not.toMatch(/fetch\(/);
    expect(ui).toContain("const readerPack = f.key === 'auditpack' && !owner;");
    expect(ui).toContain("import('@/lib/audit-pack')");
  });

  test('the third ending and the Export entry lead to the same sub-page', () => {
    expect(read('components/analyze/AnalyzeBusiness.tsx')).toContain("handoverHref={analysisHandoverHref(projectId, 'business')}");
    const analyze = read('app/(app)/project/[projectId]/analyze/page.tsx');
    expect(analyze).toContain("'data-analyze-export-handover': ''");
    expect(analyze).toContain("router.push(analysisHandoverHref(projectId as string, 'it'))");
  });
});
