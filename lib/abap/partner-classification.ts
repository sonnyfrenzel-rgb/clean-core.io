/**
 * Partner classifications — the words a surface uses for them (owner decision 13.12.2026).
 *
 * SAP's Cloudification Repository carries, beside SAP's own files, one file per
 * partner namespace in `src/partner/` (objectClassifications_EBY.json for /EBY/,
 * …). A partner writes its file with SAP's report SYCM_API_CLASSIFICATION_MANAGR
 * (SAP Note 3630552) and offers it to SAP as a pull request; SAP merges it. The
 * classification in it is therefore the PARTNER's statement about its own
 * objects, merged by SAP — never SAP's own classification. A grade that comes
 * from one of these files says so, wherever it is shown.
 *
 * Pure and free of imports: the analysis panel that prints these words is a
 * client component, and the catalog stays on the server
 * (`tests/client-catalog-boundary.spec.ts`).
 */

/** Which partner file a grade was read from. Travels beside the grade; never part of anything signed. */
export interface PartnerClassificationRef {
  /** The partner namespace without slashes, e.g. `EBY`. */
  namespace: string;
  /** The file SAP merged, e.g. `objectClassifications_EBY.json`. */
  file: string;
  /** The upstream commit the file was synced at. */
  commit?: string;
}

/** The short label a chip or column prints. */
export const PARTNER_CLASSIFICATION_LABEL = 'Partner classification';

/** The chip note beside an imported grade read from a partner file (an SAP-file grade says "SAP data"). */
export const PARTNER_CLASSIFICATION_NOTE = 'partner data';

/** The one sentence that says where a partner grade comes from, and whose statement it is. */
export function partnerClassificationSentence(ref: PartnerClassificationRef, state?: string): string {
  const listed = state ? `lists it as ${state}` : 'lists it';
  return (
    `Partner classification: the partner that owns namespace /${ref.namespace}/ ${listed} in ${ref.file}, ` +
    `which SAP merged into its Cloudification Repository. This is the partner's statement about its own object, ` +
    `not SAP's classification.`
  );
}

/** The classification half's label, marked as the partner's (e.g. "Classic API (partner classification)"). */
export function partnerClassificationViewLabel(label: string): string {
  return `${label} (partner classification)`;
}
