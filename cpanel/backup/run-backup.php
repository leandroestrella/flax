<?php
/**
 * Flax — daily backup cron.
 *
 * Ported from georgie's cpanel/backup/run-backup.php almost verbatim, plus
 * one addition for flax (see below). Everything georgie already learned the
 * hard way applies unchanged:
 *
 *   - Pulls the sheet FROM Google rather than having a script there push it: an
 *     inbound WAF on this hosting 403s every request originating from
 *     Google's servers, with no configurable exception.
 *   - Authenticates with a Google service account holding Viewer access to
 *     the spreadsheet, not the app's own OAuth client — a testing-mode app's
 *     refresh token expires after 7 days and would silently break an
 *     unattended job.
 *   - Lives in a backup/ subfolder, never the docroot root: a cron-invoked
 *     script at the docroot root gets intercepted by the per-domain
 *     dispatcher and returns a bare 500.
 *   - Guarded with $_SERVER['REQUEST_METHOD'] rather than
 *     PHP_SAPI === 'cli': cPanel cron can invoke a CGI-flavoured php binary
 *     that never reports itself as 'cli', which would make that check
 *     wrongly block the legitimate cron run. REQUEST_METHOD is only ever
 *     populated for a real HTTP request, so its absence is what actually
 *     distinguishes a cron/CLI invocation from someone hitting this URL
 *     directly in a browser.
 *   - Credentials live in private/, behind a deny-all .htaccess, created by
 *     hand and never committed (see cpanel/backup/README.md).
 *   - Daily cPanel cron, with retention counts.
 *
 * Addition for flax: the application markdown, generated cover-letter PDFs
 * and the memory stores only exist on cPanel (see cpanel/files.php) — this
 * script also rolls a dated zip of that private/ folder, with the same
 * retention policy as the spreadsheet backup.
 *
 * Setup: see cpanel/backup/README.md.
 */

// Only ever invoked by cron. A real HTTP request (someone guessing this URL
// in a browser) always has REQUEST_METHOD set; a cron/CLI invocation never
// does, regardless of which php binary flavour cPanel used to run it.
if (isset($_SERVER['REQUEST_METHOD'])) {
  http_response_code(403);
  exit("forbidden\n");
}

function base64url($data) {
  return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

/** Exchanges a service-account JWT assertion for a short-lived OAuth2 access token. Needs only openssl + curl — no Google client library. */
function getAccessToken($clientEmail, $privateKey, $scope) {
  $now = time();
  $segments = array(
    base64url(json_encode(array('alg' => 'RS256', 'typ' => 'JWT'))),
    base64url(json_encode(array(
      'iss' => $clientEmail,
      'scope' => $scope,
      'aud' => 'https://oauth2.googleapis.com/token',
      'iat' => $now,
      'exp' => $now + 3600,
    ))),
  );
  $signingInput = implode('.', $segments);
  $signature = '';
  if (!openssl_sign($signingInput, $signature, $privateKey, 'sha256WithRSAEncryption')) {
    throw new Exception('failed to sign the backup JWT — check service_account.private_key in the config');
  }
  $segments[] = base64url($signature);
  $jwt = implode('.', $segments);

  $ch = curl_init('https://oauth2.googleapis.com/token');
  curl_setopt_array($ch, array(
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => http_build_query(array(
      'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      'assertion' => $jwt,
    )),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 30,
  ));
  $response = curl_exec($ch);
  $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  $curlError = curl_error($ch);
  curl_close($ch);
  if ($response === false) throw new Exception('token request failed: ' . $curlError);
  $data = json_decode($response, true);
  if ($status !== 200 || !isset($data['access_token'])) {
    throw new Exception('token exchange failed (HTTP ' . $status . '): ' . substr((string) $response, 0, 500));
  }
  return $data['access_token'];
}

/** One Drive API call exports the whole spreadsheet — every tab — as a single .xlsx. */
function downloadSpreadsheet($spreadsheetId, $accessToken) {
  $url = 'https://www.googleapis.com/drive/v3/files/' . rawurlencode($spreadsheetId)
    . '/export?mimeType=' . rawurlencode('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  $ch = curl_init($url);
  curl_setopt_array($ch, array(
    CURLOPT_HTTPHEADER => array('Authorization: Bearer ' . $accessToken),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 60,
  ));
  $body = curl_exec($ch);
  $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  $curlError = curl_error($ch);
  curl_close($ch);
  if ($body === false) throw new Exception('spreadsheet export request failed: ' . $curlError);
  if ($status !== 200) throw new Exception('spreadsheet export failed (HTTP ' . $status . '): ' . substr((string) $body, 0, 500));
  return $body;
}

/** Zips every file under $sourceDir (recursively) into $zipPath. Returns false if $sourceDir doesn't exist yet rather than failing the whole run. */
function zipDirectory($sourceDir, $zipPath) {
  if (!is_dir($sourceDir)) return false;
  $zip = new ZipArchive();
  if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    throw new Exception('could not create zip at ' . $zipPath);
  }
  $iterator = new RecursiveIteratorIterator(
    new RecursiveDirectoryIterator($sourceDir, FilesystemIterator::SKIP_DOTS),
  );
  $baseLen = strlen($sourceDir) + 1;
  $count = 0;
  foreach ($iterator as $file) {
    if (!$file->isFile() || $file->getFilename() === '.htaccess') continue;
    $zip->addFile($file->getPathname(), substr($file->getPathname(), $baseLen));
    $count++;
  }
  $zip->close();
  if ($count === 0) @unlink($zipPath); // nothing to keep — files.php hasn't written anything yet
  return $count > 0;
}

/** Keeps the newest $keep files matching $pattern in $dir, deletes the rest. Filenames embed an ISO date, so natural sort is chronological. */
function pruneOldBackups($dir, $pattern, $keep) {
  $files = glob($dir . '/' . $pattern);
  if ($files === false) return;
  natsort($files);
  $excess = count($files) - $keep;
  for ($i = 0; $i < $excess; $i++) {
    @unlink($files[$i]);
  }
}

$configPath = __DIR__ . '/private/flax-backup-config.php';
if (!is_file($configPath)) {
  fwrite(STDERR, "missing config: $configPath — see cpanel/backup/README.md\n");
  exit(1);
}
$config = require $configPath;

$retention = isset($config['retention']) ? (int) $config['retention'] : 30;
$spreadsheetId = $config['spreadsheet_id'];
$clientEmail = $config['service_account']['client_email'];
$privateKey = $config['service_account']['private_key'];

$sheetDir = __DIR__ . '/private/backups/sheet';
$filesDir = __DIR__ . '/private/backups/files';
foreach (array($sheetDir, $filesDir) as $dir) {
  if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
    fwrite(STDERR, "could not create $dir\n");
    exit(1);
  }
}

$date = date('Y-m-d');
$failed = false;

try {
  $token = getAccessToken($clientEmail, $privateKey, 'https://www.googleapis.com/auth/drive.readonly');
  $xlsx = downloadSpreadsheet($spreadsheetId, $token);
  $sheetPath = $sheetDir . '/backup-' . $date . '.xlsx';
  if (file_put_contents($sheetPath, $xlsx) === false) throw new Exception('failed to write ' . $sheetPath);
  echo "sheet backup written: $sheetPath (" . strlen($xlsx) . " bytes)\n";
} catch (Exception $e) {
  $failed = true;
  fwrite(STDERR, 'sheet backup failed: ' . $e->getMessage() . "\n");
}

try {
  $filesZipPath = $filesDir . '/backup-files-' . $date . '.zip';
  if (zipDirectory(__DIR__ . '/../private', $filesZipPath)) {
    echo "files backup written: $filesZipPath\n";
  } else {
    echo "nothing under cpanel/private/ to back up yet\n";
  }
} catch (Exception $e) {
  $failed = true;
  fwrite(STDERR, 'files backup failed: ' . $e->getMessage() . "\n");
}

pruneOldBackups($sheetDir, 'backup-*.xlsx', $retention);
pruneOldBackups($filesDir, 'backup-files-*.zip', $retention);

echo "done.\n";
exit($failed ? 1 : 0);
