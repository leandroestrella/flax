/**
 * Flax backend — Apps Script web app entry point.
 *
 * Placeholder. Auth (`auth.js`, ID-token verification against the Users
 * allowlist) and the Sheets-backed CRUD API land in the next steps.
 */
function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: false, error: 'not implemented' }),
  ).setMimeType(ContentService.MimeType.JSON)
}

function doPost() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: false, error: 'not implemented' }),
  ).setMimeType(ContentService.MimeType.JSON)
}
