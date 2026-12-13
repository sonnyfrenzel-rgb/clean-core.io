import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { renderSecurityAlert, failedJobsFrom } from '../lib/security-alert-email';

/**
 * A red scheduled Security CI run reaches the admin (backlog, 10 Sept; decided
 * 11 Sept: mail, not a GitHub issue).
 *
 * On 7 September the Monday run went red on six High advisories and stayed red
 * for three days while a critical Next.js advisory ran in production. A
 * scheduled run that fails tells no one, and nobody pushed that week.
 *
 * Mail because the repository is public: an issue would announce the open
 * window to everyone before the admin had read it.
 */
const ROOT = path.resolve(__dirname, '..');
const workflow = () => fs.readFileSync(path.resolve(ROOT, '.github/workflows/security-ci.yml'), 'utf8');

test.describe('the workflow', () => {
  test('mails on a red scheduled run, after all three gates', () => {
    const wf = workflow();
    const job = wf.slice(wf.indexOf('  alert-admin:'));
    expect(job, 'no alert-admin job').not.toBe('');
    expect(job).toMatch(/needs:\s*\[secret-scan,\s*dependency-audit,\s*sbom\]/);
    expect(job).toContain("github.event_name == 'schedule'");
    expect(job).toContain("contains(needs.*.result, 'failure')");
    // `always()`: without it a failed dependency skips this job instead of running it.
    expect(job).toContain('always()');
    expect(job).toContain('node --experimental-strip-types scripts/send-security-alert.mjs --apply');
    expect(job).toContain('RESEND_API_KEY: ${{ secrets.RESEND_API_KEY }}');
  });

  test('never announces it in a public issue', () => {
    expect(workflow()).not.toMatch(/gh issue (create|comment)/);
    expect(workflow()).not.toMatch(/issues:\s*write/);
  });

  test('context reaches the script as environment, not as shell text', () => {
    const job = workflow().slice(workflow().indexOf('  alert-admin:'));
    const at = job.indexOf('run: node');
    expect(at, 'the send step runs node').toBeGreaterThan(-1);
    expect(job.slice(at).split('\n')[0]).not.toContain('${{');
  });

  test('the alert shares no failure with the gates it reports: no npm, no npx, no npm cache (13.12.2026)', () => {
    // It ran `npm ci` before sending and died on the very lockfile error it was meant to report (run 47760777185).
    const job = workflow()
      .slice(workflow().indexOf('  alert-admin:'))
      .split('\n')
      .filter((l) => !/^\s*#/.test(l))
      .join('\n');
    expect(job).not.toMatch(/npm (ci|install)|npx |tsx |cache: 'npm'/);
    expect(job).toContain('persist-credentials: false');
    // The sender imports only modules that import nothing outside `node:` — so plain Node can load them.
    const sender = fs.readFileSync(path.resolve(ROOT, 'scripts/send-security-alert.mjs'), 'utf8');
    const imports = [...sender.matchAll(/^import .* from '([^']+)';/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['../lib/security-alert-email.ts', './lib/report-recipient.ts']);
    for (const dep of ['lib/security-alert-email.ts', 'scripts/lib/report-recipient.ts']) {
      const src = fs.readFileSync(path.resolve(ROOT, dep), 'utf8');
      for (const m of src.matchAll(/^import .* from '([^']+)';/gm)) expect(m[1], `${dep} imports ${m[1]}`).toMatch(/^node:/);
    }
  });
});

/**
 * The sender itself, executed with plain Node and a mocked fetch — no npm, exactly as the job runs it.
 */
function runSender(status: number, extraEnv: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-alert-'));
  const record = path.join(dir, 'request.json');
  const preload = path.join(dir, 'mock.mjs');
  fs.writeFileSync(
    preload,
    `import { writeFileSync } from 'node:fs';
     globalThis.fetch = async (url, init) => {
       writeFileSync(${JSON.stringify(record)}, JSON.stringify({ url, init }));
       return { ok: ${status} < 300, status: ${status}, json: async () => ({ id: 'mail-1' }), text: async () => 'body admin@example.invalid' };
     };`,
  );
  const out = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', '--import', pathToFileURL(preload).href, path.resolve(ROOT, 'scripts/send-security-alert.mjs'), '--apply'],
    {
      // An empty directory: the recipient must come from the environment, never from a developer's .env.local.
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        CI: 'true',
        RESEND_API_KEY: 're_test',
        REPORT_RECIPIENT: 'admin@example.invalid',
        NEEDS_JSON: JSON.stringify({ 'secret-scan': { result: 'success' }, 'dependency-audit': { result: 'failure' }, sbom: { result: 'success' } }),
        RUN_URL: 'https://github.com/o/r/actions/runs/42',
        TEST_ALERT: 'false',
        ...extraEnv,
      } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
    },
  );
  let request: { url: string; init: { method: string; headers: Record<string, string>; body: string } } | null = null;
  try {
    request = JSON.parse(fs.readFileSync(record, 'utf8'));
  } catch {
    request = null;
  }
  return { status: out.status, stdout: out.stdout, stderr: out.stderr, request };
}

test.describe('the sender, run as the job runs it', () => {
  test('sends one mail naming the failed gate, and prints neither recipient nor body', () => {
    const r = runSender(200);
    expect(r.status, r.stderr).toBe(0);
    expect(r.request?.url).toBe('https://api.resend.com/emails');
    expect(r.request?.init.method).toBe('POST');
    expect(r.request?.init.headers.Authorization).toBe('Bearer re_test');
    const body = JSON.parse(r.request!.init.body) as { to: string[]; subject: string; text: string };
    expect(body.to).toEqual(['admin@example.invalid']);
    expect(body.text).toContain('Dependency audit (npm audit)');
    expect(body.text).toContain('https://github.com/o/r/actions/runs/42');
    expect(r.stdout + r.stderr).not.toContain('admin@example.invalid');
    expect(r.stdout).not.toContain('Dependency audit');
  });

  test('a refused mail fails the job without echoing the response into the public log', () => {
    const r = runSender(422);
    expect(r.request, 'the request was made').not.toBeNull();
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).not.toContain('admin@example.invalid');
  });

  test('without a recipient nothing is sent and the job fails', () => {
    const r = runSender(200, { REPORT_RECIPIENT: '' });
    expect(r.request).toBeNull();
    expect(r.status).not.toBe(0);
  });
});

test.describe('the mail', () => {
  const NEEDS = JSON.stringify({
    'secret-scan': { result: 'success', outputs: {} },
    'dependency-audit': { result: 'failure', outputs: {} },
    sbom: { result: 'cancelled', outputs: {} },
  });

  test('names the failed jobs as GitHub shows them, and only the failed ones', () => {
    expect(failedJobsFrom(NEEDS)).toEqual(['Dependency audit (npm audit)']);
    expect(failedJobsFrom('not json')).toEqual([]);
    expect(failedJobsFrom(undefined)).toEqual([]);
  });

  test('says what failed, what it means and where the run is', () => {
    const m = renderSecurityAlert({
      failedJobs: failedJobsFrom(NEEDS),
      runUrl: 'https://github.com/o/r/actions/runs/42',
      runStartedAt: '2026-09-14T06:03:00Z',
    });
    expect(m.subject).toBe('Security CI is red — scheduled run of 2026-09-14');
    expect(m.text).toContain('Dependency audit (npm audit): A High or Critical advisory');
    expect(m.text).toContain('https://github.com/o/r/actions/runs/42');
    expect(m.text).toContain('\n\nFailed:\n');
    expect(m.html).toContain('href="https://github.com/o/r/actions/runs/42"');
  });

  test('a test run says so in the subject and the body', () => {
    const m = renderSecurityAlert({ failedJobs: [], runUrl: 'u', runStartedAt: '2026-09-11T12:00:00Z', test: true });
    expect(m.subject.startsWith('[TEST] ')).toBe(true);
    expect(m.text).toMatch(/^TEST — this is a manual check/);
    expect(m.html).toContain('<strong>TEST</strong>');
  });

  test('nothing from the run context is rendered as markup', () => {
    const m = renderSecurityAlert({ failedJobs: ['<img src=x onerror=alert(1)>'], runUrl: '"><script>', runStartedAt: '2026-09-11' });
    expect(m.html).not.toContain('<img src=x');
    expect(m.html).not.toContain('"><script>');
    expect(m.html).toContain('&lt;img src=x');
  });
});
