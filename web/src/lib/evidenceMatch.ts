/**
 * Picks which evidence.json proof points to feed the generator for a given
 * job description — plan.md §4 ("similarity retrieval"): tag overlap against
 * the JD's own words, no embeddings. Reuses `questionBank.ts`'s tokenizer so
 * "cloud" in a JD matches the `cloud` tag the same way a question re-phrasing
 * matches a bank entry.
 */
import type { EvidenceItem } from '@/api/types'
import { tokenize } from './questionBank'

/**
 * The `limit` evidence items whose tags best overlap the JD's vocabulary,
 * highest first. An item with zero matching tags is excluded — the generator
 * is meant to see two or three *relevant* proof points, not a random filler
 * to hit a count (see plan.md's "no evidence beats an inflated claim" ethos).
 */
export function pickEvidence(evidence: EvidenceItem[], jdText: string, limit = 3): EvidenceItem[] {
  const jdTokens = new Set(tokenize(jdText))
  if (jdTokens.size === 0) return []

  return evidence
    .map((item) => {
      const tagTokens = new Set(item.tags.flatMap((tag) => tokenize(tag)))
      let shared = 0
      for (const token of tagTokens) if (jdTokens.has(token)) shared++
      return { item, shared }
    })
    .filter((scored) => scored.shared > 0)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map((scored) => scored.item)
}
