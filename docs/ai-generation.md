# ai generation

The guided flow at `/generate` (`web/src/pages/GeneratePage.tsx`): paste a
job description, check the application questions against the question bank
first (see [memory-stores.md](memory-stores.md)'s `questions.json` — no
model call for anything already answered), and send only the genuinely new
questions to the backend. One `generate` call per click, answering every new
question in it — not one call per question.

## cost — read this before setting `ANTHROPIC_API_KEY`

This calls the **Anthropic Console API** (`api.anthropic.com`), which is
billed per token on its own account, separate from any claude.ai
subscription (Free or Pro) — a Pro subscription does not grant API access
or API credits. Nothing in this feature runs, and nothing is ever charged,
until `ANTHROPIC_API_KEY` is set in Script Properties: with it unset, the
`generate` action fails with a clear "not configured" error instead of
silently doing nothing.

`ANTHROPIC_MODEL` defaults to `claude-haiku-4-5-20251001` — Anthropic's
cheapest current model — specifically to keep a generation's cost minimal.
Override the Script Property only deliberately, and check
[anthropic.com/pricing](https://www.anthropic.com/pricing) first.

## one-time setup

1. Get an API key at [console.anthropic.com](https://console.anthropic.com)
   (requires adding billing — even a few dollars of prepaid credit is enough
   for a very large number of generations at Haiku's price).
2. Script Properties (Apps Script editor → Project Settings): set
   `ANTHROPIC_API_KEY` to that key. Optionally set `ANTHROPIC_MODEL` to
   override the default.
3. `apps-script/` is **not** deployed by CI (see
   [deployment.md](deployment.md)'s "what the workflow does not touch") —
   `clasp push` and `clasp deploy` by hand to the pinned deployment id, same
   as every other backend change.

## context assembly

Per generation call, in order: `voice.md` verbatim, `profile.json` as
structured JSON, the CV text for the picked language variant, up to three
`evidence.json` items whose tags overlap the JD's own words
(`web/src/lib/evidenceMatch.ts` — plain token overlap, no embeddings), and —
per new question — up to three of the closest `questions.json` entries as
few-shot examples (`lib/questionBank.ts`'s `topMatches`, which ignores the
reuse-match threshold on purpose: even a loose match is useful as a
tone/consistency reference for a genuinely new question). All of this is
assembled client-side and sent in one request; `apps-script/generate.js`
only turns it into a prompt and asks the model to return a JSON array of
answers, one per question, in order.

**Why the question bank instead of TF-IDF over past application
markdown.** An earlier draft of this feature considered scoring the JD
against every past application's stored markdown directly. That data
(one `.md` file per application on cPanel) has no existing extraction step
for its embedded Q&A, and would mean a network round trip per past
application per generation. Reusing `questions.json` — already
deduplicated, already fetched once for the check-bank step — needs no new
pipeline and no extra requests. Revisit the markdown-TF-IDF approach only if
the question-bank few-shot examples turn out too sparse or too generic in
practice.
