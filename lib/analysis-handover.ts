/**
 * "Take the analysis to your own tools" — the analysis handover of Analyze (release 3.5.5; mockup
 * `docs/roadmap/analysis-handover-mockup.html`, accepted by the owner on 28.11.2026; ROADMAP row 3.5.5).
 *
 * One document model, every format spelled from it. The page (`app/(app)/project/[projectId]/analyze/handover`)
 * gathers what Analyze already reads — the project and its signed run, the server's evidence of that run, the
 * engine's reading of the signed source (process, rules, open questions), the A–D lookup — into a
 * {@link HandoverInput}; this module turns it into the chapters ({@link handoverDocument}), the blocks every document
 * format prints ({@link handoverBlocks}: Word, Markdown, Confluence HTML and the preview the PDF is printed from), and
 * the three tables of the workbook and the CSV files ({@link handoverTables}). Nothing is computed twice and nothing
 * here asks anything: no model, no fetch, no write — the file is pure (`tests/analysis-handover.spec.ts`).
 *
 * What the document promises, and keeps:
 *   - **A restatement, not a signature.** The cover says that chapters 1–8 restate the signed run and that the
 *     document itself is not signed; appendix C says how to check a value against the run's audit pack.
 *   - **Level A–D is orientation** (`docs/ARCHITECTURE.md` §4): marked so in chapter 4, the workbook and the CSV,
 *     never called signed.
 *   - **No model text by default.** A narrative already stored with the run goes in only when the reader switches it
 *     on, marked with provider and model (`lib/ai-marking.ts`); nothing is generated for the handover.
 *   - **No code by default.** Line numbers only; the excerpts, when switched on, are masked (`screenProgramText`).
 *     Every text cell of every file is screened the same way, so a literal that looks like an e-mail address, a phone
 *     number or an IBAN never travels unmasked.
 *   - **No money, no decision, no view.** Amounts are Economics' (ADR-022) and are masked in a stored narrative; the
 *     route is a proposal; Business, IT and Management are views of the screen, never written into a file.
 */
import type { DocBlock, DocBlockAi } from '@/lib/requirements-export';
import type { EvidenceFinding } from '@/lib/abap/evidence-model';
import { gradeKey, isCustomerObject, type CloudReadinessGrade } from '@/lib/abap/abcd-classification';
import type { FamilyChipKind } from '@/lib/family-chips';
import { SCORE_BANDS_SOURCE, scoreBand, scoreBandsLine, type ScoreBreakdown } from '@/lib/clean-core-score';
import { accessUseOfKind, findingRows, kindLabel, SEVERITY_ORDER } from '@/lib/findings-view';
import { screenProgramText } from '@/lib/sensitive-text';
import { withoutUnapprovedMoney } from '@/lib/money-honesty';
import { successorSource, SUCCESSOR_SOURCE_LABEL } from '@/lib/successor-source';
import { TARGET_EDITION_NAMES } from '@/lib/sap-naming';

/* ------------------------------------------------------------------ the chapters */

export const HANDOVER_CHAPTERS = ['glance', 'process', 'rules', 'objects', 'score', 'limits', 'questions', 'route', 'appendix'] as const;
export type HandoverChapterKey = (typeof HANDOVER_CHAPTERS)[number];

/** How a chapter's statements came about — the mockup's six marks, each one of the family's chips (`lib/family-chips.ts`). */
export type HandoverProvenance = 'engine' | 'signed' | 'reconstructed' | 'orientation' | 'not-determined' | 'ai';

export const PROVENANCE_WORDS: Readonly<Record<HandoverProvenance, string>> = Object.freeze({
  engine: 'From the engine',
  signed: 'Signed run',
  reconstructed: 'Reconstructed',
  orientation: 'Orientation · not signed',
  'not-determined': 'Not determined',
  ai: 'AI-generated',
});

export const PROVENANCE_MEANING: Readonly<Record<HandoverProvenance, string>> = Object.freeze({
  engine: 'Read from the code by fixed rules. The same input gives the same result.',
  signed: 'A value that is in the signed run — check it against the audit pack.',
  reconstructed: 'The process as the code runs it; names and roles still for the business to confirm.',
  orientation: "The levels A–D: SAP's published lists applied to each object. Never signed.",
  'not-determined': 'The code cannot answer it. Said here, never guessed.',
  ai: 'Written by a language model, with provider and model.',
});

/** The chip each mark is shown as on the screen: one of the family's six, with a note where the word is narrower. */
export const PROVENANCE_CHIP: Readonly<Record<HandoverProvenance, { kind: FamilyChipKind; note?: string }>> = Object.freeze({
  engine: { kind: 'engine' },
  signed: { kind: 'signed', note: 'run' },
  reconstructed: { kind: 'engine', note: 'reconstructed' },
  orientation: { kind: 'engine', note: 'orientation · not signed' },
  'not-determined': { kind: 'not-determined' },
  ai: { kind: 'ai' },
});

export interface HandoverChapterSpec {
  key: HandoverChapterKey;
  /** `1`…`8`, or `A–C` for the appendix — fixed, so a reference to "chapter 6" holds whatever is left out. */
  number: string;
  title: string;
  /** The chapter's name on the choice page (the mockup's words), shorter than the heading where it can be. */
  label: string;
  /** The line on the choice page, before the input says more (`chapterDescription`). */
  description: string;
  provenance: HandoverProvenance;
}

export const HANDOVER_CHAPTER_SPECS: readonly HandoverChapterSpec[] = Object.freeze([
  { key: 'glance', number: '1', title: 'At a glance', label: 'At a glance', description: 'What it does, score and band, counts, route proposal, decision status. One page for management.', provenance: 'engine' },
  { key: 'process', number: '2', title: 'The process', label: 'The process', description: 'Figure 1 (the map, cut for A4), the main path step by step, where a case ends early — each with its lines.', provenance: 'reconstructed' },
  { key: 'rules', number: '3', title: 'Business rules and decision points', label: 'Business rules & decision points', description: 'Each rule with the value in the code and its lines — what a re-design must keep, change or drop.', provenance: 'engine' },
  { key: 'objects', number: '4', title: 'What it touches in SAP', label: 'What it touches in SAP', description: "Objects read, written and called, with Level A–D and SAP's named successor. Levels are orientation, never signed.", provenance: 'orientation' },
  { key: 'score', number: '5', title: 'The clean core score, explained', label: 'Clean core score explained', description: 'The deduction table that arrives at the score, findings by severity.', provenance: 'signed' },
  { key: 'limits', number: '6', title: 'Limits — what was not assessed', label: 'Limits — what was not assessed', description: 'The statements outside the engine’s checks, and which imports were not made.', provenance: 'not-determined' },
  { key: 'questions', number: '7', title: 'Open questions', label: 'Open questions', description: 'For the business and for IT, who answers and whether it blocks the decision.', provenance: 'not-determined' },
  { key: 'route', number: '8', title: 'Route proposal — not a decision', label: 'Route proposal', description: 'The route the fixed rules propose, its confidence, what it holds on and its limits. A proposal, not a decision.', provenance: 'signed' },
  { key: 'appendix', number: 'A–C', title: 'Appendix · evidence and verification', label: 'Appendix · Evidence and verification', description: 'Every finding with its lines, the statements not assessed, how to check the signed run.', provenance: 'signed' },
]);

export const chapterSpec = (key: HandoverChapterKey): HandoverChapterSpec => HANDOVER_CHAPTER_SPECS.find((c) => c.key === key)!;

/** The chapter's line on the choice page, with what this run holds where the input says it (the mockup's screen 2). */
export function chapterDescription(key: HandoverChapterKey, input: Pick<HandoverInput, 'process' | 'coverage' | 'imports' | 'route' | 'signedScore'>): string {
  const base = chapterSpec(key).description;
  if (key === 'process' && input.process?.steps.length) {
    return `Figure 1 (the map, cut for A4), the main path in ${input.process.steps.length === 1 ? '1 step' : `${input.process.steps.length} steps`}, where a case ends early — each with its lines.`;
  }
  if (key === 'score' && input.signedScore !== null) return `The deduction table that arrives at ${input.signedScore}, findings by severity.`;
  if (key === 'limits') {
    const n = input.coverage.gaps.reduce((s, g) => s + g.count, 0);
    const parts = [
      input.coverage.complete ? 'Every statement read was assessed' : `${input.coverage.gaps.length === 1 ? '1 kind' : `${input.coverage.gaps.length} kinds`}, ${n === 1 ? '1 statement' : `${n} statements`}`,
      !input.imports.usage && !input.imports.atc ? 'usage and ATC not imported' : !input.imports.usage ? 'usage not imported' : !input.imports.atc ? 'ATC not imported' : null,
    ].filter(Boolean);
    return `${parts.join('; ')}.`;
  }
  if (key === 'route' && input.route) {
    return `${input.route.route} · ${input.route.artefact}, confidence ${input.route.confidence} %, what it holds on, its limits. A proposal, not a decision.`;
  }
  return base;
}

/* ------------------------------------------------------------------ the input */

export interface HandoverAnchor {
  lineStart: number;
  lineEnd: number;
}

export interface HandoverInput {
  /** The project's name — the program, as the account named it. */
  program: string;
  /** The business title the header shows (`familyTitleOf`), or null where the program has none. */
  title: string | null;
  source: { fileName: string; lines: number | null; sha256: string | null };
  run: {
    id: string;
    /** When the analysis was signed (`modelCard.analysisTimestamp`), or null where the run does not say. */
    signedAt: string | null;
    /** The engine the run was made with; null for a run signed before the stamp existed. */
    engineVersion: string | null;
    /** The SAP catalog the run read (`modelCard.catalogVersion`, else the evidence route's snapshot key). */
    catalog: string | null;
    /** The target the run bound (`s4Deployment`). */
    target: 'public' | 'private' | null;
  };
  /** This release — the one that made the file. */
  appVersion: string;
  /** `YYYY-MM-DD`, the day the file is made. */
  createdOn: string;
  /** The engine's "In short", without codes (`businessInShort`). Empty when the code does not say. */
  inShort: string[];
  /** The score the run signed, or null. */
  signedScore: number | null;
  /** The deductions recomputed from the same findings with the run's rule (`scoreBreakdown`), or null. */
  breakdown: ScoreBreakdown | null;
  /** The signed run's findings, as the server's evidence route computes them with the run's inputs. */
  findings: readonly EvidenceFinding[];
  coverage: { complete: boolean; gaps: ReadonlyArray<{ label: string; count: number; firstLine: number }>; unassessed: ReadonlyArray<{ label: string; why: string; line: number }> };
  imports: { usage: boolean; atc: boolean };
  /** The engine's process reading of the signed source, or null when it could not be read. */
  process: {
    trigger: string | null;
    endsSentence: string | null;
    steps: ReadonlyArray<{ ref: string; name: string; sentence: string; anchors: readonly HandoverAnchor[] }>;
    ends: ReadonlyArray<{ label: string; detail: string | null; count: number }>;
    figure: { caption: string; parts: Array<{ caption: string; svg: string }> } | null;
    /** Flow nodes of the BPMN file, or null. */
    elements: number | null;
  } | null;
  /** The business rules (`readRules`), or null while they are not read. */
  rules: ReadonlyArray<{ id: string; text: string; values: readonly string[]; anchors: readonly HandoverAnchor[] }> | null;
  /** The decision points of the process description that are no numbered rule. */
  decisionPoints: ReadonlyArray<{ ref: string; where: string | null; condition: string; effect: string; anchors: readonly HandoverAnchor[] }>;
  /** Level A–D of each object use, keyed as `gradeKey(name, use)` writes it; null while it is looked up or when the lookup failed. */
  levels: Readonly<Record<string, CloudReadinessGrade>> | null;
  /** The open questions (`useOpenQuestions`), or null. */
  questions: ReadonlyArray<{ title: string; owner: string; blocks: boolean; anchors: readonly string[]; state: string }> | null;
  /** The route the signed run recorded, when the evidence adds up to it (`signedRouteReport`); null otherwise. */
  route: {
    route: string;
    artefact: string;
    confidence: number;
    rationale: string;
    holdsIf: readonly string[];
    limits: readonly string[];
  } | null;
  /** A narrative already stored with the run, with who wrote it — never generated here. Null when there is none. */
  narrative: { paragraphs: readonly string[]; ai: DocBlockAi; statement: string } | null;
}

export interface HandoverOptions {
  chapters: ReadonlySet<HandoverChapterKey>;
  /** Code excerpts in the appendix — off by default. */
  excerpts: boolean;
  /** The stored narrative as chapter 9 — off by default, and only where one is stored. */
  ai: boolean;
}

export const DEFAULT_HANDOVER_OPTIONS: HandoverOptions = Object.freeze({
  chapters: new Set<HandoverChapterKey>(HANDOVER_CHAPTERS),
  excerpts: false,
  ai: false,
});

/* ------------------------------------------------------------------ words */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A label inside a sentence: its first letter small, the rest (SAP, ABAP, API) as written. */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);
/** Masked: a literal that looks like personal data or a secret never leaves in a file. */
const mask = (text: string) => screenProgramText(String(text ?? ''));

export function linesWords(anchors: readonly HandoverAnchor[]): string {
  const words = [...new Set(anchors.map((a) => (a.lineEnd > a.lineStart ? `${a.lineStart}–${a.lineEnd}` : `${a.lineStart}`)))];
  if (!words.length) return 'not in the code';
  return `${words.length === 1 && !words[0].includes('–') ? 'line' : 'lines'} ${words.join(', ')}`;
}

const lineList = (lines: readonly number[]) => (lines.length ? `${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')}` : 'not in the code');

/** "2026-11-28 09:41 UTC" of an ISO time; the value as it came when it is no time. */
function timeWords(iso: string | null): string {
  if (!iso) return 'time not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const targetWords = (t: 'public' | 'private' | null) => (t ? TARGET_EDITION_NAMES[t] : 'Not determined — the run bound no target');

/* ------------------------------------------------------------------ objects */

export interface HandoverObject {
  name: string;
  use: string;
  level: CloudReadinessGrade | null;
  successor: string | null;
  namedBy: string | null;
  lines: number[];
  /** A Z/Y object of the program's own: no level (`isCustomerObject`). */
  own: boolean;
}

/** One row per SAP object and use, every line gathered — from the findings that name an object. */
export function handoverObjects(input: Pick<HandoverInput, 'findings' | 'levels'>): HandoverObject[] {
  const by = new Map<string, HandoverObject>();
  for (const f of input.findings) {
    if (!f.objectName) continue;
    const name = f.objectName.trim().toUpperCase();
    const access = accessUseOfKind(f.kind);
    const use = access === 'read' ? 'reads' : access === 'write' ? 'writes' : inSentence(kindLabel(f.kind, 1));
    const key = `${name}|${use}`;
    const row = by.get(key) ?? {
      name,
      use,
      level: null,
      successor: null,
      namedBy: null,
      lines: [],
      own: isCustomerObject(name),
    };
    if (!row.lines.includes(f.lineStart)) row.lines.push(f.lineStart);
    if (!row.successor && f.sapReplacement?.objectName) {
      row.successor = f.sapReplacement.objectName;
      const src = successorSource(f.sapReplacement.confidence);
      row.namedBy = src === 'unconfirmed' ? 'Candidate, not confirmed' : SUCCESSOR_SOURCE_LABEL[src];
    }
    if (input.levels) row.level = input.levels[gradeKey(name, access)] ?? row.level;
    by.set(key, row);
  }
  const rows = [...by.values()];
  for (const r of rows) r.lines.sort((a, b) => a - b);
  const rank: Record<string, number> = { D: 0, C: 1, B: 2, A: 3, Unknown: 4 };
  return rows.sort((a, b) => Number(a.own) - Number(b.own) || (rank[a.level ?? 'Unknown'] ?? 5) - (rank[b.level ?? 'Unknown'] ?? 5) || (a.lines[0] ?? 0) - (b.lines[0] ?? 0));
}

export function levelWords(o: Pick<HandoverObject, 'level' | 'own'>, levelsRead: boolean): string {
  if (o.own) return 'No level — own object';
  if (!levelsRead) return 'Not determined — the lookup did not answer';
  if (!o.level || o.level === 'Unknown') return 'Not determined';
  return o.level;
}

/* ------------------------------------------------------------------ findings */

export interface HandoverFindingRow {
  severity: string;
  finding: string;
  kind: string;
  object: string;
  lines: number[];
  recommendation: string;
  excerpts: string[];
}

export function handoverFindings(findings: readonly EvidenceFinding[]): HandoverFindingRow[] {
  return findingRows(findings).map((r) => ({
    severity: r.finding.severity,
    finding: kindLabel(r.finding.kind, 1),
    kind: r.finding.kind,
    object: r.finding.objectName?.trim() || '—',
    lines: r.lines,
    recommendation: r.finding.recommendation,
    excerpts: r.snippets,
  }));
}

/* ------------------------------------------------------------------ the cover */

/** What the cover says was left out — every chapter switched off, the excerpts, the AI text. */
export function leftOutWords(input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): string {
  const parts: string[] = [];
  const off = HANDOVER_CHAPTER_SPECS.filter((c) => !options.chapters.has(c.key));
  if (off.length) parts.push(`Chapters left out: ${off.map((c) => `${c.number} ${c.title}`).join('; ')}.`);
  parts.push(options.excerpts ? 'Code excerpts are in the appendix, with literals that look like personal data masked.' : 'Code excerpts (line numbers only).');
  parts.push(aiIncluded(input, options) ? 'The stored AI-written narrative is in chapter 9, marked.' : 'No AI-written text in this document.');
  return parts.join(' ');
}

export const aiIncluded = (input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): boolean => options.ai && input.narrative !== null;

/**
 * The cover's statement — what the file is. A restatement of the signed run; not signed itself; the levels never in
 * a signature; whether a model wrote any of it.
 */
export function coverStatement(input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): string {
  const has = (k: HandoverChapterKey) => options.chapters.has(k);
  return [
    'Where the statements in this document come from.',
    'The chapters restate the analysis run named above. The run — its findings, score, route and input fingerprint — is signed by the Clean-Core.io server; this document itself is not signed and can be edited.',
    `To check a value, compare it with the run's signed audit pack${has('appendix') ? ' (appendix C)' : ''}.`,
    `The levels A–D${has('objects') ? ' in chapter 4' : ''} are an orientation from SAP's published lists and are never part of a signature.`,
    aiIncluded(input, options)
      ? 'Chapter 9 was written by a language model and is marked with its provider and model; nothing else here was.'
      : 'Nothing here was written by a language model.',
    'The process is reconstructed from the code, not confirmed by the business. Owner, approval and version are for your own template.',
  ].join(' ');
}

/* ------------------------------------------------------------------ the document */

export interface HandoverChapter {
  key: HandoverChapterKey | 'ai';
  number: string;
  title: string;
  provenance: HandoverProvenance;
  blocks: DocBlock[];
}

export interface HandoverDocument {
  /** The document's name in the running head: `Z_MM_PO_APPROVAL · Analysis handover`. */
  name: string;
  cover: DocBlock[];
  contents: DocBlock[];
  chapters: HandoverChapter[];
  /** The line under every page: created on, from run. */
  footer: string;
}

const heading = (c: Pick<HandoverChapter, 'number' | 'title'>) => (c.number.length === 1 ? `${c.number} · ${c.title}` : c.title);

function sourceLine(p: HandoverProvenance): DocBlock {
  return { k: 'p', em: true, text: `Source: ${PROVENANCE_WORDS[p]}. ${PROVENANCE_MEANING[p]}` };
}

/** The document, chapter by chapter, with only the chapters the reader chose. */
export function handoverDocument(input: HandoverInput, options: HandoverOptions = DEFAULT_HANDOVER_OPTIONS): HandoverDocument {
  const has = (k: HandoverChapterKey) => options.chapters.has(k);
  const name = `${input.program} · Analysis handover`;
  const rows = handoverFindings(input.findings);
  const objects = handoverObjects(input);
  const notAssessed = input.coverage.gaps.reduce((n, g) => n + g.count, 0);

  /* cover */
  const cover: DocBlock[] = [
    {
      k: 'titlepage',
      title: input.title && input.title !== input.program ? `${input.title} — ${input.program}` : input.program,
      subtitle: 'Analysis handover — what the code does, what it touches in SAP and how far it is from clean core. Read from the code.',
      rows: [
        ['Source file', `${input.source.fileName}${input.source.lines !== null ? ` · ${plural(input.source.lines, 'line')}` : ''}`],
        ['Source digest (SHA-256)', input.source.sha256 ?? 'Not recorded'],
        ['Signed run', `${input.run.id} · ${timeWords(input.run.signedAt)}`],
        ['Engine', input.run.engineVersion ?? 'Not stamped (a run signed before the engine stamp)'],
        ['SAP catalog', input.run.catalog ?? 'Not recorded'],
        ['Target profile', `${targetWords(input.run.target)}${input.run.target ? ' (bound input of the run)' : ''}`],
        ['Created', `${input.createdOn} · by the signed-in account · Clean-Core.io ${input.appVersion}`],
        ['Left out', leftOutWords(input, options)],
      ],
      note: coverStatement(input, options),
    },
    { k: 'pagebreak' },
  ];

  const chapters: HandoverChapter[] = [];
  const push = (key: HandoverChapterKey | 'ai', blocks: DocBlock[], spec?: Partial<HandoverChapterSpec>) => {
    const base = key === 'ai' ? { number: '9', title: 'AI-written parts', provenance: 'ai' as HandoverProvenance } : chapterSpec(key);
    const c = { key, number: spec?.number ?? base.number, title: spec?.title ?? base.title, provenance: spec?.provenance ?? base.provenance };
    chapters.push({ ...c, blocks: [{ k: 'h', level: 2, text: heading(c), id: `ho-${key}` }, sourceLine(c.provenance), ...blocks, { k: 'pagebreak' }] });
  };

  /* 1 · at a glance */
  if (has('glance')) {
    const b: DocBlock[] = [];
    b.push(input.inShort.length
      ? { k: 'p', text: `What it does. ${input.inShort.join(' ')}` }
      : { k: 'p', text: 'What it does: not determined — the code does not say in a sentence what this program does. Chapter 2 shows it step by step.' });
    const sev = (s: string) => rows.filter((r) => r.severity === s).length;
    b.push({
      k: 'table',
      head: ['Figure', 'Value', 'Source'],
      rows: [
        ['Clean core score', input.signedScore === null ? 'Not determined — the run carries no score' : `${input.signedScore} of 100 · ${scoreBand(input.signedScore).label.toLowerCase()}`, PROVENANCE_WORDS.signed],
        ['Findings', `${rows.length} at ${plural(input.findings.length, 'place')} · ${sev('Critical')} critical, ${sev('High')} high`, PROVENANCE_WORDS.signed],
        ['Business rules', input.rules === null ? 'Not determined — the rules could not be read' : `${input.rules.length}, each with its value and lines`, PROVENANCE_WORDS.engine],
        ['Statements not assessed', input.coverage.complete ? 'None — every statement read was assessed' : `${notAssessed} · ${plural(input.coverage.gaps.length, 'kind')}`, PROVENANCE_WORDS['not-determined']],
      ],
    });
    if (input.breakdown && input.breakdown.lines.length) {
      const top = input.breakdown.lines.slice(0, 2).map((l) => `${inSentence(l.label)} (${l.count}, −${l.points} points)`);
      b.push({ k: 'h', level: 3, text: 'What carries the distance' });
      b.push({ k: 'p', text: `The largest deductions: ${top.join('; ')}.${input.breakdown.unassessedPoints ? ` What the engine could not assess takes ${input.breakdown.unassessedPoints} points more.` : ''}` });
    }
    b.push({ k: 'h', level: 3, text: 'The route the rules propose' });
    b.push({
      k: 'p',
      text: input.route
        ? `${input.route.route} · ${input.route.artefact}, confidence ${input.route.confidence} %. A proposal from fixed rules, recorded in the signed run${has('route') ? ' — chapter 8 says what it holds on' : ''}.`
        : 'Not determined — the evidence of this run does not add up to the route it recorded, so no route is restated here.',
    });
    b.push({ k: 'h', level: 3, text: 'Decision' });
    b.push({ k: 'p', text: 'Not determined in this document. It restates the analysis and carries no decision: keep, rebuild, move to standard or retire is decided on the Decide page. Costs are not part of the analysis.' });
    const blocking = (input.questions ?? []).filter((q) => q.blocks && q.state === 'open');
    if (blocking.length) {
      b.push({ k: 'h', level: 3, text: 'Before anyone re-designs' });
      b.push({ k: 'ul', items: blocking.slice(0, 3).map((q) => `${q.title} — ${q.owner} answers${q.anchors.length ? ` (${q.anchors.slice(0, 3).join(', ')})` : ''}.`) });
    }
    push('glance', b);
  }

  /* 2 · the process */
  if (has('process')) {
    const b: DocBlock[] = [];
    const p = input.process;
    if (!p) b.push({ k: 'p', text: 'Not determined — the process could not be read back from this source.' });
    else {
      b.push({ k: 'p', text: ['How a case goes, read from the code.', p.trigger, p.endsSentence].filter(Boolean).join(' ') });
      if (p.figure && p.figure.parts.length) b.push({ k: 'figure', caption: p.figure.caption, parts: p.figure.parts });
      b.push({ k: 'h', level: 3, text: `The main path${p.steps.length ? ` in ${plural(p.steps.length, 'step')}` : ''}` });
      if (p.steps.length) {
        b.push({ k: 'table', head: ['#', 'Step', 'What happens', 'Lines'], rows: p.steps.map((s) => [s.ref, s.name, s.sentence, linesWords(s.anchors)]), muted: [3] });
      } else b.push({ k: 'p', text: 'The code shows no step with a line to tell the path by.' });
      if (p.ends.length) {
        b.push({ k: 'h', level: 3, text: 'How a case ends' });
        b.push({ k: 'table', head: ['End', 'Detail', 'Ways'], rows: p.ends.map((e) => [e.label, e.detail ?? '—', String(e.count)]) });
      }
      b.push({ k: 'note', text: `The BPMN 2.0 file carries the whole map${p.elements !== null ? ` (${plural(p.elements, 'element')})` : ''}, every element with its line range. Reconstructed, not confirmed by the business.` });
    }
    push('process', b);
  }

  /* 3 · rules */
  if (has('rules')) {
    const b: DocBlock[] = [];
    if (input.rules === null) b.push({ k: 'p', text: 'Not determined — the business rules could not be read from this source.' });
    else if (!input.rules.length) b.push({ k: 'p', text: 'The code hard-codes no business rule the engine can name.' });
    else {
      b.push({ k: 'p', text: `${plural(input.rules.length, 'rule is', 'rules are')} fixed in the code. A re-design decides for each: keep, change or drop. The value is the one in the code; the business has to confirm it still holds.` });
      b.push({ k: 'table', head: ['Rule', 'What the code decides', 'Value in code', 'Lines'], rows: input.rules.map((r) => [r.id, r.text, r.values.length ? r.values.join(', ') : '—', linesWords(r.anchors)]), muted: [3] });
    }
    if (input.decisionPoints.length) {
      b.push({ k: 'h', level: 3, text: 'Decision points' });
      b.push({ k: 'p', text: 'Where the code branches on a condition that is no numbered rule, with the condition as written.' });
      b.push({ k: 'table', head: ['Decision point', 'Where', 'Condition', 'Then', 'Lines'], rows: input.decisionPoints.map((d) => [d.ref, d.where ?? '—', d.condition, d.effect, linesWords(d.anchors)]), muted: [4] });
    }
    push('rules', b);
  }

  /* 4 · objects */
  if (has('objects')) {
    const b: DocBlock[] = [];
    b.push({ k: 'p', text: `Each SAP object the code reads, writes or calls, with its clean core level for the target and the successor named for it. The levels are looked up in SAP's published lists${input.run.catalog ? ` (catalog ${input.run.catalog})` : ''}; they help plan, they are not evidence and are never signed.` });
    if (!objects.length) b.push({ k: 'p', text: 'The findings name no SAP object.' });
    else {
      b.push({
        k: 'table',
        head: ['Object', 'Use', 'Level A–D', 'Successor named', 'Named by', 'Lines'],
        rows: objects.map((o) => [o.name, o.use, levelWords(o, input.levels !== null), o.own ? 'Own object' : o.successor ?? 'None named', o.successor ? o.namedBy ?? '—' : '—', lineList(o.lines)]),
        muted: [5],
      });
    }
    push('objects', b);
  }

  /* 5 · score */
  if (has('score')) {
    const b: DocBlock[] = [];
    if (input.signedScore === null) b.push({ k: 'p', text: 'Not determined — the run carries no score.' });
    else {
      const band = scoreBand(input.signedScore);
      b.push({ k: 'p', strong: true, text: `${input.signedScore} of 100 — ${band.label.toLowerCase()}.` });
      b.push({ k: 'p', text: 'The score starts at 100; each kind of construct takes points off on its first occurrence and fewer on repeats, up to a cap. What the engine could not assess is never counted as clean.' });
      const bd = input.breakdown;
      if (bd && bd.score === input.signedScore) {
        b.push({
          k: 'table',
          head: ['What was found', 'Count', 'Points'],
          rows: [
            ...bd.lines.map((l) => [l.label, String(l.count), `−${l.points}`]),
            ...(bd.unassessedKinds ? [[`Kinds of statement not assessed${has('limits') ? ' (chapter 6)' : ''}`, String(bd.unassessedKinds), `−${bd.unassessedPoints}`]] : []),
            ...(bd.freeOwnTableWrites ? [[`Writes to the program's own Z/Y tables — free in ${TARGET_EDITION_NAMES.private}`, String(bd.freeOwnTableWrites), '0']] : []),
            ['Clean core score', '', String(bd.score)],
          ],
        });
      } else {
        b.push({ k: 'note', text: 'The deductions recomputed from the findings do not add up to the signed score, so only the signed score is restated here.' });
      }
      b.push({ k: 'h', level: 3, text: 'Bands' });
      b.push({ k: 'p', text: `${scoreBandsLine()}. Source: ${SCORE_BANDS_SOURCE}.` });
    }
    b.push({ k: 'h', level: 3, text: 'Findings by severity' });
    b.push({
      k: 'table',
      head: ['Severity', 'Findings', 'Example'],
      rows: SEVERITY_ORDER.map((s) => {
        const of = rows.filter((r) => r.severity === s);
        const ex = of[0];
        return [s, String(of.length), ex ? `${ex.finding}${ex.object !== '—' ? ` ${ex.object}` : ''} (${lineList(ex.lines.slice(0, 3))})` : '—'];
      }),
    });
    b.push({ k: 'p', text: `${plural(rows.length, 'finding')} at ${plural(input.findings.length, 'place')}.${has('appendix') ? ' Each with its lines in appendix A.' : ''}` });
    push('score', b);
  }

  /* 6 · limits */
  if (has('limits')) {
    const b: DocBlock[] = [];
    if (input.coverage.complete) b.push({ k: 'p', text: 'The engine assessed every statement it read.' });
    else {
      b.push({ k: 'p', text: 'Every statement below is outside the engine’s checks. Nobody has judged it either way — it is not a defect and not cleared.' });
      b.push({ k: 'table', head: ['Kind', 'Count', 'From line'], rows: input.coverage.gaps.map((g) => [g.label, String(g.count), `line ${g.firstLine}`]), muted: [2] });
    }
    const missing = [input.imports.usage ? null : 'usage data (SCMON, UPL or ST03N) — how often it runs is unknown', input.imports.atc ? null : "ATC results — SAP's own code check was not compared"].filter((x): x is string => x !== null);
    b.push({
      k: 'note',
      text: missing.length
        ? `Not imported in this run: ${missing.join('; ')}. Both can be added in Analyze ("Add evidence"); a new handover then carries them.`
        : 'Usage data and ATC results are imported for this project.',
    });
    push('limits', b);
  }

  /* 7 · questions */
  if (has('questions')) {
    const b: DocBlock[] = [];
    if (input.questions === null) b.push({ k: 'p', text: 'Not determined — the open questions could not be read.' });
    else if (!input.questions.length) b.push({ k: 'p', text: 'The code raises no question the engine can name.' });
    else {
      b.push({ k: 'p', text: 'What the code cannot answer, who answers it, and whether it blocks the decision.' });
      b.push({
        k: 'table',
        head: ['Question', 'Who answers', 'Blocks the decision', 'Lines', 'State'],
        rows: input.questions.map((q) => [q.title, q.owner, q.blocks ? 'Yes' : 'No', q.anchors.length ? q.anchors.slice(0, 4).join(', ') + (q.anchors.length > 4 ? ` +${q.anchors.length - 4}` : '') : '—', q.state]),
        muted: [3],
      });
    }
    push('questions', b);
  }

  /* 8 · route */
  if (has('route')) {
    const b: DocBlock[] = [];
    b.push({ k: 'p', text: 'Where a rebuilt version would live, as the fixed routing rules propose it for the bound target. It is not a decision: whether to keep, rebuild, move to standard or retire is still open.' });
    if (!input.route) b.push({ k: 'p', text: 'Not determined — the evidence of this run does not add up to the route it recorded, so no route is restated here.' });
    else {
      b.push({ k: 'table', head: ['', ''], rows: [
        ['Proposed route', input.route.route],
        ['Target artefact', input.route.artefact],
        ['Confidence', `${input.route.confidence} % — the router's, from the findings it counts`],
        ['Why', input.route.rationale],
      ] });
      if (input.route.holdsIf.length) {
        b.push({ k: 'h', level: 3, text: 'Holds if' });
        b.push({ k: 'ul', items: [...input.route.holdsIf] });
      }
      if (input.route.limits.length) {
        b.push({ k: 'h', level: 3, text: 'Limits of this proposal' });
        b.push({ k: 'ul', items: [...input.route.limits] });
      }
    }
    push('route', b);
  }

  /* 9 · AI-written parts — only a narrative already stored, only when switched on */
  if (aiIncluded(input, options) && input.narrative) {
    const n = input.narrative;
    push('ai', [
      { k: 'p', text: `${n.statement}. Written by a language model when the analysis ran; not checked against the code by this document.` },
      ...n.paragraphs.map((t): DocBlock => ({ k: 'p', text: withoutUnapprovedMoney(t), ai: n.ai })),
    ]);
  }

  /* appendix */
  if (has('appendix')) {
    const b: DocBlock[] = [];
    b.push({ k: 'h', level: 3, text: 'Appendix A · Evidence list' });
    if (!rows.length) b.push({ k: 'p', text: 'The run carries no finding.' });
    else b.push({ k: 'table', head: ['Severity', 'Finding', 'Object', 'Lines'], rows: rows.map((r) => [r.severity, r.finding, r.object, lineList(r.lines)]), muted: [3] });
    if (options.excerpts) {
      const items = rows.flatMap((r) => r.excerpts.slice(0, 2).map((q, i) => ({ label: `${r.finding} ${r.object !== '—' ? r.object : ''} · line ${r.lines[i] ?? r.lines[0]}`.replace(/\s+/g, ' '), quote: mask(q) })));
      if (items.length) b.push({ k: 'code', items });
    } else b.push({ k: 'note', text: 'Code excerpts left out (chosen on export): the line numbers point into the source file.' });
    b.push({ k: 'h', level: 3, text: 'Appendix B · Statements not assessed' });
    if (!input.coverage.unassessed.length) b.push({ k: 'p', text: 'None.' });
    else b.push({ k: 'table', head: ['Line', 'What', 'Why it is not assessed'], rows: input.coverage.unassessed.map((u) => [`line ${u.line}`, u.label, u.why]) });
    b.push({ k: 'h', level: 3, text: 'Appendix C · How to verify the signed run' });
    b.push({
      k: 'ol',
      items: [
        "Download the run's signed audit pack (Delivery, or with this handover). It carries the findings, the decision record, the route and the input fingerprint, with SHA-256 hashes and the signature.",
        'Open clean-core.io/verify-pack and drop the ZIP — or run node scripts/verify-pack.mjs <pack.zip> offline with the published public key.',
        `Compare: source digest ${input.source.sha256 ?? 'not recorded'}, run ${input.run.id}${input.signedScore !== null ? `, score ${input.signedScore}` : ''}${input.route ? `, route ${input.route.route}` : ''}. If they agree, the signed values of this document restate the signed run.`,
      ],
    });
    b.push({ k: 'note', text: 'What the pack does not carry, by design: the levels A–D, the business words of the process and the rules, this document\'s layout. They are read again from the same source by the same engine and give the same result for the same engine version.' });
    push('appendix', b);
  }

  /* contents and how to read */
  const contents: DocBlock[] = [
    { k: 'toc', items: chapters.map((c) => ({ level: 1 as const, text: heading(c) })) },
    { k: 'h', level: 2, text: 'How to read this document' },
    { k: 'p', text: `Every chapter has a source mark. A line reference such as "line 240" points into ${input.source.fileName}; BR-009 names a business rule of chapter 3.` },
    {
      k: 'table',
      head: ['Mark', 'Meaning'],
      rows: (Object.keys(PROVENANCE_WORDS) as HandoverProvenance[]).map((p) => [
        PROVENANCE_WORDS[p],
        p === 'ai' && !aiIncluded(input, options) ? `${PROVENANCE_MEANING[p]} Not used in this document.` : PROVENANCE_MEANING[p],
      ]),
    },
    { k: 'pagebreak' },
  ];

  return { name, cover, contents, chapters, footer: `Created ${input.createdOn} from ${input.run.id} · Clean-Core.io ${input.appVersion}` };
}

/**
 * The blocks every document format prints — cover, contents, the chosen chapters — screened: a literal that looks
 * like personal data or a secret is masked in every text, the figure's markup aside (it is our own, escaped).
 */
export function handoverBlocks(doc: HandoverDocument): DocBlock[] {
  const all: DocBlock[] = [...doc.cover, ...doc.contents, ...doc.chapters.flatMap((c) => c.blocks)];
  // The last chapter ends the document: no empty page after it.
  while (all.length && all[all.length - 1].k === 'pagebreak') all.pop();
  return all.map(screenBlock);
}

function screenBlock(b: DocBlock): DocBlock {
  switch (b.k) {
    case 'h':
    case 'p':
    case 'note':
    case 'rich':
      return { ...b, text: mask(b.text) };
    case 'table':
      return { ...b, head: b.head.map(mask), rows: b.rows.map((r) => r.map(mask)) };
    case 'kv':
      return { ...b, items: b.items.map(([k, v]) => [mask(k), mask(v)] as [string, string]) };
    case 'ol':
    case 'ul':
      return { ...b, items: b.items.map(mask) } as DocBlock;
    case 'code':
      return { ...b, items: b.items.map((i) => ({ label: mask(i.label), quote: mask(i.quote) })) };
    case 'titlepage':
      return { ...b, title: mask(b.title), subtitle: mask(b.subtitle), note: mask(b.note), rows: b.rows.map(([k, v]) => [mask(k), mask(v)] as [string, string]) };
    case 'toc':
      return { ...b, items: b.items.map((i) => ({ ...i, text: mask(i.text) })) };
    default:
      return b;
  }
}

/* ------------------------------------------------------------------ the tables */

export interface HandoverTable {
  /** The sheet's name and the CSV file's suffix. */
  name: 'SAP objects' | 'Business rules' | 'Findings';
  slug: 'sap-objects' | 'business-rules' | 'findings';
  head: string[];
  rows: string[][];
}

/**
 * The three tables of the workbook and the CSV files: SAP objects (use, level, successor, lines), business rules,
 * findings. Every cell screened like the document's text. The level column says in its header that it is orientation.
 */
export function handoverTables(input: HandoverInput, options: Pick<HandoverOptions, 'excerpts'> = { excerpts: false }): HandoverTable[] {
  const objects = handoverObjects(input);
  const findings = handoverFindings(input.findings);
  const cells = (rows: string[][]) => rows.map((r) => r.map(mask));
  const tables: HandoverTable[] = [
    {
      name: 'SAP objects',
      slug: 'sap-objects',
      head: ['SAP object', 'Use', 'Level A–D (orientation, not signed)', 'Successor named', 'Named by', 'Lines'],
      rows: cells(objects.map((o) => [o.name, o.use, levelWords(o, input.levels !== null), o.own ? 'Own object' : o.successor ?? 'None named', o.successor ? o.namedBy ?? '' : '', o.lines.join(', ')])),
    },
    {
      name: 'Business rules',
      slug: 'business-rules',
      head: ['Rule', 'What the code decides', 'Value in code', 'Lines'],
      rows: cells((input.rules ?? []).map((r) => [r.id, r.text, r.values.join(', '), linesWords(r.anchors).replace(/^lines? /, '')])),
    },
    {
      name: 'Findings',
      slug: 'findings',
      head: ['Severity', 'Finding', 'Kind', 'Object', 'Lines', 'Places', 'Recommendation', ...(options.excerpts ? ['Excerpt'] : [])],
      rows: cells(findings.map((f) => [f.severity, f.finding, f.kind, f.object, f.lines.join(', '), String(f.lines.length), f.recommendation, ...(options.excerpts ? [f.excerpts[0] ?? ''] : [])])),
    },
  ];
  // Every row says where it comes from (QA review of 2dc879a2c170, 319da6cdcccb): a CSV travels without the page and
  // without the workbook's properties, so the run, the source digest and that the file is not signed stand in it.
  const provenance = [input.run.id, input.source.sha256 ?? 'not recorded', HANDOVER_FILE_STATUS];
  return tables.map((t) => ({ ...t, head: [...t.head, ...HANDOVER_PROVENANCE_COLUMNS], rows: t.rows.map((r) => [...r, ...provenance]) }));
}

/** The columns every table row ends with: which signed run it restates, from which source, and what the file is. */
export const HANDOVER_PROVENANCE_COLUMNS = ['Signed run restated', 'Source SHA-256', 'This file'] as const;
export const HANDOVER_FILE_STATUS = 'Not signed — a restatement of the signed run; check it against the audit pack';

/** The note every table file carries in its first line or its properties. */
export const HANDOVER_TABLES_NOTE =
  'Clean-Core.io analysis handover. Findings restate the signed run; the levels A–D are orientation from SAP\'s published lists and never signed; this file itself is not signed.';
