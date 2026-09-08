import { describe, expect, it } from 'vitest'
import {
  GuidedExtractionError,
  buildJobPostingExtractionQuestion,
  buildScreeningExtractionQuestion,
  parseExtractedJobFields,
  parseExtractedScreeningQA,
} from './guidedFlow'

describe('buildJobPostingExtractionQuestion / buildScreeningExtractionQuestion', () => {
  it('are non-empty and framed as extraction, not candidate-drafting', () => {
    expect(buildJobPostingExtractionQuestion()).toMatch(/data-extraction task/)
    expect(buildScreeningExtractionQuestion()).toMatch(/data-extraction task/)
  })
})

describe('parseExtractedJobFields', () => {
  it('parses a clean JSON object', () => {
    const fields = parseExtractedJobFields(
      JSON.stringify({
        company: 'Acme',
        role: 'PM',
        urlPrimary: 'https://example.com/job',
        urlSecondary: '',
        location: 'Remote',
        workMode: 'Remote',
        contractType: 'Full-time',
      }),
    )
    expect(fields).toEqual({
      company: 'Acme',
      role: 'PM',
      urlPrimary: 'https://example.com/job',
      urlSecondary: '',
      location: 'Remote',
      workMode: 'Remote',
      contractType: 'Full-time',
    })
  })

  it('tolerates a markdown code fence and surrounding prose', () => {
    const fields = parseExtractedJobFields(
      'Sure, here you go:\n```json\n{"company": "Acme", "role": "PM"}\n```\nLet me know if you need more.',
    )
    expect(fields.company).toBe('Acme')
    expect(fields.role).toBe('PM')
  })

  it('drops a workMode/contractType value outside the known set rather than storing free text', () => {
    const fields = parseExtractedJobFields(JSON.stringify({ workMode: 'Freelance-ish', contractType: 'Gig' }))
    expect(fields.workMode).toBe('')
    expect(fields.contractType).toBe('')
  })

  it('throws GuidedExtractionError when no JSON object is found', () => {
    expect(() => parseExtractedJobFields('sorry, I cannot help with that')).toThrow(GuidedExtractionError)
  })
})

describe('parseExtractedScreeningQA', () => {
  it('parses a clean JSON array', () => {
    const qa = parseExtractedScreeningQA(
      JSON.stringify([
        { question: 'Why us?', answer: 'growth stage' },
        { question: 'Notice period?', answer: '' },
      ]),
    )
    expect(qa).toEqual([
      { question: 'Why us?', answer: 'growth stage' },
      { question: 'Notice period?', answer: '' },
    ])
  })

  it('drops entries with no question', () => {
    const qa = parseExtractedScreeningQA(JSON.stringify([{ answer: 'no question here' }, { question: 'Real one?' }]))
    expect(qa).toEqual([{ question: 'Real one?', answer: '' }])
  })

  it('throws GuidedExtractionError for a JSON object instead of an array', () => {
    expect(() => parseExtractedScreeningQA(JSON.stringify({ question: 'x', answer: 'y' }))).toThrow(GuidedExtractionError)
  })

  it('throws GuidedExtractionError when nothing is pasted', () => {
    expect(() => parseExtractedScreeningQA('')).toThrow(GuidedExtractionError)
  })
})
