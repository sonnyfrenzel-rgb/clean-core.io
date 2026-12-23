/**
 * The switch from Claude Sonnet 5.5 to Claude Sonnet 5.6 for own Claude keys —
 * **one constant**, prepared 23.12.2026 on the owner's instruction ("bereite
 * alles auf eine sofortige Sonnet 5.6 Umstellung vor, also die
 * Zusatzvereinbarung").
 *
 * The model an own Claude key runs is named in the Additional Agreement on Own
 * Model Keys (clause 4), in the key card (C3) and in every model receipt. A
 * different model is therefore a different wording, and a different wording is a
 * new version of the agreement (`lib/legal/byok-addendum-versions.ts`, clause 12:
 * a change applies only once accepted). So the model and the agreement version
 * move together, from here, and from nowhere else:
 *
 *   - `OWN_CLAUDE_MODEL` / `OWN_CLAUDE_MODEL_NAME` (`lib/model-providers.ts`),
 *   - `BYOK_ADDENDUM_VERSION` (`lib/byok-addendum.ts`) — the version a save
 *     accepts and the proxy requires before a Claude call,
 *   - `BYOK_ADDENDUM_ID` and the published wording at /terms/byok-addendum
 *     (`lib/legal/documents.ts`).
 *
 * Both versions stay archived and published either way; the switch only decides
 * which one is in force. Flipping it is a reviewed commit, after the lawyer's
 * approval of ZV-BYOK-1.1 — and, if the switch happens on another day than the
 * effective date below, after regenerating the 1.1 archive files with that date
 * (`npx tsx scripts/legal/archive-terms.ts --addendum ZV-BYOK-1.1`) before
 * anyone accepted it.
 *
 * No imports, so every module above, client or server, can read it.
 */

/** **The switch.** `false`: Sonnet 5.5 under ZV-BYOK-1.0. `true`: Sonnet 5.6 under ZV-BYOK-1.1. */
export const CLAUDE_SONNET_5_6_LIVE = false;

export interface ClaudeGeneration {
  /** The API id the Messages API, the receipt and the legal register name. */
  model: string;
  /** The same model as a reader reads it, for prose on screen. */
  name: string;
  /** The version of the Additional Agreement that names this model. */
  addendum: string;
  /** The effective date the agreement version states. */
  effectiveOn: { iso: string; en: string; de: string };
}

export const CLAUDE_GENERATIONS = {
  'sonnet-5-5': {
    model: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    addendum: 'ZV-BYOK-1.0',
    // The release date of 3.0.21 (open value `releaseDate`).
    effectiveOn: { iso: '2026-11-09', en: '9 November 2026', de: '9. November 2026' },
  },
  'sonnet-5-6': {
    // Released by Anthropic on 21.12.2026; same price as 5.5, inference_geo "us"
    // supported (platform.claude.com/docs/en/models/sonnet-5-6/migration-guide).
    model: 'claude-sonnet-5-6',
    name: 'Claude Sonnet 5.6',
    addendum: 'ZV-BYOK-1.1',
    // Prepared for a switch on the day of preparation; regenerate the archive files if it moves.
    effectiveOn: { iso: '2026-12-23', en: '23 December 2026', de: '23. Dezember 2026' },
  },
} as const satisfies Record<string, ClaudeGeneration>;

/** The generation a position of the switch selects. Specs pass both positions. */
export function claudeGeneration(sonnet56Live: boolean = CLAUDE_SONNET_5_6_LIVE): ClaudeGeneration {
  return sonnet56Live ? CLAUDE_GENERATIONS['sonnet-5-6'] : CLAUDE_GENERATIONS['sonnet-5-5'];
}

/** The generation in force. */
export const ACTIVE_CLAUDE_GENERATION: ClaudeGeneration = claudeGeneration();
