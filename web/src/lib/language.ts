/**
 * Guesses which of flax's three supported languages a pasted job description
 * is written in, so the guided-generation flow can default the CV
 * variant without asking. Same spirit as `questionBank.ts`: a small fixed
 * stopword list per language, no dependency, no network call — flax only
 * ever needs to tell `en`/`it`/`es` apart, not identify an open set.
 */
import type { CvLanguage } from '@/api/types'

/** Function words distinctive enough to rarely appear in the other two languages. */
const MARKERS: Record<CvLanguage, string[]> = {
  en: ['the', 'and', 'you', 'your', 'with', 'for', 'this', 'that', 'are', 'have', 'will', 'our'],
  it: ['il', 'la', 'di', 'che', 'per', 'una', 'sono', 'con', 'del', 'dei', 'delle', 'azienda'],
  es: ['el', 'la', 'de', 'que', 'para', 'una', 'con', 'los', 'las', 'del', 'empresa', 'nuestro'],
}

function countMatches(tokens: string[], markers: string[]): number {
  const markerSet = new Set(markers)
  let count = 0
  for (const token of tokens) if (markerSet.has(token)) count++
  return count
}

/**
 * Best guess among `en`/`it`/`es` from marker word frequency. Falls back to
 * `en` for empty or ambiguous (all-zero) text rather than guessing wrong —
 * the CV-variant picker is editable regardless, so a wrong guess costs one click.
 */
export function detectLanguage(text: string): CvLanguage {
  const tokens = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z]+/)
    .filter(Boolean)

  const scores: Record<CvLanguage, number> = {
    en: countMatches(tokens, MARKERS.en),
    it: countMatches(tokens, MARKERS.it),
    es: countMatches(tokens, MARKERS.es),
  }

  const best = (Object.keys(scores) as CvLanguage[]).reduce((a, b) => (scores[b] > scores[a] ? b : a))
  return scores[best] > 0 ? best : 'en'
}
