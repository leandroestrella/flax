import { describe, expect, it } from 'vitest'
import { pickEvidence } from './evidenceMatch'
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
})
