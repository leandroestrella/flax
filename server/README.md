# flax's backend

a [cloudflare worker](https://developers.cloudflare.com/workers/) with a d1 (sqlite) database, built on [pomuku](https://github.com/leandroestrella/pomuku)'s server package. the app reads and writes only this database, so it answers in a fraction of a second; the applications spreadsheet stays a complete, editable copy, kept in sync in both directions.

```
src/schema.ts            the data model: every tab of the sheet as a table, Users as the allowlist
src/shapes.ts            rows turned into what the web app reads
src/worker.ts            the app: pomuku's routes plus flax's own
src/activity.ts          the changelog, read from the history log
src/files.ts             the way to the files kept on the app's own host
src/drafting.ts          the prompt, and the ai models
src/postings.ts          reading a job posting from its link
src/testing.ts           the backend as tests run it; the web app's tests use it too
migrations/              the database's tables, generated from the schema
scripts/move-sheet.ts    gets a spreadsheet from before this backend ready for the sync
scripts/move-history.ts  carries its changelog over
```

## what it answers

everything is under `/api/v1`, as json shaped `{ ok: true, … }` or `{ ok: false, error }`, with real http status codes. nothing about anyone's applications is public: apart from the first three routes and the sync, every one needs someone from the `Users` tab.

| route | who | what |
| --- | --- | --- |
| `GET /health` | anyone | name and version; doesn't touch the database |
| `POST /session` | anyone | trades a google id token for a session |
| `POST /sync/visit` | anyone | looks at the sheet if the last look is a few minutes old |
| `GET /applications`, `/interviews` | signed in | every row |
| `POST /tracker`, `PATCH /tracker/:id` | signed in | adds or changes an application, dating its start and its end |
| `DELETE /applications/:id` | signed in | deletes one |
| `POST /interviews`, `PATCH` and `DELETE /interviews/:id` | signed in | an interview |
| `GET /activity` | signed in | what was added, deleted or changed status, newest first |
| `GET /history` | signed in | every change of every field |
| `POST /files/read`, `/files/write`, `/files/delete` | signed in | a file on the app's own host, in base64 |
| `POST /drafting/prompt`, `/drafting/answers`, `/drafting/complete` | signed in | [drafting](../docs/ai-generation.md) |
| `POST /postings` | signed in | reads job postings from their links |
| `POST /sync` | the sync secret | the sheet's "Sync now" |

file paths and links travel in a request's body, never in its address: they name companies, and addresses end up in logs. a save says which version of the row it was made from (`rev`); if the row changed since, it's refused with a `409` and the row as it stands.

## deploy your own

you need a cloudflare account (the free plan is enough) and node 22.

```bash
cd server && npm install
cp wrangler.jsonc wrangler.local.jsonc      # your instance's settings; gitignored
npx wrangler login
npx wrangler d1 create flax                 # prints a database_id
```

fill in `wrangler.local.jsonc`; each value is explained there. then:

```bash
npm run migrate     # creates the database's tables
npm run deploy      # prints the worker's address: the web app's VITE_API_URL
```

to keep development away from the real applications, run a second instance against another spreadsheet: another settings file (say `wrangler.dev.local.jsonc`, also gitignored) with its own worker name, database and `SHEET_ID`, and `FILES_FOLDER` set to `dev`. pass it to wrangler with `-c`.

### connecting the sheet

1. **a service account.** in google cloud, a project with the **google sheets api** and the **google drive api** enabled, and a service account with a json key. share the spreadsheet with its email as an **editor**.
2. **the tabs**, as [sheet setup](../docs/sheet-setup.md) describes them. a spreadsheet from before this backend is checked, and given the columns it lacks, by:

   ```bash
   node scripts/move-sheet.ts --sheet <id> --key <service-account.json> --save ../.temp/tabs            # lists what it would do
   node scripts/move-sheet.ts --sheet <id> --key <service-account.json> --save ../.temp/tabs --apply    # does it
   ```

   it only adds headers at the right of a tab; `--save` keeps a copy of every tab as it was.
3. **the worker's secrets**, each asked for when the command runs:

   ```bash
   npx wrangler secret put GOOGLE_SERVICE_ACCOUNT -c wrangler.local.jsonc   # the key file's whole json, on one line
   npx wrangler secret put SYNC_SECRET -c wrangler.local.jsonc              # a long random text
   npx wrangler secret put FILES_SECRET -c wrangler.local.jsonc             # the file host's, see ../cpanel/README.md
   ```

   optional: `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` for [automatic drafting](../docs/ai-generation.md).
4. **the sheet's script.** [`../sheet-script`](../sheet-script/Code.js) adds a **Sync** menu. paste both files into the sheet's own project (extensions → apps script), or push them with [clasp](https://github.com/google/clasp), then set two script properties (project settings → script properties): `SYNC_URL` (`https://<the worker's address>/api/v1/sync`) and `SYNC_SECRET` (the same text as the worker's). reload the sheet; the first use asks for permission.
5. **sync → sync now.** the first time, this brings the whole sheet into the database.
6. **the old changelog**, only for a spreadsheet from before this backend:

   ```bash
   node scripts/move-history.ts --sheet <id> --key <service-account.json> --out ../.temp/history.sql
   npx wrangler d1 execute DB --remote -c wrangler.local.jsonc --file ../.temp/history.sql
   ```

from then on a save in the app reaches the sheet a few seconds later, and an edit in the sheet reaches the app on the next "Sync now" or when someone next opens the app. a value the app can't take is listed on a `Validation` tab until it's fixed.

## commands

```bash
npm run dev          # the worker on localhost:8787, with a local database (run `npm run migrate:local` first)
npm test             # the whole backend on a local d1, against a spreadsheet kept in memory
npm run typecheck
npm run migrations   # after changing src/schema.ts: writes the next migration file
npm run migrate      # applies migrations to the deployed database
npm run deploy
```
