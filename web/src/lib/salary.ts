/**
 * Salary as free text.
 *
 * An application stores the salary exactly as it was asked — "$75,000–85,000
 * USD gross annual", "45k", "3.500 €/mese" — because forms ask for it in every
 * shape and a single number loses what was actually said. The numbers still
 * matter for the stats page, so this file reads them back out: a small
 * deterministic parser, no model call.
 *
 * It also answers salary-type application questions from the profile's
 * salary ranges. The question bank holds a pile of one-off salary answers in
 * different units (€45,000, $11/hour, 15,000 PLN a month), so reusing one on
 * another form is usually wrong; the profile's ranges (currency × period ×
 * seniority) are the source of truth instead.
 */
import type { Application, CvLanguage, Profile, SalaryRange } from '@/api/types'

export type SalaryPeriodName = 'Year' | 'Month' | 'Day' | 'Hour'

export interface ParsedSalary {
  min: number
  max: number
  /** ISO code, or '' when the text doesn't say. */
  currency: string
  period: SalaryPeriodName | ''
}

const SYMBOL_CURRENCY: [RegExp, string][] = [
  [/\$|\busd\b|\bdollars?\b/i, 'USD'],
  [/€|\beur\b|\beuros?\b/i, 'EUR'],
  [/£|\bgbp\b|\bpounds?\b/i, 'GBP'],
]

const CODE_CURRENCY = /\b(CHF|PLN|HUF|SEK|NOK|DKK|CAD|AUD|RON|CZK|BGN|BRL|MXN|ARS|INR|JPY)\b/i

const PERIOD_PATTERNS: [RegExp, SalaryPeriodName][] = [
  [/\bhour|hourly|\/\s?h(r)?\b|\bper hr\b|\bora\b|orari[oa]|\bhora\b/i, 'Hour'],
  [/\bday\b|daily|\bdays\b|\/\s?d(ay)?\b|giorn|giornalier|\bd[ií]a\b|diari[oa]|day rate/i, 'Day'],
  [/month|monthly|\/\s?mo\b|\bmese\b|mensil|\bmes\b|mensual|al mese|\/mese/i, 'Month'],
  [/year|yearly|annual|annum|\bp\.?a\.?\b|\/\s?y(r)?\b|\bral\b|\banno\b|annu[oa]|annui|\baño\b|anual/i, 'Year'],
]

/** The first currency the text mentions, as an ISO code. */
export function detectCurrency(text: string): string {
  for (const [pattern, code] of SYMBOL_CURRENCY) if (pattern.test(text)) return code
  const code = text.match(CODE_CURRENCY)
  return code ? code[1].toUpperCase() : ''
}

/** The period the text is per, if it says. */
export function detectPeriod(text: string): SalaryPeriodName | '' {
  for (const [pattern, period] of PERIOD_PATTERNS) if (pattern.test(text)) return period
  return ''
}

/**
 * Reads one number token: "75,000" and "75.000" are thousands, "3,5" and
 * "3.5" are decimals, "75k" is 75,000.
 */
function readNumber(raw: string, suffix: string): number {
  const compact = raw.replace(/\s/g, '')
  let value: number
  if (/^\d{1,3}([.,]\d{3})+$/.test(compact)) value = Number(compact.replace(/[.,]/g, ''))
  else value = Number(compact.replace(',', '.'))
  if (/^(k|mila)$/i.test(suffix)) value *= 1000
  return value
}

/**
 * Pulls min/max, currency and period out of salary text. `fallback` fills in
 * whatever the text leaves out — an older row stored the currency and period
 * in their own columns. Returns null when there is no number at all.
 */
export function parseSalaryText(text: string, fallback: { currency?: string; period?: string } = {}): ParsedSalary | null {
  const source = String(text ?? '').trim()
  if (!source) return null
  const numbers: { value: number; k: boolean }[] = []
  const re = /(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|mila)?\b/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(source)) !== null) {
    const value = readNumber(m[1], m[2] ?? '')
    if (isFinite(value) && value > 0) numbers.push({ value, k: Boolean(m[2]) })
    if (numbers.length === 2) break
  }
  if (numbers.length === 0) return null

  // "45-55k": the k written once applies to both ends.
  if (numbers.length === 2 && numbers[1].k && !numbers[0].k && numbers[0].value < 1000 && numbers[1].value >= 1000) {
    numbers[0].value *= 1000
  }
  const values = numbers.map((n) => n.value)
  const period = detectPeriod(source) || (fallback.period as SalaryPeriodName | undefined) || ''
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    currency: detectCurrency(source) || (fallback.currency ?? '').toUpperCase(),
    period,
  }
}

const PERIOD_WORD: Record<SalaryPeriodName, string> = { Year: 'per year', Month: 'per month', Day: 'per day', Hour: 'per hour' }

/** True for text that is only a number — how every row stored the salary before it became free text. */
export function isBareNumber(text: string): boolean {
  return /^\d+(\.\d+)?$/.test(String(text ?? '').trim())
}

/**
 * The salary as one line of text. An older row's bare number is shown with
 * the currency and period it kept in their own columns ("95,000 EUR per
 * year"); anything else is shown exactly as written.
 */
export function salaryDisplayText(app: Pick<Application, 'salaryAsked' | 'salaryCurrency' | 'salaryPeriod'>): string {
  const text = String(app.salaryAsked ?? '').trim()
  if (!text) return ''
  if (!isBareNumber(text)) return text
  const period = PERIOD_WORD[app.salaryPeriod as SalaryPeriodName]
  return [Number(text).toLocaleString('en-US'), app.salaryCurrency, period].filter(Boolean).join(' ')
}

/** The currency/period columns derived from salary text on save; blank when the text doesn't say. */
export function salaryColumnsFromText(text: string): { salaryCurrency: string; salaryPeriod: string } {
  const parsed = parseSalaryText(text)
  return { salaryCurrency: parsed?.currency ?? '', salaryPeriod: parsed?.period ?? '' }
}

// ---------------------------------------------------------------------------
// Salary-type application questions
// ---------------------------------------------------------------------------

const SALARY_QUESTION =
  /salar|compensation|remunera|\bpay\b.*(expect|desired|require)|(expected|desired|required)\s+(pay|rate|income|ctc)|day rate|daily rate|hourly rate|\brate\b.*(expect|desired)|retribuzion|\bral\b|aspettativ\w* economic|compenso|tariffa|stipendio|pretensi[oó]n|expectativa\w* salarial|sueldo|\bctc\b/i

/** Yes/no questions that merely mention salary ("Are you OK with the salary range?") aren't asking for a figure. */
const YES_NO_OPENER = /^\s*(are|is|do|does|would|will|can|could|have|did|sei|hai|puoi|accetti|estás|tienes|puedes|aceptas)\b/i

/** Whether a question asks for a salary figure — these are answered from the profile, never from the question bank. */
export function isSalaryQuestion(question: string): boolean {
  return SALARY_QUESTION.test(question) && !YES_NO_OPENER.test(question)
}

/** Whether a salary question is about the candidate's current pay rather than an expectation — a fact the profile doesn't hold. */
function asksCurrentSalary(question: string): boolean {
  return /\bcurrent\b|attuale|actual\b/i.test(question) && !/expect|desired|aspettativ|expectativ/i.test(question)
}

export interface SalaryJobContext {
  role: string
  contractType: string
}

export interface SalaryAnswer {
  answer: string
  /** Why the answer is what it is — shown next to it in review. */
  note: string
  range: SalaryRange | null
}

/** Seniority as the profile's salary ranges name it, read off a job title. */
export function seniorityFromRole(role: string): string {
  if (/\b(lead|principal|head|director|staff|vp)\b/i.test(role)) return 'Lead'
  if (/\b(senior|sr\.?)\b/i.test(role)) return 'Senior'
  return 'Mid'
}

const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' }

function formatAmount(value: number, lang: CvLanguage): string {
  return value.toLocaleString(lang === 'en' ? 'en-US' : lang === 'it' ? 'it-IT' : 'es-ES')
}

const GROSS_PERIOD: Record<CvLanguage, Record<SalaryPeriodName, string>> = {
  en: { Year: 'gross annual', Month: 'gross per month', Day: 'per day', Hour: 'per hour' },
  it: { Year: 'lordi annui', Month: 'lordi al mese', Day: 'al giorno', Hour: "all'ora" },
  es: { Year: 'brutos anuales', Month: 'brutos al mes', Day: 'al día', Hour: 'por hora' },
}

function convert(value: number | null, from: string, to: SalaryPeriodName): number | null {
  if (value == null) return null
  if (from === to) return value
  if (from === 'Year' && to === 'Month') return Math.round(value / 12 / 50) * 50
  if (from === 'Month' && to === 'Year') return Math.round((value * 12) / 1000) * 1000
  return null
}

/**
 * Answers a salary question from the profile's ranges: the currency and
 * period the question asks for (EUR per year when it doesn't say), the
 * seniority read off the job title, the freelance row for a contract role
 * asking a day rate. A range when the question asks for one, otherwise the
 * low end — how past answers were given. When the profile has nothing in the
 * requested currency the answer stays empty: never a guess.
 */
export function answerSalaryQuestion(question: string, profile: Profile, job: SalaryJobContext, lang: CvLanguage = 'en'): SalaryAnswer {
  if (asksCurrentSalary(question)) {
    return { answer: '', note: 'current salary is not in your profile', range: null }
  }
  const ranges = profile.salaryRanges.filter((r) => r.min != null || r.max != null)
  const asked = detectCurrency(question)
  const currency = asked || (ranges.some((r) => r.currency === 'EUR') ? 'EUR' : (ranges[0]?.currency ?? ''))
  const period: SalaryPeriodName = detectPeriod(question) || 'Year'
  const inCurrency = ranges.filter((r) => r.currency.toUpperCase() === currency)
  if (inCurrency.length === 0) {
    return { answer: '', note: `no ${currency || 'salary'} range in your profile`, range: null }
  }

  const freelance = /contract|freelance/i.test(job.contractType)
  const seniority = freelance && period !== 'Year' && period !== 'Month' ? 'Freelance' : seniorityFromRole(job.role)
  const candidates = [
    ...inCurrency.filter((r) => r.seniority === seniority && r.period === period),
    ...inCurrency.filter((r) => r.period === period),
    ...inCurrency.filter((r) => r.seniority === seniority && convert(r.min ?? r.max, r.period, period) != null),
    ...inCurrency.filter((r) => convert(r.min ?? r.max, r.period, period) != null),
  ]
  const range = candidates[0]
  if (!range) {
    return { answer: '', note: `no ${currency} range per ${period.toLowerCase()} in your profile`, range: null }
  }

  const min = convert(range.min ?? range.max, range.period, period)!
  const max = convert(range.max ?? range.min, range.period, period)!
  const wantsRange = /range|\bmin\b|\bmax\b|between|from .* to|forchetta|intervallo|rango|horquilla/i.test(question)
  const symbol = SYMBOL[currency] ?? ''
  const amount = wantsRange && max !== min ? `${formatAmount(min, lang)}–${formatAmount(max, lang)}` : formatAmount(min, lang)
  const answer = `${lang === 'en' ? symbol : ''}${amount} ${currency} ${GROSS_PERIOD[lang][period]}`.trim()
  const note = `${range.seniority || 'profile'} ${range.currency} range per ${range.period.toLowerCase()}${range.period !== period ? `, converted to per ${period.toLowerCase()}` : ''}`
  return { answer, note, range }
}
