/**
 * Fuzzy matching for the question bank: collapses re-phrasings of the same
 * question — "What is your notice period?", "Qual è il tuo preavviso?" and
 * "When can you start?" — onto one canonical entry, so a recurring question
 * is answered by lookup instead of a fresh model call. See plan.md §4
 * ("question bank"): plain token overlap, no embeddings, no network call,
 * milliseconds at this scale.
 */
import type { QuestionBankEntry } from '@/api/types'

/**
 * Function words common to english/italian/spanish job-form questions.
 * Small and best-effort on purpose — dropping a few extra short words never
 * breaks the match, but missing a genuinely distinctive one would.
 */
const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'at', 'did', 'do', 'does', 'for', 'how', 'in', 'is',
  'of', 'on', 'or', 'please', 'the', 'to', 'was', 'were', 'what', 'which',
  'you', 'your', 'yours',
  'che', 'di', 'gli', 'il', 'la', 'le', 'qual', 'sei', 'tua', 'tuo',
  'cual', 'de', 'el', 'es', 'la', 'las', 'los', 'su', 'tu',
])

/** Lowercases, strips accents/punctuation, and drops stopwords/very short tokens. */
export function tokenize(text: string): string[] {
  const stripped = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
  return stripped.split(/[^a-z0-9]+/).filter((token) => token.length > 2 && !STOPWORDS.has(token))
}

/** Jaccard similarity between two token sets: shared / union, 0..1. */
function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const token of a) if (b.has(token)) shared++
  return shared / (a.size + b.size - shared)
}

export interface QuestionMatch {
  entry: QuestionBankEntry
  score: number
}

/** Every entry's best score against `query`, sorted highest first — the shared scoring pass behind both `matchQuestion` and `topMatches`. */
function scoreAll(entries: QuestionBankEntry[], query: string): QuestionMatch[] {
  const queryTokens = new Set(tokenize(query))
  if (queryTokens.size === 0) return []

  return entries
    .map((entry) => {
      let best = 0
      for (const variant of [entry.question, ...entry.variants]) {
        best = Math.max(best, jaccard(queryTokens, new Set(tokenize(variant))))
      }
      return { entry, score: best }
    })
    .sort((a, b) => b.score - a.score)
}

/**
 * Best match for `query` among `entries`, scored against every stored
 * variant (not just the entry's label) so an entry seen phrased five
 * different ways still matches a sixth. `null` below `threshold` — a bad
 * match shown as if it were good is worse than admitting there isn't one.
 */
export function matchQuestion(
  entries: QuestionBankEntry[],
  query: string,
  threshold = 0.3,
): QuestionMatch | null {
  const best = scoreAll(entries, query)[0]
  return best && best.score >= threshold ? best : null
}

/**
 * The `limit` closest entries to `query`, regardless of threshold — used as
 * few-shot examples for a genuinely new question: even a loose
 * match is useful context for *how* this person answers, not *what* the
 * answer is, so this deliberately skips `matchQuestion`'s reuse threshold.
 * Zero-score entries are still excluded — an unrelated example is worse
 * than fewer examples.
 */
export function topMatches(entries: QuestionBankEntry[], query: string, limit = 3): QuestionMatch[] {
  return scoreAll(entries, query)
    .filter((m) => m.score > 0)
    .slice(0, limit)
}

/** Slugifies free text into a canonical key, e.g. "What's your notice period?" → "whats_your_notice_period". */
export function slugifyKey(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return slug || 'question'
}
