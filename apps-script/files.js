/**
 * Flax — pure file-path logic (framework-free, no UrlFetchApp).
 *
 * The network part (calling cpanel/files.php) lives in Code.js; this file
 * holds the pure decision so it can be unit-tested in Node: is a caller-
 * supplied relative path safe to send to the file host at all. The PHP
 * endpoint re-validates independently (never trust the caller), but failing
 * fast here avoids a round trip for an obviously bad path and keeps the
 * validation rule covered by the same test suite as everything else.
 *
 * Loaded by both Apps Script (globals) and Node (guarded module.exports).
 */

/**
 * @param {string} path a relative path meant to live under cpanel's private/
 * @return {boolean} whether it's safe to send: relative, no `..` segments,
 *   and restricted to a conservative safe-character allowlist.
 */
function isValidFilePath(path) {
  if (typeof path !== 'string' || path === '' || path.length > 255) return false
  if (path[0] === '/' || path.indexOf('..') !== -1) return false
  if (!/^[A-Za-z0-9._/-]+$/.test(path)) return false
  return path.split('/').every(function (segment) {
    return segment !== '' && segment !== '.' && segment !== '..'
  })
}

// Node-only export (skipped in Apps Script, where `module` is undefined).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isValidFilePath: isValidFilePath }
}
