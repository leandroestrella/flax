import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE, type Profile } from '@/api/types'
import {
  answerSalaryQuestion,
  detectCurrency,
  detectPeriod,
  isBareNumber,
  isSalaryQuestion,
  parseSalaryText,
  salaryColumnsFromText,
  salaryDisplayText,
  seniorityFromRole,
} from './salary'

describe('parseSalaryText', () => {
  it('reads a range with currency and period', () => {
    expect(parseSalaryText('$75,000–85,000 USD gross annual')).toEqual({ min: 75000, max: 85000, currency: 'USD', period: 'Year' })
  })

  it('reads the shapes past answers were given in', () => {
    expect(parseSalaryText('€45,000 EUR')).toMatchObject({ min: 45000, max: 45000, currency: 'EUR', period: '' })
    expect(parseSalaryText('3500 – 4000 EUR')).toMatchObject({ min: 3500, max: 4000, currency: 'EUR' })
    expect(parseSalaryText('1,150,000 HUF')).toMatchObject({ min: 1150000, currency: 'HUF' })
    expect(parseSalaryText('15,000 PLN gross per month')).toMatchObject({ min: 15000, currency: 'PLN', period: 'Month' })
    expect(parseSalaryText('45 EUR/hour')).toMatchObject({ min: 45, currency: 'EUR', period: 'Hour' })
    expect(parseSalaryText('40.000€')).toMatchObject({ min: 40000, currency: 'EUR' })
    expect(parseSalaryText('RAL 45-55k')).toMatchObject({ min: 45000, max: 55000, period: 'Year' })
    expect(parseSalaryText('tariffa giornaliera 250-300 €')).toMatchObject({ min: 250, max: 300, currency: 'EUR', period: 'Day' })
  })

  it('uses the fallback currency and period when the text is a bare number', () => {
    expect(parseSalaryText('95000', { currency: 'eur', period: 'Year' })).toEqual({ min: 95000, max: 95000, currency: 'EUR', period: 'Year' })
  })

  it('returns null when there is no number', () => {
    expect(parseSalaryText('')).toBeNull()
    expect(parseSalaryText('negotiable')).toBeNull()
  })
})

describe('salary display and columns', () => {
  it('shows an older bare number with its currency and period columns', () => {
    expect(salaryDisplayText({ salaryAsked: '95000', salaryCurrency: 'EUR', salaryPeriod: 'Year' })).toBe('95,000 EUR per year')
  })

  it('shows free text exactly as written', () => {
    expect(salaryDisplayText({ salaryAsked: '$75,000–85,000 USD gross annual', salaryCurrency: 'USD', salaryPeriod: 'Year' })).toBe(
      '$75,000–85,000 USD gross annual',
    )
    expect(salaryDisplayText({ salaryAsked: '', salaryCurrency: 'EUR', salaryPeriod: 'Year' })).toBe('')
  })

  it('derives the currency/period columns from the text', () => {
    expect(salaryColumnsFromText('€3.500 al mese')).toEqual({ salaryCurrency: 'EUR', salaryPeriod: 'Month' })
    expect(salaryColumnsFromText('open')).toEqual({ salaryCurrency: '', salaryPeriod: '' })
  })

  it('detects bare numbers, currencies and periods', () => {
    expect(isBareNumber(' 60000 ')).toBe(true)
    expect(isBareNumber('60k')).toBe(false)
    expect(detectCurrency('in Euros')).toBe('EUR')
    expect(detectCurrency('CHF 120k')).toBe('CHF')
    expect(detectPeriod('gross yearly')).toBe('Year')
    expect(detectPeriod('netto/mese')).toBe('Month')
  })
})

describe('isSalaryQuestion', () => {
  it('recognises salary questions in english, italian and spanish', () => {
    expect(isSalaryQuestion('Please put your expected salary range here. Express it in USD gross yearly.')).toBe(true)
    expect(isSalaryQuestion('What are your compensation expectations?')).toBe(true)
    expect(isSalaryQuestion("Qual'è la tua aspettativa economica (RAL)?")).toBe(true)
    expect(isSalaryQuestion('¿Cuáles son tus expectativas salariales?')).toBe(true)
    expect(isSalaryQuestion('What is your expected day rate?')).toBe(true)
  })

  it('leaves yes/no questions that only mention salary, and unrelated questions, alone', () => {
    expect(isSalaryQuestion('Are you comfortable with the salary range of this role?')).toBe(false)
    expect(isSalaryQuestion('Do you live in USA?')).toBe(false)
    expect(isSalaryQuestion('How would you rate your English?')).toBe(false)
  })
})

describe('answerSalaryQuestion', () => {
  const profile: Profile = {
    ...EMPTY_PROFILE,
    salaryRanges: [
      { currency: 'EUR', seniority: 'Mid', period: 'Year', min: 45000, max: 55000 },
      { currency: 'EUR', seniority: 'Senior', period: 'Year', min: 55000, max: 70000 },
      { currency: 'USD', seniority: 'Mid', period: 'Year', min: 55000, max: 68000 },
      { currency: 'USD', seniority: 'Senior', period: 'Year', min: 68000, max: 85000 },
      { currency: 'EUR', seniority: 'Freelance', period: 'Day', min: 250, max: 300 },
    ],
  }

  it('gives a USD range when the question asks for a USD range', () => {
    const result = answerSalaryQuestion(
      'Please put your expected salary range here. Express it in USD gross yearly.',
      profile,
      { role: 'Senior Product Manager', contractType: 'Full-time' },
    )
    expect(result.answer).toBe('$68,000–85,000 USD gross annual')
  })

  it('gives the low end of the EUR range for the job seniority when no range or currency is asked', () => {
    expect(answerSalaryQuestion('What are your salary expectations?', profile, { role: 'Product Manager', contractType: '' }).answer).toBe(
      '€45,000 EUR gross annual',
    )
  })

  it('uses the freelance day rate for a contract role asking a daily rate', () => {
    expect(
      answerSalaryQuestion('What is your expected daily rate range?', profile, { role: 'Product Manager', contractType: 'Contract' }).answer,
    ).toBe('€250–300 EUR per day')
  })

  it('converts a yearly range to monthly, and words it in the question language', () => {
    expect(answerSalaryQuestion('Salary expectations (gross per month, EUR)', profile, { role: 'Product Manager', contractType: '' }).answer).toBe(
      '€3,750 EUR gross per month',
    )
    expect(answerSalaryQuestion('Qual è la tua aspettativa economica annua?', profile, { role: 'Product Manager', contractType: '' }, 'it').answer).toBe(
      '45.000 EUR lordi annui',
    )
  })

  it('never guesses: no range in the asked currency, or a current salary, stays empty', () => {
    expect(answerSalaryQuestion('Expected salary in GBP?', profile, { role: 'PM', contractType: '' }).answer).toBe('')
    expect(answerSalaryQuestion('What is your current salary?', profile, { role: 'PM', contractType: '' }).answer).toBe('')
    expect(answerSalaryQuestion('Expected salary?', EMPTY_PROFILE, { role: 'PM', contractType: '' }).answer).toBe('')
  })

  it('reads seniority off a job title', () => {
    expect(seniorityFromRole('Lead Product Manager')).toBe('Lead')
    expect(seniorityFromRole('Sr. PM')).toBe('Senior')
    expect(seniorityFromRole('Product Manager (Core/Storage)')).toBe('Mid')
  })
})
