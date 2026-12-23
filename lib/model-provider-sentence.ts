import { ANTHROPIC_OWN_KEY_OFFERED, PLATFORM_PROVIDER } from './model-providers';
import { TERMS_EFFECTIVE_DATE_ISO } from './legal/open-values';

/**
 * One sentence for the model providers on the public pages (roadmap 3.5.5 item (5)): /clean-core-explained, /whitepaper,
 * the guide FAQ and /how-it-works say it the way home says it (since 23.12.2026 home and the demo showcase read the
 * short form, `OWN_KEY_PROVIDERS_PHRASE` in `./model-providers`), and none of them can drift from the switch.
 *
 * Derived, never typed: the own Claude key is offered when `ANTHROPIC_OWN_KEY_OFFERED` is on — the one switch the
 * settings, the save route and the proxy read. While it is off the sentence names the announced day
 * (`TERMS_EFFECTIVE_DATE_ISO`, the day the amended Terms take effect); once that day has passed with the switch still
 * off, it no longer promises a date that did not hold. The platform's own key stays Gemini (`PLATFORM_PROVIDER`).
 *
 * Pure apart from the clock, which a spec passes.
 */
export interface ProviderSentenceOptions {
  anthropicOffered?: boolean;
  /** The announced day, YYYY-MM-DD, or null when none is set. */
  claudeFromIso?: string | null;
  now?: Date;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-23" → "23 December 2026", read as a calendar date (no time zone can move it). */
function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** When the own Claude key comes, as the end of a sentence, or null when it is offered. */
function claudeWhen({ anthropicOffered = ANTHROPIC_OWN_KEY_OFFERED, claudeFromIso = TERMS_EFFECTIVE_DATE_ISO, now = new Date() }: ProviderSentenceOptions): string | null {
  if (anthropicOffered) return null;
  if (claudeFromIso && /^\d{4}-\d{2}-\d{2}$/.test(claudeFromIso) && now.toISOString().slice(0, 10) < claudeFromIso) {
    return `from ${longDate(claudeFromIso)}`;
  }
  return 'once it has passed acceptance';
}

/**
 * The own-key sentence: "Your own model key is a Google Gemini key; a Claude key (Anthropic) can be used from
 * 23 December 2026." — or, with the switch on, "Your own model key can be a Google Gemini key or a Claude key
 * (Anthropic)."
 */
export function ownModelKeySentence(options: ProviderSentenceOptions = {}): string {
  const when = claudeWhen(options);
  return when
    ? `Your own model key is a Google Gemini key; a Claude key (Anthropic) can be used ${when}.`
    : 'Your own model key can be a Google Gemini key or a Claude key (Anthropic).';
}

/**
 * The provider sentence with the platform key in front: "The language model is Google Gemini on the platform key.
 * Your own model key is …".
 */
export function modelProvidersSentence(options: ProviderSentenceOptions = {}): string {
  const platform = PLATFORM_PROVIDER === 'gemini' ? 'Google Gemini' : 'Claude by Anthropic';
  return `The language model is ${platform} on the platform key. ${ownModelKeySentence(options)}`;
}

/** The two sentences as the pages use them, read once when the module loads (a deploy or a revalidation reads them again). */
export const OWN_MODEL_KEY_SENTENCE = ownModelKeySentence();
export const MODEL_PROVIDERS_SENTENCE = modelProvidersSentence();
