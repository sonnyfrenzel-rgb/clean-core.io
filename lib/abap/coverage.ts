import { tokenize } from './declaration-parser';
import { maskLiterals } from './statement-reader';
import { readTableDependencies } from './table-dependencies';

/**
 * What the evidence engine did NOT judge.
 *
 * Why this exists: a program with no findings reads as a clean program, and for
 * two of the seven starter examples that was wrong in the most visible place the
 * product has. `Z_SALES_ORDER_CREATOR` — a legacy sales-order program — returns
 * zero findings while making three local `CALL FUNCTION` calls, because the RFC
 * detector only fires on `CALL FUNCTION ... DESTINATION`. `Z_INVOICE_EXTRACTOR`
 * returns two findings and writes a file with `OPEN DATASET`, which no detector
 * looks at. Somebody opening this product for the first time is more likely than
 * not to land on a legacy example the engine calls spotless.
 *
 * The detectors for those constructs are a later release. What is wrong *now* is
 * not the missing detector, it is the silence: "no findings" and "nothing to
 * find" are different statements, and only one of them was true.
 *
 * So the engine says what it stepped over. This is deliberately not a finding
 * list — an unassessed construct is not a defect, and presenting it as one would
 * trade a false clean bill for a false accusation. It is the boundary of the
 * question the engine actually answered.
 *
 * Every match runs over `tokenize()` output with `maskLiterals` applied, so a
 * construct named in a comment or inside a literal is not a hit. The comment
 * claimed that before the masking was there: `tokenize` keeps a literal's
 * content, so `WRITE 'TO'.` satisfied the `WRITE … TO` exclusion and classic
 * list output went unrecorded — a program whose only statement is that one
 * reported complete coverage.
 * The delimiters stay, because `CALL FUNCTION 'name'` is told
 * from `CALL FUNCTION lv_name` by the quote alone.
 */

export type CoverageGap =
  | 'file-io'
  | 'classic-list-output'
  | 'local-function-call'
  | 'dynamic-invocation'
  | 'dynamic-target'
  | 'macro'
  | 'generated-code'
  | 'include-not-read';

/**
 * Which gaps can hide clean-core-relevant behaviour — a database access, an
 * API call, a write — and therefore cap a verdict from engine 3.5.9
 * (`ENGINE_READS_359_FROM`, `routeExtensibility`). A gap that is false here is
 * known for what it is and touches no SAP object; it is still listed as not
 * assessed, it only does not stand in for an unknown.
 */
export const MATERIAL_COVERAGE_GAPS: Readonly<Record<CoverageGap, boolean>> = {
  // Statements no detector read: any access may stand in them.
  'include-not-read': true,
  // Data leaves or enters the system through the server's file system, which ABAP Cloud does not have.
  'file-io': true,
  // A function module none of SAP's files list: it may read or write SAP's tables or be an unreleased API.
  'local-function-call': true,
  // The target is computed at runtime: the call may reach anything the engine would flag.
  'dynamic-invocation': true,
  // The table or type is named at runtime: which SAP object is read or written is not settled.
  'dynamic-target': true,
  // The statements a macro stands for are not read where they run.
  'macro': true,
  // The code that runs does not exist until runtime.
  'generated-code': true,
  // WRITE list output: presentation of data already read; it reads or writes no SAP object.
  'classic-list-output': false,
};

export interface UnassessedConstruct {
  gap: CoverageGap;
  /** What was seen, in the reader's words rather than a regex. */
  label: string;
  /** Why the detector set cannot judge it — not an accusation, a limit. */
  why: string;
  line: number;
  snippet: string;
}

export interface CoverageReport {
  unassessed: UnassessedConstruct[];
  /** True when nothing in the source falls outside what the detectors judge. */
  complete: boolean;
  /** One line per distinct gap, for a surface that has no room for every hit. */
  gaps: Array<{ gap: CoverageGap; label: string; count: number; firstLine: number }>;
  /**
   * Local function-module calls the catalog answered instead (roadmap 3.0.6) —
   * present when the caller passed `answerCall`. Not a gap: SAP's own files
   * state what the module is. Not a level either: the answer carries SAP's
   * verbatim state, never the A–D letter.
   */
  answered?: CatalogAnsweredCall[];
}

/** A local `CALL FUNCTION` the catalog answered — see `CoverageOptions.answerCall`. */
export interface CatalogAnsweredCall {
  name: string;
  /** Verbatim SAP state, e.g. `classicAPI` — or, with `file: 'partner'`, the partner's. */
  state: string;
  /** From engine 3.5.8 (`ENGINE_READS_358_FROM`) also `partner`: a partner's classification file answered. */
  file: 'release' | 'classification' | 'partner';
  /** With `file: 'partner'`: whose file, so the answer is never read as SAP's. */
  partnerClassification?: { namespace: string; file: string; commit?: string };
  /** What SAP's file says, and that it is a classification, not a runtime check. */
  answer: string;
  line: number;
  snippet: string;
}

export interface CoverageOptions {
  /**
   * The catalog's answer for a function module, or null. Injected rather than
   * imported: this module carries no catalog, so the screens that call it in a
   * browser do not ship 4 MB of SAP data. The evidence engine passes
   * `functionModuleCatalogAnswer` (`catalog-service.ts`).
   */
  answerCall?: (name: string) => {
    name: string;
    state: string;
    file: 'release' | 'classification' | 'partner';
    answer: string;
    partnerClassification?: { namespace: string; file: string; commit?: string };
  } | null;
  /**
   * From engine 3.0.18 (`ENGINE_READS_FROM`) the evidence engine reports
   * application-server file access as a finding (`dataset-io`), so it is no
   * longer a construct no detector judges. The engine passes true from that
   * version; every other caller, and a run of an earlier engine, keeps the gap.
   */
  datasetAssessed?: boolean;
  /**
   * From engine 3.0.21 (`ENGINE_READS_3021_FROM`) a macro is named where it is
   * used, not only where it is defined, and the definition says what this
   * engine actually does with it: the statements of a macro body are read once,
   * where they are written, and never at the lines that use the macro. The
   * engine passes true from that version; every other caller, and a run of an
   * earlier engine, keeps the definition alone with its earlier sentence.
   */
  macroUsesNamed?: boolean;
  /**
   * From engine 3.3.0 (`ENGINE_READS_330_FROM`, ER-01): the statements are cut
   * with `tokenize`'s `multiLineTemplates`, so a string template whose embedded
   * expression spans lines no longer swallows the rest of the source — and with
   * it every construct this report should have listed. The engine passes true
   * from that version; `resolvedCalls` indices assume it.
   */
  multiLineTemplates?: boolean;
  /**
   * From engine 3.4.0 (`ENGINE_READS_340_FROM`, B1): a dynamic target is closed by a constant only in the scope
   * the constant is declared in (`readTableDependencies`, `scopedConstants`), so a `FROM (name)` whose constant
   * stands in another routine is a `dynamic-target` gap. The engine passes true from that version.
   */
  scopedConstants?: boolean;
  /**
   * From engine 3.5.5 (`ENGINE_READS_355_FROM`): the `local-function-call` gap names what is assessed — the RFC form
   * and a local call of a module SAP's files list (`answerCall`) — and says this call is in neither group. The engine
   * passes true from that version; every other caller, and a run of an earlier engine, keeps the earlier sentence.
   */
  localCallSentence355?: boolean;
  /**
   * From engine 3.3.0 (ER-02): the dynamic `CALL FUNCTION name` statements whose
   * name the source closes, by statement index, with the module they call
   * (`resolveDynamicCalls`). Such a call is no `dynamic-invocation` gap: it is
   * read as the literal call of that module — answered by the catalog where
   * `answerCall` knows it, a `local-function-call` gap where not.
   */
  resolvedCalls?: ReadonlyMap<number, string>;
}

interface Rule {
  gap: CoverageGap;
  label: string;
  why: string;
  /**
   * Applied to the comment-stripped, literal-masked, upper-cased statement text.
   * `unresolved`
   * says whether `readTableDependencies` left a dynamic target of this statement
   * open — a question the text alone cannot answer, because `FROM (lc_tab)` is
   * closed by a constant declared somewhere else.
   */
  test: (upper: string, at: Context) => boolean;
  /** Read per statement where the sentence has to name what it saw. */
  whyAt?: (upper: string, at: Context) => string;
}

interface Context {
  unresolved: boolean;
  /** Program includes this statement names whose text the source does not hold. */
  includesNotRead: string[];
  /** The macro this statement uses, with the line it is defined on (`macroUsesNamed` only). */
  macroUse: { name: string; definedAt: number } | null;
  /** Whether the 3.0.21 macro sentences apply (`CoverageOptions.macroUsesNamed`). */
  macroUsesNamed: boolean;
  /** Whether the 3.5.5 sentence of the local call applies (`CoverageOptions.localCallSentence355`). */
  localCallSentence355: boolean;
}

const RULES: Rule[] = [
  {
    // G4-F2: `INCLUDE zcc_ref_021_rules.` named a source the upload did not
    // hold, the rule that decided the result stood in it, and the engine
    // reported no finding, a score of 95 and "no legacy pattern was detected".
    // Nothing had been found clean; the deciding part had not been read. The
    // skeleton (`include-not-read`) and the review tasks already said so; the
    // score, the route and the Design text, which read this report, did not.
    gap: 'include-not-read',
    label: 'Include whose source was not uploaded',
    why: 'The text of the include is not part of this source, so no detector read the statements in it — what it does is not determined, and nothing found or not found here speaks for it.',
    whyAt: (_s, at) =>
      `${at.includesNotRead.map((name) => `Include ${name}`).join(', ')} ${
        at.includesNotRead.length === 1 ? 'was' : 'were'
      } not uploaded — what ${at.includesNotRead.length === 1 ? 'it does' : 'they do'} is not determined. ` +
      // No "upload the include": a project cannot take further includes (open
      // question "Add the includes", ADR-081). What does read them is an
      // analysis of the program uploaded together with its includes.
      'No detector read the statements in it, so nothing found or not found here speaks for them. This project cannot take further includes; an analysis of the program uploaded together with its includes reads them.',
    test: (_s, at) => at.includesNotRead.length > 0,
  },
  {
    gap: 'file-io',
    label: 'Application-server file access',
    why: 'No detector evaluates dataset I/O, so neither the data leaving the system nor its replacement path has been assessed.',
    test: (s) => /^(OPEN|READ|CLOSE|DELETE)\s+DATASET\b/.test(s) || /^TRANSFER\b/.test(s),
  },
  {
    gap: 'local-function-call',
    label: 'Local function-module call',
    why: 'Only CALL FUNCTION with DESTINATION is assessed, as an RFC. A local call — a BAPI among them — is not looked at, so whether a released API replaces it is unknown.',
    // From 3.5.5 (`ENGINE_READS_355_FROM`): the sentence above stopped being true in 3.0.6, when the catalog began
    // answering a local call of a module SAP's files list; an earlier run keeps the sentence it signed.
    whyAt: (_s, at) =>
      at.localCallSentence355
        ? 'A call with DESTINATION is assessed as an RFC, and a local call of a function module SAP\'s published files list is answered with SAP\'s state for it. This call is in neither group, so whether a released API replaces it is unknown.'
        : 'Only CALL FUNCTION with DESTINATION is assessed, as an RFC. A local call — a BAPI among them — is not looked at, so whether a released API replaces it is unknown.',
    // A quoted name and no DESTINATION anywhere in the statement.
    test: (s) => /^CALL\s+FUNCTION\s+'/.test(s) && !/\bDESTINATION\b/.test(s),
  },
  {
    gap: 'dynamic-invocation',
    label: 'Dynamic call or field access',
    why: 'The target is computed at runtime, so static analysis cannot name what is reached. The call may resolve to something the engine would otherwise flag.',
    test: (s) =>
      // CALL FUNCTION <variable> — a name that is not a literal
      /^CALL\s+FUNCTION\s+(?!')/.test(s) ||
      // A dynamic method name stands in parentheses, and the parenthesis is not
      // always the one right after METHOD. `CALL METHOD (class)=>(meth)` was
      // recognised; `CALL METHOD lo_service->(lv_method)` — the ordinary
      // instance form, and the common one — was not, so a statement whose
      // target no static analysis can name came back with no finding and
      // `coverage.complete = true`, and `routeExtensibility` could score the
      // extension 100 and call it trivial.
      // Both selectors, and the object or class before them.
      /^CALL\s+METHOD\s*\(/.test(s) ||
      /^CALL\s+METHOD\s+[\w<>/~-]*(?:->|=>)\s*\(/.test(s) ||
      /^CREATE\s+OBJECT\s*\(/.test(s) ||
      /^PERFORM\s*\(/.test(s) ||
      /\bASSIGN\s*\(/.test(s),
  },
  {
    gap: 'classic-list-output',
    label: 'Classic list output',
    why: 'WRITE list processing does not exist in ABAP for Cloud Development, but no detector scores it — the classic UI detectors cover dynpro and classic ALV only. Recorded as unassessed rather than scored, because turning it into a finding would re-grade existing analyses.',
    // `WRITE x TO y` is string formatting, not list output, so it is excluded.
    test: (s) => /^WRITE\b/.test(s) && !/\bTO\b/.test(s),
  },
  {
    gap: 'dynamic-target',
    label: 'Table or type named at runtime',
    why: 'The statement takes its table or type from a value the source does not close — an input, a variable, SQL text built at runtime. The engine names no target it cannot establish; a value the source shows for it, such as a DEFAULT, is listed as a possible target in the data coupling, never as the dependency.',
    test: (_s, at) => at.unresolved,
  },
  {
    // From 3.0.21: the line that uses a macro. ABAP puts the macro's statements
    // here when it compiles; this engine does not, so what runs at this line was
    // read only where the macro is written.
    gap: 'macro',
    label: 'Macro not expanded',
    why: 'This statement uses a macro. This engine does not expand macros, so the statements the macro stands for are read where it is defined, not here where they run.',
    whyAt: (_s, at) =>
      `This statement uses the macro ${at.macroUse!.name}, defined at line ${at.macroUse!.definedAt}. This engine does not expand macros, so the statements it stands for are read once where it is defined, not here where they run, and with its placeholders &1 to &9 unfilled.`,
    test: (_s, at) => at.macroUse !== null,
  },
  {
    gap: 'macro',
    label: 'Macro definition',
    why: 'Macro bodies are expanded by the compiler, not by this engine, so any statement written inside one is invisible to every detector.',
    whyAt: (_s, at) =>
      at.macroUsesNamed
        ? 'This engine does not expand macros. The statements inside this definition are read once, where they are written, with the placeholders &1 to &9 unfilled — never at the lines that use the macro, each of which is listed on its own.'
        : 'Macro bodies are expanded by the compiler, not by this engine, so any statement written inside one is invisible to every detector.',
    test: (s) => /^DEFINE\s+\w/.test(s),
  },
  {
    gap: 'generated-code',
    label: 'Code generated at runtime',
    why: 'The program writes or generates further ABAP, whose content does not exist until it runs and therefore cannot be assessed here.',
    test: (s) => /^INSERT\s+REPORT\b/.test(s) || /^GENERATE\s+SUBROUTINE\s+POOL\b/.test(s),
  },
];

/** Keeps a snippet readable in a table cell without hiding what matched. */
function trim(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 160 ? `${flat.slice(0, 157)}...` : flat;
}

/**
 * The program includes a statement names: `INCLUDE zfoo.`, `INCLUDE zfoo IF
 * FOUND.`, the chained `INCLUDE: zfoo, zbar.`. `INCLUDE STRUCTURE` and
 * `INCLUDE TYPE` are a type component, not a source — a table dependency read
 * by `table-dependencies.ts` (R29), and no include in this sense (CC-045). The
 * symbol includes in angle brackets (`INCLUDE <icon>.`) are left out with them:
 * they declare SAP's icon and list constants, no logic.
 */
function programIncludesOf(upper: string): string[] {
  // The keyword alone: `included_flag = 1.` is an assignment, not an include.
  const head = /^INCLUDE(?=[\s:])\s*(:?)\s*/.exec(upper);
  if (!head || /^INCLUDE\s+(?:STRUCTURE|TYPE)\b/.test(upper)) return [];
  const rest = upper.slice(head[0].length).replace(/\.\s*$/, '');
  const parts = head[1] ? rest.split(',') : [rest];
  return parts
    .map((part) => /^\s*([\w/]+)(?=\s|$)/.exec(part)?.[1] ?? '')
    .filter((name) => name !== '' && name !== 'STRUCTURE' && name !== 'TYPE');
}

/**
 * The includes whose text this source carries anyway: a user who uploads a
 * program with its includes pastes them into the one source the analysis
 * takes, and each include then begins with the header the ABAP editor writes —
 * `*& Include ZFOO`, or SAP's own `***INCLUDE LZFOOF01.`. Apart from that
 * three-asterisk form, only a comment line whose words *begin* with
 * `Include <name>` counts, and not one with a period after the name:
 * `*INCLUDE zfoo.` is a statement commented out, not the text of zfoo, and a
 * remark such as `* rules (Include ZFOO)` is a remark.
 */
function includesCarried(code: string): Set<string> {
  const carried = new Set<string>();
  for (const line of code.split(/\r?\n/)) {
    const header =
      /^\*{3}INCLUDE\s+([\w/]+)/i.exec(line) ?? /^\*+&?\s*INCLUDE\s+([\w/]+)(?!\s*\.)(?=\s|$)/i.exec(line);
    if (header) carried.add(header[1].toUpperCase());
  }
  return carried;
}

/**
 * The macros a source defines, by upper-cased name, with the line each is
 * defined on. `DEFINE name.` opens one and `END-OF-DEFINITION.` closes it; a
 * name defined twice keeps its first line.
 */
function macroDefinitions(statements: ReturnType<typeof tokenize>): Map<string, number> {
  const out = new Map<string, number>();
  for (const stmt of statements) {
    const name = /^\s*DEFINE\s+([\w/-]+)/i.exec(maskLiterals(stmt.text))?.[1]?.toUpperCase();
    if (name && !out.has(name)) out.set(name, stmt.line);
  }
  return out;
}

export function assessCoverage(code: string, options: CoverageOptions = {}): CoverageReport {
  const unassessed: UnassessedConstruct[] = [];
  const answered: CatalogAnsweredCall[] = [];
  const cut = { multiLineTemplates: options.multiLineTemplates === true };
  const unresolved = new Set(readTableDependencies(code, { ...cut, scopedConstants: options.scopedConstants === true }).unresolved.map((target) => target.statement));
  const carried = includesCarried(code);
  const statements = tokenize(code, cut);
  const macros = options.macroUsesNamed ? macroDefinitions(statements) : new Map<string, number>();
  let inMacroBody = false;

  for (const [index, stmt] of statements.entries()) {
    // From 3.3.0 (ER-02): a call whose name the source closes reads as the literal call of that module.
    const resolved = options.resolvedCalls?.get(index);
    const masked = maskLiterals(stmt.text).toUpperCase().trim();
    const upper = resolved ? masked.replace(/^CALL\s+FUNCTION\s+[A-Z_][\w/]*/, "CALL FUNCTION ' '") : masked;
    // A macro used inside another macro's body is the nesting this engine
    // does not follow; the body is reported with its definition.
    const head = /^([\w/-]+)\s*:?/.exec(upper)?.[1] ?? '';
    const definedAt = !inMacroBody && head !== 'DEFINE' ? macros.get(head) : undefined;
    if (/^DEFINE\s+\w/.test(upper)) inMacroBody = true;
    else if (/^END-OF-DEFINITION\b/.test(upper)) inMacroBody = false;
    const at: Context = {
      unresolved: unresolved.has(index),
      includesNotRead: programIncludesOf(upper).filter((name) => !carried.has(name)),
      macroUse: definedAt !== undefined ? { name: head, definedAt } : null,
      macroUsesNamed: options.macroUsesNamed === true,
      localCallSentence355: options.localCallSentence355 === true,
    };
    for (const rule of RULES) {
      if (rule.gap === 'file-io' && options.datasetAssessed) continue;
      if (!rule.test(upper, at)) continue;
      // What the catalog already knows is not a gap: a local call of a
      // function module SAP's files list is answered by them.
      if (rule.gap === 'local-function-call' && options.answerCall) {
        const name = resolved ?? /^\s*CALL\s+FUNCTION\s+'([^']+)'/i.exec(stmt.text)?.[1];
        const answer = name ? options.answerCall(name) : null;
        if (answer) {
          answered.push({ ...answer, line: stmt.line, snippet: trim(stmt.text) });
          break;
        }
      }
      unassessed.push({
        gap: rule.gap,
        // From 3.0.21 a definition and every use share one label, so the line
        // that counts them ("3 × macro not expanded") does not call a use a definition.
        label: rule.gap === 'macro' && at.macroUsesNamed ? 'Macro not expanded' : rule.label,
        why: rule.whyAt ? rule.whyAt(upper, at) : rule.why,
        line: stmt.line,
        snippet: trim(stmt.text),
      });
      // One statement is reported once, under the first rule that claims it.
      break;
    }
  }

  const byGap = new Map<CoverageGap, { gap: CoverageGap; label: string; count: number; firstLine: number }>();
  for (const u of unassessed) {
    const seen = byGap.get(u.gap);
    if (seen) seen.count += 1;
    else byGap.set(u.gap, { gap: u.gap, label: u.label, count: 1, firstLine: u.line });
  }

  return {
    unassessed,
    complete: unassessed.length === 0,
    gaps: [...byGap.values()].sort((a, b) => a.firstLine - b.firstLine),
    ...(options.answerCall ? { answered } : {}),
  };
}

/**
 * The sentence a surface should print instead of implying a clean result.
 *
 * Returns null when coverage is complete, so a caller can render nothing rather
 * than a reassurance — "we checked everything" is a claim with its own burden.
 */
export function coverageCaveat(report: CoverageReport): string | null {
  if (report.complete) return null;
  const parts = report.gaps.map(
    (g) => `${g.count} × ${g.label.toLowerCase()}`,
  );
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Not assessed: ${list}. A result covers what the engine checks, which is not the whole program.`;
}
