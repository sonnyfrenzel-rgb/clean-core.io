import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  RELEASE_FILES,
  PARTNER_RELEASE,
  normalizePartnerFiles,
  type CloudificationArtifact,
} from '../lib/abap/cloudification-repo';
import '../lib/abap/catalog-snapshots';
import { catalogSnapshotKeyFor } from '../lib/abap/catalog-snapshots';
import {
  functionModuleCatalogAnswer,
  getCatalogSnapshotRef,
  getPartnerClassificationsRef,
  gradeSapObject,
  gradeSapObjectUse,
  hasCatalogSnapshot,
} from '../lib/abap/catalog-service';
import { SHIPPED_CATALOG_SNAPSHOTS, pinnedReleaseOptions, pinnedSnapshotForRelease } from '../lib/assessment-profile';
import { partnerClassificationSentence } from '../lib/abap/partner-classification';
import { releasesForAll, syncOne, UpstreamFileMissing, type Fetcher } from '../scripts/sync-cloudification-repo';

/**
 * Owner decision 13.12.2026: the two parts of SAP's Cloudification Repository
 * that were not synced — the partner classic-API files (`src/partner/`) and the
 * pinned 2025 FPS02 Private Edition list — and a sync that fails loudly on a
 * file SAP no longer serves. Server-free.
 */
const ROOT = path.join(__dirname, '..');
const GEN = path.join(ROOT, 'lib/abap/generated');
const readArtifact = (key: string): CloudificationArtifact =>
  JSON.parse(fs.readFileSync(path.join(GEN, `cloudification-repo.${key}.json`), 'utf8'));
const PINNED_COMMIT = /^[0-9a-f]{40}$/;

test.describe('partner classifications', () => {
  const partner = readArtifact(PARTNER_RELEASE);

  test('the artifact names its commit, its files and only objects of each file’s own namespace', () => {
    expect(partner.meta.release).toBe('classifications-partner');
    expect(partner.meta.commit).toMatch(PINNED_COMMIT);
    expect(partner.meta.files?.length ?? 0).toBeGreaterThanOrEqual(30);
    expect(partner.meta.entryCount).toBe(Object.keys(partner.entries).length);
    for (const [key, entry] of Object.entries(partner.entries)) {
      expect(entry.partner, key).toBeTruthy();
      expect(key.startsWith(`/${entry.partner}/`), key).toBe(true);
    }
    // Each file's count is what the entries say.
    for (const f of partner.meta.files ?? []) {
      const n = Object.values(partner.entries).filter((e) => e.partner === f.namespace).length;
      expect(n, f.file).toBe(f.entries);
      expect(f.file).toBe(`objectClassifications_${f.namespace}.json`);
    }
  });

  test('no partner object is in an SAP file, so no grade of an SAP object can move', () => {
    const sapKeys = new Set<string>();
    for (const key of SHIPPED_CATALOG_SNAPSHOTS) {
      if (key === PARTNER_RELEASE) continue;
      for (const k of Object.keys(readArtifact(key).entries)) sapKeys.add(k);
    }
    expect(Object.keys(partner.entries).filter((k) => sapKeys.has(k))).toEqual([]);
    // Asked with the partner layer, every object SAP lists grades exactly as without it.
    for (const key of ['latest', 'classifications-sap']) {
      for (const name of Object.keys(readArtifact(key).entries)) {
        const plain = gradeSapObject(name);
        const withPartner = gradeSapObject(name, undefined, { partner: true });
        if (plain.grade !== withPartner.grade || plain.provenance !== withPartner.provenance || 'partnerClassification' in withPartner) {
          throw new Error(`${name}: ${JSON.stringify(plain)} vs ${JSON.stringify(withPartner)}`);
        }
      }
    }
  });

  test('a partner classic API grades B from its file, with partner provenance — and only when asked', () => {
    const [name, entry] = Object.entries(partner.entries).find(([, e]) => e.state === 'classicAPI' && e.tadir === 'CLAS')!;
    // A lookup that does not ask (the engine before 3.5.8): a namespaced object SAP does not list stays unknown.
    const plain = gradeSapObject(name);
    expect(plain.grade).toBe('Unknown');
    expect('partnerClassification' in plain).toBe(false);

    const graded = gradeSapObject(name, undefined, { partner: true });
    expect(graded.grade).toBe('B');
    expect(graded.provenance).toBe('catalog');
    expect(graded.state).toBe('classicAPI');
    expect(graded.partnerClassification).toEqual({
      namespace: entry.partner,
      file: `objectClassifications_${entry.partner}.json`,
      commit: partner.meta.commit,
    });
    // Release-agnostic, like SAP's classification file: a Private Edition snapshot answers the same.
    expect(gradeSapObjectUse(name, null, 'pce-2025-2', { partner: true }).grade).toBe('B');

    const sentence = partnerClassificationSentence(graded.partnerClassification!, graded.state);
    expect(sentence).toContain(`/${entry.partner}/`);
    expect(sentence).toContain('merged into its Cloudification Repository');
    expect(sentence).toContain("not SAP's classification");
  });

  test('a partner noAPI object grades D, and a write to a partner object is not read as an SAP object written', () => {
    const [name] = Object.entries(partner.entries).find(([, e]) => e.state === 'noAPI')!;
    const graded = gradeSapObject(name, undefined, { partner: true });
    expect(graded.grade).toBe('D');
    expect(graded.partnerClassification).toBeTruthy();
    const [cds] = Object.entries(partner.entries).find(([, e]) => e.state === 'classicAPI' && e.tadir === 'DDLS')!;
    const read = gradeSapObjectUse(cds, 'read', undefined, { partner: true });
    expect(read.grade).toBe('B');
    expect(read.partnerClassification).toBeTruthy();
  });

  test('a partner function module is answered as the partner’s statement, never as SAP’s', () => {
    const [name, entry] = Object.entries(partner.entries).find(([, e]) => e.state === 'classicAPI' && e.tadir === 'FUNC')!;
    expect(functionModuleCatalogAnswer(name)).toBeNull();
    const answer = functionModuleCatalogAnswer(name, undefined, { partner: true });
    expect(answer?.file).toBe('partner');
    expect(answer?.notAnApi).toBe(false);
    expect(answer?.answer).toContain(`/${entry.partner}/`);
    expect(answer?.answer).toContain("not SAP's");
    expect(answer?.answer).not.toMatch(/SAP's classification file lists/);
  });

  test('the product surfaces ask for the partner layer and say whose statement it is', () => {
    const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
    const route = read('app/api/abcd-classify/route.ts');
    expect(route).toContain('const lookup = { partner: true, engineVersion };');
    expect(route).toContain('functionModuleCatalogAnswer(name, readKey, lookup)');
    expect(route).toContain('partnerClassifications');
    const panel = read('components/analyze/AbcdClassificationPanel.tsx');
    expect(panel).toContain('partnerClassificationSentence(');
    expect(panel).toContain('PARTNER_CLASSIFICATION_NOTE');
    expect(read('lib/it-findings-build.ts')).toContain('partnerClassificationViewLabel(');
    // The evidence engine asks only from engine 3.5.8 (`ENGINE_READS_358_FROM`, owner decision 13.12.2026) and never
    // unconditionally: an older engine's output, signed evidence and the frozen digests stay as they are.
    const engine = read('lib/abap/evidence-model.ts');
    expect(engine).not.toMatch(/partner:\s*true/);
    expect(engine).toContain('const catalogOptions = { rule: levelRule, partner: reads358 };');
    expect(engine).toContain('const reads358 = engineReads358Apply(engine);');
    // The class references read the partner layer only when the engine passes it (from 3.5.8), never on their own.
    expect(read('lib/abap/sap-class-references.ts')).toContain('...(options.partner ? { partner: true } : {})');
    expect(getPartnerClassificationsRef()?.commit).toBe(partner.meta.commit);
  });

  test('the normalizer drops an entry outside its file’s namespace, skips SAP’s template, and refuses a file without a list', () => {
    const row = (name: string, state = 'classicAPI') => ({ tadirObject: 'CLAS', tadirObjName: name, objectType: 'CLAS', objectKey: name, state });
    const out = normalizePartnerFiles(
      [
        { file: 'objectClassifications_ABC.json', sha256: 'a', raw: { formatVersion: '2', objectClassifications: [row('/ABC/CL_OK'), row('MARA'), row('//ABC/CL_TYPO'), row('/XYZ/CL_OTHER')] } },
        { file: 'objectClassifications_NAMESPACE.json', sha256: 'b', raw: { formatVersion: '2' } },
      ],
      { source: 'x', sourceSha256: 'd' },
    );
    expect(Object.keys(out.entries)).toEqual(['/ABC/CL_OK']);
    expect(out.meta.files).toEqual([
      { file: 'objectClassifications_ABC.json', namespace: 'ABC', sha256: 'a', entries: 1, rejected: ['//ABC/CL_TYPO', '/XYZ/CL_OTHER', 'MARA'] },
    ]);
    expect(() =>
      normalizePartnerFiles([{ file: 'objectClassifications_ABC.json', sha256: 'a', raw: { formatVersion: '2' } }], { source: 'x', sourceSha256: 'd' }),
    ).toThrow(/missing objectClassifications/);
    expect(() =>
      normalizePartnerFiles([{ file: '../evil.json', sha256: 'a', raw: { objectClassifications: [] } }], { source: 'x', sourceSha256: 'd' }),
    ).toThrow(/Unexpected partner file name/);
  });
});

test.describe('the pinned 2025 FPS02 list', () => {
  test('is a registry entry, shipped, registered, and the one a 2025 FPS02 target reads', () => {
    expect(RELEASE_FILES['pce-2025-2']).toMatch(/\/objectReleaseInfo_PCE2025_2\.json$/);
    expect(SHIPPED_CATALOG_SNAPSHOTS.has('pce-2025-2')).toBe(true);
    expect(hasCatalogSnapshot('pce-2025-2')).toBe(true);
    expect(pinnedSnapshotForRelease('private', '2025 FPS02')).toBe('pce-2025-2');
    expect(pinnedSnapshotForRelease('private', 'PCE-2025-2')).toBe('pce-2025-2');
    expect(catalogSnapshotKeyFor('private', '2025 FPS02')).toBe('pce-2025-2');
    expect(pinnedReleaseOptions().map((o) => o.snapshot)).toContain('pce-2025-2');
    const ref = getCatalogSnapshotRef('pce-2025-2');
    expect(ref.registryKey).toBe('pce-2025-2');
    const artifact = readArtifact('pce-2025-2');
    expect(ref.sourceSha256).toBe(artifact.meta.sourceSha256);
    expect(artifact.meta.commit).toMatch(PINNED_COMMIT);
  });

  test('`all` syncs exactly what the build ships, as the weekly workflow does', () => {
    const all = releasesForAll();
    expect(all).toContain('pce-2025-2');
    expect(all).toContain('classifications-partner');
    expect(all).not.toContain('btp-latest');
    expect([...all].sort()).toEqual([...SHIPPED_CATALOG_SNAPSHOTS].sort());
  });
});

test.describe('a file SAP no longer serves fails the sync loudly', () => {
  const COMMIT = 'b'.repeat(40);
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cr-sync-'));
  const respond = (status: number, body = '') => ({ ok: status >= 200 && status < 300, status, text: async () => body });

  test('a registry file answering 404 throws, names file and commit, and writes nothing', async () => {
    const outDir = tmp();
    const fetcher: Fetcher = async () => respond(404, 'Not Found');
    const run = syncOne('pce-2025-2', { fetch: fetcher, outDir, commit: COMMIT });
    await expect(run).rejects.toBeInstanceOf(UpstreamFileMissing);
    await expect(syncOne('pce-2025-2', { fetch: fetcher, outDir, commit: COMMIT })).rejects.toThrow(
      new RegExp(`objectReleaseInfo_PCE2025_2\\.json.*${COMMIT}|${COMMIT}.*objectReleaseInfo_PCE2025_2\\.json`),
    );
    expect(fs.readdirSync(outDir)).toEqual([]);
  });

  test('every file is fetched at the one commit', async () => {
    const outDir = tmp();
    const seen: string[] = [];
    const fetcher: Fetcher = async (url) => {
      seen.push(url);
      return respond(200, JSON.stringify({ formatVersion: '1', objectReleaseInfo: [] }));
    };
    await syncOne('pce-2025-2', { fetch: fetcher, outDir, commit: COMMIT });
    expect(seen).toEqual([`https://raw.githubusercontent.com/SAP/abap-atc-cr-cv-s4hc/${COMMIT}/src/objectReleaseInfo_PCE2025_2.json`]);
    const written = JSON.parse(fs.readFileSync(path.join(outDir, 'cloudification-repo.pce-2025-2.json'), 'utf8'));
    expect(written.meta.commit).toBe(COMMIT);
  });

  test('a partner file synced before and gone upstream stops the run, unless its removal was reviewed', async () => {
    const outDir = tmp();
    const file = (name: string) => JSON.stringify({ formatVersion: '2', objectClassifications: [{ tadirObject: 'CLAS', tadirObjName: `/${name}/CL_X`, objectType: 'CLAS', objectKey: `/${name}/CL_X`, state: 'classicAPI' }] });
    const fetcherFor = (names: string[]): Fetcher => async (url) => {
      if (url.startsWith('https://api.github.com/')) {
        return respond(200, JSON.stringify([...names, 'NAMESPACE'].map((n) => ({ name: `objectClassifications_${n}.json`, type: 'file' }))));
      }
      const m = /objectClassifications_([A-Z0-9]+)\.json$/.exec(url);
      return m && names.includes(m[1]) ? respond(200, file(m[1])) : respond(404);
    };
    expect(await syncOne(PARTNER_RELEASE, { fetch: fetcherFor(['AAA', 'BBB']), outDir, commit: COMMIT })).toBe(true);
    const first = JSON.parse(fs.readFileSync(path.join(outDir, 'cloudification-repo.classifications-partner.json'), 'utf8'));
    expect(first.meta.files.map((f: { file: string }) => f.file)).toEqual(['objectClassifications_AAA.json', 'objectClassifications_BBB.json']);
    expect(first.meta.commit).toBe(COMMIT);

    await expect(syncOne(PARTNER_RELEASE, { fetch: fetcherFor(['AAA']), outDir, commit: COMMIT })).rejects.toThrow(/objectClassifications_BBB\.json/);
    expect(
      await syncOne(PARTNER_RELEASE, {
        fetch: fetcherFor(['AAA']),
        outDir,
        commit: COMMIT,
        acceptRemovedPartnerFiles: new Set(['objectClassifications_BBB.json']),
      }),
    ).toBe(true);
  });

  test('the weekly workflow resolves one commit and syncs both new entries', () => {
    const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/sync-catalog.yml'), 'utf8');
    expect(wf).toContain('CR_COMMIT="$(npx tsx scripts/sync-cloudification-repo.ts --resolve-commit)"');
    const loop = /for release in ([^;]+); do/.exec(wf)![1].trim().split(/\s+/);
    expect(loop).toContain('pce-2025-2');
    expect(loop).toContain('classifications-partner');
  });
});
