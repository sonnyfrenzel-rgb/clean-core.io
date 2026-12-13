import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * package.json overrides exceljs' unzipper (^0.10.11) with 0.12.5 (13.12.2026): every unzipper up to 0.12.4 carries
 * GHSA-2756-j7rr-9464 (high), which failed the deploy gate (`npm audit --omit=dev --audit-level=high`). exceljs reads
 * unzipper only in its streaming reader (`exceljs/lib/stream/xlsx/workbook-reader.js`), and that reader does not
 * work with 0.12.x (checked by hand: `xlsx.load` reads a workbook, `WorkbookReader` throws). The app reads workbooks
 * with `xlsx.load` only. This guard keeps it so: whoever reaches for the streaming reader removes the override first.
 */

const ROOTS = ['app', 'components', 'hooks', 'lib', 'scripts'];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx|mjs|cjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

test('no app code uses exceljs streaming reader while unzipper is overridden', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { overrides?: Record<string, unknown> };
  expect((pkg.overrides?.exceljs as Record<string, string> | undefined)?.unzipper).toBe('0.12.5');
  const offenders = ROOTS.flatMap(files).filter((f) => /WorkbookReader|stream\.xlsx|stream\/xlsx|workbook-reader|['"]unzipper['"]/.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);
});
