import { sha256Hex } from '@/lib/artefact-digest';

/**
 * The source the analysis handover may restate — bound to the active signed run, and nothing else (release 3.5.5):
 * a source edited after the run is refused, never passed off as the signed one.
 *
 * Analyze binds the source to its run in `lib/signed-source.ts` (`signedSourceOf`): the project's source counts only
 * while it hashes to the digest the run signed. The handover holds to that binding and makes it stricter, because
 * its document says in so many words that it restates the signed run:
 *
 *   1. The digest is the run's own. `loadProjectAndHydrate` spreads the run document over the project, so the
 *      top-level `inputFingerprint` is the run's (`/api/runs/create` writes it into the run; the project document
 *      cannot carry one — `firestore.rules` allows no such key from a browser). `auditMetadata.inputFingerprint` is
 *      the server's mirror of the active run on the project document, which an invited reader reads (a reader may not
 *      read the run itself). Where both are present they must name the same digest; where they differ, the handover
 *      does not guess which one is the run's.
 *   2. The source on the project hashes to that digest.
 *   3. The evidence the server computed for the run was computed from that same source (`sourceSha256` of
 *      `GET /api/projects/{id}/evidence`), so the findings and the reading of the code are of one text.
 *
 * Anything else is refused with its reason, and no chapter is built from that source. Pure: no Firebase, no fetch.
 */
export type HandoverSourceRefusal =
  /** No source on the project. */
  | 'no-source'
  /** No active signed run. */
  | 'no-run'
  /** The run's fingerprint is not on record (neither the run's nor its mirror). */
  | 'no-fingerprint'
  /** The run's fingerprint and the project's mirror of it name different digests. */
  | 'fingerprints-differ'
  /** The source on the project no longer hashes to the digest the run signed. */
  | 'source-changed'
  /** The server's evidence was computed from another source than the one the run signed. */
  | 'evidence-differs';

export type HandoverSource =
  | { ok: true; source: string; fileName: string; sha256: string }
  | { ok: false; reason: HandoverSourceRefusal };

interface Fingerprint {
  sha256?: unknown;
  fileName?: unknown;
}

export interface HandoverSourceProject {
  legacyCode?: unknown;
  activeRunId?: unknown;
  /** The active run's fingerprint, spread over the project by `loadProjectAndHydrate`. */
  inputFingerprint?: Fingerprint | null;
  auditMetadata?: { inputFingerprint?: Fingerprint | null } | null;
}

const digestOf = (f: Fingerprint | null | undefined): string | null => (typeof f?.sha256 === 'string' && f.sha256 ? f.sha256 : null);

/**
 * `evidenceSha256`: the digest the evidence route reports, or `undefined` while it is not in yet (the source is then
 * bound on the run's digest alone, and checked again once the evidence arrives).
 */
export function handoverSourceOf(project: HandoverSourceProject | null, evidenceSha256?: string | null): HandoverSource {
  const source = typeof project?.legacyCode === 'string' ? project.legacyCode : '';
  if (!source.trim()) return { ok: false, reason: 'no-source' };
  if (typeof project?.activeRunId !== 'string' || !project.activeRunId) return { ok: false, reason: 'no-run' };
  const run = digestOf(project.inputFingerprint);
  const mirror = digestOf(project.auditMetadata?.inputFingerprint);
  if (!run && !mirror) return { ok: false, reason: 'no-fingerprint' };
  if (run && mirror && run !== mirror) return { ok: false, reason: 'fingerprints-differ' };
  const signed = (run ?? mirror) as string;
  if (sha256Hex(source) !== signed) return { ok: false, reason: 'source-changed' };
  if (evidenceSha256 !== undefined && evidenceSha256 !== signed) return { ok: false, reason: 'evidence-differs' };
  const named = (run ? project.inputFingerprint : project.auditMetadata?.inputFingerprint)?.fileName;
  return { ok: true, source, fileName: typeof named === 'string' && named ? named : 'source.abap', sha256: signed };
}

/** Why there is no handover, in a sentence for the page. */
export const HANDOVER_SOURCE_REFUSAL: Readonly<Record<HandoverSourceRefusal, string>> = Object.freeze({
  'no-source': 'This project has no source, so there is no analysis to hand over.',
  'no-run': 'There is no signed analysis run yet. Run the analysis in Analyze first.',
  'no-fingerprint': 'The signed run carries no fingerprint of its source, so the handover cannot tell which source it describes. Run the analysis again in Analyze.',
  'fingerprints-differ': 'The fingerprint of the signed run and the project\'s record of it name different sources, so nothing is restated. Run the analysis again in Analyze.',
  'source-changed': 'The source on this project changed after the signed run, so the handover would describe a source the run never saw. Run the analysis again in Analyze.',
  'evidence-differs': 'The evidence was computed from another source than the one the run signed, so nothing is restated. Reload the page; if it stays, run the analysis again in Analyze.',
});
