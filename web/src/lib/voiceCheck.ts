/**
 * A deterministic check of generated text against the voice rules — no model
 * call, so it runs the same on a built-in draft and on a reply pasted back
 * from an external assistant.
 *
 * It only flags what a pattern can catch reliably: em dashes, the banned
 * vocabulary (read from the voice rules' own "never | use instead" table, so
 * editing voice.md edits the check), negative parallelism ("not just X",
 * ", not a Y"), stock inflation phrases, and acronyms the draft picked up
 * from the job description that appear nowhere in the CV, profile or
 * evidence — the way a draft ends up claiming "every PRD I've written" when
 * PRDs were only ever in the posting. Everything else in the voice rules is
 * a judgment call left to the reader.
 */

export type VoiceIssueKind = 'emDash' | 'banned' | 'negativeParallelism' | 'inflation' | 'unsupportedTerm'

export interface VoiceIssue {
  kind: VoiceIssueKind
  /** The offending text as it appears in the draft. */
  match: string
  /** The plain alternative, for banned vocabulary. */
  suggestion: string
}

/** Used when the voice rules have no "never | use instead" table to read. */
const DEFAULT_BANNED: [string, string][] = [
  ['delve', 'explore, look at'],
  ['leverage', 'use, apply'],
  ['robust', 'strong, solid'],
  ['seamless', 'smooth, easy'],
  ['pivotal', 'key, important'],
  ['testament', 'sign, proof'],
  ['tapestry', 'mix, range'],
  ['vibrant', 'lively, active'],
  ['foster', 'build, grow'],
  ['furthermore', 'cut it'],
  ['moreover', 'cut it'],
  ['additionally', 'cut it'],
  ['groundbreaking', 'new, novel'],
  ['underscore', 'highlight, show'],
  ['navigate', 'handle, work through'],
  ['landscape', 'field, space'],
  ['realm', 'area, field'],
  ['crucial', 'important, key'],
]

const INFLATION_PHRASES = [
  'paradigm shift',
  'pivotal moment',
  'testament to',
  'new era',
  'it is worth noting',
  "it's worth noting",
  'it goes without saying',
  'needless to say',
  "in today's rapidly evolving",
  'in the modern landscape',
  'as we move forward',
  'at the end of the day',
  'experts say',
  'many believe',
]

/** Acronyms common enough in any tech application that flagging them would only be noise. */
const COMMON_ACRONYMS = new Set(['AI', 'API', 'APIS', 'UI', 'UX', 'B2B', 'B2C', 'SAAS', 'CV', 'EU', 'US', 'USA', 'UK', 'IT', 'HR', 'CEO', 'CTO', 'PM', 'OK'])

/**
 * Reads banned words out of the voice rules' markdown table: every row whose
 * first cell isn't the header, split on commas ("furthermore, moreover").
 */
export function bannedWordsFromVoice(voice: string): [string, string][] {
  const rows: [string, string][] = []
  for (const line of voice.split('\n')) {
    const cells = line.split('|').map((c) => c.trim())
    if (cells.length < 4 || cells[0] !== '' ) continue
    const [never, instead] = [cells[1], cells[2]]
    if (!never || /^-+$/.test(never) || /^never$/i.test(never)) continue
    for (const word of never.split(',').map((w) => w.trim().toLowerCase())) {
      if (/^[a-z][a-z' -]*$/.test(word)) rows.push([word, instead])
    }
  }
  return rows.length ? rows : DEFAULT_BANNED
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Uppercase acronyms (with an optional plural s) in a text. */
function acronyms(text: string): Set<string> {
  const out = new Set<string>()
  for (const m of text.matchAll(/\b([A-Z][A-Z0-9]{1,5})s?\b/g)) out.add(m[1])
  return out
}

export interface VoiceCheckContext {
  /** voice.md — its banned-vocabulary table drives that part of the check. */
  voice: string
  /** The job description the draft was written for. */
  jd: string
  /** Everything the candidate's claims may come from: CV, profile, evidence. */
  sources: string[]
}

/** Every voice-rule problem a pattern can find in `text`, in reading order of kind. */
export function checkVoice(text: string, context: VoiceCheckContext): VoiceIssue[] {
  const issues: VoiceIssue[] = []
  const push = (kind: VoiceIssueKind, match: string, suggestion = '') => {
    if (!issues.some((i) => i.kind === kind && i.match.toLowerCase() === match.toLowerCase())) issues.push({ kind, match, suggestion })
  }

  for (const m of text.matchAll(/[^\s—]{0,20}\s?—\s?[^\s—]{0,20}/g)) push('emDash', m[0].trim())

  for (const [word, instead] of bannedWordsFromVoice(context.voice)) {
    const stem = word.length > 5 && !word.includes(' ') ? word.replace(/e$/, '') : word
    const re = new RegExp(`\\b${escapeRegExp(stem)}${word.includes(' ') ? '' : '\\w*'}\\b`, 'i')
    const m = text.match(re)
    if (m) push('banned', m[0], instead)
  }

  const parallelism = [
    /\bnot (?:just|only|merely|simply)\b[^.,;]{0,40}/gi,
    /\b(?:it'?s|this is|that'?s) not\b[^.]{0,50}[,;]\s*(?:it'?s|but)\b[^.]{0,30}/gi,
    /,\s*not (?:a|an|the|just)\b[^.,;]{0,40}/gi,
  ]
  for (const re of parallelism) for (const m of text.matchAll(re)) push('negativeParallelism', m[0].replace(/^,\s*/, '').trim())

  for (const phrase of INFLATION_PHRASES) {
    const m = text.match(new RegExp(escapeRegExp(phrase), 'i'))
    if (m) push('inflation', m[0])
  }

  const jdAcronyms = acronyms(context.jd)
  const sourceText = context.sources.join('\n')
  const sourceAcronyms = acronyms(sourceText)
  for (const term of acronyms(text)) {
    if (COMMON_ACRONYMS.has(term) || !jdAcronyms.has(term) || sourceAcronyms.has(term)) continue
    if (new RegExp(`\\b${escapeRegExp(term)}`, 'i').test(sourceText)) continue
    push('unsupportedTerm', term)
  }

  return issues
}
