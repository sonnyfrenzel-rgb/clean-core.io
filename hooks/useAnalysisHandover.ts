'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadProjectAndHydrate } from '@/lib/project-loader';
import { handoverSourceOf, HANDOVER_SOURCE_REFUSAL, type HandoverSourceRefusal } from '@/lib/analysis-handover-source';
import { useProjectEvidence } from '@/hooks/useProjectEvidence';
import { useAbcdCatalogLookup } from '@/hooks/useAbcdCatalogLookup';
import { useAroundTheMap } from '@/hooks/useAroundTheMap';
import { useOpenQuestions } from '@/hooks/useOpenQuestions';
import { useSignedInUid } from '@/components/workspace/BusinessRulesEditor';
import { isProjectOwner } from '@/lib/project-readers';
import { engineVersionOfProject } from '@/lib/run-engine-version';
import { catalogLookupTargetOf } from '@/lib/assessment-target';
import { accessUseOfKind } from '@/lib/findings-view';
import type { CloudReadinessGrade } from '@/lib/abap/abcd-classification';
import { scoreBreakdown } from '@/lib/clean-core-score';
import { scoreRuleFor, signedEngineVersionOf } from '@/lib/score-rule';
import { signedRouteReport } from '@/lib/signed-route-report';
import { buildArchitectureContract, contractForDisplay } from '@/lib/architecture-contract';
import { analysisAuthorshipOf } from '@/lib/ai-authorship';
import { aiMarkingStatement } from '@/lib/ai-marking';
import { readStoredAnalysis } from '@/lib/money-honesty';
import { familyTitleOf } from '@/lib/family-title';
import { sapNamesForDisplay } from '@/lib/sap-naming';
import { programSummaryFactsOf } from '@/lib/program-summary-facts';
import { businessInShort, programSummary } from '@/lib/program-summary-text';
import { APP_VERSION } from '@/lib/version';
import { getAuth } from '@/lib/firebase';
import { ownDecisionRead, readDecisionOnce, type HeldDecisionRead } from '@/lib/decision-read-once';
import { decisionOfRead } from '@/lib/journey-next';
import { oneNextStep } from '@/lib/next-step-rule';
import { workflowSteps } from '@/lib/workflow-steps';
import { handoverDecisionOf, handoverNextStepOf } from '@/lib/analysis-report-decision';
import type { HandoverInput } from '@/lib/analysis-handover';
import type { ProcessMapModel } from '@/lib/process-map';
import type { ProcessDocument } from '@/lib/process-document';
import type { AnalysisData, Project } from '@/lib/types';

/**
 * What the handover page reads (release 3.5.5, `lib/analysis-handover.ts`) — the same things Analyze reads, from the
 * same places, and nothing else:
 *
 *   - the project and its signed run (`loadProjectAndHydrate`; an invited reader reads it as on every tool);
 *   - the evidence of the signed run, computed by the server with the run's inputs (`useProjectEvidence`);
 *   - the levels A–D of the objects it names (`useAbcdCatalogLookup` — SAP's lists, orientation);
 *   - the engine's reading of the signed source: the rules (`useAroundTheMap` with `model: false`), the process map
 *     drawn in the reading worker with the engine's names only — the stored business names of a model are not read —
 *     and the process description built from it (`buildProcessDocument`, `documentationPage`);
 *   - the open questions (`useOpenQuestions`);
 *   - where the decision stands and the one next step (report v2): the decision route as every tool's next-step bar
 *     reads it (`readDecisionOnce`, a GET shared with the header's read under way) and the one rule table
 *     (`oneNextStep`). Read only; the report restates the state, it never takes a decision.
 *
 * No model is called and nothing is written: every read is a read, and the narrative of a model is only the one the
 * run already stored. The BPMN file is the plain reading drawn here — the file Documentation saves, without stored
 * model names.
 */
export type HandoverReadState = 'loading' | 'ready' | 'missing' | 'failed' | 'refused';

export interface AnalysisHandoverRead {
  state: HandoverReadState;
  project: Project | null;
  owner: boolean;
  /** The document's input once the evidence is in; null before. */
  input: HandoverInput | null;
  /** Still reading: the process, the rules, the levels or the questions. The document can be made without them. */
  pending: string[];
  /** The BPMN 2.0 file of the signed source (plain names), or null while it is drawn or when it could not be. */
  bpmnXml: string | null;
  /** Why the evidence could not be read, or null. */
  evidenceFailed: string | null;
  /** Why no handover is made from this project's source (state `refused`), or null. */
  refusal: { reason: HandoverSourceRefusal; sentence: string } | null;
}

type ProcessRead =
  | { state: 'reading' }
  | { state: 'failed' }
  | { state: 'ready'; model: ProcessMapModel; document: ProcessDocument | null; bpmnXml: string };

/** A contract's limit sentence without the code references written for developers (a path in backticks). */
function plainLimit(sentence: string): string {
  return sentence.replace(/\s*\([^()]*`[^()]*\)/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
}

export function useAnalysisHandover(projectId: string): AnalysisHandoverRead {
  const [project, setProject] = useState<Project | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await loadProjectAndHydrate(projectId);
        if (cancelled) return;
        setProject(loaded);
        setLoadState(loaded ? 'ready' : 'missing');
      } catch (err) {
        if (cancelled) return;
        const code = (err as { code?: unknown } | null)?.code;
        setLoadState(code === 'permission-denied' ? 'missing' : 'failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const uid = useSignedInUid();
  const owner = isProjectOwner(project, uid);
  const engineVersion = engineVersionOfProject(project);
  const hasRun = typeof project?.activeRunId === 'string' && project.activeRunId.length > 0;

  /**
   * The source the active signed run signed — and only that one (`lib/analysis-handover-source.ts`): the run's
   * fingerprint, its mirror on the project agreeing with it, the source hashing to it, and the server's evidence
   * computed from the same text. Refused with its reason otherwise; no chapter is built from another source.
   */
  const evidence = useProjectEvidence(projectId, hasRun && Boolean(project?.legacyCode), project?.activeRunId ?? '');
  const evidenceSha = evidence.state === 'ready' ? evidence.value.sourceSha256 : undefined;
  const binding = useMemo(() => handoverSourceOf(project, evidenceSha), [project, evidenceSha]);
  const signedSource = binding.ok ? binding : null;
  const report = evidence.state === 'ready' && binding.ok ? evidence.value.evidence : null;

  const levelObjects = useMemo(
    () => (report?.findings ?? []).filter((f) => f.objectName).map((f) => ({ name: f.objectName!.trim().toUpperCase(), use: accessUseOfKind(f.kind) })),
    [report],
  );
  // The run's engine decides the level rule (3.5.8, `ENGINE_READS_358_FROM`), as on the Analyze page.
  const levelLookup = useAbcdCatalogLookup(levelObjects, project ? catalogLookupTargetOf(project) : null, engineVersion);

  // The rules and the text around the map, exactly as Analyze reads them — `model: false`: no rewording is asked for.
  const around = useAroundTheMap({ project, projectId, owner: false, model: false, source: signedSource?.source ?? null });
  const questions = useOpenQuestions(project, projectId);

  /* ---- where the decision stands (report v2): the same GET the next-step bar makes, joined while under way ---- */
  const [decisionRead, setDecisionRead] = useState<HeldDecisionRead | null>(null);
  useEffect(() => {
    if (!projectId || !hasRun) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const user = getAuth().currentUser;
        const token = await user?.getIdToken();
        if (!user || !token) {
          if (!cancelled) setDecisionRead({ projectId, uid: null, state: 'failed', value: null });
          return;
        }
        const answer = await readDecisionOnce(projectId, user.uid, token);
        if (!cancelled) setDecisionRead({ projectId, uid: user.uid, state: answer.ok ? 'ready' : 'failed', value: answer.ok ? answer.value : null });
      } catch {
        if (!cancelled) setDecisionRead({ projectId, uid: null, state: 'failed', value: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, hasRun, uid]);
  const decisionWays = useMemo(() => {
    const own = ownDecisionRead(decisionRead, projectId, uid ?? null);
    if (!project || !own || own.state !== 'ready' || !own.value) return { decision: null, nextStep: null };
    const decision = decisionOfRead(own.value, false);
    const step = oneNextStep({
      steps: workflowSteps(project),
      decision,
      hasSource: true,
      exportedAt: typeof project.auditMetadata?.auditPackExportedAt === 'string' ? project.auditMetadata.auditPackExportedAt : null,
      canDecide: own.value.canDecide === true,
    });
    return { decision: handoverDecisionOf(decision), nextStep: handoverNextStepOf(step) };
  }, [decisionRead, projectId, uid, project]);

  /* ---- the process: the map in the reading worker (engine names only), then the description built from it ---- */
  const [processRead, setProcessRead] = useState<{ key: string; value: ProcessRead } | null>(null);
  const processKey = signedSource ? `${projectId}|${signedSource.sha256}|${engineVersion ?? ''}` : '';
  useEffect(() => {
    if (!signedSource || !processKey) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [reader, mapper, naming, builder] = await Promise.all([
          import('@/lib/bpmn/reading-exports-client'),
          import('@/lib/process-map'),
          import('@/lib/process-naming'),
          import('@/lib/process-document-build'),
        ]);
        const { bpmn, technical } = await reader.readingExportsOffThread(signedSource.source, {
          processName: project?.name || signedSource.fileName,
          sourceFileName: signedSource.fileName,
          exporterVersion: engineVersion,
        });
        if (cancelled) return;
        const named = naming.applyNaming(naming.namingContextOf(signedSource.source, { engineVersion }), null, null);
        const model = mapper.buildProcessMapModel({ bpmn, technical, named, fileName: signedSource.fileName });
        let document: ProcessDocument | null = null;
        try {
          document = builder.buildProcessDocument({ source: signedSource.source, map: model, narrative: null, proposals: null, engineVersion, customerTexts: null });
        } catch {
          document = null;
        }
        if (!cancelled) setProcessRead({ key: processKey, value: { state: 'ready', model, document, bpmnXml: bpmn.xml } });
      } catch {
        if (!cancelled) setProcessRead({ key: processKey, value: { state: 'failed' } });
      }
    })();
    return () => {
      cancelled = true;
    };
    // The project's name only names the file's process; the key holds what the reading depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processKey]);
  const proc = useMemo<ProcessRead>(() => (processRead && processRead.key === processKey ? processRead.value : { state: 'reading' }), [processRead, processKey]);

  /** The page of the description — steps, Figure 1 and the ends — once the map and Analyze's text are in. */
  const [docPage, setDocPage] = useState<{ key: string; value: import('@/lib/documentation-page').DocumentationPage | null } | null>(null);
  const pageKey = proc.state === 'ready' ? `${processKey}|${around.state}` : '';
  useEffect(() => {
    if (proc.state !== 'ready' || !proc.document || around.state === 'reading') return undefined;
    let cancelled = false;
    void import('@/lib/documentation-page').then(({ documentationPage }) => {
      if (cancelled) return;
      try {
        setDocPage({ key: pageKey, value: documentationPage({ document: proc.document!, model: proc.model, around: around.text }) });
      } catch {
        setDocPage({ key: pageKey, value: null });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [proc, around.state, around.text, pageKey]);
  const page = docPage && docPage.key === pageKey ? docPage.value : null;
  const figure = useFigure(page?.figure ?? null);

  const inShort = useMemo(() => {
    if (!signedSource) return [] as string[];
    try {
      return businessInShort(programSummary(programSummaryFactsOf(signedSource.source, { engineVersion })), { codes: false }).map((l) => l.text);
    } catch {
      return [] as string[];
    }
  }, [signedSource, engineVersion]);

  const input = useMemo<HandoverInput | null>(() => {
    if (!project || !report || !signedSource) return null;
    const signedScore = typeof project.cleanCoreScore === 'number' ? project.cleanCoreScore : null;
    const deployment: 'public' | 'private' = project.s4Deployment === 'public' ? 'public' : 'private';
    const gaps = report.coverage && !report.coverage.complete ? report.coverage.gaps : [];
    const breakdown = scoreBreakdown(report.findings, gaps.length, scoreRuleFor(deployment, signedEngineVersionOf(project)));
    const route = signedRouteReport({
      evidenceReport: report,
      evidenceSourceSha: evidence.state === 'ready' ? evidence.value.sourceSha256 : null,
      project,
      signedCleanCoreScore: signedScore,
    });
    let limits: string[] = [];
    if (route) {
      try {
        const contract = contractForDisplay(buildArchitectureContract({
          contractId: 'handover',
          runId: project.activeRunId ?? '',
          inputManifest: project.inputManifest ?? project.auditMetadata?.inputManifest ?? null,
          evidence: report,
          route,
          engineVersion: signedEngineVersionOf(project),
        }));
        limits = [...new Set(contract.fields.flatMap((f) => f.limits.map((l) => plainLimit(l.sentence))))];
      } catch {
        limits = [];
      }
    }
    const ai = analysisAuthorshipOf(project);
    let narrative: HandoverInput['narrative'] = null;
    if (ai && typeof project.analysis === 'string' && project.analysis.trim()) {
      const data = readStoredAnalysis<AnalysisData>(project.analysis);
      const paragraphs = data
        ? [data.summary, data.asIsContext].filter((t): t is string => typeof t === 'string' && t.trim() !== '')
        : project.analysis.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
      if (paragraphs.length) narrative = { paragraphs, ai: { provider: ai.provider, modelId: ai.modelId }, statement: aiMarkingStatement(ai, APP_VERSION) };
    }
    const levels: Record<string, CloudReadinessGrade> | null =
      levelLookup.status === 'ready' ? Object.fromEntries(Object.entries(levelLookup.grades).map(([k, g]) => [k, g.grade])) : null;
    const rules = around.reading
      ? around.reading.ruleSet.rules.map((r) => ({
          id: r.id,
          text: r.text,
          values: [...new Set(r.parameters.map((p) => p.literal).filter(Boolean))],
          anchors: [...new Map(r.sentences.flatMap((s) => s.anchors).map((a) => [`${a.lineStart}-${a.lineEnd}`, { lineStart: a.lineStart, lineEnd: a.lineEnd }])).values()].sort((a, b) => a.lineStart - b.lineStart),
        }))
      : null;
    const fingerprint = project.auditMetadata?.inputFingerprint;
    return {
      program: project.name || signedSource.fileName,
      title: familyTitleOf(project)?.title ?? null,
      source: { fileName: signedSource.fileName, lines: fingerprint?.lineCount ?? signedSource.source.split(/\r?\n/).length, sha256: signedSource.sha256 },
      run: {
        id: project.activeRunId ?? '',
        signedAt: project.auditMetadata?.modelCard?.analysisTimestamp ?? null,
        engineVersion,
        catalog: project.auditMetadata?.modelCard?.catalogVersion ?? (evidence.state === 'ready' ? evidence.value.catalog.registryKey : null),
        target: project.s4Deployment === 'public' || project.s4Deployment === 'private' ? project.s4Deployment : null,
      },
      appVersion: APP_VERSION,
      createdOn: new Date().toISOString().slice(0, 10),
      inShort,
      signedScore,
      breakdown,
      findings: report.findings,
      coverage: {
        complete: report.coverage ? report.coverage.complete : true,
        gaps: gaps.map((g) => ({ label: g.label, count: g.count, firstLine: g.firstLine })),
        unassessed: (report.coverage?.unassessed ?? []).map((u) => ({ label: u.label, why: u.why, line: u.line })),
      },
      imports: { usage: Boolean(project.usageReport), atc: Boolean(project.atcReport) },
      process:
        proc.state === 'ready'
          ? {
              trigger: page?.answer.starts?.text ?? null,
              endsSentence: page?.ends?.sentence ?? null,
              steps: (page?.steps ?? []).map((s) => ({ ref: s.ref, name: s.name, sentence: s.sentence, anchors: s.anchors })),
              ends: (page?.ends?.rows ?? []).map((r) => ({ label: r.label, detail: r.detail, count: r.count })),
              figure,
              elements: proc.model.elements.length,
            }
          : null,
      rules,
      decisionPoints: (proc.state === 'ready' && proc.document ? proc.document.rules : [])
        .filter((r) => !/^BR-\d+$/.test(r.ref))
        .map((r) => ({ ref: r.ref, where: r.where, condition: r.condition, effect: r.effect, anchors: r.anchors })),
      levels,
      questions: questions.noSource
        ? null
        : questions.groups.map((g) => ({ title: g.title, owner: g.owner, blocks: g.blocksDecision, anchors: g.lines.map((l) => l.anchor).filter((a): a is string => !!a), state: g.end })),
      route: route
        ? {
            route: sapNamesForDisplay(route.recommendedRoute),
            artefact: sapNamesForDisplay(route.targetArtifact),
            confidence: route.confidenceScore,
            rationale: sapNamesForDisplay(route.rationale),
            holdsIf: route.assumptions.map(sapNamesForDisplay),
            limits,
          }
        : null,
      narrative,
      decision: decisionWays.decision,
      nextStep: decisionWays.nextStep,
    };
  }, [project, report, signedSource, evidence, levelLookup, around.reading, questions, proc, page, figure, inShort, engineVersion, decisionWays]);

  const pending = [
    proc.state === 'reading' || (proc.state === 'ready' && proc.document && !page) ? 'the process' : null,
    around.state === 'reading' ? 'the business rules' : null,
    levelLookup.status === 'loading' && levelObjects.length ? 'the levels A–D' : null,
    hasRun && !ownDecisionRead(decisionRead, projectId, uid ?? null) ? 'where the decision stands' : null,
  ].filter((x): x is string => x !== null);

  const state: HandoverReadState =
    loadState !== 'ready' ? loadState : !binding.ok ? 'refused' : evidence.state === 'failed' ? 'failed' : input ? 'ready' : 'loading';

  return {
    state,
    project,
    owner,
    input,
    pending,
    bpmnXml: proc.state === 'ready' ? proc.bpmnXml : null,
    evidenceFailed: evidence.state === 'failed' ? evidence.reason : null,
    refusal: binding.ok ? null : { reason: binding.reason, sentence: HANDOVER_SOURCE_REFUSAL[binding.reason] },
  };
}

/** Figure 1 — Analyze's map cut for A4, as Documentation draws it (`lib/process-figure.ts`). */
function useFigure(figure: import('@/lib/process-figure').ProcessFigure | null): { caption: string; parts: Array<{ caption: string; svg: string }> } | null {
  const [out, setOut] = useState<{ figure: unknown; value: { caption: string; parts: Array<{ caption: string; svg: string }> } | null } | null>(null);
  useEffect(() => {
    if (!figure) return undefined;
    let cancelled = false;
    void import('@/lib/process-figure').then(({ figureCaption, figureParts, processFigureSvg }) => {
      if (cancelled) return;
      try {
        setOut({ figure, value: { caption: figureCaption(figure), parts: figureParts(figure).map((part) => ({ caption: figureCaption(figure, part), svg: processFigureSvg(figure, part) })) } });
      } catch {
        setOut({ figure, value: null });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [figure]);
  return out && out.figure === figure ? out.value : null;
}
