# ai generation

The guided flow at `/generate` (`web/src/pages/GeneratePage.tsx`): paste a
job description, check the application questions against the question bank
first (see [memory-stores.md](memory-stores.md)'s `questions.json` — no
model call for anything already answered), and only the genuinely new
questions go any further.

Those new questions can be answered three ways. **The first needs no API
key, no provider account and no billing at all**, and is the default the UI
leads with.

## 1. manual — copy the prompt (free, no key)

`buildPrompt` assembles the whole prompt — voice rules, profile, the CV for
the picked language, the matched proof points, and similar past answers as
few-shot examples — and calls no model. The page shows it to copy into
whichever assistant you already have open (a claude.ai or ChatGPT
subscription, whatever), and parses the reply you paste back.

The paste parser (`web/src/lib/generateParse.ts`) is deliberately forgiving:
`{"answers": [...]}`, a bare array, wrapped in a code fence, surrounded by
"Sure! Here you go:" chatter — all fine. For a single question it accepts
plain prose with no JSON at all.

Two copy-pastes per batch of questions, and everything else — question-bank
reuse, context assembly, saving answers back — works exactly as it does in
automatic mode. **This is the only route with no ongoing cost and no new
place your CV and salary expectations get sent.**

## 2. gemini — automatic, free tier (an API key, but no billing)

Google AI Studio issues an API key with **no credit card and no billing
account**: sign in at [aistudio.google.com](https://aistudio.google.com),
create a key, done. The free tier is Flash-only and rate-limited (roughly
10–15 requests/minute), which is far more than this app needs.

**Privacy tradeoff, read before choosing this.** Google may use free-tier
inputs and outputs to improve their models. This app's prompts carry your
CV, salary expectations, phone number and contact details, so this is a real
decision, not a formality. The paid tier doesn't do this — but paying is
exactly what this option exists to avoid. If that tradeoff doesn't sit
right, use manual mode.

Script Properties: `GEMINI_API_KEY`, optionally `GEMINI_MODEL` (defaults to
`gemini-3.5-flash-lite`, verified working against a real free-tier key on
2026-09-07). Free-tier model ids move faster than this default does: 2.0
Flash was shut down in June 2026, and 2.5 Flash Lite now 404s for free-tier
keys while still being listed as stable in the public model docs. So if a
call 404s, the error says to set `GEMINI_MODEL` to a current Flash model —
your account's actual free-tier list is at
[aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit),
which beats guessing from the docs.

> Implementation note: `callGemini_` uses the `generateContent` endpoint.
> Google now recommends the newer Interactions API for new projects, but
> `generateContent` remains documented and its request/response shape is the
> stable, widely-used one. Migrating is a change to one function.

## 3. anthropic — automatic, paid

A [console.anthropic.com](https://console.anthropic.com) key, billed per
token on its own account — **separate from a claude.ai Pro subscription,
which grants no API access or credits**. Script Properties:
`ANTHROPIC_API_KEY`, optionally `ANTHROPIC_MODEL` (defaults to
`claude-haiku-4-5-20251001`, the cheapest current model).

## picking a provider

`generate` reads `GENERATE_PROVIDER` (`gemini` | `anthropic`); with it
unset it uses whichever key is present, preferring the free one. With no key
at all it fails with an error pointing back at manual mode — nothing is ever
charged silently, and `buildPrompt` keeps working regardless.

## deploying

`apps-script/` is **not** deployed by CI (see
[deployment.md](deployment.md)'s "what the workflow does not touch") —
`clasp push` and `clasp deploy` by hand to the pinned deployment id, same as
every other backend change. Until that happens, both `/generate` buttons
fail cleanly with "unknown action".

## context assembly

Per call, in order: `voice.md` verbatim, `profile.json` as structured JSON,
the CV text for the picked language variant, up to three `evidence.json`
items whose tags overlap the JD's own words
(`web/src/lib/evidenceMatch.ts` — plain token overlap, no embeddings), and —
per new question — up to three of the closest `questions.json` entries as
few-shot examples (`lib/questionBank.ts`'s `topMatches`, which ignores the
reuse-match threshold on purpose: even a loose match is useful as a
tone/consistency reference for a genuinely new question). All of it is
assembled client-side and sent in one request; `apps-script/generate.js`
turns it into a prompt and, in automatic mode, asks for a JSON array of
answers, one per question, in order.

**Why the question bank instead of TF-IDF over past application
markdown.** An earlier draft considered scoring the JD against every past
application's stored markdown directly. That data (one `.md` file per
application on cPanel) has no existing extraction step for its embedded
Q&A, and would mean a network round trip per past application per
generation. Reusing `questions.json` — already deduplicated, already fetched
for the check-bank step — needs no new pipeline and no extra requests.
Revisit the markdown-TF-IDF approach only if the few-shot examples turn out
too sparse or too generic in practice.
