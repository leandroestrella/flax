/**
 * Flax — job posting fetch: pure logic (framework-free, no UrlFetchApp).
 *
 * The guided application flow starts from a job posting URL. Fetching the raw
 * page is rarely enough: most applicant tracking systems render their career
 * pages in the browser, so the HTML a server-side fetch gets back is an empty
 * shell. What they do have is a public JSON endpoint behind that page, and
 * those often carry more than the page shows — BambooHR's includes the
 * application form's own custom questions.
 *
 * So a URL is first matched to a known adapter (`resolveJobSource`), which
 * says which URL to actually fetch; the response is then read by that
 * adapter (`parseJobSource`). Anything unrecognised falls through to the
 * generic reader: a schema.org `JobPosting` block when the page has one,
 * otherwise the page's visible text.
 *
 * The network part (UrlFetchApp) lives in Code.js's `fetchJobPostings_`, so
 * everything here is unit-tested in Node against captured real responses in
 * fixtures/.
 *
 * Loaded by both Apps Script (globals) and Node (guarded module.exports).
 */

/** Below this many characters a description is treated as "not found" — a login wall or an empty shell, not a posting. */
var MIN_DESCRIPTION_CHARS = 200

/** Generic page text is capped so a huge page can't blow up the prompt it ends up in. */
var MAX_PAGE_TEXT_CHARS = 20000

/**
 * @typedef {Object} JobQuestion
 * @property {string} question
 * @property {string} type 'short' | 'long' | 'yes_no' | 'choice' | 'multi' | 'date' | 'number'
 * @property {boolean} required
 * @property {Array<string>} options
 */

/**
 * @typedef {Object} JobPosting
 * @property {string} url the URL the user gave
 * @property {string} source adapter name: 'bamboohr' | 'greenhouse' | 'lever' | 'ashby' | 'linkedin' | 'generic'
 * @property {boolean} found whether a usable description came back
 * @property {string} error why not, when `found` is false
 * @property {string} title
 * @property {string} company
 * @property {string} location
 * @property {string} workMode '' | 'Remote' | 'Hybrid' | 'On-site'
 * @property {string} employmentType free text as the source words it (e.g. "Contractor*", "Full-time")
 * @property {string} description plain text
 * @property {Array<JobQuestion>} questions the application form's own questions, when the source exposes them
 * @property {?boolean} hasCoverLetterField true/false when the source exposes its form, null when unknown
 */

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

var NAMED_ENTITIES = {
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

/**
 * @param {string} text
 * @return {string} with HTML entities decoded (named, decimal and hex)
 */
function decodeEntities(text) {
  return String(text || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (match, code) {
    if (code[0] === '#') {
      var n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return isFinite(n) ? String.fromCodePoint(n) : match
    }
    var named = NAMED_ENTITIES[code.toLowerCase()]
    return named === undefined ? match : named
  })
}

/**
 * Turns an HTML fragment into readable plain text: block elements become
 * line breaks, list items become "- " bullets, everything else is stripped.
 * @param {string} html
 * @return {string}
 */
function htmlToText(html) {
  var text = String(html || '')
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

/**
 * @param {string} json
 * @return {*} the parsed value, or null if it isn't valid JSON
 */
function safeJsonParse(json) {
  try {
    return JSON.parse(json)
  } catch (err) {
    return null
  }
}

/**
 * @param {string} url
 * @return {string}
 */
function stripUrl(url) {
  return String(url || '').trim()
}

/** @return {JobPosting} */
function emptyPosting(url, source) {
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
 * @param {JobPosting} posting
 * @return {JobPosting}
 */
function finishPosting(posting) {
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
 * @param {string} value
 * @return {string} '' | 'Remote' | 'Hybrid' | 'On-site'
 */
function normalizeWorkMode(value) {
  var v = String(value || '').toLowerCase()
  if (!v) return ''
  if (/hybrid/.test(v)) return 'Hybrid'
  if (/remote|telecommute|anywhere/.test(v)) return 'Remote'
  if (/on-?site|in[- ]office|onsite/.test(v)) return 'On-site'
  return ''
}

// ---------------------------------------------------------------------------
// Adapter resolution
// ---------------------------------------------------------------------------

/**
 * Picks the adapter for a URL and the URL to actually fetch for it.
 * @param {string} rawUrl
 * @return {{source: string, fetchUrl: string, key: string}} `key` is adapter-specific
 *   (e.g. the Ashby job id to pick out of a board listing)
 */
function resolveJobSource(rawUrl) {
  var url = stripUrl(rawUrl)
  var m

  // BambooHR: <company>.bamboohr.com/careers/<id> → public JSON detail endpoint.
  m = url.match(/^https?:\/\/([a-z0-9-]+)\.bamboohr\.com\/(?:careers|jobs)\/(\d+)/i)
  if (!m) m = url.match(/^https?:\/\/([a-z0-9-]+)\.bamboohr\.com\/jobs\/view\.php\?id=(\d+)/i)
  if (m) {
    return { source: 'bamboohr', fetchUrl: 'https://' + m[1] + '.bamboohr.com/careers/' + m[2] + '/detail', key: m[1] }
  }

  // Greenhouse: boards / job-boards (incl. the EU host), or the embed form.
  m = url.match(/^https?:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)/i)
  if (!m) {
    var embed = url.match(/^https?:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/embed\/job_app\?(.*)$/i)
    if (embed) {
      var board = embed[1].match(/(?:^|&)for=([a-z0-9_-]+)/i)
      var token = embed[1].match(/(?:^|&)token=(\d+)/i)
      if (board && token) m = [url, board[1], token[1]]
    }
  }
  if (m) {
    return {
      source: 'greenhouse',
      fetchUrl: 'https://boards-api.greenhouse.io/v1/boards/' + m[1] + '/jobs/' + m[2] + '?questions=true',
      key: m[1],
    }
  }

  // Lever: jobs.lever.co/<company>/<uuid> (and the EU host).
  m = url.match(/^https?:\/\/jobs\.(eu\.)?lever\.co\/([a-z0-9_.-]+)\/([0-9a-f-]{36})/i)
  if (m) {
    return {
      source: 'lever',
      fetchUrl: 'https://api.' + (m[1] || '') + 'lever.co/v0/postings/' + m[2] + '/' + m[3],
      key: m[2],
    }
  }

  // Ashby: jobs.ashbyhq.com/<org>/<uuid> → the org's public board, then pick the job.
  m = url.match(/^https?:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i)
  if (m) {
    return {
      source: 'ashby',
      fetchUrl: 'https://api.ashbyhq.com/posting-api/job-board/' + m[1] + '?includeCompensation=true',
      key: m[2].toLowerCase(),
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
        key: m[1],
      }
    }
  }

  return { source: 'generic', fetchUrl: url, key: '' }
}

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------

/** Contact/identity fields every ATS form asks for — not screening questions, never added to the question bank. */
var PERSONAL_FIELD_LABEL = /^(first|last|full|preferred)?\s*name$|e-?mail|phone|address|^city$|^state$|^zip|postal|^country$|resume|curriculum|^cv\b|cover letter|linkedin|website|portfolio|github|twitter|blog|date available/i

/**
 * @param {string} body BambooHR `/careers/<id>/detail` JSON
 * @param {string} url
 * @param {string} subdomain the company's BambooHR subdomain (its closest thing to a company name there)
 * @return {JobPosting}
 */
function parseBambooHr(body, url, subdomain) {
  var posting = emptyPosting(url, 'bamboohr')
  var data = safeJsonParse(body)
  var result = data && data.result
  var job = result && result.jobOpening
  if (!job) {
    posting.error = 'unexpected BambooHR response'
    return posting
  }
  posting.title = String(job.jobOpeningName || '')
  posting.company = subdomain ? subdomain.charAt(0).toUpperCase() + subdomain.slice(1) : ''
  var loc = job.atsLocation || job.location || {}
  posting.location = [loc.city, loc.state !== loc.city ? loc.state : '', loc.country || loc.addressCountry]
    .filter(function (part) {
      return part
    })
    .join(', ')
  posting.employmentType = String(job.employmentStatusLabel || '').replace(/\*+$/, '')
  posting.workMode = normalizeWorkMode(job.locationType === '1' ? 'remote' : job.locationType === '2' ? 'hybrid' : '')
  posting.description = htmlToText(job.description)

  var fields = (result && result.formFields) || {}
  posting.hasCoverLetterField = Object.keys(fields).some(function (key) {
    return /cover/i.test(key)
  })
  posting.questions = (fields.customQuestions || [])
    .map(function (q) {
      var type = String(q.type || '').toLowerCase()
      return {
        question: String(q.question || '').trim(),
        type: type === 'yes_no' ? 'yes_no' : type === 'long' ? 'long' : type === 'checkbox' ? 'multi' : type === 'list' || type === 'multiple_choice' ? 'choice' : 'short',
        required: !!q.isRequired,
        options: (q.options || []).map(function (o) {
          return String((o && (o.text || o.label || o.value)) || o)
        }),
      }
    })
    .filter(function (q) {
      return q.question
    })
  return finishPosting(posting)
}

/**
 * @param {string} body Greenhouse job board API JSON (`?questions=true`)
 * @param {string} url
 * @return {JobPosting}
 */
function parseGreenhouse(body, url) {
  var posting = emptyPosting(url, 'greenhouse')
  var job = safeJsonParse(body)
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

  var questions = job.questions || []
  posting.hasCoverLetterField = questions.some(function (q) {
    return (q.fields || []).some(function (f) {
      return /^cover_letter/.test(f.name)
    })
  })
  posting.questions = questions
    .filter(function (q) {
      var standard = (q.fields || []).every(function (f) {
        return !/^question_/.test(f.name)
      })
      return !standard && !PERSONAL_FIELD_LABEL.test(String(q.label || '').trim())
    })
    .map(function (q) {
      var field = (q.fields || [])[0] || {}
      var values = (field.values || []).map(function (v) {
        return String(v.label)
      })
      var isYesNo = values.length === 2 && /^yes$/i.test(values[0]) && /^no$/i.test(values[1])
      var type = field.type === 'textarea' ? 'long' : field.type === 'multi_value_multi_select' ? 'multi' : field.type === 'multi_value_single_select' ? (isYesNo ? 'yes_no' : 'choice') : 'short'
      return { question: String(q.label || '').trim(), type: type, required: !!q.required, options: isYesNo ? [] : values }
    })
  return finishPosting(posting)
}

/**
 * @param {string} body Lever postings API JSON for one posting
 * @param {string} url
 * @return {JobPosting}
 */
function parseLever(body, url) {
  var posting = emptyPosting(url, 'lever')
  var job = safeJsonParse(body)
  if (!job || !job.text) {
    posting.error = 'unexpected Lever response'
    return posting
  }
  var categories = job.categories || {}
  posting.title = String(job.text)
  posting.location = String(categories.location || '')
  posting.employmentType = String(categories.commitment || '')
  posting.workMode = normalizeWorkMode(job.workplaceType)
  var parts = [String(job.descriptionPlain || '').trim()]
  ;(job.lists || []).forEach(function (list) {
    parts.push(String(list.text || '').trim() + '\n' + htmlToText(list.content))
  })
  parts.push(String(job.additionalPlain || '').trim())
  posting.description = parts
    .filter(function (p) {
      return p
    })
    .join('\n\n')
  return finishPosting(posting)
}

/**
 * @param {string} body Ashby public job board JSON (every job on the board)
 * @param {string} url
 * @param {string} jobId the job to pick out
 * @return {JobPosting}
 */
function parseAshby(body, url, jobId) {
  var posting = emptyPosting(url, 'ashby')
  var board = safeJsonParse(body)
  var job = ((board && board.jobs) || []).filter(function (j) {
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

/**
 * @param {string} html
 * @param {string} className
 * @return {string} the inner HTML of the first element carrying that class, or ''
 */
function innerHtmlByClass(html, className) {
  var re = new RegExp('<([a-z0-9]+)[^>]*class="[^"]*\\b' + className.replace(/[-]/g, '\\-') + '\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>', 'i')
  var m = String(html || '').match(re)
  return m ? m[2] : ''
}

/**
 * @param {string} body the LinkedIn jobs-guest jobPosting HTML fragment
 * @param {string} url
 * @return {JobPosting}
 */
function parseLinkedIn(body, url) {
  var posting = emptyPosting(url, 'linkedin')
  var html = String(body || '')
  var markup = html.match(/class="[^"]*show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  if (!markup) {
    posting.error = /authwall|sign in|join now/i.test(html) ? 'LinkedIn asked to sign in' : 'no job description in the LinkedIn page'
    return posting
  }
  posting.title = htmlToText(innerHtmlByClass(html, 'top-card-layout__title'))
  posting.company = htmlToText(innerHtmlByClass(html, 'topcard__org-name-link'))
  posting.location = htmlToText(innerHtmlByClass(html, 'topcard__flavor--bullet'))
  posting.description = htmlToText(markup[1])

  var criteria = {}
  var re = /description__job-criteria-subheader[^>]*>([\s\S]*?)<\/h3>\s*<span[^>]*>([\s\S]*?)<\/span>/gi
  var m
  while ((m = re.exec(html)) !== null) {
    criteria[htmlToText(m[1]).toLowerCase()] = htmlToText(m[2])
  }
  posting.employmentType = criteria['employment type'] || ''
  return finishPosting(posting)
}

/**
 * Finds the first schema.org JobPosting in a page's JSON-LD blocks, looking
 * through arrays and `@graph` wrappers.
 * @param {string} html
 * @return {?Object}
 */
function findJsonLdJobPosting(html) {
  var re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  var m
  while ((m = re.exec(String(html || ''))) !== null) {
    var found = searchJobPosting(safeJsonParse(m[1].trim()))
    if (found) return found
  }
  return null
}

function searchJobPosting(node) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) {
      var inArray = searchJobPosting(node[i])
      if (inArray) return inArray
    }
    return null
  }
  var type = node['@type']
  if (type === 'JobPosting' || (Array.isArray(type) && type.indexOf('JobPosting') !== -1)) return node
  return searchJobPosting(node['@graph'])
}

var SCHEMA_EMPLOYMENT_TYPES = {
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
 * @param {string} body
 * @param {string} url
 * @return {JobPosting}
 */
function parseGeneric(body, url) {
  var posting = emptyPosting(url, 'generic')
  var job = findJsonLdJobPosting(body)
  if (job) {
    posting.title = decodeEntities(job.title || '')
    var org = job.hiringOrganization
    posting.company = decodeEntities((org && (org.name || org)) || '')
    var locations = [].concat(job.jobLocation || [])
    posting.location = locations
      .map(function (l) {
        var a = (l && l.address) || {}
        return [a.addressLocality, a.addressRegion, a.addressCountry && (a.addressCountry.name || a.addressCountry)]
          .filter(function (p) {
            return p && typeof p === 'string'
          })
          .join(', ')
      })
      .filter(function (l) {
        return l
      })
      .join('; ')
    posting.workMode = normalizeWorkMode(job.jobLocationType)
    posting.employmentType = [].concat(job.employmentType || [])
      .map(function (t) {
        return SCHEMA_EMPLOYMENT_TYPES[t] || t
      })
      .join(', ')
    posting.description = htmlToText(decodeEntities(job.description || ''))
    return finishPosting(posting)
  }

  var title = String(body || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  posting.title = title ? htmlToText(title[1]) : ''
  var main = String(body || '').match(/<main[^>]*>([\s\S]*?)<\/main>/i)
  posting.description = htmlToText(main ? main[1] : String(body || '').replace(/^[\s\S]*?<body[^>]*>/i, '')).slice(0, MAX_PAGE_TEXT_CHARS)
  finishPosting(posting)
  if (!posting.found && posting.description.length < MIN_DESCRIPTION_CHARS) {
    posting.error = 'the page has no readable text (it may be built in the browser)'
  }
  return posting
}

/**
 * Reads a fetched response with the adapter `resolveJobSource` chose.
 * @param {{source: string, fetchUrl: string, key: string}} resolved
 * @param {string} body the response text
 * @param {string} url the URL the user gave
 * @return {JobPosting}
 */
function parseJobSource(resolved, body, url) {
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
 * @param {{source: string}} resolved
 * @param {string} url
 * @param {string} error
 * @return {JobPosting}
 */
function failedPosting(resolved, url, error) {
  var posting = emptyPosting(url, resolved.source)
  posting.error = error
  return posting
}

/**
 * @param {*} value
 * @return {boolean} whether it's an http(s) URL worth fetching at all
 */
function isFetchableUrl(value) {
  return typeof value === 'string' && /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(value.trim())
}

// Node-only export (skipped in Apps Script, where `module` is undefined).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    decodeEntities: decodeEntities,
    htmlToText: htmlToText,
    resolveJobSource: resolveJobSource,
    parseJobSource: parseJobSource,
    failedPosting: failedPosting,
    isFetchableUrl: isFetchableUrl,
    normalizeWorkMode: normalizeWorkMode,
    MIN_DESCRIPTION_CHARS: MIN_DESCRIPTION_CHARS,
  }
}
