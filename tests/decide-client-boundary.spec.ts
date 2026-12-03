import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

/**
 * QA review of 1a7d3bf25cfe (a3fbf43e9428): lib/decide.ts says client components may import it. This walks its import
 * graph — every relative and `@/` import, transitively — and fails on the first module that imports a Node built-in,
 * Firebase, `server-only` or the Admin SDK wrapper, so the sentence is a checked fact and not a promise. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const FORBIDDEN = /^(?:node:|fs$|path$|crypto$|child_process$|os$|net$|tls$|http$|https$|zlib$|stream$|firebase(?:\/|$)|firebase-admin|@google-cloud\/|server-only$)/;
const FORBIDDEN_LOCAL = /(?:^|\/)lib\/(?:firebase-admin|firebase)(?:\.ts)?$/;

/**
 * Every module a file loads at run time, read with the TypeScript parser (QA review of 2dc879a2c170, 4a2c108e733e):
 * import and export declarations with a module, side-effect imports (`import 'server-only'`), dynamic `import()` and
 * `require()`. Type-only imports and exports are erased at build time and left out.
 */
function runtimeImports(file: string, src: string): string[] {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.importClause?.isTypeOnly) out.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.isTypeOnly) out.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])) {
      const dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const required = ts.isIdentifier(node.expression) && node.expression.text === 'require';
      if (dynamic || required) out.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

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
    for (const spec of runtimeImports(file, src)) {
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

test('the walk sees side-effect, dynamic and required imports, and leaves type-only ones out', () => {
  const found = runtimeImports('x.ts', [
    "import 'server-only';",
    "import type { A } from 'firebase-admin';",
    "export type { B } from 'fs';",
    "import { c } from './c';",
    "export { d } from '@/lib/d';",
    "const e = await import('node:crypto');",
    "const f = require('child_process');",
  ].join('\n'));
  expect(found.sort()).toEqual(['./c', '@/lib/d', 'child_process', 'node:crypto', 'server-only'].sort());
});
