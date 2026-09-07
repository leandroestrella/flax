import { describe, expect, it } from 'vitest'
import { isSafeHttpUrl, urlHost } from './url'

describe('isSafeHttpUrl', () => {
  it('accepts http and https', () => {
    expect(isSafeHttpUrl('https://example.com/jobs/1')).toBe(true)
    expect(isSafeHttpUrl('  http://example.com  ')).toBe(true)
  })

  it('rejects other schemes and non-urls', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpUrl('data:text/html,<script>')).toBe(false)
    expect(isSafeHttpUrl('example.com')).toBe(false)
    expect(isSafeHttpUrl('')).toBe(false)
  })
})

describe('urlHost', () => {
  it('drops the scheme, path and a leading www', () => {
    expect(urlHost('https://www.example.com/jobs/1?x=2')).toBe('example.com')
  })

  it('returns the input unchanged when it cannot be parsed', () => {
    expect(urlHost('not a url')).toBe('not a url')
  })
})
