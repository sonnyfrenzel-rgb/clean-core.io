import { buildProcessMapModel, isDecisionTag, isEventTag, type ProcessMapModel } from '@/lib/process-map';
import { applyNaming, namingContextOf } from '@/lib/process-naming';
import { readProcess, readRules, readTableAccess, tablesOf } from '@/lib/first-look';
import { countSourceLines } from '@/lib/source-lines';
import { engineVersionOfProject } from '@/lib/run-engine-version';
import { codeLinesOf, findingsBySeverity, signedAtWords, type OpeningElement, type OpeningFacts, type OpeningRule } from '@/lib/analyze-opening';
import type { BusinessRuleSet } from '@/lib/abap/business-rule-set';
import type { BpmnExport } from '@/lib/bpmn/export';

/**
 * The facts the opening screen says (`lib/analyze-opening.ts`, ADR-146), read from the signed run and the source it
 * signed — and from nothing else: no model text, no invented number. The process is the run's own process model,
 * built the way the map builds it (`hooks/useProcessMap.ts`: the same reading exports, the same mapper) with the
 * engine's names only (`applyNaming(…, null)` — a model's names arrive on the map, never here). The rules are the
 * rule register the text around the map reads (`useAroundTheMap`). The findings and the time are the run's own
 * fields (`evidenceReport`, `auditMetadata.modelCard.analysisTimestamp`); before the run is signed there are none.
 */

/** How many elements of the main path the opening draws — what fits one screen at 1440 px. */
export const PATH_SHOWN = 14;

const STEP_TAGS = new Set([
  'task',
  'serviceTask',
  'sendTask',
  'receiveTask',
  'userTask',
  'manualTask',
  'businessRuleTask',
  'scriptTask',
  'callActivity',
  'subProcess',
]);

/** The first elements of the top plane that carry a line, in the map's own order. */
export function pathOf(model: ProcessMapModel | null, max = PATH_SHOWN): OpeningElement[] {
  if (!model) return [];
  const out: OpeningElement[] = [];
  for (const e of model.elements) {
    if (out.length >= max) break;
    if (e.plane !== null || !e.anchor) continue;
    const shape: OpeningElement['shape'] | null = isDecisionTag(e.tag)
      ? 'decision'
      : isEventTag(e.tag)
        ? /end/i.test(e.tag)
          ? 'end'
          : 'event'
        : STEP_TAGS.has(e.tag)
          ? 'step'
          : null;
    if (!shape) continue;
    out.push({ id: e.id, shape, label: e.plainName ?? e.technicalName, lineStart: e.anchor.lineStart, lineEnd: e.anchor.lineEnd });
  }
  return out;
}

/** The first rules, each on the first line it stands on (at most three). */
export function ruleChipsOf(ruleSet: BusinessRuleSet | null, max = 3): OpeningRule[] {
  if (!ruleSet) return [];
  const out: OpeningRule[] = [];
  for (const rule of ruleSet.rules) {
    if (out.length >= max) break;
    const line = rule.parameters[0]?.lineStart ?? rule.sentences[0]?.anchors[0]?.lineStart ?? null;
    if (typeof line === 'number' && line > 0) out.push({ label: rule.label, line });
  }
  return out;
}

export interface OpeningFactsInput {
  source: string;
  fileName: string;
  /** The run's line count; the source's own when no run is signed yet (after a start). */
  lineCount: number | null;
  model: ProcessMapModel | null;
  ruleSet: BusinessRuleSet | null;
  tables: number | null;
  /** The signed run's `evidenceReport`; undefined before it is signed. */
  evidenceReport?: unknown;
  /** When the run was signed, as recorded. */
  signedAt?: unknown;
}

export function openingFactsFrom(input: OpeningFactsInput): OpeningFacts {
  const path = pathOf(input.model);
  const ruleChips = ruleChipsOf(input.ruleSet);
  const program = input.ruleSet?.program || input.fileName.replace(/\.(abap|txt)$/i, '') || input.fileName;
  const decisions = input.model ? input.model.elements.filter((e) => isDecisionTag(e.tag)).length : null;
  const elements = input.model ? input.model.traceability.flowNodes : null;
  const placed = [...path.map((p) => p.lineStart), ...ruleChips.map((r) => r.line)];
  return {
    program,
    lines: input.lineCount,
    tables: input.tables,
    elements: elements && elements > 0 ? elements : null,
    decisions: elements && elements > 0 ? decisions : null,
    path,
    rules: input.ruleSet ? input.ruleSet.rules.length : null,
    ruleChips,
    findings: input.evidenceReport === undefined ? null : findingsBySeverity(input.evidenceReport),
    signedAt: signedAtWords(input.signedAt),
    code: codeLinesOf(input.source, placed),
  };
}

/** The process model from reading exports, with the engine's names only. */
export function openingModelOf(source: string, exports: { bpmn: BpmnExport; technical: BpmnExport }, fileName: string, engineVersion: string | null): ProcessMapModel {
  const named = applyNaming(namingContextOf(source, { engineVersion }), null);
  return buildProcessMapModel({ bpmn: exports.bpmn, technical: exports.technical, named, fileName });
}

/** What a hydrated project says about its run, read as unknowns (`loadProjectAndHydrate` spreads the run over it). */
export function runFieldsOf(project: object | null): { lineCount: number | null; evidenceReport: unknown; signedAt: unknown } {
  const p = (project ?? {}) as {
    inputFingerprint?: { lineCount?: unknown };
    auditMetadata?: { inputFingerprint?: { lineCount?: unknown }; modelCard?: { analysisTimestamp?: unknown } };
    evidenceReport?: unknown;
    createdAt?: unknown;
  };
  const lc = p.inputFingerprint?.lineCount ?? p.auditMetadata?.inputFingerprint?.lineCount;
  return {
    lineCount: typeof lc === 'number' && lc > 0 ? lc : null,
    evidenceReport: p.evidenceReport,
    signedAt: p.auditMetadata?.modelCard?.analysisTimestamp ?? (typeof p.createdAt === 'string' ? p.createdAt : undefined),
  };
}

/**
 * The facts in the browser: the process off the page's thread through the reading worker (the map's request, so a
 * cached reading is shared), the rules and the tables here. `signed`: the run signed exactly this source.
 */
export async function readOpeningFacts(input: {
  project: object | null;
  source: string;
  fileName: string;
  processName: string;
  signed: boolean;
}): Promise<OpeningFacts> {
  const engineVersion = engineVersionOfProject(input.project);
  const { readingExportsOffThread } = await import('@/lib/bpmn/reading-exports-client');
  const exports = await readingExportsOffThread(input.source, {
    processName: input.processName || input.fileName,
    sourceFileName: input.fileName,
    exporterVersion: engineVersion,
  });
  const model = openingModelOf(input.source, exports, input.fileName, engineVersion);
  let ruleSet: BusinessRuleSet | null = null;
  let tables: number | null = null;
  try {
    ruleSet = readRules(input.source, readProcess(input.source), engineVersion);
  } catch {
    ruleSet = null;
  }
  try {
    tables = tablesOf(readTableAccess(input.source)).size;
  } catch {
    tables = null;
  }
  const run = runFieldsOf(input.project);
  return openingFactsFrom({
    source: input.source,
    fileName: input.fileName,
    lineCount: input.signed ? run.lineCount ?? countSourceLines(input.source) : countSourceLines(input.source),
    model,
    ruleSet,
    tables,
    evidenceReport: input.signed ? run.evidenceReport : undefined,
    signedAt: input.signed ? run.signedAt : undefined,
  });
}
