<img src="assets/flax.gif" alt="mascotte di flax" width=15%>

🇬🇧 [English](README.md) · 🇮🇹 Italiano · 🇪🇸 [Español](README.es.md)

# flax

un tracciatore privato di candidature e assistente di stesura, nato da un foglio google.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) è la responsabile delle risorse umane della sede centrale della [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin) nella serie tv [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax è anche [la pianta](https://it.wikipedia.org/wiki/Lino) da cui si ricava il lino: fibra grezza in entrata, tessuto finito in uscita. più o meno quello che questa app fa a un annuncio di lavoro: entra una jd, escono una candidatura tracciata, un modulo compilato e una lettera di presentazione.

vedi [docs/setup-checklist.md](docs/setup-checklist.md) per la configurazione iniziale necessaria (un foglio google, un client oauth, l'archiviazione file su cpanel) — tutto il resto qui sotto funziona senza alcuna configurazione, contro dati fittizi in memoria.

## cosa fa

- **traccia ogni candidatura** attraverso un flusso di stati (bozza → inviata → selezione → colloqui → finale/offerta, oppure rifiutata/ritirata/senza risposta), con ricerca, filtri e promemoria di follow-up/assenza di risposta basati su quanto tempo uno stato è rimasto fermo.
- **dal link di un annuncio a una candidatura completa** — il flusso guidato recupera l'annuncio (con lettori dedicati per bamboohr, greenhouse, lever, ashby e linkedin, e l'incolla come riserva), compila i dettagli e segnala dove le fonti non concordano, legge le domande del modulo dal testo o da screenshot e risponde dal tuo profilo, dalla banca domande o con l'ai, scrive la lettera e registra se hai inviato la candidatura. una bozza riprende dal passaggio in cui l'hai lasciata.
- **registra colloqui e domande di selezione** per candidatura: round, contatti, esiti, e le domande poste da un modulo (con le risposte date), tutto nella pagina della candidatura.
- **genera bozze di risposte e lettere di presentazione** a partire dal tuo profilo, dalle tue prove (evidence) e dalla tua voce, riusando le risposte passate tramite una banca domande con corrispondenza approssimata, così la stessa domanda non viene mai risposta da zero due volte. funziona anche senza alcun account ai (copia un prompt nell'assistente che già usi e incolla indietro la risposta), oppure automaticamente tramite una chiave gratuita di google ai studio o una chiave a pagamento anthropic.
- **genera una lettera di presentazione** per ogni coppia (candidatura, lingua), corpo redatto allo stesso modo, testo standard assemblato da un modello modificabile per lingua, esportabile in pdf.
- **vedi la forma della tua ricerca** in una pagina statistiche (funnel, tasso di risposta, tempo per fase) e un registro attività continuo di ogni creazione, cambio di stato ed eliminazione.
- **provalo senza account** — esci e l'app funziona comunque, mostrando dati di esempio inventati invece di una porta chiusa.
- **funziona su telefono** — la stessa app, non una vista mobile separata.

## come funziona

un foglio google privato è l'indice (candidature, colloqui, un registro attività). una web app statica lo legge e lo scrive dopo l'accesso con google; ogni scrittura viene verificata lato server da un'api google apps script rispetto a una allowlist prima di toccare il foglio. i documenti generati (markdown, pdf delle lettere, archivi di memoria — il tuo profilo, le tue prove, la tua voce e i cv) vivono su cpanel, raggiunti allo stesso modo — mai chiamati direttamente dal browser. la stesura ai è facoltativa e indipendente dal provider: nessuna chiave (copia-il-prompt), una chiave gratuita di google ai studio, oppure una chiave a pagamento anthropic.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[browser, accesso google] -->|POST, corpo JSON text/plain| GAS[web app apps script]
    GAS -->|verifica id token + allowlist| GAS
    GAS --> SHEET[(google sheets: candidature, colloqui, attività)]
    GAS -->|segreto condiviso| PHP[php su cpanel]
    PHP --> FILES[(markdown, pdf, archivi di memoria)]
    GAS -->|generazione, facoltativa| AI[gemini o anthropic]
```

## stack tecnologico

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — frontend statico
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — stile e componenti
- [react-i18next](https://react.i18next.com/) — internazionalizzazione (english / italiano / español)
- [google apps script](https://developers.google.com/apps-script) + [clasp](https://github.com/google/clasp) — api di backend legata al foglio
- [google identity services](https://developers.google.com/identity) — accesso
- [google sheets](https://www.google.com/sheets/about/) — l'indice
- [google ai studio (gemini)](https://aistudio.google.com/) / [anthropic](https://www.anthropic.com/) — stesura ai facoltativa, uno dei due o nessuno
- [@react-pdf/renderer](https://react-pdf.org/) — pdf delle lettere, lato client
- [react-markdown](https://github.com/remarkjs/react-markdown) + [mermaid](https://mermaid.js.org/) — questo readme, mostrato come pagina "about" dell'app
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — deploy su cpanel al push su `master`
- php — endpoint cpanel per l'archiviazione dei file (markdown, pdf, archivi di memoria)

## struttura del repository

```
web/          la spa (vite + react)
apps-script/  l'api di backend (sincronizzata con clasp)
cpanel/       endpoint php: archiviazione markdown/pdf/memoria
docs/         guide per chi mantiene il progetto
assets/       materiale grafico
```

## guide per chi mantiene il progetto

- [checklist di configurazione](docs/setup-checklist.md) — i passaggi manuali una tantum (foglio google, client oauth, cpanel)
- [configurazione dell'accesso](docs/auth-setup.md) — accesso google e allowlist `Users`, in dettaglio
- [configurazione del foglio](docs/sheet-setup.md) — gli schemi delle colonne di `Applications` / `Interviews` / `Activity`
- [generazione ai](docs/ai-generation.md) — i tre modi per generare risposte/lettere, e come sceglierne uno
- [archivi di memoria](docs/memory-stores.md) — profilo, prove, voce e cv da cui il generatore attinge
- [markdown della candidatura](docs/application-markdown.md) — il file di registro per candidatura archiviato su cpanel
- [deploy](docs/deployment.md) — la pipeline di deploy ftp
- [aggiornare la mascotte](docs/updating-the-mascot.md)

## sviluppo

il lavoro avviene sul branch `develop`; il merge su `master` avvia la build e il deploy ftp su cpanel (il backend apps script si distribuisce separatamente — vedi [generazione ai](docs/ai-generation.md#deploying)).

```bash
cd web
npm install
npm run dev     # gira su dati fittizi finché non imposti VITE_API_URL — nessun backend necessario
npm run build   # controllo dei tipi + build di produzione
npm test        # vitest
```

senza `VITE_API_URL` impostata, la spa gira interamente su dati fittizi in
memoria (aziende e ruoli inventati, mai dati reali di candidature) — l'intera
interfaccia funziona senza account google e senza backend. gli stessi dati
fittizi alimentano la demo mostrata a chi visita senza aver effettuato
l'accesso, su un deploy reale.

il backend apps script ha una propria suite di test node:

```bash
cd apps-script
npm install
npm test
```

## licenza

[mit](LICENSE)
