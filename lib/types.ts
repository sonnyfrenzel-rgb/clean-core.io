/**
 * Central type definitions for the Clean-Core.io platform.
 * Replaces all `any` project state typings across pages and hooks.
 */

import type { OriginCheck, ScenarioOrigin } from './scenario-origin';
import type { RuleTrace } from './testing-rule-trace';

export interface TestCase {
  id: string;
  name: string;
  category: string;
  description: string;
  preconditions?: string;
  steps?: string[];
  expectedResult?: string;
  priority: 'High' | 'Medium' | 'Low';
  testData?: string;
  validationPoints?: string[];
  /**
   * A verdict, or the honest absence of one.
   *
   * `Not run` and `Simulated` exist because the two-value version of this field
   * had nowhere to put "the runner never reported on this" or "this was a mock",
   * and both were therefore recorded as `Passed`. A TAP line carrying `# SKIP`
   * starts with `ok`, so a skipped test read as a passing one; a test the runner
   * said nothing about inherited the exit code of the whole run; and the ABAP
   * mock marked every selected case `Passed` with a `[SIMULATED]` note in the
   * message, which the delivery page did not read.
   *
   * Nothing counts as verified now unless it is `Passed`.
   *
   * E07-F01 gives the rest their own names: `Skipped` and `Todo` from the TAP
   * directive, `Connectivity` for a live-tenant check that reached the system
   * (reachable, logged in, metadata read) — which says nothing about the
   * generated code — and `Error` for a check or run that failed before it could
   * judge anything.
   */
  status?: 'Passed' | 'Failed' | 'Pending' | 'Not run' | 'Simulated' | 'Skipped' | 'Todo' | 'Connectivity' | 'Error';
  message?: string;
  /**
   * What the scenario says it tests in the legacy source — the model's
   * statement, validated (`lib/scenario-origin.ts`). Absent when the model named
   * none, or named a malformed one (then `derivedFromDropped` says why).
   */
  derivedFrom?: ScenarioOrigin;
  /** The deterministic check of `derivedFrom` against the signed source, as computed when the scenario was stored. */
  derivedFromCheck?: OriginCheck;
  /** Why a malformed statement of origin was dropped. */
  derivedFromDropped?: string;
  /**
   * 3.0.10 — the business rule of the ORIGINAL this case checks and the result
   * the original gives for its data (`lib/testing-rule-trace.ts`). The model's
   * statement, validated; absent when it named none.
   */
  ruleTrace?: RuleTrace;
  /** Why a malformed rule trace was dropped. */
  ruleTraceDropped?: string;
  /** Set on the shared-selection invariant the product writes (`lib/testing-invariants.ts`), never by a model. */
  invariant?: boolean;
  /**
   * 3.0.12 — `engine` on a boundary case Clean-Core.io derived from the
   * original's declared types and guards (`lib/testing-engine-cases.ts`); absent
   * on a case the testing model wrote.
   */
  origin?: 'engine';
  /** The engine case's data: kind, trace (rule id or declared field and line), examples (input → expected). */
  engineCase?: import('./testing-engine-cases').EngineCaseData;
}

export interface TestSuite {
  code: string;
  config?: string;
  spec?: string;
}

export interface CoverageEstimate {
  percentage: number;
  explanation: string;
  missingCoverage: string;
}

export interface ManualTestRequirement {
  area: string;
  reason: string;
  verificationSteps: string[];
}

export interface Project {
  id?: string;
  userId?: string;
  name: string;
  legacyCode?: string;
  analysis?: string;
  solutionDesign?: string;
  generatedCode?: string;
  testCases?: TestCase[];
  testSuite?: TestSuite;
  /**
   * The server's record that the suite ran, written by `/api/run-tests` with the
   * Admin SDK (E07-F02, `lib/test-receipt.ts`). Not in the client update
   * allowlist of `firestore.rules`, so a browser cannot write one — which is the
   * whole point: `testCases[].status` is client-writable and used to be read as
   * an execution.
   */
  testRunReceipt?: import('./test-receipt').TestRunReceipt;
  /**
   * The generated package the stored suite was written for (owner 16.10.2026,
   * `lib/test-suite-basis.ts`). Written only by `/api/projects/{id}/artefacts`
   * with the Admin SDK; not in the client update allowlist. Absent or `null` on
   * a suite stored before the record existed — read as unknown, never as stale.
   */
  testSuiteBasis?: import('./test-suite-basis').TestSuiteBasis | null;
  /**
   * Roadmap 3.0.17 (AI Act Art. 50(2)): which provider and model wrote the suite, from a receipt the server
   * verified when it stored it; null when none did, absent on a suite stored before the record existed.
   */
  testSuiteModel?: import('./ai-marking').AiModelRecord | null;
  /**
   * ADR-075 — the summary of a test result from the reader's own SAP system,
   * imported from a result file or confirmed by the account. Written only by
   * `/api/projects/{id}/test-results` with the Admin SDK, beside the full
   * record in `test_results/current`; like `testRunReceipt` it is not in the
   * client update allowlist (`lib/sap-test-results.ts`).
   */
  outsideTestResult?: import('./sap-test-results').OutsideTestSummary;
  /**
   * Roadmap 3.0.19 (owner decision 19.10.2026) — the key-user acceptance checks
   * the account recorded as run in its own system, a self-declaration. Written
   * only by `/api/projects/{id}/key-user-checks` with the Admin SDK; not in the
   * client allowlist (`lib/key-user-acceptance.ts`).
   */
  keyUserAcceptance?: import('./key-user-acceptance').KeyUserAcceptanceSummary;
  /**
   * ADR-094 — the last run that gave no result (did not compile, no runner,
   * no usable answer). Written only by `/api/run-tests` with the Admin SDK;
   * not in the client allowlist (`lib/testing-closure.ts`).
   */
  testRunFailure?: import('./testing-closure').TestRunFailure;
  /**
   * ADR-094 — testing closed by the owner without a passing run, with a
   * reason: a self-declaration, never a pass. Written only by the project
   * commands (`close-testing`, `reopen-testing`); `null` once reopened.
   */
  testingClosure?: import('./testing-closure').TestingClosure | null;
  /**
   * What the requirements specification holds (ADR-078): counts, the revision
   * and the source it was read from. Written only by
   * `/api/projects/{id}/requirements-spec` with the Admin SDK, beside the
   * document in `requirements_spec/current`; not in the client allowlist.
   */
  requirementsSpec?: import('./requirements-spec').SpecSummary;
  coverageEstimate?: CoverageEstimate;
  manualTestingRequirements?: ManualTestRequirement[];
  documentation?: string;
  businessDocumentation?: string;
  /** Roadmap 3.0.17: which provider and model wrote the business layer (see `testSuiteModel`). */
  businessDocumentationModel?: import('./ai-marking').AiModelRecord | null;
  presentation?: string;
  extensibilityRoute?: string;
  s4Deployment?: 'public' | 'private';
  s4Environment?: 'mock' | 'live';
  s4Meta?: {
    configured: boolean;
    url: string;
    username: string;
    authType: string;
    tokenUrl: string;
  };
  status?: 'created' | 'analyzed' | 'designed' | 'transformed' | 'testing' | 'documented' | 'completed';
  exports?: Record<string, string>;
  cleanCoreScore?: number;
  /**
   * The engine version of the active run (`analyzerVersion`, inside its
   * signature), hydrated from the run by `lib/project-loader.ts`. A screen that
   * recomputes the signed score uses it to pick the rule the run was scored by
   * (`lib/score-rule.ts`).
   */
  analyzerVersion?: string;
  highComplianceCharged?: boolean;
  charged?: boolean;
  transformationBypass?: boolean;
  fromExample?: boolean;
  isExample?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;

  // v1.9.0: Modernization Assessment & Architect Sign-Off
  complexityScore?: number;
  criticalityScore?: number;
  codeInventory?: CodeInventoryItem[];
  dataCoupling?: DataCouplingEntry[];
  targetArchitecture?: 'rap' | 'cap' | 'integration' | 'event' | 'retire' | 'keep' | 'standard' | 'keyuser';
  approvedByArchitect?: boolean;
  architectJustifiedOverride?: string;
  architectSignOffAt?: unknown;
  approvedBy?: string;
  originalRecommendation?: 'rap' | 'cap' | 'integration' | 'event' | 'retire';
  recommendationConfidence?: number;
  recommendationJustification?: string;

  // v1.10.0: Compliance Audit Pack
  auditMetadata?: AuditMetadata;
  worklist?: WorklistItem[];
  activeRunId?: string;
  /**
   * Not a project field: `loadProjectAndHydrate` spreads the active run over the
   * project document, so the run's own input manifest (roadmap 0.5) arrives here
   * on a hydrated project. Readers fall back to `auditMetadata.inputManifest`.
   */
  inputManifest?: import('./input-manifest').InputManifest;
  /**
   * Roadmap 7.10 - run fields, arriving here on a hydrated project like
   * `inputManifest` above: the profile the active run was assessed against,
   * its coverage and the subject hash. Absent for a run signed before 7.10.
   */
  assessmentProfile?: import('./assessment-profile').AssessmentProfile;
  profileCoverage?: import('./assessment-target').RecordedProfileCoverage;
  assessmentSubject?: string;
  /**
   * Roadmap 7.10 - what the owner declared about the target (release,
   * component levels, language version per object). A project field, written
   * by `/api/runs/create` with the Admin SDK and not client-writable.
   */
  assessmentTarget?: import('./assessment-target').AssessmentTarget;

  // v1.22: Usage Import & Risk Prioritization
  usageReport?: import('./abap/usage-model').UsageReport;

  // Roadmap 7.1: ATC-Import — findings the ABAP Test Cockpit reported,
  // compared with (never merged into) the engine's own evidence findings.
  // Server-only, like usageReport — see lib/project-commands.ts.
  atcReport?: import('./abap/atc-model').AtcReport;

  // ADR-081: the owner's answers to the open questions — answered (a
  // self-declaration) or accepted as known open, per action. Server-only like
  // usageReport (`record-open-question`); never part of a signed run.
  openQuestions?: import('./open-questions').StoredOpenAnswers;

  // In-memory only (never persisted): set by loadProjectAndHydrate when an
  // activeRunId is present but the run document could not be read (e.g. a
  // Firestore rules gap or network error). Lets pages surface a real error
  // instead of silently rendering an empty state. See lib/project-loader.ts.
  _runLoadFailed?: boolean;
  _runLoadError?: string;

  // In-memory only (never persisted): the Economics figures stored at
  // `projects/{id}/cost_assumptions/current`, read by loadProjectAndHydrate
  // through `/api/projects/{id}/cost-assumptions` (owner report 03.10.2026).
  // `null` when none are stored; absent when nobody read them (a bare project
  // document, the dashboard). `_economicsLoadFailed` when the read failed — a
  // failed read is not "nothing stored", and the stage does not save over it.
  _economics?: import('./economics-record').EconomicsRecord | null;
  _economicsLoadFailed?: boolean;

  // In-memory only (never persisted): the digest of the PLATFORM KNOWLEDGE
  // block as the server would build it now, read by loadProjectAndHydrate
  // through `/api/projects/{id}/contract?for=context` when a stored generation
  // names the digest it was built on (roadmap 3.0.13). `null` when the read
  // failed; absent when nobody read it (a bare project document, the
  // dashboard) — then the Transformation phase cannot be shown stale for it.
  _contextDigest?: string | null;
}

/**
 * Audit metadata stored per project. Contains only hashes, timestamps,
 * and model identifiers — never secrets, credentials, or PII.
 */
export interface AuditMetadata {
  inputFingerprint?: {
    /** SHA-256 hash of the uploaded source code (hex string) */
    sha256: string;
    fileName: string;
    lineCount: number;
    byteSize: number;
    uploadedAt: string;
    objectType: string;
  };
  modelCard?: {
    /**
     * `null` on a run no model took part in (roadmap 1.2) and on one whose
     * narrative arrived without a verifiable receipt — never a default.
     */
    provider: string | null;
    model: string | null;
    /** Mirrors the signed run's `modelParticipation`; absent on runs written before 1.2. */
    modelParticipation?: import('./model-stages').ModelParticipation;
    engineVersion: string;
    /** Roadmap 3.4.0 item (3): mirrors the signed run's `model.engineDigest`; absent before 3.4.0. */
    engineDigest?: string;
    byokUsed: boolean;
    analysisTimestamp?: string;
    designTimestamp?: string;
    transformationTimestamp?: string;
    catalogVersion?: string;
  };
  auditPackExportedAt?: string;
  /** The run the audit pack was exported for; cleared with the timestamp by a new run. */
  auditPackExportedRunId?: string;
  /**
   * Written by `/api/runs/create` when the analysed source changes: digests of
   * the artefacts and the sign-off built for the previous source. Anything still
   * matching is stale (E01-F01-US02). See `lib/artefact-digest.ts`.
   */
  sourceChange?: import('./artefact-digest').SourceChangeRecord;
  /**
   * Mirror of the active run's input manifest (roadmap 0.5). Written by
   * `/api/runs/create` with the run itself, so a reader that has the project
   * document but not the run — the dashboard, the workspace meta line — can
   * still say which inputs the current result was computed from.
   */
  inputManifest?: import('./input-manifest').InputManifest;
  /** Roadmap 7.10 - `assessmentSubject` of the active run, so the next run can tell a profile change. */
  assessmentSubject?: string;
}

/** Single ABAP artifact extracted from uploaded code */
export interface CodeInventoryItem {
  objectName: string;
  type: 'Class' | 'Function Module' | 'Report' | 'Include' | 'Form Routine' | 'Interface' | 'Other';
  package?: string;
  module?: string;
  criticality: 'High' | 'Medium' | 'Low';
  lineStart?: number;
  lineEnd?: number;
  loc?: number;
  category?: string;
  businessDomain?: string;
}

/** Database table access detected in code */
export interface DataCouplingEntry {
  tableName: string;
  /**
   * `Reference` (since 2.11): the program depends on the table's definition —
   * `TABLES`, `TYPE kna1`, `INCLUDE STRUCTURE`, a logical-database node, a
   * global data object of another program — without reading or writing a row
   * itself (R29). It is neither a read nor a write; test for writes by name.
   */
  accessType: 'Read' | 'Write' | 'Read/Write' | 'Reference';
  isCustom: boolean;
  /**
   * Ownership has three answers, not two.
   * `isCustom` is a customer Z/Y name; `isStandard` is an SAP standard name; a
   * reserved-namespace name (`/ACME/T_ORDER`) is **neither** — it can belong to
   * SAP, to a partner or to the customer, and the name alone does not say
   * which (`code-assessment.ts` :219-231). Nothing downstream may read
   * `!isCustom` as "standard": that read made a write to `/ACME/T_ORDER` count
   * as a standard-table access and produced a RAP recommendation for custom
   * persistence. Test for standard by name.
   *
   * Optional only because entries stored before 2.16 do not carry it; readers
   * fall back to `!isCustom` for those and say so.
   */
  isStandard?: boolean;
  riskLevel: 'High' | 'Medium' | 'Low';
  recommendation: string;
  occurrences?: number;
  readCount?: number;
  writeCount?: number;
  lineNumbers?: number[];
  snippets?: string[];
  replacementConfidence?: 'Catalog Match' | 'Verified' | 'Candidate' | 'Needs Validation';
  /**
   * How the dependency is established, where that is not only ABAP SQL
   * (`lib/abap/table-dependencies.ts`). Absent on entries stored before 2.11 and
   * on entries read from ABAP SQL alone.
   */
  via?: Array<'open-sql' | 'dynamic-sql' | 'macro' | 'adbc' | 'logical-database' | 'type-reference' | 'program-global'>;
  /**
   * Set when every occurrence is only a *possible* target: a dynamic name the
   * source does not close (`FROM (p_tab)`) shows this value — a DEFAULT, a
   * literal assignment — and nothing more (R26). Lists the dynamic names.
   */
  possibleTargetOf?: string[];
  /**
   * Since engine 3.5.9, on an entry with established accesses: the dynamic
   * names through which a write (`possibleWriteOf`) or a read
   * (`possibleReadOf`) of this table is only possible. Such an access counts
   * in neither `accessType`, the counts nor `riskLevel`; the recommendation
   * names it. Absent where there is none, and on entries of earlier engines.
   */
  possibleWriteOf?: string[];
  possibleReadOf?: string[];
}


export interface AnalysisData {
  projectTitle: string;
  cleanCoreScore: number;
  summary: string;
  asIsContext: string;
  /**
   * The model's guess at how much SAP standard covers, written by analyses
   * before 3.0.21. No longer asked for and shown nowhere (owner decision
   * 22.10.2026: functional fit to the SAP standard is not measured). Optional
   * so a stored analysis that carries it still parses.
   */
  standardFit?: {
    potential: 'High' | 'Medium' | 'Low';
    targetStandardProcess: string;
    rationale: string;
  };
  gaps: Array<{
    title: string;
    severity: 'High' | 'Medium' | 'Low';
    strategy: string;
    rationale: string;
    complexity: 'High' | 'Medium' | 'Low';
  }>;
  recommendations: {
    keepCoreClean: string;
    decommissioning: string;
    cloudReadiness: string;
  };
  strategicNextSteps: string[];
  extensibilityRouting?: {
    recommendedRoute: typeof import('./sap-naming').SIDE_BY_SIDE_ROUTE | typeof import('./sap-naming').IN_APP_ROUTE;
    confidenceScore: number;
    rationale: string;
    targetArtifact: string;
    decisionTreeCheckpoints?: Array<{
      checkpointName: string;
      question: string;
      evaluation: string;
      resultState: 'In-App Preferred' | 'Side-by-Side Preferred' | 'Key-User Preferred' | 'Neutral';
      cleanCoreImpact: string;
    }>;
    comparativeAnalysis?: {
      inAppABAPCloud: {
        technicalFeasibility: 'Highly Compatible' | 'Partially Compatible' | 'Incompatible';
        fitDetails: string;
        pros: string[];
        cons: string[];
      };
      sideBySideBTP: {
        technicalFeasibility: 'Highly Compatible' | 'Partially Compatible' | 'Incompatible';
        fitDetails: string;
        pros: string[];
        cons: string[];
      };
    };
  };
  businessValueAnalysis?: {
    legacyAssetScore: number;
    technicalDebtLevel: 'Low' | 'Medium' | 'High';
    valueDrivers: string[];
    // No cost, savings or ROI field (roadmap step 0.4): nothing in an analysis rests on approved cost
    // assumptions, so it carries no money. Older stored analyses may still contain such fields; they are not read.
    plainEnglishActionPlan: string[];
  };
}

export interface DesignData {
  projectName: string;
  architectureOverview: {
    approachDescription: string;
    nodeFramework: string;
    runtimePlatform: string; // e.g. SAP BTP, AWS ECS, Google Cloud Run
  };
  nodeAppBlueprint: {
    projectStructure: Array<{ path: string; purpose: string }>;
    apiEndpoints: Array<{ path: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE'; description: string }>;
  };
  cloudServices: Array<{
    serviceName: string;
    purpose: string;
    npmPackages: string[];
  }>;
  dataSync: {
    patternName: string;
    description: string;
  };
  sapStandardApiMapping?: Array<{
    legacyTableOrFunction: string;
    sapStandardApiName: string;
    apiHubUrl: string;
    apiId: string;
    description: string;
  }>;
  securityHardening: Array<{
    category: string;
    requirement: string;
    packageOrConfig: string;
  }>;
  roadmap: Array<{
    phase: string;
    title: string;
    deliverables: string[];
  }>;
  /**
   * The SAP standard, RAP and CAP compared before the standard is ruled out
   * (roadmap 3.0.12, F14) — model text, stored as answered and read through
   * `readOptionComparison` (`lib/design-option-comparison.ts`). Absent on a
   * design written before.
   */
  optionComparison?: unknown;
}

export interface WorklistItem {
  id: string;
  title: string;
  category: 'Finding' | 'Functional Gap';
  level?: 'fully' | 'review' | 'out_of_scope';
  severity?: 'High' | 'Medium' | 'Low';
  location: string;
  recommendation: string;
  strategy?: string;
  status: 'open' | 'in_review' | 'signed_off';
  effort: 'Low' | 'Medium' | 'High';
  targetAnchor?: string;
  detail?: string;
}

export * from './types/analysis-run';



