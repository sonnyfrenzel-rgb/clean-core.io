/**
 * One Node major for production and CI (owner decision 13.12.2026).
 *
 * The Cloud Run buildpack reads `engines.node` as a semver range and builds on the
 * newest version it matches: `>=22.8` built production on Node 26.13 while every
 * workflow tested on 22. `22.x` keeps the buildpack on the newest 22, and every
 * `actions/setup-node` reads the same major from `.nvmrc`. Server-free.
 */
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');

test('package.json, its lock and .nvmrc name the same Node major', () => {
  const nvmrc = read('.nvmrc').trim();
  expect(nvmrc).toBe('22');
  const pkg = JSON.parse(read('package.json'));
  expect(pkg.engines.node, 'an open range lets the buildpack pick a newer major').toBe(`${nvmrc}.x`);
  const lock = JSON.parse(read('package-lock.json'));
  expect(lock.packages[''].engines.node).toBe(pkg.engines.node);
});

test('every setup-node step reads .nvmrc and none names a version of its own', () => {
  const dir = path.join(root, '.github', 'workflows');
  let steps = 0;
  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const lines = read(path.join('.github', 'workflows', file)).split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!/uses:\s*actions\/setup-node@/.test(line)) return;
      steps++;
      const block: string[] = [];
      for (let j = i + 1; j < lines.length && !/^\s*-\s|^\s*(uses|run):/.test(lines[j]); j++) block.push(lines[j]);
      const where = `${file}:${i + 1}`;
      expect(block.some((l) => /^\s+node-version-file:\s*\.nvmrc\s*$/.test(l)), where).toBe(true);
      expect(block.some((l) => /^\s+node-version:/.test(l)), where).toBe(false);
    });
  }
  expect(steps).toBeGreaterThan(0);
});
