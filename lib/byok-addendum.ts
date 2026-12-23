/**
 * The Additional Agreement on Own Model Keys (ZV-BYOK-1.0; ZV-BYOK-1.1 prepared
 * behind `CLAUDE_SONNET_5_6_LIVE`, `lib/claude-model-switch.ts`) — what the product
 * needs of it, in one place (roadmap 3.0.21, owner 22.10.2026: the own Claude
 * key is offered as a BYOK feature; legal review of 22.10.2026, E24–E27, T01,
 * T03).
 *
 * An own **Anthropic** key is stored only together with an acceptance of this
 * agreement; a Gemini key needs none (sections 5.2–5.4 of the Terms alone apply
 * to it). The agreement's full wording is a legal page
 * (`/terms/byok-addendum`, German `/terms/byok-addendum/de`); this module holds
 * the version, the acceptance sentence (E26) and the notices the key card shows
 * (E27). It does not paraphrase the agreement.
 *
 * **What an acceptance records** (`byok_agreement_events`, written by the
 * Admin SDK only — `lib/firebase-admin.ts`, `recordByokAgreementEvent`): the
 * version, the **language version of the text the account accepted** (not the
 * interface locale — the key card lets the reader accept the English or the
 * German wording), the digest of that wording where it is archived, the server
 * time and the account. An ending is recorded the same way, with how it ended.
 * Each acceptance belongs to one storing of a key: storing an Anthropic key
 * again accepts the version then in force again (T03).
 *
 * **Why the checkbox is one sentence.** The review struck the earlier
 * "I am aware that …" confirmation: a confirmation of facts in standard terms
 * does not hold against consumers (§ 309 no. 12 b BGB). The information stands
 * in the notices above the box; the box accepts the agreement, whose clause 9
 * carries the account's warranty that its Anthropic account is a business
 * account held with Anthropic Ireland, Limited. There is deliberately no second
 * "I confirm …" box.
 *
 * Pure: only the two import-free archive registries and the import-free Claude
 * model switch, so the settings card, the
 * save route and the specs share it.
 */
import { ARCHIVED_BYOK_ADDENDUM_VERSIONS } from './legal/byok-addendum-versions';
import { ARCHIVED_TERMS_VERSIONS } from './terms-versions';
import { ACTIVE_CLAUDE_GENERATION } from './claude-model-switch';

/**
 * The version an acceptance names. A new wording is a new version. Read from
 * the Claude model switch (`lib/claude-model-switch.ts`): ZV-BYOK-1.0 names
 * claude-sonnet-5-5, ZV-BYOK-1.1 names claude-sonnet-5-6, and the version in
 * force moves only with the model.
 */
export const BYOK_ADDENDUM_VERSION: string = ACTIVE_CLAUDE_GENERATION.addendum;

/**
 * The code a Claude call carries when the stored Anthropic key was accepted
 * under another version than the one in force (23.12.2026, prepared with
 * ZV-BYOK-1.1). Clause 12 of the agreement: a change applies only once the
 * account accepts it expressly — so the proxy does not run the new model under
 * the old acceptance. Nothing is sent, nothing falls back to the platform key
 * (clause 8); storing the key again accepts the version in force (clause 11).
 */
export const ADDENDUM_OUTDATED_CODE = 'byok-addendum-outdated';

/**
 * Why a Claude call on a key accepted under `accepted` is refused, or null when
 * the acceptance names the version in force. A key without a recorded version
 * is refused as well: a stored Anthropic key always carries one (since 3.0.21),
 * and a record without it is not read as an acceptance.
 */
export function addendumOutdatedRefusal(accepted: unknown, inForce: string = BYOK_ADDENDUM_VERSION): string | null {
  if (accepted === inForce) return null;
  const named = typeof accepted === 'string' && /^ZV-BYOK-\d+\.\d+$/.test(accepted) ? accepted : 'no recorded version';
  return `Your Anthropic key was stored under the Additional Agreement on Own Model Keys ${named}; the version in force is ${inForce} (${ADDENDUM_OUTDATED_CODE}). Nothing was sent, and the platform key was not used instead. Store your key again in Settings and accept ${inForce} to continue.`;
}

/** The language versions of the agreement a reader can accept. */
export const BYOK_ADDENDUM_LANGUAGES = ['en', 'de'] as const;
export type ByokAddendumLanguage = (typeof BYOK_ADDENDUM_LANGUAGES)[number];

export function isByokAddendumLanguage(value: unknown): value is ByokAddendumLanguage {
  return typeof value === 'string' && (BYOK_ADDENDUM_LANGUAGES as readonly string[]).includes(value);
}

/** Where each language version of the full wording is published. */
export const BYOK_ADDENDUM_PATH: Readonly<Record<ByokAddendumLanguage, string>> = {
  en: '/terms/byok-addendum',
  de: '/terms/byok-addendum/de',
};

/** The language names a reader chooses between, each in its own language. */
export const BYOK_ADDENDUM_LANGUAGE_LABEL: Readonly<Record<ByokAddendumLanguage, string>> = {
  en: 'English',
  de: 'Deutsch',
};

/**
 * The acceptance sentence beside the checkbox — legal review E26, word for
 * word, per language version. The address in brackets is the published page.
 */
export const BYOK_ADDENDUM_ACCEPT_TEXT: Readonly<Record<ByokAddendumLanguage, string>> = {
  en: `I accept the Additional Agreement on Own Model Keys (${BYOK_ADDENDUM_VERSION}, Anthropic; full wording: clean-core.io/terms/byok-addendum).`,
  de: `Ich nehme die Zusatzvereinbarung zu eigenen Modellschlüsseln (${BYOK_ADDENDUM_VERSION}, Anthropic; vollständiger Wortlaut: clean-core.io/terms/byok-addendum/de) an.`,
};

/**
 * SHA-256 of each archived language version's wording (LF-normalised), as
 * `lib/terms-versions.ts` pins the Terms — read from the archive registry
 * (`lib/legal/byok-addendum-versions.ts`), whose digests
 * `tests/legal-archive-sync.spec.ts` recomputes from the files (T03). A
 * version or language not archived records `null` — "the wording is not
 * pinned for this version" — and never a digest of something adjacent
 * (`lib/consent.ts` explains why).
 */
export const BYOK_ADDENDUM_DIGESTS: Readonly<Record<string, Partial<Record<ByokAddendumLanguage, string>>>> = Object.fromEntries(
  ARCHIVED_BYOK_ADDENDUM_VERSIONS.map((v) => [v.id, Object.fromEntries(v.files.map((f) => [f.lang, f.sha256]))]),
);

export function byokAddendumSha256(version: string, language: ByokAddendumLanguage): string | null {
  return BYOK_ADDENDUM_DIGESTS[version]?.[language] ?? null;
}

/**
 * The Terms version an Anthropic key needs (Additional Agreement clause 1;
 * Terms 5.2; T03): Terms v2.3.0 or later. Version ids are ISO dates, so "later" is
 * a string comparison against the id of the archived version labelled Terms v2.3.0.
 */
export const BYOK_MIN_TERMS_LABEL = 'v2.3.0'; // Terms v2.3.0
export const BYOK_MIN_TERMS_VERSION: string = (() => {
  const v = ARCHIVED_TERMS_VERSIONS.find((t) => t.label === BYOK_MIN_TERMS_LABEL);
  if (!v) throw new Error(`no archived Terms ${BYOK_MIN_TERMS_LABEL}`);
  return v.version;
})();

/** Whether an account that accepted `accepted` may store an Anthropic key. */
export function termsAllowAddendum(accepted: unknown): boolean {
  return typeof accepted === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(accepted) && accepted >= BYOK_MIN_TERMS_VERSION;
}

/** The code a save carries when the account has not accepted Terms v2.3.0 or later. */
export const ADDENDUM_TERMS_REQUIRED_CODE = 'byok-addendum-terms-required';

/** Which providers' keys need the agreement. */
export function addendumRequired(provider: string): boolean {
  return provider === 'anthropic';
}

/** The code a save carries when the acceptance is missing or names another version. */
export const ADDENDUM_REQUIRED_CODE = 'byok-addendum-required';

export interface ByokAddendumAcceptance {
  version: string;
  language: ByokAddendumLanguage;
}

/**
 * Reads the acceptance a save request carries:
 * `{ addendum: { version, language, accepted: true } }`. Only the version in
 * force and a published language version count; anything else is no
 * acceptance. The digest is never taken from the request — the server derives
 * it from the version and language it records.
 */
export function addendumAcceptanceOf(body: unknown): ByokAddendumAcceptance | null {
  const a = (body as { addendum?: unknown } | null)?.addendum as { version?: unknown; language?: unknown; accepted?: unknown } | undefined;
  if (!a || typeof a !== 'object') return null;
  if (a.accepted !== true || a.version !== BYOK_ADDENDUM_VERSION || !isByokAddendumLanguage(a.language)) return null;
  return { version: a.version, language: a.language };
}

/** How an agreement ended, as the proof log records it. */
export type ByokAgreementEnding =
  /** "Delete key and end agreement" in Settings. */
  | 'settings'
  /** A declaration in text form to the operator, who blocked and then deleted the key (clause 11). */
  | 'text-form'
  /** The Anthropic key was replaced by a Gemini key. */
  | 'replaced';

export type ByokAgreementEvent =
  | { kind: 'accepted'; version: string; language: ByokAddendumLanguage }
  | { kind: 'blocked' }
  | { kind: 'ended'; ending: ByokAgreementEnding };

/**
 * The notices of the key card — legal review E27 (C3 for Anthropic, C4 for
 * Gemini), English as the interface is. Shown above the key field, before
 * anything is stored.
 */
export const OWN_KEY_NOTICES = {
  anthropic: {
    field:
      'Charges of the model provider arise in your own contractual relationship with Anthropic; we neither bill nor reimburse them. We call Anthropic with the data region “us” (10 % surcharge on Anthropic’s standard price, which you bear). Requirement: a business account with Anthropic Ireland, Limited.',
    points: [
      {
        title: 'Your contract with Anthropic',
        text: 'Anthropic offers its API for business use only. Store only the key of a business account held with Anthropic Ireland, Limited.',
      },
      {
        title: 'Outside the EU',
        text: 'We call Anthropic with the data region “us”; your request is processed only in the United States, and data at rest is kept in the United States according to Anthropic. The transfer to the United States is made by Anthropic Ireland, Limited as your processor; Anthropic is not certified under the EU-U.S. Data Privacy Framework.',
      },
      {
        title: 'Ending',
        text: 'You end the agreement at any time with “Delete key and end agreement” in the settings (two-factor sign-in required) or with a message to info@clean-core.io; the platform key then applies again. Your account and projects remain.',
      },
    ],
  },
  gemini: {
    field: null,
    points: [
      {
        title: 'Tier',
        text: 'Use an own Gemini key from a Google Cloud project with an active Cloud Billing account (paid tier); only there does Google not use your requests for training, and limited logging serves only abuse detection and legally required disclosures. For users in the EEA, Switzerland and the UK, Google applies these rules under its terms (as of 28 April 2026) to the unpaid quota as well; outside those regions, without a billing account, Google’s free-tier terms apply (use for training, human review).',
      },
    ],
  },
} as const;

/** The automatic-steps notice and switch label (E27, C3/C4 "Automatic steps"). */
export function autoStepsNotice(providerLabel: string): string {
  return `We start some steps ourselves when a project is opened. On your ${providerLabel} key they run only if you switch this on here.`;
}
export const AUTO_STEPS_SWITCH_LABEL = 'Automatic steps on my key';
