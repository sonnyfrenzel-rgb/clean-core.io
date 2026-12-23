'use client';

export const dynamic = 'force-dynamic';

import { OWN_KEY_PROVIDERS_PHRASE } from '@/lib/model-providers';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { doc, updateDoc, deleteField, runTransaction } from 'firebase/firestore';
import { checkProjectWrite, projectTooLargeMessage } from '@/lib/firestore-doc-size';
import { loadSapNameLists } from '@/lib/sap-identifiers';
import { getAuth, getDb, handleFirestoreError, OperationType } from '@/lib/firebase';
import { loadProjectAndHydrate } from '@/lib/project-loader';
import { enforceActiveRun } from '@/lib/run-guard';
import { FileText, Download, RefreshCw, Eye } from 'lucide-react';
import { renderMarkdownSafe } from '@/lib/sanitize-html';
import { callGemini } from '@/lib/gemini';
import { OPTION_COMPARISON_RULE, SAP_REFERENCE_PROMPT_RULES } from '@/lib/sap-reference-check';
import { OPTION_COMPARISON_PROMPT_RULE, OPTION_COMPARISON_SCHEMA } from '@/lib/design-option-comparison';
import { CUSTOM_ENTITY_AUTH_NOTE, DESIGN_CONSISTENCY_PROMPT_RULE, RAP_TEMPLATE_PROMPT_RULE, prePostingPromptRule, programOfSource, rapDeliveredFromSource, rapObjectNamesPromptRule } from '@/lib/design-post-checks';
import type { Project, DesignData } from '@/lib/types';
import { buildRouteString } from '@/lib/build-route';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useModelAvailability } from '@/hooks/useModelAvailability';
import NotGenerated from '@/components/NotGenerated';
import { saveAs } from '@/lib/fileSaver';
import ArchitectSignOff, { architectureOptionLabel, type TargetArchitecture } from '@/components/ArchitectSignOff';
import { isTargetArchitecture, recommendedArchitecture } from '@/lib/project-commands';
import { ARCHITECTURE_OF_ROUTE, signOffRecommendation, storedRouteOf } from '@/lib/design-recommendation';
import { runProjectCommand } from '@/lib/project-command-client';
import { evidenceDigest } from '@/lib/run-evidence-digest';
import { signedEngineVersionOf } from '@/lib/score-rule';
import { withPreviewPolicy } from '@/lib/export-preview';

import CcSkeleton from '@/components/cc/Skeleton';
import StageFooter from '@/components/StageFooter';
import ReplaceStoredBox from '@/components/ReplaceStoredBox';
import { designOpenQuestions, wt } from '@/lib/workspace-messages';
import {
  ANSWERS_READING,
  businessAnswersDigest,
  businessAnswersMoved,
  businessAnswersPromptRule,
  businessAnswersSection,
  designWriteEnabled,
  designWriteGate,
  withBusinessAnswersBasis,
  type BusinessAnswersReading,
} from '@/lib/design-business-answers';
import { withoutUnapprovedMoney, withoutUnapprovedMoneyDeep } from '@/lib/money-honesty';

// Extracted Subcomponents
import RoutingRationale from '@/components/design/RoutingRationale';
import RequirementsEntryCard, { type SpecCardState } from '@/components/requirements/RequirementsEntryCard';
import { readSpecSummary } from '@/lib/requirements-spec';
import { sha256Hex } from '@/lib/artefact-digest';
import { getRunCapabilities } from '@/lib/run-capabilities';
import LegacyRunBanner from '@/components/LegacyRunBanner';
import SectionBoundary from '@/components/SectionBoundary';
import type { NFRData } from '@/components/design/NonFunctionalRequirements';
import type { SupportFinding } from '@/lib/abap/class-model';
import { detectFindings } from '@/lib/abap/findings-detector';
import { buildClassModel } from '@/lib/abap/class-model-resolver';
import StageHeader from '@/components/StageHeader';
import StageFrame from '@/components/StageFrame';
import { workflowSteps, staleness, previousBasis, generationPrerequisites } from '@/lib/workflow-steps';
import { designOnOpen } from '@/lib/design-on-open';
import StaleNotice from '@/components/StaleNotice';
import { buildDesignExportHtml, designExportFileName } from '@/lib/design-export';
import { PRODUCT_GEMINI_MODEL } from '@/lib/constants';
import { cleanAndParseJSON, checkDesignResponse } from '@/lib/design-response';
import CcButton from '@/components/cc/Button';
import { CcEmptyState } from '@/components/cc/EmptyState';
import CcMessageStrip from '@/components/cc/MessageStrip';
import DesignCanvasStage, { type DesignDocSection } from '@/components/design/DesignCanvasStage';
import ConceptSuccessors from '@/components/ConceptSuccessors';
import { conceptSuccessorsOf } from '@/lib/concept-successors';
import { useDesignEvidence, type DesignEvidence } from '@/hooks/useDesignEvidence';
// Roadmap 3.0.19: key user as the fourth option, read from the engine's evidence.
import { useKeyUserSteps } from '@/hooks/useKeyUserSteps';
import RuleQuestions from '@/components/design/RuleQuestions';
import type { KeyUserReading } from '@/lib/abap/key-user-candidates';
import { architectureCanvasModel } from '@/lib/architecture-canvas';
import { BTP, BTP_FIRST, SIDE_BY_SIDE_ROUTE, TARGET_EDITION_NAMES, isSideBySideRoute, sapNamesForDisplay } from '@/lib/sap-naming';
import { DESIGN_GENERATION_CEILING_MS } from '@/lib/model-stages';
import { isProjectOwner } from '@/lib/project-readers';
import {
  claimDesignLease,
  designInFlight,
  designLeaseKey,
  otherTabWriting,
  releaseDesignLease,
  trackDesignGeneration,
} from '@/lib/design-generation-lease';
import DesignWritingState from '@/components/design/DesignWritingState';
import DesignDocument, { isSideBySideDesign } from '@/components/design/DesignDocument';
// ADR-130: the three views and the program decision (docs/roadmap/design-next-mockup.html).
import AnswerCard, { type FacetProps } from '@/components/family/AnswerCard';
import FamilyChip from '@/components/family/FamilyChip';
import PageAnchorBar from '@/components/PageAnchorBar';
import CcLinkButton from '@/components/cc/LinkButton';
import OwnerOnlyNote from '@/components/OwnerOnlyNote';
import DesignConfirmTarget from '@/components/design/DesignConfirmTarget';
import EconomicsGuardRail from '@/components/economics/EconomicsGuardRail';
import { economicsGuardRail, type GuardRailProject } from '@/lib/economics-guard-rail';
import {
  DesignCard,
  DesignDecisionBox,
  DesignDependencies,
  DesignNotRead,
  DesignObjectTable,
  DesignSection,
  DesignTargetBoardView,
} from '@/components/design/DesignViewParts';
import { useDesignDecision } from '@/hooks/useDesignDecision';
import { useAroundTheMap } from '@/hooks/useAroundTheMap';
import { stageViewOf, useLocationSearch } from '@/lib/location-search';
import { PAGE_ANCHOR_LABELS } from '@/lib/page-anchors';
import { DECISION_OPTION_MEANINGS, optionOfArchitecture } from '@/lib/decision-options';
import { takeStartRequest } from '@/lib/start-request';
import { DESIGN_AFTER_DECISION_FAILED } from '@/lib/messages/model-consent';
import { standardTouch } from '@/lib/standard-touch';
import {
  NO_DESIGN_DECISION,
  designAnchors,
  designDecisionOf,
  designDependencies,
  designObjects,
  designTargetBoard,
  outsidePricedRange,
  type RuleLines,
} from '@/lib/design-views';


/**
 * Smart analysis context preparation for the Design prompt.
 * Extracts only design-relevant fields from the analysis JSON instead of
 * dumping the entire raw response (which can be 30-50KB for large programs).
 * This prevents Gemini from receiving too much noise and returning malformed JSON.
 */
const DESIGN_CONTEXT_LIMIT = 15_000;

const prepareAnalysisContext = (analysis: string | object): string => {
  try {
    // Handle both string and object forms of analysis
    const parsed = typeof analysis === 'object' && analysis !== null
      ? analysis
      : JSON.parse(analysis as string);
    // Extract only design-relevant fields — skip raw evidence, line-level findings, etc.
    const designContext = {
      summary: parsed.summary,
      recommendations: parsed.recommendations,
      businessProcess: parsed.businessProcess,
      gaps: Array.isArray(parsed.gaps) ? parsed.gaps.slice(0, 10) : parsed.gaps,
      strategicNextSteps: parsed.strategicNextSteps,
      extensibilityRouting: parsed.extensibilityRouting,
      businessValueAnalysis: parsed.businessValueAnalysis,
    };
    // An amount of money in the analysis prose would reach the design prompt as if it were a figure (lib/money-honesty.ts).
    const condensed = JSON.stringify(withoutUnapprovedMoneyDeep(designContext));
    console.log('[Design] prepareAnalysisContext: condensed length =', condensed.length, 'chars');
    if (condensed.length > DESIGN_CONTEXT_LIMIT) {
      return condensed.substring(0, DESIGN_CONTEXT_LIMIT) + '\n... [analysis truncated for design prompt]';
    }
    return condensed;
  } catch (e) {
    console.warn('[Design] prepareAnalysisContext: JSON parse failed, using raw string fallback', e);
    // Fallback: raw string truncation
    const raw = withoutUnapprovedMoney(typeof analysis === 'string' ? analysis : JSON.stringify(analysis));
    if (raw.length > DESIGN_CONTEXT_LIMIT) {
      return raw.substring(0, DESIGN_CONTEXT_LIMIT) + '\n... [analysis truncated for design prompt]';
    }
    return raw;
  }
};

/**
 * A failure this page words for the reader itself (DESIGN.md §2.8: an error
 * gets an action, never a raw error text). Whatever else reaches the catch of
 * a generation — a Firestore error, a parse error — is logged and replaced by
 * a sentence; its text is for the console, not for the stage.
 */
class DesignGenerationError extends Error {}

/**
 * What a failed model call says on screen. The proxy words its refusals for
 * the reader (stage switched off, no key, rate limit) and keeps the provider's
 * own error in its log (`app/api/gemini/route.ts`); only the client's fallback
 * for an answer without a body is a status line.
 */
function modelFailureText(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  if (!message || /request failed with status/i.test(message)) {
    return 'The model did not answer. Nothing was saved — try again in a moment.';
  }
  return message;
}

/**
 * The context block of the design prompt: the signed engine evidence always,
 * the run's narrative only where it has one (coordinator decision,
 * 03.10.2026). An engine-only run used to leave the design with nothing to be
 * written from, and Transformation stopped behind it.
 *
 * The business answers of the Design questions follow the evidence as given
 * requirements, and the questions still open are named as open (owner
 * decision 22.10.2026, `lib/design-business-answers.ts`).
 */
async function designContextFor(
  narrative: string | null,
  { source, evidence, keyUser = null }: { source: string | null; evidence: DesignEvidence | null; keyUser?: KeyUserReading | null },
  target: { deployment: 'public' | 'private' | null; engineVersion: string | null },
  answers: BusinessAnswersReading = ANSWERS_READING,
): Promise<string> {
  const [{ buildRequirementSet }, { engineDesignContext }, { keyUserRouteBasis }] = await Promise.all([
    import('@/lib/functional-requirements'),
    import('@/lib/design-engine-context'),
    import('@/lib/abap/extensibility-router'),
  ]);
  const ready = evidence && evidence.state === 'ready' ? evidence : null;
  let requirements: ReturnType<typeof buildRequirementSet> | null = null;
  try {
    requirements = source ? buildRequirementSet({ source, levels: ready?.findings ?? null, engineVersion: target.engineVersion }) : null;
  } catch (err) {
    console.warn('[Design] The engine evidence could not be read for the prompt:', err);
  }
  const engine = engineDesignContext({
    requirements,
    contract: ready?.contract ?? null,
    findings: ready?.findings ?? [],
    deployment: target.deployment,
    engineVersion: target.engineVersion,
    // Roadmap 3.0.19: the key-user option's facts; null for an engine before it (the facts then say so).
    keyUser: keyUser ? keyUserRouteBasis(keyUser) : null,
  });
  const narrativePart = narrative
    ? `Analysis Context (the run's model narrative, further context only):
${prepareAnalysisContext(narrative)}`
    : 'Analysis Context: none. The signed run was made without a model narrative; design from the engine evidence below.';
  const answersPart = businessAnswersSection(answers);
  return `${narrativePart}

Engine Evidence (the signed run, read from the code without a model):
${engine}${answersPart ? `

${answersPart}` : ''}`;
}

/**
 * The last words of the design prompt. Since the prompt carries the engine
 * evidence as a JSON object after the schema (03.10.2026), the model has answered
 * in that object's spirit now and then: a design with no `nodeAppBlueprint`,
 * which `checkDesignResponse` rightly refuses and the reader then has to
 * regenerate (CI of b879ad8b, one of two live calls). The schema is restated
 * after the evidence, where the model reads last.
 */
const DESIGN_ANSWER_REMINDER =
  'Answer with the DesignData JSON object only. The evidence above is input, not the answer format: do not echo its keys. ' +
  'Every top-level key of DesignData must be present, each with the type the schema gives: projectName, architectureOverview, ' +
  'nodeAppBlueprint (an object with projectStructure and apiEndpoints), cloudServices, dataSync, securityHardening, roadmap (at least one named phase) ' +
  'and optionComparison (the SAP standard, RAP and CAP compared on the OPTION FACTS, with the requirement the other options miss).';

const GENERATION_FAILED_TEXT = 'The solution design could not be generated or saved. Nothing was changed — try again.';

/** Said when the generation outlasts `DESIGN_GENERATION_CEILING_MS`. */
const CEILING_TEXT = `The model did not answer within ${Math.round(DESIGN_GENERATION_CEILING_MS / 1000)} s. Nothing was saved — try again.`;

/** This tab, for the lease another tab reads (`lib/design-generation-lease.ts`). */
const DESIGN_TAB = Math.random().toString(36).slice(2);

/** How long a fresh lease is given to settle across tabs before the model is called. */
const LEASE_SETTLE_MS = 250;

export default function DesignPage() {
  const { projectId } = useParams();
  useUserProfile();
  /** Roadmap 1.2 — this stage calls a model, so it has a switch and it can be keyless. */
  const modelAvailability = useModelAvailability();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [design, setDesign] = useState('');

  const [loadingMessage, setLoadingMessage] = useState('');
  const [nfrData, setNfrData] = useState<NFRData | null>(null);
  const [designError, setDesignError] = useState<string | null>(null);
  // The project itself could not be read. Said above everything, not in the
  // document tab: since the canvas-first page (3.0.21) that tab is not the one
  // a reader sees first, and a failed read sat behind it unseen.
  const [loadFailed, setLoadFailed] = useState(false);
  /**
   * When the solution design this page is writing was started, or `null`.
   * It is written on the owner's click only (owner decision 22.10.2026: the
   * business questions first). `elsewhereSince` is the same for a generation
   * another tab of this browser holds.
   */
  const [generatingSince, setGeneratingSince] = useState<number | null>(null);
  const [elsewhereSince, setElsewhereSince] = useState<number | null>(null);
  const generating = generatingSince !== null;
  /** The signed-in account owns the project; an invited reader never starts a generation. */
  const [isOwner, setIsOwner] = useState(false);
  /** "Replace the solution design?" is open (ADR-083, decision-input audit item 3). */
  const [replaceDesignAsk, setReplaceDesignAsk] = useState(false);
  const projectRef = useRef(project);

  // Re-derive findings from project.legacyCode for construct coupling
  const findings = useMemo<SupportFinding[]>(() => {
    if (!project?.legacyCode) return [];
    const abapSources = [{ file: 'main.abap', content: project.legacyCode }];
    try {
      const realModel = buildClassModel(abapSources);
      return detectFindings(realModel, abapSources);
    } catch {
      return [];
    }
  }, [project?.legacyCode]);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  /** The signed source and the server's evidence, for the design prompt — kept current below. */
  const engineEvidenceRef = useRef<{ source: string | null; evidence: DesignEvidence | null; keyUser: KeyUserReading | null }>({ source: null, evidence: null, keyUser: null });
  /** The business questions and their answers, as the questions above the canvas read them. */
  const [businessAnswers, setBusinessAnswers] = useState<BusinessAnswersReading>(ANSWERS_READING);
  const businessAnswersRef = useRef<BusinessAnswersReading>(ANSWERS_READING);
  useEffect(() => {
    businessAnswersRef.current = businessAnswers;
  }, [businessAnswers]);

  /**
   * The design on record now, read again — what a page adopts when another
   * writer (a tab, an earlier mount of this page) saved one, so it is shown
   * instead of being paid for a second time.
   */
  const adoptStoredDesign = useCallback(async () => {
    try {
      const stored = await loadProjectAndHydrate(projectId as string);
      if (stored) {
        setProject(stored);
        if (stored.solutionDesign) {
          setDesign(stored.solutionDesign);
          setNfrData((stored as { nonFunctionalRequirements?: NFRData | null }).nonFunctionalRequirements ?? null);
        }
      }
    } catch (err) {
      console.error('[Design] The stored design could not be read again:', err);
    } finally {
      setElsewhereSince(null);
      setGeneratingSince(null);
    }
  }, [projectId]);

  /**
   * Writes the solution design. `asked` is the owner's own click — Generate,
   * Write it without the open answers, Regenerate or Try again. `open` defers
   * to a design another writer saved meanwhile; the stage no longer starts a
   * generation by itself (owner decision 22.10.2026), so every call is asked.
   */
  const generateDesign = useCallback((analysis: string | null, mode: 'open' | 'asked' = 'asked'): Promise<void> => {
    const id = projectId as string;
    // Never twice: a generation of this page already running (StrictMode, a
    // second mount) is waited for, and one another tab holds is not repeated.
    const running = designInFlight(id);
    if (running) {
      setGeneratingSince((since) => since ?? Date.now());
      return running.then(adoptStoredDesign, adoptStoredDesign);
    }
    if (!claimDesignLease(id, DESIGN_TAB)) {
      setElsewhereSince(otherTabWriting(id, DESIGN_TAB)?.since ?? Date.now());
      return Promise.resolve();
    }
    return trackDesignGeneration(id, (async () => {
    setGeneratingSince(Date.now());
    setDesignError(null);
    // Two tabs can take the lease in the same moment; storage settles on one
    // value, and the tab whose lease it is not steps back before any model call.
    await new Promise((resolve) => setTimeout(resolve, LEASE_SETTLE_MS));
    const rival = otherTabWriting(id, DESIGN_TAB);
    if (rival) {
      setGeneratingSince(null);
      setElsewhereSince(rival.since);
      return;
    }
    setLoadingMessage('Writing the solution design (model)…');
    // The run whose analysis the caller handed in, captured before the model
    // call. The page says a design is built on the run the server signed; a
    // response that lands after another tab activated a new run would otherwise
    // be stored as that run's design, and it would not read as stale either,
    // because it differs from the design the new run recorded.
    const writtenFromRun = projectRef.current?.activeRunId ?? null;
    // The design this page showed when it started — none, or one written for a
    // previous basis. Another design on record means somebody else wrote one.
    const seenDesign = projectRef.current?.solutionDesign ?? '';
    // The business answers this design is written with — in its prompt, and as
    // the basis stored with it, so a later change of an answer reads as stale.
    const answersAtStart = businessAnswersRef.current;
    // One wait for the whole generation (`DESIGN_GENERATION_CEILING_MS`).
    let ceilingTimer: ReturnType<typeof setTimeout> | undefined;
    const ceiling = new Promise<never>((_, reject) => {
      ceilingTimer = setTimeout(
        () => reject(new DesignGenerationError(CEILING_TEXT)),
        DESIGN_GENERATION_CEILING_MS,
      );
    });
    ceiling.catch(() => undefined);
    try {
      const db = getDb();
      const projData = await loadProjectAndHydrate(projectId as string);
      if (mode === 'open' && projData?.solutionDesign && projData.solutionDesign !== seenDesign) {
        // Saved by another writer since this page read the project: shown, not paid for again.
        console.log('[Design] A design was saved meanwhile; showing it instead of writing another.');
        setProject(projData);
        setDesign(projData.solutionDesign);
        setNfrData((projData as { nonFunctionalRequirements?: NFRData | null }).nonFunctionalRequirements ?? null);
        return;
      }
      // The route the project builds on: the decided target when one is on record, else the engine's (owner decision 13.12.2026).
      const route = buildRouteString(projData) || SIDE_BY_SIDE_ROUTE;
      const designContext = await designContextFor(
        analysis,
        engineEvidenceRef.current,
        {
          deployment: projData?.s4Deployment === 'public' ? 'public' : projData?.s4Deployment === 'private' ? 'private' : null,
          engineVersion: signedEngineVersionOf(projData),
        },
        answersAtStart,
      );
      const answersRule = businessAnswersPromptRule(answersAtStart);
      const isAbapCloud = !isSideBySideRoute(route);
      // 3.0.18 item 13 (QM-07, FI-F02): the RAP variant the package will be — a custom entity has no table, BDEF or DCL.
      const designSource = engineEvidenceRef.current.source ?? projData?.legacyCode ?? null;
      const rapVariant = isAbapCloud ? rapDeliveredFromSource(designSource)?.variant ?? null : null;

      const prompt = isAbapCloud 
        ? `Act as a Senior SAP Enterprise Architect. Analyze the engine evidence (and the analysis narrative, where there is one) and design a modern, clean SAP RAP (RESTful Application Programming Model) Developer Extensibility target architecture.
You must return your output strictly in JSON format. Do not include any markdown formatting, HTML, or explanations outside the JSON object. The JSON must exactly match this TypeScript schema:

interface DesignData {
  projectName: string; // The name of this modernization project
  architectureOverview: {
    approachDescription: string; // A concise overview of the clean core RAP approach in 2-3 sentences and at most 70 words. Focus on in-app extensibility, standard RAP business object adaptations, or custom released RAP endpoints. Say why RAP over adopting the SAP standard and over a side-by-side CAP application, and what is not known that could change it (see OPTIONS below).
    nodeFramework: string; // Value MUST be: "SAP RAP (RESTful Application Programming)" with a brief justification
    runtimePlatform: string; // Value MUST be: "SAP S/4HANA Core (Developer Extensibility)"
  };
  nodeAppBlueprint: {
    projectStructure: Array<{ path: string; purpose: string }>; // The RAP artifact layout: ${rapVariant === 'custom-entity' ? 'the custom entity and its query provider class, the logic class, Service Definition (SRVD) and Service Binding (SRVB)' : 'CDS root and projection views, Behavior Definition (BDEF), Service Definition (SRVD), Service Binding (SRVB), and the Behavior Implementation class (ABP)'}. ${rapObjectNamesPromptRule(programOfSource(designSource), rapVariant)}
    apiEndpoints: Array<{ path: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE'; description: string }>; // Exposed RAP UI service operations or REST service definitions
  };
  cloudServices: Array<{
    serviceName: string; // Internal core services integrated (e.g. standard IAM business roles, released BAdI extension points, custom authorization objects)
    purpose: string; // Concrete usage in this RAP service
    npmPackages: string[]; // Value MUST be empty array [] (as RAP uses standard ABAP dictionary packages, not npm)
  }>;
  dataSync: {
    patternName: string; // E.g. "Transactional DB Access", "ABAP CDS Projection Join"
    description: string; // How reads stay consistent and how the SAP LUW (Logical Unit of Work) and its locks (ENQUEUE/DEQUEUE) are kept — see CONSISTENCY below; never MVCC as a guarantee.
  };
  securityHardening: Array<{
    category: string; // e.g. IAM, Authorization, Dictionary, Audit
    requirement: string; // ABAP Cloud / RAP security rule ONLY. MUST use only ABAP-native concepts. NEVER reference Node.js, npm, passport, helmet, or any non-ABAP technology. Example: 'Authority Check on V_KNA1_VKO authorization object'
    packageOrConfig: string; // ABAP-native implementation ONLY. Examples: 'AUTHORITY-CHECK OBJECT V_KNA1_VKO', ${rapVariant === 'custom-entity' ? `'AUTHORITY-CHECK in the query provider class'` : `'CDS access control DCL'`}, 'ABAP Cloud restricted syntax check', 'IAM App / Business Catalog'. NEVER use npm packages or Node.js code.${rapVariant === 'custom-entity' ? ` ${CUSTOM_ENTITY_AUTH_NOTE}` : ''}
  }>;
  roadmap: Array<{
    phase: string; // Phase index (e.g. Phase 0, Phase 1, Phase 2, Phase 3)
    title: string; // Title of the phase (e.g. DDIC Setup, RAP Behavior Implementation, Service Exposure, Fiori Elements Integration)
    deliverables: string[]; // 3-4 concrete, down-to-earth engineering deliverables for this phase
  }>;
${OPTION_COMPARISON_SCHEMA}
}

${SAP_REFERENCE_PROMPT_RULES}

OPTIONS: ${OPTION_COMPARISON_RULE} ${OPTION_COMPARISON_PROMPT_RULE}

${DESIGN_CONSISTENCY_PROMPT_RULE} ${RAP_TEMPLATE_PROMPT_RULE} ${prePostingPromptRule(designSource, 'rap')}${answersRule ? `

${answersRule}` : ''}

${designContext}

${DESIGN_ANSWER_REMINDER}`
        : `Act as a Senior SAP Cloud Solutions Architect. Analyze the engine evidence (and the analysis narrative, where there is one) and design a modern, highly professional modular SAP CAP (Cloud Application Programming) side-by-side transformed cloud architecture. Name the platform "${BTP_FIRST}" at its first mention and "${BTP}" after that; keep the names of SAP services exactly as SAP names them.
You must return your output strictly in JSON format. Do not include any markdown formatting, HTML, or explanations outside the JSON object. The JSON must exactly match this TypeScript schema:

interface DesignData {
  projectName: string; // The name of this modernization project
  architectureOverview: {
    approachDescription: string; // A concise overview of the transformed architectural approach in 2-3 sentences and at most 70 words. Focus on loose coupling, exposing legacy core through standard versioned APIs, and deploying side-by-side. Say why a side-by-side CAP application over adopting the SAP standard and over an in-app RAP extension — the need for external users, several systems, own orchestration or scale that justifies the extra operation — and what is not known that could change it (see OPTIONS below).
    nodeFramework: string; // Value MUST be: "SAP CAP (Cloud Application Programming model)" with a brief justification
    runtimePlatform: string; // Value MUST be: "${BTP_FIRST}"
  };
  nodeAppBlueprint: {
    projectStructure: Array<{ path: string; purpose: string }>; // Recommended modular CAP layout: db/schema.cds (CDS schema), srv/service.cds (service definitions), srv/service.ts (business handlers), package.json, Dockerfile.
    apiEndpoints: Array<{ path: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE'; description: string }>; // REST or OData service endpoints designed to handle the legacy business capability
  };
  cloudServices: Array<{
    serviceName: string; // Name of the cloud service on ${BTP} (e.g. XSUAA Identity Provider, Destination service, Event Mesh, PostgreSQL on ${BTP})
    purpose: string; // Concrete usage in this ${BTP} extension
    npmPackages: string[]; // Actual npm packages used in CAP/Node.js to integrate with it (e.g. ['@sap/xssec', '@sap/cds'], ['@sap-cloud-sdk/connectivity'], ['pg'], ['@sap/cds-dk'])
  }>;
  dataSync: {
    patternName: string; // E.g. "Event-Driven via SAP Event Mesh", "Transactional SAP Destination service routing"
    description: string; // Technical description of how data stays consistent between the CAP service and the legacy core.
  };
  sapStandardApiMapping?: Array<{
    legacyTableOrFunction: string; // Legacy database table (e.g., KNA1, BSEG, LFA1, VBAK) or BAPI being integrated
    sapStandardApiName: string; // The technical name of a released SAP API you are certain exists (e.g. API_BUSINESS_PARTNER, API_SALES_ORDER_SRV, API_OUTBOUND_DELIVERY_SRV)
    apiHubUrl: string; // Reference link to api.sap.com (e.g. https://api.sap.com/api/API_BUSINESS_PARTNER/overview)
    apiId: string; // The API's ID on api.sap.com — for most APIs the same as sapStandardApiName. Never a communication scenario (SAP_COM_...) here; an empty string when you are not certain.
    description: string; // How this API replaces the direct DB access, and what it does NOT cover (fields, views, edition restrictions). Never a general replacement for several tables without that.
  }>;
  securityHardening: Array<{
    category: string; // e.g. Authentication, Network, Coding, Audit
    requirement: string; // Node.js / CAP / ${BTP} security rule ONLY. MUST use only ${BTP}-native and Node.js concepts. NEVER reference ABAP, AUTHORITY-CHECK, or any ABAP-native constructs. Example: 'XSUAA JWT Validation via @sap/xssec'
    packageOrConfig: string; // Node.js/${BTP} implementation ONLY. Examples: 'app.use(passport.authenticate("JWT", { session: false }))', 'app.use(helmet())', 'npm audit --audit-level=high', '@sap/xssec'. NEVER use ABAP code or syntax.
  }>;
  roadmap: Array<{
    phase: string; // Phase index (e.g. Phase 0, Phase 1, Phase 2, Phase 3)
    title: string; // Title of the phase (e.g. Foundation, CAP Service exposure, ${BTP} Event Integration, Production Hardening)
    deliverables: string[]; // 3-4 concrete, down-to-earth engineering deliverables for this phase
  }>;
${OPTION_COMPARISON_SCHEMA}
}

${SAP_REFERENCE_PROMPT_RULES}

OPTIONS: ${OPTION_COMPARISON_RULE} ${OPTION_COMPARISON_PROMPT_RULE}

${DESIGN_CONSISTENCY_PROMPT_RULE} ${prePostingPromptRule(designSource, 'cap')}${answersRule ? `

${answersRule}` : ''}

${designContext}

${DESIGN_ANSWER_REMINDER}`;

      console.log('[Design] Generating solution design for:', projectRef.current?.name);
      console.log('[Design] Narrative:', analysis ? `${analysis.length} chars` : 'none (engine-only run)');

      let responseText: string;
      try {
        responseText = await Promise.race([callGemini(prompt, PRODUCT_GEMINI_MODEL, true, 'design'), ceiling]);
      } catch (err: unknown) {
        console.error('[Design] Model call failed:', err);
        if (err instanceof DesignGenerationError) throw err;
        throw new DesignGenerationError(modelFailureText(err));
      }
      
      console.log('[Design] Gemini response received, length:', responseText?.length);
        
      if (!responseText) {
        throw new DesignGenerationError('The model returned an empty answer. Nothing was saved — regenerate to try again.');
      }
      // Not every non-empty answer is a design: `{}`, a truncated object or
      // sections of the wrong type used to be stored as one, with `status:
      // 'designed'`, over whatever design was there.
      // Refused here, the stored design stays.
      const shape = checkDesignResponse(responseText);
      // The reason names the broken section; it is for the log, the reader
      // needs to know that nothing was stored and what to do.
      if (!shape.ok) console.warn('[Design] Model answer refused:', shape.reason);
      if (!shape.ok) {
        throw new DesignGenerationError("The model's answer is not a usable solution design. Nothing was saved — regenerate to try again.");
      }

      // The NFRs are generated from this design and stored with it, in one
      // write. They used to be two writes around a second model call, so two
      // tabs regenerating at once could leave one tab's design beside the
      // other tab's NFRs, and a failed NFR call left the previous design's NFRs
      // beside the new design.
      // Whichever generation writes last now writes a matching pair; an NFR
      // failure stores the design without NFRs rather than with stale ones.
      let nfrForDesign: Record<string, unknown> | null = null;
      setLoadingMessage('Asking for proposals on the non-functional requirements...');
      try {
        // The engine reads the non-functional requirements out of the signed
        // source; the model is asked only for target values and answers to
        // the questions the code leaves open, next to them (owner 03.10.2026).
        const nfrLib = await import('@/lib/non-functional-requirements');
        const signed = engineEvidenceRef.current.source;
        let nfrSet: import('@/lib/non-functional-requirements').NfrSet | null = null;
        try {
          nfrSet = signed ? nfrLib.buildNfrSet({ source: signed }) : null;
        } catch { /* the prompt goes without the engine's list */ }
        const nfrPrompt = nfrLib.nfrProposalPrompt(nfrSet, responseText);

        // What is left of the ceiling: proposals that do not come back in time
        // are left out, the design is saved without them.
        const nfrResponse = await Promise.race([callGemini(nfrPrompt, PRODUCT_GEMINI_MODEL, true, 'design'), ceiling]);
        if (nfrResponse) {
          try {
            const cleaned = nfrResponse.replace(/^```json\n?/gm, '').replace(/^```\n?/gm, '').trim();
            const parsed: unknown = JSON.parse(cleaned);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              // Only the eight topics, only text, only what says something.
              const kept: Record<string, string> = {};
              for (const key of Object.values(nfrLib.NFR_MODEL_KEY)) {
                const value = (parsed as Record<string, unknown>)[key];
                // firestore.rules holds each topic to 20,000 characters.
                if (typeof value === 'string' && value.trim()) kept[key] = value.trim().slice(0, 20_000);
              }
              nfrForDesign = Object.keys(kept).length ? kept : null;
            }
          } catch { /* NFR parse failure is non-critical */ }
        }
      } catch { /* NFR generation failure is non-critical */ }

      // The design as stored: the model's text with the digest of the answers it
      // was written with, so a later change of an answer reads as stale.
      if (answersAtStart.state === 'ready') responseText = withBusinessAnswersBasis(responseText, businessAnswersDigest(answersAtStart));
      const projectDoc = doc(db, 'projects', projectId as string);
      const savedElsewhere: { data: Record<string, unknown> | null } = { data: null };
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(projectDoc);
        if ((snap.data()?.activeRunId ?? null) !== writtenFromRun) {
          throw new DesignGenerationError('The analysis of this project changed while the design was being generated, so nothing was saved. Reload the stage and generate it again.');
        }
        // A design opened by itself never writes over one another writer saved
        // while this one was being written; that one is kept and shown.
        if (mode === 'open' && String(snap.data()?.solutionDesign ?? '') !== seenDesign) {
          savedElsewhere.data = snap.data() ?? null;
          return;
        }
        // Refused by name before the commit rather than failing in it, when
        // the design would push the project past 1 MiB.
        const size = checkProjectWrite(
          snap.data(),
          { solutionDesign: responseText, nonFunctionalRequirements: nfrForDesign ?? deleteField() },
          projectDoc.path,
          'update',
        );
        if (!size.ok) throw new DesignGenerationError(projectTooLargeMessage(size, 'this solution design'));
        tx.update(projectDoc, {
          solutionDesign: responseText,
          status: 'designed',
          nonFunctionalRequirements: nfrForDesign ?? deleteField(),
        });
      });
      if (savedElsewhere.data) {
        const other = savedElsewhere.data;
        setDesign(String(other.solutionDesign ?? ''));
        setNfrData((other.nonFunctionalRequirements as NFRData | undefined) ?? null);
        setProject((prev: Project | null) => prev ? { ...prev, solutionDesign: String(other.solutionDesign ?? '') } : prev);
        return;
      }
      setDesign(responseText);
      setNfrData(nfrForDesign as NFRData | null);
      setProject((prev: Project | null) => prev ? { ...prev, solutionDesign: responseText } : prev);
    } catch (err: unknown) {
      console.error('[Design] Generation FAILED:', err);
      setDesignError(err instanceof DesignGenerationError ? err.message : GENERATION_FAILED_TEXT);
    } finally {
      clearTimeout(ceilingTimer);
      setGeneratingSince(null);
      setLoadingMessage('');
    }
    })().finally(() => releaseDesignLease(id, DESIGN_TAB)));
  }, [projectId, adoptStoredDesign]);

  const generateDesignRef = useRef(generateDesign);
  useEffect(() => {
    generateDesignRef.current = generateDesign;
  }, [generateDesign]);

  // The contract and the findings the canvas is drawn from (server routes; the
  // catalog never reaches the browser). Re-read after a sign-off, which can
  // move the contract's chosen route.
  const [evidenceVersion, setEvidenceVersion] = useState(0);
  const designEvidence = useDesignEvidence(projectId as string, Boolean(project), evidenceVersion);
  /** Roadmap 3.0.19: the engine's key-user reading — no request for a run of an older engine. */
  const keyUserSteps = useKeyUserSteps(projectId as string, project);
  const keyUserList = keyUserSteps.state === 'ready' ? keyUserSteps.list : null;
  const keyUserReading = keyUserSteps.state === 'ready' ? keyUserSteps.reading : null;

  const designAvailable = modelAvailability.enabled('design');

  // A tab that is closed or reloaded mid-generation gives its lease back, so
  // the next opening is not kept waiting for a call nobody will save.
  useEffect(() => {
    const id = projectId as string;
    const release = () => releaseDesignLease(id, DESIGN_TAB);
    window.addEventListener('pagehide', release);
    return () => window.removeEventListener('pagehide', release);
  }, [projectId]);

  // Another tab of this browser is writing it: its design is read when its
  // lease ends, or when the lease would have run out.
  useEffect(() => {
    if (elsewhereSince === null) return undefined;
    const key = designLeaseKey(projectId as string);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key && !event.newValue) void adoptStoredDesign();
    };
    window.addEventListener('storage', onStorage);
    const timer = setTimeout(() => void adoptStoredDesign(), Math.max(1_000, elsewhereSince + DESIGN_GENERATION_CEILING_MS + 15_000 - Date.now()));
    return () => {
      window.removeEventListener('storage', onStorage);
      clearTimeout(timer);
    };
  }, [elsewhereSince, projectId, adoptStoredDesign]);

  useEffect(() => {
    const fetchProject = async () => {
      let data: Project | null;
      try {
        data = await loadProjectAndHydrate(projectId as string);
      } catch (err) {
        // A read that failed is not an empty stage and not a page that loads
        // forever: it used to reject here with nothing to
        // catch it, and `loading` stayed true.
        console.error('[Design] Project could not be loaded:', err);
        setLoadFailed(true);
        setLoading(false);
        return;
      }
      if (!enforceActiveRun(data, projectId as string)) return;
      if (data) {
        // Batch all state updates together to prevent layout shift ("wobble")
        setProject(data);
        const stored = data as { nonFunctionalRequirements?: NFRData | null };
        const stale = staleness(data);
        // Never written on opening (owner decision 22.10.2026): the business
        // questions come first and the owner asks for the design. A generation
        // another tab of this browser holds is still waited for (`designOnOpen`).
        const owner = isProjectOwner(data, getAuth().currentUser?.uid ?? null);
        setIsOwner(owner);
        const { wanted, canStart } = designOnOpen({
          hasDesign: Boolean(data.solutionDesign),
          stale,
          owner,
          runLoadFailed: Boolean(data._runLoadFailed),
          missingPrerequisites: generationPrerequisites(data, 'design').length,
        });
        if (data.solutionDesign) {
            setDesign(data.solutionDesign);
            // Restore persisted NFR data if available
            if (stored.nonFunctionalRequirements) {
              setNfrData(stored.nonFunctionalRequirements);
            }
        }
        if (wanted && canStart) {
            const elsewhere = otherTabWriting(projectId as string, DESIGN_TAB);
            if (elsewhere) setElsewhereSince(elsewhere.since);
            setLoading(false);
        } else if (data.solutionDesign) {
            setLoading(false);
        } else if (data._runLoadFailed) {
            // The run (which holds the analysis) could not be read — surface it instead
            // of a silent empty state, so the real cause (permissions/network) is visible.
            console.error('[Design] Active run could not be loaded:', data._runLoadError);
            // The error itself is in the console line above; the stage says
            // what it means and what to do.
            setDesignError('Could not load the analysis run. This is usually a permissions or connectivity issue — reload the page, or re-run the analysis in stage 1.');
            setLoading(false);
        } else {
            // No run, no source, a source changed after the run, or a reader:
            // the document region names what is missing, or offers "Generate
            // the design".
            setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };
    fetchProject();
  }, [projectId]);


  /**
   * The Confluence page is built in `lib/design-export.ts` (block D, D.28),
   * which escapes the model's values (tests/export-escaping-guard.spec.ts) and
   * takes its look from `lib/export-style.ts`. The page decides only whether it is previewed or saved.
   */
  const exportToConfluence = async (viewOnly = false) => {
    const currentProject = projectRef.current;
    // SAP's synced name lists, so the export's identifier marks read them too (3.0.12).
    await loadSapNameLists();
    const htmlContent = currentProject ? buildDesignExportHtml(currentProject) : null;
    if (!currentProject || htmlContent === null) {
      console.warn("No solution design found");
      return;
    }

    if (viewOnly) {
      // Not `document.write` into a blank window that inherits this origin: the
      // preview opens as its own document, with no handle back to the opener.
      // A blob document still shares this origin, so it carries a policy of its
      // own that forbids scripts and fetches (`lib/export-preview.ts`,
      // tests/hardening-v220-cf.spec.ts).
      const blob = new Blob([withPreviewPolicy(htmlContent)], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return;
    }

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    await saveAs(blob, designExportFileName(currentProject.name));
    
    // The export is no longer written back into the project document; the same
    // decision as the Analyze stage, for the same reason.
    //
    // Every export used to add `exports.design_confluence_<Date.now()>` with the
    // whole HTML and delete nothing, inside a document Firestore caps at 1 MiB —
    // and past that cap every write to the project fails, which ends the
    // project. The one reader of `exports`, the deliverables tree on the
    // dashboard, expects `{ title, content, type }` per entry and was handed a
    // bare HTML string, so the row it drew carried the raw key as its title and
    // `undefined` behind both of its buttons. The file is already in the
    // reader's downloads, and the HTML is regenerated from
    // `currentProject.solutionDesign` on the next click.
    //
    // The write that is left removes what earlier versions stored, because a
    // project already carrying those blobs is not helped by adding no more. It
    // touches no key other than `exports` and only removes entries, the one
    // change `firestore.rules` lets a client make there (isExportsRemovalOnly;
    // tests/firestore-rules-field-validation.spec.ts).
    const staleExports = Object.keys(currentProject.exports || {}).filter((key) =>
      key.startsWith('design_confluence_'),
    );
    if (staleExports.length > 0) {
      const db = getDb();
      const docRef = doc(db, 'projects', projectId as string);
      try {
        await updateDoc(
          docRef,
          Object.fromEntries(staleExports.map((key) => [`exports.${key}`, deleteField()])),
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
      }
    }
  };

  /**
   * The stored design, parsed once. A structured design is the JSON form the
   * prompt asks for; anything else is the older text form, rendered as
   * markdown. Bulletproof against malformed or null elements (Codex robust
   * rendering): every array is filtered, every string defaulted.
   */
  const parsedDesign = useMemo<DesignData | null>(() => {
    if (!design) return null;
    const t = design.trim();
    if (!(t.startsWith('{') || (t.includes('{') && t.includes('}')))) return null;
    let data: DesignData | null = null;
    try {
      data = cleanAndParseJSON(design) as DesignData;
    } catch (e) {
      console.error('Failed to parse JSON design, falling back to markdown rendering', e);
      return null;
    }
    if (!data) return null;
    return {
      projectName: data.projectName || project?.name || 'Transformed System',
      architectureOverview: {
        approachDescription: data.architectureOverview?.approachDescription || '',
        nodeFramework: data.architectureOverview?.nodeFramework || '',
        runtimePlatform: data.architectureOverview?.runtimePlatform || '',
      },
      nodeAppBlueprint: {
        projectStructure: (data.nodeAppBlueprint?.projectStructure || []).filter(Boolean),
        apiEndpoints: (data.nodeAppBlueprint?.apiEndpoints || []).filter(Boolean),
      },
      cloudServices: (data.cloudServices || []).filter(Boolean),
      dataSync: {
        patternName: data.dataSync?.patternName || 'Data Sync',
        description: data.dataSync?.description || '',
      },
      sapStandardApiMapping: (data.sapStandardApiMapping || []).filter(Boolean),
      securityHardening: (data.securityHardening || []).filter(Boolean),
      roadmap: (data.roadmap || []).filter(Boolean),
      // Read for the reader by `readOptionComparison`, which refuses a circular reason.
      optionComparison: data.optionComparison,
    };
  }, [design, project?.name]);

  const deploymentModel: 'public' | 'private' | null =
    project?.s4Deployment === 'public' ? 'public' : project?.s4Deployment === 'private' ? 'private' : null;
  const canvasModel = useMemo(
    () =>
      designEvidence.state === 'ready' && designEvidence.contract
        ? architectureCanvasModel({
            contract: designEvidence.contract,
            findings: designEvidence.findings,
            deployment: deploymentModel,
            engineVersion: signedEngineVersionOf(project),
          })
        : null,
    [designEvidence, deploymentModel, project],
  );

  /**
   * The source the active run signed, and nothing else, for the
   * requirements and the design prompt: the same comparison the Documentation stage makes,
   * so a line anchor never points into a source the run did not see.
   */
  const signedSource = useMemo(() => {
    const source = typeof project?.legacyCode === 'string' ? project.legacyCode : '';
    if (!project?.activeRunId || !source.trim()) return null;
    const signed = (project as { inputFingerprint?: { sha256?: string; fileName?: string } }).inputFingerprint
      ?? project.auditMetadata?.inputFingerprint;
    if (!signed?.sha256 || sha256Hex(source) !== signed.sha256) return null;
    return { source, fileName: signed.fileName || 'source.abap' };
  }, [project]);
  // Kept for the prompt, which is built inside a callback created before these exist.
  useEffect(() => {
    engineEvidenceRef.current = { source: signedSource?.source ?? null, evidence: designEvidence, keyUser: keyUserReading };
  }, [signedSource, designEvidence, keyUserReading]);
  /** What the design needs on record: a source and a signed run. The narrative is not among them. */
  const designPrerequisites = generationPrerequisites(project, 'design');

  // ADR-130: the view is read from the address and never stored (ADR-105); the program decision is read as the
  // decision route answers it and written nowhere; today's steps in Analyze's phases, read by the engine alone
  // (no model call: `model: false`, and no rewording asked on a reader's or the owner's visit).
  const search = useLocationSearch();
  const view = stageViewOf(search);
  const decisionRead = useDesignDecision(projectId as string, Boolean(project), evidenceVersion);
  const around = useAroundTheMap({
    project,
    projectId: projectId as string,
    owner: false,
    model: false,
    source: signedSource?.source ?? null,
  });

  const requirementsMissing = !project?.activeRunId
    ? 'The requirements are read from the source of a signed analysis run. Run the analysis in stage 1 first.'
    : !project?.legacyCode
      ? 'This project has no source to read requirements from.'
      : 'The source changed after the signed run, or the run carries no fingerprint of it. Re-run the analysis in stage 1; the requirements are read only from the source the run signed.';

  const caps = getRunCapabilities(project);

  // The requirements module's state, from the summary its route writes onto
  // the project (ADR-078): not started, a draft with open decisions, or ready.
  const specSummary = readSpecSummary((project as { requirementsSpec?: unknown } | null)?.requirementsSpec);
  const signedSha = signedSource ? sha256Hex(signedSource.source) : null;
  const specCardState: SpecCardState = specSummary
    ? {
        kind: specSummary.openDecisions === 0 && specSummary.clarify === 0 ? 'ready' : 'draft',
        summary: specSummary,
        stale: signedSha !== null && specSummary.derivedFrom !== signedSha,
      }
    : { kind: 'not-started' };

  const phases = workflowSteps(project, { keyUserList: keyUserSteps.state === 'ready' ? keyUserSteps.list : null });
  // E01-F01-US02: a design or a sign-off left over from a previous source.
  const stale = staleness(project);
  // Owner decision 22.10.2026: a design written before the business answers on
  // record now needs regenerating, like one written for a previous analysis.
  const answersMoved = businessAnswersMoved(design, businessAnswers);
  const designStale = Boolean(design) && (stale.design || answersMoved);
  const staleNotes = [
    ...(stale.sourceChanged ? ['The source changed after the signed run. Re-run the analysis in stage 1.'] : []),
    ...(design && stale.design && !stale.sourceChanged
      ? [`This design was generated for ${previousBasis(project)}. Regenerate it — the analysis it was written from no longer describes the code under review.`]
      : []),
    ...(answersMoved && !stale.sourceChanged ? [wt('design.answersMoved')] : []),
    ...(stale.signOff ? [`The sign-off below was given for ${previousBasis(project)}. Unlock it and confirm the target architecture again.`] : []),
  ];
  const onlyAnswersMoved = answersMoved && !stale.sourceChanged && !stale.design && !stale.signOff;
  // Step 1 is the questions: "Generate the design" waits until each has an answer.
  const writeGate = designWriteGate(businessAnswers);
  // The sign-off is current when it was given for the code under review —
  // `stale.signOff` says when it was not (a source or profile change after it).
  // A design document older than the analysis is the document's state and is
  // named above; it used to void a sign-off given *after* the analysis moved
  // on as well, so "Confirm & Lock" landed on the server (Transformation ran
  // against the contract) while this page kept saying "Not confirmed".
  const signOffCurrent = project?.approvedByArchitect === true && !stale.signOff;
  // Owner decision 22.10.2026: the key-user limits only where key user is the
  // option in question — the engine recommends it (the whole program reads as
  // key user, as `signOffRecommendation` takes it) or the owner confirmed it;
  // the comparison's own proposal is the third reason (`keyUserLimitsShown`).
  const keyUserChosen = keyUserList?.scope === 'whole-program' || (signOffCurrent && project?.targetArchitecture === 'keyuser');

  const regenerate = () => {
    if (!isOwner) {
      setDesignError('Only the owner of this project writes its design. Invited readers read it.');
    } else if (stale.sourceChanged) {
      // The analysis on file describes a previous source.
      setDesignError('The source changed after the signed run. Re-run the analysis in stage 1 first; a design generated now would describe the previous source.');
    } else if (designPrerequisites.length > 0) {
      setDesignError(designPrerequisites.map((p) => p.reason).join(' '));
    } else {
      // The narrative is further context where the run has one; the engine
      // evidence is what the design is written from either way.
      const narrative = project?.analysis
        ? typeof project.analysis === 'object' ? JSON.stringify(project.analysis) : project.analysis
        : null;
      void generateDesign(narrative, 'asked');
    }
  };
  /**
   * Regenerate replaces the design on record, so with one on record it asks
   * first; the box's "Replace" then runs `regenerate` (ADR-083). A reader's
   * click still lands in `regenerate`, whose sentence says why nothing happens.
   */
  /**
   * Lawyer's statement 24c: "Record and write the design (sends answers to …)" on the Decide page records the decision
   * and hands this page an in-memory start (`lib/start-request.ts`). Taken once, only when this page could write the
   * design itself on a click — the owner, nothing on record, the evidence and the answers read — and never from the
   * address or storage, so opening Design still calls no model. A failure says that the decision stands.
   */
  const [startedFromDecision, setStartedFromDecision] = useState(false);
  useEffect(() => {
    // Taken as soon as the page knows what it holds, whether or not it can write now: a request that cannot start
    // here ends here, and never starts work on a later visit.
    if (!project || designEvidence.state === 'loading' || businessAnswers.state !== 'ready' || !modelAvailability.known) return;
    if (!takeStartRequest(projectId as string, 'design')) return;
    if (!isOwner || generating || elsewhereSince !== null || design) return;
    setStartedFromDecision(true);
    regenerate();
  });

  const askRegenerate = () => {
    if (design && isOwner) setReplaceDesignAsk(true);
    else regenerate();
  };

  // The wait, wherever the design is being written: this page, an earlier
  // mount of it, or another tab.
  const writingSince = generatingSince ?? elsewhereSince;
  const writingState =
    writingSince !== null ? (
      <DesignWritingState
        since={writingSince}
        step={loadingMessage}
        elsewhere={generatingSince === null && elsewhereSince !== null}
        replacing={Boolean(design)}
      />
    ) : null;

  if (loading && !design) return (
    <StageFrame stage="design" className="min-h-screen">
      <StageHeader stage="design" tools={{ steps: phases, current: 'design' }} project={project}>Where this code should run after the change, and the design that gets it there.</StageHeader>

      <div className="overflow-hidden rounded-cc-card border border-cc-line bg-cc-surface shadow-cc">
        <div role="status" className="flex items-center gap-3 border-b border-cc-line bg-cc-surface-muted px-4 py-4 sm:px-8">
          <RefreshCw size={20} aria-hidden={true} className="shrink-0 text-cc-ink-muted motion-safe:animate-spin" />
          <div className="min-w-0">
            <h2 className="m-0 cc-text-h2 text-cc-ink">Opening Design…</h2>
            <p className="m-0 cc-text-cell text-cc-ink-muted">Loading project data…</p>
          </div>
        </div>
        <div className="p-4 sm:p-8">
          <CcSkeleton shape="text" label="the technical design" count={6} />
        </div>
      </div>
    </StageFrame>
  );

  // Built after the loading return: the markdown renderer needs a DOM, and
  // the server render never has a design to show.
  /**
   * The nine sections a structured design carries, in the order the document
   * reads. The structured design is shown by `DesignDocument` since 03.10.2026;
   * these count what is written, for the tab's label. The older text form is
   * still shown from here, as the overview.
   */
  const docSections: DesignDocSection[] = (() => {
    if (parsedDesign) {
      const d = parsedDesign;
      const nfrTopics = nfrData ? Object.values(nfrData).filter((v) => typeof v === 'string' && v.trim()).length : 0;
      return [
        { key: 'overview', title: 'Architecture overview', written: Boolean(d.architectureOverview.approachDescription) },
        { key: 'blueprint', title: 'Project blueprint', written: d.nodeAppBlueprint.projectStructure.length > 0 },
        { key: 'endpoints', title: 'API endpoints', written: d.nodeAppBlueprint.apiEndpoints.length > 0 },
        { key: 'mapping', title: 'SAP standard API mapping', written: (d.sapStandardApiMapping || []).length > 0 },
        { key: 'cloud', title: 'Cloud services', written: d.cloudServices.length > 0 },
        { key: 'sync', title: 'Data sync pattern', written: Boolean(d.dataSync.description) },
        { key: 'security', title: 'Security hardening', written: d.securityHardening.length > 0 },
        { key: 'roadmap', title: 'Roadmap', written: d.roadmap.length > 0 },
        { key: 'nfr', title: 'Non-functional requirements', written: nfrTopics > 0 },
      ];
    }
    // The older text form: one document, read as the overview. The rest is
    // honestly not written.
    const firstLine = design
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').trim())
      .filter(Boolean)
      .find((l, i, all) => i > 0 || all.length === 1);
    return [
      {
        key: 'overview',
        title: 'Architecture overview',
        written: Boolean(design),
        excerpt: firstLine ? `“${firstLine}”` : undefined,
        meta: 'older text form',
        content: <div className="cc-prose" dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(design) }} />,
      },
      ...[
        ['blueprint', 'Project blueprint'],
        ['endpoints', 'API endpoints'],
        ['mapping', 'SAP standard API mapping'],
        ['cloud', 'Cloud services'],
        ['sync', 'Data sync pattern'],
        ['security', 'Security hardening'],
        ['roadmap', 'Roadmap'],
        ['nfr', 'Non-functional requirements'],
      ].map(([key, title]) => ({ key, title, written: false })),
    ];
  })();

  /**
   * The structured design as one document (owner 03.10.2026: overview first,
   * then groups by question). The route's reason is the engine's — the
   * contract's sentence for the route the design is written for — and only
   * where none was read, the run's recommendation.
   */
  const structuredDocument = parsedDesign ? (() => {
    const sideBySide = isSideBySideDesign(parsedDesign);
    const contractRead = designEvidence.state === 'ready' ? designEvidence.contract : null;
    // The contract's headline — what is built and what was rejected — for the
    // route the design is written for; never for the other one.
    const sameRoute = contractRead?.route.chosen === (sideBySide ? 'side-by-side-cap' : 'in-app-rap');
    const routeReason = contractRead && sameRoute && contractRead.summary
      ? { text: sapNamesForDisplay(contractRead.summary), source: 'architecture contract, read from the code' }
      : project?.recommendationJustification
        ? { text: sapNamesForDisplay(project.recommendationJustification), source: 'the run’s recommendation' }
        : null;
    const nfrTopics = nfrData ? Object.values(nfrData).filter((v) => typeof v === 'string' && v.trim()).length : 0;
    return (
      <DesignDocument
        design={parsedDesign}
        routeReason={routeReason}
        levels={designEvidence.state === 'ready' ? designEvidence.findings : null}
        findings={findings}
        nfrTopics={nfrTopics}
        banner={<LegacyRunBanner capabilities={caps} projectId={projectId as string} />}
        keyUser={keyUserList}
        keyUserChosen={keyUserChosen}
      />
    );
  })() : null;

  // A failed generation, worded for the reader, with the one action that
  // could change it. It used to be drawn only on the empty stage, so a failed
  // *re*generation left the old design on screen and said nothing.
  const designErrorStrip = designError ? (
    <CcMessageStrip
      state="error"
      headline={startedFromDecision ? DESIGN_AFTER_DECISION_FAILED : 'Generation failed.'}
      announce
      actions={
        // Without a design the empty state below carries "Try again"; one
        // button for one action.
        design && designAvailable && isOwner ? (
          <CcButton
            variant="secondary"
            icon={<RefreshCw size={16} aria-hidden={true} />}
            busy={generating}
            disabled={!designWriteEnabled(writeGate)}
            aria-describedby={writeGate.kind === 'ready' ? undefined : 'design-regenerate-reason'}
            onClick={regenerate}
          >
            Try again
          </CcButton>
        ) : undefined
      }
    >
      {designError}
    </CcMessageStrip>
  ) : null;

  // The document region when there is no document yet: the stage's reason, or
  // the one action that makes one.
  const documentFallback = design ? null : writingState ? (
    writingState
  ) : !modelAvailability.enabled('design') ? (
    /* Roadmap 1.2 / V25-A12 — a button that can only fail is worse than
       no button. The stage says which of the two reasons applies and
       what would change it, instead of offering a generation that the
       server will refuse. The engine's parts — canvas, contract and both
       requirement lists — stand without a model and are shown regardless. */
    <div data-design-model-off={modelAvailability.keyAvailable ? 'stage-off' : 'no-key'} className="flex flex-col gap-2">
      <NotGenerated
        what="Solution design blueprint"
        absence={modelAvailability.keyAvailable ? 'stage-off' : 'no-key'}
        stage="design"
        hint={
          modelAvailability.keyAvailable
            ? 'Turn the design stage back on in Settings to generate it.'
            : `Add your own model key (${OWN_KEY_PROVIDERS_PHRASE}) in Settings to generate it. The signed analysis evidence needs no key and is unaffected.`
        }
      />
      <Link href="/settings" data-design-settings-link="" className="self-start text-[14px] font-semibold text-cc-information underline-offset-2 hover:underline">
        Open Settings
      </Link>
    </div>
  ) : designPrerequisites.length > 0 ? (
    /* Never silent: what is missing, in words, with the one action
       that puts it on record. The button stays away rather than fail. */
    <div data-design-prerequisites="" className="space-y-4">
      {designErrorStrip}
      <CcMessageStrip state="information" headline="The design cannot be generated yet.">
        <span className="flex flex-col gap-2">
          {designPrerequisites.map((p) => (
            <span key={p.id} data-design-prerequisite={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{p.reason}</span>
              <Link
                href={`/project/${encodeURIComponent(projectId as string)}/${p.action.stage}`}
                className="font-semibold text-cc-information underline-offset-2 hover:underline"
              >
                {p.action.label}
              </Link>
            </span>
          ))}
        </span>
      </CcMessageStrip>
    </div>
  ) : project && !isOwner ? (
    /* An invited reader reads: nothing is generated for them, and no button
       offers a write the rules refuse. */
    <CcMessageStrip state="information" headline="No solution design on record yet.">
      <span data-design-reader-note="">The owner of this project writes it; it appears here once it is saved.</span>
    </CcMessageStrip>
  ) : (
    <div className="space-y-4">
      {designErrorStrip}
      <CcEmptyState
        illustration={<FileText size={32} aria-hidden={true} className="text-cc-ink-muted" />}
        title="No solution design yet"
        action={
          <span data-design-write-gate={writeGate.kind} className="flex flex-col items-center gap-2">
            <CcButton
              variant="primary"
              density="cozy"
              icon={<RefreshCw size={16} aria-hidden={true} />}
              busy={generating}
              disabled={!designWriteEnabled(writeGate)}
              aria-describedby={writeGate.kind === 'ready' ? undefined : 'design-generate-reason'}
              onClick={regenerate}
              data-design-generate=""
            >
              {designError ? wt('design.tryAgain') : wt('design.generate')}
            </CcButton>
            {writeGate.kind !== 'ready' ? (
              <span id="design-generate-reason" data-design-generate-reason="" className="text-[13px] font-medium text-cc-ink-muted">
                {writeGate.kind === 'open' ? designOpenQuestions(writeGate.open) : wt('design.readingQuestions')}
              </span>
            ) : null}
            {writeGate.kind === 'open' ? (
              <span className="flex flex-col items-center gap-1">
                <CcButton variant="ghost" busy={generating} onClick={regenerate} data-design-generate-without="">
                  {wt('design.writeWithoutOpen')}
                </CcButton>
                <span className="text-[12px] font-medium text-cc-ink-muted">{wt('design.writeWithoutOpenNote')}</span>
              </span>
            ) : null}
          </span>
        }
      >
        {project?.analysis
          ? 'Written from the signed engine evidence — route, process, business rules and SAP objects — with the run’s narrative as further context. Two model calls, the design and its non-functional proposals, not counted against your analysis runs; the result is AI-generated.'
          : 'Written from the signed engine evidence — route, process, business rules and SAP objects. The run has no model narrative, and the design does not need one. Two model calls, the design and its non-functional proposals, not counted against your analysis runs; the result is AI-generated.'}
      </CcEmptyState>
    </div>
  );

  // What the project stores — the run's recommendation or the route switch. The
  // card's answer is the contract's; this is named only where it differs
  // (`lib/design-recommendation.ts`).
  const storedRoute = storedRouteOf(project, recommendedArchitecture);
  // The sign-off names the contract's recommendation too (owner decision
  // 02.10.2026): `approve-architecture` checks a departure against the contract
  // it derives on the server, so the dialog and the card no longer tell two
  // stories. The stored value stands in only where no contract was read.
  const contractForSignOff = designEvidence.state === 'ready' ? designEvidence.contract : null;
  // Roadmap 3.0.19: where the engine reads the whole program as key user, key user is the recommendation.
  const signOffBasis = signOffRecommendation(contractForSignOff ? contractForSignOff.route : null, storedRoute, keyUserList?.scope === 'whole-program');
  const recommendation = signOffBasis.code;
  // The run's rationale and confidence describe the run's recommendation; they
  // are shown only when that is the one named here.
  const runSaysTheSame = storedRoute?.source === 'run' && storedRoute.code === recommendation;
  const signOffJustification =
    runSaysTheSame && project?.recommendationJustification
      ? sapNamesForDisplay(project.recommendationJustification)
      : signOffBasis.basis === 'contract'
        ? recommendation === 'keyuser'
          ? 'The engine reads the whole program as key-user extensibility: every part is a key-user candidate, configured in the system with no code. Choosing RAP or CAP departs from this and needs a reason; RAP or CAP stays the route for any part whose candidate does not hold.'
          : `The architecture contract, derived from the code on the server, recommends the ${recommendation === 'cap' ? 'Side-by-Side (CAP)' : 'On-Stack (RAP)'} extensibility path for this project.`
        : project?.recommendationJustification
          ? sapNamesForDisplay(project.recommendationJustification)
          : `Based on the code analysis, the ${recommendation === 'cap' ? 'Side-by-Side (CAP)' : 'On-Stack (RAP)'} extensibility path was identified as the most suitable approach for this project.`;
  // ADR-145: the route is recorded with the decision on the Decide page, before any design is written, so the sign-off
  // panel ("Change target") no longer waits for a written design (the client gate `canSignOff` is gone; the server never
  // asked for one). Whether the design on record is the structured kind is still read, for its own wording.
  const designStructured = Boolean(design) && designIsStructured(design);

  // The sign-off command, one place for both ways to it: the panel's
  // "Confirm & Lock" and the question "Confirm target" asks first.
  const lockArchitecture = async (architecture: TargetArchitecture, justification: string) => {
    const stored = await runProjectCommand(projectId as string, {
      command: 'approve-architecture',
      targetArchitecture: architecture,
      justification: justification || '',
      // Roadmap 8.8 — which run this page rendered, and what it
      // said. `loadProjectAndHydrate` spreads the run over the
      // project (`lib/project-loader.ts:14-22`), so every fact
      // `evidenceDigest` reads here is the run's own; the three
      // keys the project keeps on merge are deliberately not
      // among them. If the server's active run has moved since,
      // the command comes back 409 with the diff instead of
      // silently binding the sign-off to a run nobody read.
      expectedRunId: String(project?.activeRunId || ''),
      expectedEvidenceDigest: evidenceDigest(project as unknown as Record<string, unknown>),
    });
    setProject((prev: Project | null) => prev ? { ...prev, ...stored } as Project : null);
    setEvidenceVersion((v) => v + 1);
  };

  // The sign-off, unchanged: the same panel, the same commands, the same
  // run binding (roadmap 0.7, 8.8). It sits in the Decision tab now.
  const signOffPanel = isOwner ? (
    <ArchitectSignOff
      // The two shapes `originalRecommendation` arrives in — the five
      // architecture codes and the router's own route names — are
      // translated in one place, which the server validates against.
      recommendation={recommendation}
      confidenceScore={runSaysTheSame || signOffBasis.basis !== 'contract' ? project?.recommendationConfidence : undefined}
      justificationText={signOffJustification}
      isLocked={project?.approvedByArchitect === true}
      currentArchitecture={project?.targetArchitecture}
      currentJustification={project?.architectJustifiedOverride}
      lockedByEmail={project?.approvedBy}
      lockedAt={project?.architectSignOffAt ? String(project.architectSignOffAt) : undefined}
      // An invited reader sees the sign-off and its record, not its controls:
      // the server refuses them anyway (decision-input audit item 4).
      canUnlock={isOwner}
      // Roadmap 0.7: the five release fields are no longer writable
      // from here. The server records them and answers with what it
      // stored — including the address it read off the ID token and
      // the timestamp off its own clock, neither of which this page
      // is entitled to invent.
      onLock={lockArchitecture}
      // Roadmap 3.0.19: key user is a route the decision can choose where the engine read a key-user part.
      keyUserOffered={!!keyUserList && keyUserList.steps.length > 0}
      onUnlock={async () => {
        const stored = await runProjectCommand(projectId as string, { command: 'revoke-architecture' });
        setProject((prev: Project | null) => prev ? {
          ...prev,
          ...stored,
          targetArchitecture: undefined,
          architectSignOffAt: undefined,
        } as Project : null);
        setEvidenceVersion((v) => v + 1);
      }}
    />
  ) : null;

  // The target context, as the contract states it — bound by the run, or not.
  const contractNow = designEvidence.state === 'ready' ? designEvidence.contract : null;
  const targetBound = Boolean(contractNow?.fields.find((f) => f.key === 'target-context')?.statement);
  // The edition by SAP's product name (owner decision 13.10.2026).
  const editionWord = deploymentModel === 'private' || deploymentModel === 'public' ? TARGET_EDITION_NAMES[deploymentModel] : null;
  const targetKpi = targetBound && editionWord
    ? { value: editionWord, sub: 'bound by the run' }
    : { value: 'Not determined', sub: editionWord ? `${editionWord} assumed` : null };
  const targetLine = targetBound && editionWord
    ? `${editionWord} · bound by the run`
    : editionWord
      ? `${editionWord} assumed · target not bound by the run`
      : 'Edition not determined · target not bound by the run';

  // Owner decision 21.10.2026 — the new set-up of the business rules: the
  // questions a business sets, a few at a time, before Transformation. Owner
  // decision 22.10.2026 — the design is written on a click once they are
  // answered (ADR-102, unchanged: owner decision L-06). Since ADR-130 they stand
  // in the Business view, where the people who answer read; mounted in every
  // view, so what is answered keeps reaching the page's counts and its gate.
  const questionsPanel = <RuleQuestions project={project} projectId={projectId as string} onAnswers={setBusinessAnswers} />;

  /* ------------------------------------------------ ADR-130: the three views */
  const pid = encodeURIComponent(projectId as string);
  const base = `/project/${pid}`;
  const economicsHref = `${base}/tco`;
  // The program decision is taken on the Decide page (ADR-143, ADR-145); Design shows the decided option.
  const managementHref = `${base}/redesign#decide`;
  const viewHref = (v: 'business' | 'it' | 'management', hash = '') => `${base}/design?view=${v}${hash}`;

  const decision = decisionRead.state === 'ready' ? designDecisionOf(decisionRead.answer) : NO_DESIGN_DECISION;
  const dcase = decision.case;
  const outside = outsidePricedRange(decision, Boolean(contractNow?.route.deviation));
  const decisionBox = (
    <DesignDecisionBox
      decision={decision}
      reading={decisionRead.state === 'loading'}
      economicsHref={economicsHref}
      managementHref={managementHref}
      outside={outside}
    />
  );

  // The lines each business rule stands on, so an answer marks the steps of those lines — never by name.
  const ruleLines: RuleLines[] = (around.reading?.ruleSet.rules ?? []).map((r) => ({
    id: r.id,
    ranges: [
      ...r.sentences.flatMap((x) => x.anchors),
      ...r.processElements,
      ...r.typeBasis.flatMap((t) => t.anchors),
    ].map((a) => ({ lineStart: a.lineStart, lineEnd: a.lineEnd })),
  }));
  const board = designTargetBoard(around.text?.runs ?? [], ruleLines, businessAnswers);
  const findingRows = designEvidence.state === 'ready' ? designEvidence.findings : [];
  const objects = designObjects(findingRows);
  const sapObjects = objects.rows.length - objects.byLevel.none;
  const answersReady = businessAnswers.state === 'ready' ? businessAnswers : null;
  const totalQ = answersReady?.total ?? 0;
  const openQ = answersReady ? answersReady.open : null;
  const answeredQ = answersReady ? answersReady.total - answersReady.open : 0;
  const designWritten = Boolean(design) && !designStale;
  const anchors = designAnchors(view, dcase, { open: openQ, objects: view === 'it' && dcase === 'keep' ? objects.byLevel.D + objects.byLevel.C : objects.rows.length, steps: board.steps });
  const routeCode = contractNow ? ARCHITECTURE_OF_ROUTE[contractNow.route.chosen] : recommendation;
  const routeLabel = architectureOptionLabel(routeCode) ?? routeCode;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const phaseCount = board.phases.length;

  // The guard rail (G3, ECO-N5): Economics' priced range for the decided option, read through Economics' own read
  // side (`lib/economics-guard-rail.ts`). Design computes no amount; `outside` is Design's own reading of its plan.
  const rail = economicsGuardRail(project as GuardRailProject | null);
  const guardRail = (
    <div className="mt-6" data-design-outside={outside ? '' : undefined}>
      <EconomicsGuardRail rail={rail} economicsHref={economicsHref} managementHref={managementHref} outside={outside} />
    </div>
  );

  // Where the design is written: under the business questions (G6). Without a design the stage's
  // reason or its one action ("Generate the design", the gate unchanged); with one, the line that says so.
  const writeBlock = documentFallback ?? (
    <div className="flex flex-col gap-3">
      {writingState}
      {designErrorStrip}
      <p className="m-0 cc-text-cell text-cc-ink-muted" data-design-written="">
        {designStale
          ? 'The design on record was written before the answers or the analysis changed. Regenerate it from the header.'
          : 'The design is written from your answers. The technical design is in the IT view; the target was recorded with the decision.'}
      </p>
    </div>
  );
  // IT's document tab: the document, or where it is written — not a second "Generate" (G6).
  const itDocumentFallback = design ? null : writingState ?? (
    <p className="m-0 cc-text-body text-cc-ink-muted" data-design-it-unwritten="">
      Not written yet. The design is written in the Business view once the business questions are answered.{' '}
      <Link href={viewHref('business', '#design-questions')} className="font-semibold text-cc-information underline-offset-2 hover:underline">
        Business questions
      </Link>
    </p>
  );

  /* ---------------- the answer card, per view and case ---------------- */
  let card: { question: React.ReactNode; chips?: React.ReactNode; answer: React.ReactNode; condition?: React.ReactNode; action?: React.ReactNode; actionNote?: React.ReactNode; moreActions?: React.ReactNode; facets: FacetProps[] };
  const engineChip = <FamilyChip kind="engine" />;
  const levelFacet: FacetProps = {
    id: 'levels',
    label: 'Level D · C · B · none',
    value: `${objects.byLevel.D} · ${objects.byLevel.C} · ${objects.byLevel.B} · ${objects.byLevel.none}`,
    note: `of ${plural(objects.rows.length, 'object', 'objects')}, SAP catalog`,
    href: '#design-objects',
  };
  const questionsFacet: FacetProps = {
    id: 'questions',
    label: 'Business questions',
    value: answersReady ? `${answeredQ} of ${totalQ}` : '…',
    note: openQ ? `${openQ} open` : 'answered',
    href: view === 'business' ? '#design-questions' : viewHref('business', '#design-questions'),
  };
  const decisionFacet: FacetProps = {
    id: 'decision',
    label: 'Decision and cost',
    value: decision.label ? `${decision.label}${outside ? ' · out of date' : decision.confirmed ? ' · confirmed' : ''}` : 'Not taken yet',
    note: rail.sentence,
  };

  if (view === 'business') {
    if (dcase === 'keep') {
      card = {
        question: 'What changes for us if we keep it?',
        chips: engineChip,
        answer: 'Nothing changes for the people. The program keeps working as it does.',
        condition: 'Keeping builds nothing. It also answers none of the questions the code raised; a question answered “No, it should be …” is a reason to decide again.',
        action: decisionBox,
        facets: [
          { id: 'stay', label: 'Steps stay', value: String(board.steps), note: 'as today' },
          { id: 'change', label: 'Change', value: '0', note: 'nothing is built' },
          { ...questionsFacet, label: 'Questions stand', value: String(totalQ), note: 'keeping does not answer them' },
          { id: 'open', label: 'Still open', value: openQ === null ? '…' : String(openQ), note: 'without an answer' },
        ],
      };
    } else if (dcase === 'retire') {
      card = {
        question: 'What does switching the program off mean for us?',
        chips: engineChip,
        answer: `All ${plural(board.steps, 'step', 'steps')} stop with the program. Whoever still needs what it does has to say so before it is switched off.`,
        condition: DECISION_OPTION_MEANINGS.retire,
        action: decisionBox,
        facets: [
          { id: 'stop', label: 'Steps stop', value: String(board.steps), note: 'the whole process', href: '#design-board' },
          { id: 'roles', label: 'Roles read', value: String(around.text?.who.length ?? 0), note: 'from the code' },
          { id: 'tables', label: 'Tables written', value: String(designDependencies(findingRows).read.filter((r) => r.kind === 'Writes').length), note: 'their data stays behind' },
          { id: 'needed', label: 'Still needed?', value: 'Not determined', note: 'nobody has said yet' },
        ],
      };
    } else if (dcase === 'standard') {
      card = {
        question: 'What does moving to SAP standard mean for our process?',
        chips: engineChip,
        answer: 'Nothing is built. SAP standard takes over what the program does, and the program is switched off once the standard runs.',
        condition: 'Whether the standard really does each step is decided in your workshop on SAP standard, not by the code. The IT view shows where the program departs from the standard.',
        action: decisionBox,
        facets: [
          { id: 'steps', label: 'Steps today', value: String(board.steps), note: 'Analyze’s map', href: '#design-board' },
          { id: 'departures', label: 'Departures', value: String(standardTouch({ rows: findingRows, uses: [] }).departures.length), note: 'from the standard, IT view', href: viewHref('it') },
          { id: 'successors', label: 'Released successors', value: `${objects.withSuccessor} of ${sapObjects}`, note: 'SAP objects, catalog' },
          { id: 'own', label: 'Own tables and objects', value: String(objects.byLevel.none), note: 'their data moves or goes' },
        ],
      };
    } else {
      const answer = !answersReady
        ? 'Reading the business questions from the code.'
        : totalQ === 0
          ? `The code asks the business nothing. The process keeps its ${plural(board.steps, 'step', 'steps')} as Analyze reads them.`
          : openQ === totalQ
            ? `Not designed yet. ${plural(totalQ, 'question decides', 'questions decide')} what changes, and they are yours to answer.`
            : openQ
              ? `The design waits for ${plural(openQ, 'answer', 'answers')}. ${plural(answeredQ, 'question is', 'questions are')} answered.`
              : `The process keeps its ${plural(phaseCount, 'phase', 'phases')}. ${plural(board.counts.changes, 'step changes', 'steps change')}, ${plural(board.counts.goes, 'step goes', 'steps go')}, ${board.counts.stays} stay as people know them.`;
      const condition = !answersReady
        ? null
        : openQ && openQ < totalQ
          ? 'Answer them, or let the design be written without them; the open points then stay open in the design.'
          : openQ
            ? 'Before anyone designs it, the business says which of its rules still hold. Each answer goes into the design; nothing is decided for you.'
            : board.counts.open > 0
              ? `${plural(board.counts.open, 'step stays', 'steps stay')} open: an answer named someone else to decide. Steps and names as in Analyze.`
              : 'Steps and names as in Analyze.';
      card = {
        question: 'What will the process look like after the change?',
        chips: (
          <>
            {answeredQ > 0 ? <FamilyChip kind="yours" note="your answers" /> : <FamilyChip kind="engine" />}
            {design ? <FamilyChip kind="ai" note="design" /> : null}
          </>
        ),
        answer,
        condition,
        action: decisionBox,
        facets: board.marked
          ? [
              { id: 'stay', label: 'Steps stay', value: String(board.counts.stays), note: 'as people know them', href: '#design-board' },
              { id: 'change', label: 'Steps change', value: String(board.counts.changes), note: 'from your answers', href: '#design-board' },
              { id: 'go', label: 'Steps go', value: String(board.counts.goes), note: 'from your answers', href: '#design-board' },
              { id: 'open', label: 'Are open', value: String(board.counts.open), note: openQ ? `${openQ} wait for you` : 'for someone else', href: '#design-board' },
            ]
          : [
              questionsFacet,
              { id: 'steps', label: 'Steps today', value: String(board.steps), note: 'Analyze’s map', href: '#design-board' },
              { id: 'change', label: 'Change', value: '—', note: 'after your answers' },
              { id: 'go', label: 'Go', value: '—', note: 'after your answers' },
            ],
      };
    }
  } else if (view === 'it') {
    if (dcase === 'retire') {
      const deps = designDependencies(findingRows);
      card = {
        question: 'What hangs on this program?',
        chips: (
          <>
            {engineChip}
            <FamilyChip kind="not-determined" note={`${deps.notRead.length} not read`} />
          </>
        ),
        answer: `${plural(deps.read.length, 'dependency was', 'dependencies were')} read from the code; ${deps.notRead.length} could not be read and have to be checked in the system.`,
        condition: 'Nothing is built. Before the switch-off: the data it writes, what it calls, and whoever runs or calls it.',
        action: decisionBox,
        facets: [
          { id: 'read', label: 'Dependencies read', value: String(deps.read.length), note: 'from the code', href: '#design-dependencies' },
          { id: 'notread', label: 'Not read', value: String(deps.notRead.length), note: 'check in the system', href: '#design-not-read' },
          { id: 'writes', label: 'Writes', value: String(deps.read.filter((r) => r.kind === 'Writes').length), note: 'tables with data' },
          { id: 'calls', label: 'Calls', value: String(deps.read.filter((r) => r.kind === 'Calls').length), note: 'into other code' },
        ],
      };
    } else if (dcase === 'keep') {
      card = {
        question: 'What does keeping leave in place?',
        chips: engineChip,
        answer: `The program stays classic ABAP. ${plural(objects.byLevel.D, 'Level D object', 'Level D objects')} and ${plural(objects.byLevel.C, 'Level C object', 'Level C objects')} stay.`,
        condition: 'Keep builds nothing. Removing any of it is a change, and so a new decision on the Decide page.',
        action: decisionBox,
        facets: [
          { id: 'score', label: 'Clean Core Score', value: typeof project?.cleanCoreScore === 'number' ? String(project.cleanCoreScore) : '—', note: 'from the analysis run' },
          { id: 'd', label: 'Level D', value: String(objects.byLevel.D), note: 'objects, SAP catalog', href: '#design-objects' },
          { id: 'c', label: 'Level C', value: String(objects.byLevel.C), note: 'objects, SAP catalog', href: '#design-objects' },
          { id: 'without', label: 'With no successor', value: String(objects.withoutSuccessor), note: 'none named in the catalog' },
        ],
      };
    } else if (dcase === 'standard') {
      const touch = standardTouch({ rows: findingRows, uses: [] });
      card = {
        question: 'What does the standard path rest on, technically?',
        chips: engineChip,
        answer: touch.departures.length
          ? `The program departs from SAP standard in ${plural(touch.departures.length, 'way', 'ways')}: ${touch.departures.map((d) => d.label.toLowerCase()).join('; ')}.`
          : 'The findings show no departure from SAP standard.',
        condition: 'Nothing is built; the program’s objects are compared with what the catalog names. Whether SAP standard does what it does is decided in a workshop on SAP standard.',
        action: decisionBox,
        facets: [
          { id: 'departures', label: 'Departures', value: String(touch.departures.length), note: 'from the findings' },
          { id: 'successors', label: 'SAP objects', value: `${objects.withSuccessor} of ${sapObjects}`, note: 'with a catalog successor', href: '#design-objects' },
          levelFacet,
          { id: 'own', label: 'Own tables and objects', value: String(objects.byLevel.none), note: 'their data moves or goes' },
        ],
      };
    } else {
      const answer = designEvidence.state === 'loading'
        ? 'Reading the architecture contract.'
        : contractNow
          ? `${routeLabel}${contractNow.route.deviation ? ', a declared deviation from the contract' : ''}.`
          : designEvidence.state === 'absent'
            ? designEvidence.reason
            : designEvidence.contractSentence ?? 'The architecture contract could not be derived.';
      card = {
        question: 'Where does it run, and on what?',
        chips: <FamilyChip kind="engine" note="architecture contract" />,
        answer,
        condition: (
          <>
            {contractNow ? `${sapNamesForDisplay(contractNow.summary)} ` : ''}Target: {targetLine}.
            {signOffCurrent ? ' The target is recorded with the decision.' : ' The target is recorded with the decision, on the Decide page.'}
          </>
        ),
        action: decisionBox,
        facets: [
          levelFacet,
          { id: 'successors', label: 'Released successors', value: String(objects.withSuccessor), note: `of ${plural(sapObjects, 'SAP object', 'SAP objects')}, catalog`, href: '#design-objects' },
          { id: 'without', label: 'With no successor', value: String(objects.withoutSuccessor), note: 'wrapper or influence request', href: '#design-objects' },
          questionsFacet,
        ],
      };
    }
  } else {
    const limits = contractNow ? contractNow.fields.reduce((n, f) => n + f.limits.length, 0) : 0;
    const optionLabel = decision.label ?? 'No decision yet';
    if (dcase === 'keep' || dcase === 'retire' || dcase === 'standard') {
      const deps = dcase === 'retire' ? designDependencies(findingRows) : null;
      card = {
        question: `${optionLabel} · ${dcase === 'retire' ? 'can it be switched off?' : dcase === 'keep' ? 'what does it leave in place?' : 'is the design for the standard ready?'}`,
        chips: <FamilyChip kind="yours" note="decision" />,
        answer: dcase === 'retire'
          ? `Not yet: ${plural((deps?.notRead.length ?? 0) + (deps?.read.filter((r) => r.kind === 'Writes').length ?? 0), 'thing has', 'things have')} to be settled first. Nobody has been asked yet.`
          : dcase === 'keep'
            ? `Nothing to design. The program stays as it is, with ${plural(objects.byLevel.D, 'Level D object', 'Level D objects')}.`
            : 'Not yet: the workshop on SAP standard has to confirm what the standard covers and what is given up.',
        condition: DECISION_OPTION_MEANINGS[dcase],
        action: (
          <CcLinkButton href={managementHref} variant="secondary">
            Open the decision
          </CcLinkButton>
        ),
        facets: [
          decisionFacet,
          dcase === 'retire'
            ? { id: 'notread', label: 'Not read', value: String(deps?.notRead.length ?? 0), note: 'callers, jobs, transaction', href: viewHref('it', '#design-not-read') }
            : { id: 'd', label: 'Level D · C', value: `${objects.byLevel.D} · ${objects.byLevel.C}`, note: 'objects, SAP catalog', href: viewHref('it', '#design-objects') },
          { id: 'questions', ...questionsFacet, label: 'Business questions', note: dcase === 'keep' ? 'keeping does not answer them' : questionsFacet.note },
          { id: 'risk', label: 'Not determined', value: String(limits), note: 'limits of the architecture contract' },
        ],
      };
    } else {
      // ADR-145 (4): the route is recorded with the decision on the Decide page; this view shows the decided option and
      // what is still in the way, never "Confirm target", a checklist or the four options again. "Change target" stays
      // for a route on record (the sign-off panel); an older, unstructured design is written again here.
      const olderForm = !outside && Boolean(design) && !designStructured;
      const recorded = project?.approvedByArchitect === true;
      const head = outside
        ? 'Stop: the design no longer matches what was priced.'
        : dcase === 'none'
          ? 'Not decided yet. The decision is taken on the Decide page.'
          : olderForm
            ? 'This design was written in an older form that has no target. Write it again.'
            : decision.confirmed
              ? `Decided: Rebuild as ${routeLabel}.`
              : 'Rebuild chosen, not recorded yet. Record it on the Decide page.';
      card = {
        question: dcase === 'none' ? 'No decision yet · what do we build?' : `${optionLabel} · what is still in the way?`,
        chips: decision.confirmed ? <FamilyChip kind="yours" note="decision" /> : engineChip,
        answer: head,
        condition: dcase === 'none'
          ? `Design designs a rebuild meanwhile, as ${routeLabel}. ${targetLine}.`
          : `The program is rebuilt as a clean extension: ${routeLabel}. ${targetLine}.${!designWritten ? ' The design is not written yet.' : ''}`,
        action: outside ? (
          <CcLinkButton href={economicsHref} variant="primary">
            Re-price in Economics
          </CcLinkButton>
        ) : !isOwner && project ? (
          <OwnerOnlyNote />
        ) : dcase === 'none' || !decision.confirmed ? (
          <CcLinkButton href={managementHref} variant="primary" data-design-decide="">
            Decide
          </CcLinkButton>
        ) : olderForm ? (
          <CcButton
            variant="primary"
            icon={<RefreshCw size={16} aria-hidden={true} />}
            busy={generating}
            disabled={!designAvailable || stale.sourceChanged || elsewhereSince !== null || !designWriteEnabled(writeGate)}
            aria-describedby={writeGate.kind === 'ready' ? undefined : 'design-regenerate-reason'}
            data-design-rewrite-older=""
            onClick={askRegenerate}
          >
            Write the design again
          </CcButton>
        ) : !designWritten ? (
          <CcLinkButton href={viewHref('business', '#design-questions')} variant="primary" data-design-write-link="">
            Write the design
          </CcLinkButton>
        ) : (
          <CcLinkButton href={viewHref('it')} variant="primary" data-design-read-it="">
            Read the technical design
          </CcLinkButton>
        ),
        actionNote: outside || !isOwner ? null : dcase === 'none' || !decision.confirmed ? 'One page: cost, the four options, your answers, one confirmation.' : null,
        moreActions:
          recorded && isOwner && !outside && optionOfArchitecture(project?.targetArchitecture) === 'rebuild' ? (
            <DesignConfirmTarget
              label={architectureOptionLabel(recommendation) ?? recommendation}
              onConfirm={() => lockArchitecture(recommendation, '')}
              signOffPanel={signOffPanel}
              locked={true}
              disabled={false}
            />
          ) : null,
        facets: [
          decisionFacet,
          { id: 'target', label: 'Target', value: contractNow ? (contractNow.route.chosen === 'in-app-rap' ? 'In-app' : 'Side-by-side') : 'Not determined', note: targetLine },
          { id: 'fit', label: 'Fit to clean core', value: `${objects.withSuccessor} of ${sapObjects}`, note: 'SAP objects on a released path, catalog', href: viewHref('it', '#design-objects') },
          { id: 'risk', label: 'Not determined', value: String(limits), note: 'limits of the architecture contract', href: viewHref('it', '#design-contract') },
        ],
      };
    }
  }

  const lead =
    view === 'business'
      ? 'What the process looks like after the change, and what you decide for it.'
      : view === 'it'
        ? 'Where it runs after the change, and on which released objects.'
        : 'The decided option, its target, and what is still in the way.';
  const questionsShown = view === 'business' && (dcase === 'none' || dcase === 'rebuild' || dcase === 'keep');

  return (
    <StageFrame stage="design" className="min-h-screen">
      <StaleNotice title={onlyAnswersMoved ? wt('design.answersMovedTitle') : `Built for ${previousBasis(project)}`} reasons={staleNotes} />

      {/* Regenerate waits for the business answers like the first write does (owner decision
          22.10.2026); the reason stands here, with the way to rewrite it without the open ones. */}
      {design && writeGate.kind !== 'ready' && isOwner && designAvailable ? (
        <div data-design-regenerate-gate={writeGate.kind} className="mb-6">
          <CcMessageStrip
            state="information"
            headline={wt('design.regenerateWaits')}
            actions={
              writeGate.kind === 'open' ? (
                <CcButton variant="secondary" busy={generating} disabled={stale.sourceChanged || elsewhereSince !== null} onClick={askRegenerate} data-design-regenerate-without="">
                  {wt('design.regenerateWithoutOpen')}
                </CcButton>
              ) : undefined
            }
          >
            <span id="design-regenerate-reason" data-design-regenerate-reason="">
              {writeGate.kind === 'open' ? designOpenQuestions(writeGate.open) : wt('design.readingQuestions')}
            </span>
          </CcMessageStrip>
        </div>
      ) : null}

      <ReplaceStoredBox
        open={replaceDesignAsk}
        title={wt('input.replaceDesignTitle')}
        body={wt('input.replaceDesignBody')}
        callsModel
        onKeep={() => setReplaceDesignAsk(false)}
        onReplace={() => {
          setReplaceDesignAsk(false);
          regenerate();
        }}
      />

      <StageHeader tools={{ steps: phases, current: 'design' }} project={project}
        stage="design"
        view="switch"
        actions={
          design ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Regenerate only where it can succeed and would describe the code
                  under review: not with the stage off or keyless, and not from an
                  analysis of a previous source. Exports stay closed on a stale design. */}
              <CcButton
                variant="ghost"
                icon={<RefreshCw size={16} aria-hidden={true} />}
                busy={generating}
                disabled={!designAvailable || stale.sourceChanged || !isOwner || elsewhereSince !== null || !designWriteEnabled(writeGate)}
                aria-describedby={writeGate.kind === 'ready' ? undefined : 'design-regenerate-reason'}
                data-design-regenerate=""
                onClick={askRegenerate}
              >
                Regenerate
              </CcButton>
              <CcButton variant="ghost" icon={<Eye size={16} aria-hidden={true} />} disabled={designStale} data-design-export="view" onClick={() => exportToConfluence(true)}>
                View HTML
              </CcButton>
              <CcButton variant="ghost" icon={<Download size={16} aria-hidden={true} />} disabled={designStale} data-design-export="save" onClick={() => exportToConfluence(false)}>
                Export HTML
              </CcButton>
            </div>
          ) : null
        }
      >
        {lead}
      </StageHeader>

      {loadFailed ? (
        <div className="mb-12" data-design-load-failed="">
          <CcMessageStrip state="error" headline="Could not load the project." announce>
            This is usually a permissions or connectivity issue. Reload the page.
          </CcMessageStrip>
        </div>
      ) : (
        <div data-design-view={view} data-design-case={dcase} className="mb-12">
          {/* The bar names the answer as its first section (G12), so it stands above it, as the mock-up draws it. */}
          <PageAnchorBar
            anchors={anchors}
            label={PAGE_ANCHOR_LABELS.design}
            name="design-anchor"
            plural="design-anchors"
          />

          <AnswerCard
            id="design-answer"
            question={card.question}
            chips={card.chips}
            answer={card.answer}
            condition={card.condition}
            action={card.action}
            actionNote={card.actionNote}
            moreActions={card.moreActions}
            facets={card.facets}
          />

          {guardRail}

          {/* ---------------- Business ---------------- */}
          {view === 'business' && dcase !== 'keep' ? (
            <DesignSection
              id="design-board"
              title={dcase === 'retire' ? 'Every step' : dcase === 'standard' ? 'Step by step' : board.marked ? 'Before and after' : 'Today’s process'}
              lead={
                dcase === 'retire'
                  ? `All ${board.steps} stop with the program.`
                  : dcase === 'standard'
                    ? 'Today’s steps, as Analyze reads them. Which of them the standard covers is the workshop’s question.'
                    : board.marked
                      ? `${plural(board.steps, 'step', 'steps')} of today’s process, in Analyze’s ${plural(phaseCount, 'phase', 'phases')}.`
                      : 'As Analyze reads it. Nothing is marked until the business questions are answered.'
              }
            >
              {around.state === 'reading' ? (
                <DesignCard>
                  <CcSkeleton shape="text" label="today’s steps" count={4} />
                </DesignCard>
              ) : around.state === 'failed' ? (
                <DesignCard>
                  <p className="m-0 cc-text-body text-cc-ink-muted">Today’s steps could not be read from the signed source.</p>
                </DesignCard>
              ) : (
                <DesignTargetBoardView board={board} mode={dcase === 'retire' ? 'stop' : dcase === 'standard' ? 'today' : 'target'} />
              )}
            </DesignSection>
          ) : null}

          {/* ---------------- IT ---------------- */}
          {view === 'it' && (dcase === 'none' || dcase === 'rebuild') ? (
            <div id="design-canvas" className="mt-6 scroll-mt-32">
              <DesignCanvasStage
                layout="it"
                evidence={designEvidence}
                model={canvasModel}
                targetLine={targetLine}
                targetKpi={targetKpi}
                confidence={typeof project?.recommendationConfidence === 'number' ? project.recommendationConfidence : null}
                storedRoute={storedRoute}
                confirmed={
                  signOffCurrent
                    ? {
                        label: architectureOptionLabel(project?.targetArchitecture) ?? String(project?.targetArchitecture ?? ''),
                        by: project?.approvedBy ?? null,
                        at: project?.architectSignOffAt ? String(project.architectSignOffAt) : null,
                      }
                    : null
                }
                stale={designStale || stale.signOff}
                hasDocument={Boolean(design)}
                canSignOff={designStructured}
                signOffPanel={null}
                locked={project?.approvedByArchitect === true}
                reader={Boolean(project) && !isOwner}
                onRegenerate={askRegenerate}
                regenerateDisabled={!designAvailable || stale.sourceChanged || !isOwner || elsewhereSince !== null}
                regenerating={generating}
                legacyCode={project?.legacyCode || ''}
                sections={docSections}
                document={structuredDocument}
                documentFallback={itDocumentFallback}
                documentNotice={
                  writingState || designErrorStrip ? (
                    <div className="flex flex-col gap-3">
                      {writingState}
                      {designErrorStrip}
                    </div>
                  ) : null
                }
                routingRationale={
                  caps.hasRoutingEvidence ? (
                    <SectionBoundary name="Routing Rationale">
                      <RoutingRationale
                        extensibilityRoute={project?.extensibilityRoute}
                        cleanCoreScore={project?.cleanCoreScore}
                        s4Deployment={project?.s4Deployment}
                        findings={findings}
                        // The SAP reference row names the signed-off target, else the
                        // recommendation the card names (roadmap 3.0.9).
                        targetArchitecture={
                          signOffCurrent && isTargetArchitecture(project?.targetArchitecture)
                            ? project.targetArchitecture
                            : recommendation
                        }
                      />
                    </SectionBoundary>
                  ) : null
                }
              />
            </div>
          ) : null}

          {view === 'it' && dcase === 'retire' ? (
            <>
              <DesignSection id="design-dependencies" title="What the analysis read" lead="Before the switch-off, each of these needs an owner.">
                <DesignDependencies read={designDependencies(findingRows).read} />
              </DesignSection>
              <DesignSection id="design-not-read" title="Not read" lead="Not determined, never “none”: check these in the system.">
                <DesignNotRead rows={designDependencies(findingRows).notRead} />
              </DesignSection>
            </>
          ) : null}

          {view === 'it' && dcase !== 'retire' ? (
            <DesignSection
              id="design-objects"
              title={dcase === 'keep' ? 'What blocks clean core' : dcase === 'standard' ? 'Candidates per object' : 'Objects and Level'}
              lead="Every object the code uses. Level and successor from the SAP catalog, never guessed."
            >
              <DesignObjectTable
                caption="Objects and their Level"
                rows={dcase === 'keep' ? objects.rows.filter((r) => r.level === 'D' || r.level === 'C') : objects.rows}
              />
            </DesignSection>
          ) : null}

          {view === 'it' && (dcase === 'none' || dcase === 'rebuild') ? (
            <div id="design-requirements" className="mt-6 scroll-mt-32">
              {/* DSAG guideline review B2: classic concepts ABAP Cloud replaces, read from the source; not evidence. */}
              {project?.legacyCode && conceptSuccessorsOf(project.legacyCode).length > 0 ? (
                <div className="mb-6">
                  <ConceptSuccessors source={project.legacyCode} place="design" />
                </div>
              ) : null}
              <RequirementsEntryCard
                href={`/project/${encodeURIComponent(projectId as string)}/design/requirements`}
                state={specCardState}
                reader={Boolean(project) && !isOwner}
                blocked={signedSource ? null : requirementsMissing}
                waitFor={generatingSince !== null ? 'The solution design is being written. The requirements workspace opens once it is done, so the run is not cut off.' : null}
              />
            </div>
          ) : null}

          {/* ---------------- Management ---------------- */}

          {/* ---------------- the business questions (mounted in every view) ---------------- */}
          <div hidden={!questionsShown} className={questionsShown ? undefined : 'hidden'}>
            <DesignSection
              id="design-questions"
              title={dcase === 'keep' ? 'Questions that stay' : openQ ? 'Questions for you' : 'Your answers'}
              lead={
                !answersReady
                  ? 'Reading the questions from the code.'
                  : dcase === 'keep'
                    ? 'Answering them may be a reason to decide again.'
                    : `${answeredQ} of ${totalQ} answered${openQ ? '. The ones that change the target come first.' : '. Change any of them; the design then says it needs rewriting.'}`
              }
            >
              {questionsPanel}
              {view === 'business' && dcase !== 'keep' ? <div className="mt-4">{writeBlock}</div> : null}
            </DesignSection>
          </div>

          {view === 'business' && (dcase === 'none' || dcase === 'rebuild') ? (
            <DesignSection id="design-next" title="What happens next">
              <DesignCard>
                <p className="m-0 cc-text-body text-cc-ink">
                  {design ? 'The design is written from your answers. ' : 'Once the answers are in, the design is written from them (two model calls, not counted against your analysis runs). '}
                  The target was recorded with the decision on the Decide page, and Transformation builds the code from the technical
                  design, which is in the{' '}
                  <Link href={viewHref('it')} className="font-semibold text-cc-information underline-offset-2 hover:underline">
                    IT view
                  </Link>
                  .
                </p>
              </DesignCard>
            </DesignSection>
          ) : null}
        </div>
      )}

      <StageFooter />
    </StageFrame>
  );
}

/** Whether a stored design is the structured kind that carries the sign-off panel. */
function designIsStructured(design: string | null | undefined): boolean {
  if (!design) return false;
  const t = design.trim();
  if (!(t.startsWith('{') || (t.includes('{') && t.includes('}')))) return false;
  try {
    return Boolean(cleanAndParseJSON(design));
  } catch {
    return false;
  }
}
