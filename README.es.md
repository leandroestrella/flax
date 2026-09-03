<img src="assets/flax.png" alt="mascota de flax" width=15%>

🇬🇧 [English](README.md) · 🇮🇹 [Italiano](README.it.md) · 🇪🇸 Español

# flax

un rastreador privado de candidaturas y asistente de redacción, nacido de una hoja de google.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) es la responsable de recursos humanos de la sede central de [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin) en la serie [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax es también [la planta](https://es.wikipedia.org/wiki/Linum_usitatissimum) con la que se hace el lino: entra fibra en bruto, sale tela terminada. más o menos lo que esta app hace con una oferta de trabajo: entra una jd, salen una candidatura rastreada, un formulario relleno y una carta de presentación.

> 🚧 primeros días — la autenticación, el esquema de la hoja y la api crud ya están listos; la vista de lista y el resto siguen pendientes. ver [docs/setup-checklist.md](docs/setup-checklist.md) para la configuración inicial necesaria. este readme crecerá junto con la app.

## cómo funciona

una hoja de google privada es el índice (candidaturas, entrevistas). una web app estática la lee y la escribe tras iniciar sesión con google; cada escritura se verifica en el servidor mediante una api de google apps script contra una lista de acceso antes de tocar la hoja. los documentos generados (markdown, pdfs de cartas, almacenes de memoria) viven en cpanel, a los que se accede de la misma forma — nunca se llaman directamente desde el navegador.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[navegador, inicio de sesión google] -->|POST, cuerpo JSON text/plain| GAS[web app de apps script]
    GAS -->|verifica id token + lista de acceso| GAS
    GAS --> SHEET[(google sheets: candidaturas, entrevistas)]
    GAS -->|secreto compartido| PHP[php en cpanel]
    PHP --> FILES[(markdown, pdfs, almacenes de memoria)]
    GAS -->|generación| AI[anthropic api]
```

## stack tecnológico

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — frontend estático
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — estilos y componentes
- [react-i18next](https://react.i18next.com/) — internacionalización (english / italiano / español)
- [google apps script](https://developers.google.com/apps-script) + [clasp](https://github.com/google/clasp) — api de backend vinculada a la hoja
- [google identity services](https://developers.google.com/identity) — inicio de sesión
- [google sheets](https://www.google.com/sheets/about/) — el índice
- [@react-pdf/renderer](https://react-pdf.org/) — pdfs de cartas, del lado del cliente
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — despliega a cpanel al hacer push a `master`
- php — endpoints de cpanel para almacenamiento de archivos (markdown, pdfs, almacenes de memoria)

## estructura del repositorio

```
web/          la spa (vite + react)
apps-script/  la api de backend (sincronizada con clasp)
cpanel/       endpoints php: almacenamiento de markdown/pdf/memoria
docs/         guías de mantenimiento, escritas a medida que cada pieza llega
assets/       material gráfico
```

## guías de mantenimiento

- [checklist de configuración](docs/setup-checklist.md) — los pasos manuales únicos (hoja de google, cliente oauth, cpanel), agrupados por tarea
- [configuración del inicio de sesión](docs/auth-setup.md) — inicio de sesión con google y la lista de acceso `Users`, en detalle
- [configuración de la hoja](docs/sheet-setup.md) — el esquema de columnas de `Applications` / `Interviews`
- [despliegue](docs/deployment.md) — el pipeline de despliegue ftp

## desarrollo

el trabajo ocurre en la rama `develop`; el merge a `master` dispara la build y el despliegue ftp a cpanel.

```bash
cd web
npm install
npm run dev     # funciona con datos ficticios hasta que configures VITE_API_URL — sin backend necesario
npm run build   # verificación de tipos + build de producción
```

sin `VITE_API_URL` configurada, la spa funciona por completo con datos ficticios
en memoria (empresas y roles inventados, nunca datos reales de candidaturas) —
toda la interfaz funciona sin cuenta de google y sin backend.

## licencia

[mit](LICENSE)
