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

test('the acceptance scanner checks for a symbolic link before it reads package.json', () => {
  const src = read('scripts/acceptance/lib/static-scan.mjs');
  const link = src.indexOf('fs.lstatSync(pkgJson).isSymbolicLink()');
  const size = src.indexOf('fs.statSync(pkgJson).size');
  const parse = src.indexOf("JSON.parse(fs.readFileSync(pkgJson, 'utf8'))");
  expect(link, 'no symbolic-link check on package.json').toBeGreaterThan(-1);
  expect(link).toBeLessThan(size);
  expect(link).toBeLessThan(parse);
  expect(src).toContain('const pkgJsonSize = !pkgJsonIsLink && ');
});
