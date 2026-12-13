/**
 * "Take the analysis to your own tools" — the analysis report of Analyze. Release 3.5.5 built the handover (mockup
 * `docs/roadmap/analysis-handover-mockup.html`); the report v2 rebuilt it (mockup
 * `docs/roadmap/analysis-handover-v2-mockup.html`, owner request and acceptance 13.12.2026).
 *
 * One document model, every format spelled from it. The page (`app/(app)/project/[projectId]/analyze/handover`)
 * gathers what Analyze already reads — the project and its signed run, the server's evidence of that run, the
 * engine's reading of the signed source (process, rules, open questions), the A–D lookup, the decision record's state
 * and the one next step — into a {@link HandoverInput}; this module turns it into the chapters
 * ({@link handoverDocument}). Each chapter carries two spellings of the same content:
 *
 *   - `report` — the report blocks ({@link ReportBlock}): the document blocks plus the report's own pieces (the
 *     verdict, the four figures, the waterfall from 100 to the score, the levels bar, the step table, the finding
 *     cards, the decision box). The page's A4 preview and the PDF are drawn from these.
 *   - `blocks` — the same content lowered to the document blocks every file format prints
 *     ({@link handoverBlocks}: Word, Markdown, Confluence HTML), so a generator that knows only `DocBlock` prints all
 *     of it ({@link lowerReportBlock}).
 *
 * The three tables of the workbook and the CSV files come from {@link handoverTables}. Nothing is computed twice and
 * nothing here asks anything: no model, no fetch, no write — the file is pure (`tests/analysis-handover.spec.ts`).
 *
 * What the document promises, and keeps:
 *   - **A restatement, not a signature.** The cover says in one line that the document restates the signed run and is
 *     not signed; the closing page "About this document" says it in full and how to check a value against the run's
 *     audit pack.
 *   - **Level A–D is orientation** (`docs/ARCHITECTURE.md` §4): marked "Orientation · not signed" wherever it
 *     appears, in the workbook and the CSV too, never called signed, never in the audit pack.
 *   - **No model text by default.** A narrative already stored with the run goes in only when the reader switches it
 *     on, marked with provider and model (`lib/ai-marking.ts`); nothing is generated for the report.
 *   - **No code by default.** Line numbers only; the excerpts, when switched on, are masked (`screenProgramText`).
 *     Every text of every file is screened the same way.
 *   - **No money, no decision, no view, no address.** Amounts are Economics' (ADR-022); the route is a proposal and
 *     the decision's state is reported, never taken; Business, IT and Management are views of the screen and the
 *     reader preset is page state — neither is written into a file; the project's address is not printed ("in
 *     Clean-Core.io › Decide").
 *   - **Not determined is said.** A statement the engine did not assess is shown as such — hatched in the waterfall,
 *     counted per step — never hidden and never counted as clean.
 *   - **Only what the engine produces.** No work packages and no per-question route sensitivity: the engine does not
 *     compute them (owner, 13.12.2026), so the report neither shows nor promises them.
 */
import type { DocBlock, DocBlockAi } from '@/lib/requirements-export';
import type { EvidenceFinding } from '@/lib/abap/evidence-model';
import { gradeKey, isCustomerObject, type CloudReadinessGrade } from '@/lib/abap/abcd-classification';
import type { FamilyChipKind } from '@/lib/family-chips';
import { isFreeUnder, SCORE_BANDS_SOURCE, scoreBand, scoreBandsLine, type ScoreBreakdown } from '@/lib/clean-core-score';
import { accessUseOfKind, calmRecommendation, findingRows, kindLabel, SEVERITY_ORDER } from '@/lib/findings-view';
import { screenProgramText } from '@/lib/sensitive-text';
import { withoutUnapprovedMoney } from '@/lib/money-honesty';
import { successorSource, SUCCESSOR_SOURCE_LABEL } from '@/lib/successor-source';
import { CLOUD_ERP_PRIVATE, PUBLIC_EDITION, sapNamesForDisplay, TARGET_EDITION_NAMES } from '@/lib/sap-naming';
import { decisionQuestion } from '@/lib/decision-options';
import { CLEAN_CORE_LEVEL } from '@/lib/clean-core-level';
import { findingPlaces, linkSteps, severityRank, stepWords, type StepLinks } from '@/lib/analysis-report-links';

/* ------------------------------------------------------------------ the chapters */

/**
 * The chapters of the report, in the order they print (mockup v2). The cover is always first; the executive summary,
 * the next-step page and "About this document" are in every edition; the others are chosen by the reader preset and
 * adjustable one fold deeper. `ai` (the stored narrative) is not here: it is an option, not a chapter to choose.
 */
export const HANDOVER_CHAPTERS = ['summary', 'process', 'rules', 'findings', 'objects', 'limits', 'next', 'about', 'appendix'] as const;
export type HandoverChapterKey = (typeof HANDOVER_CHAPTERS)[number];

/**
 * The 3.5.5 chapter keys, still accepted in {@link HandoverOptions.chapters}: each names the v2 chapter that holds
 * its content now (the score moved into the summary and the findings, the questions into the limits, the route into
 * the next step).
 */
export type LegacyHandoverChapterKey = 'glance' | 'score' | 'questions' | 'route';
export const LEGACY_CHAPTER_KEY: Readonly<Record<LegacyHandoverChapterKey, HandoverChapterKey>> = Object.freeze({
  glance: 'summary',
  score: 'findings',
  questions: 'limits',
  route: 'next',
});

/** The chapters every edition carries; the reader cannot leave them out. */
export const FIXED_CHAPTERS: ReadonlySet<HandoverChapterKey> = new Set<HandoverChapterKey>(['summary', 'next', 'about']);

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
  /** `1`…`7`, `i` for About, `A` for the appendix — fixed, so a reference to "chapter 5" holds whatever is left out. */
  number: string;
  title: string;
  /** The chapter's name in "Adjust chapters" (the mockup's words), shorter than the heading where it can be. */
  label: string;
  /** One line on what the chapter holds, before the input says more (`chapterDescription`). */
  description: string;
  provenance: HandoverProvenance;
  /** In every edition. */
  fixed: boolean;
}

export const HANDOVER_CHAPTER_SPECS: readonly HandoverChapterSpec[] = Object.freeze([
  { key: 'summary', number: '1', title: 'Executive summary', label: 'Executive summary', description: 'The answer, four figures, what carries the distance from 100, where the SAP objects stand, the route and where the decision stands.', provenance: 'engine', fixed: true },
  { key: 'process', number: '2', title: 'The process — and where clean core breaks', label: 'The process — where clean core breaks', description: 'Figure 1, then each step with the rules and findings in its lines.', provenance: 'reconstructed', fixed: false },
  { key: 'rules', number: '3', title: 'Business rules fixed in the code', label: 'Business rules', description: 'Each rule with the value in the code, its step and its lines — what a re-design must keep, change or drop.', provenance: 'engine', fixed: false },
  { key: 'findings', number: '4', title: 'Findings — and what replaces them', label: 'Findings and what replaces them', description: "The findings that carry the score, each with the engine's recommendation and the successor SAP names; all findings by severity.", provenance: 'signed', fixed: false },
  { key: 'objects', number: '5', title: 'What it touches in SAP', label: 'What it touches in SAP (A–D)', description: "Objects read, written and called, with Level A–D and SAP's named successor. Levels are orientation, never signed.", provenance: 'orientation', fixed: false },
  { key: 'limits', number: '6', title: 'Limits and open questions', label: 'Limits and open questions', description: 'The statements outside the engine’s checks, the imports not made, and the questions the code cannot answer.', provenance: 'not-determined', fixed: false },
  { key: 'next', number: '7', title: 'Ready to decide? The next step', label: 'Ready to decide? The next step', description: 'Where the decision stands, what has to be true first, the route the rules propose and where the decision is taken.', provenance: 'engine', fixed: true },
  { key: 'about', number: 'i', title: 'About this document', label: 'About this document', description: 'What the document is, the marks, how to verify the signed values, what this edition contains.', provenance: 'engine', fixed: true },
  { key: 'appendix', number: 'A', title: 'Appendix A · Evidence list', label: 'Appendix A · evidence list', description: 'Every finding of the signed run with its lines, step and recommendation; the statements not assessed.', provenance: 'signed', fixed: false },
]);

export const chapterSpec = (key: HandoverChapterKey): HandoverChapterSpec => HANDOVER_CHAPTER_SPECS.find((c) => c.key === key)!;

/* ------------------------------------------------------------------ the reader presets */

/**
 * "Who will read it?" — one choice instead of nineteen (mockup v2, owner Q1: purpose names). A preset is a set of
 * chapters; the reader's view in the address only preselects one (Management → Steering brief, Business → Process
 * handover, IT → Technical evidence). It lives in the page's state: never stored and never written into a file — the
 * file says what it contains ("chapters 1, 2, 3, 7"), never for whom.
 */
export const HANDOVER_PRESETS = ['brief', 'process', 'technical', 'complete'] as const;
export type HandoverPreset = (typeof HANDOVER_PRESETS)[number];

export const PRESET_CHAPTERS: Readonly<Record<HandoverPreset, readonly HandoverChapterKey[]>> = Object.freeze({
  brief: ['summary', 'next', 'about'],
  process: ['summary', 'process', 'rules', 'next', 'about'],
  technical: ['summary', 'findings', 'objects', 'limits', 'next', 'about', 'appendix'],
  complete: [...HANDOVER_CHAPTERS],
});

export const PRESET_NAME: Readonly<Record<HandoverPreset | 'custom', string>> = Object.freeze({
  brief: 'Steering brief',
  process: 'Process handover',
  technical: 'Technical evidence',
  complete: 'Complete report',
  custom: 'Your selection',
});

/** The preset a view of the screen preselects; Business when the address names none. */
export function presetOfView(view: string | null | undefined): HandoverPreset {
  const v = (view ?? '').toLowerCase();
  return v === 'management' ? 'brief' : v === 'it' ? 'technical' : 'process';
}

/** The preset a set of chapters is, or `custom`. */
export function presetOfChapters(chapters: ReadonlySet<string>): HandoverPreset | 'custom' {
  const own = [...chapters].filter((k) => (HANDOVER_CHAPTERS as readonly string[]).includes(k));
  return HANDOVER_PRESETS.find((p) => PRESET_CHAPTERS[p].length === own.length && PRESET_CHAPTERS[p].every((k) => chapters.has(k))) ?? 'custom';
}

/** What a preset holds, in one line, with this run's counts where they help (the mockup's preset cards). */
export function presetDescription(preset: HandoverPreset, input: Pick<HandoverInput, 'rules'>): string {
  switch (preset) {
    case 'brief':
      return 'The answer, the distance, what decides it.';
    case 'process':
      return input.rules ? `The process, ${plural(input.rules.length, 'rule')}, where clean core breaks.` : 'The process, its rules, where clean core breaks.';
    case 'technical':
      return 'Findings with fixes, objects A–D, limits.';
    default:
      return 'Everything, with the evidence list.';
  }
}

/** The chapter's line in "Adjust chapters", with what this run holds where the input says it. */
export function chapterDescription(key: HandoverChapterKey, input: Pick<HandoverInput, 'process' | 'coverage' | 'imports' | 'route' | 'signedScore'>): string {
  const base = chapterSpec(key).description;
  if (key === 'process' && input.process?.steps.length) {
    return `Figure 1, then ${plural(input.process.steps.length, 'step')}, each with the rules and findings in its lines.`;
  }
  if (key === 'findings' && input.signedScore !== null) return `What takes ${100 - input.signedScore} points off the score, each with the engine's recommendation and SAP's successor; all findings by severity.`;
  if (key === 'limits') {
    const n = input.coverage.gaps.reduce((s, g) => s + g.count, 0);
    const parts = [
      input.coverage.complete ? 'Every statement read was assessed' : `${plural(input.coverage.gaps.length, 'kind')}, ${plural(n, 'statement')} not assessed`,
      !input.imports.usage && !input.imports.atc ? 'usage and ATC not imported' : !input.imports.usage ? 'usage not imported' : !input.imports.atc ? 'ATC not imported' : null,
      'the open questions',
    ].filter(Boolean);
    return `${parts.join('; ')}.`;
  }
  if (key === 'next' && input.route) {
    return `Where the decision stands, what has to be true first, the route (${input.route.route}, confidence ${input.route.confidence} %) and where the decision is taken.`;
  }
  return base;
}

/* ------------------------------------------------------------------ the input */

export interface HandoverAnchor {
  lineStart: number;
  lineEnd: number;
}

/** Where the program decision stands, as the decision record says it today (`decisionOfRead`). Never the report's. */
export interface HandoverDecisionState {
  stage: 'not-decided' | 'chosen' | 'confirmed' | 'outdated';
  /** The option's name (`DECISION_OPTION_LABELS`), or null while none is chosen. */
  option: string | null;
}

/** The one next step of the program (`lib/next-step-rule.ts`), in words — never the project's address. */
export interface HandoverNextStep {
  /** The action's words ("Decide: keep, rebuild, move or retire"), or the quiet line's when nothing waits. */
  label: string;
  /** Where in Clean-Core.io it is taken: "Decide", "Design", "Analyze", … */
  place: string;
  /** One line beside the action, or null. */
  note: string | null;
  /** Nothing waits: `label` is a statement ("Done: Retire builds nothing"), not an action. */
  quiet: boolean;
  /** The step is the decision (decide, record it, decide again). */
  decision: boolean;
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
  /** v2: where the decision stands on the day the file is made; null or absent when it could not be read. */
  decision?: HandoverDecisionState | null;
  /** v2: the program's one next step; null or absent when it could not be worked out. */
  nextStep?: HandoverNextStep | null;
}

export interface HandoverOptions {
  /** The chapters chosen; the fixed ones are in every edition whatever this says. 3.5.5 keys are mapped. */
  chapters: ReadonlySet<HandoverChapterKey | LegacyHandoverChapterKey>;
  /** Code excerpts in the appendix — off by default. */
  excerpts: boolean;
  /** The stored narrative as chapter 8 — off by default, and only where one is stored. */
  ai: boolean;
}

export const DEFAULT_HANDOVER_OPTIONS: HandoverOptions = Object.freeze({
  chapters: new Set<HandoverChapterKey>(HANDOVER_CHAPTERS),
  excerpts: false,
  ai: false,
});

/** What the document is made with beyond the reader's choice: the page numbers, when the pages are known. */
export interface HandoverLayout {
  /**
   * The page each chapter starts on (`cover` is 1), from the paginator (`lib/analysis-report-pages.ts`). With it, a
   * cross-reference reads "page 6" (the preview and the PDF); without it, "chapter 5" (Word, Markdown, Confluence).
   */
  pageOf?: Readonly<Record<string, number>> | null;
}

/** The chapters an edition holds: the chosen ones, legacy keys mapped, the fixed ones always. */
export function editionChapters(options: Pick<HandoverOptions, 'chapters'>): Set<HandoverChapterKey> {
  const out = new Set<HandoverChapterKey>(FIXED_CHAPTERS);
  for (const k of options.chapters) {
    if ((HANDOVER_CHAPTERS as readonly string[]).includes(k)) out.add(k as HandoverChapterKey);
    else if (k in LEGACY_CHAPTER_KEY) out.add(LEGACY_CHAPTER_KEY[k as LegacyHandoverChapterKey]);
  }
  return out;
}

/* ------------------------------------------------------------------ words */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A label inside a sentence: its first letter small, the rest (SAP, ABAP, API) as written. */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Masked: a literal that looks like personal data or a secret never leaves in a file. */
const mask = (text: string) => screenProgramText(String(text ?? ''));
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

export function linesWords(anchors: readonly HandoverAnchor[]): string {
  const words = [...new Set(anchors.map((a) => (a.lineEnd > a.lineStart ? `${a.lineStart}–${a.lineEnd}` : `${a.lineStart}`)))];
  if (!words.length) return 'not in the code';
  return `${words.length === 1 && !words[0].includes('–') ? 'line' : 'lines'} ${words.join(', ')}`;
}

/** "103–131, 190–230" — the ranges only, for a column headed "Lines". */
const rangesWords = (anchors: readonly HandoverAnchor[]) => linesWords(anchors).replace(/^lines? /, '');

/** The first few lines and "…" — for a narrow column. */
const fewLines = (lines: readonly number[], n = 3) => (lines.length > n ? `${lines.slice(0, n).join(', ')} …` : lines.join(', ') || '—');

/** "2026-11-28 09:41 UTC" of an ISO time; the value as it came when it is no time. */
function timeWords(iso: string | null): string {
  if (!iso) return 'time not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** "28 Nov 2026" of an ISO time, or the words for none. */
function dayWords(iso: string | null): string {
  if (!iso) return 'date not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const targetWords = (t: 'public' | 'private' | null) => (t ? TARGET_EDITION_NAMES[t] : 'Not determined — the run bound no target');

/** A SHA-256 shortened for a cover: the first eight and the last seven characters. */
const shortDigest = (sha: string | null) => (sha && sha.length > 20 ? `${sha.slice(0, 8)}…${sha.slice(-7)}` : sha ?? 'not recorded');

/**
 * The engine's recommendation as a report quotes it: without shouting (`calmRecommendation`), the platform names as
 * the reader sees them today, and the edition the run bound named where the engine wrote a generic "S/4HANA Cloud".
 * The edition names an older engine wrote ("S/4HANA Private Cloud", "S/4HANA Public Cloud", "S/4HANA Cloud (Public
 * Edition)") read by today's names; an edition named outright is never renamed to the bound one. The route's reasons
 * are quoted the same way. Display only — the signed wording is in the audit pack.
 */
export function reportRecommendation(text: string, target: 'public' | 'private' | null): string {
  let out = sapNamesForDisplay(calmRecommendation(String(text ?? '')))
    .replace(/(?:SAP )?S\/4HANA Private Cloud/g, CLOUD_ERP_PRIVATE)
    .replace(/(?:SAP )?S\/4HANA (?:Public Cloud|Cloud \(Public Edition\))/g, PUBLIC_EDITION);
  if (target) out = out.replace(/(?:SAP )?S\/4HANA Cloud(?!,? \(?(?:Public|Private))/g, TARGET_EDITION_NAMES[target]);
  return out;
}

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
    for (const l of findingPlaces(f)) if (!row.lines.includes(l)) row.lines.push(l);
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

/** How the object uses stand by level — the summary's bar (orientation, never signed). */
export interface LevelDistribution {
  A: number;
  B: number;
  C: number;
  D: number;
  /** SAP objects whose level could not be determined. */
  unknown: number;
  /** The program's own Z/Y objects: no level. */
  own: number;
  /** Object uses in all. */
  uses: number;
  /** Distinct SAP objects (not own), and how many of them have a successor named. */
  sapObjects: number;
  withSuccessor: number;
  /** False while the lookup did not answer: every SAP object is then `unknown`. */
  read: boolean;
}

export function levelDistribution(input: Pick<HandoverInput, 'findings' | 'levels'>): LevelDistribution {
  const rows = handoverObjects(input);
  const d: LevelDistribution = { A: 0, B: 0, C: 0, D: 0, unknown: 0, own: 0, uses: rows.length, sapObjects: 0, withSuccessor: 0, read: input.levels !== null };
  for (const r of rows) {
    if (r.own) d.own += 1;
    else if (r.level && r.level !== 'Unknown') d[r.level] += 1;
    else d.unknown += 1;
  }
  const sap = new Map<string, boolean>();
  for (const r of rows) if (!r.own) sap.set(r.name, (sap.get(r.name) ?? false) || r.successor !== null);
  d.sapObjects = sap.size;
  d.withSuccessor = [...sap.values()].filter(Boolean).length;
  return d;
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
  /** v2: the successor SAP names for the object, or null. */
  successor?: string | null;
  /** v2: who named it ("SAP catalog", "Candidate, not confirmed"), or null. */
  namedBy?: string | null;
}

export function handoverFindings(findings: readonly EvidenceFinding[]): HandoverFindingRow[] {
  return findingRows(findings).map((r) => {
    const replacement = r.finding.sapReplacement?.objectName ? r.finding.sapReplacement : null;
    const src = replacement ? successorSource(replacement.confidence) : null;
    return {
      severity: r.finding.severity,
      finding: kindLabel(r.finding.kind, 1),
      kind: r.finding.kind,
      object: r.finding.objectName?.trim() || '—',
      lines: r.lines,
      recommendation: r.finding.recommendation,
      excerpts: r.snippets,
      successor: replacement?.objectName ?? null,
      namedBy: src === null ? null : src === 'unconfirmed' ? 'Candidate, not confirmed' : SUCCESSOR_SOURCE_LABEL[src],
    };
  });
}

/** The deductions restate the signed score only when they arrive at it. */
const matchingBreakdown = (input: Pick<HandoverInput, 'breakdown' | 'signedScore'>): ScoreBreakdown | null =>
  input.breakdown && input.signedScore !== null && input.breakdown.score === input.signedScore ? input.breakdown : null;

/**
 * The findings of one deduction kind, as the score counts them: an enhancement without its BAdI implementations, and
 * — where the run's rule lets them go free (`freeOwnTableWrites`) — no write to the program's own Z/Y tables.
 */
const ofKind = (input: Pick<HandoverInput, 'findings' | 'breakdown'>, kind: string) =>
  input.findings.filter((f) =>
    kind === 'enhancement'
      ? f.kind === 'enhancement' && f.objectType !== 'BAdI'
      : f.kind === kind && !(input.breakdown?.freeOwnTableWrites && isFreeUnder('own-custom-writes-free', f)),
  );

/** "EBAN · line 240" or "9 objects · 11 places" — where a deduction kind stands in the code. */
function whereWords(findings: readonly EvidenceFinding[], sep = ' · '): string {
  const objects = [...new Set(findings.map((f) => f.objectName?.trim().toUpperCase()).filter((o): o is string => !!o))];
  const places = [...new Set(findings.flatMap(findingPlaces))].sort((a, b) => a - b);
  if (!places.length) return '';
  const what = objects.length === 0 ? null : objects.length === 1 ? objects[0] : plural(objects.length, 'object');
  const where = places.length === 1 ? `line ${places[0]}` : plural(places.length, 'place');
  return what ? `${what}${sep}${where}` : where;
}

const notAssessedCount = (input: Pick<HandoverInput, 'coverage'>) => input.coverage.gaps.reduce((n, g) => n + g.count, 0);

/**
 * The report's answer in one sentence: the band and the score, and what carries the distance — the largest
 * deductions with where they stand, and the statements not assessed, which count against the score, never as clean.
 * Only what the signed run and its deductions say; a score the deductions do not arrive at is restated alone.
 */
export function answerSentence(input: Pick<HandoverInput, 'signedScore' | 'breakdown' | 'findings' | 'coverage'>): string {
  if (input.signedScore === null) return 'Not determined — the run carries no score, so this report states no distance to clean core.';
  const band = scoreBand(input.signedScore);
  const head = `${band.label}: ${input.signedScore} of 100.`;
  const bd = matchingBreakdown(input);
  if (!bd) return `${head} The deductions recomputed from the findings do not arrive at the signed score, so only the score is restated.`;
  const distance = 100 - bd.score;
  if (distance <= 0) return `${head} Nothing the engine counts took points off.`;
  const top = bd.lines.slice(0, 2);
  const parts = top.map((l) => {
    const where = whereWords(ofKind(input, l.kind), ', ');
    return `${inSentence(kindLabel(l.kind, l.count))}${where ? ` (${where})` : ''}`;
  });
  const topPoints = top.reduce((n, l) => n + l.points, 0);
  const statements = notAssessedCount(input);
  const unassessed = bd.unassessedPoints
    ? ` ${capital(plural(statements, 'statement'))} could not be assessed and ${statements === 1 ? 'counts' : 'count'} against the score, never as clean.`
    : '';
  if (!parts.length) return `${head}${unassessed || ' Nothing the engine counts took points off.'}`;
  const verb = topPoints * 2 >= distance ? (parts.length === 1 ? 'carries most of the distance' : 'carry most of the distance') : parts.length === 1 ? 'takes the most points off' : 'take the most points off';
  return `${head} ${capital(parts.join(' and '))} ${verb}.${unassessed}`;
}

/* ------------------------------------------------------------------ the report blocks */

export interface ReportFigure {
  value: string;
  unit?: string;
  label: string;
  mark: HandoverProvenance;
}

export interface ReportWaterfallRow {
  label: string;
  /** Where it stands: "EBAN · line 240", "4 kinds · never counted as clean". */
  sub: string;
  points: number;
  /** Statements not assessed: drawn hatched — not determined, never a defect. */
  hatched?: boolean;
}

export interface ReportStepRow {
  ref: string;
  name: string;
  rules: string[];
  /** The severity of each finding place in the step, most severe first. */
  severities: string[];
  /** Statements not assessed in the step. */
  unassessed: number;
  /** The findings in words: "EBAN write, COMMIT, 4 more". */
  words: string;
  lines: string;
  /** The step holds the most severe finding of the run. */
  worst: boolean;
}

export interface ReportFindingCard {
  severity: string;
  /** "line 240", "line 353 · line 531" or "11 places". */
  where: string[];
  /** "−20", or "0 in SAP Cloud ERP Private" for writes the score rule lets go free; null when the deductions do not restate the score. */
  points: string | null;
  title: string;
  step: string;
  level: string;
  successor: string;
  recommendation: string;
}

export interface ReportTodoRow {
  owner: string;
  text: string;
  /** true: blocks the decision; false: does not; null: not said. */
  blocks: boolean | null;
}

/**
 * A block of the report: the document blocks every format prints, plus the report's own pieces. Each of its own
 * lowers to document blocks ({@link lowerReportBlock}), so Word, Markdown and Confluence carry the same content.
 */
export type ReportBlock =
  | DocBlock
  /** The chapter's mark beside its heading (a chip on the page; one short line in the files). */
  | { k: 'mark'; mark: HandoverProvenance }
  /** A sub-heading with an optional mark beside it. */
  | { k: 'sub'; text: string; mark?: HandoverProvenance }
  /** The lead sentence of a chapter, set large. */
  | { k: 'lead'; text: string }
  | { k: 'figures'; items: ReportFigure[] }
  | { k: 'waterfall'; start: number; score: number; rows: ReportWaterfallRow[]; note: string }
  | { k: 'levels'; dist: LevelDistribution; sentence: string }
  | { k: 'route'; route: string | null; artefact: string | null; confidence: number | null; sentence: string }
  | { k: 'decision'; status: string; question: string; blockers: Array<{ text: string; owner: string }>; more: number; next: string; nextDetail: string }
  | { k: 'steps'; rows: ReportStepRow[]; note: string }
  | { k: 'cards'; items: ReportFindingCard[] }
  | { k: 'status'; items: Array<{ label: string; value: string; detail: string; tone: 'done' | 'open' | 'none' }> }
  | { k: 'todo'; rows: ReportTodoRow[] }
  | { k: 'nextbox'; title: string; text: string }
  | { k: 'legend'; items: Array<{ code: string; label: string; text: string }> }
  | { k: 'marks'; items: Array<{ mark: HandoverProvenance; text: string }> };

/** The block kinds of the report's own (not document blocks). */
export const REPORT_ONLY_KINDS = ['mark', 'sub', 'lead', 'figures', 'waterfall', 'levels', 'route', 'decision', 'steps', 'cards', 'status', 'todo', 'nextbox', 'legend', 'marks'] as const;
export const isReportOnly = (b: ReportBlock): boolean => (REPORT_ONLY_KINDS as readonly string[]).includes(b.k);

const blocksWord = (b: boolean | null) => (b === true ? 'Blocks' : b === false ? 'Does not block' : '—');

/** A report block as the document blocks every file format prints. */
export function lowerReportBlock(b: ReportBlock): DocBlock[] {
  switch (b.k) {
    case 'mark':
      return [{ k: 'p', em: true, text: `Mark: ${PROVENANCE_WORDS[b.mark]}` }];
    case 'sub':
      return [{ k: 'h', level: 3, text: b.mark ? `${b.text} (${PROVENANCE_WORDS[b.mark]})` : b.text }];
    case 'lead':
      return [{ k: 'p', strong: true, text: b.text }];
    case 'figures':
      return [{ k: 'stats', items: b.items.map((f) => ({ value: `${f.value}${f.unit ? ` ${f.unit}` : ''}`, label: `${f.label} (${PROVENANCE_WORDS[f.mark]})` })) }];
    case 'waterfall':
      return [
        {
          k: 'table',
          head: ['What carries the distance', 'Where', 'Points'],
          rows: [['Start', '', String(b.start)], ...b.rows.map((r) => [r.label, r.sub, r.points ? `−${r.points}` : '0']), ['Clean core score', '', String(b.score)]],
          muted: [1],
        },
        ...(b.note ? [{ k: 'p', em: true, text: b.note } as DocBlock] : []),
      ];
    case 'levels': {
      const d = b.dist;
      const items = d.read
        ? [`D · ${CLEAN_CORE_LEVEL.D.label}: ${d.D}`, `C · ${CLEAN_CORE_LEVEL.C.label}: ${d.C}`, `B · ${CLEAN_CORE_LEVEL.B.label}: ${d.B}`, `A · ${CLEAN_CORE_LEVEL.A.label}: ${d.A}`, ...(d.unknown ? [`Not determined: ${d.unknown}`] : []), `Own objects, no level: ${d.own}`]
        : [`Not determined — the lookup did not answer (${plural(d.uses - d.own, 'SAP object use')})`, `Own objects, no level: ${d.own}`];
      return [{ k: 'ul', items }, { k: 'p', text: b.sentence }];
    }
    case 'route':
      return [{ k: 'p', text: b.route ? `${b.route}${b.artefact ? ` · ${b.artefact}` : ''}. ${b.sentence}` : b.sentence }];
    case 'decision':
      return [
        { k: 'callout', label: `Decision · ${b.status}`, tone: 'neutral', text: b.question },
        ...(b.blockers.length ? [{ k: 'ul', items: [...b.blockers.map((x) => `${x.text} — ${x.owner}`), ...(b.more ? [`${plural(b.more, 'more question')} that block${b.more === 1 ? 's' : ''}`] : [])] } as DocBlock] : []),
        { k: 'callout', label: 'Next step', tone: 'good', text: `${b.next}${b.nextDetail ? ` ${b.nextDetail}` : ''}` },
      ];
    case 'steps':
      return [
        { k: 'table', head: ['#', 'Step', 'Rules', 'Findings', 'Lines'], rows: b.rows.map((r) => [r.ref, r.name, r.rules.length ? r.rules.join(', ') : '—', r.words || '—', r.lines]), muted: [4] },
        ...(b.note ? [{ k: 'p', em: true, text: b.note } as DocBlock] : []),
      ];
    case 'cards':
      return b.items.flatMap((c): DocBlock[] => [
        { k: 'h', level: 4, text: `${c.severity} · ${c.title}` },
        {
          k: 'facts',
          items: [
            ['Where', c.where.join(', ')],
            ...(c.points ? ([['Points', c.points]] as Array<[string, string]>) : []),
            ['Step', c.step],
            ['Level', c.level],
            ['Successor', c.successor],
          ],
        },
        { k: 'callout', label: 'Engine recommends', tone: 'neutral', text: c.recommendation },
      ]);
    case 'status':
      return [{ k: 'facts', items: b.items.map((s): [string, string] => [s.label, `${s.value} — ${s.detail}`]) }];
    case 'todo':
      return [{ k: 'table', head: ['Who', 'What has to be true first', 'Blocks the decision'], rows: b.rows.map((r) => [r.owner, r.text, blocksWord(r.blocks)]) }];
    case 'nextbox':
      return [{ k: 'callout', label: b.title, tone: 'good', text: b.text }];
    case 'legend':
      return [{ k: 'table', head: ['Level', 'Name', 'Meaning'], rows: b.items.map((i) => [i.code, i.label, i.text]) }];
    case 'marks':
      return [{ k: 'table', head: ['Mark', 'Meaning'], rows: b.items.map((i) => [PROVENANCE_WORDS[i.mark], i.text]) }];
    default:
      return [b];
  }
}

/* ------------------------------------------------------------------ the cover and the closing words */

/** What the edition holds, as the file says it — never for whom (`About this document`). */
export function editionWords(input: Pick<HandoverInput, 'narrative' | 'source'>, options: HandoverOptions): string {
  const has = editionChapters(options);
  const numbers = HANDOVER_CHAPTER_SPECS.filter((c) => has.has(c.key) && c.key !== 'about').map((c) => c.number);
  if (aiIncluded(input, options)) numbers.splice(numbers.indexOf('7') + 1, 0, '8');
  const all = HANDOVER_CHAPTER_SPECS.every((c) => has.has(c.key));
  return [
    all ? `The complete report: chapters ${numbers.join(', ')}.` : `Chapters ${numbers.join(', ')} of the complete report.`,
    options.excerpts ? 'Code excerpts are in appendix A, with literals that look like personal data masked.' : `Code excerpts: left out; line numbers point into ${input.source.fileName}.`,
    'Program literals that look like personal data (e-mail, phone, IBAN) are masked.',
    aiIncluded(input, options) ? 'The stored AI-written narrative is chapter 8, marked.' : 'No AI-written text.',
  ].join(' ');
}

/** What the edition left out — every chapter not chosen, the excerpts, the AI text (3.5.5's cover line, kept). */
export function leftOutWords(input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): string {
  const parts: string[] = [];
  const has = editionChapters(options);
  const off = HANDOVER_CHAPTER_SPECS.filter((c) => !has.has(c.key));
  if (off.length) parts.push(`Chapters left out: ${off.map((c) => `${c.number} ${c.title}`).join('; ')}.`);
  parts.push(options.excerpts ? 'Code excerpts are in the appendix, with literals that look like personal data masked.' : 'Code excerpts (line numbers only).');
  parts.push(aiIncluded(input, options) ? 'The stored AI-written narrative is in chapter 8, marked.' : 'No AI-written text in this document.');
  return parts.join(' ');
}

export const aiIncluded = (input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): boolean => options.ai && input.narrative !== null;

/**
 * What the file is, in full — "About this document", "What it is". A restatement of the signed run; not signed
 * itself; the levels never in a signature; whether a model wrote any of it; the process not confirmed.
 */
export function coverStatement(input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions): string {
  const has = editionChapters(options);
  return [
    'Where the statements in this document come from.',
    'The chapters restate the analysis run named on the cover. The run — its findings, score, route and input fingerprint — is signed by the Clean-Core.io server (HMAC and Ed25519); this document itself is not signed and can be edited.',
    "To rely on a value, check it against the run's signed audit pack, as the steps below say.",
    `The levels A–D${has.has('objects') ? ' in chapter 5' : ''} are an orientation from SAP's published lists and are never part of a signature.`,
    aiIncluded(input, options)
      ? 'Chapter 8 was written by a language model and is marked with its provider and model; nothing else here was.'
      : 'Nothing here was written by a language model.',
    'The process is reconstructed from the code, not confirmed by the business. Owner, approval and version belong to your own template.',
  ].join(' ');
}

/** The cover's one line about what the file is — the full statement is on the closing page. */
export function coverLine(input: Pick<HandoverInput, 'narrative'>, options: HandoverOptions, aboutRef: string): string {
  return [
    'This document restates the signed run and is not signed itself.',
    "Levels A–D are orientation from SAP's published lists and never signed.",
    aiIncluded(input, options) ? 'Chapter 8 was written by a language model, marked.' : 'No text here was written by a language model.',
    `How to check every signed value: ${aboutRef}.`,
  ].join(' ');
}

/* ------------------------------------------------------------------ the document */

export interface HandoverChapter {
  key: HandoverChapterKey | 'ai';
  number: string;
  title: string;
  provenance: HandoverProvenance;
  /** The chapter as the document blocks every file format prints (lowered from `report`). */
  blocks: DocBlock[];
  /** v2: the chapter as report blocks — the preview's and the PDF's spelling. */
  report: ReportBlock[];
}

/** v2: the cover as the preview draws it — the answer first, the provenance short. */
export interface HandoverCover {
  /** "Analysis report". */
  kicker: string;
  title: string;
  /** "Z_MM_PO_APPROVAL · custom ABAP · 552 lines · SAP Cloud ERP Private". */
  identity: string;
  lead: string;
  score: number | null;
  band: string | null;
  answer: string;
  /** The marks beside the verdict: the score's and the decision's. */
  marks: string[];
  /** Up to three counts: steps, rules, blocking questions. */
  facts: Array<{ value: string; label: string }>;
  /** Short provenance rows: Source, Signed run, Engine · catalog, Created. */
  rows: Array<[string, string]>;
  /** The one line about what the file is. */
  line: string;
}

export interface HandoverDocument {
  /** The document's name: `Z_MM_PO_APPROVAL · Analysis report`. */
  name: string;
  cover: DocBlock[];
  contents: DocBlock[];
  chapters: HandoverChapter[];
  /** The line under every page: restates which run, not signed, created on. */
  footer: string;
  /** v2: "Analysis report". */
  documentTitle: string;
  /** v2: the running head of every page after the cover: `Emergency purchase approval · Z_MM_PO_APPROVAL · Analysis report`. */
  runningHead: string;
  /** v2: the signed run the document restates — the running head's right side. */
  runId: string;
  /** v2: the cover as the preview draws it. */
  coverReport: HandoverCover;
  /** v2: the contents with each entry's chapter key, for page numbers. */
  toc: Array<{ key: HandoverChapterKey | 'ai'; number: string; title: string }>;
  /** v2: what this edition holds ("Chapters 1, 2, 3, 7 of the complete report. …"). */
  edition: string;
}

export const DOCUMENT_TITLE = 'Analysis report';

const heading = (c: Pick<HandoverChapter, 'number' | 'title'>) => (/^\d$/.test(c.number) ? `${c.number} · ${c.title}` : c.title);

/** The decision's state in words — reported, never taken. */
export function decisionStatusWords(d: HandoverDecisionState | null | undefined): string {
  if (!d) return 'Not read — the decision record could not be read';
  switch (d.stage) {
    case 'not-decided':
      return 'Open';
    case 'chosen':
      return d.option ? `${d.option} chosen, not recorded yet` : 'Chosen, not recorded yet';
    case 'confirmed':
      return d.option ? `${d.option} — recorded` : 'Recorded';
    default:
      return d.option ? `${d.option} — recorded, out of date` : 'Recorded, out of date';
  }
}

/** The document, chapter by chapter, with only the chapters the reader chose. */
export function handoverDocument(input: HandoverInput, options: HandoverOptions = DEFAULT_HANDOVER_OPTIONS, layout: HandoverLayout = {}): HandoverDocument {
  const has = editionChapters(options);
  const withAi = aiIncluded(input, options);
  const name = `${input.program} · ${DOCUMENT_TITLE}`;
  const displayTitle = input.title && input.title !== input.program ? input.title : input.program;
  const runningHead = displayTitle !== input.program ? `${displayTitle} · ${input.program} · ${DOCUMENT_TITLE}` : `${input.program} · ${DOCUMENT_TITLE}`;
  const rows = handoverFindings(input.findings);
  const objects = handoverObjects(input);
  const dist = levelDistribution(input);
  const statements = notAssessedCount(input);
  const bd = matchingBreakdown(input);
  const target = input.run.target;
  const links: StepLinks = linkSteps({
    steps: input.process?.steps ?? [],
    rules: input.rules,
    findings: input.findings,
    unassessed: input.coverage.unassessed,
  });
  const stepsKnown = (input.process?.steps.length ?? 0) > 0;
  const stepOfLines = (lines: readonly number[]) => (stepsKnown ? stepWords(lines, links) : '—');
  const stepName = (ref: string) => input.process?.steps.find((s) => s.ref === ref)?.name ?? null;
  const blocking = (input.questions ?? []).filter((q) => q.blocks && q.state === 'open');

  /** A reference to a chapter in the words of the format: "page 6" with page numbers, else "chapter 5". Null when it is not in this edition. */
  const ref = (key: HandoverChapterKey): string | null => {
    if (!has.has(key)) return null;
    const page = layout.pageOf?.[key];
    if (page) return `page ${page}`;
    const spec = chapterSpec(key);
    return key === 'about' ? 'About this document' : key === 'appendix' ? 'appendix A' : `chapter ${spec.number}`;
  };
  const refTail = (key: HandoverChapterKey, before = ' — ') => {
    const r = ref(key);
    return r ? `${before}${r}` : '';
  };

  /* the next step, in words — never the project's address */
  const nextWords = (() => {
    const n = input.nextStep ?? null;
    const answer = blocking.length ? `Answer the ${blocking.length === 1 ? 'blocking question' : `${countWord(blocking.length)} blocking questions`}, then ` : '';
    if (!n) return { title: `${capital(`${answer}decide in Clean-Core.io › Decide`)}.`, place: 'Decide' };
    if (n.quiet) return { title: `${n.label}.`, place: n.place };
    const action = n.label.replace(/\.$/, '');
    if (n.decision && answer) return { title: `${answer}${inSentence(action)} — in Clean-Core.io › ${n.place}.`, place: n.place };
    return { title: `${action} — in Clean-Core.io › ${n.place}.`, place: n.place };
  })();

  const chapters: HandoverChapter[] = [];
  const push = (key: HandoverChapterKey | 'ai', report: ReportBlock[]) => {
    const base = key === 'ai' ? { number: '8', title: 'AI-written parts', provenance: 'ai' as HandoverProvenance } : chapterSpec(key);
    const c = { key, number: base.number, title: base.title, provenance: base.provenance };
    const all: ReportBlock[] = [{ k: 'h', level: 2, text: heading(c), id: `ho-${key}` }, ...(key === 'about' ? [] : [{ k: 'mark', mark: c.provenance } as ReportBlock]), ...report, { k: 'pagebreak' }];
    chapters.push({ ...c, report: all, blocks: all.flatMap(lowerReportBlock) });
  };

  /* 1 · executive summary — in every edition */
  {
    const b: ReportBlock[] = [];
    b.push({ k: 'lead', text: answerSentence(input) });
    b.push(
      input.inShort.length
        ? { k: 'p', text: input.inShort.join(' ') }
        : { k: 'p', text: `What it does: not determined — the code does not say in a sentence what this program does.${has.has('process') ? ` ${capital(ref('process')!)} shows it step by step.` : ''}` },
    );
    const sev = (s: string) => rows.filter((r) => r.severity === s).length;
    b.push({
      k: 'figures',
      items: [
        input.signedScore === null
          ? { value: '—', label: 'clean core score · not determined', mark: 'not-determined' }
          : { value: String(input.signedScore), unit: '/ 100', label: `clean core score · ${scoreBand(input.signedScore).label.toLowerCase()}`, mark: 'signed' },
        { value: String(rows.length), label: `findings at ${plural(input.findings.length, 'place')} · ${sev('Critical')} critical, ${sev('High')} high`, mark: 'signed' },
        input.rules === null
          ? { value: '—', label: 'business rules · not determined, they could not be read', mark: 'not-determined' }
          : { value: String(input.rules.length), label: 'business rules fixed in the code', mark: 'engine' },
        input.coverage.complete
          ? { value: '0', label: 'statements not assessed — every statement read was assessed', mark: 'engine' }
          : { value: String(statements), label: `statements not assessed · ${plural(input.coverage.gaps.length, 'kind')}`, mark: 'not-determined' },
      ],
    });
    if (input.signedScore !== null) {
      b.push({ k: 'sub', text: `From 100 to ${input.signedScore} — what carries the distance`, mark: 'signed' });
      if (bd) {
        b.push({
          k: 'waterfall',
          start: 100,
          score: bd.score,
          rows: [
            ...bd.lines.map((l) => ({ label: kindLabel(l.kind, l.count), sub: whereWords(ofKind(input, l.kind)), points: l.points })),
            ...(bd.unassessedPoints ? [{ label: 'Statements not assessed', sub: `${plural(bd.unassessedKinds, 'kind')} · never counted as clean`, points: bd.unassessedPoints, hatched: true }] : []),
          ],
          note: [
            bd.freeOwnTableWrites ? `Writes to the program's own Z/Y tables (${bd.freeOwnTableWrites}) cost nothing in ${TARGET_EDITION_NAMES.private}.` : '',
            bd.floored ? 'The score does not go below 5.' : '',
            `Bands: ${scoreBandsLine()}.`,
          ].filter(Boolean).join(' '),
        });
      } else {
        b.push({ k: 'note', text: 'The deductions recomputed from the findings do not arrive at the signed score, so only the signed score is restated here.' });
      }
    }
    b.push({ k: 'sub', text: 'Where the SAP objects stand', mark: 'orientation' });
    b.push({
      k: 'levels',
      dist,
      sentence: dist.uses
        ? `${plural(dist.uses, 'object use')}.${dist.sapObjects ? ` Successors named for ${dist.withSuccessor} of the ${plural(dist.sapObjects, 'SAP object')}${refTail('objects')}.` : ''}`
        : 'The findings name no SAP object.',
    });
    b.push({ k: 'sub', text: 'The route the rules propose', mark: input.route ? 'signed' : 'not-determined' });
    b.push(
      input.route
        ? { k: 'route', route: input.route.route, artefact: input.route.artefact, confidence: input.route.confidence, sentence: `Confidence ${input.route.confidence} % — the router's, from the findings it counts. A proposal from fixed rules, not a decision.` }
        : { k: 'route', route: null, artefact: null, confidence: null, sentence: 'Not determined — the evidence of this run does not add up to the route it recorded, so no route is restated here.' },
    );
    b.push({
      k: 'decision',
      status: decisionStatusWords(input.decision),
      question: decisionQuestion(input.program),
      blockers: blocking.slice(0, 3).map((q) => ({ text: q.anchors.length ? `${q.title} (${q.anchors.slice(0, 3).join(', ')})` : q.title, owner: q.owner })),
      more: Math.max(0, blocking.length - 3),
      next: nextWords.title,
      nextDetail: input.questions === null ? 'The open questions could not be read.' : `${capital(ref('next') ?? 'chapter 7')} lists what has to be true first and who answers it.`,
    });
    push('summary', b);
  }

  /* 2 · the process — and where clean core breaks */
  if (has.has('process')) {
    const b: ReportBlock[] = [];
    const p = input.process;
    if (!p) b.push({ k: 'p', text: 'Not determined — the process could not be read back from this source.' });
    else {
      b.push({ k: 'p', text: [p.trigger, p.endsSentence, 'Read from the code; names and roles are for the business to confirm.'].filter(Boolean).join(' ') });
      if (p.figure && p.figure.parts.length) b.push({ k: 'figure', caption: p.figure.caption, parts: p.figure.parts });
      if (p.steps.length) {
        b.push({ k: 'sub', text: 'Step by step, with the rules and findings in its lines' });
        const worstRank = Math.min(9, ...links.steps.flatMap((s) => s.findings.map((f) => severityRank(f.severity))));
        b.push({
          k: 'steps',
          rows: links.steps.map((s): ReportStepRow => {
            const named = [...new Map(s.findings.map((f) => [`${f.kind}|${f.object ?? ''}`, f] as const)).values()];
            const shown = named.slice(0, 3).map((f) => `${inSentence(kindLabel(f.kind, 1))}${f.object ? ` ${f.object}` : ''}`);
            const more = named.length - shown.length;
            const una = s.unassessed.length ? `${plural(s.unassessed.length, 'statement')} not assessed` : '';
            return {
              ref: s.ref,
              name: s.name,
              rules: s.rules,
              severities: s.findings.map((f) => f.severity),
              unassessed: s.unassessed.length,
              words: [[...shown, ...(more > 0 ? [`${more} more`] : [])].join(', '), una].filter(Boolean).join('; '),
              lines: rangesWords(s.anchors),
              worst: s.findings.some((f) => severityRank(f.severity) === worstRank) && worstRank <= 1,
            };
          }),
          note: [
            'Linked by line ranges: a rule or finding belongs to a step when its lines fall inside the step’s.',
            links.rulesOutside.length ? `${links.rulesOutside.join(', ')} ${links.rulesOutside.length === 1 ? 'stands' : 'stand'} outside every step.` : '',
            links.findingsOutside ? `${capital(plural(links.findingsOutside, 'finding place'))} ${links.findingsOutside === 1 ? 'sits' : 'sit'} outside every step.` : '',
            links.unassessedOutside ? `${capital(plural(links.unassessedOutside, 'statement'))} not assessed ${links.unassessedOutside === 1 ? 'sits' : 'sit'} outside every step.` : '',
          ].filter(Boolean).join(' '),
        });
      } else b.push({ k: 'p', text: 'The code shows no step with a line to tell the path by.' });
      if (p.ends.length) {
        b.push({ k: 'sub', text: 'How a case ends' });
        b.push({ k: 'table', head: ['End', 'Detail', 'Ways'], rows: p.ends.map((e) => [e.label, e.detail ?? '—', String(e.count)]) });
      }
      b.push({ k: 'note', text: `The BPMN 2.0 file carries the whole map${p.elements !== null ? ` (${plural(p.elements, 'element')})` : ''}, every element with its line range. Reconstructed, not confirmed by the business.` });
    }
    push('process', b);
  }

  /* 3 · rules */
  if (has.has('rules')) {
    const b: ReportBlock[] = [];
    if (input.rules === null) b.push({ k: 'p', text: 'Not determined — the business rules could not be read from this source.' });
    else if (!input.rules.length) b.push({ k: 'p', text: 'The code hard-codes no business rule the engine can name.' });
    else {
      b.push({ k: 'p', text: `${plural(input.rules.length, 'rule is', 'rules are')} fixed in the code. A re-design decides for each: keep, change or drop. The value is the one in the code; the business confirms it still holds.` });
      b.push({
        k: 'table',
        head: ['Rule', 'What the code decides', 'Value in code', 'Step', 'Lines'],
        rows: input.rules.map((r) => [r.id, r.text, r.values.length ? r.values.join(', ') : '—', stepOfLines(r.anchors.map((a) => a.lineStart)), rangesWords(r.anchors)]),
        muted: [4],
      });
    }
    if (input.decisionPoints.length) {
      b.push({ k: 'sub', text: 'Decision points that are no numbered rule' });
      b.push({ k: 'table', head: ['Decision point', 'Where', 'Condition as written', 'Then', 'Lines'], rows: input.decisionPoints.map((d) => [d.ref, d.where ?? '—', d.condition, d.effect, rangesWords(d.anchors)]), muted: [4] });
    }
    push('rules', b);
  }

  /* 4 · findings — and what replaces them */
  if (has.has('findings')) {
    const b: ReportBlock[] = [];
    if (!rows.length) b.push({ k: 'p', text: 'The signed run carries no finding.' });
    else {
      const cards: ReportFindingCard[] = [];
      const card = (kind: string, findings: readonly EvidenceFinding[], points: string | null): ReportFindingCard => {
        const places = [...new Set(findings.flatMap(findingPlaces))].sort((a, b) => a - b);
        const names = [...new Set(findings.map((f) => f.objectName?.trim().toUpperCase()).filter((o): o is string => !!o))];
        const worst = [...findings].sort((a, b) => severityRank(a.severity) - severityRank(b.severity))[0];
        const access = accessUseOfKind(kind);
        const useWord = access === 'read' ? 'reads' : access === 'write' ? 'writes' : inSentence(kindLabel(kind, 1));
        // The object rows of this use only: a card on writes never shows the level of the same table's reads.
        const objRows = objects.filter((o) => names.includes(o.name) && o.use === useWord);
        const levelCount = new Map<string, number>();
        for (const o of objRows) levelCount.set(levelWords(o, input.levels !== null), (levelCount.get(levelWords(o, input.levels !== null)) ?? 0) + 1);
        const levels = [...levelCount.entries()].map(([w, n]) => (levelCount.size > 1 ? `${w} (${n})` : w));
        const successors = [...new Set(objRows.map((o) => o.successor).filter((s): s is string => !!s))];
        const stepRefs = stepsKnown ? [...new Set(places.map((l) => links.stepOf(l)).filter((r): r is string => r !== null))] : [];
        const step = !stepsKnown
          ? 'Not determined — the process could not be read'
          : stepRefs.length === 1
            ? `${stepRefs[0]} · ${stepName(stepRefs[0]) ?? ''}`.trim()
            : stepRefs.length
              ? `Steps ${stepOfLines(places)}`
              : 'Outside every step';
        return {
          severity: worst?.severity ?? 'Info',
          where: places.length <= 2 ? places.map((l) => `line ${l}`) : [plural(places.length, 'place')],
          points,
          title: `${names.length > 1 && findings.length > 1 ? kindLabel(kind, findings.length) : kindLabel(kind, 1)}${names.length ? ` ${names.length > 3 ? `${names.slice(0, 3).join(', ')} …` : names.join(', ')}` : ''}`,
          step,
          level: objRows.every((o) => o.own) && objRows.length ? 'No level — own objects' : levels.length ? `${levels.join(', ')} · ${useWord} · orientation` : 'No object to grade',
          successor: objRows.length && objRows.every((o) => o.own)
            ? 'Own objects — no SAP successor'
            : successors.length
              ? `${successors.slice(0, 3).join(', ')}${successors.length > 3 ? ' …' : ''}${names.length > 1 ? ` (${successors.length} of ${names.length})` : ''}`
              : 'Not determined — none named',
          recommendation: worst ? reportRecommendation(worst.recommendation, target) : '—',
        };
      };
      if (bd) {
        for (const l of bd.lines.slice(0, 6)) cards.push(card(l.kind, ofKind(input, l.kind), `−${l.points}`));
        // Writes to the program's own tables that the run's rule lets go free: high in severity, no points — said so.
        const free = bd.freeOwnTableWrites ? input.findings.filter((f) => isFreeUnder('own-custom-writes-free', f)) : [];
        if (free.length) cards.push(card('custom-table-write', free, `0 in ${TARGET_EDITION_NAMES.private}`));
        const carried = bd.lines.slice(0, 6).reduce((n, l) => n + l.points, 0);
        b.push({
          k: 'p',
          text: `${plural(rows.length, 'finding')} at ${plural(input.findings.length, 'place')}. The ${cards.length === 1 ? 'card' : `${countWord(cards.length)} cards`} below carry ${carried} of the ${100 - bd.score} points taken off${bd.unassessedPoints ? `; statements not assessed take ${bd.unassessedPoints}${ref('limits') ? ` (${ref('limits')})` : ''}` : ''}. Each with the engine's recommendation and the successor SAP names; levels are orientation.`,
        });
      } else {
        const severe = findingRows(input.findings).filter((r) => severityRank(r.finding.severity) <= 1);
        const kinds = [...new Set(severe.map((r) => r.finding.kind))].slice(0, 4);
        for (const k of kinds) cards.push(card(k, input.findings.filter((f) => f.kind === k), null));
        b.push({ k: 'p', text: `${plural(rows.length, 'finding')} at ${plural(input.findings.length, 'place')}. The deductions do not arrive at the signed score, so no points are restated; the most severe kinds are below, each with the engine's recommendation and the successor SAP names. Levels are orientation.` });
      }
      if (cards.length) b.push({ k: 'cards', items: cards });
      b.push({ k: 'p', em: true, text: "The recommendations are the engine's, quoted in sentence case with today's SAP product names; the signed wording is in the audit pack." });
      b.push({ k: 'sub', text: 'All findings by severity' });
      const cut = has.has('appendix') && rows.length > 12 ? 10 : rows.length;
      b.push({
        k: 'table',
        head: ['Severity', 'Finding', 'Object', 'Step', 'Lines'],
        rows: rows.slice(0, cut).map((r) => [r.severity, r.finding, r.object, stepOfLines(r.lines), fewLines(r.lines)]),
        muted: [4],
      });
      if (cut < rows.length) b.push({ k: 'p', em: true, text: `… ${plural(rows.length - cut, 'more row')} in ${ref('appendix')}, and in the workbook.` });
    }
    b.push({ k: 'sub', text: 'Findings by severity, counted' });
    b.push({ k: 'table', head: SEVERITY_ORDER.map((s) => s), rows: [SEVERITY_ORDER.map((s) => String(rows.filter((r) => r.severity === s).length))] });
    if (input.signedScore !== null) b.push({ k: 'p', em: true, text: `The score starts at 100; each kind of construct takes points off on its first occurrence and fewer on repeats, up to a cap. What the engine could not assess is never counted as clean. Bands: ${SCORE_BANDS_SOURCE}.` });
    push('findings', b);
  }

  /* 5 · what it touches in SAP — orientation */
  if (has.has('objects')) {
    const b: ReportBlock[] = [];
    b.push({ k: 'p', text: `Each SAP object the code reads, writes or calls, with its clean core level${target ? ` for ${TARGET_EDITION_NAMES[target]}` : ''} and the successor named for it. Levels are looked up in SAP's published lists${input.run.catalog ? ` (catalog ${input.run.catalog})` : ''}; they help plan, they are not evidence and are never part of a signature.` });
    b.push({ k: 'legend', items: (['A', 'B', 'C', 'D'] as const).map((g) => ({ code: g, label: capital(CLEAN_CORE_LEVEL[g].label), text: LEVEL_ADVICE[g] })) });
    if (!objects.length) b.push({ k: 'p', text: 'The findings name no SAP object.' });
    else {
      b.push({
        k: 'table',
        head: ['Object', 'Use', 'Level A–D', 'Successor named', 'Named by', 'Lines'],
        rows: objects.map((o) => [o.name, o.use, levelWords(o, input.levels !== null), o.own ? 'Own object' : o.successor ?? 'None named', o.successor ? o.namedBy ?? '—' : '—', fewLines(o.lines, 4)]),
        muted: [5],
      });
    }
    b.push({ k: 'note', text: 'The audit pack does not carry these levels, by design. They are looked up again from the same catalog and give the same result for the same catalog version.' });
    push('objects', b);
  }

  /* 6 · limits and open questions */
  if (has.has('limits')) {
    const b: ReportBlock[] = [];
    b.push({ k: 'p', text: 'What the engine did not assess, and what the code cannot answer. Nobody has judged these either way — not a defect, not cleared.' });
    b.push({ k: 'sub', text: 'Statements not assessed' });
    if (input.coverage.complete) b.push({ k: 'p', text: 'None — the engine assessed every statement it read.' });
    else {
      b.push({
        k: 'table',
        head: ['Kind', 'Count', 'Step', 'From line'],
        rows: input.coverage.gaps.map((g) => [g.label, String(g.count), stepOfLines([g.firstLine]), `line ${g.firstLine}`]),
        muted: [3],
      });
    }
    const missing = [input.imports.usage ? null : 'usage data (SCMON, UPL or ST03N) — how often it runs and for which plants is unknown', input.imports.atc ? null : "ATC results — SAP's own code check was not compared"].filter((x): x is string => x !== null);
    b.push({
      k: 'note',
      text: missing.length
        ? `Not imported in this run: ${missing.join('; ')}. ${missing.length === 1 ? 'It' : 'Both'} can be added in Analyze ("Add evidence"); a new report then carries ${missing.length === 1 ? 'it' : 'them'}.`
        : 'Usage data and ATC results are imported for this project.',
    });
    b.push({ k: 'sub', text: 'Open questions' });
    if (input.questions === null) b.push({ k: 'p', text: 'Not determined — the open questions could not be read.' });
    else if (!input.questions.length) b.push({ k: 'p', text: 'The code raises no question the engine can name.' });
    else {
      b.push({
        k: 'table',
        head: ['Question', 'Who answers', 'Blocks a re-design', 'Lines', 'State'],
        rows: input.questions.map((q) => [q.title, q.owner, q.blocks ? 'Yes' : 'No', q.anchors.length ? q.anchors.slice(0, 4).join(', ') + (q.anchors.length > 4 ? ` +${q.anchors.length - 4}` : '') : '—', q.state]),
        muted: [3],
      });
    }
    push('limits', b);
  }

  /* 7 · ready to decide? the next step — in every edition */
  {
    const b: ReportBlock[] = [];
    b.push({ k: 'p', text: 'This report records no decision. It says where the decision stands, what has to be true before it is taken, and where it is taken.' });
    const d = input.decision ?? null;
    b.push({
      k: 'status',
      items: [
        { label: 'Analysis', value: 'Done · signed', detail: `${input.run.id}, ${dayWords(input.run.signedAt)}`, tone: 'done' },
        { label: 'Decision', value: decisionStatusWords(d), detail: d?.stage === 'confirmed' ? 'as recorded in Clean-Core.io › Decide on the day this file was made' : 'keep, rebuild, move to SAP standard or retire', tone: d?.stage === 'confirmed' ? 'done' : d ? 'open' : 'none' },
        { label: 'Costs', value: 'Not in this report', detail: 'figures belong to Economics, never to the analysis', tone: 'none' },
      ],
    });
    b.push({ k: 'sub', text: 'What has to be true first' });
    const todo: ReportTodoRow[] = [];
    const open = (input.questions ?? []).filter((q) => q.state === 'open').sort((a, b2) => Number(b2.blocks) - Number(a.blocks));
    for (const q of open) todo.push({ owner: q.owner, text: q.anchors.length ? `${q.title} (${q.anchors.slice(0, 3).join(', ')})` : q.title, blocks: q.blocks });
    if (!input.imports.usage) todo.push({ owner: 'IT', text: 'Import usage data (SCMON, UPL or ST03N): how often it runs, for which plants.', blocks: false });
    if (!input.imports.atc) todo.push({ owner: 'IT', text: "Import SAP's ATC results for the program.", blocks: false });
    if (input.questions === null) b.push({ k: 'p', text: 'Not determined — the open questions could not be read.' });
    if (todo.length) b.push({ k: 'todo', rows: todo });
    else if (input.questions !== null) b.push({ k: 'p', text: 'Nothing open: the code raises no question the engine can name, and the evidence is imported.' });
    b.push({ k: 'sub', text: 'The route the rules propose', mark: input.route ? 'signed' : 'not-determined' });
    b.push({ k: 'p', text: 'Where a rebuilt version would live, as the fixed routing rules propose it for the bound target. It is not a decision: whether to keep, rebuild, move to standard or retire is still open.' });
    if (!input.route) b.push({ k: 'p', text: 'Not determined — the evidence of this run does not add up to the route it recorded, so no route is restated here.' });
    else {
      b.push({
        k: 'table',
        head: ['', ''],
        rows: [
          ['Proposed route', input.route.route],
          ['Target artefact', input.route.artefact],
          ['Confidence', `${input.route.confidence} % — the router's, from the findings it counts`],
          ['Why', reportRecommendation(input.route.rationale, target)],
          ...(input.route.holdsIf.length ? [['Holds if', input.route.holdsIf.map((t) => reportRecommendation(t, target)).join(' · ')]] : []),
          ...(input.route.limits.length ? [['Limits', input.route.limits.map((t) => reportRecommendation(t, target)).join(' ')]] : []),
        ],
      });
    }
    b.push({
      k: 'nextbox',
      title: `Next step: ${nextWords.title.replace(/\.$/, '')}`,
      text: `${input.nextStep?.note ? `${input.nextStep.note} ` : ''}The decision is the signed-in account's own and is taken in Clean-Core.io › Decide; a cost comparison appears there only when figures were entered in Economics.`,
    });
    push('next', b);
  }

  /* 8 · AI-written parts — only a narrative already stored, only when switched on */
  if (withAi && input.narrative) {
    const n = input.narrative;
    push('ai', [
      { k: 'p', text: `${n.statement}. Written by a language model when the analysis ran; not checked against the code by this document.` },
      ...n.paragraphs.map((t): DocBlock => ({ k: 'p', text: withoutUnapprovedMoney(t), ai: n.ai })),
    ]);
  }

  /* i · about this document — in every edition */
  {
    const b: ReportBlock[] = [];
    b.push({ k: 'sub', text: 'What it is' });
    b.push({ k: 'p', text: coverStatement(input, options).replace(/^Where the statements in this document come from\. /, '') });
    b.push({ k: 'sub', text: 'The marks' });
    b.push({
      k: 'marks',
      items: (Object.keys(PROVENANCE_WORDS) as HandoverProvenance[]).map((p) => ({ mark: p, text: p === 'ai' && !withAi ? `${PROVENANCE_MEANING[p]} Not used in this document.` : PROVENANCE_MEANING[p] })),
    });
    b.push({ k: 'sub', text: 'How to verify the signed values' });
    b.push({
      k: 'ol',
      items: [
        "Download the run's signed audit pack (Delivery, or with this report). It carries the findings, the decision record, the route and the input fingerprint, with SHA-256 hashes and the signature.",
        'Open clean-core.io/verify-pack and drop the ZIP — or run node scripts/verify-pack.mjs <pack.zip> offline with the published public key.',
        `Compare: source digest ${input.source.sha256 ?? 'not recorded'}, run ${input.run.id}${input.signedScore !== null ? `, score ${input.signedScore}` : ''}${input.route ? `, route ${input.route.route}` : ''}. If they agree, every value marked "${PROVENANCE_WORDS.signed}" restates the signed run.`,
      ],
    });
    b.push({ k: 'note', text: "What the pack does not carry, by design: the levels A–D, the business words of the process and the rules, the links between steps and findings, this document's layout. They are read again from the same source by the same engine and give the same result for the same engine version." });
    b.push({ k: 'sub', text: 'What this edition contains' });
    b.push({ k: 'p', text: editionWords(input, options) });
    b.push({ k: 'sub', text: 'The run in full' });
    b.push({
      k: 'table',
      head: ['', ''],
      rows: [
        ['Source file', `${input.source.fileName}${input.source.lines !== null ? ` · ${plural(input.source.lines, 'line')}` : ''}`],
        ['Source digest (SHA-256)', input.source.sha256 ?? 'Not recorded'],
        ['Signed run', `${input.run.id} · ${timeWords(input.run.signedAt)}`],
        ['Engine', input.run.engineVersion ?? 'Not stamped (a run signed before the engine stamp)'],
        ['SAP catalog', input.run.catalog ?? 'Not recorded'],
        ['Target profile', `${targetWords(target)}${target ? ' (bound input of the run)' : ''}`],
        ['Created', `${input.createdOn} · Clean-Core.io ${input.appVersion}`],
      ],
    });
    push('about', b);
  }

  /* A · appendix — the evidence list */
  if (has.has('appendix')) {
    const b: ReportBlock[] = [];
    b.push({ k: 'p', text: `Every finding of the signed run with its lines, step and recommendation. Line numbers point into ${input.source.fileName}.` });
    if (!rows.length) b.push({ k: 'p', text: 'The run carries no finding.' });
    else
      b.push({
        k: 'table',
        head: ['Severity', 'Finding', 'Object', 'Step', 'Lines', 'Recommendation'],
        rows: rows.map((r) => [r.severity, r.finding, r.object, stepOfLines(r.lines), fewLines(r.lines, 6), reportRecommendation(r.recommendation, target)]),
        muted: [4],
      });
    if (options.excerpts) {
      const items = rows.flatMap((r) => r.excerpts.slice(0, 2).map((q, i) => ({ label: `${r.finding} ${r.object !== '—' ? r.object : ''} · line ${r.lines[i] ?? r.lines[0]}`.replace(/\s+/g, ' '), quote: mask(q) })));
      if (items.length) b.push({ k: 'code', items });
    } else b.push({ k: 'note', text: 'Code excerpts left out (chosen on export): the line numbers point into the source file.' });
    b.push({ k: 'sub', text: 'Statements not assessed', mark: 'not-determined' });
    if (!input.coverage.unassessed.length) b.push({ k: 'p', text: 'None.' });
    else b.push({ k: 'table', head: ['Line', 'What', 'Why it is not assessed', 'Step'], rows: input.coverage.unassessed.map((u) => [`line ${u.line}`, u.label, u.why, stepOfLines([u.line])]) });
    push('appendix', b);
  }

  /* the cover — the answer first */
  const aboutRef = ref('about') ?? 'About this document';
  const facts: Array<{ value: string; label: string }> = [];
  if (input.process?.steps.length) facts.push({ value: plural(input.process.steps.length, 'step'), label: `a process reconstructed from the code${input.process.elements !== null ? `, ${plural(input.process.elements, 'element')} in the BPMN file` : ''}` });
  if (input.rules) facts.push({ value: plural(input.rules.length, 'rule'), label: 'business rules fixed in the code, each with its value and lines' });
  if (input.questions) facts.push({ value: plural(blocking.length, 'blocker'), label: blocking.length ? 'open questions that block a re-design, each with who answers' : 'no open question blocks a re-design' });
  const numbers = chapters.filter((c) => c.key !== 'about').map((c) => c.number);
  const coverReport: HandoverCover = {
    kicker: DOCUMENT_TITLE,
    title: displayTitle,
    identity: [input.program !== displayTitle ? input.program : null, 'custom ABAP', input.source.lines !== null ? plural(input.source.lines, 'line') : null, target ? TARGET_EDITION_NAMES[target] : null].filter(Boolean).join(' · '),
    lead: 'What the program does, what it touches in SAP and how far it is from clean core — read from the code by fixed rules.',
    score: input.signedScore,
    band: input.signedScore === null ? null : scoreBand(input.signedScore).label,
    answer: answerSentence(input).replace(/^[^:]+: \d+ of 100\. /, ''),
    marks: [PROVENANCE_WORDS.signed, `Decision: ${input.decision ? decisionStatusWords(input.decision).toLowerCase() : 'not read'}`],
    facts,
    rows: [
      ['Source', `${input.source.fileName} · SHA-256 ${shortDigest(input.source.sha256)}`],
      ['Signed run', `${input.run.id} · ${timeWords(input.run.signedAt)}`],
      ['Engine · catalog', `${input.run.engineVersion ?? 'not stamped'} · ${input.run.catalog ?? 'not recorded'}`],
      ['Created', `${input.createdOn} · Clean-Core.io ${input.appVersion} · chapters ${numbers.join(', ')}`],
    ],
    line: coverLine(input, options, aboutRef),
  };
  const cover: DocBlock[] = [
    {
      k: 'titlepage',
      eyebrow: DOCUMENT_TITLE,
      title: input.title && input.title !== input.program ? `${input.title} — ${input.program}` : input.program,
      subtitle: `${DOCUMENT_TITLE} — ${coverReport.lead}`,
      rows: [
        ['Clean core score', input.signedScore === null ? 'Not determined — the run carries no score' : `${input.signedScore} of 100 · ${scoreBand(input.signedScore).label.toLowerCase()}`],
        ['The answer', coverReport.answer],
        ...coverReport.facts.map((f): [string, string] => [capital(f.value), f.label]),
        ['Decision', coverReport.marks[1].replace(/^Decision: /, '')],
        ...coverReport.rows,
      ],
      note: coverReport.line,
    },
    { k: 'pagebreak' },
  ];

  const toc = chapters.map((c) => ({ key: c.key, number: c.number, title: c.title }));
  const contents: DocBlock[] = [{ k: 'toc', items: chapters.map((c) => ({ level: 1 as const, text: heading(c) })) }, { k: 'pagebreak' }];

  return {
    name,
    cover,
    contents,
    chapters,
    footer: `Restates signed run ${input.run.id} · not signed · created ${input.createdOn}`,
    documentTitle: DOCUMENT_TITLE,
    runningHead,
    runId: input.run.id,
    coverReport,
    toc,
    edition: editionWords(input, options),
  };
}

/** What each level asks of a re-design — the legend of chapter 5, in a planner's words. */
export const LEVEL_ADVICE: Readonly<Record<'A' | 'B' | 'C' | 'D', string>> = Object.freeze({
  A: 'Released API or extension point — use as is.',
  B: `Classic API, e.g. a BAPI — usable in ${TARGET_EDITION_NAMES.private}, plan a wrapper.`,
  C: 'Internal object without a stability contract — replace when you touch it.',
  D: 'Not allowed in clean core — replace before the move.',
});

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

/** The report blocks of one chapter, screened as {@link handoverBlocks} screens the document blocks. */
export function reportBlocks(chapter: HandoverChapter): ReportBlock[] {
  return chapter.report.filter((b) => b.k !== 'pagebreak').map(screenReportBlock);
}

/** The cover, screened. */
export function screenedCover(cover: HandoverCover): HandoverCover {
  return deepMask(cover) as HandoverCover;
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
      return { ...b, title: mask(b.title), subtitle: mask(b.subtitle), note: mask(b.note), ...(b.eyebrow !== undefined ? { eyebrow: mask(b.eyebrow) } : {}), rows: b.rows.map(([k, v]) => [mask(k), mask(v)] as [string, string]) };
    case 'toc':
      return { ...b, items: b.items.map((i) => ({ ...i, text: mask(i.text) })) };
    case 'callout':
      return { ...b, text: mask(b.text), ...(b.label !== undefined ? { label: mask(b.label) } : {}) };
    case 'facts':
      return { ...b, items: b.items.map(([k, v]) => [mask(k), mask(v)] as [string, string]), ...(b.title !== undefined ? { title: mask(b.title) } : {}) };
    case 'stats':
      return { ...b, items: b.items.map((i) => ({ value: mask(i.value), label: mask(i.label) })) };
    default:
      return b;
  }
}

/** Every text of a value masked — the keys that hold our own markup or a fixed word aside. */
function deepMask(v: unknown, key = ''): unknown {
  if (typeof v === 'string') return key === 'svg' || key === 'k' || key === 'mark' || key === 'tone' || key === 'id' ? v : mask(v);
  if (Array.isArray(v)) return v.map((x) => deepMask(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepMask(x, k)]));
  return v;
}

function screenReportBlock(b: ReportBlock): ReportBlock {
  return isReportOnly(b) ? (deepMask(b) as ReportBlock) : screenBlock(b as DocBlock);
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
 * v2 adds, at the end of each table before the provenance columns: the step of a rule and a finding (the line-overlap
 * derivation of `lib/analysis-report-links.ts`) and the successor SAP names for a finding's object.
 */
export function handoverTables(input: HandoverInput, options: Pick<HandoverOptions, 'excerpts'> = { excerpts: false }): HandoverTable[] {
  const objects = handoverObjects(input);
  const findings = handoverFindings(input.findings);
  const links = linkSteps({ steps: input.process?.steps ?? [], rules: input.rules, findings: input.findings, unassessed: [] });
  const stepsKnown = (input.process?.steps.length ?? 0) > 0;
  const steps = (lines: readonly number[]) => (stepsKnown ? stepWords(lines, links).replace(/^—$/, '') : '');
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
      head: ['Rule', 'What the code decides', 'Value in code', 'Lines', 'Step'],
      rows: cells((input.rules ?? []).map((r) => [r.id, r.text, r.values.join(', '), rangesWords(r.anchors), steps(r.anchors.map((a) => a.lineStart))])),
    },
    {
      name: 'Findings',
      slug: 'findings',
      head: ['Severity', 'Finding', 'Kind', 'Object', 'Lines', 'Places', 'Recommendation', ...(options.excerpts ? ['Excerpt'] : []), 'Step', 'Successor named'],
      rows: cells(
        findings.map((f) => [
          f.severity,
          f.finding,
          f.kind,
          f.object,
          f.lines.join(', '),
          String(f.lines.length),
          reportRecommendation(f.recommendation, input.run.target),
          ...(options.excerpts ? [f.excerpts[0] ?? ''] : []),
          steps(f.lines),
          f.successor ?? '',
        ]),
      ),
    },
  ];
  // Every row says where it comes from: a CSV travels without the page and
  // without the workbook's properties, so the run, the source digest and that the file is not signed stand in it.
  const provenance = [input.run.id, input.source.sha256 ?? 'not recorded', HANDOVER_FILE_STATUS];
  return tables.map((t) => ({ ...t, head: [...t.head, ...HANDOVER_PROVENANCE_COLUMNS], rows: t.rows.map((r) => [...r, ...provenance]) }));
}

/** The columns every table row ends with: which signed run it restates, from which source, and what the file is. */
export const HANDOVER_PROVENANCE_COLUMNS = ['Signed run restated', 'Source SHA-256', 'This file'] as const;
export const HANDOVER_FILE_STATUS = 'Not signed — a restatement of the signed run; check it against the audit pack';

/** The note every table file carries in its first line or its properties. */
export const HANDOVER_TABLES_NOTE =
  'Clean-Core.io analysis report. Findings restate the signed run; the levels A–D are orientation from SAP\'s published lists and never signed; this file itself is not signed.';
