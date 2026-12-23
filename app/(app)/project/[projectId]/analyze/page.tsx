'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { scanCodeContent } from '@/lib/staged-code-scan';
import { loadSapNameLists } from '@/lib/sap-identifiers';
import { pinRunOwnedFields } from '@/lib/model-owned-fields';
import { personalDataHintKey, scanForPersonalDataHints } from '@/lib/personal-data-hints';
import { isUnchangedShippedExample } from '@/lib/shipped-example-fingerprint';
import { declarationOperandSentence, invalidDeclarationOperands, looksLikeAbap } from '@/lib/abap-input-check';
import { routeWasOverridden } from '@/lib/route-override';
import { runProjectCommand } from '@/lib/project-command-client';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc, updateDoc, deleteField } from 'firebase/firestore';
import { getDb, handleFirestoreError, OperationType, getAuth } from '@/lib/firebase';
import { UploadCloud, CheckCircle2, ArrowRight, ArrowLeft, RefreshCw, Info, Shield, Cloud, BookOpenText, FilePlus2, Activity, ListChecks, FileText } from 'lucide-react';
import clsx from 'clsx';
import CcButton from '@/components/cc/Button';
import CcMessageStrip from '@/components/cc/MessageStrip';
import CcToast from '@/components/cc/Toast';
import { CcTag } from '@/components/cc/Tag';
import { sourceSizeLimit, wt } from '@/lib/workspace-messages';
import { ANALYSED_SOURCE_MAX_BYTES } from '@/lib/source-limit';
import CcDialog from '@/components/cc/Dialog';
import FamilyChip from '@/components/family/FamilyChip';
import CcDisclosure from '@/components/cc/Disclosure';
import CcField from '@/components/cc/Field';
import CcCheckbox from '@/components/cc/Checkbox';
import { renderMarkdownSafe } from '@/lib/sanitize-html';
import { callGeminiWithReceipt } from '@/lib/gemini';
import type { ModelReceipt } from '@/lib/model-receipt';
import { loadProjectAndHydrate } from '@/lib/project-loader';
import type { Project, AnalysisData, CodeInventoryItem, DataCouplingEntry } from '@/lib/types';
import { readModelGaps } from '@/lib/model-gaps';
import { useModelAvailability } from '@/hooks/useModelAvailability';
import { useStartRunInFlight } from '@/hooks/useStartRun';
import { absenceFromError, modelAbsenceReason, type ModelAbsence } from '@/lib/model-stages';
import CollapsibleAccordion from '@/components/CollapsibleAccordion';
import { extractCodeInventory, extractDataCoupling, computeComplexityScore, computeCriticalityScore } from '@/lib/abap/code-assessment';
import { buildAnalysisPrompt } from '@/lib/analysis-prompt';
/**
 * The deterministic half of the initial worklist. It used to be a function in
 * this file; roadmap 1.8 moved it to `lib/analysis-run.ts`, where the workspace
 * list report reaches it too. A second copy would let a run started from a table
 * row produce a different worklist from one started here, which is the sort of
 * difference nobody would look for.
 */
// Read from its own module, which `lib/analysis-run.ts` re-exports: the run
// module imports the evidence engine and with it the SAP catalog, and this page
// loads the engine only when it has a source.
import { findingsWorklist } from '@/lib/findings-worklist';
import { PASTED_SOURCE_NAME, sourceFileName } from '@/lib/source-file-name';
import { readStoredAnalysis, withoutUnapprovedMoney } from '@/lib/money-honesty';
import AnchoredNarrative from '@/components/analyze/AnchoredNarrative';
import { SapIdentifierChecks } from '@/components/SapIdentifierCheck';
import { routeDrivers, routeExtensibility } from '@/lib/abap/extensibility-router';
import { signedRecommendationOf, signedRouteReport } from '@/lib/signed-route-report';
import { buildClassModel } from '@/lib/abap/class-model-resolver';
import { APP_VERSION } from '@/lib/version';
import { engineVersionOfProject } from '@/lib/run-engine-version';
import { useCustomerTexts } from '@/hooks/useCustomerTexts';
import type { ClassModel, SupportFinding } from '@/lib/abap/class-model';
import { detectFindings, summarize } from '@/lib/abap/findings-detector';
import type { SourceFile } from '@/lib/abap/findings-detector';

import AbcdClassificationPanel from '@/components/analyze/AbcdClassificationPanel';
import AssessmentProfileSummary from '@/components/analyze/AssessmentProfileSummary';
import AssessmentTargetFields from '@/components/analyze/AssessmentTargetFields';
import { catalogLookupTargetOf, declaredTargetOf, repositoryObjectsOf, type AssessmentTarget } from '@/lib/assessment-target';
import ComplianceReviewHints from '@/components/ComplianceReviewHints';
import ReviewTasks, { reviewTasksTitle } from '@/components/ReviewTasks';
import { deriveReviewTasks } from '@/lib/abap/review-tasks';
import ExtensibilityDecisionMatrix from '@/components/analyze/ExtensibilityDecisionMatrix';
import { keyUserStepsOf } from '@/lib/key-user-route';
import CoverageVerdict from '@/components/analyze/CoverageVerdict';
import ConstructFindings from '@/components/analyze/ConstructFindings';
import UnassessedConstructs from '@/components/analyze/UnassessedConstructs';
import MissingDependencyPrompt from '@/components/analyze/MissingDependencyPrompt';
import PreAnalysisPreview from '@/components/analyze/PreAnalysisPreview';
import EvidenceSweep from '@/components/analyze/EvidenceSweep';
import UsageUpload from '@/components/analyze/UsageUpload';
import { UsageRiskMatrixFor } from '@/components/analyze/UsageRiskMatrix';
import AtcUpload from '@/components/analyze/AtcUpload';
import AtcFindingsPanel from '@/components/analyze/AtcFindingsPanel';
import SectionBoundary from '@/components/SectionBoundary';
import NotGenerated from '@/components/NotGenerated';
import TrustBeforeUpload from '@/components/TrustBeforeUpload';
import PersonalDataHints from '@/components/PersonalDataHints';
import { getRunCapabilities } from '@/lib/run-capabilities';
import type { UsageReport as UsageReportType } from '@/lib/abap/usage-model';
import type { AtcReport as AtcReportType } from '@/lib/abap/atc-model';

import StageHeader from '@/components/StageHeader';
import { markAnalysisRead } from '@/lib/analysis-read';
import StageFrame from '@/components/StageFrame';
import StageFooter from '@/components/StageFooter';
import { coverageCaveat } from '@/lib/abap/coverage';
import AnalysisAnswer from '@/components/analyze/AnalysisAnswer';
import ProgramInShort from '@/components/workspace/ProgramInShort';
import { programSummaryFactsOf } from '@/lib/program-summary-facts';
import { businessInShort, programSummary } from '@/lib/program-summary-text';
import { authorClaimOf, purposeProposalOf } from '@/lib/program-summary-check';

/**
 * The engine's facts about what the program is for, or null when they cannot be read — the prompt then goes without
 * them. `engineVersion`: the engine of the run being made.
 */
function programFactsOrNull(code: string, engineVersion: string | null) {
  try {
    return programSummaryFactsOf(code, { engineVersion });
  } catch {
    return null;
  }
}
import { openSourceLine } from '@/components/analyze/EvidenceFindingsTable';
import AnalyzeIt from '@/components/analyze/AnalyzeIt';
import PublicCloudFitPanel from '@/components/workspace/PublicCloudFitPanel';
import { RecordGaps } from '@/components/workspace/OpenQuestions';
import { recordGaps } from '@/lib/legacy-project';
import { countFindings, groupEvidenceFindings } from '@/components/analyze/analysis-answer';
import RouteCard from '@/components/analyze/RouteCard';
import StaleNotice from '@/components/StaleNotice';
import { BTP, SIDE_BY_SIDE_ROUTE, sapNamesForDisplay } from '@/lib/sap-naming';
import { recommendationOfRoute } from '@/lib/project-commands';
import { profileCoverage } from '@/lib/assessment-profile';
import { recordedProfileOf } from '@/lib/assessment-target';
import { formatTextDate } from '@/lib/format';
import CleanCoreScoreDialog from '@/components/analyze/CleanCoreScoreDialog';
import { FoldedPart } from '@/components/analyze/FoldedSection';
import type { NotDeterminedSummary, OpenItem } from '@/components/analyze/NotDeterminedSide';
import ExportMenu from '@/components/requirements/ExportMenu';
import { useAbcdCatalogLookup } from '@/hooks/useAbcdCatalogLookup';
// The engine's evidence comes from the server, computed with the catalog
// snapshot the signed run reads; neither the engine nor a catalog is
// downloaded by this page (owner decision 30.09.2026).
import { EVIDENCE_UNREAD, previewRunEvidence, useProjectEvidence } from '@/hooks/useProjectEvidence';
import { gradeKey, type CloudReadinessGrade } from '@/lib/abap/abcd-classification';
import { accessUseOfKind, findingRows, levelFacetCounts, processStepBands, SEVERITY_ORDER } from '@/lib/findings-view';
import { scoreBreakdown } from '@/lib/clean-core-score';
import { scoreRuleFor, signedEngineVersionOf } from '@/lib/score-rule';
import { readProcess } from '@/lib/first-look';
import { catalogForReader } from '@/lib/messages/demo';
import type { EvidenceFinding } from '@/lib/abap/evidence-model';
import { workflowSteps } from '@/lib/workflow-steps';
import { PRODUCT_GEMINI_MODEL } from '@/lib/constants';
import { takeOwnCodeHandoff } from '@/lib/own-code-handoff';
import { countSourceLines } from '@/lib/source-lines';
import AnalyzeBusiness from '@/components/analyze/AnalyzeBusiness';
import AnalyzeManagement from '@/components/analyze/AnalyzeManagement';
import { redesignHref } from '@/lib/redesign';
import { analysisHandoverHref } from '@/lib/analysis-handover-href';
import { createDraftHolder } from '@/lib/process-map-draft';
import { stageViewOf, useLocationSearch } from '@/lib/location-search';
import AnalyzeOpening from '@/components/analyze/AnalyzeOpening';
import AnalyzeGuide from '@/components/analyze/AnalyzeGuide';
import { beginAnalyzeGuide, localStore, useAnalyzeGuide } from '@/hooks/useAnalyzeGuide';
import { ANALYZE_OPENING_ASK_EVENT, guideFollowsOpening, isFreshStart, markOpened, openedBefore, openingEntry, type PageReadiness } from '@/lib/analyze-opening';

/**
 * Analyze — one route, three views (`?view=`; plan
 * `docs/design/analyze-business-first-plan.md` §4.1, AB-2; ADR-109).
 *
 * **Business** (the default, and where a project opens): the map is the page —
 * `components/analyze/AnalyzeBusiness.tsx`. A project without source has no
 * map yet, so it gets the upload and start path below (P4).
 *
 * **Management** is a page of its own (AB-10, ADR-143):
 * `components/analyze/AnalyzeManagement.tsx` — the decision read-only, and
 * Re-design as the one way on.
 *
 * **IT** is one page, code first (AB-9, ADR-140): `AnalyzeScorePage` reads the
 * project, the signed run's evidence and the score, and renders
 * `components/analyze/AnalyzeIt.tsx` in the family frame. Since 3.5.0 every
 * view is the project's entry: the workspace page redirects here (AB-11,
 * `lib/workspace-redirect.ts`).
 *
 * The view is read from the address in the browser (`useLocationSearch`), as
 * the stage header's view switch writes it, so a switch changes the page in
 * place. Until the browser has answered, nothing is chosen: a server render
 * has no query, and choosing Business there would start Business's reads for
 * a reader who asked for IT.
 */
export default function AnalyzePage() {
  const { projectId } = useParams();
  // Subscribed to the router too, so a `router.push` to this route with a new query (a run that finished in IT
  // and goes on to `?first=1`) renders again; the view switch writes the address without the router.
  useSearchParams();
  const search = useLocationSearch();
  /**
   * The map's unsaved drawing, held here because Analyze, Business is not: a
   * switch to IT or Management unmounts it, and would otherwise discard the
   * drawing unasked (held by the workspace shell until 3.1.0, AB-2).
   */
  const [processDraft] = useState(createDraftHolder);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  /*
   * The opening screen (ADR-146): on the first open of a project in this browser — not on a deep link, not on a
   * later open — and right after a start (`?first=1`), over Analyze, Business; Help plays it again from any view.
   * Recorded as shown when it starts, so a reload does not play it twice. Decided once per project and page load.
   */
  const [opening, setOpening] = useState<{ fresh: boolean } | null>(null);
  const [openingProject, setOpeningProject] = useState<Project | null>(null);
  // What the Business view behind the opening still prepares (owner, 14.12.2026): the opening waits for it and says so.
  const [pageReadiness, setPageReadiness] = useState<PageReadiness | null>(null);
  useEffect(() => {
    if (typeof projectId !== 'string' || !projectId) return;
    const { search: s, hash } = window.location;
    if (openingEntry({ search: s, hash, opened: openedBefore(localStore(), projectId) }) !== 'play') return;
    markOpened(localStore(), projectId);
    setOpening({ fresh: isFreshStart(s) });
  }, [projectId]);
  useEffect(() => {
    const ask = () => setOpening({ fresh: false });
    window.addEventListener(ANALYZE_OPENING_ASK_EVENT, ask);
    return () => window.removeEventListener(ANALYZE_OPENING_ASK_EVENT, ask);
  }, []);
  // Asked for from Help in IT or Management, the opening reads the project itself: Business is not there to tell it.
  useEffect(() => {
    if (!opening || openingProject || typeof projectId !== 'string') return undefined;
    if (stageViewOf(window.location.search) === 'business') return undefined;
    let cancelled = false;
    loadProjectAndHydrate(projectId).then(
      (loaded) => {
        if (!cancelled) setOpeningProject(loaded);
      },
      () => {
        if (!cancelled) setOpening(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [opening, openingProject, projectId]);
  // However it ended — Skip, Esc, "Open the analysis" or by itself — it lands on the same page.
  const onOpeningDone = useCallback(
    () => {
      setOpening(null);
      if (typeof projectId !== 'string') return;
      // The guide follows on the first project opened in this browser; Help brings it back later.
      if (!guideFollowsOpening(localStore())) return;
      beginAnalyzeGuide(projectId);
      // The focus goes to the guide's first stop once it is drawn (a few frames: the view comes back first).
      let frames = 0;
      const land = () => {
        const title = document.querySelector<HTMLElement>('[data-analyze-guide-title]');
        if (title) title.focus({ preventScroll: true });
        else if ((frames += 1) < 60) window.requestAnimationFrame(land);
      };
      window.requestAnimationFrame(land);
    },
    [projectId],
  );

  if (!mounted) {
    return (
      <div className="h-[60vh] flex flex-col items-center justify-center" role="status">
        <p className="cc-text-body text-cc-ink-muted">Loading project data...</p>
      </div>
    );
  }
  const view = stageViewOf(search);
  // A working address of today's page — a re-run it asks for (`?reason=no-run`, `?reason=legacy-run`) or an import it
  // opens (`?add=usage|atc`) — keeps opening that page, whichever view it names.
  const params = new URLSearchParams(search);
  const working = params.has('reason') || params.has('add');
  if (view === 'business' && !working && typeof projectId === 'string') {
    const first = params.get('first') === '1';
    return (
      <BehindOpening opening={opening} project={openingProject} onDone={onOpeningDone} readiness={pageReadiness}>
        <AnalyzeBusiness
          key={projectId}
          projectId={projectId}
          first={first}
          draftHolder={processDraft}
          fallback={<AnalyzeScorePage />}
          onProject={setOpeningProject}
          onReadiness={setPageReadiness}
        />
      </BehindOpening>
    );
  }
  if (view === 'management' && !working && typeof projectId === 'string') {
    return (
      <BehindOpening opening={opening} project={openingProject} onDone={onOpeningDone}>
        <AnalyzeManagement key={projectId} projectId={projectId} fallback={<AnalyzeScorePage />} />
      </BehindOpening>
    );
  }
  return (
    <BehindOpening opening={opening} project={openingProject} onDone={onOpeningDone}>
      <AnalyzeScorePage />
    </BehindOpening>
  );
}

/** A project the opening can play: it has source to read. Without it Analyze shows the upload path, and no opening. */
function hasSource(project: Project): boolean {
  return typeof project.legacyCode === 'string' && project.legacyCode.trim().length > 0;
}

/**
 * The view, and the opening screen in its place while it plays (ADR-146). The view stays mounted and laid out at the
 * page's width the whole time — the start run it signs goes on, the map is fitted — but takes no room, is inert and
 * hidden from assistive technology; the opening stands in the page's flow, under the shell bar, covering nothing.
 * When it ends the view is simply there, exactly as Skip promises.
 */
function BehindOpening({
  opening,
  project,
  onDone,
  readiness = null,
  children,
}: {
  opening: { fresh: boolean } | null;
  project: Project | null;
  onDone: () => void;
  /** What the view behind still prepares; the opening waits for it (Business only — IT and Management report none). */
  readiness?: PageReadiness | null;
  children: React.ReactNode;
}) {
  const covered = opening !== null && (project === null || hasSource(project));
  return (
    <>
      {covered ? <AnalyzeOpening project={project} fresh={opening.fresh} onDone={onDone} readiness={readiness} /> : null}
      <div
        data-analyze-behind-opening={covered ? 'covered' : 'open'}
        className={covered ? 'h-0 overflow-hidden' : 'contents'}
        inert={covered}
        aria-hidden={covered || undefined}
      >
        {children}
      </div>
    </>
  );
}

/**
 * The frame of Analyze's IT page (AB-9): the project, its signed run's evidence, the score and the route are read here;
 * the page itself is `AnalyzeIt`. A project without a run gets the upload and start path; a working address
 * (`?reason=`, `?add=`) opens here whatever view it names.
 */
function AnalyzeScorePage() {
  const { projectId } = useParams();
  const searchParams = useSearchParams();
  // The guide's second stop (ADR-146) stands on the signed report, between the title and the answer.
  const guide = useAnalyzeGuide(typeof projectId === 'string' ? projectId : null);
  const [project, setProject] = useState<Project | null>(null);
  const [legacyCode, setLegacyCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  // Help Mode removed — Ask AI chatbot replaces this functionality
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState(0);
  const [targetDeployment, setTargetDeployment] = useState<'public' | 'private' | null>(null);
  // Roadmap 7.10 - what the owner declares about the target, sent with the run.
  const [assessmentTarget, setAssessmentTarget] = useState<AssessmentTarget>({ release: '', components: [], languageVersions: [] });
  const [showConceptQuestion, setShowConceptQuestion] = useState(false);
  const [modalSelection, setModalSelection] = useState<'public' | 'private' | null>(null);
  // Only the stored project says it is the example; a query parameter granted
  // the example's exemptions to any project.
  const isFromExample = !!project?.fromExample || project?.isExample;
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState(PASTED_SOURCE_NAME);
  const [usageReport, setUsageReport] = useState<UsageReportType | null>(null);
  // Roadmap 7.5: the check tasks this source leaves open - a window too
  // short, an include not read, a call target computed at run time. Derived
  // here, in the browser, from the same source the evidence engine reads;
  // the panel only paints. lib/abap/review-tasks.ts imports no catalog.
  const reviewTasks = useMemo(
    () => deriveReviewTasks(project?.legacyCode || legacyCode || '', { usage: (usageReport || project?.usageReport) ?? undefined }),
    [project?.legacyCode, legacyCode, usageReport, project?.usageReport],
  );
  // Declarations SAP would not activate as written (a LENGTH or DECIMALS that is no number and no constant the
  // source defines): said with their lines, never repaired.
  const declarationProblems = useMemo(() => invalidDeclarationOperands(project?.legacyCode || legacyCode || ''), [project?.legacyCode, legacyCode]);
  // Roadmap 7.1: ATC-Import — kept as its own state and its own type, never
  // merged into `usageReport` or the engine's evidence findings.
  const [atcReport, setAtcReport] = useState<AtcReportType | null>(null);
  /**
   * Which set of personal-data hints the reader has said they looked at, held
   * as the hints' own key rather than as a boolean. Edit the source and the key
   * changes, so a tick made for the old text stops counting for the new one
   * without anything having to clear it (`lib/personal-data-hints.ts`).
   */
  const [personalDataAckFor, setPersonalDataAckFor] = useState('');
  /**
   * Roadmap 1.2 — whether a model may write the narrative for this account, and
   * whether a key exists at all. The stage does not depend on the answer to run:
   * it decides what the screen says before the click and, afterwards, why the
   * narrative section is not there.
   */
  const modelAvailability = useModelAvailability();
  /**
   * The start run of Analyze, Business (`useStartRun`) may still be with the
   * server when the reader switches to IT or Management: Start stays closed
   * while it is, and the project is read again once it ends, so a second run
   * is never offered for the same source.
   */
  const startInFlight = useStartRunInFlight(typeof projectId === 'string' ? projectId : '');
  /** Set by the run just completed. `null` on a fresh page — see `narrativeAbsence`. */
  const [lastNarrativeAbsence, setLastNarrativeAbsence] = useState<ModelAbsence>(null);

  useEffect(() => {
    // Only the newest read may land: the read started before a start run ends
    // can answer after the one started when it ended, and would put the
    // pre-run project back over the signed result.
    let current = true;
    const fetchProject = async () => {
      try {
        const hydratedProject = await loadProjectAndHydrate(projectId as string);
        if (!current) return;
        if (hydratedProject) {
          setProject(hydratedProject);
          // The workspace says "Your analysis is ready" until this browser has
          // opened Analyze with a result on it (ADR-090): a signed run, not a
          // staged source. Browser only — nothing is written to the project.
          if (hydratedProject.activeRunId?.trim()) markAnalysisRead(projectId as string);
          setLegacyCode(hydratedProject.legacyCode || '');
          // The file the source came from: the name the last run signed, or
          // the example's own file. Without it a re-run, and every run of an
          // example, was signed as the placeholder (lib/source-file-name.ts).
          setUploadedFileName(sourceFileName(hydratedProject) ?? PASTED_SOURCE_NAME);
          if (hydratedProject.s4Deployment) {
            setTargetDeployment(hydratedProject.s4Deployment as 'public' | 'private');
          }
          // Roadmap 7.10 - the declaration the last run was made under.
          setAssessmentTarget(declaredTargetOf(hydratedProject));
          if (hydratedProject.fromExample || hydratedProject.isExample) {
            setAcceptedTerms(true);
          }
          // Arriving from "Start analysis" on the own-code page (mockup 2.8
          // s11): the reader has read the pledge there and ticked the lines
          // that look like personal data for exactly this source, so neither
          // is asked twice. The key only counts if it is the key of the text
          // loaded here. What the run still needs — the target operating
          // model — is asked in the dialog that starts it. Module memory only
          // (lib/own-code-handoff.ts): a reload asks as before.
          const handoff = takeOwnCodeHandoff(projectId as string);
          if (handoff) {
            openWorkspaceAfterRunRef.current = true;
            setAcceptedTerms(true);
            if (handoff.personalDataKey) setPersonalDataAckFor(handoff.personalDataKey);
            if (!hydratedProject.activeRunId && hydratedProject.legacyCode) {
              setModalSelection((hydratedProject.s4Deployment as 'public' | 'private' | undefined) ?? null);
              setShowConceptQuestion(true);
            }
          }
          // v1.22: restore persisted usage report
          if (hydratedProject.usageReport) {
            setUsageReport(hydratedProject.usageReport);
          }
          // Roadmap 7.1: restore persisted ATC import
          if (hydratedProject.atcReport) {
            setAtcReport(hydratedProject.atcReport);
          }
        }
      } catch (error) {
        if (current) handleFirestoreError(error, OperationType.GET, `projects/${projectId}`);
      } finally {
        if (current) setLoading(false);
      }
    };
    fetchProject();
    return () => {
      current = false;
    };
  }, [projectId, searchParams, startInFlight]);

  const [loadingMessage, setLoadingMessage] = useState('');
  const [error, setError] = useState('');
  const [sweepActive, setSweepActive] = useState(false);
  const [sweepFindings, setSweepFindings] = useState<import('@/lib/abap/evidence-model').EvidenceFinding[]>([]);
  const [sweepCode, setSweepCode] = useState('');
  const geminiResultRef = useRef<{ text: string; evidenceReport: any; computedRouteReport: any; codeToAnalyze: string } | null>(null);
  const sweepCompleteRef = useRef(false);
  /**
   * Set for a project's first run — an example or own code started here, or
   * handed over by the own-code page. Such a project then continues in the
   * workspace with the first look, never on this tool (owner decisions
   * 01.10.2026 and 02.10.2026: "an example always opens the workspace with the
   * first look first, not Analyze"). A re-run stays here. Lives as long as the
   * page; a reload ends it.
   */
  const openWorkspaceAfterRunRef = useRef(false);

  // Prose is not code. The keyword list below was already here and already
  // right; what followed it — `|| code.trim().length > 0` — made it decorative,
  // so any non-empty text was accepted, sent to the model, charged against the
  // quota and signed into a run as ABAP.
  // The list is the deterministic engine's own vocabulary of
  // top-level constructs; one of them has to appear.
  const isLegacyCode = (code: string) => looksLikeAbap(code);

  const scanForMaliciousCode = (content: string, fileName: string): string | null => {
    if (!fileName.endsWith('.abap') && !fileName.endsWith('.txt')) {
      return 'Security Block: Unauthorized file type. Only standard ABAP source (.abap) or plain text (.txt) files are permitted.';
    }
    return scanCodeContent(content);
  };

  /** The limit the upload area has always advertised. */
  // The server's limit (`lib/source-limit.ts`), said in the one wording of Q5: a larger file is refused here, not
  // after it was staged.
  const MAX_UPLOAD_BYTES = ANALYSED_SOURCE_MAX_BYTES;

  /**
   * Which file selection is the latest. A slow read of an earlier file used to
   * finish after a later one and stage itself last, so the run analysed and
   * signed the file the user had already replaced.
   * Only the newest selection may stage.
   */
  const fileSelectionRef = useRef(0);

  /**
   * A rejected replacement leaves nothing staged. Keeping the previous source
   * after "that file was refused" let Start Analysis sign a file the user had
   * just tried to replace.
   */
  const rejectFile = (message: string) => {
    setError(message);
    setLegacyCode('');
    setUploadedFileName(PASTED_SOURCE_NAME);
  };

  const handleFile = (file: File) => {
    setError('');
    const selection = ++fileSelectionRef.current;
    
    // Scan file metadata first
    if (!file.name.endsWith('.abap') && !file.name.endsWith('.txt')) {
        rejectFile('Only ABAP source as a .abap or .txt file can be added here.');
        return;
    }

    // "Max 1MB" was written on the screen and checked nowhere: the browser read
    // the whole file into memory, rendered it into the textarea and the scanner,
    // and tried to put it in a model request.
    if (file.size > MAX_UPLOAD_BYTES) {
        rejectFile(`That file is ${Math.ceil(file.size / 1024).toLocaleString('en')} KB. One analysis reads ${sourceSizeLimit(MAX_UPLOAD_BYTES)}: analyze one program at a time, or paste the part you want assessed.`);
        return;
    }

    // The replacement is being read: what was staged before it is no longer the
    // user's choice, so it leaves now and not only when the read succeeds —
    // otherwise Start Analysis, enabled by the old source, signs the file the
    // user just replaced.
    setLegacyCode('');
    setUploadedFileName(PASTED_SOURCE_NAME);
    const reader = new FileReader();
    reader.onerror = () => {
      if (selection !== fileSelectionRef.current) return;
      rejectFile('That file could not be read. Choose it again, or paste the source instead.');
    };
    reader.onload = (event) => {
      // A later selection has been made since this read started: it wins.
      if (selection !== fileSelectionRef.current) return;
      const content = event.target?.result as string;
      
      // Perform automated malicious payload scan
      const scanResult = scanForMaliciousCode(content, file.name);
      if (scanResult) {
        rejectFile(scanResult);
        return;
      }

      if (!isLegacyCode(content)) {
          rejectFile('The file does not appear to contain valid legacy code.');
          return;
      }
      setLegacyCode(content);
      setUploadedFileName(file.name);
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };


  /**
   * The deployment is an argument, not a closure read.
   *
   * The dialog used to do `setTargetDeployment(modalSelection)` and call this
   * function in the same handler. A state setter does not change the value this
   * closure already captured, so the run below used whatever the *previous*
   * render held: `null` the first time anybody analyses (the dialog is how the
   * deployment gets set at all), and the old edition when somebody opens the
   * dialog again and switches. Everything downstream took it — the evidence
   * scan, the extensibility routing, the prompt, and `s4Deployment` on the
   * signed run — while the screen re-rendered with the new choice. That is a
   * result that does not belong to the run that attests it, which is the one
   * thing this product may not do.
   */
  const handleAnalyze = async (
    codeToAnalyze: string = legacyCode,
    deployment: 'public' | 'private' | null = targetDeployment,
  ) => {
    setError('');
    // A project's first run continues in the workspace, with the first look.
    const firstRunOfProject = !project?.activeRunId;
    // The scan runs here, on exactly the text that is about to leave the
    // browser. The upload path scanned the file, and the screen scanned what
    // was staged — but the textarea can be edited after both, and this is the
    // only place that sees the final string.
    const scanBlock = scanCodeContent(codeToAnalyze);
    if (scanBlock) {
        setError(`Security Block: ${scanBlock} Remove the flagged content before analyzing.`);
        return;
    }
    if (!isLegacyCode(codeToAnalyze)) {
        setError('That does not look like ABAP. Paste or upload ABAP source — a report, class, method, form, function module or include.');
        return;
    }
    // The same preconditions the start button and the dialog ask for, held
    // here as well so that no caller of this function starts a run without
    // them: a target deployment, accepted Terms, and — for anything but an
    // unchanged shipped example — the tick on the lines the hint panel shows for exactly this
    // text.
    const hintKeyForThisText = isUnchangedShippedExample(codeToAnalyze) ? '' : personalDataHintKey(scanForPersonalDataHints(codeToAnalyze));
    if (!deployment || !acceptedTerms || (hintKeyForThisText !== '' && hintKeyForThisText !== personalDataAckFor)) {
        setError('Select a target deployment, accept the Terms & Conditions and tick the box under any highlighted lines before starting the analysis.');
        return;
    }
    setLoading(true);
    setLoadingMessage('Initializing evidence scanner...');
    sweepCompleteRef.current = false;
    geminiResultRef.current = null;

    try {
      // 1. Gather deterministic evidence and perform extensibility routing. The
      //    evidence is computed on the server with the inputs the run route
      //    reads for this same request — the edition, the declared release and
      //    so the catalog snapshot, the file name — so the prompt, the sweep
      //    and the report below are about what the run then signs.
      const evidenceReport = await previewRunEvidence(projectId as string, {
        source: codeToAnalyze,
        fileName: uploadedFileName,
        deployment,
        targetProfile: assessmentTarget,
      });
      // A new run: scored by this engine's rule, as the server will score it.
      const computedRouteReport = routeExtensibility(evidenceReport, deployment || 'private', APP_VERSION);

      // 2. Start Evidence Sweep animation
      setSweepCode(codeToAnalyze);
      setSweepFindings(evidenceReport.findings);
      setSweepActive(true);
      // Every stage message from here on is said when the thing it names has
      // happened or is starting — never on a timer (DESIGN.md §5.4, D.10b).
      // Findings as the page counts them below — one per pattern and object.
      const findingCount = findingRows(evidenceReport.findings).length;
      setLoadingMessage(`Evidence scan complete — ${findingCount} ${findingCount === 1 ? 'finding' : 'findings'}.`);

      // Owner 12.10.2026: the model phrases the purpose from what the engine read (roadmap 3.0.11, "In short").
  const programFacts = programFactsOrNull(codeToAnalyze, APP_VERSION);
  const prompt = buildAnalysisPrompt({ targetDeployment: deployment, evidenceReport, routeReport: computedRouteReport, code: codeToAnalyze, programFacts });

      // 3. The narrative, if this account has a model for this stage.
      //
      // Roadmap 1.2 — the zero-LLM path. This line used to be an unguarded
      // `await`, so an account with no Gemini key (no community key on the
      // server, none of its own) got a 503 here, fell into the catch at the
      // bottom and ended with an error message and **no run at all** — no
      // evidence, no signature, nothing to carry to the next stage, although
      // every finding on this page is computed above without a model. The model
      // call is now one section of the analysis that can be absent, not the
      // analysis itself: whatever happens here, the run below is created and
      // signed over the deterministic evidence.
      let responseText = '';
      // The proxy's own record that the call happened, carried to
      // `/api/runs/create` so the signed run may name the model it observed
      // rather than the one this page would have guessed
      // (`lib/model-receipt.ts`). Losing it costs the run nothing but the
      // attestation.
      let modelReceipt: ModelReceipt | null = null;
      let narrativeAbsence: ModelAbsence = null;
      if (!modelAvailability.enabled('analyze')) {
        narrativeAbsence = modelAvailability.keyAvailable ? 'stage-off' : 'no-key';
        setLoadingMessage('Evidence scanner only — no narrative for this run.');
      } else {
        setLoadingMessage('Waiting for the model narrative...');
        try {
          const generated = await callGeminiWithReceipt(prompt, PRODUCT_GEMINI_MODEL, true, 'analyze');
          responseText = generated.text;
          modelReceipt = generated.receipt;
        } catch (modelErr) {
          // The reason comes from the code the proxy sends, not from its prose.
          narrativeAbsence = absenceFromError(modelErr);
          responseText = '';
        }
      }
      setLastNarrativeAbsence(narrativeAbsence);

      let recommendedRoute = computedRouteReport.recommendedRoute;
      let cleanCoreScore = computedRouteReport.cleanCoreScore;
      let normalizedAnalysis = responseText;
      let initialWorklist: any[] = [];
      try {
        if (!responseText) {
          // No narrative to parse. The same fallback the catch below uses
          // builds the worklist from the findings alone.
          throw new Error('no narrative was generated');
        }
        let cleaned = responseText.replace(/^```json\n?/gm, '').replace(/^```\n?/gm, '').trim();
        const parsed = JSON.parse(cleaned);
        const obj = Array.isArray(parsed) ? parsed[0] : parsed;
        if (obj && typeof obj === 'object') {
          // The deterministic figures belong to the run, not to the model. The
          // model is asked for the same fields and sometimes answers with its
          // own numbers; stored alongside the signed ones they became a second,
          // unsigned truth that the screen and the Confluence export were happy
          // to print. They are
          // dropped here, once, before anything is stored, and the routing
          // block carries the router's values (`lib/model-owned-fields.ts`).
          pinRunOwnedFields(obj, computedRouteReport);
          // The router's checkpoints and track comparison, as
          // /api/runs/create stores them on the run. Kept from the model, a
          // partially shaped comparison reached the decision matrix and the
          // Confluence export of this session and broke them.
          const routing = obj.extensibilityRouting as Record<string, unknown>;
          routing.decisionTreeCheckpoints = computedRouteReport.checkpoints;
          routing.comparativeAnalysis = computedRouteReport.comparativeAnalysis;
          normalizedAnalysis = JSON.stringify(obj);
          
          // A single object is one gap; any other shape is said on the Gaps
          // Backlog tab, not dropped in silence (`lib/model-gaps.ts`).
          const gapsList = readModelGaps(obj.gaps).gaps;

          initialWorklist = [
            ...findingsWorklist(evidenceReport.findings, uploadedFileName || 'main.abap'),
            ...gapsList.map((g, idx) => ({
              id: `gap-${idx}`,
              title: g.title,
              category: 'Functional Gap',
              severity: g.severity,
              location: 'S/4HANA Configuration',
              recommendation: g.rationale,
              strategy: g.strategy,
              status: 'open',
              effort: g.complexity
            }))
          ];
        }
      } catch (e) {
        // A narrative that arrived and could not be read is a defect worth a
        // log line; a run that deliberately has none is not.
        if (responseText) console.error('Failed to parse analysis JSON for routing', e);
        initialWorklist = findingsWorklist(evidenceReport.findings, uploadedFileName || 'main.abap');
      }

      const inventory = extractCodeInventory(codeToAnalyze);
      const coupling = extractDataCoupling(codeToAnalyze, APP_VERSION);
      const complexityScore = computeComplexityScore(codeToAnalyze);
      const criticalityScore = computeCriticalityScore(codeToAnalyze);

      try {
        const encoder = new TextEncoder();
        const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(codeToAnalyze));
        const hashHex = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');

        const detectObjectType = (code: string): string => {
          if (/^\s*CLASS\s+/im.test(code)) return 'Class';
          if (/^\s*INTERFACE\s+/im.test(code)) return 'Interface';
          if (/^\s*FUNCTION\s+/im.test(code)) return 'Function Module';
          if (/^\s*REPORT\s+/im.test(code)) return 'Report';
          if (/^\s*FORM\s+/im.test(code)) return 'Form Routine';
          return 'ABAP Source';
        };

        setLoadingMessage('Signing the run...');
        const idToken = await getAuth().currentUser?.getIdToken();
        const response = await fetch('/api/runs/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            projectId,
            legacyCode: codeToAnalyze,
            s4Deployment: deployment,
            // Roadmap 7.10 - the declared half of the target profile. The server
            // adds the catalog snapshot and the rule version and signs the whole.
            targetProfile: assessmentTarget,
            // The model's text as the proxy returned it, byte for byte. The
            // receipt is issued over exactly that, so anything rewritten here
            // would make an honest run fail the origin check; the route performs
            // the same normalisation server-side before it signs. The copy this
            // page keeps for the screen (`normalizedAnalysis`) is unaffected.
            analysis: responseText,
            ...(modelReceipt ? { modelReceipt } : {}),
            extensibilityRoute: recommendedRoute,
            cleanCoreScore,
            complexityScore,
            criticalityScore,
            worklist: initialWorklist,
            codeInventory: inventory,
            dataCoupling: coupling,
            evidenceReport: JSON.parse(JSON.stringify(evidenceReport)),
            originalRecommendation: recommendationOfRoute(computedRouteReport),
            recommendationConfidence: computedRouteReport.confidenceScore,
            recommendationJustification: computedRouteReport.rationale,
            uploadedFileName,
            // No `modelCard` here any more. It was a client-supplied claim about
            // which model had run, and the route has not read it since 1.2;
            // leaving it on the wire only invited someone to start trusting it
            // again. What the run records now comes from the receipt.
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to record analysis run.');
        }

        const runResult = await response.json();
        const activeRunId = runResult.runId;

        // v2.3: no client-side charging. /api/runs/create reserved the unit
        // atomically (idempotent per source fingerprint) before signing the run.

        setProject((prev: Project | null) =>
          prev 
            ? { 
                ...prev, 
                activeRunId,
                legacyCode: codeToAnalyze,
                analysis: normalizedAnalysis, 
                extensibilityRoute: recommendedRoute, 
                s4Deployment: deployment, 
                cleanCoreScore,
                // The rule the score above was computed with, so the breakdown
                // and the route card recompute it with the same one until the
                // page reloads the run's own `analyzerVersion`.
                analyzerVersion: APP_VERSION,
                charged: true,
                transformationBypass: true,
                worklist: initialWorklist,
                codeInventory: inventory,
                dataCoupling: coupling,
                complexityScore,
                criticalityScore,
                originalRecommendation: recommendationOfRoute(computedRouteReport),
                recommendationConfidence: computedRouteReport.confidenceScore,
                recommendationJustification: computedRouteReport.rationale,
                evidenceReport,
              } 
            : null
        );
        // A first run (an example, own code): on to the workspace with the
        // first look. Only once the run is signed — a failed run stays here
        // with its error.
        if (openWorkspaceAfterRunRef.current || firstRunOfProject) {
          // On to the project's entry, Analyze in the Business view, with the first look (plan AB-2).
          router.push(`/project/${projectId}/analyze?first=1`);
        } else {
          // The result stands on this page now, so it has been read here (ADR-090).
          // A first run goes on to the workspace unread — that is where the hint is.
          markAnalysisRead(projectId as string);
        }
      } catch (error) {
        console.error('Error during analysis persistence:', error);
        throw error;
      }
    } catch (err: unknown) {
      console.error('Analysis Error:', err);
      const errMessage = err instanceof Error ? err.message : String(err);
      // Always said on the screen. A message carrying JSON used to be rethrown
      // from this click handler instead: an unhandled rejection, the spinner
      // gone and no word about why.
      // The structured detail stays in the console above.
      const shown = errMessage && !errMessage.includes('{') ? errMessage : 'the service reported an error';
      setError(`Failed to analyze the code: ${shown}. Please try again.`);
    } finally {
      setSweepActive(false);
      setLoading(false);
      setLoadingMessage('');
    }
  };

  /**
   * The Confluence page is a document that leaves the application; it is built
   * in `lib/analysis-export.ts` (block D, D.28), which escapes the stored values
   * it writes (tests/export-escaping-guard.spec.ts) and takes its look from
   * `lib/export-style.ts`. The page asks for the file and
   * saves it.
   */
  /** The toast after a finished download (UX-161, DESIGN.md §2.6). */
  const [exportToast, setExportToast] = useState<string | null>(null);
  const closeExportToast = useCallback(() => setExportToast(null), []);

  const exportToConfluence = async () => {
    if (!project?.analysis) return;
    // Loaded on the click: the export recomputes the evidence, so it imports
    // the engine and the SAP catalog with it.
    const { buildAnalysisExportHtml, analysisExportFileName } = await import('@/lib/analysis-export');
    // SAP's synced name lists, so the export's identifier marks read them too (3.0.12).
    await loadSapNameLists();
    const htmlContent = buildAnalysisExportHtml({ project, routeReport, legacyCode, uploadedFileName, targetDeployment });
    if (htmlContent === null) return;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const fileSaver = await import('file-saver');
    const save = fileSaver.saveAs || fileSaver.default?.saveAs || fileSaver.default;
    const exportFileName = analysisExportFileName(project.name);
    save(blob, exportFileName);
    // Said once the file is handed to the browser: which file, and that it was
    // only downloaded — nothing was sent to Confluence (UX-161). The browser
    // gives no signal that the file was saved, so the toast says what is known:
    // it was asked to save it.
    setExportToast(`Your browser was asked to save ${exportFileName}. The file goes to your device only; nothing was sent to Confluence.`);
    
    // The export is no longer written back into the project document.
    //
    // Every export used to add `exports.analysis_confluence_<Date.now()>` with
    // the whole HTML and delete nothing, inside a document Firestore caps at
    // 1 MiB. Past that cap *every* write to the project fails and the project
    // is finished.
    //
    // And the blob was never reachable anyway. `exports` has exactly one
    // reader, the deliverables tree on the dashboard
    // (`app/(app)/dashboard/page.tsx`, `dynamicExports`), and it reads each
    // value as `{ title, content, type }`. What these two stages stored was a
    // bare HTML string, so the row it produced was titled
    // `analysis_confluence_1758…` and its View and Download buttons were handed
    // `undefined`. The file itself has already gone to the browser above, and
    // the HTML is regenerated from `project.analysis` on the next click.
    //
    // "Keep the newest N" was the other option and bounds the wrong quantity:
    // one analysis report is easily hundreds of kilobytes, so a small N still
    // reaches the cap.
    //
    // The same write clears what earlier versions left behind — a project
    // already carrying those blobs is not rescued by merely adding no more. No
    // new key is introduced: this still only touches `exports`, which
    // `firestore.rules` already allows a client to write.
    const staleExports = Object.keys(project.exports || {}).filter((key) =>
      key.startsWith('analysis_confluence_'),
    );
    if (staleExports.length > 0) {
      const docRef = doc(getDb(), 'projects', projectId as string);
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

  // Re-derive static findings from the stored legacy code for the Evidence tab
  const { findings, findingsSummary, missingDeps } = useMemo(() => {
    if (!legacyCode) return { findings: [] as SupportFinding[], findingsSummary: null, missingDeps: [] as import('@/lib/abap/class-model').MissingDependency[] };
    const abapSources = [{ file: uploadedFileName || 'main.abap', content: legacyCode }];
    const realModel = buildClassModel(abapSources);
    const detected = detectFindings(realModel, abapSources);
    const summary = summarize(detected, realModel);
    return { findings: detected, findingsSummary: summary, missingDeps: realModel.missing };
  }, [legacyCode, uploadedFileName]);

  // The evidence findings (with snippets, targetOptions, sapReplacement) for the
  // report, read from the server: computed from the stored source with the
  // file name the run signed and the catalog snapshot of the project's target
  // profile — the run's own inputs. Computing it here with the default catalog
  // showed a Private Edition project findings its run never signed.
  // The whole report is kept, not just the findings. `coverage` is what the
  // detectors did not judge, and dropping it here is how an empty finding list
  // came to look like a clean program.
  // Only the report of a run reads it: the upload form shows none.
  const hasStoredResults = !!(project?.analysis || project?.activeRunId);
  const projectEvidence = useProjectEvidence(
    projectId as string,
    hasStoredResults && Boolean(project?.legacyCode),
    project?.activeRunId ?? '',
  );
  const evidenceFailed = projectEvidence.state === 'failed' ? projectEvidence.reason : null;
  const evidenceReport = projectEvidence.state === 'ready' ? projectEvidence.value.evidence : null;
  const evidenceSourceSha = projectEvidence.state === 'ready' ? projectEvidence.value.sourceSha256 : null;

  const evidenceFindings = useMemo(() => evidenceReport?.findings ?? [], [evidenceReport]);

  // ── The object page's figures (proposal A, owner decision 01.10.2026) ──
  //
  // The clean core level of each finding, looked up through the same route the
  // A–D panel asks (`/api/abcd-classify`), for the use the finding's kind names
  // — a read of VBAK is C, a write D. Not part of the signed run; the screen
  // says so where it draws them.
  const evidenceRows = useMemo(() => findingRows(evidenceFindings), [evidenceFindings]);
  const levelObjects = useMemo(
    () =>
      evidenceRows
        .filter((r) => r.finding.objectName)
        .map((r) => ({ name: r.finding.objectName!.trim().toUpperCase(), use: accessUseOfKind(r.finding.kind) })),
    [evidenceRows],
  );
  // The run's engine decides the level rule (3.5.8, `ENGINE_READS_358_FROM`): a run keeps its own engine's levels.
  const levelLookup = useAbcdCatalogLookup(levelObjects, project ? catalogLookupTargetOf(project) : null, engineVersionOfProject(project));
  const levelOf = useMemo(
    () => (f: EvidenceFinding): CloudReadinessGrade | null => {
      if (!f.objectName || levelLookup.status !== 'ready') return null;
      return levelLookup.grades[gradeKey(f.objectName.trim().toUpperCase(), accessUseOfKind(f.kind))]?.grade ?? 'Unknown';
    },
    [levelLookup],
  );
  // Statements and findings without an object are counted as such, not as
  // Unknown (owner, 11.10.2026) — the same reasons the list's cells give.
  const levelFacet = useMemo(
    () => ({ status: levelLookup.status, ...levelFacetCounts(evidenceRows, levelOf) }),
    [evidenceRows, levelOf, levelLookup.status],
  );

  // The process steps behind the program map: the routines the entry block
  // calls, read off the skeleton the Business view draws.
  const processSteps = useMemo(() => {
    if (!legacyCode) return [];
    try {
      return processStepBands(readProcess(legacyCode).skeleton, legacyCode);
    } catch {
      return [];
    }
  }, [legacyCode]);

  // What the program is for, in short — the same summary the Business view
  // opens with, before the score (owner, 12.10.2026: the business texts about
  // what a Z program does must get clearly better, Analyze included).
  const summaryEngine = engineVersionOfProject(project);
  // 3.1.0 (H5b): the project's customer texts — a line of "In short" that says one is marked.
  const customerTexts = useCustomerTexts(typeof projectId === 'string' ? projectId : null);
  const inShort = useMemo(() => {
    if (!legacyCode) return null;
    try {
      const facts = programSummaryFactsOf(legacyCode, { engineVersion: summaryEngine, customerTexts });
      const summary = programSummary(facts);
      return { lines: businessInShort(summary, { codes: false }), level: summary.level, proposal: purposeProposalOf(project?.analysis, facts), authorClaim: authorClaimOf(facts) };
    } catch {
      return null;
    }
  }, [legacyCode, project?.analysis, summaryEngine, customerTexts]);
  const programInShort = inShort ? (
    <div className="rounded-cc-card border border-cc-line bg-cc-surface px-4 py-3">
      <ProgramInShort lines={inShort.lines} level={inShort.level} proposal={inShort.proposal} authorClaim={inShort.authorClaim} headingLevel={2} id="analyze-in-short-title" />
    </div>
  ) : null;

  // What the engine did not assess, by kind, with the line each kind begins at.
  const notAssessedItems = useMemo(
    () => (evidenceReport?.coverage?.gaps ?? []).map((g) => ({ label: g.label, count: g.count, firstLine: g.firstLine })),
    [evidenceReport],
  );

  // The score's deductions, recomputed from the findings on this page with the
  // router's own table; shown only beside a score they add up to.
  // The rule is the signed run's: its deployment and engine version, so a run
  // signed before 3.0.9 is explained by the rule it was scored by.
  const scoreRule = scoreRuleFor(project?.s4Deployment === 'public' ? 'public' : 'private', signedEngineVersionOf(project));
  // The kinds the breakdown counts as not assessed — the coverage report's gaps, when it is incomplete.
  const scoreGaps = useMemo(
    () => (evidenceReport?.coverage && !evidenceReport.coverage.complete ? notAssessedItems : []),
    [evidenceReport, notAssessedItems],
  );
  const scoreParts = useMemo(
    () =>
      evidenceReport
        ? scoreBreakdown(
            evidenceReport.findings,
            evidenceReport.coverage && !evidenceReport.coverage.complete ? evidenceReport.coverage.gaps.length : 0,
            scoreRule,
          )
        : null,
    [evidenceReport, scoreRule],
  );

  // ── The Clean Core Score, as signed ──
  //
  // This used to be a second, different number. `liveCleanCoreScore` recomputed
  // it in the browser as 60 % construct coverage + 30 % a "standard fit bonus"
  // read out of the Gemini narrative with /high|medium|low/ and defaulted to 80
  // when nothing matched + 10 % the stored value. A model answering "High" moved
  // the customer-facing gauge above what the immutable Run and the audit pack can
  // prove — under the label the whole trust chain rests on.
  //
  // What is shown now is what `/api/runs/create` signed: the deterministic
  // router's score, computed from the evidence before any AI ran. `routeReport`
  // carries it during the run itself, the project document afterwards. When
  // neither is there yet, nothing is shown — a score is a measurement, and the
  // absence of one is not an 80.
  // The scan verdict for whatever is currently staged, however it got there.
  // The banner below used to hang on `legacyCode` existing, which is true for
  // pasted code that nothing ever looked at.
  const stagedScanBlock = useMemo(
    () => (legacyCode ? scanCodeContent(legacyCode) : null),
    [legacyCode],
  );

  /**
   * The lines of the staged source that look as though they may hold personal
   * data — a hint before the text leaves the browser, never a verdict about it
   * (`lib/personal-data-hints.ts`).
   *
   * Read off `legacyCode` for the same reason the payload scan above is: the
   * textarea can be edited after the file was dropped, and this is the value
   * that is about to be sent. A starter example is ours, not the reader's, so
   * there is nothing of theirs to notice in it and it is left alone — the same
   * condition the Terms checkbox below already uses.
   */
  // Roadmap 7.10 - the repository objects the staged source defines, the ones a
  // language version is declared for.
  const stagedObjects = useMemo(() => repositoryObjectsOf(extractCodeInventory(legacyCode || '')), [legacyCode]);

  const personalDataHints = useMemo(
    () =>
      legacyCode && !isUnchangedShippedExample(legacyCode) ? scanForPersonalDataHints(legacyCode) : [],
    [legacyCode],
  );
  const personalDataKey = personalDataHintKey(personalDataHints);
  const personalDataAcknowledged = personalDataKey !== '' && personalDataAckFor === personalDataKey;
  /** Something to look at, and nobody has said they looked. */
  const personalDataPending = personalDataHints.length > 0 && !personalDataAcknowledged;
  /** Ticked once for other lines than the ones now shown: the tick is gone, and the box says why. */
  const personalDataAckStale = personalDataHints.length > 0 && personalDataAckFor !== '' && personalDataAckFor !== personalDataKey;

  /**
   * Why "Start Analysis" is closed, or null when it is open. Shown under the
   * button and tied to it with `aria-describedby` (UX-013, UX-134, UX-165).
   */
  const startBlockedReason: string | null = startInFlight
    ? 'The analysis is running. It was started in the Business view; this page shows its result once it is signed.'
    : stagedScanBlock
    ? `Security Block: ${stagedScanBlock} Remove the flagged content before analyzing.`
    : !targetDeployment
      ? 'Select a target operating model (SAP S/4HANA Cloud Public Edition or SAP Cloud ERP Private) above to start.'
      : !acceptedTerms
        ? 'Accept the Terms & Conditions in the Security section above to start.'
        : personalDataPending
          ? 'Some lines in this source look as though they may hold personal data. Read them, then tick the box to say you have checked them and want to upload this anyway.'
          : null;

  /**
   * The route's confidence as the run signed it (`recommendationConfidence`) —
   * never the number in the model's JSON.
   * A run just made here puts its figures on `project` itself.
   */
  const signedRouteConfidence: number | null =
    typeof project?.recommendationConfidence === 'number' ? project.recommendationConfidence : null;

  const signedCleanCoreScore: number | null =
    typeof project?.cleanCoreScore === 'number'
      ? project.cleanCoreScore
      : null;

  /**
   * The hero's deductions add up to the signed score (ADR-093). Only then does
   * Findings by kind carry its Points column — the same deductions per kind —
   * and the side card name the points the places not assessed cost.
   */
  const scoreAddsUp = scoreParts !== null && signedCleanCoreScore !== null && scoreParts.score === signedCleanCoreScore;
  const pointsOfKind = useMemo(
    () => (scoreAddsUp && scoreParts ? (kind: string) => scoreParts.lines.find((l) => l.kind === kind)?.points ?? 0 : undefined),
    [scoreAddsUp, scoreParts],
  );
  const notDeterminedSummary: NotDeterminedSummary = {
    places: scoreGaps.reduce((n, g) => n + (g.count > 0 ? g.count : 0), 0),
    kinds: scoreGaps.length,
    points: scoreAddsUp && scoreParts ? scoreParts.unassessedPoints : null,
  };

  /**
   * The router's report for the signed run's evidence (audit M-1, 10.10.2026).
   *
   * It used to be state set only by a run made in this page session, so the
   * route's drivers and assumptions and the usage × risk matrix were gone on
   * every reload. It is recomputed from the evidence the server read for the
   * signed run, with the run's deployment — and used only when it arrives at
   * the route and the score that run signed, the same "adds up" rule as the
   * score's deductions — and only for the evidence of the source the run
   * signed. Otherwise it is `'differs'`, said in the route card, and nothing
   * is drawn from it. The rule is `lib/signed-route-report.ts`, where a spec
   * exercises it (tests/signed-route-report.spec.ts).
   */
  const routeReport = useMemo(
    () => signedRouteReport({ evidenceReport, evidenceSourceSha, project, signedCleanCoreScore }),
    [evidenceReport, evidenceSourceSha, project, signedCleanCoreScore],
  );
  /** What the route card draws from it: drivers and assumptions, said as not shown, or nothing to say. */
  const routeDerived = useMemo(() => {
    if (!evidenceReport) return null;
    if (!routeReport) return 'differs' as const;
    const deployment = project?.s4Deployment === 'public' ? 'public' : 'private';
    return {
      drivers: routeDrivers(evidenceReport, deployment, signedEngineVersionOf(project)),
      assumptions: routeReport.assumptions,
      // From engine 3.0.17: what the owner stated in the source, when it set the route.
      stated: routeReport.statedRequirements ?? null,
    };
  }, [evidenceReport, routeReport, project]);

  /**
   * Why this run has no narrative — roadmap 1.2.
   *
   * The run just finished knows it exactly (`lastNarrativeAbsence`). A page
   * opened later does not, and must not invent one: it says the reason that is
   * true *now* — the stage is switched off, or there is no key — and otherwise
   * the plain "nothing has been generated yet", which is the only honest answer
   * when the past is not recorded. Nothing about the reason is stored on the
   * run, because a reason the client supplied has no business inside a
   * signature.
   */
  const narrativeAbsence: ModelAbsence = useMemo(() => {
    if (!project?.activeRunId || project?.analysis) return null;
    if (lastNarrativeAbsence) return lastNarrativeAbsence;
    if (!modelAvailability.known) return null;
    if (!modelAvailability.keyAvailable) return 'no-key';
    if (!modelAvailability.stages.analyze) return 'stage-off';
    return null;
  }, [
    project?.activeRunId,
    project?.analysis,
    lastNarrativeAbsence,
    modelAvailability.known,
    modelAvailability.keyAvailable,
    modelAvailability.stages,
  ]);
  /**
   * On a page opened later the reason above is the state *now*, not the reason
   * the run has none, which is not recorded. Said in so many words, so the
   * present state does not read as the past cause.
   */
  const narrativeAbsenceWhy: string | undefined =
    narrativeAbsence && !lastNarrativeAbsence
      ? `Why this run has none was not recorded. Right now: ${modelAbsenceReason(narrativeAbsence, 'analyze')}`
      : undefined;

  // ── The results, answer first (ADR-029, §2.11, mockup s8/s4) ──
  //
  // The page used to open its results with a report card titled as a report,
  // four tabs and a ring that read "62% Compliance". What a reader needs first
  // is the answer: one sentence and four figures, then the findings, the route,
  // the worklist — and everything else one action deeper, folded with a count,
  // never removed. All that "could not be determined" is gathered in one place
  // with its reason, instead of a paragraph wherever it happened to arise.
  // There is no route switch on this page any more (10.10.2026): it wrote
  // `extensibilityRoute` from the browser with no reason, generation no longer
  // followed it, and the program decision is made in the Management view.
  // Which optional import is open in its dialog — usage data or ATC results.
  // `?add=usage` / `?add=atc` opens it at once: the workspace's open questions
  // link here as their one button for "add usage data" / "add ATC results"
  // (ADR-081).
  // The project's open questions (ADR-081), in their one line beside what
  // this analysis could not settle; the list stands in the workspace.
  const phases = workflowSteps(project);
  const analyzePhase = phases.find((p) => p.key === 'analyze');
  /*
   * The source or an input changed after the signed run (register L-05, audit
   * M-8): every figure of the report is about what that run read, so the page
   * says so — with the stepper's own sentence (`lib/workflow-steps.ts`) and the
   * one way on — at the top of the answer (ADR-093). A new run starts with the
   * target profile's *Change target*, under Technical detail (AB-11).
   */
  const staleNotice =
    analyzePhase?.state === 'stale' ? (
      <StaleNotice
        title={analyzePhase.badge === 'Inputs changed' ? 'The inputs changed since the signed run' : 'The source changed since the signed run'}
        reasons={[analyzePhase.detail]}
        action={
          typeof projectId === 'string' ? (
            <a href={`/project/${encodeURIComponent(projectId)}/analyze?view=it#it-target-profile`} className="font-semibold text-cc-ink underline underline-offset-2">
              Run it again under Technical detail
            </a>
          ) : null
        }
      />
    ) : null;
  const [importDialog, setImportDialog] = useState<'usage' | 'atc' | null>(() => {
    const asked = searchParams.get('add');
    return asked === 'usage' || asked === 'atc' ? asked : null;
  });
  const findingCounts = useMemo(() => countFindings(groupEvidenceFindings(evidenceFindings)), [evidenceFindings]);
  const sourceLines = countSourceLines(legacyCode ?? '');

  /**
   * The score hero's figures (ADR-093), the same in every kind of report. The
   * signed score itself is passed beside them, by name, where the hero is drawn.
   * What the status line said — evidence, run, target, successors — is the
   * hero's provenance (run, engine, target) and a column of Findings by kind.
   */
  const heroProps = () => {
    const catalogRaw = project?.auditMetadata?.modelCard?.catalogVersion;
    const catalog = catalogRaw ? catalogForReader(catalogRaw) : null;
    const runId = typeof project?.activeRunId === 'string' ? project.activeRunId.trim() : '';
    const pid = typeof projectId === 'string' ? encodeURIComponent(projectId) : null;
    return {
      breakdown: scoreParts,
      findings: evidenceFindings,
      notAssessed: scoreGaps,
      edition: project?.s4Deployment === 'public' || project?.s4Deployment === 'private' ? project.s4Deployment : null,
      engineVersion: signedEngineVersionOf(project),
      onExplainScore: () => setShowScoreModal(true),
      provenance: {
        // Signed when and as which run, leading to the signed run under Technical detail (AB-11).
        run: runId
          ? { id: runId, when: formatTextDate(project?.auditMetadata?.modelCard?.analysisTimestamp), href: '#it-trust' }
          : null,
        engine: project?.auditMetadata?.modelCard?.engineVersion ?? signedEngineVersionOf(project),
        rules: recordedProfileOf(project)?.ruleVersion ?? null,
        fileName: sourceFileName(project),
        lines: sourceLines || null,
        // A catalog version the reader form cannot shorten keeps its base name only — never a hash on screen.
        catalog: catalog && catalog.includes('@') ? catalog.split(' + ')[0] : catalog,
        target: targetStatusValue(project),
      },
      severities: SEVERITY_ORDER.map((key) => ({ key, count: evidenceRows.filter((r) => r.finding.severity === key).length })),
      findingCount: findingCounts.total,
      levels: levelFacet,
      decideHref,
      questionsHref: pid ? '#not-determined' : null,
      // A new run starts with the target profile's *Change target*, under Technical detail (AB-11).
      rerunHref: pid ? '#it-target-profile' : null,
      onOpenLine: legacyCode && sourceLines > 0 ? openSourceLine : undefined,
      notice: staleNotice,
      // Roadmap 3.0.19: "Level A by construction" beside the score, where the engine read the whole program as key user.
      keyUserLevel: keyUserStepsOf(evidenceReport, project)?.levelByConstruction ?? null,
    };
  };

  /** What the engine could not settle in the source itself — the same three in both kinds of report. */
  const sourceOpenItems = (): OpenItem[] => {
    const items: OpenItem[] = [];
    if (evidenceReport && coverageCaveat(evidenceReport.coverage)) {
      items.push({
        key: 'coverage',
        title: 'Statements outside the engine’s checks',
        reason: 'Nobody has judged these statements either way — they are not defects, and not cleared either.',
        body: <UnassessedConstructs coverage={evidenceReport.coverage} />,
      });
    }
    if (missingDeps.length > 0) {
      items.push({
        key: 'missing-objects',
        title: `${missingDeps.length} ${missingDeps.length === 1 ? 'object' : 'objects'} the code refers to but were not supplied`,
        reason: 'Without their source the engine cannot resolve what this code inherits or calls through them.',
        body: <MissingDependencyPrompt missing={missingDeps} />,
      });
    }
    if (declarationProblems.length > 0) {
      items.push({
        key: 'invalid-declarations',
        title: `${declarationProblems.length} ${declarationProblems.length === 1 ? 'declaration' : 'declarations'} SAP would not activate as written`,
        reason: 'The analysis reads the source as written and repairs nothing; the original needs the fix before it activates.',
        body: (
          <ul className="m-0 pl-5 cc-text-cell text-cc-ink" data-invalid-declarations="">
            {declarationProblems.map((p) => (
              <li key={`${p.line}-${p.keyword}-${p.operand}`}>{declarationOperandSentence(p)}</li>
            ))}
          </ul>
        ),
      });
    }
    if (reviewTasks.counts.total > 0) {
      items.push({
        key: 'check-tasks',
        title: reviewTasksTitle(reviewTasks.counts.total),
        reason: 'Each one is a question, not a result: it names the line and the one step that would settle it.',
        body: <ReviewTasks result={reviewTasks} />,
      });
    }
    return items;
  };

  /**
   * The levels A–D per object and the review hints. The code inventory, its
   * modules and the data coupling are said once, in the IT view's "Objects &
   * dependencies" (ADR-086); since ADR-093 (owner decision Q4, 11.10.2026)
   * Analyze links there instead of drawing them a second time.
   */
  const renderInventory = () => {
    if (!project) return null;
    return (
      <>
        <p className="m-0 cc-text-cell text-cc-ink-muted" data-analyze-objects-link="">
          The objects the code calls, reads and writes, and the program&rsquo;s own parts, are on this page:{' '}
          <a href="#analyze-touch" className="font-semibold text-cc-ink underline underline-offset-2">
            What it touches in SAP
          </a>
          .
        </p>
        {/* Cloud Readiness Classification (A–D) */}
        <AssessmentProfileSummary project={project} />
        <AbcdClassificationPanel dataCoupling={project.dataCoupling || []} codeInventory={project.codeInventory || []} deployment={project.s4Deployment} release={project.assessmentProfile?.release} />
        {/* What those same tables may mean for a compliance review (roadmap
            7.7) — hints out of the table names, never a classification of
            anybody's data, and no model call. */}
        <ComplianceReviewHints dataCoupling={project.dataCoupling || []} />
        {/* With nothing open, the check tasks say so here, in their own words;
            with something open they are listed under "could not determine". */}
        {reviewTasks.counts.total === 0 && <ReviewTasks result={reviewTasks} />}
      </>
    );
  };

  /** The imports a reader made, compared with — never merged into — the engine's findings. */
  const renderImports = () => {
    const usage = usageReport || project?.usageReport;
    const atc = atcReport || project?.atcReport;
    const showUsage = !!usage && evidenceFindings.length > 0 && !!routeReport;
    if (!showUsage && !atc) return null;
    return (
      <FoldedPart title="Imported usage and ATC results" data-analysis-imports={(showUsage ? 1 : 0) + (atc ? 1 : 0)}>
        {/* v1.22: Usage × Evidence Risk Matrix */}
        {(usageReport || project?.usageReport) && evidenceFindings.length > 0 && routeReport && (
          <SectionBoundary name="Usage Risk Matrix">
            <UsageRiskMatrixFor
              usageReport={(usageReport || project!.usageReport)!}
              findings={evidenceFindings}
              route={routeReport}
              target={project ? catalogLookupTargetOf(project) : null}
              engineVersion={engineVersionOfProject(project)}
            />
          </SectionBoundary>
        )}
        {/* Roadmap 7.1: ATC-Import, compared with — never merged into — the
            engine's own evidence findings. */}
        {(atcReport || project?.atcReport) && (
          <SectionBoundary name="ATC Findings Panel">
            <AtcFindingsPanel
              atcReport={(atcReport || project!.atcReport)!}
              findings={evidenceFindings}
              // 3.0.21: the line comparison, in the source the findings count in.
              source={typeof project?.legacyCode === 'string' ? project.legacyCode : legacyCode}
              fileName={sourceFileName(project) ?? (uploadedFileName !== PASTED_SOURCE_NAME ? uploadedFileName : 'source')}
            />
          </SectionBoundary>
        )}
      </FoldedPart>
    );
  };

  /**
   * "Technical detail" — one section at the bottom, folded (owner decision
   * 02.10.2026): the language constructs the engine resolved, the levels A–D
   * per object with the compliance hints, and the imported usage and ATC
   * results. The complexity and criticality meters left it with ADR-093 (owner
   * decision Q3, 11.10.2026) — display only: both stay in the signed run, the
   * audit pack, Delivery and the stakeholder slides.
   */
  const renderTechnicalDetail = () => {
    return (
      <>
        <FoldedPart title="Language constructs the engine resolved" data-analysis-constructs={findings.length}>
          {/* Coverage verdict and the construct checklist, with its Confirm. */}
          <CoverageVerdict findings={findings} summary={findingsSummary} />
          <ConstructFindings findings={findings} />
        </FoldedPart>
        <FoldedPart title="Clean core levels A–D per object and compliance hints">
          <SectionBoundary name="Assessment & Value">
            <div className="space-y-8">{renderInventory()}</div>
          </SectionBoundary>
        </FoldedPart>
        {renderImports()}
      </>
    );
  };

  /** Re-design's decision step — where the program decision is made since ADR-143 (owner request 23.11.2026). */
  const decideHref = typeof projectId === 'string' ? redesignHref(projectId, 'decide') : '/dashboard';

  /** The two optional imports behind one "Add evidence" menu (ADR-093), in the answer card since ADR-140 (A11). */
  const addEvidenceMenu = legacyCode ? (
    <ExportMenu<'usage' | 'atc'>
      label="Add evidence"
      icon={<FilePlus2 size={16} aria-hidden={true} />}
      align="end"
      triggerAttrs={{ 'data-analyze-add-evidence': '' }}
      items={[
        {
          kind: 'usage',
          label: 'Usage data',
          hint: 'SCMON, UPL or ST03N exports, for usage-weighted risk',
          icon: <Activity size={16} aria-hidden={true} />,
          attrs: { 'data-analyze-add-usage': '', 'aria-label': 'Add usage data' },
        },
        {
          kind: 'atc',
          label: 'ATC results',
          hint: 'an ABAP Test Cockpit worklist, compared with the findings',
          icon: <ListChecks size={16} aria-hidden={true} />,
          attrs: { 'data-analyze-add-atc': '', 'aria-label': 'Add ATC results' },
        },
      ]}
      onExport={(kind) => setImportDialog(kind)}
    />
  ) : null;
  /**
   * The ways out, in the Export menu of ADR-078/082 — in the answer card and at the bar's end (ADR-140 A11): the
   * Confluence page where the run stored a narrative, and beside it the analysis handover (release 3.5.5), its own
   * sub-page of Analyze, for every signed run — so IT reaches it without scrolling.
   */
  const exportMenu = project?.analysis || project?.activeRunId ? (
    <ExportMenu<'html' | 'handover'>
      align="end"
      triggerAttrs={{ 'data-analyze-export-menu': '' }}
      items={[
        ...(project?.analysis
          ? [
              {
                kind: 'html' as const,
                label: 'Confluence',
                hint: 'a page to paste or upload',
                icon: <BookOpenText size={16} aria-hidden={true} />,
                attrs: { 'data-analyze-export-confluence': '', 'aria-label': 'Export Confluence' },
              },
            ]
          : []),
        ...(project?.activeRunId
          ? [
              {
                kind: 'handover' as const,
                label: 'Analysis report…',
                hint: 'a report to file or forward — Word, PDF, BPMN, tables',
                icon: <FileText size={16} aria-hidden={true} />,
                attrs: { 'data-analyze-export-handover': '', 'aria-label': 'Analysis report' },
              },
            ]
          : []),
      ]}
      onExport={(kind) => (kind === 'handover' ? router.push(analysisHandoverHref(projectId as string, 'it')) : void exportToConfluence())}
    />
  ) : null;

  /** One sentence of business context — the engine's "In short" (AB-9), the first line of the summary the Business view opens with. */
  const inShortSentence = inShort ? (
    <ProgramInShort lines={inShort.lines.slice(0, 1)} level={inShort.level} proposal={null} authorClaim={null} headingLevel={2} id="analyze-in-short-title" />
  ) : null;

  /** The IT page for both kinds of report (AB-9, `components/analyze/AnalyzeIt.tsx`). */
  const renderIt = ({
    route,
    routeChosenByReader,
    routeCard,
    openItems,
    summary,
  }: {
    route: string | null | undefined;
    routeChosenByReader: boolean;
    routeCard: React.ReactNode;
    openItems: OpenItem[];
    summary: React.ComponentProps<typeof AnalyzeIt>['summary'];
  }) =>
    project && typeof projectId === 'string' ? (
      <AnalyzeIt
        projectId={projectId}
        project={project}
        source={legacyCode}
        score={signedCleanCoreScore}
        route={route}
        routeChosenByReader={routeChosenByReader}
        hero={heroProps()}
        findings={evidenceFindings}
        sourceLines={sourceLines}
        levels={{ status: levelLookup.status, of: levelOf }}
        steps={processSteps}
        notAssessed={notAssessedItems}
        notes={evidenceReport?.notes ?? []}
        pointsOf={pointsOfKind}
        fileName={sourceFileName(project) ?? (uploadedFileName !== PASTED_SOURCE_NAME ? uploadedFileName : 'source')}
        routeCard={routeCard}
        openItems={openItems}
        notDeterminedSummary={notDeterminedSummary}
        summary={summary}
        technicalDetail={renderTechnicalDetail()}
        inShort={inShortSentence}
        addEvidence={addEvidenceMenu}
        exportMenu={exportMenu}
        missingObjects={missingDeps.length}
        // The findings the page already read, so the card asks the server once more only when that read failed.
        publicCloudFit={<PublicCloudFitPanel project={project} findings={evidenceReport ? evidenceFindings : undefined} />}
      />
    ) : null;


  const renderAnalysisContent = () => {
    if (!project?.analysis) {
      // Roadmap 1.2, acceptance V25-A12: *"'not generated' instead of empty"*.
      //
      // Before this, `return null` was the whole answer, and the screen fell
      // back to the upload form — a signed run existed, its evidence was in the
      // database, and the page invited the reader to start an analysis. What
      // follows is that run's evidence, with the one missing part named as
      // missing. Everything here is computed without a model.
      if (!project?.activeRunId) return null;
      const openItems: OpenItem[] = [
        ...sourceOpenItems(),
        // The business value assessment is on Economics since 02.10.2026, and
        // says there that this run has none.
        {
          key: 'strategy',
          title: 'Modernisation strategy',
          reason: 'The standardisation fit and the recommendation prose come from the narrative. The route on this page does not.',
          body: <NotGenerated what="Modernisation strategy" absence={narrativeAbsence} why={narrativeAbsenceWhy} stage="analyze" />,
        },
      ];
      const evidenceRoute = project.extensibilityRoute ?? null;
      const evidenceRecommended = signedRecommendationOf(project.originalRecommendation);
      const evidenceOverridden = routeWasOverridden(evidenceRecommended, evidenceRoute);
      const evidenceRationale = project.recommendationJustification ? sapNamesForDisplay(project.recommendationJustification) : null;
      return (
        <div data-evidence-only-report="">
          {renderIt({
            route: evidenceRoute,
            routeChosenByReader: evidenceOverridden,
            openItems,
            routeCard: (
              <RouteCard
                route={evidenceRoute}
                overridden={evidenceOverridden}
                recommended={evidenceRecommended}
                targetArtifact={routeReport?.targetArtifact ?? null}
                confidence={signedRouteConfidence}
                rationale={evidenceRationale}
                deployment={project.s4Deployment ?? null}
                derived={routeDerived}
                notRecorded={routeNotRecorded(evidenceOverridden, signedRouteConfidence, evidenceRationale)}
                decideHref={decideHref}
                openLine={legacyCode && sourceLines > 0 ? openSourceLine : undefined}
                stageOutput
              />
            ),
            // Where the model's summary would stand: folded, saying it is not there.
            summary: {
              onRecord: false,
              mode: 'not-generated',
              body: (
                <NotGenerated
                  what="Analysis narrative"
                  absence={narrativeAbsence}
                  why={narrativeAbsenceWhy}
                  stage="analyze"
                  hint="The findings, the route and the score on this page come from the evidence engine and are covered by this run's signature. The Level A–D grades are orientation from SAP's published classification and are not signed. Re-run the analysis once a model is available to add the narrative."
                />
              ),
            },
          })}
        </div>
      );
    }

    // The one reader of a stored analysis: every stored shape, amounts of money masked (lib/money-honesty.ts).
    // Not JSON → null, and the markdown fallback below masks its text the same way.
    const analysisData = readStoredAnalysis<AnalysisData>(project.analysis);

    /**
     * The stored route differs from the one that was recommended — an earlier
     * build had a switch that wrote it from the browser (removed 10.10.2026).
     * The recommendation's confidence and rationale describe the other route
     * and are labelled as such. Read from the analysis already parsed above:
     * this page has one reader of a stored analysis and a guard that counts
     * its call sites (money-honesty-guard).
     */
    const recommendedRoute = analysisData?.extensibilityRouting?.recommendedRoute;
    const routeIsOverridden = routeWasOverridden(recommendedRoute, project?.extensibilityRoute);

    if (analysisData) {
      // The business value assessment and the action plan are read on
      // Economics since 02.10.2026 (components/tco/BusinessValuePlan.tsx).
      const checkpoints = analysisData.extensibilityRouting?.decisionTreeCheckpoints;
      const comparative = analysisData.extensibilityRouting?.comparativeAnalysis;
      const shownRoute = project.extensibilityRoute || analysisData.extensibilityRouting?.recommendedRoute || null;
      const storedRationale = analysisData.extensibilityRouting?.rationale;
      const rationale = storedRationale ? sapNamesForDisplay(storedRationale) : null;

      // What the run did not record about its route is said in the route card,
      // as one muted line: it is about the run, not the code (audit §3.9).
      const openItems: OpenItem[] = [...sourceOpenItems()];

      return renderIt({
        route: shownRoute,
        routeChosenByReader: routeIsOverridden,
        openItems,
        routeCard: (
          /* The route, as the rules recommended it — or as an earlier build's switch stored it. */
          <RouteCard
            route={shownRoute}
            overridden={routeIsOverridden}
            recommended={recommendedRoute ?? null}
            targetArtifact={analysisData.extensibilityRouting?.targetArtifact ?? null}
            confidence={signedRouteConfidence}
            rationale={rationale}
            deployment={project.s4Deployment ?? null}
            derived={routeDerived}
            notRecorded={routeNotRecorded(routeIsOverridden, signedRouteConfidence, rationale)}
            decideHref={decideHref}
            openLine={legacyCode && sourceLines > 0 ? openSourceLine : undefined}
            stageOutput
            modelWords
          >
            {/* "Why this route" — the decision path, one action deeper (owner decision 02.10.2026). */}
            <div className="mt-3 border-t border-cc-line pt-1" data-route-why="">
              <CcDisclosure title="Why this route">
                <SectionBoundary name="Route decision path">
                  <div className="space-y-8">
                    <ExtensibilityDecisionMatrix
                      extensibilityRoute={shownRoute || SIDE_BY_SIDE_ROUTE}
                      decisionTreeCheckpoints={checkpoints}
                      comparativeAnalysis={comparative}
                    />
                  </div>
                </SectionBoundary>
              </CcDisclosure>
            </div>
          </RouteCard>
        ),
        // What the model wrote about this code — outside the signature by design, so folded and marked as a
        // proposal (owner decision 02.10.2026; plan P4: the model summary stops being a block of its own).
        summary: {
          onRecord: true,
          mode: 'model',
          aside: <FamilyChip value="proposed" />,
          body: (
            <div className="min-w-0">
              {analysisData.summary ? (
                <AnchoredNarrative
                  text={analysisData.summary}
                  findings={evidenceFindings}
                  totalLines={sourceLines}
                  code={legacyCode}
                  onOpenLine={legacyCode && sourceLines > 0 ? openSourceLine : undefined}
                />
              ) : (
                <p className="m-0 cc-text-cell text-cc-ink-muted">The narrative has no summary.</p>
              )}
              {/* SAP identifiers the model named anywhere in its analysis, each checked against SAP data this
                  product holds (external review F-03). */}
              <SapIdentifierChecks
                texts={[
                  analysisData.summary,
                  analysisData.asIsContext,
                  analysisData.recommendations?.keepCoreClean,
                  analysisData.recommendations?.decommissioning,
                  analysisData.recommendations?.cloudReadiness,
                ]}
                title="SAP identifiers named in the model's analysis"
              />
            </div>
          ),
        },
      });
    }

    // A project analysed before runs existed, with a narrative that is not
    // JSON: the score hero over the prose (ADR-093). The "Why this route &
    // score" panel that stood under it said the hero's figures a second time.
    return (
      <div className="space-y-6 font-sans">
        {programInShort}
        <AnalysisAnswer
          score={signedCleanCoreScore}
          route={project.extensibilityRoute ?? null}
          routeChosenByReader={false}
          {...heroProps()}
        />
        {/* What this record does not hold, as IT's open questions say it for every other project (ADR-081). */}
        <RecordGaps recorded={recordGaps(project)} className="" />
        <div
          className="cc-prose"
          dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(withoutUnapprovedMoney(project.analysis)) }}
        />
        {/* The prose renderer cannot carry an inline mark, so the SAP
            identifiers it names are listed with their check beside it, as in
            the structured report. */}
        <SapIdentifierChecks
          texts={[withoutUnapprovedMoney(project.analysis)]}
          title="SAP identifiers named in the model's analysis"
        />
      </div>
    );
  };


  /** The run's report is on screen rather than the upload form. */
  const hasResults = hasStoredResults;

  // The report is drawn from the engine's findings; until the server has
  // answered it would draw an empty report for a program that has findings, so
  // the page keeps its loading state for that moment instead.
  const evidencePending = hasResults && Boolean(project?.legacyCode) && projectEvidence.state === 'loading';
  // Said only where a report would otherwise be drawn without its findings.
  const evidenceUnread = hasResults && Boolean(project?.legacyCode) ? evidenceFailed : null;

  if ((loading && !project) || evidencePending) return (
    <div className="h-[60vh] flex flex-col items-center justify-center">
        <div className="motion-safe:animate-spin rounded-full h-12 w-12 border-2 border-cc-line border-b-cc-ink mb-4"></div>
        <p className="cc-text-body text-cc-ink-muted">Loading project data...</p>
    </div>
  );

  return (
    // One frame for every stage (ADR-063): the results use its full width;
    // the upload form below keeps its reading width, left-aligned to it.
    <StageFrame stage="analyze" className="motion-safe:animate-in fade-in duration-500">
      <StageHeader tools={{ steps: phases, current: 'analyze' }}
        project={project}
        stage="analyze"
        // Analyze is the project's entry in every view (ADR-109; AB-11): its way back is My workspace, never itself.
        backToMyWorkspace
        viewHints={guide.on && hasResults && !!project?.activeRunId}
        actions={
          // The family has no header actions (ADR-140 A11): *Add evidence* and *Export* stand in the answer card. A
          // project without a signed run has no answer card — one analysed before runs existed, or one whose code is
          // uploaded and not yet analysed — and keeps them here, so the imports stay reachable before the first run.
          (project?.analysis || legacyCode) && !project?.activeRunId?.trim() ? (
            <div className="flex flex-wrap items-center gap-2" data-analyze-header-actions="">
              {addEvidenceMenu}
              {exportMenu}
            </div>
          ) : undefined
        }
      >
        {hasResults
          ? 'How far this code is from clean core, why, and where in the code.'
          : 'Extracting business intelligence and technical dependencies from your legacy assets.'}
      </StageHeader>

      {hasResults && project?.activeRunId && typeof projectId === 'string' ? (
        <AnalyzeGuide projectId={projectId} view="it" facts={{ score: signedCleanCoreScore, findings: evidenceReport ? evidenceFindings.length : null }} />
      ) : null}

      {error && (
        <div className="mb-8">
          <CcMessageStrip state="error" announce>
            {error}
          </CcMessageStrip>
        </div>
      )}

      {evidenceUnread && (
        <div className="mb-8" data-analyze-evidence-failed="">
          <CcMessageStrip state="error" announce>
            The evidence for this code could not be read, so its findings are not shown. Reload the page to try again.
            {evidenceUnread !== EVIDENCE_UNREAD ? ` ${evidenceUnread}` : null}
          </CcMessageStrip>
        </div>
      )}


      {searchParams.get('reason') === 'no-run' && !project?.activeRunId && (
        <div className="mb-8">
          <CcMessageStrip state="warning">
            Analysis required. Please run the analysis first to create an immutable evidence record before proceeding to downstream stages.
          </CcMessageStrip>
        </div>
      )}

      {/* Which half of the stage the reader sees. Roadmap 1.2: the report is
          about the RUN, not about the narrative. This used to ask for the
          narrative alone, so a signed zero-LLM run put the reader back in front
          of the upload form with a "Start Analysis" button — the analysis had
          run, and the screen said it had not. A project analysed before runs
          existed has a narrative and no run, and still opens its report. */}
      {!project?.analysis && !project?.activeRunId ? (
        loading ? (
          <div className="space-y-6 max-w-5xl">
            <div className="bg-cc-surface rounded-cc-card p-4 sm:p-6 border border-cc-line shadow-cc flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-cc-row bg-cc-surface-muted flex items-center justify-center text-cc-ink-muted">
                  <RefreshCw className="w-5 h-5 motion-safe:animate-spin" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="cc-text-h3 text-cc-ink">Deterministic Evidence Engine</h2>
                  <p className="cc-text-cell text-cc-ink-muted">{loadingMessage || 'Analyzing your code — deterministic, before any model runs...'}</p>
                </div>
              </div>
              <span className="cc-text-meta text-cc-ink-muted" role="status">Running</span>
            </div>
            {sweepActive && sweepFindings.length > 0 ? (
              <EvidenceSweep
                code={sweepCode}
                findings={sweepFindings}
                isActive={sweepActive}
                onComplete={() => {
                  // The replay has shown every finding. The stage line is not
                  // touched here: it follows the run itself (handleAnalyze),
                  // not the animation (DESIGN.md §5.4).
                  sweepCompleteRef.current = true;
                }}
              />
            ) : (
              <ScannerConsole code={legacyCode} stage={loadingMessage} />
            )}
          </div>
        ) : (
          <div className="space-y-8 max-w-5xl">
            {/* A record stored before signed runs (a worklist, an inventory) and never analysed since: what it does not
                hold is named here, as IT's open questions name it for every analysed project (ADR-081). */}
            <RecordGaps recorded={recordGaps(project)} className="" />
            {/* The drop area takes a dragged file; the button in it is the way
                in for everyone else — a keyboard never reached the clickable
                area this used to be (D.10b). */}
            <div
              className={clsx(
                "border-2 border-dashed rounded-cc-card p-12 text-center flex flex-col items-center justify-center min-h-[320px]",
                isDragging
                  ? "border-cc-information bg-cc-information-bg"
                  : "border-cc-field-border bg-cc-surface",
              )}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                className="hidden"
                accept=".abap,.txt"
              />

              {legacyCode ? (
                <>
                  <div className="w-16 h-16 bg-cc-surface-muted border border-cc-line rounded-cc-card flex items-center justify-center mb-6">
                    <CheckCircle2 className="w-8 h-8 text-cc-ink" aria-hidden="true" />
                  </div>
                  <h2 className="cc-text-h2 text-cc-ink mb-2">Source code ready</h2>
                  <p className="cc-text-body text-cc-ink-muted mb-6">The program is staged for analysis.</p>
                  <CcButton variant="secondary" onClick={() => fileInputRef.current?.click()}>
                    Replace file
                  </CcButton>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 bg-cc-surface-muted border border-cc-line rounded-cc-card flex items-center justify-center mb-6">
                    <UploadCloud className="w-8 h-8 text-cc-ink-muted" aria-hidden="true" />
                  </div>
                  {/* Q5: the words of the one upload control (the home page's drop area, `HomeStartParts`). */}
                  <h2 className="cc-text-h2 text-cc-ink mb-2">{wt('home.dropWide')}</h2>
                  <p className="cc-text-body text-cc-ink-muted mb-6 max-w-md">ABAP source as .abap or .txt · {sourceSizeLimit(MAX_UPLOAD_BYTES)}</p>
                  <CcButton variant="secondary" icon={<UploadCloud size={16} aria-hidden="true" />} onClick={() => fileInputRef.current?.click()}>
                    {wt('home.chooseFile')}
                  </CcButton>
                </>
              )}
            </div>

            {/* Roadmap 0.11 / DESIGN.md §6.1.3: what you confirm by uploading, and
                what we do with the code — every line traceable to the Terms, the
                Privacy Policy or SECURITY.md (lib/trust-claims.ts). */}
            <TrustBeforeUpload />

            {legacyCode && (
              <div className="bg-cc-surface rounded-cc-card p-6 border border-cc-line shadow-cc space-y-6 mb-8">
                <div>
                  <h2 id="analyze-deployment-title" className="cc-text-h2 text-cc-ink">S/4HANA Target Operating Model</h2>
                  <p className="cc-text-cell text-cc-ink-muted mt-1">Select your target deployment model. This dictates Clean Core compliant score evaluations, extensibility routing rules, and generated blueprints.</p>
                </div>

                <DeploymentChoice
                  name="analyze-deployment"
                  labelledBy="analyze-deployment-title"
                  value={targetDeployment}
                  onChange={setTargetDeployment}
                  options={PAGE_DEPLOYMENT_OPTIONS}
                />

                <AssessmentTargetFields
                  deployment={targetDeployment}
                  objects={stagedObjects}
                  value={assessmentTarget}
                  onChange={setAssessmentTarget}
                />
              </div>
            )}

            {legacyCode && !isFromExample && (
              <div className="bg-cc-surface rounded-cc-card p-6 border border-cc-line shadow-cc space-y-4 mb-8">
                <h2 className="cc-text-h3 text-cc-ink flex items-center gap-2">
                  <Shield size={16} aria-hidden="true" className="text-cc-ink-muted" /> Security Scan & Terms Agreement
                </h2>

                {/* Visual Security Badge */}
                {stagedScanBlock ? (
                  <CcMessageStrip state="error" headline="Malicious Payload Check failed:">
                    {stagedScanBlock} Remove the flagged content before analyzing.
                  </CcMessageStrip>
                ) : (
                  <CcMessageStrip state="success" headline="Malicious Payload Check passed:">
                    The staged code was scanned for command injections and plaintext secrets, and nothing was found. Uploads are additionally restricted to <code className="font-cc-mono">.abap</code> and <code className="font-cc-mono">.txt</code>.
                  </CcMessageStrip>
                )}

                {/* Terms and Conditions Consent Box */}
                <div className="p-4 bg-cc-surface-muted border border-cc-line rounded-cc-row">
                  <CcCheckbox
                    label="I agree to the Terms & Conditions of the Clean-Core.io Free Community Edition."
                    help="I understand this is a free prototyping platform under absolute warranty and liability disclaimer, with model steps run by Google Gemini, or by the provider of my own model key."
                    required
                    checked={acceptedTerms}
                    onChange={setAcceptedTerms}
                  />
                </div>
              </div>
            )}

            {/* A chance to notice what the Terms ask you to strip, while the
                source is still in your own browser. It claims nothing: these
                are shapes that often indicate personal data, and the reader
                decides. Nothing is blocked and nothing is removed — the tick
                below is the whole of it (18.09.2026). */}
            <PersonalDataHints
              id="analyze-personal-data"
              hints={personalDataHints}
              acknowledged={personalDataAcknowledged}
              ackStale={personalDataAckStale}
              onAcknowledge={(next) => setPersonalDataAckFor(next ? personalDataKey : '')}
            />

            {legacyCode && (
              <div className="bg-cc-surface rounded-cc-card shadow-cc border border-cc-line p-6">
                {/* Editable, and labelled so. It used to say "Read-Only Preview"
                    over a field that took every keystroke — and the analysis
                    reads what stands here, not the uploaded file (D.10b). */}
                <CcField
                  label="Legacy Source Code"
                  help="Editable. The analysis reads the code exactly as it stands in this field; the uploaded file is not changed."
                >
                  {(control) => (
                    <textarea
                      id={control.id}
                      aria-describedby={control.describedBy}
                      className={clsx(control.className, 'h-80 py-3 font-cc-mono resize-y leading-relaxed')}
                      value={legacyCode}
                      onChange={(e) => setLegacyCode(e.target.value)}
                      placeholder="Paste legacy code here..."
                      spellCheck={false}
                    />
                  )}
                </CcField>
              </div>
            )}

            {/* Pre-Analysis Preview — deterministic quick scan before the big run */}
            {legacyCode && !project?.analysis && !loading && (
              <PreAnalysisPreview code={legacyCode} fileName={uploadedFileName} />
            )}

            {/* Roadmap 1.2 — what this run will produce, said before the click
                rather than discovered afterwards. The analysis runs either way. */}
            {legacyCode && !loading && modelAvailability.known && !modelAvailability.enabled('analyze') && (
              <div data-zero-llm-notice className="mt-8">
                <CcMessageStrip state="information" headline="This run will produce evidence only.">
                  {modelAbsenceReason(modelAvailability.keyAvailable ? 'stage-off' : 'no-key', 'analyze')}{' '}
                  The findings, the extensibility route and the Clean Core Score are computed without a model, and the run is
                  signed exactly as any other.
                </CcMessageStrip>
              </div>
            )}

            {legacyCode && (!isFromExample || personalDataPending) && (!targetDeployment || !acceptedTerms || personalDataPending) && (
              <div className="mt-8">
                <CcMessageStrip state="warning" headline="Action Required:">
                  <span className="block">To start the modernization analysis, please complete the following steps:</span>
                  <ul className="list-disc pl-5 mt-2 space-y-1">
                    {!targetDeployment && (
                      <li>Select your <strong>S/4HANA Target Operating Model</strong> (SAP S/4HANA Cloud Public Edition or SAP Cloud ERP Private above).</li>
                    )}
                    {!acceptedTerms && (
                      <li>Accept the <strong>Terms & Conditions</strong> (via the checkbox in the Security section above).</li>
                    )}
                    {personalDataPending && (
                      <li>Read the lines that <strong>look as though they may hold personal data</strong> and tick the box to say you have checked them.</li>
                    )}
                  </ul>
                </CcMessageStrip>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-12 border-t border-cc-line mt-12">
              <CcButton
                variant="ghost"
                density="cozy"
                icon={<ArrowLeft size={16} aria-hidden="true" />}
                onClick={() => router.push('/dashboard')}
              >
                Cancel, back to My workspace
              </CcButton>

              {/*
                Why Start is closed, said on the page next to the button and
                tied to it (UX-013, UX-134, UX-165). It used to stand only in a
                hover title — invisible to a keyboard and to a phone — and a
                missing target model did not close the button at all: the
                click set an error and scrolled to the top of the page. One
                reason at a time, in the order a reader can clear them.
              */}
              <div className="flex flex-col items-center gap-2 sm:items-end">
                <CcButton
                  variant="primary"
                  density="cozy"
                  busy={loading}
                  onClick={() => {
                    if (startBlockedReason) return;
                    setError('');
                    setModalSelection(targetDeployment);
                    setShowConceptQuestion(true);
                  }}
                  disabled={loading || !legacyCode || startBlockedReason !== null}
                  aria-describedby={startBlockedReason ? 'analyze-start-blocked-reason' : undefined}
                >
                  Start Analysis <ArrowRight size={16} aria-hidden="true" />
                </CcButton>
                {startBlockedReason && !loading && (
                  <p id="analyze-start-blocked-reason" data-start-blocked-reason="" className="m-0 max-w-md cc-text-meta text-cc-ink-muted sm:text-right">
                    {startBlockedReason}
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      ) : (
        <div id="analysis-report" className="motion-safe:animate-in slide-in-from-bottom-6">
          {/* Without the evidence every figure below would be drawn from no
              findings — "found nothing" for a program that has them. The
              strip above says the read failed; the report waits for it. */}
          {evidenceUnread ? null : renderAnalysisContent()}

          <StageFooter toMyWorkspace />
        </div>
      )}

      {/* Clean Core Score explanation — the one dialog the demo shows too. */}
      <CleanCoreScoreDialog open={showScoreModal} onClose={() => setShowScoreModal(false)} />

      {/* The optional imports, each the upload it always was, in a dialog. */}
      <CcDialog
        open={importDialog === 'usage'}
        size="wide"
        title="Add usage data"
        lead="Upload SAP usage exports (SCMON, UPL, ST03N) to enable usage-weighted risk prioritization. This is optional — analysis works without it."
        onClose={() => setImportDialog(null)}
        actions={
          <CcButton variant="ghost" onClick={() => setImportDialog(null)}>
            Close
          </CcButton>
        }
      >
        <div data-analyze-usage-dialog="">
          <UsageUpload
            onImport={async (report) => {
              // Roadmap 0.7: `usageReport` left the client-writable
              // allowlist. The server holds it to the key set of
              // lib/abap/usage-model.ts and to a row ceiling — the rules
              // could only ever say `is map` — and stores what it kept.
              // A refusal throws into UsageUpload, which keeps the
              // preview and says it was not saved.
              const stored = await runProjectCommand(projectId as string, {
                command: 'record-usage-report',
                usageReport: report,
              });
              setUsageReport(report);
              setProject((prev: any) => prev ? { ...prev, ...stored } : prev);
            }}
            existingReport={usageReport}
          />
        </div>
      </CcDialog>

      <CcDialog
        open={importDialog === 'atc'}
        size="wide"
        title="Add ATC results"
        lead="Upload an ABAP Test Cockpit worklist export to compare its findings with this engine's evidence. This is optional — analysis works without it."
        onClose={() => setImportDialog(null)}
        actions={
          <CcButton variant="ghost" onClick={() => setImportDialog(null)}>
            Close
          </CcButton>
        }
      >
        <div data-analyze-atc-dialog="">
          {/* Roadmap 7.1: Optional ATC import, next to the usage import. */}
          <AtcUpload
            onImport={async (report) => {
              // Same boundary as `usageReport` above and for the same
              // reason: server-only, held to the model's key set and a
              // row ceiling — see lib/project-commands.ts. Shown as
              // imported only once stored.
              const stored = await runProjectCommand(projectId as string, {
                command: 'record-atc-report',
                atcReport: report,
              });
              setAtcReport(report);
              setProject((prev: any) => prev ? { ...prev, ...stored } : prev);
            }}
            existingReport={atcReport}
          />
        </div>
      </CcDialog>

      {/* Target Operating Model concept question — a CcDialog (D.10b). */}
      <CcDialog
        open={showConceptQuestion}
        size="wide"
        title="Confirm Target Operating Model"
        lead="Before the analysis generates clean core recommendations, let's align on a critical architectural choice. Which target operating model is selected?"
        onClose={() => setShowConceptQuestion(false)}
        actions={
          <>
            <CcButton variant="ghost" onClick={() => setShowConceptQuestion(false)}>
              Cancel
            </CcButton>
            <CcButton
              variant="primary"
              onClick={() => {
                if (!acceptedTerms) {
                  setError('Please agree to the Terms & Conditions of Clean-Core.io (Free Community Edition) before starting the analysis.');
                  setShowConceptQuestion(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  return;
                }
                // The same check the button behind this dialog makes. The
                // dialog is only reachable through that button, but a guard
                // that lives in one of two places is a guard somebody routes
                // around later — which is why `acceptedTerms` is asked twice
                // here too.
                if (personalDataPending) {
                  setError('Some lines in this source look as though they may hold personal data. Read them, then tick the box to say you have checked them and want to upload this anyway.');
                  setShowConceptQuestion(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  return;
                }
                if (modalSelection) {
                  setTargetDeployment(modalSelection);
                  setShowConceptQuestion(false);
                  // The choice goes with the call. `setTargetDeployment` above
                  // is for the screen; this closure still holds the old value.
                  handleAnalyze(legacyCode, modalSelection);
                }
              }}
              disabled={!modalSelection || !acceptedTerms || personalDataPending}
            >
              Confirm and start the analysis <ArrowRight size={16} aria-hidden="true" />
            </CcButton>
          </>
        }
      >
        <div className="space-y-6">
          <p className="cc-text-label text-cc-ink-muted">Architecture Validation Checkpoint</p>
          <DeploymentChoice
            name="analyze-deployment-confirm"
            label="Target operating model"
            value={modalSelection}
            onChange={setModalSelection}
            options={DIALOG_DEPLOYMENT_OPTIONS}
          />

            {/* Explanation box based on selection */}
            {modalSelection && (
              <div className="p-4 rounded-cc-row border border-cc-line bg-cc-surface-muted space-y-3">
                <div className="flex items-center gap-2 cc-text-h3 text-cc-ink">
                  <Info className="w-4 h-4 text-cc-information shrink-0" aria-hidden="true" />
                  <span>Why this choice determines your modernization strategy:</span>
                </div>
                <div className="cc-text-cell text-cc-ink-muted space-y-2 font-sans">
                  {modalSelection === 'public' ? (
                    <>
                      <p>
                        In <strong>SAP S/4HANA Cloud Public Edition (part of SAP Cloud ERP)</strong>, a strict SaaS system, standard code modifications are entirely blocked.
                      </p>
                      <ul className="list-disc pl-4 space-y-1">
                        <li><strong>Unreleased APIs Forbidden:</strong> Any legacy unreleased SAP tables/functions used by your custom logic are unreachable.</li>
                        <li><strong>Strict Clean Core Compliance:</strong> The analysis will prioritize <strong>{`${BTP} Side-by-Side (CAP)`}</strong> or <strong>In-App RAP</strong> using strictly released APIs. You must plan to decommission or completely rewrite outdated custom logic.</li>
                      </ul>
                    </>
                  ) : (
                    <>
                      <p>
                        In <strong>SAP Cloud ERP Private (formerly SAP S/4HANA Cloud Private Edition)</strong> and in SAP S/4HANA on-premise, SAP&apos;s <strong>clean core levels A–D</strong> apply.
                      </p>
                      {/* DSAG ABAP guideline: clean-core/solution-approach.md § Level Concept — the level concept replaced SAP's three-tier model. */}
                      <ul className="list-disc pl-4 space-y-1">
                        <li><strong>Released APIs first:</strong> Level A is ABAP Cloud on released SAP APIs only. Classic SAP APIs and extension points are level B, internal SAP objects level C, modifications and direct writes to SAP tables level D.</li>
                        <li><strong>Wrapper and influence request:</strong> Where SAP offers no released API, a custom wrapper can encapsulate the unreleased object so the rest of the code stays ABAP Cloud — together with an influence request asking SAP to release one. The wrapper does not make what it wraps stable: the wrapped object keeps its level and has to be checked at every upgrade.</li>
                      </ul>
                    </>
                  )}
                </div>
              </div>
            )}

        </div>
      </CcDialog>

      <CcToast open={exportToast !== null} onDismiss={closeExportToast}>
        <span data-analyze-export-toast="">{exportToast}</span>
      </CcToast>
    </StageFrame>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces of this page (block D, step D.10a). Tokens only; no palette.
// ---------------------------------------------------------------------------

/**
 * What the run did not record about its route — one muted line in the route
 * card, not entries under "Not determined": they are about the run, not the
 * code, and they inflated the count there (audit §3.9). Beside a route an
 * earlier build's switch stored, nothing is claimed about the recommendation.
 */
function routeNotRecorded(overridden: boolean, confidence: number | null, rationale: string | null | undefined): string[] {
  if (overridden) return [];
  return [confidence === null ? 'how certain the route is' : null, rationale ? null : 'why this route'].filter(
    (x): x is string => x !== null,
  );
}

/**
 * The target the run signed and whether the catalog answers for it —
 * "S4HANA-2023-FPS02 · covered", or "· unconfirmed (2)" (audit M-6, §3.5),
 * said in the score hero's provenance since ADR-093. The edition is the
 * hero's own line. A run signed before profiles existed says so.
 */
function targetStatusValue(project: Project | null): string | null {
  if (!project?.activeRunId) return null;
  const profile = recordedProfileOf(project);
  if (!profile) return 'target profile not recorded';
  const coverage = profileCoverage(profile);
  const open = coverage.gaps.filter((g) => g.severity !== 'notes').length;
  const verdict = coverage.state === 'covered' ? 'covered' : `${coverage.state}${open ? ` (${open})` : ''}`;
  return [`target ${profile.release || 'release not named'}`, verdict].join(' · ');
}

/** A deployment choice card. Chosen = ink outline, never green (§1.1: choosing proves nothing). */
const DEPLOYMENT_CARD_CLASS =
  'p-4 rounded-cc-card border cursor-pointer flex flex-col justify-between min-h-[140px]';
const DEPLOYMENT_CARD_ON = 'bg-cc-surface-muted border-cc-ink ring-1 ring-cc-ink';
const DEPLOYMENT_CARD_OFF = 'bg-cc-surface border-cc-line hover:border-cc-field-border';

type Deployment = 'public' | 'private';

interface DeploymentOption {
  value: Deployment;
  title: string;
  /** A property of the choice, as a plain tag (not a state). */
  tag?: string;
  text: string;
}

const PAGE_DEPLOYMENT_OPTIONS: readonly DeploymentOption[] = [
  {
    value: 'public',
    title: 'SAP S/4HANA Cloud Public Edition',
    tag: 'Strict Clean Core',
    text: 'Part of SAP Cloud ERP (SaaS). Custom core modifications are fully prohibited. Standard released APIs must be used exclusively.',
  },
  {
    value: 'private',
    title: 'SAP Cloud ERP Private',
    tag: 'Clean core levels A–D',
    text: 'Formerly SAP S/4HANA Cloud Private Edition; also SAP S/4HANA on-premise. Released APIs first (level A); where SAP offers none, classic APIs (level B) or a wrapper around the unreleased object, with an influence request to SAP.',
  },
];

const DIALOG_DEPLOYMENT_OPTIONS: readonly DeploymentOption[] = [
  { value: 'public', title: 'SAP S/4HANA Cloud Public Edition', text: 'Part of SAP Cloud ERP. Strict SaaS rules. Zero direct modifications allowed. Released standard APIs only.' },
  { value: 'private', title: 'SAP Cloud ERP Private', text: 'Formerly SAP S/4HANA Cloud Private Edition; also on-premise. Clean core levels A–D. Released APIs first; where none exists, a wrapper plus an influence request to SAP.' },
];

/**
 * The deployment choice as radio cards (D.10b). It used to be two `<div
 * onClick>`s — reachable by mouse only, and silent to a screen reader about
 * being a choice at all. Native radios in a named group now carry the keyboard
 * (Tab to the group, arrows between the options) and the focus ring; the card
 * around each one is its label, so a click anywhere on it still chooses.
 */
function DeploymentChoice({
  name,
  label,
  labelledBy,
  value,
  onChange,
  options,
}: {
  name: string;
  label?: string;
  labelledBy?: string;
  value: Deployment | null;
  onChange: (value: Deployment) => void;
  options: readonly DeploymentOption[];
}) {
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className="grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={clsx(DEPLOYMENT_CARD_CLASS, value === option.value ? DEPLOYMENT_CARD_ON : DEPLOYMENT_CARD_OFF)}
        >
          <span className="block">
            <span className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={value === option.value}
                  onChange={() => onChange(option.value)}
                  className="size-4 shrink-0 cursor-pointer accent-cc-ink"
                />
                {option.value === 'public'
                  ? <Cloud size={16} aria-hidden="true" className="text-cc-ink-muted" />
                  : <Shield size={16} aria-hidden="true" className="text-cc-ink-muted" />}
                <span className="cc-text-h3 text-cc-ink">{option.title}</span>
              </span>
              {option.tag ? <CcTag>{option.tag}</CcTag> : null}
            </span>
            <span className="block cc-text-cell text-cc-ink-muted">{option.text}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * The console shown while a run starts, before the evidence sweep takes over.
 * A code surface (ADR-028: the one dark surface that carries content), without
 * the laser line and the window dots it used to wear.
 *
 * Its log is the run's own stage line, one entry each time the stage changes
 * (D.10b). It used to replay ten fixed lines on a 950 ms timer — "[SQL]
 * Detecting Open SQL patterns…", "[DONE] … complete" — whatever the run was
 * actually doing, which is the loading state that plays at work DESIGN.md
 * §5.4 rules out.
 */
function ScannerConsole({ code, stage }: { code: string; stage: string }) {
  const [logs, setLogs] = useState<string[]>(stage ? [stage] : []);
  // A new stage is appended while rendering (React's "adjust state when a
  // prop changes"), not in an effect: there is nothing outside React to wait for.
  if (stage && logs[logs.length - 1] !== stage) setLogs([...logs, stage]);

  return (
    <div className="bg-cc-code-bg text-cc-code-ink font-cc-mono text-[12px] rounded-cc-card overflow-hidden h-[480px] flex flex-col">
      {/* Header bar */}
      <div className="border-b border-cc-code-muted/40 px-6 py-4 flex items-center justify-between gap-4 shrink-0">
        <span className="cc-text-label text-cc-code-muted">Clean-Core Analyzer {APP_VERSION}</span>
        {/* Not a second live region: the card above the console already
            announces the run and its stage. */}
        <span className="cc-text-label text-cc-code-ink">Run in progress</span>
      </div>

      {/* Main split display */}
      <div className="flex-1 flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-cc-code-muted/40 overflow-hidden min-h-0">
        {/* Left Side: Code Preview (low opacity, scrolling) */}
        <div className="flex-1 p-6 overflow-y-auto select-none opacity-40 pointer-events-none max-h-[200px] md:max-h-full">
          <pre className="text-[12px] leading-relaxed text-cc-code-muted">
            {code}
          </pre>
        </div>

        {/* Right Side: Log output */}
        <div className="flex-1 p-6 flex flex-col justify-end overflow-y-auto space-y-2">
          {logs.map((log, index) => (
            <div key={index} className="flex items-start gap-2">
              <span className="text-cc-code-muted shrink-0 font-semibold">{`>`}</span>
              <p className="leading-relaxed whitespace-pre-wrap">{log}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
