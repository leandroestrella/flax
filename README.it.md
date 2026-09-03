<img src="assets/flax.png" alt="mascotte di flax" width=15%>

🇬🇧 [English](README.md) · 🇮🇹 Italiano · 🇪🇸 [Español](README.es.md)

# flax

un tracciatore privato di candidature e assistente di stesura, nato da un foglio google.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) è la responsabile delle risorse umane della sede centrale della [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin) nella serie tv [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax è anche [la pianta](https://it.wikipedia.org/wiki/Lino) da cui si ricava il lino: fibra grezza in entrata, tessuto finito in uscita. più o meno quello che questa app fa a un annuncio di lavoro: entra una jd, escono una candidatura tracciata, un modulo compilato e una lettera di presentazione.

> 🚧 primi giorni — autenticazione, schema del foglio e api crud sono pronti; la vista elenco e il resto devono ancora arrivare. vedi [docs/setup-checklist.md](docs/setup-checklist.md) per la configurazione iniziale necessaria. questo readme crescerà insieme all'app.

## come funziona

un foglio google privato è l'indice (candidature, colloqui). una web app statica lo legge e lo scrive dopo l'accesso con google; ogni scrittura viene verificata lato server da un'api google apps script rispetto a una allowlist prima di toccare il foglio. i documenti generati (markdown, pdf delle lettere, archivi di memoria) vivono su cpanel, raggiunti allo stesso modo — mai chiamati direttamente dal browser.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser, accesso google] -->|POST, corpo JSON text/plain| GAS[web app apps script]
    GAS -->|verifica id token + allowlist| GAS
    GAS --> SHEET[(google sheets: candidature, colloqui)]
    GAS -->|segreto condiviso| PHP[php su cpanel]
    PHP --> FILES[(markdown, pdf, archivi di memoria)]
    GAS -->|generazione| AI[anthropic api]
```

## stack tecnologico

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — frontend statico
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — stile e componenti
- [react-i18next](https://react.i18next.com/) — internazionalizzazione (english / italiano / español)
- [google apps script](https://developers.google.com/apps-script) + [clasp](https://github.com/google/clasp) — api di backend legata al foglio
- [google identity services](https://developers.google.com/identity) — accesso
- [google sheets](https://www.google.com/sheets/about/) — l'indice
- [@react-pdf/renderer](https://react-pdf.org/) — pdf delle lettere, lato client
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — deploy su cpanel al push su `master`
- php — endpoint cpanel per l'archiviazione dei file (markdown, pdf, archivi di memoria)

## struttura del repository

```
web/          la spa (vite + react)
apps-script/  l'api di backend (sincronizzata con clasp)
cpanel/       endpoint php: archiviazione markdown/pdf/memoria
docs/         guide per chi mantiene il progetto, scritte man mano
assets/       materiale grafico
```

## guide per chi mantiene il progetto

- [checklist di configurazione](docs/setup-checklist.md) — i passaggi manuali una tantum (foglio google, client oauth, cpanel), raggruppati per attività
- [configurazione dell'accesso](docs/auth-setup.md) — accesso google e allowlist `Users`, in dettaglio
- [configurazione del foglio](docs/sheet-setup.md) — lo schema delle colonne di `Applications` / `Interviews`
- [deploy](docs/deployment.md) — la pipeline di deploy ftp

## sviluppo

il lavoro avviene sul branch `develop`; il merge su `master` avvia la build e il deploy ftp su cpanel.

```bash
cd web
npm install
npm run dev     # gira su dati fittizi finché non imposti VITE_API_URL — nessun backend necessario
npm run build   # controllo dei tipi + build di produzione
```

senza `VITE_API_URL` impostata, la spa gira interamente su dati fittizi in
memoria (aziende e ruoli inventati, mai dati reali di candidature) — l'intera
interfaccia funziona senza account google e senza backend.

## licenza

[mit](LICENSE)
