# setup checklist

The one-time steps that need your own accounts, in order, each with the guide
that explains it. Without any of them `npm run dev` works on invented data.

## the sheet and the backend

- [ ] A private Google Sheet with the tabs of [sheet-setup.md](sheet-setup.md).
      It never needs to be link-shared.
- [ ] A Google Cloud project with the Sheets and Drive APIs enabled, a service
      account with a JSON key, and the sheet shared with it as an editor
      ([server/README.md](../server/README.md#connecting-the-sheet)).
- [ ] A Google OAuth client ID ([auth-setup.md](auth-setup.md)).
- [ ] The backend deployed, with its settings and secrets
      ([server/README.md](../server/README.md#deploy-your-own)).
- [ ] The sheet's Sync menu, and the first "Sync now".
- [ ] `web/.env.local`, from `web/.env.example`.

## the web app

- [ ] A subdomain on cPanel, and the repo secrets of
      [deployment.md](deployment.md).

## file storage

- [ ] `files.php`, the `private/` folder and their secret on the host, and the
      same secret in the backend ([cpanel/README.md](../cpanel/README.md)).

## your own content

None of it can be filled in for you. Signed in, open **settings**:

- [ ] **profile** — contact block, citizenships, work rights, notice period,
      education, certifications, language levels, salary ranges, links.
- [ ] **evidence** — your real proof points (one-liner, paragraph, metrics,
      tags), with approved italian/spanish phrasing where you have it.
- [ ] **voice** — your tone and style rules, used word for word.
- [ ] **cvs** — plain text of each CV; formatting doesn't matter.

See [memory-stores.md](memory-stores.md) for what each holds.

## optional

- [ ] An AI key for automatic drafting ([ai-generation.md](ai-generation.md)).
      Copying the prompt into an assistant you already have needs none.
- [ ] The daily backup ([cpanel/backup/README.md](../cpanel/backup/README.md)).
