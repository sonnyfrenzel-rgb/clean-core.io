import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * QA full review of v2.20.0 (fc787674705f), slice H: the pages under
 * `app/(app)/` outside `project/`.
 *
 * Most of the findings were sentences that claimed more than the product does —
 * a successor "for each" table access, a compiled target, a Belgium-only
 * service chain, a score no money figure is derived from although the Economics
 * stage uses it. The rest were small state defects on the dashboard, the admin
 * console and the settings page. These guards pin each correction to its file,
 * so the sentence cannot come back unnoticed. They read source because none of
 * them needs a server to be checked; the rendered text guards
 * (`claims-honesty-guard`, `copy-ci-guard`) keep running beside them.
 */
const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
const slice = (s: string, from: string, len = 4000) => {
  const i = s.indexOf(from);
  expect(i, `marker not found: ${from}`).toBeGreaterThanOrEqual(0);
  return s.slice(i, i + len);
};

test.describe('public copy claims no more than the product does', () => {
  test('ABAP custom code analysis: successors and function modules are qualified', () => {
    const s = read('app/(app)/abap-custom-code-analysis/page.tsx');
    expect(s).not.toContain('successor for each');
    expect(s).not.toContain('and function modules, checked against');
    // Since 3.0.6 the catalog answers a local call of a module SAP's files list; the page says so (3.5.5).
    expect(s).not.toContain('is not assessed yet');
    expect(s).toContain('answered with SAP&apos;s state for it; any other local call is listed as not assessed');
  });

  test('About: hosting and the draft are not overstated', () => {
    const s = read('app/(app)/about/page.tsx');
    expect(s).not.toContain('All infrastructure runs');
    expect(s).not.toContain('Clean-Core-compliant draft');
  });

  test('Clean Core explained: the cloud restriction is not generalised', () => {
    const s = read('app/(app)/clean-core-explained/page.tsx');
    expect(s).not.toMatch(/cloud offerings\s+simply do not run/);
  });

  test('Clean Core Score: 100, money and provenance are stated as they are', () => {
    const s = read('app/(app)/clean-core-score/page.tsx');
    expect(s).not.toContain('all analyzed customer-specific extensions align');
    expect(s).not.toMatch(/derived from it\s+anywhere/);
    expect(s).toContain('The Economics stage is the one place');
    expect(s).not.toMatch(/traced to the SAP\s+object it came from/);
    expect(s).not.toContain('Every verdict traceable to SAP&rsquo;s own object data');
  });

  test('First run: the card says free and knows the starter-example exemption', () => {
    const s = read('app/(app)/first-run/page.tsx');
    // Legal review 06.11.2026: nothing before a run says it "costs" anything (CONSENT_TEXTS.startRun.free).
    expect(s).not.toContain("t: 'What it costs'");
    const card = slice(s, "t: 'Free'", 300);
    expect(card).toContain('starter example');
  });

  test('How it works: generation is model output, tests are per route', () => {
    const s = read('app/(app)/how-it-works/page.tsx');
    expect(s).not.toContain('static targets are fully supported');
    expect(s).not.toContain('Target code is compiled');
    expect(s).not.toContain('Every transformation produces a package laid out for abapGit');
    expect(s).not.toContain('ABAP-Unit test classes are generated alongside');
    expect(s).not.toContain('Three deterministic stages');
    expect(s).not.toContain('The LLM handles only semantic tasks');
  });

  test('Knowledge: no instant upgrades, no tenant configuration, grade provenance split', () => {
    const s = read('app/(app)/knowledge/page.tsx');
    expect(s).not.toContain('upgrade their core ERP system instantly');
    expect(s).not.toContain('Zero impact');
    expect(s).not.toContain('Clean-Core.io configures secure tunnels');
    expect(s).not.toContain('derived from SAP’s own published object data');
  });

  test('Object classification: custom objects are estimates, not lookups', () => {
    const s = read('app/(app)/sap-clean-core-object-classification/page.tsx');
    expect(s).not.toContain('so a graded object is a lookup');
    expect(s).toContain('Only your own Z/Y objects');
  });

  test('Cloudification: no universal lookup, no complete inventory, no compliant draft', () => {
    const s = read('app/(app)/sap-cloudification/page.tsx');
    expect(s).not.toContain('Any Object');
    expect(s).not.toMatch(/\bany SAP (standard )?object/);
    expect(s).not.toContain('every standard object your code touches');
    expect(s).not.toContain('drafts the first clean-core-compliant');
  });

  test('Tenant security: reads, regions and the request are described as built', () => {
    const s = read('app/(app)/tenant-security/page.tsx');
    expect(s).not.toContain('one read-only OData call');
    expect(s).not.toContain('ATC/SCI');
    expect(s).not.toContain('All processing happens');
    expect(s).not.toContain('verify the legitimacy of the connection details');
  });

  test('Admin: an open or click event is not reported as a read', () => {
    const s = read('app/(app)/admin/page.tsx');
    expect(s).not.toContain("'Welcome mail read'");
  });
});

test.describe('state defects on dashboard, admin and settings', () => {
  test('Admin: only the latest registration snapshot may land', () => {
    const s = read('app/(app)/admin/page.tsx');
    const effect = slice(s, "query(collection(db, 'registration_requests')", 3000);
    // The guard sits between the awaited per-row reads and the state write.
    expect(effect).toMatch(/const mine = \+\+generation;/);
    expect(effect).toMatch(/if \(!active \|\| mine !== generation\) return;\s*setRequests\(fetched\);/);
    expect(effect).toMatch(/active = false;\s*unsubscribe\(\);/);
  });

  test('Dashboard: the one-time project fetch cannot land after cleanup or after the listener', () => {
    const s = read('app/(app)/dashboard/LegacyDashboard.tsx');
    const effect = slice(s, "where('userId', '==', user.uid),", 2000);
    expect(effect).toMatch(/getDocs\(q\)\.then\(\(snapshot\) => \{\s*if \(cancelled \|\| live\) return;/);
    expect(effect).toMatch(/onSnapshot\(q, \(snapshot\) => \{\s*live = true;/);
    expect(effect).toMatch(/cancelled = true;\s*unsubscribe\(\);/);
  });

  test('Dashboard: static announcements carry no invented timestamp', () => {
    const s = read('app/(app)/dashboard/LegacyDashboard.tsx');
    expect(s).not.toContain("'Just now'");
    expect(s).not.toContain('activePost.createdAt');
  });

  test('Dashboard: a stale deliverable is marked in the list, the viewer and the file name', () => {
    const s = read('app/(app)/dashboard/LegacyDashboard.tsx');
    const fn = slice(s, 'function ProjectDeliverables(', 9000);
    expect(fn).toContain('staleness(project)');
    expect(fn).toContain('<CcProvenanceChip value="stale" note="source changed" />');
    expect(fn).toContain("item.stale ? '_STALE' : ''");
    expect(fn).toContain('(stale: built for a previous source)');
  });

  test('Settings: a password change resolves the second factor', () => {
    const s = read('app/(app)/settings/page.tsx');
    const fn = slice(s, 'const handleChangePassword', 2500);
    expect(fn).toContain('reauthenticateWithFactor(currentUser, currentPassword');
    expect(fn).not.toContain('reauthenticateWithCredential(');
    // And the form asks for the code when a factor is enrolled.
    const form = slice(s, '<form onSubmit={handleChangePassword}', 2000);
    expect(form).toContain('value={pwChangeMfaCode}');
  });

  test('Settings: MFA setup cannot advance without a secret', () => {
    const s = read('app/(app)/settings/page.tsx');
    const dialog = slice(s, 'open={showMfaSetup}', 9000);
    expect(dialog).toMatch(/mfaSetupStep === 1 && !totpSecret \?/);
    expect(dialog).toMatch(/\{totpSecret \? \(\s*<>\s*<p className="m-0 text-cc-ink-muted">\s*Open your authenticator app/);
  });

  test('Settings: a save does not inherit the last connection test colour', () => {
    const s = read('app/(app)/settings/page.tsx');
    const fn = slice(s, 'const saveS4Config', 2000);
    expect(fn).toMatch(/setConnectionStatus\('disconnected'\);\s*setConnectionMessage\("Configuration saved/);
  });

  test('Settings: the erasure copy names what deletion does not reach', () => {
    const s = read('app/(app)/settings/page.tsx');
    expect(s).not.toContain('user account and all associated data');
    expect(s).not.toContain('permanently and irrevocably erase all your personal data');
    expect(s).toContain('The security audit record');
  });
});

test('How it works: an SAP object without a catalog answer is said to be Unknown, not promised a level (QA 374aa0a48ca1)', () => {
  const s = read('app/(app)/how-it-works/page.tsx');
  // The engine returns `Unknown` rather than a guessed level (lib/abap/abcd-classification.ts, F-05).
  for (const claim of [/graded Level A–D from SAP's published Cloudification Repository \(\$\{catalogObjects\}\), and/, /graded Level A–D under a versioned rule;/]) {
    expect(s).not.toMatch(claim);
  }
  expect(s.match(/marked Unknown where/g)?.length).toBe(2);
});

test('the FAQ, Knowledge answer and Part 6 of the guide do not promise every SAP object a level (QA d3557ce8b7a3, 1d7b26f6c123, 39b5111413aa)', () => {
  // `gradeFromSapStates` returns `Unknown` where SAP's files hold no mapped
  // state (lib/abap/abcd-classification.ts), so "grades every SAP object Level
  // A–D" promised more than the engine answers.
  for (const rel of [
    'app/(app)/how-it-works/page.tsx',
    'components/KnowledgeClient.tsx',
    'app/(app)/knowledge/page.tsx',
    'app/clean-core-explained-print/page.tsx',
    'app/(app)/clean-core-explained/page.tsx',
    'app/(app)/abap-custom-code-analysis/page.tsx',
  ]) {
    const s = read(rel);
    expect(s, rel).not.toMatch(/grades every SAP object/);
    expect(s, rel).toMatch(/grades each SAP object[^"`]{0,140}Unknown/);
  }
});

const LEVEL_PROMISE = /(?:level|Level A–D)[^.\n]{0,40}\bevery SAP object\b|\bevery SAP object (?:the code |it )?(?:uses|touches)\b[^.]{0,30}(?:graded|Level|level)|Every SAP object the code uses (?:is graded|gets a Level)/g;

/** The sentence a match stands in: up to the next full stop or line break, at most 300 characters. */
function sentenceAt(s: string, index: number, length: number): string {
  const from = index + length;
  // A full stop, an exclamation or question mark (QA fc2dc3ff66ad), or a line break.
  const stops = ['.', '!', '?', '\n'].map((c) => s.indexOf(c, from)).filter((i) => i >= 0).map((i) => i + 1);
  return s.slice(index, Math.min(from + 300, ...stops));
}

/** The level promises in a text whose own sentence never says Unknown. */
function unqualifiedLevelPromises(s: string): string[] {
  return [...s.matchAll(LEVEL_PROMISE)]
    .map((m) => sentenceAt(s, m.index, m[0].length))
    .filter((sentence) => !/Unknown/.test(sentence));
}

test('no public text promises every SAP object a level — each one says Unknown where SAP has no answer (owner, 11.10.2026)', () => {
  // The same rule as above, for every text the product or the repository
  // shows: every source under app/, components/ and lib/, and the README —
  // the landing and its FAQ, llms.txt, the whitepaper, the guide, the release
  // summary, the method pages (/method/levels among them, QA 0fc1f07269a7) and
  // any page still to come.
  const files: string[] = ['README.md'];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.(tsx?|md)$/.test(e.name)) files.push(rel);
    }
  };
  for (const dir of ['app', 'components', 'lib']) walk(dir);
  expect(files).toContain('app/method/levels/page.tsx');
  const found = files.flatMap((rel) => unqualifiedLevelPromises(read(rel)).map((sentence) => `${rel}: ${sentence}`));
  expect(found).toEqual([]);
});

test('the level-promise guard reads one sentence, not the rest of the file (QA 4943733016c8)', () => {
  // No full stop after the promise and an unrelated "Unknown" further down:
  // the sentence ends at the line break, so the promise is still found.
  expect(unqualifiedLevelPromises("const a = 'Level A–D for every SAP object the code uses'\nconst b = 'Unknown';\n")).toHaveLength(1);
  expect(unqualifiedLevelPromises("Level A–D for every SAP object it uses, or Unknown where SAP's data holds none.")).toEqual([]);
  // An exclamation or question mark ends the sentence as well (QA fc2dc3ff66ad).
  expect(unqualifiedLevelPromises('Level A–D for every SAP object! Unknown where SAP has no answer.')).toHaveLength(1);
  expect(unqualifiedLevelPromises('Level A–D for every SAP object? Unknown where SAP has no answer.')).toHaveLength(1);
  // Neither a full stop nor a line break: no more than 300 characters are read.
  expect(unqualifiedLevelPromises(`Level A–D for every SAP object it uses ${'x'.repeat(400)} Unknown`)).toHaveLength(1);
});
