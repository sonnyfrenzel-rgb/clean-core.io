/**
 * Audit Pack Generator (v1.17.0)
 *
 * Generates an exportable ZIP containing structured evidence for
 * architecture governance reviews, compliance audits, and enterprise
 * decision documentation.
 *
 * v2.0: The pack (evidence files + manifest with SHA-256 hashes + HMAC-SHA256
 * signature) is generated and signed entirely server-side by
 * /api/audit-pack/create, so the signature attests to server content — not to
 * client-supplied hashes. The legacy /api/export/sign endpoint is retired (410).
 *
 * Security: This module never includes secrets, credentials, API keys,
 * or unmasked tenant URLs in the export. Only hashes, timestamps,
 * model identifiers, and architecture decisions are included.
 */

import { engineDigestLine } from '@/lib/engine-digest';
import type { Project, WorklistItem } from '@/lib/types';
import { APP_VERSION, APP_RELEASE_DATE } from '@/lib/version';
import { csvCell } from '@/lib/csv-formula';
import { formatTenPointScore } from '@/lib/score-scale';
import { buildEvidenceChain } from '@/lib/evidence-chain';
import { recordedProfileOf } from '@/lib/assessment-target';
import { profileCoverage, PROFILE_INPUT_ID } from '@/lib/assessment-profile';
import { INPUT_IDS } from '@/lib/input-manifest';
// The escaper the HTML/Word executive summary below uses at every interpolation.
// It is imported rather than defined here: one escaper, shared with the stage
// exports, and its output is unchanged, so the signed bytes of a pack issued
// before still verify. Project/user/AI-supplied fields (name, approver email,
// file name, …) must never be able to inject markup into an exported document.
import { escapeHtml } from '@/lib/export-safety';
// The look of the Word summary is the one every export shares (block D, D.28).
// It is presentation only: the style is not part of the signed generator input
// (`signedGeneratorInput` in `lib/audit-pack-build.ts`), and a pack verifies by
// the hashes in its manifest, not by being generated again, so every pack
// issued before this change still verifies.
import { EXPORT_WORD_CSS } from '@/lib/export-style';
import { BTP, BTP_FIRST, routeLabel } from '@/lib/sap-naming';
import { recommendedArchitecture } from '@/lib/project-commands';

interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
}

/**
 * A file the issuer placed in the archive without vouching for what it says.
 *
 * Its path and, from manifest version 3, the SHA-256 of the bytes that were
 * sealed are bound into the manifest hash (see `lib/audit-pack-canonical.ts`).
 * The digest used to be left out on purpose — it would read as a guarantee the
 * issuer cannot give — but the omission kept the wrong promise: a recipient
 * could rewrite `07-user-attested.md` from "sign-off: not given" into a
 * fabricated approval and every verifier still said the pack was authentic. The
 * digest says *which* self-declaration was in the archive; the `provenance`
 * label, the verifiers and this pack's own provenance file keep saying that
 * nobody vouches for whether it is true.
 *
 * `sha256` is absent on every pack sealed before 17.09.2026, which is why it is
 * optional and why those packs still verify.
 */
export interface AttestedFile {
  path: string;
  provenance: 'user-attested';
  sha256?: string;
}

/** The one user-attested file a pack carries today. */
export const USER_ATTESTED_FILE = '07-user-attested.md';

export interface AuditPackManifest {
  version: string;
  runId: string;
  projectId: string;
  generatedAt: string;
  engineVersion: string;
  sapApiCatalogVersion: string;
  files: ManifestFile[];
  /** Present since roadmap 0.12; absent on older packs. */
  attested?: AttestedFile[];
  /**
   * The handover chain's coverage — one row per link of *Requirement →
   * Decision → Receipt → Delivery artefact* (roadmap 8.5). Bound into the
   * signature from manifest format 4; absent on every pack sealed before it.
   */
  covers?: import('./evidence-chain').CoverEntry[];
  /**
   * The AI marking (roadmap 3.0.17, AI Act Art. 50(2)): which artefact of the
   * run a model wrote, with the statement. Bound into the signature from
   * manifest format 5; absent on every pack sealed before it.
   */
  aiGeneration?: import('./audit-pack-canonical').AuditPackAiGeneration;
  manifestHash: string;
  signed: boolean;
  signature: string;
  signatureError?: string;
  /**
   * The Ed25519 signature over the same `manifestHash` string the HMAC covers,
   * base64, and the id of the key that made it (first 16 hex characters of
   * SHA-256 over the raw public key). Present from manifest format 4.1 (now 5.1) when the
   * issuer has a key configured; absent otherwise — never empty.
   */
  signatureEd25519?: string;
  signingKeyId?: string;
  /** Informational only: no verifier follows it (the key document is fixed). */
  signingKeyUrl?: string;
  runHash?: string;
}

const ARCH_LABELS: Record<string, string> = {
  rap: 'In-App ABAP Cloud (RAP)',
  cap: `Side-by-Side ${BTP} (CAP)`,
  integration: 'SAP Integration Suite',
  event: 'SAP Event Mesh',
  retire: 'Retire / Decommission',
  // ADR-079: added, never renamed — a pack signed before keeps its bytes.
  keep: 'Keep',
  standard: 'Move to SAP standard',
  // Roadmap 3.0.19: added, never renamed.
  keyuser: 'Key-user extensibility (configured, no code)',
};

/**
 * Normalise a value for a Markdown table cell: collapse newlines, and
 * backslash-escape the pipe that would split the cell, the angle brackets that
 * open raw HTML or an autolink, and the square brackets that open a link or an
 * image. Most of these values are typed by the project owner (the name, the
 * approver, the override reason in `07-user-attested.md`), and a reviewer's
 * Markdown viewer must show them as text rather than render `<img src=…>` or
 * `![](https://…)` from them. The backslash itself
 * is escaped first, so a value cannot cancel an escape.
 */
function mdCell(value: unknown): string {
  return String(value ?? '—').replace(/\r?\n/g, ' ').replace(/[\\|<>[\]]/g, '\\$&').trim() || '—';
}

/**
 * The signed generators below read the run and nothing else.
 *
 * They used to print the target architecture, the architect's sign-off, the
 * approver and the project name — every one of them a field the owner writes
 * from the browser (`firestore.rules`, the update allowlist) — and the pack
 * hashed and signed the result, so a sign-off typed into a form came out the
 * other end as server-attested evidence. Those statements now live in
 * `07-user-attested.md`, whose name and bytes the signature binds (manifest
 * format 3 on) but whose statements nobody vouches for, and the signed files
 * say so where the statement used to be.
 */
/**
 * What the pack says about the model — roadmap 1.2.
 *
 * `mc?.provider || 'google-gemini'` and `mc?.model || '—'` were the old
 * answers, and both are claims nobody checked: the first named a provider for
 * a run that may never have called one, and the second put a dash in a table
 * cell, which reads as a measured blank rather than as "there was none". A run
 * whose `modelParticipation` is `none` says so in words; a run from before the
 * field existed says that nothing was recorded.
 */
type ModelCard = NonNullable<NonNullable<Project['auditMetadata']>['modelCard']>;
const NO_MODEL_TOOK_PART = 'None — deterministic evidence only';
const NOT_RECORDED = 'Not recorded';
/**
 * The third answer, and the one this pack could not give before: a narrative is
 * in the run and no model call was observed for it. Distinct from "not
 * recorded", which is what an old run says about a field it never had.
 */
const NOT_ESTABLISHED = 'Not established — the narrative was submitted with the run';

function modelProviderOf(mc: ModelCard | undefined): string {
  if (mc?.provider) return mc.provider;
  if (mc?.modelParticipation === 'none') return NO_MODEL_TOOK_PART;
  return mc?.modelParticipation === 'narrative' ? NOT_ESTABLISHED : NOT_RECORDED;
}

function modelIdOf(mc: ModelCard | undefined): string {
  if (mc?.model) return mc.model;
  if (mc?.modelParticipation === 'none') return NO_MODEL_TOOK_PART;
  return mc?.modelParticipation === 'narrative' ? NOT_ESTABLISHED : NOT_RECORDED;
}

/**
 * "No — platform key" answers a question that was never asked when no model ran.
 *
 * `byokUsed` is false both when the shared key was used and when no key was
 * used at all, so the line read as "we spent the platform key on this" for a
 * run that spent nothing. Whose key it was is only
 * a question once there was a call.
 */
function byokLineOf(mc: ModelCard | undefined): string {
  if (mc?.modelParticipation === 'none') return 'Not applicable — no model was called';
  // Whose key it was is a fact about a call. Where no call was observed, the
  // run's `byokUsed` says only whether BYOK was configured on the account at
  // the time, which is a different question, and this row has no business
  // answering it as though it were the same one.
  if (mc?.modelParticipation === 'narrative') return NOT_ESTABLISHED;
  return mc?.byokUsed ? 'Yes — user-provided API key' : 'No — platform key';
}

/**
 * The narrative's row in the provenance table.
 *
 * It said "model-generated" for every run, including one no model took part in
 * and one whose narrative arrived without a receipt — the class this file
 * exists to get right. The hash reference stands
 * where there is a narrative: `aiNarrativeMeta.responseHash` is inside the
 * run's signed payload; only the text (`analysis`) is outside it.
 */
function narrativeProvenanceRowOf(mc: ModelCard | undefined): string {
  if (mc?.modelParticipation === 'none') return 'AI narrative | none — no narrative was submitted for this run';
  const where = 'not in this pack; its SHA-256 is signed with the run';
  if (mc?.modelParticipation === 'narrative-attested') {
    return `AI narrative (${mdCell(modelIdOf(mc))}) | model-generated — a receipt for the model call was verified; ${where}`;
  }
  if (mc?.modelParticipation === 'narrative') {
    return `AI narrative | origin not established — submitted with the analysis, no verifiable record of a model call; ${where}`;
  }
  return 'AI narrative | origin not recorded — this run predates the record of where the narrative came from; not in this pack';
}

/**
 * The SAP API catalog revision the run was computed against.
 *
 * Read from the signed run first, then from the model card that mirrors it.
 * A run that recorded neither says so: the old fallback printed `2024.FPS02`,
 * a revision nothing had established, into a signed file.
 */
function catalogVersionOf(project: Project): string {
  const fromRun = (project as { sapApiCatalogVersion?: unknown }).sapApiCatalogVersion;
  if (typeof fromRun === 'string' && fromRun) return fromRun;
  return project.auditMetadata?.modelCard?.catalogVersion || NOT_RECORDED;
}

/**
 * Where the narrative came from — now an observation where there is one.
 *
 * This row used to be a disclaimer, and it had to be: the text arrived in the
 * request body, the model call happened in a separate request to `/api/gemini`
 * with nothing tying the two together, so the model identifier above named the
 * model the account was configured with and not one the server watched produce
 * this text. Stating that beside the claim was
 * better than not stating it, and it was still a claim nobody had checked.
 *
 * `/api/gemini` now issues a receipt over the account, the digest of the text it
 * returned, the model that served it and the time; `/api/runs/create` verifies
 * it against the narrative it was given and records a provider only when it
 * verifies (`lib/model-receipt.ts`). So there are three answers, and one of them
 * is finally a positive one.
 */
function narrativeOriginOf(mc: ModelCard | undefined): string {
  if (mc?.modelParticipation === 'none') return 'No narrative — nothing was submitted for this run';
  if (mc?.modelParticipation === 'narrative-attested') {
    return 'Observed — the platform issued a receipt for this text and the run route verified it';
  }
  if (mc?.modelParticipation === 'narrative') {
    return 'Not established — submitted with the analysis, with no verifiable record of a model call';
  }
  return NOT_RECORDED;
}

/**
 * The five bullets under "Usage Context" were a constant.
 *
 * They listed what a model had done — scoring, routing, transformation, test
 * generation — in every pack, including one whose own model card says no model
 * took part, and including runs whose later stages were never generated. Two of
 * the five were never true of any run: the Clean Core score and the
 * extensibility route are computed by the deterministic engine in
 * `lib/abap/`, before any model is involved, and a signed run recomputes both
 * server-side. A model card that credits a model for the engine's work is the
 * kind of sentence this pack exists to prevent.
 */
function usageContextOf(mc: ModelCard | undefined): string {
  if (mc?.modelParticipation === 'none') {
    return [
      'No model was called for this run. Everything in this pack was produced by the',
      'deterministic engine: the evidence report, the Clean Core score and the',
      'extensibility route are computed from the source, and the signed run carries',
      'the inputs they were computed from.',
      '',
      'Where a stage would have shown model-written text, the pack says so rather than',
      'leaving a gap.',
    ].join('\n');
  }
  const closing = [
    '',
    'Model output is a draft for human review. Architecture decisions require an',
    `explicit sign-off, and that sign-off is ${SEE_ATTESTED}.`,
  ];
  if (mc?.modelParticipation === 'narrative') {
    // The old text said "The model was used for written text on top of that",
    // which is the very claim the run could not make. A narrative is here; who
    // wrote it is not known, and the paragraph says that rather than crediting
    // a model the platform never saw.
    return [
      'The deterministic engine produced the evidence report, the Clean Core score and',
      'the extensibility route; these are recomputed on the server and covered by the',
      'signature.',
      '',
      'A written narrative is stored with this run and its origin was not established:',
      'no verifiable record of a model call for this text reached the run. It is not',
      'covered by the signature and nothing in this pack is derived from it.',
      ...closing,
    ].join('\n');
  }
  if (mc?.modelParticipation !== 'narrative-attested') {
    // A run from before model participation was recorded: the model card's
    // "Narrative origin" says Not recorded, and this paragraph must not credit
    // a model the record does not name.
    return [
      'The deterministic engine produced the evidence report, the Clean Core score and',
      'the extensibility route; these are recomputed on the server and covered by the',
      'signature.',
      '',
      'Whether a model wrote the narrative or later stages of this project was not',
      'recorded for this run, so this pack does not say that one did.',
      ...closing,
    ].join('\n');
  }
  return [
    'The deterministic engine produced the evidence report, the Clean Core score and',
    'the extensibility route; these are recomputed on the server and covered by the',
    'signature. The model was used for written text on top of that — the analysis',
    'narrative, and whichever later stages were generated in this project.',
    ...closing,
  ].join('\n');
}

const SEE_ATTESTED = `recorded in ${USER_ATTESTED_FILE} — the account holder's own statement, sealed but not confirmed`;

/**
 * The summary's title is "Audit Pack" (owner decision 01.10.2026; it read
 * "Compliance Audit Pack" before). The file is signed, so packs issued from now
 * on carry the new bytes under their own signature. Packs issued earlier keep
 * the old title and still verify: verification compares each file with the
 * digest its own manifest recorded, never with what this function writes today
 * (`tests/audit-pack-title.spec.ts`).
 */
export function generateExecutiveSummary(project: Project): string {
  const fp = project.auditMetadata?.inputFingerprint;
  const mc = project.auditMetadata?.modelCard;

  return `# Audit Pack — Executive Summary

> Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}
> This document is a machine-generated draft for review. It does not replace a formal architecture sign-off.

---

## Project Overview

| Field | Value |
|---|---|
| Project | ${mdCell(project.id)} |
| Run | ${mdCell(project.activeRunId)} |
| Run Status | ${mdCell(project.status || 'unknown')} |
| Clean Core Score | ${project.cleanCoreScore ?? '—'}/100 |
| Complexity Score | ${formatTenPointScore(project.complexityScore)} |
| Criticality Score | ${formatTenPointScore(project.criticalityScore)} |
| Engine Recommendation | ${mdCell(project.extensibilityRoute ? ARCH_LABELS[project.extensibilityRoute] || routeLabel(project.extensibilityRoute) : '—')} |
| Target Architecture & Sign-Off | ${SEE_ATTESTED} |
| Extensibility Route | ${mdCell(project.extensibilityRoute ? routeLabel(project.extensibilityRoute) : '—')} |

## Input Summary

| Field | Value |
|---|---|
| File Name | ${mdCell(fp?.fileName || '—')} |
| Object Type | ${mdCell(fp?.objectType || '—')} |
| Lines of Code | ${fp?.lineCount ?? '—'} |
| Input Size | ${fp?.byteSize ? `${(fp.byteSize / 1024).toFixed(1)} KB` : '—'} |
| SHA-256 Fingerprint | \`${mdCell(fp?.sha256 || '—')}\` |
| Upload Timestamp | ${mdCell(fp?.uploadedAt || '—')} |

## Engine Metadata

| Field | Value |
|---|---|
| Platform Version | ${mdCell(mc?.engineVersion || APP_VERSION)} |
| Engine Digest | ${mdCell(engineDigestLine(mc?.engineDigest))} |
| SAP API Catalog | ${mdCell(catalogVersionOf(project))} |
| Model Provider | ${mdCell(modelProviderOf(mc))} |
| Model | ${mdCell(modelIdOf(mc))} |
| BYOK Used | ${mdCell(byokLineOf(mc))} |
| Analysis Timestamp | ${mdCell(mc?.analysisTimestamp || '—')} |
| Design Timestamp | ${mdCell(mc?.designTimestamp || '—')} |
| Transformation Timestamp | ${mdCell(mc?.transformationTimestamp || '—')} |

---

## Audit Pack Disclaimer

This audit pack documents an automated modernization analysis. The results represent a technical and architectural decision aid. They do not replace a formal architecture sign-off, a data protection review, or a production SAP acceptance test.

Generated code is a draft for review — not a production-ready deliverable.
`;
}

export function generateExecutiveSummaryDoc(project: Project): string {
  const fp = project.auditMetadata?.inputFingerprint;
  const mc = project.auditMetadata?.modelCard;
  const score = project.cleanCoreScore ?? '—';
  const complexity = formatTenPointScore(project.complexityScore);
  const criticality = formatTenPointScore(project.criticalityScore);

  return `<html xmlns:o='urn:schemas-microsoft-com:office:office' 
      xmlns:w='urn:schemas-microsoft-com:office:word' 
      xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <title>Audit Pack — Executive Summary</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>${EXPORT_WORD_CSS}  </style>
</head>
<body>
  <h1>Audit Pack — Executive Summary</h1>
  <blockquote>
    Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}<br/>
    This document is a machine-generated draft for review. It does not replace a formal architecture sign-off.
  </blockquote>

  <h2>Project Overview</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 40%;">Field</th>
        <th style="width: 60%;">Value</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Project</td><td>${escapeHtml(project.id)}</td></tr>
      <tr><td>Run</td><td>${escapeHtml(project.activeRunId)}</td></tr>
      <tr><td>Run Status</td><td>${escapeHtml(project.status || 'unknown')}</td></tr>
      <tr><td>Clean Core Score</td><td>${score}/100</td></tr>
      <tr><td>Complexity Score</td><td>${complexity}</td></tr>
      <tr><td>Criticality Score</td><td>${criticality}</td></tr>
      <tr><td>Engine Recommendation</td><td>${escapeHtml(project.extensibilityRoute ? ARCH_LABELS[project.extensibilityRoute] || routeLabel(project.extensibilityRoute) : '—')}</td></tr>
      <tr><td>Target Architecture &amp; Sign-Off</td><td>${escapeHtml(SEE_ATTESTED)}</td></tr>
      <tr><td>Extensibility Route</td><td>${escapeHtml(project.extensibilityRoute ? routeLabel(project.extensibilityRoute) : '—')}</td></tr>
    </tbody>
  </table>

  <h2>Input Summary</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 40%;">Field</th>
        <th style="width: 60%;">Value</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>File Name</td><td>${escapeHtml(fp?.fileName || '—')}</td></tr>
      <tr><td>Object Type</td><td>${escapeHtml(fp?.objectType || '—')}</td></tr>
      <tr><td>Lines of Code</td><td>${fp?.lineCount ?? '—'}</td></tr>
      <tr><td>Input Size</td><td>${fp?.byteSize ? `${(fp.byteSize / 1024).toFixed(1)} KB` : '—'}</td></tr>
      <tr><td>SHA-256 Fingerprint</td><td><code>${escapeHtml(fp?.sha256 || '—')}</code></td></tr>
      <tr><td>Upload Timestamp</td><td>${escapeHtml(fp?.uploadedAt || '—')}</td></tr>
    </tbody>
  </table>

  <h2>Engine Metadata</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 40%;">Field</th>
        <th style="width: 60%;">Value</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Platform Version</td><td>${escapeHtml(mc?.engineVersion || APP_VERSION)}</td></tr>
      <tr><td>Engine Digest</td><td>${escapeHtml(engineDigestLine(mc?.engineDigest))}</td></tr>
      <tr><td>Model Provider</td><td>${escapeHtml(modelProviderOf(mc))}</td></tr>
      <tr><td>Model</td><td>${escapeHtml(modelIdOf(mc))}</td></tr>
      <tr><td>BYOK Used</td><td>${escapeHtml(byokLineOf(mc))}</td></tr>
      <tr><td>Analysis Timestamp</td><td>${escapeHtml(mc?.analysisTimestamp || '—')}</td></tr>
      <tr><td>Design Timestamp</td><td>${escapeHtml(mc?.designTimestamp || '—')}</td></tr>
      <tr><td>Transformation Timestamp</td><td>${escapeHtml(mc?.transformationTimestamp || '—')}</td></tr>
    </tbody>
  </table>

  <h2>Audit Pack Disclaimer</h2>
  <p>This audit pack documents an automated modernization analysis. The results represent a technical and architectural decision aid. They do not replace a formal architecture sign-off, a data protection review, or a production SAP acceptance test.</p>
  <p>Generated code is a draft for review — not a production-ready deliverable.</p>

  <div class="footer">
    Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}
  </div>
</body>
</html>`;
}

export function generateDecisionRecord(project: Project): object {
  return {
    projectId: project.id,
    runId: project.activeRunId,
    generatedAt: new Date().toISOString(),
    // The engine that made the run (`analyzerVersion`, inside its signature),
    // not the one exporting the pack; null for a run that recorded none.
    engineVersion: project.analyzerVersion || null,
    // The engine's side of the decision: deterministic router output from the
    // signed run. Confidence and justification are the router's, not a model's.
    recommendation: {
      engineRecommendation: project.originalRecommendation || project.extensibilityRoute || null,
      confidence: project.recommendationConfidence ?? null,
      justification: project.recommendationJustification || null,
    },
    // The human side — chosen target architecture, sign-off, approver, override
    // reason — is the account holder's own statement. It is written from the
    // browser and is not evidence, so it is not in this signed file. It is in
    // the attested file the manifest names, unsigned and labelled as such.
    architectReview: {
      attestationType: 'self-attested',
      recordedIn: USER_ATTESTED_FILE,
      signed: false,
    },
    scores: {
      cleanCoreScore: project.cleanCoreScore ?? null,
      complexityScore: project.complexityScore ?? null,
      criticalityScore: project.criticalityScore ?? null,
    },
  };
}

/**
 * Human-readable Architecture Decision Record (Markdown) — the "why RAP not CAP,
 * why object X transformed and Y deferred" artifact, bound to the run's evidence.
 * Reuses the same decision data as generateDecisionRecord, formatted as a standard ADR.
 */
export function generateArchitectureDecisionRecord(project: Project): string {
  const recommended = project.originalRecommendation || project.extensibilityRoute;
  const original = recommended ? (ARCH_LABELS[recommended] || recommended) : '—';
  const confidence = project.recommendationConfidence != null ? `${project.recommendationConfidence}%` : '—';
  const fp = project.auditMetadata?.inputFingerprint;
  const mc = project.auditMetadata?.modelCard;
  const worklist: WorklistItem[] = project.worklist || [];
  const lvlOf = (w: WorklistItem) => {
    // The signed run writes the engine's own levels (`app/api/runs/create`):
    // `not-supported` for a Critical/High finding, `partial` for the rest. Both
    // need an expert, and neither may fall out of the record.
    const level = w.level as string | undefined;
    if (level === 'not-supported' || level === 'partial') return 'review';
    return level || (w.status === 'signed_off' ? 'fully' : w.status === 'in_review' ? 'review' : 'open');
  };
  const fully = worklist.filter((w) => lvlOf(w) === 'fully');
  const review = worklist.filter((w) => lvlOf(w) === 'review');
  const oos = worklist.filter((w) => w.level === 'out_of_scope');
  const list = (items: WorklistItem[]) =>
    items.length
      ? items.map((w) => `- **${mdCell(w.title)}** (${w.severity || w.effort || '—'}) — ${mdCell(w.recommendation)}${w.location ? ` — at ${mdCell(w.location)}` : ''}`).join('\n')
      : '_None._';

  return `# Architecture Decision Record — ${mdCell(fp?.fileName || project.id)}

> Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}.
> A machine-assisted decision record for review — it does not replace a formal, governed architecture sign-off.
> This file is signed and holds the engine's recommendation and its evidence. The architect's decision and sign-off are ${SEE_ATTESTED}.

| Field | Value |
|---|---|
| Run | ${mdCell(project.activeRunId)} |
| Engine recommendation | ${mdCell(original)} |
| Confidence | ${confidence} |
| Decision & sign-off | ${SEE_ATTESTED} |
| Clean Core / Complexity / Criticality | ${project.cleanCoreScore ?? '—'} / ${project.complexityScore ?? '—'} / ${project.criticalityScore ?? '—'} |

## Context

${fp ? `Analysis of "${mdCell(fp.fileName || 'uploaded ABAP')}" (${mdCell(fp.objectType || 'object')}, ${fp.lineCount ?? '—'} LOC). ` : ''}The deterministic evidence engine classified the custom code against SAP Clean Core extensibility guidelines and routed it to a target track before any AI narrative was generated.

## Recommendation

The engine routed this object to **${mdCell(original)}**. Whether that recommendation was adopted, overridden or is still open is ${SEE_ATTESTED}.

## Rationale

${mdCell(project.recommendationJustification || 'Derived from the deterministic evidence — data coupling, released-API usage and transaction semantics.')} (Confidence: ${confidence}.)

## Considered options

- **In-App ABAP Cloud (RAP)** — extend within the S/4HANA boundary on released APIs.
- **Side-by-Side (CAP) on ${BTP_FIRST}** — decoupled Node.js/TypeScript services, upgrade-safe.
- **Integration Suite / Event Mesh / Retire** — for middleware, asynchronous, or deprecation cases.

## Scope & consequences

**Transformed / fully mapped — ${fully.length}**
${list(fully)}

**Needs expert review — ${review.length}**
${list(review)}

**Out of scope / deferred — ${oos.length}**
${list(oos)}

## Evidence

- Extensibility route: ${mdCell(project.extensibilityRoute ? routeLabel(project.extensibilityRoute) : original)}
- Engine: ${mdCell(mc?.engineVersion || APP_VERSION)} · SAP catalog: ${mdCell(catalogVersionOf(project))}
- Bound to the immutable, HMAC-signed analysis run — the findings behind this decision are reproducible.

## Limitations

- Generated content is a draft for architect review — not a production-ready deliverable or a certified SAP acceptance.
- The sign-off, where one exists, is self-attested (from the signed-in user's session), not a formally governed organizational approval — and it is not in this file.
- Dynamic ABAP, Dynpro / screen flows and kernel calls are flagged, not auto-resolved.

*Generated by Clean-Core.io ${APP_VERSION}.*
`;
}

/**
 * The findings of the signed run: the engine's findings from the run's
 * worklist (grouped per kind and object, with their line anchors), then the
 * run's data coupling. Both come from the run; the A-D grade is never here.
 */
export function generateFindingsCsv(project: Project): string {
  const header = 'Kind,Item,Severity,Location,Access Type,Is Custom,Recommendation';
  const findings = (project.worklist || []).filter((w) => w && w.category === 'Finding');
  const entries = project.dataCoupling || [];
  if (findings.length === 0 && entries.length === 0) return `${header}\n(No engine findings or data coupling entries detected)\n`;

  const rows = [
    ...findings.map((w) => ['Engine finding', w.title, w.severity, w.location, '', '', w.recommendation]),
    ...entries.map((e) => ['Data coupling', e.tableName, e.riskLevel, '', e.accessType, e.isCustom ? 'Yes' : 'No', e.recommendation]),
  ].map((cells) => cells.map(csvCell).join(','));
  return [header, ...rows].join('\n') + '\n';
}

export function generateModelCard(project: Project): string {
  const mc = project.auditMetadata?.modelCard;
  return `# Model Card — AI Component Documentation

> This document identifies the AI components involved in the analysis and transformation.

## Model Information

| Field | Value |
|---|---|
| Model Provider | ${modelProviderOf(mc)} |
| Model Identifier | ${modelIdOf(mc)} |
| Platform Version | ${mc?.engineVersion || APP_VERSION} |
| Engine Digest | ${mdCell(engineDigestLine(mc?.engineDigest))} |
| SAP API Catalog | ${mdCell(catalogVersionOf(project))} |
| BYOK (Bring Your Own Key) | ${byokLineOf(mc)} |
| Narrative origin | ${narrativeOriginOf(mc)} |

## Processing Timestamps

| Stage | Timestamp |
|---|---|
| Analysis | ${mc?.analysisTimestamp || '—'} |
| Design | ${mc?.designTimestamp || '—'} |
| Transformation | ${mc?.transformationTimestamp || '—'} |

## Usage Context

${usageContextOf(mc)}
`;
}

export function generateKnownLimitations(): string {
  return `# Known Limitations

> This document lists known limitations of the automated analysis and transformation engine.

## Static Analysis Constraints

- **Dynamic ABAP calls** (e.g., \`CALL FUNCTION func_name\` with variable names) cannot be fully resolved statically.
- **Dynpro / Screen Flows** are not 1:1 cloud-capable. UI5/Fiori migration requires separate design work.
- **Batch Input scenarios** require manual process redesign — they cannot be automatically converted.
- **Unreleased APIs** detected during mapping must not be used in production without SAP confirmation.

## Data Access Constraints

- **Direct table write operations** (INSERT, UPDATE, DELETE on standard tables) require explicit architecture approval.
- **Custom table dependencies** need manual classification (operational data vs. configuration vs. master data).
- **Cross-system RFC/IDoc dependencies** are flagged but not automatically migrated.

## Code Quality Constraints

- **Generated code is a draft** — it is not a production-approved deliverable.
- **Business semantics** may be misinterpreted without domain expert review.
- **Test coverage** is estimated, not measured. ABAP-Unit / Node.js tests must be executed in a real sandbox.
- **Performance characteristics** (e.g., mass data processing, parallel execution) are not validated.

## Compliance Constraints

- This analysis does not constitute a formal security audit.
- Data protection classification (personal data, financial data) requires a dedicated DPO review.
- Tenant connections are restricted to sandbox systems — production access is not supported.

---

*Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}*
`;
}

/**
 * F-04: Provenance manifest. The pack signature (HMAC, and Ed25519 where a
 * signing key is configured) proves the *integrity* of the
 * generated package (these exact bytes were produced server-side and not altered
 * afterwards) — it does NOT by itself prove every value was deterministically
 * computed by the server. This file labels each evidence file and headline field
 * by provenance class, so an auditor can separate deterministic facts from
 * model-generated drafts and self-attested inputs.
 */
export function generateProvenanceManifest(project: Project): string {
  const mc = project.auditMetadata?.modelCard;
  return `# Provenance & Evidence Classes

> Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()}.

The signature in \`manifest.json\` (HMAC-SHA256, plus Ed25519 where the issuing instance has a signing key) protects the **integrity** of this package —
that these exact bytes were generated server-side and have not been altered since.
It does **not**, on its own, attest that every value was deterministically computed
by the server. Use the classes below to separate deterministic facts from
model-generated drafts and user-attested inputs.

**Provenance classes**

- \`server-computed\` — deterministic engine output: parser findings, SHA-256 hashes, catalog lookup, scores.
- \`model-generated\` — AI narrative / justification by the language model named in the model card (provider, model and whose key); a draft for review, not a fact.
- \`user-attested\` — supplied or confirmed in the signed-in user's own session (self-attested), not independently verified.
- \`static\` — fixed disclaimer / limitations text.

**Per-file provenance**

| Evidence file | Provenance class(es) |
|---|---|
| 00-executive-summary.md / .doc | server-computed (scores, fingerprint, engine recommendation) |
| 01-input-fingerprint.json | server-computed |
| 02-decision-record.json | server-computed (scores, deterministic router recommendation and rationale) |
| 03-findings.csv | server-computed |
| 04-model-card.md | server-computed |
| 05-known-limitations.md | static |
| 06-architecture-decision-record.md | server-computed (evidence, engine recommendation, worklist from the signed run) |
| ${INPUT_MANIFEST_FILE} | server-computed (the inputs the run bound itself to, with revision and hash) |
| ${EVIDENCE_CHAIN_FILE} | server-computed (the handover chain, and the reason under every link this pack cannot fill). The same coverage rows are in \`covers[]\` in manifest.json, inside the signed string. |
| ${USER_ATTESTED_FILE} | **user-attested — nobody vouches for what it says.** Project name, chosen target architecture, sign-off, approver, override reason, workflow status. The manifest binds the file's name and the SHA-256 of the bytes that were sealed, so you can tell it has not been rewritten since; it does not make the statement in it true. |
| manifest.json | server-computed (file hashes, manifest hash, HMAC / Ed25519 signature, attested file names) |

**Headline field provenance**

| Field | Class |
|---|---|
| Clean Core / Complexity / Criticality scores | server-computed |
| Input SHA-256 fingerprint, lines of code | server-computed |
| Input manifest (source, catalog, rule set, deployment target, engine, narrative model) | server-computed — signed with the run |
| Data-coupling findings | server-computed |
| Target-architecture route (RAP/CAP/…) | server-computed (deterministic router) |
| Router rationale in 02 / 06 | server-computed (deterministic router) |
| ${narrativeProvenanceRowOf(mc)} |
| Project name, target architecture, architect sign-off / approver / override reason | user-attested — in ${USER_ATTESTED_FILE}; its bytes are sealed, its statements are not confirmed |
| HMAC / Ed25519 signature | server-computed integrity seal over the manifest hash |

This is a decision-support package, not a certification. Model-generated and
user-attested content must be validated by a qualified reviewer.
`;
}

/** The pack's record of what the run was computed from. Signed. */
export const INPUT_MANIFEST_FILE = '08-input-manifest.json';

/**
 * Roadmap 7.10 - the target profile, as the receipt carries it: the profile the
 * run signed, what the result may claim (`covered` or `unconfirmed`, with every
 * reason as a sentence) and the subject hash. A run signed before 7.10 says so
 * - `recorded: false` - rather than being given a profile by the pack.
 */
function targetProfileSection(project: Project): Record<string, unknown> {
  const profile = recordedProfileOf(project);
  if (!profile) {
    return {
      recorded: false,
      note:
        'This run was signed before runs recorded the target profile they were assessed against. ' +
        'Its deployment target is in the inputs above where the run recorded one; release, language versions ' +
        'and catalog snapshot are not determined.',
    };
  }
  const coverage = profileCoverage(profile);
  return {
    recorded: true,
    claim: coverage.state === 'covered' ? 'confirmed' : 'unconfirmed',
    coverage: coverage.state,
    reasons: coverage.gaps
      .filter((g) => g.severity !== 'notes')
      .map((g) => ({ code: g.code, subject: g.subject, sentence: g.sentence })),
    // What the owner did not state - a note, not a reason the claim is weaker.
    notes: coverage.gaps
      .filter((g) => g.severity === 'notes')
      .map((g) => ({ code: g.code, subject: g.subject, sentence: g.sentence })),
    subject: typeof project.assessmentSubject === 'string' ? project.assessmentSubject : null,
    profile,
  };
}

/**
 * Roadmap 0.5 — the run's `inputs[]`, as the pack carries them.
 *
 * `01-input-fingerprint.json` names one input, the source. Everything else the
 * findings depend on — the SAP catalog revision, the rule set, the deployment
 * target, the engine build, the model that wrote the narrative — was scattered
 * across prose in three other files, and a reader who wanted to know whether two
 * packs were comparable had to diff those. This file is the list, with each
 * input's revision, how the run held it, and its digest.
 *
 * A run signed before 0.5 has no manifest. The file then says so rather than
 * being omitted: a pack whose file list changes shape between releases is a pack
 * whose reader has to guess, and "not recorded" is a fact worth signing.
 */
export function generateInputManifestFile(project: Project): string {
  const m = project.inputManifest;
  // The pack route compares the source only when the run carries its digest
  // (`runData.inputFingerprint?.sha256`, app/api/audit-pack/create/route.ts);
  // the signed note must not claim a comparison that did not happen.
  const runDigest = (project as { inputFingerprint?: { sha256?: unknown } }).inputFingerprint?.sha256;
  const sourceCompared = typeof runDigest === 'string' && runDigest.length > 0;
  const body = m
    ? {
        recorded: true,
        manifestVersion: m.manifestVersion,
        revision: m.revision,
        hash: m.hash,
        inputs: m.inputs,
      }
    : {
        recorded: false,
        // A run signed before the input manifest existed (owner decision 18.10.2026).
        note:
          'This run was signed before the input manifest existed. ' +
          'Its inputs can only be read from the individual fields of the run: the source fingerprint ' +
          'in 01-input-fingerprint.json, the engine and catalog versions in 04-model-card.md. ' +
          'When this pack was made, only the source was compared with the signed run, and only where ' +
          '01-input-fingerprint.json carries its digest. The other inputs (the deployment target, the SAP ' +
          'catalog, the rule set and the target profile) were not checked.',
        checkedWhenPacked: sourceCompared ? [INPUT_IDS.source] : [],
        notCheckedWhenPacked: [
          ...(sourceCompared ? [] : [INPUT_IDS.source]),
          INPUT_IDS.deployment,
          INPUT_IDS.catalog,
          INPUT_IDS.ruleset,
          PROFILE_INPUT_ID,
        ],
      };
  return JSON.stringify(
    {
      about:
        'What the signed run was computed from. `binding: "value"` means the run read the bytes and `sha256` ' +
        'is their digest; `binding: "reference"` means the run held the input by name and `sha256` is the digest ' +
        'of `id@revision`, which says which revision was bound and not that the bytes were read. ' +
        '`dataClass` follows the four classes of the data model: source-artefact, transaction-data, derivation, ' +
        'secret-identity — a secret is never recorded here.',
      projectId: project.id ?? null,
      runId: project.activeRunId ?? null,
      ...body,
      targetProfile: targetProfileSection(project),
    },
    null,
    2,
  );
}

/** The pack's record of the handover chain and of what the signature covers. Signed. */
export const EVIDENCE_CHAIN_FILE = '09-evidence-chain.json';

/**
 * Roadmap 8.5 — *Requirement → Decision → Receipt → Delivery artefact*, and the
 * reason under every link the pack cannot fill.
 *
 * The verdicts are decided in `lib/evidence-chain.ts`; this function only
 * writes them down, from the signed generator input and nothing else. `covers[]`
 * in `manifest.json` carries the same rows in the string the signature covers,
 * so a reader who has only the manifest sees which links are signed and a reader
 * who opens the archive sees why the others are not.
 */
export function generateEvidenceChainFile(project: Project): string {
  const chain = buildEvidenceChain({
    projectId: project.id ?? '',
    runId: project.activeRunId ?? '',
    inputManifest: project.inputManifest,
    sourceSha256: project.auditMetadata?.inputFingerprint?.sha256,
    modelParticipation: project.auditMetadata?.modelCard?.modelParticipation,
  });
  return JSON.stringify(
    {
      about:
        'The handover chain of this pack: Requirement → Decision → Receipt → Delivery artefact. ' +
        '`coverage` says what the signature does for each link — `signed` (a server-generated file under `files`, ' +
        'its bytes covered), `attested` (the account holder\'s own statement under `attested`: the name and, from ' +
        'manifest format 3, the sealed bytes are bound, but nobody vouches for what it says), `not-determined` ' +
        '(this pack carries no record of the link, and `reason` says why). The same rows are in `covers[]` in ' +
        'manifest.json, inside the string the signature covers. A link is never omitted: an open link is a named ' +
        'hole, not a shorter chain.',
      projectId: project.id ?? null,
      runId: project.activeRunId ?? null,
      ...chain,
    },
    null,
    2,
  );
}

/**
 * What the account holder stated, as they stated it.
 *
 * Everything here is written from the browser by the project owner — the
 * update allowlist in `firestore.rules` names each field — and none of it is
 * checked by anyone else. It is kept out of the signed files for that reason
 * and put here, in one place, with the label on the tin. Roadmap 0.7 moves
 * these fields behind server-validated commands; once a sign-off is a
 * server-written event, it can be signed.
 */
export interface UserAttestations {
  name?: string;
  status?: string;
  targetArchitecture?: string;
  approvedByArchitect?: boolean;
  approvedBy?: string;
  architectSignOffAt?: unknown;
  architectJustifiedOverride?: string;
  /**
   * ADR-094 — testing closed by the owner without a passing run, as one
   * sentence (`closureSentence`). The account's word, never a test result:
   * it stands here, outside the signature, and in no signed file.
   */
  testingClosure?: string;
}

export function generateUserAttestations(
  a: UserAttestations,
  bound: { projectId: string; runId: string; engineRecommendation?: string },
): string {
  const arch = a.targetArchitecture ? ARCH_LABELS[a.targetArchitecture] || a.targetArchitecture : 'Not chosen';
  const recommended = bound.engineRecommendation ? ARCH_LABELS[bound.engineRecommendation] || bound.engineRecommendation : '—';
  // One vocabulary before comparing: the run stores the router's route name
  // ('In-App (ABAP Cloud)'), the sign-off an architecture code ('rap'). The
  // translation is the one `approve-architecture` applies; an unknown
  // recommendation is not an override.
  const recommendedCode = recommendedArchitecture({ originalRecommendation: bound.engineRecommendation });
  const overridden = !!a.targetArchitecture && recommendedCode !== null && a.targetArchitecture !== recommendedCode;
  let signOffAt = '—';
  if (a.architectSignOffAt) {
    const ms =
      typeof a.architectSignOffAt === 'string'
        ? Date.parse(a.architectSignOffAt)
        : typeof (a.architectSignOffAt as { toMillis?: () => number }).toMillis === 'function'
          ? (a.architectSignOffAt as { toMillis: () => number }).toMillis()
          : NaN;
    signOffAt = Number.isFinite(ms) ? new Date(ms).toISOString() : 'unreadable';
  }

  return `# User-Attested Statements

> Generated by Clean-Core.io ${APP_VERSION} on ${new Date().toISOString()} for project ${mdCell(bound.projectId)}, run ${mdCell(bound.runId)}.

**What this file says is not covered by the pack's signature.** The signature binds its
name and the SHA-256 of these bytes, so a reader can see it was in the archive when the
pack was sealed and has not been rewritten since; nobody vouches for what it says. Every value below was entered or confirmed by the signed-in account holder in
their own session — a self-declaration, not an organisational mandate and not a finding
of the engine. The signed files (00–06) hold the evidence; this one holds the decision.

| Statement | Value |
|---|---|
| Project name | ${mdCell(a.name)} |
| Workflow status | ${mdCell(a.status)} |
| Target architecture chosen | ${mdCell(arch)}${overridden ? ` — overrides the engine's recommendation (${mdCell(recommended)})` : ''} |
| Engine recommendation (from the signed run, for comparison) | ${mdCell(recommended)} |
| Architect sign-off | ${a.approvedByArchitect ? 'given (self-attested)' : 'not given'} |
| Approver | ${mdCell(a.approvedBy)} |
| Sign-off timestamp | ${mdCell(signOffAt)} |
| Override justification | ${mdCell(a.architectJustifiedOverride)} |
${a.testingClosure ? `| Testing closed without a passing run (not verified) | ${mdCell(a.testingClosure)} |
` : ''}
To rely on any of this, obtain it from the person named above through your own
governance process. To check the evidence, verify the pack: the files the signature
covers are listed under \`files\` in \`manifest.json\`; this one is listed under
\`attested\`.
`;
}

/**
 * Generates an Audit Pack as a ZIP blob.
 *
 * v2.0: Delegates entirely to the server-authoritative /api/audit-pack/create,
 * which generates the evidence files, hashes them, and HMAC-signs the manifest
 * server-side. The client only downloads the resulting ZIP.
 *
 * @param project  Hydrated project (includes active run data)
 * @param idToken  Firebase ID token for authenticating the sign request
 */
export async function generateAuditPack(project: Project, idToken: string): Promise<Blob> {
  // v1.20 §5 — Server-authoritative audit-pack generation.
  // The pack (evidence files + signed manifest) is generated and signed entirely
  // server-side from the immutable run, so the signature attests to server content,
  // not to client-supplied file hashes. The client only downloads the result.
  const projectId = (project as any).id || '';
  const runId = project.activeRunId;
  if (!runId) {
    throw new Error('Cannot generate Audit Pack without an active analysis run. Please re-run the analysis first.');
  }

  const res = await fetch('/api/audit-pack/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ projectId }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => 'Unknown error');
    // The route answers in JSON; a refusal (409) carries a sentence meant for
    // the reader, which used to arrive wrapped in its own braces and quotes.
    let message = errText;
    try {
      const parsed = JSON.parse(errText);
      if (parsed && typeof parsed.error === 'string') message = parsed.error;
    } catch { /* not JSON — show it as it came */ }
    throw new Error(`Audit pack generation failed (${res.status}): ${message}`);
  }

  return await res.blob();
}
