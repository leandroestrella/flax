/**
 * Flax — Apps Script web app (bound to the applications spreadsheet).
 *
 * The ONLY thing that touches the spreadsheet. Runs as the sheet owner and
 * exposes a small JSON API:
 *   - doGet  → reads   (?action=health for now; applications/interviews land
 *              with the Sheets + Apps Script API step)
 *   - doPost → writes  (none yet — same step)
 *
 * All pure logic (auth decisions) lives in auth.js and is unit-tested in Node.
 * This file is just the glue: read values → call pure fn → write values.
 *
 * Cross-origin note: browsers can't send a JSON preflight to Apps Script, so
 * the SPA POSTs with Content-Type text/plain and a JSON string body — hence
 * the manual JSON.parse of e.postData.contents below.
 *
 * AUTH: unlike a public catalog, nothing here is meant to be shared — an
 * application pipeline holds salary expectations, phone numbers and cover
 * letter text. `health` is the only public action. Every other read or write
 * verifies the caller's Google ID token (via Google's tokeninfo endpoint) and
 * checks the email against the allowlist in the `Users` tab before touching
 * the sheet (see requireUser_). Reads take the token as an `idToken` query
 * param (GET has no body); writes take it in the JSON POST body. Auth
 * decisions themselves are pure logic in auth.js.
 */

var USERS_SHEET = 'Users'
var VERSION = '0.1.0'

/**
 * GET entry point.
 * @param {GoogleAppsScript.Events.DoGet} e
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'health'
    if (action !== 'health') requireUser_((e && e.parameter) || {})
    switch (action) {
      case 'health':
        return json({ ok: true, service: 'flax', version: VERSION })
      default:
        return json({ ok: false, error: 'unknown action: ' + action })
    }
  } catch (err) {
    return json({ ok: false, error: errorMessage_(err) })
  }
}

/**
 * POST entry point.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    // "me" reports the caller's authorization status without throwing — the
    // SPA uses it right after sign-in to decide what to show.
    if (body.action === 'me') return json(whoAmI_(body))

    requireUser_(body) // throws unless the caller is on the allowlist
    switch (body.action) {
      default:
        return json({ ok: false, error: 'unknown action: ' + body.action })
    }
  } catch (err) {
    return json({ ok: false, error: errorMessage_(err) })
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/**
 * Reports the caller's identity + authorization status. Never throws —
 * returns `authorized: false` (with a reason) for anonymous or unlisted
 * callers.
 * @param {Object} body parsed POST body (expects `idToken`)
 * @return {{ok: true, authorized: boolean, email: string, owner: string, reason: string}}
 */
function whoAmI_(body) {
  var r = authorize_(body)
  return { ok: true, authorized: r.authorized, email: r.email, owner: r.owner, reason: r.reason }
}

/**
 * Verifies the caller is on the allowlist, or throws.
 * @param {Object} body a POST body or a GET's query params — either way, expects `idToken`
 * @return {{email: string, owner: string}}
 */
function requireUser_(body) {
  var r = authorize_(body)
  if (!r.authorized) throw new Error('Not authorized: ' + r.reason)
  return { email: r.email, owner: r.owner }
}

/**
 * Runs the full authorization decision for a request: validate the ID token
 * with Google, then apply audience + allowlist checks (pure logic in auth.js).
 * @param {Object} body
 * @return {{authorized: boolean, email: string, owner: string, reason: string}}
 */
function authorize_(body) {
  var token = body && body.idToken
  if (!token) return { authorized: false, email: '', owner: '', reason: 'sign-in required' }
  var claims = verifyIdToken_(token)
  return evaluateUser(claims, getClientId_(), getUsers_())
}

/**
 * Validates a Google ID token via the public tokeninfo endpoint (checks the
 * signature and expiry server-side) and returns its claims, or null if invalid.
 *
 * The SPA can fire several reads carrying the same token in quick succession,
 * each landing in its own doGet execution — without a cache, every one of
 * them independently round-trips to Google's tokeninfo endpoint. Caching the
 * verified claims for a couple of minutes (far shorter than an ID token's ~1h
 * lifetime) collapses those calls down to one.
 * @param {string} idToken
 * @return {Object|null}
 */
function verifyIdToken_(idToken) {
  var cache = CacheService.getScriptCache()
  var key = 'tokeninfo:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken),
  )
  var cached = cache.get(key)
  if (cached !== null) return cached === 'invalid' ? null : JSON.parse(cached)

  try {
    var res = UrlFetchApp.fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
      { muteHttpExceptions: true },
    )
    if (res.getResponseCode() !== 200) {
      cache.put(key, 'invalid', 60)
      return null
    }
    var claims = JSON.parse(res.getContentText())
    cache.put(key, JSON.stringify(claims), 120)
    return claims
  } catch (err) {
    return null
  }
}

/** @return {string} the OAuth client ID this backend accepts tokens for. */
function getClientId_() {
  return PropertiesService.getScriptProperties().getProperty('OAUTH_CLIENT_ID') || ''
}

/**
 * Reads the allowlist from the `Users` tab (email→owner). Returns an empty
 * allowlist when the tab is absent, so every call simply fails closed.
 * @return {Object<string, string>}
 */
function getUsers_() {
  var sheet = getSpreadsheet_().getSheetByName(USERS_SHEET)
  if (!sheet) return {}
  return parseUsers(sheet.getDataRange().getValues())
}

/**
 * One-time setup: creates the `Users` allowlist tab if missing and seeds it
 * with the deploying account. Run once from the editor, then edit the tab to
 * add/remove allowed emails (Email, Owner columns). Safe to re-run.
 * @return {string} a human-readable status.
 */
function setupUsersTab() {
  var ss = getSpreadsheet_()
  var sheet = ss.getSheetByName(USERS_SHEET)
  if (!sheet) {
    sheet = ss.insertSheet(USERS_SHEET)
    sheet.appendRow(['Email', 'Owner'])
    sheet.appendRow([Session.getEffectiveUser().getEmail(), 'leandro'])
  }
  return USERS_SHEET + ' tab ready with ' + Math.max(0, sheet.getLastRow() - 1) + ' user(s).'
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * The spreadsheet to operate on: the Script Property `SHEET_ID` if set,
 * otherwise the bound active spreadsheet.
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID')
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive()
}

/**
 * Wraps a payload as a JSON TextOutput response.
 * @param {*} payload
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  )
}

/**
 * @param {*} err
 * @return {string}
 */
function errorMessage_(err) {
  return err && err.message ? err.message : String(err)
}
