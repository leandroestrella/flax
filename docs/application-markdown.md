# application markdown

Every application has one markdown file on cPanel, at `md_path`
(`applications/<id>.md`). It's a rendered view of the record — company
heading, role subheading, status and tags, the primary/secondary URLs, the
applied date, the CV variant used, then the interview list
(`web/src/lib/applicationMarkdown.ts`'s `buildApplicationMarkdown`) — same
skeleton the 331 applications migrated from the old tracking doc already
use (see `wip/migrate.mjs` and the real files, uploaded to cPanel on
2026-09-04).

## when it's written

Once, automatically, when the application is created (`addApplication` in
`web/src/api/client.ts`) — the id is known by then, so the file and the row
land together. **Nothing else ever rewrites it automatically.** The 331
migrated files carry real cover letters and interview notes in free text
that don't exist anywhere in structured form; auto-regenerating on every
field edit would silently replace that the first time someone changed a
status.

Instead, `ApplicationDetailPage` offers an explicit **generate / regenerate**
button. It always rebuilds from the application's *current* structured
fields plus its interviews — never additive, never preserving old free
text — so it's confirmed before running whenever there's existing content to
lose.

## what's deliberately missing

The format described for this file also includes the screening questions
asked and the answers given. There's no per-application Q&A storage yet —
`GeneratePage.tsx` isn't linked to an application at all, and persisting
that link is a separate, not-yet-built piece of work. Rather than render an
empty "Questions" heading, the builder omits the section entirely until
that data exists to extend it with.

## reading it

The detail page fetches the file's content and copy/download it, same as
any other private file on cPanel (see [memory-stores.md](memory-stores.md)
for the read/write path through `apps-script/Code.js` and
`cpanel/files.php` — nothing here is a new backend action, `writeFile_` /
`readFile_` are already path-agnostic).
