import { describe, expect, it } from 'vitest'
import { matchQuestion, slugifyKey, tokenize, topMatches } from './questionBank'
import type { QuestionBankEntry } from '@/api/types'

function entry(over: Partial<QuestionBankEntry> = {}): QuestionBankEntry {
  return {
    id: 'QST-1',
    key: 'notice_period',
    question: 'What is your notice period?',
    variants: ['What is your notice period?', 'Qual è il tuo preavviso?'],
    answer: '30 days.',
    tags: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }
}

describe('tokenize', () => {
  it('lowercases, strips punctuation and drops stopwords/short tokens', () => {
    expect(tokenize('What is your Notice Period?')).toEqual(['notice', 'period'])
  })

  it('strips accents so accented and plain forms tokenize the same', () => {
    expect(tokenize('Qual è il tuo preavviso?')).toEqual(tokenize('preavviso'))
  })

  it('returns an empty list for text with nothing but stopwords', () => {
    expect(tokenize('what is the')).toEqual([])
  })
})

describe('matchQuestion', () => {
  const bank = [entry()]

  it('matches a re-phrasing of a stored variant', () => {
    const match = matchQuestion(bank, 'When is your notice period?')
    expect(match?.entry.id).toBe('QST-1')
  })

  it('matches against a non-english variant', () => {
    const match = matchQuestion(bank, 'Qual è il tuo preavviso lavorativo?')
    expect(match?.entry.id).toBe('QST-1')
  })

  it('returns null for an unrelated question', () => {
    expect(matchQuestion(bank, 'Do you have a driving license?')).toBeNull()
  })

  it('returns null for an empty bank', () => {
    expect(matchQuestion([], 'What is your notice period?')).toBeNull()
  })

  it('returns null when the query is only stopwords', () => {
    expect(matchQuestion(bank, 'what is the')).toBeNull()
  })

  it('picks the higher-scoring entry when more than one is close', () => {
    const salary = entry({
      id: 'QST-2',
      key: 'salary',
      question: 'What is your desired salary?',
      variants: ['What is your desired salary?'],
    })
    const match = matchQuestion([entry(), salary], 'What salary do you expect?')
    expect(match?.entry.id).toBe('QST-2')
  })
})

describe('topMatches', () => {
  const salary = entry({
    id: 'QST-2',
    key: 'salary',
    question: 'What is your desired salary?',
    variants: ['What is your desired salary?'],
  })
  const bank = [entry(), salary]

  it('ranks entries best-first, unlike matchQuestion it never returns null', () => {
    const matches = topMatches(bank, 'When is your notice period, and what salary do you want?')
    expect(matches.length).toBeGreaterThan(0)
    expect(matches[0].score).toBeGreaterThanOrEqual(matches[matches.length - 1]?.score ?? 0)
  })

  it('excludes zero-score entries even though it ignores the reuse threshold', () => {
    const matches = topMatches([salary], 'Do you have a driving license?')
    expect(matches).toEqual([])
  })

  it('respects the limit', () => {
    const many = [entry({ id: 'QST-a' }), entry({ id: 'QST-b' }), entry({ id: 'QST-c' })]
    expect(topMatches(many, 'notice period', 2)).toHaveLength(2)
  })
})

describe('slugifyKey', () => {
  it('slugifies free text into snake_case', () => {
    expect(slugifyKey("What's your notice period?")).toBe('what_s_your_notice_period')
  })

  it('falls back to a placeholder for text with no alphanumerics', () => {
    expect(slugifyKey('???')).toBe('question')
  })
})
