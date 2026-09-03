/**
 * Unit tests for the pure applications/interviews logic (node --test).
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  APPLICATIONS_COLUMNS,
  INTERVIEWS_COLUMNS,
  STATUSES,
  splitMulti,
  joinMulti,
  indexHeaders,
  isValidStatus,
  mapRowToApplication,
  applicationToCells,
  normalizeApplicationInput,
  mapRowToInterview,
  interviewToCells,
  normalizeInterviewInput,
  generateId,
} = require('./applications.js')

const APPLICATIONS_HEADER = Object.values(APPLICATIONS_COLUMNS)
const INTERVIEWS_HEADER = Object.values(INTERVIEWS_COLUMNS)

function rowFromCells(header, cells) {
  return header.map((name) => (name in cells ? cells[name] : ''))
}

test('splitMulti / joinMulti round-trip a comma-separated cell', () => {
  assert.deepEqual(splitMulti('product, b2b,  saas '), ['product', 'b2b', 'saas'])
  assert.deepEqual(splitMulti(''), [])
  assert.equal(joinMulti(['product', 'b2b']), 'product, b2b')
  assert.equal(joinMulti([]), '')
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
  })
  app.id = 'APP-1'
  app.createdAt = '2026-01-01T00:00:00.000Z'

  const cells = applicationToCells(app)
  const row = rowFromCells(APPLICATIONS_HEADER, cells)
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const roundTripped = mapRowToApplication(row, headerIndex)

  assert.deepEqual(roundTripped, app)
})

test('mapRowToApplication falls back to the first status for an invalid/blank stored value', () => {
  const headerIndex = indexHeaders(APPLICATIONS_HEADER)
  const cells = applicationToCells(normalizeApplicationInput({ company: 'Acme', role: 'PM', status: 'bogus' }))
  cells.id = 'APP-2'
  const row = rowFromCells(APPLICATIONS_HEADER, cells)
  assert.equal(mapRowToApplication(row, headerIndex).status, STATUSES[0])
})

test('normalizeApplicationInput defaults missing fields', () => {
  const app = normalizeApplicationInput({ company: 'Acme', role: 'PM' })
  assert.equal(app.status, 'Draft')
  assert.deepEqual(app.tags, [])
  assert.equal(app.salaryAsked, null)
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

test('generateId is deterministic given a fixed clock and avoids collisions', () => {
  const now = 1750000000000
  const id = generateId('APP', {}, now)
  assert.equal(id, generateId('APP', {}, now)) // deterministic
  const used = {}
  used[id] = true
  assert.equal(generateId('APP', used, now), id + '-2')
})
