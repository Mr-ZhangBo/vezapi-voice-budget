/**
 * Offline VezAPI reservation estimates for single-voice ElevenLabs speech.
 * Supply the exact text of each intended request. Nothing is transmitted.
 * @module
 */

/** Supported public model identifiers. */
export type VoiceModel =
  | "elevenlabs/text-to-speech-turbo-2-5"
  | "elevenlabs/text-to-speech-v4-turbo";

/** One intended single-voice request. The text is input.text, without JSON escaping. */
export interface VoiceClip {
  readonly model: VoiceModel;
  readonly text: string;
}

/** An estimate omitting the script itself, suitable for displaying in a budget table. */
export interface VoiceEstimate {
  /** Unicode code points in this clip. */
  readonly characters: number;
  /** Estimated hold in VezAPI credits as an exact decimal string. */
  readonly credits: string;
  /** Extra characters that fit without another charge block, or null for a proportional rate. */
  readonly blockHeadroom: number | null;
}

/** Sum of the individual reservations, assuming they all remain outstanding. */
export interface VoicePlan {
  /** One result per clip in the same order as the input. */
  readonly clips: readonly VoiceEstimate[];
  /** Total of all estimates, including clips exceeding the optional cap. */
  readonly totalCredits: string;
  /** Zero-based index of the first clip that would exceed the cap, otherwise null. */
  readonly firstOverBudget: number | null;
}

const unit = 1_000_000n;
const blockModel = "elevenlabs/text-to-speech-turbo-2-5";
const proportionalModel = "elevenlabs/text-to-speech-v4-turbo";

function display(micros: bigint): string {
  const fraction = String(micros % unit).padStart(6, "0").replace(/0+$/, "");
  return String(micros / unit) + (fraction ? "." + fraction : "");
}

function parseLimit(value: string): bigint {
  if (typeof value !== "string" || !/^[0-9]+(?:\.[0-9]{1,6})?$/.test(value)) {
    throw new TypeError("Use a nonnegative decimal credit limit with at most six decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * unit + BigInt(fraction.padEnd(6, "0"));
}

function measure(clip: VoiceClip): { estimate: VoiceEstimate; micros: bigint } {
  if (!clip || (clip.model !== blockModel && clip.model !== proportionalModel)) {
    throw new TypeError("Unsupported single-voice model.");
  }
  const blocked = clip.model === blockModel;
  const limit = blocked ? 5_000 : 10_000;
  const text = clip.text;
  if (typeof text !== "string") throw new TypeError("Expected the final text string.");
  let characters = 0;
  for (const symbol of text) {
    const code = symbol.charCodeAt(0);
    if (symbol.length === 1 && code >= 0xd800 && code <= 0xdfff) {
      throw new TypeError("Text contains an unpaired UTF-16 surrogate.");
    }
    if (++characters > limit) throw new RangeError("Text exceeds " + limit + " characters.");
  }
  if (!characters) throw new RangeError("Empty text.");
  const blocks = Math.ceil(characters / 1_000);
  const micros = blocked ? BigInt(blocks) * 6n * unit : BigInt(characters) * 5_600n;
  return {
    micros,
    estimate: {
      characters,
      credits: display(micros),
      blockHeadroom: blocked ? blocks * 1_000 - characters : null,
    },
  };
}

/**
 * Estimate one credit hold. Preserves whitespace, tags and normalization.
 * Throws on unsupported models, invalid Unicode, empty or oversized text.
 */
export function estimateVoice(clip: VoiceClip): VoiceEstimate {
  return measure(clip).estimate;
}

/**
 * Sum a sequence of individual requests. Pass an optional cap such as "12.50".
 * The first excess is reported even when later clips also exceed the cap.
 * State changes in a live wallet and final settlement are outside this calculation.
 */
export function planVoices(clips: readonly VoiceClip[], cap?: string): VoicePlan {
  if (!Array.isArray(clips)) throw new TypeError("Expected an array of clips.");
  const limit = cap === undefined ? null : parseLimit(cap);
  let total = 0n;
  let firstOverBudget: number | null = null;
  const estimates: VoiceEstimate[] = [];
  for (const clip of clips) {
    const { estimate, micros } = measure(clip);
    total += micros;
    if (limit !== null && total > limit && firstOverBudget === null) {
      firstOverBudget = estimates.length;
    }
    estimates.push(estimate);
  }
  return { clips: estimates, totalCredits: display(total), firstOverBudget };
}
