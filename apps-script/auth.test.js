/**
 * Unit tests for the pure authorization logic (node --test).
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseUsers, evaluateUser } = require('./auth.js')

const USERS = [
  ['Email', 'Owner'],
  ['Leandro@Example.com', 'leandro'], // mixed case → normalized
  ['', 'ghost'], // no email → skipped
]

const AUD = 'client-123.apps.googleusercontent.com'
const users = parseUsers(USERS)

test('parseUsers builds a lowercased email→owner allowlist by header name', () => {
  assert.deepEqual(users, { 'leandro@example.com': 'leandro' })
})

test('parseUsers tolerates reordered columns and missing Users tab', () => {
  const reordered = [['Owner', 'Email'], ['leandro', 'leandro@example.com']]
  assert.deepEqual(parseUsers(reordered), { 'leandro@example.com': 'leandro' })
  assert.deepEqual(parseUsers([]), {})
  assert.deepEqual(parseUsers([['Email', 'Owner']]), {})
})

test('evaluateUser accepts a valid, allowlisted, verified token', () => {
  const r = evaluateUser(
    { aud: AUD, email: 'Leandro@example.com', email_verified: true },
    AUD,
    users,
  )
  assert.deepEqual(r, { authorized: true, email: 'leandro@example.com', owner: 'leandro', reason: '' })
})

test('evaluateUser accepts string "true" for email_verified (tokeninfo returns strings)', () => {
  const r = evaluateUser({ aud: AUD, email: 'leandro@example.com', email_verified: 'true' }, AUD, users)
  assert.equal(r.authorized, true)
  assert.equal(r.owner, 'leandro')
})

test('evaluateUser rejects a token minted for another client (aud mismatch)', () => {
  const r = evaluateUser(
    { aud: 'someone-else', email: 'leandro@example.com', email_verified: true },
    AUD,
    users,
  )
  assert.equal(r.authorized, false)
  assert.match(r.reason, /audience/)
})

test('evaluateUser rejects a non-allowlisted email', () => {
  const r = evaluateUser({ aud: AUD, email: 'stranger@example.com', email_verified: true }, AUD, users)
  assert.equal(r.authorized, false)
  assert.equal(r.reason, 'not on the allowlist')
})

test('evaluateUser rejects unverified email and empty/expired claims', () => {
  assert.equal(evaluateUser({ aud: AUD, email: 'leandro@example.com', email_verified: false }, AUD, users).authorized, false)
  assert.equal(evaluateUser(null, AUD, users).reason, 'invalid or expired token')
})

test('evaluateUser fails closed when the server has no client ID configured', () => {
  const r = evaluateUser({ aud: AUD, email: 'leandro@example.com', email_verified: true }, '', users)
  assert.equal(r.authorized, false)
  assert.match(r.reason, /OAUTH_CLIENT_ID/)
})
