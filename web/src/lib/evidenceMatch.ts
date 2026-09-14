/**
 * Picks which evidence.json proof points to feed the generator for a given
 * job description — plan.md §4 ("similarity retrieval"): tag overlap against
 * the JD's own words, no embeddings. Reuses `questionBank.ts`'s tokenizer so
 * "cloud" in a JD matches the `cloud` tag the same way a question re-phrasing
 * matches a bank entry.
 *
 * Counting every shared word made generic words win: "technical", "support"
 * and "process" appear in nearly every posting, so a knowledge-base proof
 * point outranked compliance work for a role that names GDPR outright. Those
 * words now count for nothing, a whole multi-word tag found in the JD counts
 * most, and a short tag like "ai" or "qa" is matched as a whole word (the
 * tokenizer drops anything that short). The picks are a starting point
 * either way — the guided flow lets them be swapped before generating.
 */
import type { EvidenceItem } from '@/api/types'
import { tokenize } from './questionBank'

/**
 * Words too common in job postings to say anything about fit. Deliberately
 * excludes words that are generic in english but specific in a posting
 * (integration, compliance, storage, onboarding).
 */
const GENERIC_WORDS = new Set([
  'ability', 'b2b', 'build', 'building', 'business', 'communication', 'company', 'cross', 'customer', 'customers',
  'data', 'delivery', 'design', 'develop', 'development', 'documentation', 'drive', 'driving', 'efficiency',
  'engineering', 'engineers', 'enterprise', 'experience', 'functional', 'growth', 'impact', 'improvement',
  'leadership', 'learning', 'management', 'manager', 'new', 'own', 'ownership', 'people', 'performance',
  'platform', 'platforms', 'process', 'processes', 'product', 'products', 'project', 'projects', 'quality',
  'role', 'roadmap', 'saas', 'scale', 'service', 'services', 'skills', 'solution', 'solutions', 'stakeholder',
  'stakeholders', 'strategy', 'strong', 'support', 'system', 'systems', 'team', 'teams', 'technical',
  'technology', 'tool', 'tools', 'user', 'users', 'work', 'working', 'writing',
])

/** Lowercased, accent-free, punctuation turned to spaces, padded — so a phrase can be found as whole words. */
function normalizeForPhrase(text: string): string {
  const plain = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
  return ` ${plain.trim()} `
}

/** How strongly one tag matches the JD: 3 for a whole multi-word tag, 2 for a specific word or short tag, 1 for part of a multi-word tag, 0 otherwise. */
function tagScore(tag: string, jdTokens: Set<string>, jdPhrase: string): number {
  const phrase = normalizeForPhrase(tag).trim()
  if (!phrase) return 0
  const words = phrase.split(' ')
  const specific = tokenize(tag).filter((token) => !GENERIC_WORDS.has(token))

  if (words.length === 1) {
    if (phrase.length <= 3) return jdPhrase.includes(` ${phrase} `) ? 2 : 0
    return specific.length > 0 && jdTokens.has(specific[0]) ? 2 : 0
  }
  if (specific.length === 0) return 0
  if (jdPhrase.includes(` ${phrase} `)) return 3
  return specific.some((token) => jdTokens.has(token)) ? 1 : 0
}

/** Every item's match score against the JD, highest first — zero-score items excluded. */
export function scoreEvidence(evidence: EvidenceItem[], jdText: string): { item: EvidenceItem; score: number }[] {
  const jdTokens = new Set(tokenize(jdText))
  if (jdTokens.size === 0) return []
  const jdPhrase = normalizeForPhrase(jdText)

  return evidence
    .map((item) => ({ item, score: item.tags.reduce((sum, tag) => sum + tagScore(tag, jdTokens, jdPhrase), 0) }))
    .filter((scored) => scored.score > 0)
    .sort((a, b) => b.score - a.score)
}

/**
 * The `limit` evidence items whose tags best match the JD, highest first. An
 * item with no matching tags is excluded — the generator is meant to see two
 * or three *relevant* proof points, not a random filler to hit a count (see
 * plan.md's "no evidence beats an inflated claim" ethos).
 */
export function pickEvidence(evidence: EvidenceItem[], jdText: string, limit = 3): EvidenceItem[] {
  return scoreEvidence(evidence, jdText)
    .slice(0, limit)
    .map((scored) => scored.item)
}
