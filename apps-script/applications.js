/**
 * Flax — pure applications/interviews logic (framework-free, no SpreadsheetApp).
 *
 * Everything here is a plain function of its inputs so it can be unit-tested in
 * Node (`npm test`) without a live spreadsheet. The Apps Script glue in Code.js
 * reads the sheet, hands the raw 2-D values to these functions, and writes the
 * results back.
 *
 * CORE RULE: columns are always resolved by HEADER NAME, never by position, so
 * reordering or inserting sheet columns can never corrupt the mapping.
 */

/** Canonical `Applications` header names (map by name, never by index). */
var APPLICATIONS_COLUMNS = {
  id: 'id',
  createdAt: 'created_at',
  appliedAt: 'applied_at',
  status: 'status',
  company: 'company',
  role: 'role',
  urlPrimary: 'url_primary',
  urlSecondary: 'url_secondary',
  language: 'language',
  location: 'location',
  workMode: 'work_mode',
  contractType: 'contract_type',
  salaryAsked: 'salary_asked',
  salaryCurrency: 'salary_currency',
  salaryPeriod: 'salary_period',
  nextActionDate: 'next_action_date',
  outcomeReason: 'outcome_reason',
  outcomeAt: 'outcome_at',
  mdPath: 'md_path',
  pdfPaths: 'pdf_paths',
  tags: 'tags',
  screeningQA: 'screening_qa',
}

/** Canonical `Interviews` header names. */
var INTERVIEWS_COLUMNS = {
  id: 'id',
  applicationId: 'application_id',
  date: 'date',
  round: 'round',
  format: 'format',
  contactName: 'contact_name',
  contactRole: 'contact_role',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  notes: 'notes',
  outcome: 'outcome',
}

/**
 * Canonical `Activity` header names — an append-only log of the events
 * actually worth showing in a changelog. Deliberately not a full field-level
 * audit trail: only creation, a status transition, and deletion are logged
 * for applications; only creation and deletion for interviews. Logging every
 * keystroke-driven field edit would flood the feed with noise nobody reads —
 * see `logActivity_` in Code.js for where these get written.
 */
var ACTIVITY_COLUMNS = {
  id: 'id',
  timestamp: 'timestamp',
  entityType: 'entity_type',
  entityId: 'entity_id',
  // Only set for an interview entry — its parent application's id, so the
  // client can show which application it belongs to by looking that id up
  // in its own already-loaded list, without this sheet needing to duplicate
  // company/role itself.
  parentId: 'parent_id',
  action: 'action',
  label: 'label',
  detail: 'detail',
}

/** @type {string[]} */
var ACTIVITY_ENTITY_TYPES = ['application', 'interview']
/** @type {string[]} */
var ACTIVITY_ACTIONS = ['created', 'status_changed', 'deleted']

/**
 * The status flow: Draft → Applied → Screening → Interviewing → Final /
 * Offer, with Rejected / Withdrawn / Ghosted as terminal states.
 * @type {string[]}
 */
var STATUSES = [
  'Draft',
  'Applied',
  'Screening',
  'Interviewing',
  'Final / Offer',
  'Rejected',
  'Withdrawn',
  'Ghosted',
]

/** Terminal states: nothing leaves them — mirrors web/src/api/types.ts. */
var TERMINAL_STATUSES = ['Rejected', 'Withdrawn', 'Ghosted']

// ---------------------------------------------------------------------------
// Cell parsing / serialization
// ---------------------------------------------------------------------------

/**
 * Normalizes a sheet cell to a trimmed string. Apps Script may hand us numbers,
 * booleans or Date objects depending on the cell, so coerce defensively.
 * @param {*} v
 * @return {string}
 */
function cellToString(v) {
  if (v === null || v === undefined) return ''
  return String(v).trim()
}

/**
 * True when a cell came back as a real Date. Any date-formatted sheet cell
 * does, whatever was typed into it.
 * @param {*} v
 * @return {boolean}
 */
function isDateCell(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())
}

/**
 * Normalizes a date cell to `YYYY-MM-DD`.
 *
 * Date columns reach us as Date objects, and `cellToString` would render one
 * as `Tue Sep 08 2026 00:00:00 GMT+0200 (Central European Summer Time)` — the
 * list shows that verbatim, and `<input type="date">` rejects it outright and
 * comes up blank (so re-saving the row would silently wipe the date). Reads
 * the local (script timezone) parts on purpose: a cell displaying Sep 8 is
 * midnight local, which is Sep 7 in UTC.
 * @param {*} v
 * @return {string}
 */
function cellToDateString(v) {
  if (!isDateCell(v)) return cellToString(v)
  return formatDateYMD(v)
}

/**
 * Formats a Date as local `YYYY-MM-DD` (see `cellToDateString` for why local,
 * not UTC).
 * @param {Date} date
 * @return {string}
 */
function formatDateYMD(date) {
  var month = date.getMonth() + 1
  var day = date.getDate()
  return date.getFullYear() + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day
}

/**
 * Today's date as `YYYY-MM-DD`, for auto-stamping a field the moment it
 * becomes relevant (see `withOutcomeAtDefault`). Takes an optional `now` so
 * callers can test against a fixed clock, same pattern as `generateId`.
 * @param {Date} [now]
 * @return {string}
 */
function todayDateString(now) {
  return formatDateYMD(now == null ? new Date() : now)
}

/**
 * Normalizes a timestamp cell to ISO 8601. `created_at` is written as an ISO
 * string, but a sheet may have coerced the column into real dates.
 * @param {*} v
 * @return {string}
 */
function cellToTimestampString(v) {
  return isDateCell(v) ? v.toISOString() : cellToString(v)
}

/**
 * Parses a cell as a number, or null when blank/unparseable.
 * @param {*} v
 * @return {number|null}
 */
function parseNumber(v) {
  if (v === null || v === undefined || v === '') return null
  var n = Number(v)
  return isNaN(n) ? null : n
}

/**
 * The salary asked is free text ("$75,000–85,000 USD gross annual"), but
 * older rows hold a bare number — both read back as a string.
 * @param {*} v
 * @return {string}
 */
function cellToSalaryText(v) {
  return cellToString(v).replace(/^'/, '')
}

/**
 * A plain number stays a number (sortable, and what older rows already
 * hold). Anything else is written with a leading apostrophe, which Sheets
 * treats as "store this as text" — without it, a value like "3/4" or
 * "45-55" can be silently turned into a date on write.
 * @param {*} text
 * @return {string|number}
 */
function salaryTextToCell(text) {
  var s = text === null || text === undefined ? '' : String(text).trim()
  if (!s) return ''
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s)
  return "'" + s
}

/** Splits a comma-separated cell into a trimmed, non-empty array. */
function splitMulti(v) {
  var s = cellToString(v)
  if (!s) return []
  return s
    .split(',')
    .map(function (part) {
      return part.trim()
    })
    .filter(function (part) {
      return part.length > 0
    })
}

/** Joins an array back into the sheet's comma-separated cell format. */
function joinMulti(values) {
  return (values || []).join(', ')
}

/**
 * Parses a cell holding a JSON array (e.g. screening Q&A pairs, which unlike
 * tags/pdf paths can contain their own commas). Falls back to `[]` for a
 * blank cell or anything that doesn't parse as an array — a hand-edited or
 * corrupted cell should never break loading the rest of the row.
 * @param {*} v
 * @return {Array<*>}
 */
function parseJsonArray(v) {
  var s = cellToString(v)
  if (!s) return []
  try {
    var parsed = JSON.parse(s)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

/** Serializes an array back into the sheet's JSON cell format. */
function stringifyJsonArray(values) {
  return JSON.stringify(values || [])
}

/**
 * @param {Array<*>} headerRow
 * @return {Object<string, number>} header name → column index
 */
function indexHeaders(headerRow) {
  var idx = {}
  for (var i = 0; i < headerRow.length; i++) {
    var name = cellToString(headerRow[i])
    if (name) idx[name] = i
  }
  return idx
}

/**
 * Reads a cell from a data row by header name, tolerating missing columns.
 * @param {Array<*>} row
 * @param {Object<string, number>} headerIndex
 * @param {string} name
 * @return {*}
 */
function cell(row, headerIndex, name) {
  var i = headerIndex[name]
  return i === undefined ? '' : row[i]
}

/**
 * @param {string} status
 * @return {boolean} whether `status` is one of the known flow values.
 */
function isValidStatus(status) {
  return STATUSES.indexOf(status) !== -1
}

/**
 * @param {string} status
 * @return {boolean} whether `status` is one of the terminal (nothing-leaves-it) values.
 */
function isTerminalStatus(status) {
  return TERMINAL_STATUSES.indexOf(status) !== -1
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/**
 * Maps one raw `Applications` row to a typed object. Rows with no `id` are
 * treated as blank and mapped to null.
 * @param {Array<*>} row
 * @param {Object<string, number>} headerIndex
 * @return {Object|null}
 */
function mapRowToApplication(row, headerIndex) {
  var id = cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.id))
  if (!id) return null
  var status = cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.status))
  return {
    id: id,
    createdAt: cellToTimestampString(cell(row, headerIndex, APPLICATIONS_COLUMNS.createdAt)),
    appliedAt: cellToDateString(cell(row, headerIndex, APPLICATIONS_COLUMNS.appliedAt)),
    status: isValidStatus(status) ? status : STATUSES[0],
    company: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.company)),
    role: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.role)),
    urlPrimary: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.urlPrimary)),
    urlSecondary: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.urlSecondary)),
    language: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.language)),
    location: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.location)),
    workMode: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.workMode)),
    contractType: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.contractType)),
    salaryAsked: cellToSalaryText(cell(row, headerIndex, APPLICATIONS_COLUMNS.salaryAsked)),
    salaryCurrency: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.salaryCurrency)),
    salaryPeriod: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.salaryPeriod)),
    nextActionDate: cellToDateString(cell(row, headerIndex, APPLICATIONS_COLUMNS.nextActionDate)),
    outcomeReason: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.outcomeReason)),
    outcomeAt: cellToDateString(cell(row, headerIndex, APPLICATIONS_COLUMNS.outcomeAt)),
    mdPath: cellToString(cell(row, headerIndex, APPLICATIONS_COLUMNS.mdPath)),
    pdfPaths: splitMulti(cell(row, headerIndex, APPLICATIONS_COLUMNS.pdfPaths)),
    tags: splitMulti(cell(row, headerIndex, APPLICATIONS_COLUMNS.tags)),
    screeningQA: parseJsonArray(cell(row, headerIndex, APPLICATIONS_COLUMNS.screeningQA)),
  }
}

/**
 * Serializes an application back into header-name → value cells, so a write
 * only ever touches known columns (callers merge this against the existing
 * row / header order).
 * @param {Object} app
 * @return {Object<string, *>}
 */
function applicationToCells(app) {
  var out = {}
  out[APPLICATIONS_COLUMNS.id] = app.id
  out[APPLICATIONS_COLUMNS.createdAt] = app.createdAt || ''
  out[APPLICATIONS_COLUMNS.appliedAt] = app.appliedAt || ''
  out[APPLICATIONS_COLUMNS.status] = app.status || STATUSES[0]
  out[APPLICATIONS_COLUMNS.company] = app.company || ''
  out[APPLICATIONS_COLUMNS.role] = app.role || ''
  out[APPLICATIONS_COLUMNS.urlPrimary] = app.urlPrimary || ''
  out[APPLICATIONS_COLUMNS.urlSecondary] = app.urlSecondary || ''
  out[APPLICATIONS_COLUMNS.language] = app.language || ''
  out[APPLICATIONS_COLUMNS.location] = app.location || ''
  out[APPLICATIONS_COLUMNS.workMode] = app.workMode || ''
  out[APPLICATIONS_COLUMNS.contractType] = app.contractType || ''
  out[APPLICATIONS_COLUMNS.salaryAsked] = salaryTextToCell(app.salaryAsked)
  out[APPLICATIONS_COLUMNS.salaryCurrency] = app.salaryCurrency || ''
  out[APPLICATIONS_COLUMNS.salaryPeriod] = app.salaryPeriod || ''
  out[APPLICATIONS_COLUMNS.nextActionDate] = app.nextActionDate || ''
  out[APPLICATIONS_COLUMNS.outcomeReason] = app.outcomeReason || ''
  out[APPLICATIONS_COLUMNS.outcomeAt] = app.outcomeAt || ''
  out[APPLICATIONS_COLUMNS.mdPath] = app.mdPath || ''
  out[APPLICATIONS_COLUMNS.pdfPaths] = joinMulti(app.pdfPaths)
  out[APPLICATIONS_COLUMNS.tags] = joinMulti(app.tags)
  out[APPLICATIONS_COLUMNS.screeningQA] = stringifyJsonArray(app.screeningQA)
  return out
}

/**
 * Fills in defaults for a partial application input (a new-application form).
 * @param {Object} input
 * @return {Object}
 */
function normalizeApplicationInput(input) {
  return {
    createdAt: '',
    appliedAt: input.appliedAt || '',
    status: input.status || STATUSES[0],
    company: input.company || '',
    role: input.role || '',
    urlPrimary: input.urlPrimary || '',
    urlSecondary: input.urlSecondary || '',
    language: input.language || '',
    location: input.location || '',
    workMode: input.workMode || '',
    contractType: input.contractType || '',
    salaryAsked: input.salaryAsked == null ? '' : String(input.salaryAsked).trim(),
    salaryCurrency: input.salaryCurrency || '',
    salaryPeriod: input.salaryPeriod || '',
    nextActionDate: input.nextActionDate || '',
    outcomeReason: input.outcomeReason || '',
    outcomeAt: input.outcomeAt || '',
    mdPath: input.mdPath || '',
    pdfPaths: input.pdfPaths || [],
    tags: input.tags || [],
    screeningQA: input.screeningQA || [],
  }
}

/**
 * Auto-stamps `outcomeAt` the moment a patch moves an application into a
 * terminal status, mirroring `createdAt`'s own auto-stamp on creation. Only
 * kicks in when nothing has set the date already — a stored value survives a
 * later status change (e.g. Rejected → Withdrawn), and a patch that sets
 * `outcomeAt` itself always wins, so the field stays a plain overridable date
 * rather than one the app fights you over.
 * @param {Object} current the application as stored before the patch
 * @param {Object} merged `current` merged with the patch, about to be saved
 * @param {Object} patch the raw patch as sent by the caller
 * @param {Date} [now]
 * @return {Object} `merged`, with `outcomeAt` stamped in place if applicable
 */
function withOutcomeAtDefault(current, merged, patch, now) {
  var statusChanged = patch && patch.status !== undefined && patch.status !== current.status
  var patchSetOutcomeAt = patch && patch.outcomeAt
  if (statusChanged && isTerminalStatus(merged.status) && !current.outcomeAt && !patchSetOutcomeAt) {
    merged.outcomeAt = todayDateString(now)
  }
  return merged
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/**
 * @param {Array<*>} row
 * @param {Object<string, number>} headerIndex
 * @return {Object|null}
 */
function mapRowToInterview(row, headerIndex) {
  var id = cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.id))
  if (!id) return null
  return {
    id: id,
    applicationId: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.applicationId)),
    date: cellToDateString(cell(row, headerIndex, INTERVIEWS_COLUMNS.date)),
    round: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.round)),
    format: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.format)),
    contactName: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.contactName)),
    contactRole: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.contactRole)),
    contactEmail: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.contactEmail)),
    contactPhone: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.contactPhone)),
    notes: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.notes)),
    outcome: cellToString(cell(row, headerIndex, INTERVIEWS_COLUMNS.outcome)),
  }
}

/**
 * @param {Object} interview
 * @return {Object<string, *>}
 */
function interviewToCells(interview) {
  var out = {}
  out[INTERVIEWS_COLUMNS.id] = interview.id
  out[INTERVIEWS_COLUMNS.applicationId] = interview.applicationId || ''
  out[INTERVIEWS_COLUMNS.date] = interview.date || ''
  out[INTERVIEWS_COLUMNS.round] = interview.round || ''
  out[INTERVIEWS_COLUMNS.format] = interview.format || ''
  out[INTERVIEWS_COLUMNS.contactName] = interview.contactName || ''
  out[INTERVIEWS_COLUMNS.contactRole] = interview.contactRole || ''
  out[INTERVIEWS_COLUMNS.contactEmail] = interview.contactEmail || ''
  out[INTERVIEWS_COLUMNS.contactPhone] = interview.contactPhone || ''
  out[INTERVIEWS_COLUMNS.notes] = interview.notes || ''
  out[INTERVIEWS_COLUMNS.outcome] = interview.outcome || ''
  return out
}

/**
 * @param {Object} input
 * @return {Object}
 */
function normalizeInterviewInput(input) {
  return {
    applicationId: input.applicationId || '',
    date: input.date || '',
    round: input.round || '',
    format: input.format || '',
    contactName: input.contactName || '',
    contactRole: input.contactRole || '',
    contactEmail: input.contactEmail || '',
    contactPhone: input.contactPhone || '',
    notes: input.notes || '',
    outcome: input.outcome || '',
  }
}

// ---------------------------------------------------------------------------
// Activity (changelog)
// ---------------------------------------------------------------------------

/**
 * @param {Array<*>} row
 * @param {Object<string, number>} headerIndex
 * @return {Object|null}
 */
function mapRowToActivity(row, headerIndex) {
  var id = cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.id))
  if (!id) return null
  return {
    id: id,
    timestamp: cellToTimestampString(cell(row, headerIndex, ACTIVITY_COLUMNS.timestamp)),
    entityType: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.entityType)),
    entityId: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.entityId)),
    parentId: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.parentId)),
    action: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.action)),
    label: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.label)),
    detail: cellToString(cell(row, headerIndex, ACTIVITY_COLUMNS.detail)),
  }
}

/**
 * @param {Object} entry
 * @return {Object<string, *>}
 */
function activityToCells(entry) {
  var out = {}
  out[ACTIVITY_COLUMNS.id] = entry.id
  out[ACTIVITY_COLUMNS.timestamp] = entry.timestamp || ''
  out[ACTIVITY_COLUMNS.entityType] = entry.entityType || ''
  out[ACTIVITY_COLUMNS.entityId] = entry.entityId || ''
  out[ACTIVITY_COLUMNS.parentId] = entry.parentId || ''
  out[ACTIVITY_COLUMNS.action] = entry.action || ''
  out[ACTIVITY_COLUMNS.label] = entry.label || ''
  out[ACTIVITY_COLUMNS.detail] = entry.detail || ''
  return out
}

/**
 * The self-contained label an application's activity entries carry — kept
 * meaningful even after the application itself is later deleted, since the
 * log outlives the row it describes.
 * @param {{company: string, role: string}} app
 * @return {string}
 */
function applicationActivityLabel(app) {
  return [app.company, app.role].filter(Boolean).join(' — ')
}

/**
 * The self-contained label an interview's activity entries carry. Company/
 * role aren't duplicated here — the client resolves those from `parentId`
 * against its own already-loaded applications list.
 * @param {{round: string, contactName: string}} interview
 * @return {string}
 */
function interviewActivityLabel(interview) {
  var round = interview.round ? 'round ' + interview.round : 'interview'
  return interview.contactName ? round + ' with ' + interview.contactName : round
}

// ---------------------------------------------------------------------------
// IDs
// ---------------------------------------------------------------------------

/**
 * Generates a short, collision-free id: `<prefix>-<base36 timestamp>`, with a
 * numeric suffix appended if that's already taken. `now` is injectable so
 * this stays pure/testable (defaults to the real clock in Apps Script).
 * @param {string} prefix
 * @param {Object<string, boolean>} usedIds
 * @param {number=} now
 * @return {string}
 */
function generateId(prefix, usedIds, now) {
  var ts = (now == null ? Date.now() : now).toString(36)
  var base = prefix + '-' + ts
  var id = base
  var n = 2
  while (usedIds && usedIds[id]) {
    id = base + '-' + n
    n++
  }
  return id
}

// Node-only export (skipped in Apps Script, where `module` is undefined).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    APPLICATIONS_COLUMNS: APPLICATIONS_COLUMNS,
    INTERVIEWS_COLUMNS: INTERVIEWS_COLUMNS,
    ACTIVITY_COLUMNS: ACTIVITY_COLUMNS,
    ACTIVITY_ENTITY_TYPES: ACTIVITY_ENTITY_TYPES,
    ACTIVITY_ACTIONS: ACTIVITY_ACTIONS,
    STATUSES: STATUSES,
    TERMINAL_STATUSES: TERMINAL_STATUSES,
    cellToString: cellToString,
    isDateCell: isDateCell,
    cellToDateString: cellToDateString,
    cellToTimestampString: cellToTimestampString,
    formatDateYMD: formatDateYMD,
    todayDateString: todayDateString,
    parseNumber: parseNumber,
    splitMulti: splitMulti,
    joinMulti: joinMulti,
    parseJsonArray: parseJsonArray,
    stringifyJsonArray: stringifyJsonArray,
    indexHeaders: indexHeaders,
    cell: cell,
    isValidStatus: isValidStatus,
    isTerminalStatus: isTerminalStatus,
    mapRowToApplication: mapRowToApplication,
    applicationToCells: applicationToCells,
    normalizeApplicationInput: normalizeApplicationInput,
    withOutcomeAtDefault: withOutcomeAtDefault,
    mapRowToInterview: mapRowToInterview,
    interviewToCells: interviewToCells,
    normalizeInterviewInput: normalizeInterviewInput,
    mapRowToActivity: mapRowToActivity,
    activityToCells: activityToCells,
    applicationActivityLabel: applicationActivityLabel,
    interviewActivityLabel: interviewActivityLabel,
    generateId: generateId,
  }
}
