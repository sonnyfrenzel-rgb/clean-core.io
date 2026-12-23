import { legalBlocks, type LegalBlock } from './markup';
import type { LegalLang } from './open-values';
import { PRIVACY_DE } from './texts/privacy.de';
import { PRIVACY_EN } from './texts/privacy.en';
import { TERMS_DE } from './texts/terms.de';
import { TERMS_EN } from './texts/terms.en';
import { BYOK_ADDENDUM_DE } from './texts/byok-addendum.de';
import { BYOK_ADDENDUM_EN } from './texts/byok-addendum.en';
import { BYOK_ADDENDUM_1_1_DE } from './texts/byok-addendum-1.1.de';
import { BYOK_ADDENDUM_1_1_EN } from './texts/byok-addendum-1.1.en';
import { ACTIVE_CLAUDE_GENERATION } from '../claude-model-switch';
import { REPORT_DE } from './texts/report.de';
import { REPORT_EN } from './texts/report.en';

/**
 * The published legal documents of Fassung 1.1 — one entry per document and
 * language, with the route that publishes it. The trust page and the consent
 * texts are listed separately (`lib/legal/trust-texts.ts`,
 * `lib/legal/consent-texts.ts`) because they are not one flowing text.
 *
 * `tests/legal-texts-release-gate.spec.ts` walks this list.
 */

export type LegalDocumentId = 'privacy' | 'terms' | 'byok-addendum' | 'report';

export interface PublishedLegalDocument {
  id: LegalDocumentId;
  lang: LegalLang;
  route: string;
  source: string;
}

/**
 * The source of each version of the Additional Agreement whose source is kept,
 * per language. ZV-BYOK-1.0 names claude-sonnet-5-5 through the open value
 * `claudeModelId`; ZV-BYOK-1.1 names claude-sonnet-5-6 in its own words, so its
 * wording does not follow the switch. Which one is published at
 * /terms/byok-addendum is `BYOK_ADDENDUM_ID` below.
 */
export const BYOK_ADDENDUM_SOURCES: Readonly<Record<string, Readonly<Record<LegalLang, string>>>> = {
  'ZV-BYOK-1.0': { en: BYOK_ADDENDUM_EN, de: BYOK_ADDENDUM_DE },
  'ZV-BYOK-1.1': { en: BYOK_ADDENDUM_1_1_EN, de: BYOK_ADDENDUM_1_1_DE },
};

/**
 * The identifier of the Additional Agreement in force — from the Claude model
 * switch (`lib/claude-model-switch.ts`), so the published wording and the model
 * it names move together.
 */
export const BYOK_ADDENDUM_ID: string = ACTIVE_CLAUDE_GENERATION.addendum;

/** The rendered blocks of one version of the Additional Agreement, in force or not. */
export function byokAddendumBlocks(id: string, lang: LegalLang): LegalBlock[] {
  const source = BYOK_ADDENDUM_SOURCES[id]?.[lang];
  if (!source) throw new Error(`no source for ${id}/${lang}`);
  return legalBlocks(source, lang);
}

export const LEGAL_DOCUMENTS: readonly PublishedLegalDocument[] = [
  { id: 'privacy', lang: 'en', route: '/datenschutz', source: PRIVACY_EN },
  { id: 'privacy', lang: 'de', route: '/datenschutz/de', source: PRIVACY_DE },
  { id: 'terms', lang: 'en', route: '/terms', source: TERMS_EN },
  { id: 'terms', lang: 'de', route: '/terms/de', source: TERMS_DE },
  { id: 'byok-addendum', lang: 'en', route: '/terms/byok-addendum', source: BYOK_ADDENDUM_SOURCES[BYOK_ADDENDUM_ID].en },
  { id: 'byok-addendum', lang: 'de', route: '/terms/byok-addendum/de', source: BYOK_ADDENDUM_SOURCES[BYOK_ADDENDUM_ID].de },
  // The reporting notes Terms section 7 points to: a notice, not contract text, so not archived (owner decision 22./23.10.2026).
  { id: 'report', lang: 'en', route: '/report', source: REPORT_EN },
  { id: 'report', lang: 'de', route: '/report/de', source: REPORT_DE },
];

export function legalDocument(id: LegalDocumentId, lang: LegalLang): PublishedLegalDocument {
  const doc = LEGAL_DOCUMENTS.find((d) => d.id === id && d.lang === lang);
  if (!doc) throw new Error(`no legal document ${id}/${lang}`);
  return doc;
}

/** The rendered blocks of a document, open values filled in. */
export function legalDocumentBlocks(id: LegalDocumentId, lang: LegalLang): LegalBlock[] {
  return legalBlocks(legalDocument(id, lang).source, lang);
}

/** The label the Terms of Service v2.3.0 call themselves. */
export const TERMS_LABEL = 'v2.3.0';
