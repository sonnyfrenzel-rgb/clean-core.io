/**
 * scripts/sync-cloudification-repo.ts
 *
 * Fetches the SAP Cloudification Repository JSON (release-specific), normalizes
 * it and writes a compact artifact to lib/abap/generated/.
 *
 * Usage:
 *   npx tsx scripts/sync-cloudification-repo.ts                          # syncs 'latest'
 *   npx tsx scripts/sync-cloudification-repo.ts pce-latest               # syncs a PCE file
 *   npx tsx scripts/sync-cloudification-repo.ts classifications-partner  # the partner directory
 *   npx tsx scripts/sync-cloudification-repo.ts all                      # every SHIPPED registry entry
 *   npx tsx scripts/sync-cloudification-repo.ts --resolve-commit         # prints the commit `main` is at
 *
 * Every file is fetched at ONE commit (since 13.12.2026): `CR_COMMIT` when set
 * (40 hex characters — the weekly workflow resolves it once per run, so all
 * files of one run come from the same upstream state), otherwise the commit
 * `main` is at when the run starts. The commit is written into each artifact's
 * `meta.commit` with the content.
 *
 * A file the registry names that SAP no longer serves fails the run with a
 * message naming the file and the commit — never a silently missing catalog
 * (SAP renamed "BTP ABAP Environment" to "BAIP ABAP Environment" on
 * 23.11.2026; that commit touched only the viewer, no synced file, and the next
 * rename may not). The same holds for a partner file an earlier sync took in
 * and SAP no longer lists: the run stops, and `CR_ACCEPT_REMOVED_PARTNER_FILES`
 * (comma-separated file names) is how a reviewed removal is let through.
 *
 * Designed to run in CI (see .github/workflows/sync-catalog.yml): when the
 * generated artifact changes, the workflow pushes it to the branch
 * `chore/sync-cloudification-repo` (no pull request since 2026-09-14), from
 * where it is reviewed and brought in through `dev` — so every catalog update
 * is reviewed, versioned and lands in the Audit Pack traceability chain.
 */

import { createHash } from 'crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import path from 'path';
import {
  RELEASE_FILES,
  CLASSIFICATION_RELEASES,
  PARTNER_RELEASE,
  PARTNER_DIR_PATH,
  PARTNER_FILE_NAME,
  PARTNER_TEMPLATE_FILE,
  CR_REPO,
  rawUrlAtCommit,
  normalizeCrFile,
  normalizeClassificationFile,
  normalizePartnerFiles,
  partnerDirectoryDigestInput,
  deriveReleasedClasses,
  deriveReleasedInterfaces,
  RELEASED_CLASSES_FILE,
  RELEASED_INTERFACES_FILE,
  type CloudificationArtifact,
  type CrFile,
  type CrClassificationFile,
  type RawPartnerFile,
} from '../lib/abap/cloudification-repo';
import { SHIPPED_CATALOG_SNAPSHOTS } from '../lib/assessment-profile';

const DEFAULT_OUT_DIR = path.resolve(__dirname, '../lib/abap/generated');
const COMMIT_RE = /^[0-9a-f]{40}$/;

export type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export interface SyncDeps {
  fetch: Fetcher;
  outDir: string;
  commit: string;
  /** Partner files whose removal upstream was reviewed and may be taken over. */
  acceptRemovedPartnerFiles?: ReadonlySet<string>;
  log?: (line: string) => void;
}

/** A file the registry (or an earlier sync) names that SAP does not serve at this commit. */
export class UpstreamFileMissing extends Error {
  constructor(what: string, url: string, commit: string, status: number) {
    super(
      `SAP's repository does not serve ${what} at commit ${commit} (HTTP ${status}: ${url}). ` +
        `It was renamed or removed upstream - nothing was written. Check https://github.com/${CR_REPO}/tree/${commit}/src ` +
        `and update RELEASE_FILES in lib/abap/cloudification-repo.ts (or remove the shipped artifact on purpose).`,
    );
    this.name = 'UpstreamFileMissing';
  }
}

/** The commit `main` is at, from the GitHub API (one request, no token). */
export async function resolveCommit(fetcher: Fetcher, env: Record<string, string | undefined> = process.env): Promise<string> {
  const pinned = (env.CR_COMMIT || '').trim();
  if (pinned) {
    if (!COMMIT_RE.test(pinned)) throw new Error(`CR_COMMIT must be a full 40-character commit sha, got '${pinned}'.`);
    return pinned;
  }
  const url = `https://api.github.com/repos/${CR_REPO}/commits/main`;
  const res = await fetcher(url, { headers: githubApiHeaders({ Accept: 'application/vnd.github.sha', 'User-Agent': 'catalog-sync' }) });
  if (!res.ok) throw new Error(`Could not resolve the commit of ${CR_REPO}@main (HTTP ${res.status}).`);
  const sha = (await res.text()).trim();
  if (!COMMIT_RE.test(sha)) throw new Error(`Unexpected answer resolving ${CR_REPO}@main: '${sha.slice(0, 60)}'.`);
  return sha;
}

/**
 * Headers for a call to api.github.com: the workflow's read-only GITHUB_TOKEN where set — unauthenticated calls share
 * the runners' IP limit of 60 an hour and failed with HTTP 403 (14.12.2026). Sent to api.github.com only.
 */
export function githubApiHeaders(base: Record<string, string>, env: Record<string, string | undefined> = process.env): Record<string, string> {
  const token = (env.GITHUB_TOKEN || '').trim();
  return token ? { ...base, Authorization: `Bearer ${token}` } : base;
}

async function fetchText(deps: SyncDeps, what: string, url: string): Promise<string> {
  const res = await deps.fetch(url);
  if (res.status === 404) throw new UpstreamFileMissing(what, url, deps.commit, res.status);
  if (!res.ok) throw new Error(`Fetch failed (${res.status}) for ${url}`);
  return res.text();
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

function parseJson(text: string, url: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON from ${url}: ${(e as Error).message}`);
  }
}

/** The partner directory at the commit: every accepted file, fetched and digested. */
async function fetchPartnerFiles(deps: SyncDeps): Promise<RawPartnerFile[]> {
  const listUrl = `https://api.github.com/repos/${CR_REPO}/contents/${PARTNER_DIR_PATH}?ref=${deps.commit}`;
  const res = await deps.fetch(listUrl, { headers: githubApiHeaders({ Accept: 'application/vnd.github+json', 'User-Agent': 'catalog-sync' }) });
  if (res.status === 404) throw new UpstreamFileMissing(`the partner directory ${PARTNER_DIR_PATH}`, listUrl, deps.commit, 404);
  if (!res.ok) throw new Error(`Listing ${PARTNER_DIR_PATH} failed (${res.status}) for ${listUrl}`);
  const listing = parseJson(await res.text(), listUrl);
  if (!Array.isArray(listing)) throw new Error(`Unexpected listing of ${PARTNER_DIR_PATH} - expected an array.`);
  const names = listing
    .filter((e): e is { name: string; type: string } => Boolean(e) && typeof (e as { name?: unknown }).name === 'string')
    .filter((e) => e.type === 'file')
    .map((e) => e.name)
    .sort();
  const out: RawPartnerFile[] = [];
  for (const name of names) {
    if (name === PARTNER_TEMPLATE_FILE) continue;
    if (!PARTNER_FILE_NAME.test(name)) {
      deps.log?.(`[sync] ${PARTNER_RELEASE}: ignoring '${name}' (not objectClassifications_<NAMESPACE>.json)`);
      continue;
    }
    const url = `https://raw.githubusercontent.com/${CR_REPO}/${deps.commit}/${PARTNER_DIR_PATH}/${name}`;
    const text = await fetchText(deps, `partner file ${name}`, url);
    out.push({ file: name, raw: parseJson(text, url), sha256: sha256(text) });
  }
  if (out.length === 0) throw new Error(`The partner directory at ${deps.commit} holds no partner file - refusing to write an empty artifact.`);
  return out;
}

/** Whether the new artifact says the same as the committed one, apart from when and at which commit it was fetched. */
function sameContent(prevText: string, next: CloudificationArtifact): boolean {
  let prev: CloudificationArtifact;
  try {
    prev = JSON.parse(prevText);
  } catch {
    return false;
  }
  const strip = (a: CloudificationArtifact) => {
    const { fetchedAt: _f, commit: _c, ...meta } = a.meta;
    void _f;
    void _c;
    return JSON.stringify({ meta, entries: a.entries });
  };
  return strip(prev) === strip(next);
}

/** Sync one registry entry. Returns true when something was written. */
export async function syncOne(release: string, deps: SyncDeps): Promise<boolean> {
  const log = deps.log ?? (() => {});
  const url = RELEASE_FILES[release];
  if (!url) throw new Error(`Unknown release '${release}'. Known: ${Object.keys(RELEASE_FILES).join(', ')}`);
  // `release` originates from a CLI argument — constrain it so it can never traverse
  // out of the output directory via the path.join below.
  if (!/^[A-Za-z0-9._-]+$/.test(release)) throw new Error(`Invalid release identifier: ${release}`);
  const outFile = path.join(deps.outDir, `cloudification-repo.${release}.json`);

  let artifact: CloudificationArtifact;
  const isClassification = CLASSIFICATION_RELEASES.has(release);
  if (release === PARTNER_RELEASE) {
    log(`[sync] fetching ${release} ← ${PARTNER_DIR_PATH} @ ${deps.commit}`);
    const files = await fetchPartnerFiles(deps);
    // A partner file an earlier sync took in and SAP no longer lists: stop, unless the removal was reviewed.
    if (existsSync(outFile)) {
      const prevFiles = ((JSON.parse(readFileSync(outFile, 'utf8')) as CloudificationArtifact).meta.files ?? []).map((f) => f.file);
      const now = new Set(files.map((f) => f.file));
      const gone = prevFiles.filter((f) => !now.has(f) && !deps.acceptRemovedPartnerFiles?.has(f));
      if (gone.length) {
        throw new UpstreamFileMissing(
          `the partner file(s) ${gone.join(', ')} (synced before)`,
          `https://github.com/${CR_REPO}/tree/${deps.commit}/${PARTNER_DIR_PATH}`,
          deps.commit,
          404,
        );
      }
    }
    artifact = normalizePartnerFiles(files, {
      source: url,
      sourceSha256: sha256(partnerDirectoryDigestInput(files)),
      commit: deps.commit,
    });
    for (const f of artifact.meta.files ?? []) {
      if (f.rejected?.length) log(`[sync] ${release}: ${f.file} lists ${f.rejected.length} object(s) outside /${f.namespace}/, dropped: ${f.rejected.join(', ')}`);
    }
  } else {
    const at = rawUrlAtCommit(url, deps.commit);
    log(`[sync] fetching ${release} ← ${at}`);
    const rawText = await fetchText(deps, `${release} (${url.split('/').pop()})`, at);
    const sourceSha256 = sha256(rawText);
    const raw = parseJson(rawText, at);
    // The repository ships two schemas. Dispatch on the registry entry rather than
    // sniffing the payload, and fail loudly on a shape mismatch — a silently
    // half-parsed catalog would produce confidently wrong clean core grades.
    if (isClassification) {
      const file = raw as CrClassificationFile;
      if (!Array.isArray(file?.objectClassifications)) {
        throw new Error(`Unexpected schema for '${release}' (missing objectClassifications[]) — repo format may have changed.`);
      }
      artifact = normalizeClassificationFile(file, { source: url, release, sourceSha256 });
    } else {
      const file = raw as CrFile;
      if (!Array.isArray(file?.objectReleaseInfo)) {
        throw new Error(`Unexpected schema for '${release}' (missing objectReleaseInfo[]) — repo format may have changed.`);
      }
      artifact = normalizeCrFile(file, { source: url, release, sourceSha256 });
    }
    artifact.meta.commit = deps.commit;
  }

  // Deterministic serialization (sorted keys) → clean CI diffs.
  const sortedEntries = Object.fromEntries(
    Object.keys(artifact.entries).sort().map((k) => [k, artifact.entries[k]]),
  );
  const sorted: CloudificationArtifact = { meta: artifact.meta, entries: sortedEntries };
  const out = JSON.stringify(sorted, null, 1);

  mkdirSync(deps.outDir, { recursive: true });

  // The released class names the transformation's body guard reads (acceptance run 4, 14.10.2026): derived from
  // `latest` on every sync of it, written only when the names change. Since 3.0.14 (item 4) the released interface
  // names beside them, from the same list, in a file of their own.
  let classesChanged = false;
  if (release === 'latest' && !isClassification) {
    const lists: Array<[string, string, unknown]> = [
      ['class', RELEASED_CLASSES_FILE, deriveReleasedClasses(sorted)],
      ['interface', RELEASED_INTERFACES_FILE, deriveReleasedInterfaces(sorted)],
    ];
    for (const [what, name, list] of lists) {
      const listFile = path.join(deps.outDir, name);
      const listOut = JSON.stringify(list, null, 0) + '\n';
      if (!existsSync(listFile) || readFileSync(listFile, 'utf8') !== listOut) {
        writeFileSync(listFile, listOut);
        classesChanged = true;
        log(`[sync] ${release}: wrote the released ${what} names → ${listFile}`);
      }
    }
  }

  // Only rewrite when content (minus fetchedAt and commit) actually changed → stable diffs.
  if (existsSync(outFile) && sameContent(readFileSync(outFile, 'utf8'), sorted)) {
    log(`[sync] ${release}: no changes (${artifact.meta.entryCount} entries) — skipping write`);
    return classesChanged;
  }

  writeFileSync(outFile, out);
  log(`[sync] ${release}: wrote ${artifact.meta.entryCount} entries → ${outFile}`);
  log(`[sync] source sha256: ${artifact.meta.sourceSha256} @ ${deps.commit}`);
  return true;
}

/**
 * The registry entries `all` syncs: every one this build ships
 * (`SHIPPED_CATALOG_SNAPSHOTS`). `btp-latest` is in the registry and not
 * shipped; `all` used to write it too, and the shipped-list guard then failed.
 */
export function releasesForAll(): string[] {
  return Object.keys(RELEASE_FILES).filter((k) => SHIPPED_CATALOG_SNAPSHOTS.has(k));
}

async function main() {
  const arg = process.argv[2] || 'latest';
  const fetcher: Fetcher = (u, init) => fetch(u, init);
  if (arg === '--resolve-commit') {
    process.stdout.write(`${await resolveCommit(fetcher)}\n`);
    return;
  }
  const commit = await resolveCommit(fetcher);
  const accept = new Set(
    (process.env.CR_ACCEPT_REMOVED_PARTNER_FILES || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const deps: SyncDeps = { fetch: fetcher, outDir: DEFAULT_OUT_DIR, commit, acceptRemovedPartnerFiles: accept, log: (l) => console.log(l) };
  const releases = arg === 'all' ? releasesForAll() : [arg];
  let changed = false;
  for (const r of releases) changed = (await syncOne(r, deps)) || changed;
  // Exit code 20 signals "changes written" so CI can decide to open a PR.
  process.exit(changed ? 20 : 0);
}

// Run only when executed, not when a spec imports the functions above.
if (/sync-cloudification-repo\.ts$/.test(process.argv[1] || '')) {
  main().catch((e) => {
    console.error('[sync] failed:', e.message);
    process.exit(1);
  });
}
