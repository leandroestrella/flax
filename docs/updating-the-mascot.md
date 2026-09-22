# updating the mascot

The mascot lives in a few places, each serving a different purpose:

| path | tracked by git? | purpose |
| --- | --- | --- |
| `wip/assets/*` | no (gitignored) | scratch space for source stills/video — **this is where the raw generated material belongs** |
| `assets/flax.png` | yes | static square avatar, kept alongside the GIF |
| `assets/flax.gif` | yes | the animation shown in the hover lightbox on `/about`, and at the top of all three READMEs |
| `web/public/flax.png` | yes | the same PNG, served by the SPA — byte-identical to `assets/flax.png`; the footer icon for visitors who ask for less motion |
| `web/public/flax.gif` | yes | the same GIF, served by the SPA — byte-identical to `assets/flax.gif` |
| `web/public/flax-footer.gif` | yes | the GIF cut down to 80×80 with 32 colours (~135KB): the footer icon on every page (40 CSS px, sharp on 2× screens) |
| `assets/flax.jpeg` | yes | an earlier static portrait, kept for reference — nothing links to it anymore |

The favicon is not the mascot: it's the 🧵 emoji, inlined as an SVG data URI in the `<link rel="icon">` tag in `web/index.html`, so updating the mascot never touches the tab icon. The footer icon is animated, as georgie's, linkulino's and cibetti's are. It's on every page, so it uses its own 80×80 cut of the GIF (~135KB, lighter than the 512px PNG) rather than the ~1.7MB lightbox GIF. A visitor whose system asks for less motion (`prefers-reduced-motion`) gets the PNG there instead.

Each tracked file has an independent copy under `assets/` and `web/public/` — not a symlink or a build step. Both copies of both files have to be regenerated and committed by hand.

## steps

1. Generate or source the new art and drop the raw output in `wip/assets/` (stills as `.jpeg`/`.png`, video as `.mp4`) — this is scratch space, never committed, and is where the full-resolution/full-length original should live in case it needs regenerating from differently later.

2. **Static square avatar.** Crop/export a square still at 512×512 (the current shipped size) and save it as `web/public/flax.png`:
   ```bash
   sips -z 512 512 wip/assets/<your-still>.jpeg --out web/public/flax.png
   ```
   Then sync the tracked copy:
   ```bash
   cp web/public/flax.png assets/flax.png
   ```

3. **Animated GIF.** From the source video, crop to square and convert to GIF with `ffmpeg` (`brew install ffmpeg` if you don't have it), then run it through `gifsicle` (`brew install gifsicle`) to keep the file size reasonable — a plain `ffmpeg` GIF export from a modern video model can easily land well above what's shipped today:
   ```bash
   ffmpeg -i wip/assets/<your-video>.mp4 -vf "crop='min(iw,ih)':'min(iw,ih)',scale=512:512" wip/flax_raw.gif
   gifsicle -O3 --lossy=100 --colors 128 wip/flax_raw.gif -o web/public/flax.gif
   ```
   Then sync the tracked copy:
   ```bash
   cp web/public/flax.gif assets/flax.gif
   ```
   512×512 is what's shipped today (`assets/flax.gif` is ~1.7MB) because the hover lightbox renders it fairly large (`sm:w-80`). If a future use only ever shows it at avatar size, resize down for that use rather than shrinking this shared copy — the README and the lightbox both point at the same file.

   Then cut the footer's copy from it:
   ```bash
   gifsicle -O3 --resize 80x80 --resize-method lanczos3 --colors 32 --lossy=100 web/public/flax.gif -o web/public/flax-footer.gif
   ```
   At 40 CSS px, 32 colours look no different from 128.

4. Commit all five files (`assets/flax.png`, `assets/flax.gif`, `web/public/flax.png`, `web/public/flax.gif`, `web/public/flax-footer.gif`) — they're independent copies, so all of them need to be staged even though fewer actually changed in content.

## keeping the concept intact

flax is the plant spun into linen: raw fibre in, finished cloth out — which is what the app does to a job description. Any regeneration should read as that rather than as an office-comedy reference; the Holly Flax connection is left to the README text, not the art itself.
