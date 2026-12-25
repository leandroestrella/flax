/**
 * Reading a job posting from its link.
 *
 * Fetching the page is rarely enough: most applicant tracking systems build
 * their career pages in the browser, so a server gets an empty shell. What
 * they do have is a public JSON endpoint behind that page, which often carries
 * more than the page shows — BambooHR's includes the form's own questions.
 *
 * So a link is first matched to a known source (`resolveJobSource`), which
 * says what to actually fetch, and the answer is read by that source's reader
 * (`parseJobSource`). Anything else falls to the generic reader: a schema.org
 * `JobPosting` block when the page has one, otherwise the page's visible text.
 */
import { ApiError } from '@lndrstrll/pomuku-server'

export interface JobQuestion {
  question: string
  type: 'short' | 'long' | 'yes_no' | 'choice' | 'multi' | 'date' | 'number'
  required: boolean
  options: string[]
}

export interface JobPosting {
  /** The link given. */
  url: string
  source: Source
  /** Whether a usable description came back. */
  found: boolean
  /** Why not, when it didn't. */
  error: string
  title: string
  company: string
  location: string
  workMode: '' | 'Remote' | 'Hybrid' | 'On-site'
  /** As the source words it. */
  employmentType: string
  /** Plain text. */
  description: string
  /** The form's own questions, when the source shows them. */
  questions: JobQuestion[]
  /** null when the source doesn't show its form. */
  hasCoverLetterField: boolean | null
}

export type Source = 'bamboohr' | 'greenhouse' | 'lever' | 'ashby' | 'linkedin' | 'generic'
/** What to fetch for a link; `key` is the source's own (Ashby's job id, say). */
export interface Resolved { source: Source; fetchUrl: string; key: string }
type Match = ArrayLike<string> | null

/** Below this many characters a description is treated as "not found" — a login wall or an empty shell, not a posting. */
const MIN_DESCRIPTION_CHARS = 200

/** Generic page text is capped so a huge page can't blow up the prompt it ends up in. */
const MAX_PAGE_TEXT_CHARS = 20000

// --- text helpers --------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  euro: '€',
  pound: '£',
}

export function decodeEntities(text: unknown): string {
  return String(text || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match: any, code: any) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return isFinite(n) ? String.fromCodePoint(n) : match
    }
    const named = NAMED_ENTITIES[code.toLowerCase()]
    return named === undefined ? match : named
  })
}

/**
 * Turns an HTML fragment into readable plain text: block elements become
 * line breaks, list items become "- " bullets, everything else is stripped.
 */
export function htmlToText(html: unknown): string {
  let text = String(html || '')
    .replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|ul|ol|h[1-6]|section|article|header|footer|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
  text = decodeEntities(text)
  return text
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function safeJsonParse(json: string): any {
  try {
    return JSON.parse(json)
  } catch (err) {
    return null
  }
}

function stripUrl(url: string): string {
  return String(url || '').trim()
}

function emptyPosting(url: string, source: Source): JobPosting {
  return {
    url: url,
    source: source,
    found: false,
    error: '',
    title: '',
    company: '',
    location: '',
    workMode: '',
    employmentType: '',
    description: '',
    questions: [],
    hasCoverLetterField: null,
  }
}

/**
 * Marks a posting as found only when its description is long enough to be a
 * real one — shared by every adapter, so "found" means the same thing
 * regardless of source.
 */
function finishPosting(posting: JobPosting): JobPosting {
  posting.description = String(posting.description || '').trim()
  posting.found = posting.description.length >= MIN_DESCRIPTION_CHARS
  if (!posting.found && !posting.error) {
    posting.error = posting.description ? 'description too short to be a job posting' : 'no job description in the response'
  }
  return posting
}

/**
 * Maps an employment-type wording onto a work mode when the source only
 * signals remote-ness through it (e.g. schema.org's TELECOMMUTE).
 */
export function normalizeWorkMode(value: unknown): JobPosting['workMode'] {
  const v = String(value || '').toLowerCase()
  if (!v) return ''
  if (/hybrid/.test(v)) return 'Hybrid'
  if (/remote|telecommute|anywhere/.test(v)) return 'Remote'
  if (/on-?site|in[- ]office|onsite/.test(v)) return 'On-site'
  return ''
}

// --- adapter resolution --------------------------------------------------------

/**
 * Picks the adapter for a URL and the URL to actually fetch for it.
 */
export function resolveJobSource(rawUrl: string): Resolved {
  const url = stripUrl(rawUrl)
  let m: Match

  // BambooHR: <company>.bamboohr.com/careers/<id> → public JSON detail endpoint.
  m = url.match(/^https?:\/\/([a-z0-9-]+)\.bamboohr\.com\/(?:careers|jobs)\/(\d+)/i)
  if (!m) m = url.match(/^https?:\/\/([a-z0-9-]+)\.bamboohr\.com\/jobs\/view\.php\?id=(\d+)/i)
  if (m) {
    return { source: 'bamboohr', fetchUrl: 'https://' + m[1]! + '.bamboohr.com/careers/' + m[2]! + '/detail', key: m[1]! }
  }

  // Greenhouse: boards / job-boards (incl. the EU host), or the embed form.
  m = url.match(/^https?:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i)
  if (!m) {
    const embed = url.match(/^https?:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/embed\/job_app\?(.*)$/i)
    if (embed) {
      const board = embed[1]!.match(/(?:^|&)for=([a-z0-9_-]+)/i)
      const token = embed[1]!.match(/(?:^|&)token=(\d+)/i)
      if (board && token) m = [url, board[1]!, token[1]!]
    }
  }
  if (m) {
    return {
      source: 'greenhouse',
      fetchUrl: 'https://boards-api.greenhouse.io/v1/boards/' + m[1] + '/jobs/' + m[2] + '?questions=true',
      key: m[1]!,
    }
  }

  // Lever: jobs.lever.co/<company>/<uuid> (and the EU host).
  m = url.match(/^https?:\/\/jobs\.(eu\.)?lever\.co\/([a-z0-9_.-]+)\/([0-9a-f-]{36})/i)
  if (m) {
    return {
      source: 'lever',
      fetchUrl: 'https://api.' + (m[1] || '') + 'lever.co/v0/postings/' + m[2] + '/' + m[3],
      key: m[2]!,
    }
  }

  // Ashby: jobs.ashbyhq.com/<org>/<uuid> → the org's public board, then pick the job.
  m = url.match(/^https?:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i)
  if (m) {
    return {
      source: 'ashby',
      fetchUrl: 'https://api.ashbyhq.com/posting-api/job-board/' + m[1] + '?includeCompensation=true',
      key: m[2]!.toLowerCase(),
    }
  }

  // LinkedIn: /jobs/view/<id> (with or without a title slug), or ?currentJobId=<id>
  // → the jobs-guest fragment, the lightest public view of a posting.
  if (/^https?:\/\/([a-z0-9-]+\.)?linkedin\.com\//i.test(url)) {
    m = url.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d{6,})/i) || url.match(/[?&]currentJobId=(\d{6,})/i)
    if (m) {
      return {
        source: 'linkedin',
        fetchUrl: 'https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/' + m[1],
        key: m[1]!,
      }
    }
  }

  return { source: 'generic', fetchUrl: url, key: '' }
}

// --- adapters ------------------------------------------------------------------

/** Contact/identity fields every ATS form asks for — not screening questions, never added to the question bank. */
const PERSONAL_FIELD_LABEL = /^(first|last|full|preferred)?\s*name$|e-?mail|phone|address|^city$|^state$|^zip|postal|^country$|resume|curriculum|^cv\b|cover letter|linkedin|website|portfolio|github|twitter|blog|date available/i

function parseBambooHr(body: string, url: string, subdomain: string): JobPosting {
  const posting = emptyPosting(url, 'bamboohr')
  const data = safeJsonParse(body)
  const result = data && data.result
  const job = result && result.jobOpening
  if (!job) {
    posting.error = 'unexpected BambooHR response'
    return posting
  }
  posting.title = String(job.jobOpeningName || '')
  posting.company = subdomain ? subdomain.charAt(0).toUpperCase() + subdomain.slice(1) : ''
  const loc = job.atsLocation || job.location || {}
  posting.location = [loc.city, loc.state !== loc.city ? loc.state : '', loc.country || loc.addressCountry]
    .filter((part: any) => {
      return part
    })
    .join(', ')
  posting.employmentType = String(job.employmentStatusLabel || '').replace(/\*+$/, '')
  posting.workMode = normalizeWorkMode(job.locationType === '1' ? 'remote' : job.locationType === '2' ? 'hybrid' : '')
  posting.description = htmlToText(job.description)

  const fields = (result && result.formFields) || {}
  posting.hasCoverLetterField = Object.keys(fields).some((key: any) => {
    return /cover/i.test(key)
  })
  posting.questions = (fields.customQuestions || [])
    .map((q: any) => {
      const type = String(q.type || '').toLowerCase()
      return {
        question: String(q.question || '').trim(),
        type: type === 'yes_no' ? 'yes_no' : type === 'long' ? 'long' : type === 'checkbox' ? 'multi' : type === 'list' || type === 'multiple_choice' ? 'choice' : 'short',
        required: !!q.isRequired,
        options: (q.options || []).map((o: any) => {
          return String((o && (o.text || o.label || o.value)) || o)
        }),
      }
    })
    .filter((q: any) => {
      return q.question
    })
  return finishPosting(posting)
}

function parseGreenhouse(body: string, url: string): JobPosting {
  const posting = emptyPosting(url, 'greenhouse')
  const job = safeJsonParse(body)
  if (!job || !job.title) {
    posting.error = 'unexpected Greenhouse response'
    return posting
  }
  posting.title = String(job.title)
  posting.company = String(job.company_name || '')
  posting.location = String((job.location && job.location.name) || '')
  posting.workMode = normalizeWorkMode(posting.location)
  // Greenhouse double-encodes: the HTML itself arrives entity-escaped.
  posting.description = htmlToText(decodeEntities(job.content || ''))

  const questions = job.questions || []
  posting.hasCoverLetterField = questions.some((q: any) => {
    return (q.fields || []).some((f: any) => {
      return /^cover_letter/.test(f.name)
    })
  })
  posting.questions = questions
    .filter((q: any) => {
      const standard = (q.fields || []).every((f: any) => {
        return !/^question_/.test(f.name)
      })
      return !standard && !PERSONAL_FIELD_LABEL.test(String(q.label || '').trim())
    })
    .map((q: any) => {
      const field = (q.fields || [])[0] || {}
      const values = (field.values || []).map((v: any) => {
        return String(v.label)
      })
      const isYesNo = values.length === 2 && /^yes$/i.test(values[0]) && /^no$/i.test(values[1])
      const type = field.type === 'textarea' ? 'long' : field.type === 'multi_value_multi_select' ? 'multi' : field.type === 'multi_value_single_select' ? (isYesNo ? 'yes_no' : 'choice') : 'short'
      return { question: String(q.label || '').trim(), type: type, required: !!q.required, options: isYesNo ? [] : values }
    })
  return finishPosting(posting)
}

function parseLever(body: string, url: string): JobPosting {
  const posting = emptyPosting(url, 'lever')
  const job = safeJsonParse(body)
  if (!job || !job.text) {
    posting.error = 'unexpected Lever response'
    return posting
  }
  const categories = job.categories || {}
  posting.title = String(job.text)
  posting.location = String(categories.location || '')
  posting.employmentType = String(categories.commitment || '')
  posting.workMode = normalizeWorkMode(job.workplaceType)
  const parts = [String(job.descriptionPlain || '').trim()]
  ;(job.lists || []).forEach((list: any) => {
    parts.push(String(list.text || '').trim() + '\n' + htmlToText(list.content))
  })
  parts.push(String(job.additionalPlain || '').trim())
  posting.description = parts
    .filter((p: any) => {
      return p
    })
    .join('\n\n')
  return finishPosting(posting)
}

function parseAshby(body: string, url: string, jobId: string): JobPosting {
  const posting = emptyPosting(url, 'ashby')
  const board = safeJsonParse(body)
  const job = ((board && board.jobs) || []).filter((j: any) => {
    return String(j.id).toLowerCase() === jobId
  })[0]
  if (!job) {
    posting.error = board ? 'job not found on the Ashby board (it may have closed)' : 'unexpected Ashby response'
    return posting
  }
  posting.title = String(job.title || '')
  posting.location = String(job.location || '')
  posting.employmentType = String(job.employmentType || '').replace(/([a-z])([A-Z])/g, '$1-$2')
  posting.workMode = normalizeWorkMode(job.workplaceType || (job.isRemote ? 'remote' : ''))
  posting.description = String(job.descriptionPlain || '') || htmlToText(job.descriptionHtml)
  return finishPosting(posting)
}

function innerHtmlByClass(html: string, className: string): string {
  const re = new RegExp('<([a-z0-9]+)[^>]*class="[^"]*\\b' + className.replace(/[-]/g, '\\-') + '\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>', 'i')
  let m: ArrayLike<string> | null = String(html || '').match(re)
  return m ? m[2]! : ''
}

function parseLinkedIn(body: string, url: string): JobPosting {
  const posting = emptyPosting(url, 'linkedin')
  const html = String(body || '')
  const markup = html.match(/class="[^"]*show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  if (!markup) {
    posting.error = /authwall|sign in|join now/i.test(html) ? 'LinkedIn asked to sign in' : 'no job description in the LinkedIn page'
    return posting
  }
  posting.title = htmlToText(innerHtmlByClass(html, 'top-card-layout__title'))
  posting.company = htmlToText(innerHtmlByClass(html, 'topcard__org-name-link'))
  posting.location = htmlToText(innerHtmlByClass(html, 'topcard__flavor--bullet'))
  posting.description = htmlToText(markup[1])

  const criteria: Record<string, string> = {}
  const re = /description__job-criteria-subheader[^>]*>([\s\S]*?)<\/h3>\s*<span[^>]*>([\s\S]*?)<\/span>/gi
  let m: ArrayLike<string> | null
  while ((m = re.exec(html)) !== null) {
    criteria[htmlToText(m[1]).toLowerCase()] = htmlToText(m[2])
  }
  posting.employmentType = criteria['employment type'] || ''
  return finishPosting(posting)
}

/**
 * Finds the first schema.org JobPosting in a page's JSON-LD blocks, looking
 * through arrays and `@graph` wrappers.
 */
function findJsonLdJobPosting(html: string): any {
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let m: ArrayLike<string> | null
  while ((m = re.exec(String(html || ''))) !== null) {
    const found = searchJobPosting(safeJsonParse(m[1]!.trim()))
    if (found) return found
  }
  return null
}

function searchJobPosting(node: any): any {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const inArray = searchJobPosting(node[i])
      if (inArray) return inArray
    }
    return null
  }
  const type = node['@type']
  if (type === 'JobPosting' || (Array.isArray(type) && type.indexOf('JobPosting') !== -1)) return node
  return searchJobPosting(node['@graph'])
}

const SCHEMA_EMPLOYMENT_TYPES: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACTOR: 'Contract',
  TEMPORARY: 'Contract',
  INTERN: 'Internship',
  PER_DIEM: 'Contract',
}

/**
 * The fallback for any URL without an adapter: a JSON-LD JobPosting when the
 * page has one, otherwise the page's own visible text.
 */
function parseGeneric(body: string, url: string): JobPosting {
  const posting = emptyPosting(url, 'generic')
  const job = findJsonLdJobPosting(body)
  if (job) {
    posting.title = decodeEntities(job.title || '')
    const org = job.hiringOrganization
    posting.company = decodeEntities((org && (org.name || org)) || '')
    const locations = [].concat(job.jobLocation || [])
    posting.location = locations
      .map((l: any) => {
        const a = (l && l.address) || {}
        return [a.addressLocality, a.addressRegion, a.addressCountry && (a.addressCountry.name || a.addressCountry)]
          .filter((p: any) => {
            return p && typeof p === 'string'
          })
          .join(', ')
      })
      .filter((l: any) => {
        return l
      })
      .join('; ')
    posting.workMode = normalizeWorkMode(job.jobLocationType)
    posting.employmentType = [].concat(job.employmentType || [])
      .map((t: any) => {
        return SCHEMA_EMPLOYMENT_TYPES[t] || t
      })
      .join(', ')
    posting.description = htmlToText(decodeEntities(job.description || ''))
    return finishPosting(posting)
  }

  const title = String(body || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  posting.title = title ? htmlToText(title[1]) : ''
  const main = String(body || '').match(/<main[^>]*>([\s\S]*?)<\/main>/i)
  posting.description = htmlToText(main ? main[1] : String(body || '').replace(/^[\s\S]*?<body[^>]*>/i, '')).slice(0, MAX_PAGE_TEXT_CHARS)
  finishPosting(posting)
  if (!posting.found && posting.description.length < MIN_DESCRIPTION_CHARS) {
    posting.error = 'the page has no readable text (it may be built in the browser)'
  }
  return posting
}

/**
 * Reads a fetched response with the adapter `resolveJobSource` chose.
 */
export function parseJobSource(resolved: Resolved, body: string, url: string): JobPosting {
  switch (resolved.source) {
    case 'bamboohr':
      return parseBambooHr(body, url, resolved.key)
    case 'greenhouse':
      return parseGreenhouse(body, url)
    case 'lever':
      return parseLever(body, url)
    case 'ashby':
      return parseAshby(body, url, resolved.key)
    case 'linkedin':
      return parseLinkedIn(body, url)
    default:
      return parseGeneric(body, url)
  }
}

/**
 * The posting to report when the fetch itself failed (non-200, network error).
 */
export function failedPosting(resolved: Pick<Resolved, 'source'>, url: string, error: string): JobPosting {
  const posting = emptyPosting(url, resolved.source)
  posting.error = error
  return posting
}

export function isFetchableUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(value.trim())
}

// --- the network -----------------------------------------------------------------

/** The app sends a posting's link and, at most, a second one for the same job. */
const MAX_LINKS = 3
/** The most of an answer read: a whole Ashby board is a megabyte or two; past this it's no posting. */
const MAX_BYTES = 5 * 1024 * 1024

/**
 * Reads each posting. One that is blocked, gone or unreadable comes back with
 * `found: false` and a reason, so the app can ask for its text instead.
 */
export async function fetchPostings(urls: unknown, request: typeof fetch): Promise<JobPosting[]> {
  if (!Array.isArray(urls) || !urls.length) throw new ApiError(422, 'at least one link is required')
  return Promise.all(urls.slice(0, MAX_LINKS).map(async (given: unknown) => {
    const url = String(given ?? '').trim()
    const resolved = resolveJobSource(url)
    if (!isFetchableUrl(url)) return failedPosting(resolved, url, 'not a valid http(s) URL')
    try {
      const answer = await request(resolved.fetchUrl, {
        redirect: 'follow',
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; flax job fetch)', accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
        signal: AbortSignal.timeout(20_000),
      })
      if (answer.status !== 200) return failedPosting(resolved, url, `HTTP ${answer.status}`)
      // refused on the size it declares, before any of it is read
      if (Number(answer.headers.get('content-length')) > MAX_BYTES) return failedPosting(resolved, url, 'the page is too large')
      const body = await answer.arrayBuffer()
      if (body.byteLength > MAX_BYTES) return failedPosting(resolved, url, 'the page is too large')
      return parseJobSource(resolved, new TextDecoder().decode(body), url)
    } catch (error) {
      return failedPosting(resolved, url, error instanceof Error ? error.message : String(error))
    }
  }))
}
