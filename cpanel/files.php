<?php
/**
 * Flax — private file API for cPanel hosting.
 *
 * Stores application markdown, generated cover-letter PDFs, and the memory
 * stores (profile.json, evidence.json, voice.md, CVs) on infrastructure you
 * control. Unlike georgie's `upload-cover.php` — whose covers are meant to
 * be seen and land in a public folder served by direct URL — everything
 * here is the opposite: an application pipeline is private, so files live
 * in `private/` behind a deny-all .htaccess and are ONLY ever read back
 * through this script, never by direct URL. It is called ONLY by the
 * backend (never the browser directly), which holds the shared
 * secret and has already verified the signed-in user against the Users
 * allowlist — so this endpoint just checks the secret, validates the path,
 * and reads/writes the file.
 *
 * Setup (see cpanel/README.md):
 *   1. Copy this file into the flax docroot as `files.php`.
 *   2. Create a sibling `private/` folder with a deny-all `.htaccess`
 *      (see cpanel/README.md for the exact contents) — this script also
 *      creates it automatically on first write if it's missing.
 *   3. Set FILES_SECRET below (or via the FLAX_FILES_SECRET env var) to a
 *      long random string; put the SAME value in the backend's
 *      `FILES_SECRET`.
 *
 * Request: POST multipart/form-data
 *   header  X-Upload-Secret: <secret>
 *   field   action:  read | write | delete | list
 *   field   path:    relative path inside private/ (e.g. applications/APP-1.md,
 *                     memory/profile.json) — required for read/write/delete,
 *                     optional prefix filter for list
 *   field   content: base64-encoded bytes — required for write
 * Response: JSON, shape depends on `action`:
 *   read   → { ok: true, content: "<base64>" }
 *   write  → { ok: true, path: "<path>", bytes: <int> }
 *   delete → { ok: true }
 *   list   → { ok: true, paths: ["applications/APP-1.md", ...] }
 */

header('Content-Type: application/json');

// The secret: prefer an env var so it need not be edited into this file.
$SECRET = getenv('FLAX_FILES_SECRET') ?: 'REPLACE_WITH_A_LONG_RANDOM_SECRET';
$MAX_BYTES = 20 * 1024 * 1024; // 20 MB — covers generated PDFs comfortably
$PRIVATE_DIR = __DIR__ . '/private';

function fail($code, $msg) {
  http_response_code($code);
  echo json_encode(array('ok' => false, 'error' => $msg));
  exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'POST only');

// Constant-time secret check.
$given = isset($_SERVER['HTTP_X_UPLOAD_SECRET']) ? $_SERVER['HTTP_X_UPLOAD_SECRET'] : '';
if ($SECRET === 'REPLACE_WITH_A_LONG_RANDOM_SECRET' || !hash_equals($SECRET, $given)) {
  fail(401, 'bad secret');
}

$action = isset($_POST['action']) ? trim($_POST['action']) : '';
if (!in_array($action, array('read', 'write', 'delete', 'list'), true)) {
  fail(400, 'unknown action');
}

/**
 * Resolves a caller-supplied relative path to an absolute path strictly
 * inside $PRIVATE_DIR, or fails. Rejects absolute paths, `..` segments, and
 * anything that doesn't match a conservative safe-character allowlist —
 * belt and suspenders alongside the realpath containment check below, since
 * realpath alone can't validate a path whose file doesn't exist yet (write).
 */
function resolvePath($privateDir, $relative) {
  if ($relative === '' || $relative[0] === '/' || strpos($relative, '..') !== false) {
    fail(400, 'bad path');
  }
  if (!preg_match('#^[A-Za-z0-9._/-]{1,255}$#D', $relative)) fail(400, 'bad path');
  foreach (explode('/', $relative) as $segment) {
    if ($segment === '' || $segment === '.' || $segment === '..') fail(400, 'bad path');
    // Nothing the web server could act on: a dot-file (`.htaccess` would open the
    // folder to anyone) or a script, also with another ending after it (`cv.php.pdf`).
    if ($segment[0] === '.' || preg_match('/\.(php\d*|phtml|phar|pht|phps|cgi|pl|py|rb|sh|shtml|asp|aspx|jsp|ini)(\.|$)/i', $segment)) {
      fail(400, 'bad path');
    }
  }
  $absolute = $privateDir . '/' . $relative;

  // Containment check for paths that already exist (read/delete): resolve
  // symlinks and relative segments, then confirm the result is still under
  // $privateDir. A not-yet-existing file (write) can't be realpath()'d, so
  // the character allowlist above is what carries the weight there.
  $existingDir = dirname($absolute);
  if (is_dir($existingDir)) {
    $realDir = realpath($existingDir);
    $realPrivate = realpath($privateDir);
    if ($realDir === false || $realPrivate === false || strpos($realDir, $realPrivate) !== 0) {
      fail(400, 'bad path');
    }
  }
  return $absolute;
}

if (!is_dir($PRIVATE_DIR) && !mkdir($PRIVATE_DIR, 0755, true)) fail(500, 'mkdir failed');
// Belt-and-suspenders: an .htaccess deny-all should already be deployed by
// hand (see cpanel/README.md), but write one here too in case private/ was
// just created for the first time by this very request.
$htaccess = $PRIVATE_DIR . '/.htaccess';
if (!is_file($htaccess)) {
  @file_put_contents(
    $htaccess,
    "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n" .
    "<IfModule !mod_authz_core.c>\n  Order deny,allow\n  Deny from all\n</IfModule>\n",
  );
}

switch ($action) {
  case 'read': {
    $path = isset($_POST['path']) ? trim($_POST['path']) : '';
    $abs = resolvePath($PRIVATE_DIR, $path);
    if (!is_file($abs)) fail(404, 'not found');
    $bytes = file_get_contents($abs);
    if ($bytes === false) fail(500, 'read failed');
    echo json_encode(array('ok' => true, 'content' => base64_encode($bytes)));
    break;
  }

  case 'write': {
    $path = isset($_POST['path']) ? trim($_POST['path']) : '';
    $content = isset($_POST['content']) ? $_POST['content'] : null;
    if ($content === null) fail(400, 'content is required');
    $bytes = base64_decode($content, true);
    if ($bytes === false) fail(400, 'content is not valid base64');
    if (strlen($bytes) > $MAX_BYTES) fail(413, 'too large');

    $abs = resolvePath($PRIVATE_DIR, $path);
    $dir = dirname($abs);
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) fail(500, 'mkdir failed');
    if (file_put_contents($abs, $bytes) === false) fail(500, 'write failed');
    @chmod($abs, 0644);
    echo json_encode(array('ok' => true, 'path' => $path, 'bytes' => strlen($bytes)));
    break;
  }

  case 'delete': {
    $path = isset($_POST['path']) ? trim($_POST['path']) : '';
    $abs = resolvePath($PRIVATE_DIR, $path);
    if (is_file($abs) && !unlink($abs)) fail(500, 'delete failed');
    echo json_encode(array('ok' => true));
    break;
  }

  case 'list': {
    $prefix = isset($_POST['path']) ? trim($_POST['path']) : '';
    $base = $prefix === '' ? $PRIVATE_DIR : resolvePath($PRIVATE_DIR, $prefix);
    $paths = array();
    if (is_dir($base)) {
      $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($base, FilesystemIterator::SKIP_DOTS),
      );
      $privateLen = strlen($PRIVATE_DIR) + 1;
      foreach ($iterator as $file) {
        if ($file->getFilename() === '.htaccess') continue;
        if ($file->isFile()) {
          $paths[] = substr($file->getPathname(), $privateLen);
        }
      }
    }
    sort($paths);
    echo json_encode(array('ok' => true, 'paths' => $paths));
    break;
  }
}
