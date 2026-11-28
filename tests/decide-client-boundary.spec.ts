import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * QA review of 1a7d3bf25cfe (a3fbf43e9428): lib/decide.ts says client components may import it. This walks its import
 * graph — every relative and `@/` import, transitively — and fails on the first module that imports a Node built-in,
 * Firebase, `server-only` or the Admin SDK wrapper, so the sentence is a checked fact and not a promise. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const FORBIDDEN = /^(?:node:|fs$|path$|crypto$|child_process$|os$|net$|tls$|http$|https$|zlib$|stream$|firebase(?:\/|$)|firebase-admin|@google-cloud\/|server-only$)/;
const FORBIDDEN_LOCAL = /(?:^|\/)lib\/(?:firebase-admin|firebase)(?:\.ts)?$/;

function resolveLocal(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(from), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

test('lib/decide.ts and everything it imports stay client-safe', () => {
  const seen = new Set<string>();
  const stack = [path.join(ROOT, 'lib/decide.ts')];
  const offenders: string[] = [];
  while (stack.length > 0) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?:type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
      const line = m[0];
      const spec = m[1];
      if (/^\s*(?:import|export)\s+type\b/.test(line)) continue; // erased at build time
      if (spec.startsWith('.') || spec.startsWith('@/')) {
        const rel = path.relative(ROOT, resolveLocal(file, spec) ?? spec).split(path.sep).join('/');
        if (FORBIDDEN_LOCAL.test(rel.replace(/\.tsx?$/, ''))) offenders.push(`${path.relative(ROOT, file)} → ${spec}`);
        const next = resolveLocal(file, spec);
        if (next && /\.tsx?$/.test(next)) stack.push(next);
      } else if (FORBIDDEN.test(spec)) {
        offenders.push(`${path.relative(ROOT, file)} → ${spec}`);
      }
    }
  }
  expect(seen.size, 'the walk reached the imports').toBeGreaterThan(3);
  expect(offenders).toEqual([]);
});
