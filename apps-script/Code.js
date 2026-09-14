/**
 * Flax — Apps Script web app (bound to the applications spreadsheet).
 *
 * The ONLY thing that touches the spreadsheet. Runs as the sheet owner and
 * exposes a small JSON API:
 *   - doGet  → reads   (?action=health, applications, interviews[&applicationId=], activity)
 *   - doPost → writes  (addApplication, updateApplication, deleteApplication,
 *              addInterview, updateInterview, deleteInterview, readFile,
 *              writeFile, deleteFile, listFiles, generate, buildPrompt,
 *              complete, fetchJobPostings)
 *
 * ACTIVITY: application/interview creation, an application's status
 * transitions, and either one's deletion are logged to the `Activity` tab as
 * they happen (see `logActivity_`) — a changelog, not a full field-level
 * audit trail. A logging failure never fails the write it's attached to.
 *
 * All pure logic (auth decisions in auth.js; row↔object mapping and
 * validation in applications.js) is unit-tested in Node. This file is just
 * the glue: read values → call pure fn → write values. Columns are resolved
 * by header name.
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
var APPLICATIONS_SHEET = 'Applications'
var INTERVIEWS_SHEET = 'Interviews'
var ACTIVITY_SHEET = 'Activity'
var ACTIVITY_MAX_ROWS = 200
var VERSION = '0.2.0'

/**
 * GET entry point. Reads take the ID token as a query param.
 * @param {GoogleAppsScript.Events.DoGet} e
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {}
    var action = params.action || 'health'
    if (action !== 'health') requireUser_(params)
    switch (action) {
      case 'health':
        return json({ ok: true, service: 'flax', version: VERSION })
      case 'applications':
        return json({ ok: true, applications: getApplications_() })
      case 'interviews':
        return json({ ok: true, interviews: getInterviews_(params.applicationId) })
      case 'activity':
        return json({ ok: true, activity: getActivity_() })
      default:
        return json({ ok: false, error: 'unknown action: ' + action })
    }
  } catch (err) {
    return json({ ok: false, error: errorMessage_(err) })
  }
}

/**
 * POST entry point. Every write is admin-gated.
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
      case 'addApplication':
        return json({ ok: true, application: addApplication_(body.application) })
      case 'updateApplication':
        return json({ ok: true, application: updateApplication_(body.id, body.patch) })
      case 'deleteApplication':
        deleteApplication_(body.id)
        return json({ ok: true })
      case 'addInterview':
        return json({ ok: true, interview: addInterview_(body.interview) })
      case 'updateInterview':
        return json({ ok: true, interview: updateInterview_(body.id, body.patch) })
      case 'deleteInterview':
        deleteInterview_(body.id)
        return json({ ok: true })
      case 'readFile':
        return json({ ok: true, content: readFile_(body.path) })
      case 'writeFile':
        writeFile_(body.path, body.content)
        return json({ ok: true })
      case 'deleteFile':
        deleteFile_(body.path)
        return json({ ok: true })
      case 'listFiles':
        return json({ ok: true, paths: listFiles_(body.path) })
      case 'generate':
        return json({ ok: true, answers: generateAnswers_(body) })
      case 'complete':
        // A raw model call for prompts the client assembles itself (the guided
        // flow's extraction steps, screenshots included).
        return json({ ok: true, text: completeRaw_(body) })
      case 'fetchJobPostings':
        return json({ ok: true, postings: fetchJobPostings_(body.urls) })
      case 'buildPrompt':
        // Assembles the prompt without calling any model — manual mode needs
        // no provider key at all.
        return json({ ok: true, prompt: buildPrompt_(body) })
      default:
        return json({ ok: false, error: 'unknown action: ' + body.action })
    }
  } catch (err) {
    return json({ ok: false, error: errorMessage_(err) })
  }
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/** @return {Array<Object>} every application row, newest sheet order first as stored. */
function getApplications_() {
  var values = readValues_(APPLICATIONS_SHEET)
  if (values.length < 2) return []
  var headerIndex = indexHeaders(values[0])
  var out = []
  for (var r = 1; r < values.length; r++) {
    var app = mapRowToApplication(values[r], headerIndex)
    if (app) out.push(app)
  }
  return out
}

/**
 * Appends a new application. Generates an immutable id and stamps `created_at`.
 * @param {Object} input company/role required; the rest defaults per
 *   normalizeApplicationInput.
 * @return {Object} the created application (with its assigned id)
 */
function addApplication_(input) {
  if (!input || !cellToString(input.company) || !cellToString(input.role)) {
    throw new Error('Company and role are required')
  }
  if (input.status !== undefined && !isValidStatus(input.status)) {
    throw new Error('Invalid status: ' + input.status)
  }
  var sheet = getSheet_(APPLICATIONS_SHEET)
  var values = sheet.getDataRange().getValues()
  var header = values[0]
  var headerIndex = indexHeaders(header)

  var used = {}
  var iId = headerIndex[APPLICATIONS_COLUMNS.id]
  for (var r = 1; r < values.length; r++) {
    var id = cellToString(values[r][iId])
    if (id) used[id] = true
  }

  var app = normalizeApplicationInput(input)
  app.id = generateId('APP', used)
  app.createdAt = new Date().toISOString()
  if (isTerminalStatus(app.status) && !app.outcomeAt) {
    app.outcomeAt = todayDateString()
  }

  var cells = applicationToCells(app)
  sheet.appendRow(
    header.map(function (h) {
      var name = cellToString(h)
      return name in cells ? cells[name] : ''
    }),
  )
  logActivity_('application', app.id, '', 'created', applicationActivityLabel(app), '')
  return app
}

/**
 * Applies a partial patch to an existing application (found by id) and
 * rewrites its known columns. `id` and `created_at` are immutable.
 * @param {string} id
 * @param {Object} patch
 * @return {Object} the updated application
 */
function updateApplication_(id, patch) {
  if (patch && patch.status !== undefined && !isValidStatus(patch.status)) {
    throw new Error('Invalid status: ' + patch.status)
  }
  var sheet = getSheet_(APPLICATIONS_SHEET)
  var values = sheet.getDataRange().getValues()
  var header = values[0]
  var headerIndex = indexHeaders(header)

  var rowNumber = findRowById_(values, headerIndex, id, APPLICATIONS_COLUMNS.id)
  if (rowNumber === -1) throw new Error('Application not found: ' + id)

  var current = mapRowToApplication(values[rowNumber - 1], headerIndex)
  var merged = Object.assign({}, current, patch || {})
  merged.id = current.id // never regenerate
  merged.createdAt = current.createdAt // never regenerate
  merged = withOutcomeAtDefault(current, merged, patch)

  var cells = applicationToCells(merged)
  var rowValues = header.map(function (h, i) {
    var name = cellToString(h)
    return name in cells ? cells[name] : values[rowNumber - 1][i]
  })
  sheet.getRange(rowNumber, 1, 1, header.length).setValues([rowValues])
  if (patch && patch.status !== undefined && patch.status !== current.status) {
    logActivity_('application', merged.id, '', 'status_changed', applicationActivityLabel(merged), current.status + ' → ' + merged.status)
  }
  return merged
}

/**
 * Deletes an application row outright — the sheet row is the source of truth
 * for existence (no soft delete / archive here, unlike georgie's books).
 * @param {string} id
 */
function deleteApplication_(id) {
  var sheet = getSheet_(APPLICATIONS_SHEET)
  var values = sheet.getDataRange().getValues()
  var headerIndex = indexHeaders(values[0])
  var rowNumber = findRowById_(values, headerIndex, id, APPLICATIONS_COLUMNS.id)
  if (rowNumber === -1) throw new Error('Application not found: ' + id)
  var app = mapRowToApplication(values[rowNumber - 1], headerIndex)
  sheet.deleteRow(rowNumber)
  logActivity_('application', id, '', 'deleted', applicationActivityLabel(app), '')
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/**
 * @param {string=} applicationId when given, only that application's interviews.
 * @return {Array<Object>}
 */
function getInterviews_(applicationId) {
  var values = readValues_(INTERVIEWS_SHEET)
  if (values.length < 2) return []
  var headerIndex = indexHeaders(values[0])
  var out = []
  for (var r = 1; r < values.length; r++) {
    var interview = mapRowToInterview(values[r], headerIndex)
    if (!interview) continue
    if (applicationId && interview.applicationId !== applicationId) continue
    out.push(interview)
  }
  return out
}

/**
 * @param {Object} input application_id required.
 * @return {Object} the created interview (with its assigned id)
 */
function addInterview_(input) {
  if (!input || !cellToString(input.applicationId)) {
    throw new Error('application_id is required')
  }
  var sheet = getSheet_(INTERVIEWS_SHEET)
  var values = sheet.getDataRange().getValues()
  var header = values[0]
  var headerIndex = indexHeaders(header)

  var used = {}
  var iId = headerIndex[INTERVIEWS_COLUMNS.id]
  for (var r = 1; r < values.length; r++) {
    var id = cellToString(values[r][iId])
    if (id) used[id] = true
  }

  var interview = normalizeInterviewInput(input)
  interview.id = generateId('INT', used)

  var cells = interviewToCells(interview)
  sheet.appendRow(
    header.map(function (h) {
      var name = cellToString(h)
      return name in cells ? cells[name] : ''
    }),
  )
  logActivity_('interview', interview.id, interview.applicationId, 'created', interviewActivityLabel(interview), '')
  return interview
}

/**
 * @param {string} id
 * @param {Object} patch
 * @return {Object} the updated interview
 */
function updateInterview_(id, patch) {
  var sheet = getSheet_(INTERVIEWS_SHEET)
  var values = sheet.getDataRange().getValues()
  var header = values[0]
  var headerIndex = indexHeaders(header)

  var rowNumber = findRowById_(values, headerIndex, id, INTERVIEWS_COLUMNS.id)
  if (rowNumber === -1) throw new Error('Interview not found: ' + id)

  var current = mapRowToInterview(values[rowNumber - 1], headerIndex)
  var merged = Object.assign({}, current, patch || {})
  merged.id = current.id
  merged.applicationId = current.applicationId // never reparent via patch

  var cells = interviewToCells(merged)
  var rowValues = header.map(function (h, i) {
    var name = cellToString(h)
    return name in cells ? cells[name] : values[rowNumber - 1][i]
  })
  sheet.getRange(rowNumber, 1, 1, header.length).setValues([rowValues])
  return merged
}

/** @param {string} id */
function deleteInterview_(id) {
  var sheet = getSheet_(INTERVIEWS_SHEET)
  var values = sheet.getDataRange().getValues()
  var headerIndex = indexHeaders(values[0])
  var rowNumber = findRowById_(values, headerIndex, id, INTERVIEWS_COLUMNS.id)
  if (rowNumber === -1) throw new Error('Interview not found: ' + id)
  var interview = mapRowToInterview(values[rowNumber - 1], headerIndex)
  sheet.deleteRow(rowNumber)
  logActivity_('interview', id, interview.applicationId, 'deleted', interviewActivityLabel(interview), '')
}

// ---------------------------------------------------------------------------
// Activity (changelog)
// ---------------------------------------------------------------------------

/**
 * Newest-first, capped at ACTIVITY_MAX_ROWS — a changelog is read as a
 * recent feed, not paged through in full.
 * @return {Array<Object>}
 */
function getActivity_() {
  var values = readValues_(ACTIVITY_SHEET)
  if (values.length < 2) return []
  var headerIndex = indexHeaders(values[0])
  var out = []
  for (var r = 1; r < values.length; r++) {
    var entry = mapRowToActivity(values[r], headerIndex)
    if (entry) out.push(entry)
  }
  out.sort(function (a, b) {
    return a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0
  })
  return out.slice(0, ACTIVITY_MAX_ROWS)
}

/**
 * Appends one entry to the Activity tab. Never throws: a missing tab or a
 * transient Sheets error here must not fail the application/interview write
 * it's attached to — this is a secondary record of what happened, not the
 * record of it.
 * @param {string} entityType 'application' | 'interview'
 * @param {string} entityId
 * @param {string} parentId interview's parent application id; '' for an application entry
 * @param {string} action 'created' | 'status_changed' | 'deleted'
 * @param {string} label
 * @param {string} detail
 */
function logActivity_(entityType, entityId, parentId, action, label, detail) {
  try {
    var sheet = getSheet_(ACTIVITY_SHEET)
    var lastColumn = sheet.getLastColumn() || Object.keys(ACTIVITY_COLUMNS).length
    var header = sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
    var cells = activityToCells({
      id: Utilities.getUuid(),
      timestamp: new Date().toISOString(),
      entityType: entityType,
      entityId: entityId,
      parentId: parentId,
      action: action,
      label: label,
      detail: detail,
    })
    sheet.appendRow(
      header.map(function (h) {
        var name = cellToString(h)
        return name in cells ? cells[name] : ''
      }),
    )
  } catch (err) {
    Logger.log('logActivity_ failed: ' + errorMessage_(err))
  }
}

// ---------------------------------------------------------------------------
// Files (cpanel/files.php — private storage, never reachable by direct URL)
// ---------------------------------------------------------------------------

/**
 * Reads a file from the private cpanel store.
 * @param {string} path relative path inside private/ (e.g. memory/profile.json)
 * @return {string} base64-encoded file bytes
 */
function readFile_(path) {
  var res = callFilesHost_({ action: 'read', path: requireFilePath_(path) })
  return res.content
}

/**
 * Writes a file to the private cpanel store, creating parent folders as needed.
 * @param {string} path relative path inside private/
 * @param {string} content base64-encoded bytes
 */
function writeFile_(path, content) {
  if (!content) throw new Error('content is required')
  callFilesHost_({ action: 'write', path: requireFilePath_(path), content: content })
}

/**
 * Deletes a file from the private cpanel store. No error if it's already gone.
 * @param {string} path relative path inside private/
 */
function deleteFile_(path) {
  callFilesHost_({ action: 'delete', path: requireFilePath_(path) })
}

/**
 * Lists file paths under the private cpanel store.
 * @param {string=} prefix optional relative folder to scope the listing to
 * @return {Array<string>}
 */
function listFiles_(prefix) {
  var params = { action: 'list' }
  if (prefix) params.path = requireFilePath_(prefix)
  var res = callFilesHost_(params)
  return res.paths || []
}

/**
 * Validates a caller-supplied relative path before it ever reaches the file
 * host (pure logic in files.js); the PHP endpoint re-validates independently.
 * @param {string} path
 * @return {string}
 */
function requireFilePath_(path) {
  if (!isValidFilePath(path)) throw new Error('Invalid file path: ' + path)
  return path
}

/**
 * Calls cpanel's files.php with the shared secret. Config via Script
 * Properties: `FILES_UPLOAD_URL` (the PHP endpoint) and `FILES_UPLOAD_SECRET`
 * (shared with it). Requires the UrlFetchApp scope, which the token verifier
 * already uses.
 * @param {Object<string, string>} payload form fields to POST (action, path, content?)
 * @return {Object} the parsed JSON response (already checked for ok: true)
 */
function callFilesHost_(payload) {
  var props = PropertiesService.getScriptProperties()
  var endpoint = props.getProperty('FILES_UPLOAD_URL')
  var secret = props.getProperty('FILES_UPLOAD_SECRET')
  if (!endpoint || !secret) {
    throw new Error('File host not configured (set FILES_UPLOAD_URL / FILES_UPLOAD_SECRET)')
  }
  var res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    headers: { 'X-Upload-Secret': secret },
    payload: payload,
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) {
    throw new Error('File host rejected the request (HTTP ' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200))
  }
  var out = JSON.parse(res.getContentText())
  if (!out || !out.ok) {
    throw new Error('File host error: ' + (out && out.error ? out.error : 'unknown'))
  }
  return out
}

// ---------------------------------------------------------------------------
// Job postings (pure adapters in jobFetch.js)
// ---------------------------------------------------------------------------

/** At most this many URLs per call — the guided flow sends a primary and an optional secondary. */
var MAX_JOB_URLS = 3

/**
 * Fetches each job posting URL through its adapter (see jobFetch.js). Never
 * throws for one bad URL: a blocked, missing or unreadable posting comes back
 * as `found: false` with a reason, so the flow can fall back to pasting.
 * @param {Array<string>} urls
 * @return {Array<Object>} one JobPosting per URL, in order
 */
function fetchJobPostings_(urls) {
  if (!Array.isArray(urls) || urls.length === 0) throw new Error('At least one URL is required')
  return urls.slice(0, MAX_JOB_URLS).map(function (url) {
    var resolved = resolveJobSource(url)
    if (!isFetchableUrl(url)) return failedPosting(resolved, String(url), 'not a valid http(s) URL')
    try {
      var res = UrlFetchApp.fetch(resolved.fetchUrl, {
        muteHttpExceptions: true,
        followRedirects: true,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; flax job fetch)',
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        },
      })
      var code = res.getResponseCode()
      if (code !== 200) return failedPosting(resolved, url, 'HTTP ' + code)
      return parseJobSource(resolved, res.getContentText(), url)
    } catch (err) {
      return failedPosting(resolved, url, errorMessage_(err))
    }
  })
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

/**
 * One-time setup: creates the `Applications` and `Interviews` tabs with their
 * header row if missing. Safe to re-run (never touches existing data).
 * @return {string} a human-readable status.
 */
function setupDataSheets() {
  var ss = getSpreadsheet_()
  var messages = []
  ;[
    { name: APPLICATIONS_SHEET, header: Object.values(APPLICATIONS_COLUMNS) },
    { name: INTERVIEWS_SHEET, header: Object.values(INTERVIEWS_COLUMNS) },
    { name: ACTIVITY_SHEET, header: Object.values(ACTIVITY_COLUMNS) },
  ].forEach(function (spec) {
    var sheet = ss.getSheetByName(spec.name)
    if (!sheet) {
      sheet = ss.insertSheet(spec.name)
      sheet.appendRow(spec.header)
      messages.push(spec.name + ' tab created.')
    } else {
      messages.push(spec.name + ' tab already exists — left untouched.')
    }
  })
  return messages.join(' ')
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
 * @param {string} name
 * @return {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getSheet_(name) {
  var sheet = getSpreadsheet_().getSheetByName(name)
  if (!sheet) throw new Error('Missing sheet tab: ' + name)
  return sheet
}

/**
 * Reads a tab's full 2-D values (header row included).
 * @param {string} name
 * @return {Array<Array<*>>}
 */
function readValues_(name) {
  return getSheet_(name).getDataRange().getValues()
}

/**
 * Finds the 1-based row number of the row whose id column equals `id`.
 * @param {Array<Array<*>>} values
 * @param {Object<string, number>} headerIndex
 * @param {string} id
 * @param {string} idColumn header name of the id column for this tab
 * @return {number} 1-based row number, or -1
 */
function findRowById_(values, headerIndex, id, idColumn) {
  var iId = headerIndex[idColumn]
  if (iId === undefined) return -1
  var target = cellToString(id)
  for (var r = 1; r < values.length; r++) {
    if (cellToString(values[r][iId]) === target) return r + 1
  }
  return -1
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
