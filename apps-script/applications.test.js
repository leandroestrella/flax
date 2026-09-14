/**
 * Unit tests for the pure applications/interviews logic (node --test).
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  APPLICATIONS_COLUMNS,
  INTERVIEWS_COLUMNS,
  ACTIVITY_COLUMNS,
  STATUSES,
  TERMINAL_STATUSES,
  cellToDateString,
  cellToTimestampString,
  todayDateString,
  splitMulti,
  joinMulti,
  parseJsonArray,
  stringifyJsonArray,
  indexHeaders,
  isValidStatus,
  isTerminalStatus,
  mapRowToApplication,
  applicationToCells,
  normalizeApplicationInput,
  withOutcomeAtDefault,
  mapRowToInterview,
  interviewToCells,
  normalizeInterviewInput,
  mapRowToActivity,
  activityToCells,
  applicationActivityLabel,
  interviewActivityLabel,
  generateId,
} = require('./applications.js')

const APPLICATIONS_HEADER = Object.values(APPLICATIONS_COLUMNS)
const INTERVIEWS_HEADER = Object.values(INTERVIEWS_COLUMNS)
const ACTIVITY_HEADER = Object.values(ACTIVITY_COLUMNS)

function rowFromCells(header, cells) {
  return header.map((name) => (name in cells ? cells[name] : ''))
}

test('splitMulti / joinMulti round-trip a comma-separated cell', () => {
  assert.deepEqual(splitMulti('product, b2b,  saas '), ['product', 'b2b', 'saas'])
  assert.deepEqual(splitMulti(''), [])
  assert.equal(joinMulti(['product', 'b2b']), 'product, b2b')
  assert.equal(joinMulti([]), '')
})

test('parseJsonArray / stringifyJsonArray round-trip, including values with commas', () => {
  const pairs = [
    { question: 'Notice period? (weeks, not days)', answer: '4' },
    { question: 'Salary expectation', answer: '90k, negotiable' },
  ]
  assert.deepEqual(parseJsonArray(stringifyJsonArray(pairs)), pairs)
})

test('parseJsonArray falls back to [] for blank or malformed cells', () => {
  assert.deepEqual(parseJsonArray(''), [])
  assert.deepEqual(parseJsonArray(null), [])
  assert.deepEqual(parseJsonArray('not json'), [])
  assert.deepEqual(parseJsonArray('{"not": "an array"}'), [])
})

test('indexHeaders resolves columns by name regardless of order', () => {
  const idx = indexHeaders(['company', 'id', 'role'])
  assert.equal(idx.id, 1)
  assert.equal(idx.company, 0)
})

test('isValidStatus accepts only the known flow values', () => {
  assert.equal(isValidStatus('Applied'), true)
  assert.equal(isValidStatus('bogus'), false)
})

test('isTerminalStatus flags only Rejected/Withdrawn/Ghosted', () => {
  assert.equal(isTerminalStatus('Rejected'), true)
  assert.equal(isTerminalStatus('Withdrawn'), true)
  assert.equal(isTerminalStatus('Ghosted'), true)
  assert.equal(isTerminalStatus('Applied'), false)
  assert.deepEqual(TERMINAL_STATUSES, ['Rejected', 'Withdrawn', 'Ghosted'])
})

test('todayDateString formats a given clock as local YYYY-MM-DD', () => {
  assert.equal(todayDateString(new Date(2026, 5, 2)), '2026-06-02')
})

test('mapRowToApplication returns null for a blank row (no id)', () => {
  assert.equal(mapRowToApplication(rowFromCells(APPLICATIONS_HEADER, {}), indexHeaders(APPLICATIONS_HEADER)), null)
})

test('mapRowToApplication / applicationToCells round-trip', () => {
  const app = normalizeApplicationInput({
    company: 'Acme',
    role: 'PM',
    status: 'Applied',
    salaryAsked: 90000,
    tags: ['product', 'b2b'],
    pdfPaths: ['cover.pdf'],
    screeningQA: [{ question: 'Why us?', answer: 'growth stage, remote-first' }],
  })
  app.id = 'APP-1'
  app.createdAt = '2026-01-01T00:00:00.000Z'

  const cells = applicationToCells(app)
  const row = rowFromCells(APPLICATIONS_HEADER, cells)
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const roundTripped = mapRowToApplication(row, headerIndex)

  assert.deepEqual(roundTripped, app)
})

test('mapRowToApplication renders date cells as YYYY-MM-DD, not JS date strings', () => {
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const row = rowFromCells(APPLICATIONS_HEADER, {
    id: 'APP-3',
    company: 'Acme',
    role: 'PM',
    status: 'Interviewing',
    // A date-formatted cell arrives as a Date at local midnight — the case that
    // used to surface as "Tue Sep 08 2026 00:00:00 GMT+0200 (…)" in the list.
    applied_at: new Date(2026, 6, 30),
    next_action_date: new Date(2026, 8, 8),
  })
  const app = mapRowToApplication(row, headerIndex)
  assert.equal(app.appliedAt, '2026-07-30')
  assert.equal(app.nextActionDate, '2026-09-08')
})

test('cellToDateString leaves already-normalized strings and blanks alone', () => {
  assert.equal(cellToDateString('2026-08-14'), '2026-08-14')
  assert.equal(cellToDateString(''), '')
  assert.equal(cellToDateString(null), '')
})

test('cellToTimestampString keeps created_at precise', () => {
  assert.equal(cellToTimestampString(new Date(Date.UTC(2026, 0, 1, 9, 30))), '2026-01-01T09:30:00.000Z')
  assert.equal(cellToTimestampString('2026-01-01T00:00:00.000Z'), '2026-01-01T00:00:00.000Z')
})

test('mapRowToInterview renders a date cell as YYYY-MM-DD', () => {
  const row = rowFromCells(INTERVIEWS_HEADER, { id: 'INT-1', application_id: 'APP-3', date: new Date(2026, 8, 8) })
  assert.equal(mapRowToInterview(row, indexHeaders(INTERVIEWS_HEADER)).date, '2026-09-08')
})

test('mapRowToApplication falls back to the first status for an invalid/blank stored value', () => {
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const cells = applicationToCells(normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'bogus' }))
  cells.id = 'APP-2'
  const row = rowFromCells(APPLICATIONS_HEADER, cells)
  assert.equal(mapRowToApplication(row, headerIndex).status, STATUSES[0])
})

test('withOutcomeAtDefault stamps today when a patch moves status into a terminal state', () => {
  const current = normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'Interviewing' })
  const patch = { status: 'Rejected' }
  const merged = Object.assign({}, current, patch)
  const now = new Date(2026, 5, 2)
  assert.equal(withOutcomeAtDefault(current, merged, patch, now).outcomeAt, '2026-06-02')
})

test('withOutcomeAtDefault leaves outcomeAt alone when the patch sets it explicitly', () => {
  const current = normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'Interviewing' })
  const patch = { status: 'Rejected', outcomeAt: '2026-05-01' }
  const merged = Object.assign({}, current, patch)
  assert.equal(withOutcomeAtDefault(current, merged, patch, new Date(2026, 5, 2)).outcomeAt, '2026-05-01')
})

test('withOutcomeAtDefault does not overwrite an already-stored outcome date', () => {
  const current = Object.assign({}, normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'Rejected' }), {
    outcomeAt: '2026-04-01',
  })
  const patch = { status: 'Withdrawn' }
  const merged = Object.assign({}, current, patch)
  assert.equal(withOutcomeAtDefault(current, merged, patch, new Date(2026, 5, 2)).outcomeAt, '2026-04-01')
})

test('withOutcomeAtDefault does nothing when status is unchanged or not terminal', () => {
  const current = normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'Applied' })
  assert.equal(withOutcomeAtDefault(current, Object.assign({}, current), {}, new Date(2026, 5, 2)).outcomeAt, '')
  const patch = { status: 'Screening' }
  const merged = Object.assign({}, current, patch)
  assert.equal(withOutcomeAtDefault(current, merged, patch, new Date(2026, 5, 2)).outcomeAt, '')
})

test('normalizeApplicationInput defaults missing fields', () => {
  const app = normalizeApplicationInput({ company: 'Acme', role: 'PM' })
  assert.equal(app.status, 'Draft')
  assert.deepEqual(app.tags, [])
  assert.deepEqual(app.screeningQA, [])
  assert.equal(app.salaryAsked, '')
})

test('salary text round-trips as a string: numbers stay numbers, text is written as text', () => {
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const roundTrip = (salaryAsked) => {
    const app = normalizeApplicationInput({ company: 'Acme', role: 'PM', salaryAsked })
    app.id = 'APP-1'
    const cells = applicationToCells(app)
    return { cell: cells.salary_asked, read: mapRowToApplication(rowFromCells(APPLICATIONS_HEADER, cells), headerIndex).salaryAsked }
  }
  assert.deepEqual(roundTrip(90000), { cell: 90000, read: '90000' })
  assert.deepEqual(roundTrip('$75,000–85,000 USD gross annual'), { cell: "'$75,000–85,000 USD gross annual", read: '$75,000–85,000 USD gross annual' })
  assert.deepEqual(roundTrip(''), { cell: '', read: '' })
  assert.deepEqual(roundTrip(null), { cell: '', read: '' })
})

test('mapRowToInterview / interviewToCells round-trip', () => {
  const interview = normalizeInterviewInput({
    applicationId: 'APP-1',
    date: '2026-06-15',
    round: '1',
    contactName: 'Jamie Rivers',
  })
  interview.id = 'INT-1'

  const cells = interviewToCells(interview)
  const row = rowFromCells(INTERVIEWS_HEADER, cells)
  const roundTripped = mapRowToInterview(row, indexHeaders(INTERVIEWS_HEADER))

  assert.deepEqual(roundTripped, interview)
})

test('mapRowToActivity / activityToCells round-trip', () => {
  const entry = {
    id: 'ACT-1',
    timestamp: '2026-01-01T09:00:00.000Z',
    entityType: 'application',
    entityId: 'APP-1',
    parentId: '',
    action: 'created',
    label: 'Acme — PM',
    detail: '',
  }
  const cells = activityToCells(entry)
  const row = rowFromCells(ACTIVITY_HEADER, cells)
  assert.deepEqual(mapRowToActivity(row, indexHeaders(ACTIVITY_HEADER)), entry)
})

test('mapRowToActivity returns null for a blank row (no id)', () => {
  assert.equal(mapRowToActivity(rowFromCells(ACTIVITY_HEADER, {}), indexHeaders(ACTIVITY_HEADER)), null)
})

test('applicationActivityLabel joins company and role, skipping either if blank', () => {
  assert.equal(applicationActivityLabel({ company: 'Acme', role: 'PM' }), 'Acme — PM')
  assert.equal(applicationActivityLabel({ company: 'Acme', role: '' }), 'Acme')
  assert.equal(applicationActivityLabel({ company: '', role: 'PM' }), 'PM')
})

test('interviewActivityLabel names the round and, when known, who it was with', () => {
  assert.equal(interviewActivityLabel({ round: '2', contactName: 'Jamie Rivers' }), 'round 2 with Jamie Rivers')
  assert.equal(interviewActivityLabel({ round: '2', contactName: '' }), 'round 2')
  assert.equal(interviewActivityLabel({ round: '', contactName: '' }), 'interview')
})

test('generateId is deterministic given a fixed clock and avoids collisions', () => {
  const now = 1750000000000
  const id = generateId('APP', {}, now)
  assert.equal(id, generateId('APP', {}, now)) // deterministic
  const used = {}
  used[id] = true
  assert.equal(generateId('APP', used, now), id + '-2')
})
