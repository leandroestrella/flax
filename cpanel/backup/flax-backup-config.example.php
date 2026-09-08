<?php
/**
 * Template for cpanel/backup/private/flax-backup-config.php — see
 * cpanel/backup/README.md for how to fill this in and where it goes.
 *
 * Copy this file to cpanel/backup/private/flax-backup-config.php (NOT here —
 * one level down, into private/, where the deny-all .htaccess protects it)
 * and replace every placeholder below. That copy is git-ignored
 * (flax-backup-config*.php) and must never be committed.
 */
return array(
  // The spreadsheet's id — the long id segment in its URL, between
  // /d/ and /edit.
  'spreadsheet_id' => 'YOUR_SPREADSHEET_ID',

  // From the JSON key Google generates when you create the service account
  // and download a key for it (see the README) — copy these two fields
  // verbatim, private_key newlines and all.
  'service_account' => array(
    'client_email' => 'flax-backup@your-project.iam.gserviceaccount.com',
    'private_key' => "-----BEGIN PRIVATE KEY-----\nYOUR_KEY_HERE\n-----END PRIVATE KEY-----\n",
  ),

  // How many daily backups to keep, for the sheet export and the files zip
  // each. Older ones are pruned on every run.
  'retention' => 30,
);
