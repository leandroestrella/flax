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

una hoja de google privada sigue siendo la copia que es tuya y puedes editar (candidaturas, entrevistas). la app trabaja sobre una base de datos sincronizada con ella en ambas direcciones, así que responde al instante: una web app estática habla con un pequeño backend, construido sobre [pomuku](https://pomuku.leandroestrella.com/), que solo deja entrar a las cuentas de google de la pestaña `Users` de la hoja y registra cada cambio. los documentos generados (markdown, pdfs de cartas, almacenes de memoria — tu perfil, tus pruebas, tu voz y tus cvs) viven en cpanel, a los que se llega a través del mismo backend — nunca se llaman directamente desde el navegador. la redacción con ia es opcional e independiente del proveedor: sin ninguna clave (copia-el-prompt), una clave gratuita de google ai studio, o una clave paga de anthropic.

```mermaid
%%{init: {'theme': 'dark'}}%%
flowchart LR
    B[navegador, inicio de sesión google] -->|api rest| API[cloudflare worker]
    API -->|sesión + lista de acceso| DB[(d1 database)]
    DB <-->|sincronizadas en ambos sentidos| SHEET[(google sheets: candidaturas, entrevistas)]
    API -->|secreto compartido| PHP[cpanel php]
    PHP --> FILES[(markdown, pdfs, almacenes de memoria)]
    API -->|redacción, opcional| AI[gemini / anthropic]
```

## stack tecnológico

- [vite](https://vitejs.dev/) + [react](https://react.dev/) + [typescript](https://www.typescriptlang.org/) — frontend estático
- [tailwind css](https://tailwindcss.com/) + [shadcn/ui](https://ui.shadcn.com/) — estilos y componentes
- [react-i18next](https://react.i18next.com/) — internacionalización (english / italiano / español)
- [pomuku](https://github.com/leandroestrella/pomuku) — las partes compartidas con sus apps hermanas: inicio de sesión, cliente de datos, estructura de páginas y componentes, y el núcleo del backend
- [cloudflare workers](https://developers.cloudflare.com/workers/) + [d1](https://developers.cloudflare.com/d1/) — api de backend y base de datos
- [google identity services](https://developers.google.com/identity) — inicio de sesión
- [google sheets](https://www.google.com/sheets/about/) — la copia de los datos que es tuya, sincronizada en ambos sentidos
- [google ai studio (gemini)](https://aistudio.google.com/) / [anthropic](https://www.anthropic.com/) — redacción con ia opcional, uno de los dos o ninguno
- [@react-pdf/renderer](https://react-pdf.org/) — pdfs de cartas, del lado del cliente
- [react-markdown](https://github.com/remarkjs/react-markdown) + [mermaid](https://mermaid.js.org/) — este readme, mostrado como la página "about" de la app
- [ftp-deploy-action](https://github.com/SamKirkland/FTP-Deploy-Action) — despliega a cpanel al hacer push a `master`
- php — endpoints de cpanel para almacenamiento de archivos (markdown, pdfs, almacenes de memoria)

## estructura del repositorio

```
web/          la spa (vite + react)
server/       la api de backend y su base de datos (cloudflare worker + d1)
sheet-script/ el menú "Sync now" de la hoja
cpanel/       endpoints php: almacenamiento de markdown/pdf/memoria
docs/         guías de mantenimiento
assets/       material gráfico
```

## guías de mantenimiento

- [checklist de configuración](docs/setup-checklist.md) — los pasos manuales únicos (hoja de google, cliente oauth, cpanel)
- [backend](server/README.md) — qué responde, cómo desplegar el tuyo, cómo conectar la hoja
- [configuración del inicio de sesión](docs/auth-setup.md) — inicio de sesión con google y la lista de acceso `Users`, en detalle
- [configuración de la hoja](docs/sheet-setup.md) — los esquemas de columnas de `Applications` / `Interviews` / `Users`
- [generación con ia](docs/ai-generation.md) — las tres formas de redactar respuestas/cartas, y cómo elegir una
- [almacenes de memoria](docs/memory-stores.md) — perfil, pruebas, voz y cv de los que se nutre el generador
- [markdown de la candidatura](docs/application-markdown.md) — el archivo de registro por candidatura almacenado en cpanel
- [despliegue](docs/deployment.md) — el pipeline de despliegue ftp
- [actualizar la mascota](docs/updating-the-mascot.md)

## desarrollo

el trabajo ocurre en la rama `develop`; el merge a `master` dispara la build y el despliegue ftp a cpanel (el backend se despliega por separado — ver [su readme](server/README.md)).

```bash
(cd server && npm install)   # la web app comparte código con el backend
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

el backend tiene sus propias pruebas, que lo ejecutan entero sobre una base de datos local:

```bash
cd server
npm install
npm test
```

## licencia

[mit](LICENSE)
