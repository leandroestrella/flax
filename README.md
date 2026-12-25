<img src="assets/flax.gif" alt="flax mascot" width=15%>

🇬🇧 English · 🇮🇹 [Italiano](README.it.md) · 🇪🇸 [Español](README.es.md)

# flax

a private job application tracker and drafting assistant, spun from a google sheet.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) is the hr rep at [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin)'s corporate office in the tv show [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax is also [the plant](https://en.wikipedia.org/wiki/Flax) that gets retted, spun and woven into linen — raw fibre in, finished cloth out. which is roughly what this app does to a job description: in goes a jd, out comes a tracked application, a filled-in form, and a cover letter.

see [docs/setup-checklist.md](docs/setup-checklist.md) for the one-time setup this needs (a google sheet, an oauth client, cpanel file storage) — everything else below works with no setup at all, against in-memory fixtures.

## what it does

- **track every application** through a status flow (draft → applied → screening → interviewing → final/offer, or rejected/withdrawn/ghosted), with search, filters, and follow-up/ghosting nudges based on how long a status has sat without movement.
- **go from a job posting link to a finished application** — the guided flow fetches the posting (with dedicated readers for bamboohr, greenhouse, lever, ashby and linkedin, and pasting as a fallback), fills in the details and flags where sources disagree, reads the application form's questions from its text or screenshots and answers them from your profile, question bank or ai, drafts the letter, and records whether you applied. a draft reopens at the step where you left it.
- **log interviews and screening q&a** per application: rounds, contacts, outcomes, and the questions a form asked (and the answers you gave), all on the application's own page.
- **draft answers and cover letters** against your own profile, evidence (proof points) and voice, reusing past answers via a fuzzy-matched question bank so the same question never gets answered from scratch twice. works with no ai account at all (copy a prompt into whatever assistant you already pay for and paste the reply back), or automatically via a free-tier google ai studio key or a paid anthropic key.
- **generate a cover letter** per (application, language), body drafted the same way, boilerplate assembled from an editable per-language template, exportable as pdf.
- **see the shape of your search** on a stats page (funnel, response rate, time-in-stage) and a running activity changelog of every creation, status change and deletion.
- **try it with no account** — sign out and the app still works, showing made-up sample data instead of a locked door.
- **works on a phone** — the same app, not a separate mobile view.

## how it works

a private google sheet stays the copy you own and can edit (applications, interviews). the app itself works on a database kept in sync with it in both directions, so it answers at once: a static web app talks to a small backend, built on [pomuku](https://pomuku.leandroestrella.com/), which lets in only the google accounts on the sheet's `Users` tab and logs every change. generated documents (markdown, cover-letter pdfs, memory stores — your profile, evidence, voice and cvs) live on cpanel, reached through the same backend — never called directly from the browser. ai drafting is optional and provider-agnostic: no key at all (copy-the-prompt), a free google ai studio key, or a paid anthropic key.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser, google sign-in] -->|rest api| API[cloudflare worker]
    API -->|session + allowlist| DB[(d1 database)]
    DB <-->|synced both ways| SHEET[(google sheets: applications, interviews)]
    API -->|shared secret| PHP[cpanel php]
    PHP --> FILES[(markdown, pdfs, memory stores)]
    API -->|drafting, optional| AI[gemini / anthropic]
```

## tech stack

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — static frontend
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — styling and components
- [react-i18next](https://react.i18next.com/) — internationalization (english / italiano / español)
- [pomuku](https://github.com/leandroestrella/pomuku) — the parts shared with its sibling apps: sign-in, data client, page shell and components, and the backend's core
- [cloudflare workers](https://developers.cloudflare.com/workers/) + [d1](https://developers.cloudflare.com/d1/) — backend api and database
- [google identity services](https://developers.google.com/identity) — sign-in
- [google sheets](https://www.google.com/sheets/about/) — the copy of the data you own, synced both ways
- [google ai studio (gemini)](https://aistudio.google.com/) / [anthropic](https://www.anthropic.com/) — optional ai drafting, either one or neither
- [@react-pdf/renderer](https://react-pdf.org/) — cover-letter pdfs, client side
- [react-markdown](https://github.com/remarkjs/react-markdown) + [mermaid](https://mermaid.js.org/) — this readme, rendered as the app's own about page
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — deploys to cpanel on push to `master`
- php — cpanel endpoints for file storage (markdown, pdfs, memory stores)

## repository layout

```
web/          the spa (vite + react)
server/       the backend api and its database (cloudflare worker + d1)
sheet-script/ the spreadsheet's "Sync now" menu
cpanel/       php endpoints: markdown/pdf/memory storage
docs/         maintainer guides
assets/       brand art
```

## maintainer guides

- [setup checklist](docs/setup-checklist.md) — the one-time, human-only steps (google sheet, oauth client, cpanel)
- [backend](server/README.md) — what it answers, deploying your own, connecting the sheet
- [auth setup](docs/auth-setup.md) — google sign-in + the `Users` allowlist, in detail
- [sheet setup](docs/sheet-setup.md) — the `Applications` / `Interviews` / `Users` column schemas
- [ai generation](docs/ai-generation.md) — the three ways to draft answers/cover letters, and how to pick one
- [memory stores](docs/memory-stores.md) — profile, evidence, voice and cv content the generator draws on
- [application markdown](docs/application-markdown.md) — the per-application record file cpanel stores
- [deployment](docs/deployment.md) — the ftp deploy pipeline
- [updating the mascot](docs/updating-the-mascot.md)

## development

work happens on the `develop` branch; merging to `master` triggers the build and ftp deploy to cpanel (the backend deploys separately — see [its readme](server/README.md)).

```bash
(cd server && npm install)   # the web app shares code with the backend
cd web
npm install
npm run dev     # runs on mock fixtures until VITE_API_URL is set — no backend needed
npm run build   # typecheck + production build
npm test        # vitest
```

with no `VITE_API_URL` set, the spa runs entirely on in-memory fixtures (made-up
companies and roles, never real application data) — the whole ui works with no
google account and no backend. the same fixtures back the signed-out demo a
real deployment shows to a visitor who hasn't signed in.

the backend has its own tests, which run the whole of it on a local database:

```bash
cd server
npm install
npm test
```

## license

[mit](LICENSE)
