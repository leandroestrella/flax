<img src="assets/flax.gif" alt="mascota de flax" width=15%>

🇬🇧 [English](README.md) · 🇮🇹 [Italiano](README.it.md) · 🇪🇸 Español

# flax

un rastreador privado de candidaturas y asistente de redacción, nacido de una hoja de google.

[**holly flax**](https://en.wikipedia.org/wiki/Holly_Flax) es la responsable de recursos humanos de la sede central de [dunder mifflin](https://en.wikipedia.org/wiki/Dunder_Mifflin) en la serie [*the office*](<https://en.wikipedia.org/wiki/The_Office_(American_TV_series)>). flax es también [la planta](https://es.wikipedia.org/wiki/Linum_usitatissimum) con la que se hace el lino: entra fibra en bruto, sale tela terminada. más o menos lo que esta app hace con una oferta de trabajo: entra una jd, salen una candidatura rastreada, un formulario relleno y una carta de presentación.

ver [docs/setup-checklist.md](docs/setup-checklist.md) para la configuración inicial necesaria (una hoja de google, un cliente oauth, almacenamiento de archivos en cpanel) — todo lo demás funciona sin ninguna configuración, contra datos ficticios en memoria.

## qué hace

- **rastrea cada candidatura** a través de un flujo de estados (borrador → enviada → selección → entrevistas → final/oferta, o rechazada/retirada/sin respuesta), con búsqueda, filtros y avisos de seguimiento/falta de respuesta según cuánto tiempo lleva un estado sin moverse.
- **del enlace de una oferta a una postulación completa** — el flujo guiado recupera la oferta (con lectores dedicados para bamboohr, greenhouse, lever, ashby y linkedin, y pegar como alternativa), completa los datos y señala dónde las fuentes no coinciden, lee las preguntas del formulario desde su texto o capturas y las responde desde tu perfil, tu banco de preguntas o la ia, redacta la carta y registra si la enviaste. un borrador se retoma en el paso donde lo dejaste.
- **registra entrevistas y preguntas de selección** por candidatura: rondas, contactos, resultados, y las preguntas que hizo un formulario (con las respuestas que diste), todo en la página de la candidatura.
- **redacta respuestas y cartas de presentación** a partir de tu perfil, tus pruebas (evidence) y tu voz, reutilizando respuestas pasadas mediante un banco de preguntas con coincidencia aproximada, así la misma pregunta nunca se responde desde cero dos veces. funciona incluso sin ninguna cuenta de ia (copia un prompt en el asistente que ya uses y pega la respuesta de vuelta), o automáticamente mediante una clave gratuita de google ai studio o una clave paga de anthropic.
- **genera una carta de presentación** por cada par (candidatura, idioma), cuerpo redactado de la misma forma, texto estándar ensamblado a partir de una plantilla editable por idioma, exportable a pdf.
- **ve la forma de tu búsqueda** en una página de estadísticas (embudo, tasa de respuesta, tiempo por etapa) y un registro de actividad continuo de cada creación, cambio de estado y eliminación.
- **pruébalo sin cuenta** — cierra sesión y la app sigue funcionando, mostrando datos de ejemplo inventados en lugar de una puerta cerrada.
- **funciona en el teléfono** — la misma app, no una vista móvil aparte.

## cómo funciona

una hoja de google privada es el índice (candidaturas, entrevistas, un registro de actividad). una web app estática la lee y la escribe tras iniciar sesión con google; cada escritura se verifica en el servidor mediante una api de google apps script contra una lista de acceso antes de tocar la hoja. los documentos generados (markdown, pdfs de cartas, almacenes de memoria — tu perfil, tus pruebas, tu voz y tus cvs) viven en cpanel, a los que se accede de la misma forma — nunca se llaman directamente desde el navegador. la redacción con ia es opcional e independiente del proveedor: sin ninguna clave (copia-el-prompt), una clave gratuita de google ai studio, o una clave paga de anthropic.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[navegador, inicio de sesión google] -->|POST, cuerpo JSON text/plain| GAS[web app de apps script]
    GAS -->|verifica id token + lista de acceso| GAS
    GAS --> SHEET[(google sheets: candidaturas, entrevistas, actividad)]
    GAS -->|secreto compartido| PHP[php en cpanel]
    PHP --> FILES[(markdown, pdfs, almacenes de memoria)]
    GAS -->|generación, opcional| AI[gemini o anthropic]
```

## stack tecnológico

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — frontend estático
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — estilos y componentes
- [react-i18next](https://react.i18next.com/) — internacionalización (english / italiano / español)
- [google apps script](https://developers.google.com/apps-script) + [clasp](https://github.com/google/clasp) — api de backend vinculada a la hoja
- [google identity services](https://developers.google.com/identity) — inicio de sesión
- [google sheets](https://www.google.com/sheets/about/) — el índice
- [google ai studio (gemini)](https://aistudio.google.com/) / [anthropic](https://www.anthropic.com/) — redacción con ia opcional, uno de los dos o ninguno
- [@react-pdf/renderer](https://react-pdf.org/) — pdfs de cartas, del lado del cliente
- [react-markdown](https://github.com/remarkjs/react-markdown) + [mermaid](https://mermaid.js.org/) — este readme, mostrado como la página "about" de la app
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — despliega a cpanel al hacer push a `master`
- php — endpoints de cpanel para almacenamiento de archivos (markdown, pdfs, almacenes de memoria)

## estructura del repositorio

```
web/          la spa (vite + react)
apps-script/  la api de backend (sincronizada con clasp)
cpanel/       endpoints php: almacenamiento de markdown/pdf/memoria
docs/         guías de mantenimiento
assets/       material gráfico
```

## guías de mantenimiento

- [checklist de configuración](docs/setup-checklist.md) — los pasos manuales únicos (hoja de google, cliente oauth, cpanel)
- [configuración del inicio de sesión](docs/auth-setup.md) — inicio de sesión con google y la lista de acceso `Users`, en detalle
- [configuración de la hoja](docs/sheet-setup.md) — los esquemas de columnas de `Applications` / `Interviews` / `Activity`
- [generación con ia](docs/ai-generation.md) — las tres formas de redactar respuestas/cartas, y cómo elegir una
- [almacenes de memoria](docs/memory-stores.md) — perfil, pruebas, voz y cv de los que se nutre el generador
- [markdown de la candidatura](docs/application-markdown.md) — el archivo de registro por candidatura almacenado en cpanel
- [despliegue](docs/deployment.md) — el pipeline de despliegue ftp
- [actualizar la mascota](docs/updating-the-mascot.md)

## desarrollo

el trabajo ocurre en la rama `develop`; el merge a `master` dispara la build y el despliegue ftp a cpanel (el backend de apps script se despliega por separado — ver [generación con ia](docs/ai-generation.md#deploying)).

```bash
cd web
npm install
npm run dev     # funciona con datos ficticios hasta que configures VITE_API_URL — sin backend necesario
npm run build   # verificación de tipos + build de producción
npm test        # vitest
```

sin `VITE_API_URL` configurada, la spa funciona por completo con datos ficticios
en memoria (empresas y roles inventados, nunca datos reales de candidaturas) —
toda la interfaz funciona sin cuenta de google y sin backend. los mismos datos
ficticios alimentan la demo que se muestra a quien visita sin haber iniciado
sesión, en un despliegue real.

el backend de apps script tiene su propia suite de pruebas en node:

```bash
cd apps-script
npm install
npm test
```

## licencia

[mit](LICENSE)
