<img src="assets/flax.gif" alt="flax mascot" width=15%>

🇬🇧 English · 🇮🇹 [Italiano](README.it.md) · 🇪🇸 [Español](README.es.md)

# flax

a private job application tracker and drafting assistant, spun from a google sheet.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) is the hr rep at [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin)'s corporate office in the tv show [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax is also [the plant](https://en.wikipedia.org/wiki/Flax) that gets retted, spun and woven into linen — raw fibre in, finished cloth out. which is roughly what this app does to a job description: in goes a jd, out comes a tracked application, a filled-in form, and a cover letter.

> 🚧 early days — auth, the sheets schema and the crud api are in; the list view and everything after are still ahead. see [docs/setup-checklist.md](docs/setup-checklist.md) for the one-time setup this needs. this readme will grow with the app.

## how it works

a private google sheet is the index (applications, interviews). a static web app reads and writes it after signing in with google; every write is verified server-side by a google apps script api against an allowlist before it touches the sheet. generated documents (markdown, cover-letter pdfs, memory stores) live on cpanel, reached the same way — never called directly from the browser.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser, google sign-in] -->|POST, text/plain JSON body| GAS[apps script web app]
    GAS -->|verifies id token + allowlist| GAS
    GAS --> SHEET[(google sheets: applications, interviews)]
    GAS -->|shared secret| PHP[cpanel php]
    PHP --> FILES[(markdown, pdfs, memory stores)]
    GAS -->|generation| AI[anthropic api]
```

## tech stack

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — static frontend
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — styling and components
- [react-i18next](https://react.i18next.com/) — internationalization (english / italiano / español)
- [google apps script](https://developers.google.com/apps-script) + [clasp](https://github.com/google/clasp) — backend api bound to the sheet
- [google identity services](https://developers.google.com/identity) — sign-in
- [google sheets](https://www.google.com/sheets/about/) — the index
- [@react-pdf/renderer](https://react-pdf.org/) — cover-letter pdfs, client side
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — deploys to cpanel on push to `master`
- php — cpanel endpoints for file storage (markdown, pdfs, memory stores)

## repository layout

```
web/          the spa (vite + react)
apps-script/  the backend api (synced with clasp)
cpanel/       php endpoints: markdown/pdf/memory storage
docs/         maintainer guides, written as each piece lands
assets/       brand art
```

## maintainer guides

- [setup checklist](docs/setup-checklist.md) — the one-time, human-only steps (google sheet, oauth client, cpanel), grouped by which task unlocked them
- [auth setup](docs/auth-setup.md) — google sign-in + the `Users` allowlist, in detail
- [sheet setup](docs/sheet-setup.md) — the `Applications` / `Interviews` column schema
- [deployment](docs/deployment.md) — the ftp deploy pipeline

## development

work happens on the `develop` branch; merging to `master` triggers the build and ftp deploy to cpanel.

```bash
cd web
npm install
npm run dev     # runs on mock fixtures until VITE_API_URL is set — no backend needed
npm run build   # typecheck + production build
```

with no `VITE_API_URL` set, the spa runs entirely on in-memory fixtures (made-up
companies and roles, never real application data) — the whole ui works with no
google account and no backend.

## license

[mit](LICENSE)
