/**
 * The ABAP open-source namespaces SAP registers, from SAP's own list
 * (github.com/SAP/abap-open-source-namespaces, Apache-2.0, README table "Existing ABAP Open Source Namespaces").
 *
 * A reserved namespace (`/ACME/…`) does not say whose an object is: it can be SAP's, a partner's or the customer's
 * (`isNamespacedObject`, abcd-classification.ts). The namespaces below are the exception. SAP hands each one out to
 * exactly one open-source project, so an object under `/ABAPGIT/` belongs to that project's code, whoever installed
 * it. The IT view says so instead of "not determined".
 *
 * Only the namespace, the project's name and its URL are copied. The development and repair keys in the same table
 * are left out on purpose. This product never needs them, and a key does not belong in a public repository's code.
 *
 * Read on 13.12.2026 at commit `d6e56a9e` (2026-12-07). Re-read on a change; `tests/open-source-namespaces.spec.ts`
 * holds the table's shape. Not a grade source: the grade of an object stays with SAP's classification file.
 *
 * Pure, no imports.
 */

export interface OpenSourceNamespace {
  /** `/ABAPGIT/`, as SAP lists it. */
  namespace: string;
  /** The project's description as SAP lists it. */
  project: string;
  /** The project's URL as SAP lists it. */
  url: string;
}

export const OPEN_SOURCE_NAMESPACES_SOURCE = {
  repository: 'SAP/abap-open-source-namespaces',
  path: 'README.md',
  commit: 'd6e56a9e',
  readOn: '2026-12-13',
  licence: 'Apache-2.0',
} as const;

/** Sorted by namespace. */
export const OPEN_SOURCE_NAMESPACES: readonly OpenSourceNamespace[] = Object.freeze([
  { namespace: '/ABAPGIT/', project: 'Git client for ABAP', url: 'https://github.com/abapGit' },
  { namespace: '/AGNFRW/', project: 'Agent Integration Processing Framework', url: 'https://github.com/IlyaPrusakou/aipf' },
  { namespace: '/APMG/', project: 'Package Manager for ABAP', url: 'https://github.com/abapPM' },
  { namespace: '/ATRM/', project: 'Transport Request Manager', url: 'https://github.com/RegestaItalia/trm-docs' },
  { namespace: '/AWSEX/', project: 'AWS Example Code Library', url: 'https://github.com/awsdocs/aws-doc-sdk-examples' },
  { namespace: '/AWSLABS/', project: 'AWS Labs', url: 'https://github.com/awslabs' },
  { namespace: '/AWSSAMP/', project: 'AWS Samples', url: 'https://github.com/aws-samples' },
  { namespace: '/AWSSOL/', project: 'AWS Solution Library', url: 'https://github.com/aws-solutions-library-samples' },
  { namespace: '/C2A/', project: 'cds2alv - Generate ALV List Reports for CDS Views', url: 'https://github.com/rku-it-GmbH/cds2alv' },
  { namespace: '/CC4A/', project: 'Code Pal for ABAP Cloud', url: 'https://github.com/SAP/code-pal-for-abap-cloud' },
  { namespace: '/ORK/', project: 'Open Core Kit', url: 'https://github.com/eplamsi' },
  { namespace: '/OTCT/', project: 'Open Tax Compliance Technologies', url: 'https://github.com/openTCT' },
  { namespace: '/RBGRP/', project: 'Rule-based Group', url: 'https://github.com/rulebased-group' },
  { namespace: '/SGALM/', project: 'Self-hosted Simple Application Lifecycle Manager', url: 'https://github.com/sergio-gracia/abap-SimpleALM' },
  { namespace: '/SKYL/', project: 'Skylint', url: 'https://github.com/furkancosgun/skylint' },
  { namespace: '/XLWB/', project: 'XLSX Workbench', url: 'https://github.com/igor-borodin/XLWB' },
  { namespace: '/Z2UI5/', project: 'abap2UI5 is a framework for developing UI5 apps in ABAP', url: 'https://github.com/abap2UI5' },
]);

const BY_NAMESPACE: ReadonlyMap<string, OpenSourceNamespace> = new Map(OPEN_SOURCE_NAMESPACES.map((n) => [n.namespace, n]));

/** The registered open-source namespace an object name sits in (`/ABAPGIT/CL_FOO` → abapGit), else null. */
export function openSourceNamespaceOf(objectName: string): OpenSourceNamespace | null {
  const m = /^(\/[A-Z0-9_]+\/)/.exec(objectName.trim().toUpperCase());
  return m ? (BY_NAMESPACE.get(m[1]) ?? null) : null;
}
