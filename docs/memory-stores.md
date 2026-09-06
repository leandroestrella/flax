# memory stores

Five files on cPanel, under `private/memory/`, read and written through the
same generic file API as everything else in `private/` — see
[deployment.md](deployment.md) and `cpanel/files.php`. No new backend
endpoints were needed: `readFile` / `writeFile` (already used for application
markdown and cover-letter PDFs) work unchanged for these too. Edited from the
app's settings page (`web/src/pages/SettingsPage.tsx`), one store at a time.

## `profile.json`

Static facts, looked up directly with **no model call** — a large share of
application questions are pure lookups (visa, notice period, english level,
location, right to work).

| field | notes |
| --- | --- |
| `fullName`, `email`, `phone`, `location` | contact block |
| `citizenships` | list, e.g. dual citizenship |
| `euWorkRights` | boolean |
| `noticePeriod` | free text |
| `education`, `certifications` | free-text lines |
| `languages` | `{ code, level }[]` |
| `salaryRanges` | `{ currency, seniority, period, min, max }[]` |
| `links` | `{ label, url }[]` — portfolio, github, etc. |

## `evidence.json`

`EvidenceItem[]`. Proof points the generator picks two or three of, by tag
match — what keeps the numbers consistent across applications.

| field | notes |
| --- | --- |
| `id` | `EVI-<base36 timestamp>`, assigned client-side on add |
| `oneLine`, `paragraph` | `{ en, it, es }` — see "languages" below |
| `metrics` | free-text lines, e.g. `"0 → 1,000+ active connections"` |
| `tags` | matched against a job description to pick which proof points to use |

**Languages: hybrid.** English is canonical. `it` and `es` are optional
overrides — no override means the model translates at generation time; once a
translation is good enough to keep, paste it in and it's frozen from then on.
Past applications often already have italian and spanish versions written and
approved over time, so most overrides start as copy-paste rather than new
writing.

## `questions.json`

`QuestionBankEntry[]`. Every application-form question ever answered,
collapsed onto one canonical entry per question — "What is your notice
period?", "Qual è il tuo preavviso?" and "When can you start?" all match the
same entry. A new question is checked against the bank (fuzzy, token-overlap,
see `web/src/lib/questionBank.ts` — no model call) before anything reaches
the AI generator; a match surfaces the saved answer for reuse or light
editing, and only a genuine miss is a new entry.

| field | notes |
| --- | --- |
| `id` | `QST-<base36 timestamp>`, assigned client-side on add |
| `key` | human-readable slug, e.g. `notice_period` — auto-derived on creation, freely editable after |
| `question` | the phrasing shown as this entry's label |
| `variants` | every phrasing (any language) that has matched this entry, `question` included — this is what a new question is scored against |
| `answer` | the reusable answer, one per entry (not per language — see below) |
| `tags` | free-form, not currently used by the matcher |

**No per-language answer.** Unlike `evidence.json`, an entry holds one
answer regardless of which language matched it — most of these questions
(notice period, visa, salary) are short factual lookups where a single
answer travels fine across languages; a longer prose answer that genuinely
needs per-language wording is a candidate for `evidence.json` instead.

## `voice.md`

Free-form ruleset, injected verbatim as the generation system prompt.

## `cv_en.md` / `cv_it.md` / `cv_es.md`

Text extraction of each CV, so the model reads the real thing rather than a
summary. Independent files (a missing language is just an empty string, not
an error).

## editing

All five are edited from **Settings** in the app (gear icon, top right).
Each store saves independently — editing Evidence doesn't touch Profile.
`GET`/`POST` go through the same auth-gated Apps Script actions as everything
else (`readFile` / `writeFile`), so only an allowlisted signed-in user can
read or write them.
