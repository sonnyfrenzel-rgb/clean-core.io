/**
 * Which model provider an account's own key belongs to — and what a reader is
 * told about the provider, the model and the key that answered.
 *
 * Roadmap 3.0.15, "Data sovereignty over the model", part B: Claude as a BYOK
 * provider beside Gemini. One own key per account, of one provider. The
 * platform's own key (the community key) stays Gemini; part A — moving the
 * platform's calls to Claude — is not built here and needs the quality
 * comparison the roadmap names first. The seam for it is `PLATFORM_PROVIDER`
 * below: the proxy reads it and nothing else decides the platform's provider.
 *
 * **Read bridge, no migration.** Keys stored before 3.0.15 carry no `provider`
 * on their record and the profile carries no `byokProvider`: both read as
 * `gemini`, which is what every one of them is. Nothing in production is
 * rewritten.
 *
 * Pure: one import-free import (the Claude model switch), so the settings
 * screen, the proxy and the specs share it.
 */
import { ACTIVE_CLAUDE_GENERATION } from './claude-model-switch';

/** The providers an own key can belong to. */
/** The longest own model key a route accepts: Gemini and Anthropic keys are about 40 and 110 characters. */
export const MAX_API_KEY_LENGTH = 512;

export const MODEL_KEY_PROVIDERS = ['gemini', 'anthropic'] as const;
export type ModelKeyProvider = (typeof MODEL_KEY_PROVIDERS)[number];

export function isModelKeyProvider(value: unknown): value is ModelKeyProvider {
  return typeof value === 'string' && (MODEL_KEY_PROVIDERS as readonly string[]).includes(value);
}

/**
 * The provider of the platform's own key. Part A of 3.0.15 changes this, and
 * only after the quality comparison; until then the community key is Gemini.
 */
export const PLATFORM_PROVIDER: ModelKeyProvider = 'gemini';

/**
 * **The one switch for the own Claude key** — whether an Anthropic key is
 * selectable in Settings, storable by the save route, testable by the key test
 * and callable by the proxy (`/api/gemini`). Every one of them reads it through
 * `offeredKeyProviders()` / `ownKeyCallRefusal()`, so they cannot disagree, and
 * turning the feature on is this one line.
 *
 * **Off in 3.0.21** (owner decision 06.11.2026): the Claude BYOK code and the
 * Anthropic passages of the legal texts ship, but the key is enabled only once
 * the amended Terms are in effect for accounts (`TERMS_EFFECTIVE_DATE_ISO`) and
 * acceptance tests T01, T03 and T08 have passed (open values `providerSwitchOff`,
 * `t03AdditionalAgreementAcceptance`, `aiMarkingManifest` and the check
 * `anthropicGoLive` in `lib/legal/open-values.ts`). Until then the privacy policy
 * (section 2), the Terms (5.2) and the Trust page say that no Anthropic key can
 * be stored, Settings shows the Anthropic option as not selectable with
 * `ANTHROPIC_OWN_KEY_STATUS`, the save and test routes refuse it, and the proxy
 * refuses a call on an Anthropic key stored before (dev) — all with
 * `PROVIDER_NOT_ENABLED_CODE`, never falling back to the platform key. When it
 * is turned on, an Anthropic key is stored only with the Additional Agreement on
 * Own Model Keys accepted (`lib/byok-addendum.ts`), for a business account (its
 * clause 9), and the status sentence in those texts is replaced with it.
 *
 * **On since 23.12.2026** (owner decision 23.12.2026, way A): the amended Terms
 * are in effect and T01, T03 and T08 are confirmed. Terms v2.3.0 (5.2) and the
 * privacy policy 1.7 (section 2) stay as archived — their status sentence is
 * conditional, its condition is now met, and it is replaced in their next
 * regular versions; the Trust page, which is not an archived text, says the
 * current state at once. The lawyer was asked to confirm this (Vorlage 27).
 */
export const ANTHROPIC_OWN_KEY_OFFERED = true;

/**
 * The providers a save, a key test and a call may use today. `anthropicOffered`
 * exists for the specs that prove both positions of the switch; every caller in
 * the product passes nothing.
 */
export function offeredKeyProviders(anthropicOffered: boolean = ANTHROPIC_OWN_KEY_OFFERED): ModelKeyProvider[] {
  return MODEL_KEY_PROVIDERS.filter((p) => p !== 'anthropic' || anthropicOffered);
}

/**
 * Why a model call on an own key of `provider` is refused by the switch above,
 * or null when it may go out. The proxy asks this before any provider contact;
 * a refusal never falls back to the platform key.
 */
export function ownKeyCallRefusal(provider: ModelKeyProvider, anthropicOffered: boolean = ANTHROPIC_OWN_KEY_OFFERED): string | null {
  if (offeredKeyProviders(anthropicOffered).includes(provider)) return null;
  return `Calls on an own ${PROVIDER_LABEL[provider]} key are not enabled yet (${PROVIDER_NOT_ENABLED_CODE}). Nothing was sent, and the platform key was not used instead. ${provider === 'anthropic' ? ANTHROPIC_OWN_KEY_STATUS : ''}`.trim();
}

/** The code a save or a key test carries when it names a provider that is not enabled yet. */
export const PROVIDER_NOT_ENABLED_CODE = 'byok-provider-not-enabled';

/**
 * What Settings and a refused save say while the own Anthropic key is not
 * enabled — the English mirror of the status sentence in the privacy policy
 * (section 2) and the Terms (5.2), and of the Trust page until 23.12.2026. With
 * the switch on it is shown nowhere in the product; it stays because the two
 * archived texts still carry it (way A) and a switch-off would show it again.
 */
export const ANTHROPIC_OWN_KEY_STATUS =
  'We will enable own Anthropic keys once the functions they require have passed acceptance; until then no Anthropic key can be stored, and the settings show the current status.';

/** Why a provider cannot be chosen now, or null when it can. */
export function providerUnavailableReason(provider: ModelKeyProvider, anthropicOffered: boolean = ANTHROPIC_OWN_KEY_OFFERED): string | null {
  if (offeredKeyProviders(anthropicOffered).includes(provider)) return null;
  return provider === 'anthropic' ? `Not available yet. ${ANTHROPIC_OWN_KEY_STATUS}` : 'Not available.';
}

/**
 * The providers an own key can belong to today, in a short phrase — "Google
 * Gemini or Claude (Anthropic)", or "Google Gemini" with the switch off. For
 * the lines of the landing page and the demo showcase that say it in a few
 * words where `lib/model-provider-sentence.ts` says it in a sentence; both read
 * the switch, so neither can announce a key that is not offered or miss one
 * that is. No model version: the model behind a Claude key
 * (`OWN_CLAUDE_MODEL`) changes without the public copy changing.
 */
export function ownKeyProvidersPhrase(anthropicOffered: boolean = ANTHROPIC_OWN_KEY_OFFERED): string {
  return anthropicOffered ? 'Google Gemini or Claude (Anthropic)' : 'Google Gemini';
}

export const OWN_KEY_PROVIDERS_PHRASE = ownKeyProvidersPhrase();

/**
 * The per-provider switch-off (legal review 22.10.2026, acceptance T01; the
 * Additional Agreement, clause 6): should the recipient of a provider change or
 * the basis for calling it cease, the operator stops every call to that
 * provider — **without** a deploy, by setting the server environment variable
 * `MODEL_PROVIDERS_SUSPENDED` (comma-separated provider ids, e.g.
 * `anthropic`). A suspended provider is never replaced by another provider or
 * by the platform key: the step stops and says why, the stored key stays until
 * its owner deletes it, and Settings says so beside the key.
 *
 * Pure: the caller hands the variable's value in; an unknown id is ignored.
 */
export const MODEL_PROVIDERS_SUSPENDED_ENV = 'MODEL_PROVIDERS_SUSPENDED';

export function suspendedProvidersOf(value: string | null | undefined): ModelKeyProvider[] {
  if (!value) return [];
  const named = value.split(',').map((s) => s.trim().toLowerCase());
  return MODEL_KEY_PROVIDERS.filter((p) => named.includes(p));
}

/** The code a refused call carries when its provider is switched off. */
export const PROVIDER_SUSPENDED_CODE = 'model-provider-suspended';

/** What the step and Settings say when a provider is switched off. */
export function providerSuspendedMessage(provider: ModelKeyProvider): string {
  return `Calls to ${PROVIDER_LABEL[provider]} are switched off by the operator (${PROVIDER_SUSPENDED_CODE}). Nothing was sent, and no other provider or key was used instead. Your stored key stays until you delete it; until then, the model steps of this account are not available.`;
}

/**
 * 3.0.21 (owner decision B6) — the code a step the product started by itself
 * carries when it is refused because the account has not switched "Automatic
 * steps" on for its own key. The screens read the code and offer the step on a
 * click instead; nothing is shown as an error.
 */
export const AUTO_STEPS_OFF_CODE = 'own-key-auto-steps-off';

export function autoStepsOffMessage(providerLabel: string): string {
  return `Automatic steps are off for your own ${providerLabel} key (${AUTO_STEPS_OFF_CODE}). Nothing was sent. Start the step with a click, or switch automatic steps on in Settings.`;
}

/**
 * Whether a step the product starts by itself may run for this account now:
 * on the platform key always; on an own key only with the switch on.
 */
export function autoStepsAllowed(a: { keySource: 'byok' | 'community' | null; autoSteps: boolean }): boolean {
  return a.keySource === 'community' || (a.keySource === 'byok' && a.autoSteps);
}

/**
 * The data region of every call on an own Claude key (legal review B7, the
 * Additional Agreement clause 6): `inference_geo: "us"` — the direct API knows
 * only `us` and `global`, and a named region documents better than `global`.
 * Anthropic charges 1.1× its standard price for it, which the key owner bears.
 * Supported from Claude 4.6 on; `OWN_CLAUDE_MODEL` below is newer.
 */
export const ANTHROPIC_INFERENCE_GEO = 'us';

/**
 * The provider id a model receipt and a signed run carry. `google-gemini` is
 * the value every receipt and run before 3.0.15 carries
 * (`MODEL_PROVIDER_ID` in `lib/model-receipt.ts`); it is unchanged, so those
 * verify as before.
 */
export const RECEIPT_PROVIDER_ID: Readonly<Record<ModelKeyProvider, string>> = {
  gemini: 'google-gemini',
  anthropic: 'anthropic',
};

/** What a person reads for a provider. */
export const PROVIDER_LABEL: Readonly<Record<ModelKeyProvider, string>> = {
  gemini: 'Google Gemini',
  anthropic: 'Anthropic Claude',
};

/** The label for a provider id as a receipt or a run records it; the id itself when it is not one of ours. */
export function providerLabelOfReceiptId(id: string | null | undefined): string | null {
  if (!id) return null;
  for (const p of MODEL_KEY_PROVIDERS) if (RECEIPT_PROVIDER_ID[p] === id) return PROVIDER_LABEL[p];
  return id;
}

/** How a key of each provider begins — a placeholder, never a check. */
export const KEY_PLACEHOLDER: Readonly<Record<ModelKeyProvider, string>> = {
  gemini: 'AIzaSy...',
  anthropic: 'sk-ant-...',
};

/**
 * The Claude model an own Claude key runs — **the one place it is set**.
 *
 * Every stage asks the proxy for a Gemini model name (`PRODUCT_GEMINI_MODEL`,
 * the naming stage's lighter one); with an own Claude key those requests run
 * on this model instead. Changing it is a reviewed commit, because the model's
 * name goes into the model receipt, as with `PRODUCT_GEMINI_MODEL`.
 *
 * Read from the one switch in `lib/claude-model-switch.ts`
 * (`CLAUDE_SONNET_5_6_LIVE`): the model is named in the Additional Agreement, so
 * it changes only together with the agreement version that names it —
 * `claude-sonnet-5-5` under ZV-BYOK-1.0, `claude-sonnet-5-6` under ZV-BYOK-1.1.
 */
export const OWN_CLAUDE_MODEL: string = ACTIVE_CLAUDE_GENERATION.model;

/**
 * The same model as a reader reads it, for prose on screen. The id above is
 * what the API, the receipt and the legal register name; in a sentence it is a
 * machine string (`tests/helpers/machine-strings.ts`). Changed with the id.
 */
export const OWN_CLAUDE_MODEL_NAME: string = ACTIVE_CLAUDE_GENERATION.name;

/** The Claude models the proxy may call. Only a model named here is ever sent. */
export const ALLOWED_CLAUDE_MODELS: ReadonlySet<string> = new Set([OWN_CLAUDE_MODEL]);

/** Whose key answered: the account's own, or the platform's. */
export type KeyOwner = 'own' | 'platform';

export const KEY_OWNER_LABEL: Readonly<Record<KeyOwner, string>> = {
  own: 'your own key',
  platform: 'the platform key',
};

/**
 * The provider of the account's own key, read from the profile — the read
 * bridge. `null` when no own key is configured. A profile that says a key is
 * configured and names no provider is a key saved before 3.0.15: Gemini.
 * A provider value this code does not know is returned as `'unknown'`, so the
 * caller refuses rather than guesses (and never falls back to the platform key).
 */
export function ownKeyProviderOf(
  profile: { byokConfigured?: unknown; byokProvider?: unknown } | null | undefined,
): ModelKeyProvider | 'unknown' | null {
  if (!profile) return null;
  const named = profile.byokProvider;
  if (named !== undefined && named !== null) return isModelKeyProvider(named) ? named : 'unknown';
  return profile.byokConfigured === true ? 'gemini' : null;
}

/**
 * The provider a stored key record belongs to — the same bridge for the
 * record in `user_secrets/{uid}/providers/{id}`. A record without `provider`
 * is a Gemini record from before 3.0.15 and is only valid under the `gemini`
 * document; a record whose `provider` disagrees with its document is not read.
 */
export function storedKeyProviderOf(record: { provider?: unknown }, docId: string): ModelKeyProvider | null {
  const p = record.provider === undefined || record.provider === null ? 'gemini' : record.provider;
  return isModelKeyProvider(p) && p === docId ? p : null;
}

/** What `/api/gemini` records per stage on the account: the last answer and who served it. */
export interface StageAnswerRecord {
  provider: string;
  modelId: string;
  keyOwner: KeyOwner;
  /** ISO time of the call. */
  at: string;
  /**
   * 3.0.21 — where the provider says inference ran (`usage.inference_geo` of a
   * Claude answer). Absent for Gemini and for records written before.
   */
  inferenceGeo?: string;
}

export function isStageAnswerRecord(v: unknown): v is StageAnswerRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.provider === 'string' && typeof r.modelId === 'string' && (r.keyOwner === 'own' || r.keyOwner === 'platform') && typeof r.at === 'string';
}

/** "Anthropic Claude · claude-sonnet-5-5 · your own key" — the line a stage shows. */
export function answeredByLine(a: { provider: string; modelId: string; keyOwner: KeyOwner }): string {
  return `${providerLabelOfReceiptId(a.provider)} · ${a.modelId} · ${KEY_OWNER_LABEL[a.keyOwner]}`;
}

/**
 * Whether a recorded answer is worth writing again: only when who answered
 * changed, or the record is older than the window — a generation makes up to
 * 64 calls, and the account needs to know who answered, not each call.
 */
export const STAGE_ANSWER_REFRESH_MS = 10 * 60 * 1000;

export function stageAnswerNeedsWrite(previous: unknown, next: StageAnswerRecord): boolean {
  if (!isStageAnswerRecord(previous)) return true;
  if (previous.provider !== next.provider || previous.modelId !== next.modelId || previous.keyOwner !== next.keyOwner) return true;
  if ((previous.inferenceGeo ?? null) !== (next.inferenceGeo ?? null)) return true;
  const before = Date.parse(previous.at);
  const now = Date.parse(next.at);
  return !Number.isFinite(before) || !Number.isFinite(now) || now - before >= STAGE_ANSWER_REFRESH_MS;
}

/**
 * Where code goes, per provider — for the Trust page. Links to the provider's
 * own terms rather than a paraphrase of them: what a provider does with API
 * data, and where, is the provider's statement to make and to change.
 */
export const PROVIDER_TERMS: Readonly<Record<ModelKeyProvider, ReadonlyArray<{ label: string; href: string }>>> = {
  gemini: [
    { label: 'Gemini API Additional Terms of Service', href: 'https://ai.google.dev/gemini-api/terms' },
    { label: 'Google Privacy Policy', href: 'https://policies.google.com/privacy' },
  ],
  anthropic: [
    { label: 'Anthropic Commercial Terms of Service', href: 'https://www.anthropic.com/legal/commercial-terms' },
    { label: 'Anthropic Privacy Policy', href: 'https://www.anthropic.com/legal/privacy' },
  ],
};
