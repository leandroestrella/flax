import { describe, expect, it } from 'vitest'
import { parsePastedAnswers, PastedAnswersError } from './generateParse'

describe('parsePastedAnswers', () => {
  it('reads the exact shape the prompt asks for', () => {
    expect(parsePastedAnswers('{"answers": ["a", "b"]}', 2)).toEqual(['a', 'b'])
  })

  it('accepts a bare array', () => {
    expect(parsePastedAnswers('["a", "b"]', 2)).toEqual(['a', 'b'])
  })

  it('strips a markdown code fence', () => {
    expect(parsePastedAnswers('```json\n{"answers": ["a"]}\n```', 1)).toEqual(['a'])
  })

  it('digs the JSON out of surrounding chat prose', () => {
    const pasted = 'Sure! Here are your answers:\n\n{"answers": ["30 days", "Yes"]}\n\nLet me know if you want changes.'
    expect(parsePastedAnswers(pasted, 2)).toEqual(['30 days', 'Yes'])
  })

  it('treats a plain-prose paste as the answer when only one is expected', () => {
    expect(parsePastedAnswers('My notice period is 30 days.', 1)).toEqual(['My notice period is 30 days.'])
  })

  it('coerces non-string entries rather than failing', () => {
    expect(parsePastedAnswers('{"answers": [30, true]}', 2)).toEqual(['30', 'true'])
  })

  it('throws on an empty paste', () => {
    expect(() => parsePastedAnswers('   ', 1)).toThrow(PastedAnswersError)
  })

  it('throws when the count does not match', () => {
    expect(() => parsePastedAnswers('{"answers": ["a"]}', 2)).toThrow(/expected 2/)
  })

  it('throws when several answers are expected but no JSON was pasted', () => {
    expect(() => parsePastedAnswers('just some prose', 3)).toThrow(/could not find 3 answers/i)
  })
})
