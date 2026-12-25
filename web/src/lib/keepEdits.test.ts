import { describe, expect, it } from 'vitest'
import { keepEdits } from './keepEdits'

describe('keepEdits', () => {
  const opened = { role: 'Designer', location: 'Lisbon', tags: '' }

  it('keeps what was typed and takes the newer values of the rest', () => {
    expect(keepEdits({ ...opened, role: 'Senior Designer' }, opened, { ...opened, location: 'Porto' }))
      .toEqual({ role: 'Senior Designer', location: 'Porto', tags: '' })
  })

  it('keeps what was typed where both changed', () => {
    expect(keepEdits({ ...opened, location: 'Faro' }, opened, { ...opened, location: 'Porto' }).location).toBe('Faro')
  })

  it('keeps a field that was emptied', () => {
    expect(keepEdits({ ...opened, location: '' }, opened, { ...opened, role: 'Lead' })).toEqual({ role: 'Lead', location: '', tags: '' })
  })
})
