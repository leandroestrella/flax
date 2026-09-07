/**
 * Parsers for pasting a whole memory store in as JSON.
 *
 * The structured editors (profile, evidence, question bank) are field-by-field
 * forms, which is right for editing one item and impossible for loading a
 * hundred — the migrated question bank cannot realistically be typed in. These
 * turn pasted JSON into a validated store, or throw a message naming the first
 * thing that is wrong.
 *
 * Deliberately strict about shape and forgiving about omissions: a missing
 * optional list becomes empty, but a string where a list belongs is an error
 * rather than a silent coercion, because a half-understood paste that saves is
 * worse than one that refuses.
 */
import {
  emptyLocalizedText,
  EMPTY_PROFILE,
  type EvidenceItem,
  type LocalizedText,
  type Profile,
  type ProfileLanguage,
  type ProfileLink,
  type QuestionBankEntry,
  type SalaryRange,
} from '@/api/types'

export class ImportError extends Error {}

function fail(message: string): never {
  throw new ImportError(message)
}

/** Parses `raw` as JSON, with a readable message rather than the engine's. */
export function parseJson(raw: string): unknown {
  const text = raw.trim()
  if (!text) fail('Nothing to import — paste the JSON first.')
  try {
    return JSON.parse(text)
  } catch {
    fail('That is not valid JSON. Check for a trailing comma or a missing bracket.')
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function asArray(v: unknown, where: string): unknown[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) fail(`${where} must be a list.`)
  return v
}

function asStringList(v: unknown, where: string): string[] {
  return asArray(v, where).map((entry, i) => {
    if (typeof entry !== 'string') fail(`${where}[${i}] must be text.`)
    return entry
  })
}

function asString(v: unknown, where: string, fallback = ''): string {
  if (v === undefined || v === null) return fallback
  if (typeof v !== 'string') fail(`${where} must be text.`)
  return v
}

function asLocalized(v: unknown, where: string): LocalizedText {
  if (v === undefined || v === null) return emptyLocalizedText()
  // A bare string is accepted as the canonical english, since that is what a
  // hand-written store tends to look like before translations exist.
  if (typeof v === 'string') return { ...emptyLocalizedText(), en: v }
  if (!isObject(v)) fail(`${where} must be text or an object with en/it/es.`)
  return {
    en: asString(v.en, `${where}.en`),
    it: asString(v.it, `${where}.it`),
    es: asString(v.es, `${where}.es`),
  }
}

function asNumberOrNull(v: unknown, where: string): number | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'number' && Number.isFinite(v)) return v
  fail(`${where} must be a number, or null.`)
}

/** `evidence.json` — a list of proof points. */
export function parseEvidence(raw: string): EvidenceItem[] {
  const data = parseJson(raw)
  const list = Array.isArray(data) ? data : fail('Evidence must be a list of items, starting with [.')
  return list.map((entry, i) => {
    if (!isObject(entry)) fail(`Item ${i + 1} is not an object.`)
    const id = asString(entry.id, `item ${i + 1}.id`)
    if (!id) fail(`Item ${i + 1} has no id.`)
    return {
      id,
      oneLine: asLocalized(entry.oneLine, `item ${i + 1}.oneLine`),
      paragraph: asLocalized(entry.paragraph, `item ${i + 1}.paragraph`),
      metrics: asStringList(entry.metrics, `item ${i + 1}.metrics`),
      tags: asStringList(entry.tags, `item ${i + 1}.tags`),
    }
  })
}

/** `questions.json` — the canonical question bank. */
export function parseQuestionBank(raw: string): QuestionBankEntry[] {
  const data = parseJson(raw)
  const list = Array.isArray(data) ? data : fail('The question bank must be a list of entries, starting with [.')
  return list.map((entry, i) => {
    if (!isObject(entry)) fail(`Entry ${i + 1} is not an object.`)
    const question = asString(entry.question, `entry ${i + 1}.question`)
    if (!question) fail(`Entry ${i + 1} has no question.`)
    const variants = asStringList(entry.variants, `entry ${i + 1}.variants`)
    return {
      id: asString(entry.id, `entry ${i + 1}.id`) || `QB-${i + 1}`,
      key: asString(entry.key, `entry ${i + 1}.key`),
      question,
      // The label is always a variant — the matcher scores against this list,
      // so leaving it out would make an entry unmatchable by its own wording.
      variants: variants.includes(question) ? variants : [question, ...variants],
      answer: asString(entry.answer, `entry ${i + 1}.answer`),
      tags: asStringList(entry.tags, `entry ${i + 1}.tags`),
      updatedAt: asString(entry.updatedAt, `entry ${i + 1}.updatedAt`) || new Date().toISOString(),
    }
  })
}

function readSalaryRanges(v: unknown): SalaryRange[] {
  return asArray(v, 'salaryRanges').map((s, i): SalaryRange => {
    if (!isObject(s)) fail(`salaryRanges[${i}] must be an object.`)
    return {
      currency: asString(s.currency, `salaryRanges[${i}].currency`),
      seniority: asString(s.seniority, `salaryRanges[${i}].seniority`),
      period: asString(s.period, `salaryRanges[${i}].period`),
      min: asNumberOrNull(s.min, `salaryRanges[${i}].min`),
      max: asNumberOrNull(s.max, `salaryRanges[${i}].max`),
    }
  })
}

/**
 * `profile.json` — one object, not a list.
 *
 * Merges onto `base` (the profile as it currently stands in the form) rather
 * than onto an empty one, so a paste carrying only the field being changed
 * leaves the rest alone. Replacing the whole store here would mean a paste of
 * `{"salaryRanges": [...]}` silently blanking name, email, phone and the rest
 * on the next save, which is a lot of typing to lose to a plausible-looking
 * paste.
 */
export function parseProfile(raw: string, base: Profile = EMPTY_PROFILE): Profile {
  const data = parseJson(raw)
  // A pasted list is always a mistake, but the useful ones are recognisable:
  // a list of salary ranges is what the profile most often gets edited for, so
  // take it rather than making the reader wrap it by hand; a list of evidence
  // items means the wrong tab, which is worth saying outright.
  if (Array.isArray(data)) {
    if (data.length > 0 && data.every((e) => isObject(e) && ('currency' in e || 'seniority' in e) && ('min' in e || 'max' in e || 'period' in e))) {
      return { ...base, salaryRanges: readSalaryRanges(data) }
    }
    if (data.some((e) => isObject(e) && ('oneLine' in e || 'paragraph' in e))) {
      fail('That looks like the evidence store, not the profile. Paste it on the evidence tab instead.')
    }
    if (data.some((e) => isObject(e) && ('question' in e || 'variants' in e))) {
      fail('That looks like the question bank, not the profile. Paste it on the questions tab instead.')
    }
    fail('The profile is a single object, not a list. If you have just a list of salary ranges, wrap it: {"salaryRanges": [ ... ]}')
  }
  if (!isObject(data)) fail('The profile must be a JSON object.')
  // Bound to its own const: the narrowing above does not survive into the
  // closure below under the app's build config.
  const fields = data

  /** Uses the pasted value when the key is present, the current one when not. */
  function pick<K extends keyof Profile>(key: K, read: (v: unknown) => Profile[K]): Profile[K] {
    return key in fields && fields[key] !== undefined && fields[key] !== null ? read(fields[key]) : base[key]
  }

  if (fields.euWorkRights !== undefined && fields.euWorkRights !== null && typeof fields.euWorkRights !== 'boolean') {
    fail('euWorkRights must be true or false.')
  }

  return {
    fullName: pick('fullName', (v) => asString(v, 'fullName')),
    email: pick('email', (v) => asString(v, 'email')),
    phone: pick('phone', (v) => asString(v, 'phone')),
    location: pick('location', (v) => asString(v, 'location')),
    citizenships: pick('citizenships', (v) => asStringList(v, 'citizenships')),
    euWorkRights: pick('euWorkRights', (v) => v === true),
    noticePeriod: pick('noticePeriod', (v) => asString(v, 'noticePeriod')),
    education: pick('education', (v) => asStringList(v, 'education')),
    certifications: pick('certifications', (v) => asStringList(v, 'certifications')),
    languages: pick('languages', (v) =>
      asArray(v, 'languages').map((l, i): ProfileLanguage => {
        if (!isObject(l)) fail(`languages[${i}] must be an object with code and level.`)
        return { code: asString(l.code, `languages[${i}].code`), level: asString(l.level, `languages[${i}].level`) }
      }),
    ),
    salaryRanges: pick('salaryRanges', readSalaryRanges),
    links: pick('links', (v) =>
      asArray(v, 'links').map((l, i): ProfileLink => {
        if (!isObject(l)) fail(`links[${i}] must be an object with label and url.`)
        return { label: asString(l.label, `links[${i}].label`), url: asString(l.url, `links[${i}].url`) }
      }),
    ),
  }
}

/** What the copy button hands back — stable key order, readable indentation. */
export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
}
