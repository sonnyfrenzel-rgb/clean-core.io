import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { OPEN_SOURCE_NAMESPACES, OPEN_SOURCE_NAMESPACES_SOURCE, openSourceNamespaceOf } from '../lib/abap/open-source-namespaces';
import { itObjects, openSourceOwnerOf } from '../lib/it-objects';

/**
 * The ABAP open-source namespaces SAP registers (github.com/SAP/abap-open-source-namespaces, Apache-2.0). An object
 * under one of them belongs to that open-source project. The IT view names the project instead of "namespace not
 * determined". Server-free.
 */

test('the table: SAP namespaces as SAP lists them, sorted, each once, a project and a GitHub URL, no keys', () => {
  expect(OPEN_SOURCE_NAMESPACES_SOURCE.repository).toBe('SAP/abap-open-source-namespaces');
  expect(OPEN_SOURCE_NAMESPACES.length).toBeGreaterThanOrEqual(17);
  const names = OPEN_SOURCE_NAMESPACES.map((n) => n.namespace);
  expect(names).toEqual([...names].sort());
  expect(new Set(names).size).toBe(names.length);
  for (const n of OPEN_SOURCE_NAMESPACES) {
    expect(n.namespace).toMatch(/^\/[A-Z0-9]{3,8}\/$/);
    expect(n.project.length, n.namespace).toBeGreaterThan(3);
    expect(n.url, n.namespace).toMatch(/^https:\/\/github\.com\/[\w.-]+(\/[\w.-]+)?$/);
    // The development and repair keys in SAP's table are 20 digits; none may come along.
    expect(JSON.stringify(n), n.namespace).not.toMatch(/\d{10,}/);
  }
  const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'abap', 'open-source-namespaces.ts'), 'utf8');
  expect(source).not.toMatch(/\d{20}/);
});

test('an object name finds its namespace; a name outside every registered namespace finds none', () => {
  expect(openSourceNamespaceOf('/ABAPGIT/CL_FOO')?.url).toBe('https://github.com/abapGit');
  expect(openSourceNamespaceOf('/abapgit/cl_foo')?.namespace).toBe('/ABAPGIT/');
  expect(openSourceNamespaceOf(' /Z2UI5/CL_APP ')?.namespace).toBe('/Z2UI5/');
  expect(openSourceNamespaceOf('/ACME/T_ORDER')).toBeNull();
  expect(openSourceNamespaceOf('/AIF/IF_X')).toBeNull();
  expect(openSourceNamespaceOf('ZCL_ABAPGIT')).toBeNull();
  expect(openSourceNamespaceOf('ABAPGIT')).toBeNull();
  expect(openSourceNamespaceOf('')).toBeNull();
});

test('the IT objects table: a registered namespace names its project; an unregistered one stays not determined', () => {
  const out = itObjects({
    inventory: [],
    coupling: [
      { tableName: '/APMG/PACKAGES', accessType: 'Read', isCustom: false, isStandard: false, riskLevel: 'Low', recommendation: '', lineNumbers: [10] },
      { tableName: '/ACME/T_ORDER', accessType: 'Write', isCustom: false, isStandard: false, riskLevel: 'Low', recommendation: '', lineNumbers: [12] },
      { tableName: 'EKKO', accessType: 'Read', isCustom: false, isStandard: true, riskLevel: 'Low', recommendation: '', lineNumbers: [14] },
    ],
    uses: [],
    findings: [],
  });
  const row = (o: string) => out.rows.find((r) => r.object === o)!;
  // The owner stays what the name proves; the project comes from SAP's list beside it.
  expect(row('/APMG/PACKAGES').owner).toBe('undetermined');
  expect(openSourceOwnerOf(row('/APMG/PACKAGES'))?.project).toBe('Package Manager for ABAP');
  expect(openSourceOwnerOf(row('/ACME/T_ORDER'))).toBeNull();
  expect(openSourceOwnerOf(row('EKKO'))).toBeNull();
});

test('both IT tables say the project, and neither puts a key on the page', () => {
  for (const file of ['components/analyze/ItTouches.tsx', 'components/workspace/ItAnswers.tsx']) {
    const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(text, file).toContain('openSourceOwnerOf(');
  }
  // The workspace table's owner label itself names the open-source namespace instead of "Not determined"
  // (QA review of dc103d19e0d3); the row keeps its owner classification in the data attribute.
  const answers = fs.readFileSync(path.join(__dirname, '..', 'components/workspace/ItAnswers.tsx'), 'utf8');
  expect(answers).toContain("{openSource ? wt('itv.ownerOpenSource') : wt(OWNER_WORDS[r.owner])}");
  expect(answers).not.toMatch(/^\s*\{wt\(OWNER_WORDS\[r\.owner\]\)\}\s*$/m);
  expect(answers).toContain('data-it-object-owner={r.owner}');
});
