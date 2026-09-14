import { describe, expect, it } from 'vitest'
import { pickEvidence, scoreEvidence } from './evidenceMatch'
import type { EvidenceItem } from '@/api/types'

function item(over: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: 'EVI-1',
    oneLine: { en: '', it: '', es: '' },
    paragraph: { en: '', it: '', es: '' },
    metrics: [],
    tags: [],
    ...over,
  }
}

describe('pickEvidence', () => {
  const cloud = item({ id: 'EVI-cloud', tags: ['cloud', 'cost', 'platform'] })
  const growth = item({ id: 'EVI-growth', tags: ['growth', 'onboarding', 'plg'] })
  const evidence = [cloud, growth]

  it('picks the item whose tags overlap the JD text', () => {
    const picked = pickEvidence(evidence, 'We need someone with strong cloud infrastructure experience.')
    expect(picked.map((i) => i.id)).toEqual(['EVI-cloud'])
  })

  it('excludes an item with no matching tags', () => {
    const picked = pickEvidence(evidence, 'We need someone with strong cloud infrastructure experience.')
    expect(picked.some((i) => i.id === 'EVI-growth')).toBe(false)
  })

  it('ranks a double match above a single match', () => {
    const picked = pickEvidence(evidence, 'Cloud cost and platform reliability matter here.', 2)
    expect(picked[0].id).toBe('EVI-cloud')
  })

  it('returns an empty list when the JD has no usable tokens', () => {
    expect(pickEvidence(evidence, '')).toEqual([])
  })

  it('respects the limit', () => {
    const many = [
      item({ id: 'EVI-1', tags: ['cloud'] }),
      item({ id: 'EVI-2', tags: ['cloud'] }),
      item({ id: 'EVI-3', tags: ['cloud'] }),
    ]
    expect(pickEvidence(many, 'cloud cloud cloud', 2)).toHaveLength(2)
  })

  it('ignores generic words, so specific matches win (a storage/compliance role)', () => {
    const jd =
      'Product Manager for cloud storage and virtualisation. Work with hardware vendors and partners across the ecosystem. ' +
      'Familiarity with compliance and security standards (FIPS, GDPR). Support definition of quality processes and ' +
      'technical specs, drive efficiency, own the roadmap and delivery.'
    const evidence = [
      item({ id: 'EVI-azure', tags: ['azure', 'cloud', 'storage', 'enterprise', 'retention', 'data pipeline', 'integration', 'b2b', 'saas'] }),
      item({ id: 'EVI-catalog', tags: ['integrations', 'api', 'partners', 'platform', 'ecosystem', 'b2b', 'saas'] }),
      item({ id: 'EVI-compliance', tags: ['compliance', 'tcpa', 'gdpr', 'consent', 'privacy'] }),
      item({ id: 'EVI-kb', tags: ['support', 'customer service', 'knowledge base', 'documentation', 'technical writing', 'process improvement', 'efficiency'] }),
      item({ id: 'EVI-scrum', tags: ['agile', 'scrum', 'roadmap', 'delivery', 'stakeholder management'] }),
    ]
    const picked = pickEvidence(evidence, jd).map((i) => i.id)
    expect(picked).toEqual(['EVI-azure', 'EVI-catalog', 'EVI-compliance'])
    expect(scoreEvidence(evidence, jd).some((s) => s.item.id === 'EVI-kb')).toBe(false)
  })

  it('scores a whole multi-word tag above a partial one, and matches short tags as whole words', () => {
    const evidence = [
      item({ id: 'EVI-partial', tags: ['data pipeline'] }),
      item({ id: 'EVI-phrase', tags: ['event stream'] }),
      item({ id: 'EVI-ai', tags: ['ai'] }),
    ]
    const scores = scoreEvidence(evidence, 'We run an event stream and a pipeline. Software for AI, maintained by a small team.')
    expect(scores.map((s) => [s.item.id, s.score])).toEqual([
      ['EVI-phrase', 3],
      ['EVI-ai', 2],
      ['EVI-partial', 1],
    ])
    expect(scoreEvidence([item({ id: 'EVI-ai', tags: ['ai'] })], 'We maintain a small team')).toEqual([])
  })
})
