# ElevenLabs API costs for a batch of voice clips

A browser counter says a line has 1,001 characters. Will the ElevenLabs API reserve a second block for it? In JavaScript, replacing the last letter of a 1,000-character string with the surname character 𠮷 makes `.length` report 1,001. The text still has 1,000 Unicode code points. That distinction can double a cost estimate.

This TypeScript library from VezAPI counts the exact single-voice text, estimates each hold and flags the first clip that crosses a budget. It runs locally with no key, network calls or dependencies. It uses BigInt internally and returns decimal strings that serialize to JSON.

## Try the boundary

```ts
import { estimateVoice, planVoices } from "jsr:@vezapi/voice-budget";

const model = "elevenlabs/text-to-speech-turbo-2-5" as const;
const text = "文".repeat(999) + "𠮷";
console.log(text.length); // 1001 UTF-16 code units
console.log(estimateVoice({ model, text }));
// { characters: 1000, credits: "6", blockHeadroom: 0 }

const plan = planVoices([
  { model, text },
  { model, text: text + "。" },
  { model: "elevenlabs/text-to-speech-v4-turbo", text: "Ready" },
], "18");
console.log(plan.totalCredits);    // "18.028"
console.log(plan.firstOverBudget); // 2, the third clip
```

The first two jobs fit the cap exactly. The third pushes the estimate over by 0.028 credits. The function still returns the complete plan. Use the index to decide where to pause, then read the current wallet balance before scheduling more work.

## How the estimates work

| Planned text and requests | Turbo 2.5 | V4 Turbo |
| --- | ---: | ---: |
| 999 code points | 6 | 5.5944 |
| 1,000 code points | 6 | 5.6 |
| 1,001 code points | 12 | 5.6056 |
| Two separate requests of 500 each | 12 | 5.6 |

Figures are VezAPI credits. Turbo 2.5 reserves 6 per started block of 1,000 characters per request, up to 5,000 characters. V4 Turbo reserves 5.6 per 1,000 proportionally, up to 10,000 characters. Check [VezAPI’s ElevenLabs API pricing](https://vezapi.com/models/elevenlabs/#pricing) before planning a production batch. These rates were checked on December 18, 2026 and are fixed in this version. Settlement depends on actual reported consumption.

- Count the final string after inserting names, whitespace, punctuation and any audio tags. The library does no trimming or normalization. A combining accent can add a code point without adding a visible letter.
- Pass one item per planned request. For Turbo 2.5, `blockHeadroom` is the number of extra characters that fit in the current block. For V4 Turbo it is `null`.
- The optional cap is a nonnegative decimal string with up to six decimal places. An omitted cap or a batch within the cap returns `firstOverBudget: null`. An empty batch totals zero.
- Empty or overlong text throws a RangeError. Unsupported models, malformed strings containing unpaired surrogates and invalid caps throw a TypeError. No voice IDs or account permissions are validated. Multi-speaker dialogue needs a different estimate.

## Connect the estimate to a job

For a real single-voice job, use the same model and pass the measured text as `input.text` with a supported `input.voice` in a server-side `POST /api/v1/jobs/createTask`. Keep credentials on the server. Send no price from the client.

Check HTTP and API status, then save `data.taskId`. Poll `GET /api/v1/jobs/recordInfo?taskId=YOUR_TASK_ID`. If polling times out, check the existing task again. A duplicate creation could reserve credits twice. On success, parse the JSON string in `data.resultJson` and read `resultUrls`.

The example uses synthetic text. The calculations were checked offline without generating speech.
