import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * Two small guards from the security audit of v3.5.4.
 *
 * `.env.example` is allowlisted for gitleaks as a whole (it holds placeholders that look like keys), so nothing
 * else stops a real value pasted into it from reaching the public repository: this guard does. And the acceptance
 * scanner promises never to follow a symbolic link; its read of `package.json` keeps that promise.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

test('every value in .env.example is empty or a placeholder of x', () => {
  const offenders = read('.env.example')
    .split('\n')
    .map((line, i) => ({ line: line.trim(), n: i + 1 }))
    .filter(({ line }) => line !== '' && !line.startsWith('#') && line.includes('='))
    .filter(({ line }) => {
      const value = line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '');
      return value !== '' && !/^[a-z]+_x{8,}$/.test(value);
    })
    .map(({ n, line }) => `.env.example:${n} ${line.slice(0, line.indexOf('='))}`);
  expect(offenders, `a value that is no placeholder:\n${offenders.join('\n')}`).toEqual([]);
});

/**
 * QA review of 2dc879a2c170 (bcc09f33c2ad, 8b6e0470c67b): the scanner is run on a package whose package.json is a
 * symbolic link — to a manifest outside the package, and to nothing — and it neither reads the target nor stays
 * silent about the link. A checkout that may not create links (Windows without the right) skips with the reason.
 */
test('the acceptance scanner names a symbolic package.json — live or dangling — and never reads its target', async () => {
  const { staticScan } = await import('../scripts/acceptance/lib/static-scan.mjs');
  const os = await import('os');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-link-'));
  try {
    const outside = path.join(base, 'outside.json');
    // A manifest outside the package that, if read, would report an unused dependency.
    fs.writeFileSync(outside, JSON.stringify({ dependencies: { 'left-pad': '1.0.0' } }));
    const live = path.join(base, 'live');
    const dangling = path.join(base, 'dangling');
    for (const dir of [live, dangling]) {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'index.js'), 'module.exports = 1;\n');
    }
    try {
      fs.symlinkSync(outside, path.join(live, 'package.json'), 'file');
      fs.symlinkSync(path.join(base, 'missing.json'), path.join(dangling, 'package.json'), 'file');
    } catch (err) {
      test.skip(true, `symbolic links cannot be created here: ${(err as Error).message}`);
      return;
    }
    for (const dir of [live, dangling]) {
      const result = staticScan(dir) as { findings: Array<{ check: string }>; limits: string[] };
      expect(result.limits, dir).toContain('package.json is a symbolic link and was not followed');
      expect(result.findings.map((f) => f.check), dir).not.toContain('unused-dependency');
      expect(result.findings.map((f) => f.check), dir).not.toContain('package-json-unreadable');
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
