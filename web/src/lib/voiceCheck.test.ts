import { describe, expect, it } from 'vitest'
import { bannedWordsFromVoice, checkVoice } from './voiceCheck'

const VOICE = `## 1. Banned vocabulary

| Never | Use instead |
| --- | --- |
| delve | explore, look at, dig into |
| leverage | use, apply, draw on |
| furthermore, moreover, additionally | cut it, or reorder the sentence |
| navigate | handle, work through, deal with |

## 2. No em dashes`

const context = (over: Partial<Parameters<typeof checkVoice>[1]> = {}) => ({
  voice: VOICE,
  jd: 'Experience writing Product Requirements Documents (PRDs) and leading RFC processes. GDPR and FIPS familiarity.',
  sources: ['Built the business case for an Azure Blob Storage integration. GDPR consent work with TrustedForm.'],
  ...over,
})

describe('bannedWordsFromVoice', () => {
  it('reads every word of the never column, skipping header and divider rows', () => {
    expect(bannedWordsFromVoice(VOICE).map(([w]) => w)).toEqual(['delve', 'leverage', 'furthermore', 'moreover', 'additionally', 'navigate'])
  })

  it('falls back to the built-in list when the voice rules have no table', () => {
    expect(bannedWordsFromVoice('Write plainly.').length).toBeGreaterThan(10)
  })
})

describe('checkVoice', () => {
  it('passes clean text', () => {
    expect(checkVoice('I built the business case and shipped it. The accounts stayed.', context())).toEqual([])
  })

  it('flags em dashes and banned words, inflections included, with the alternative', () => {
    const issues = checkVoice('I leveraged data — and navigating ambiguity is what I do. Furthermore, it worked.', context())
    expect(issues.filter((i) => i.kind === 'emDash')).toHaveLength(1)
    expect(issues.filter((i) => i.kind === 'banned').map((i) => [i.match.toLowerCase(), i.suggestion])).toEqual([
      ['leveraged', 'use, apply, draw on'],
      ['furthermore', 'cut it, or reorder the sentence'],
      ['navigating', 'handle, work through, deal with'],
    ])
  })

  it('does not flag an en dash in a range', () => {
    expect(checkVoice('$75,000–85,000 USD gross annual', context())).toEqual([])
  })

  it('flags negative parallelism', () => {
    const issues = checkVoice(
      'The part that stood out is the RFC process, not just the roadmap ownership. Infrastructure that is a real alternative, not a wrapper around them.',
      context({ sources: ['RFC reviews'] }),
    )
    expect(issues.filter((i) => i.kind === 'negativeParallelism').map((i) => i.match)).toEqual([
      'not just the roadmap ownership',
      'not a wrapper around them',
    ])
  })

  it('flags stock inflation phrases', () => {
    expect(checkVoice('This marks a new era for the team.', context()).map((i) => i.kind)).toEqual(['inflation'])
  })

  it('flags acronyms taken from the job description that no source supports', () => {
    const issues = checkVoice('Every PRD I have written followed GDPR rules, and I ran RFC reviews.', context())
    expect(issues.filter((i) => i.kind === 'unsupportedTerm').map((i) => i.match)).toEqual(['PRD', 'RFC'])
  })

  it('does not flag common acronyms or ones the sources mention in any case', () => {
    const issues = checkVoice('I used AI tools and wrote PRDs.', context({ sources: ['wrote prds for every launch'] }))
    expect(issues).toEqual([])
  })
})
