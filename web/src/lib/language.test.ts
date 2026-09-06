import { describe, expect, it } from 'vitest'
import { detectLanguage } from './language'

describe('detectLanguage', () => {
  it('detects english', () => {
    expect(detectLanguage('We are looking for a product manager to join our team.')).toBe('en')
  })

  it('detects italian', () => {
    expect(detectLanguage('Stiamo cercando un product manager che si unisca al nostro team.')).toBe('it')
  })

  it('detects spanish', () => {
    expect(detectLanguage('Estamos buscando un gerente de producto para nuestro equipo.')).toBe('es')
  })

  it('falls back to english for empty text', () => {
    expect(detectLanguage('')).toBe('en')
  })

  it('falls back to english for text with no marker words at all', () => {
    expect(detectLanguage('12345 !!! ???')).toBe('en')
  })
})
