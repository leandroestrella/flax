# updating the mascot

The mascot lives in a few places, each serving a different purpose:

| path | tracked by git? | purpose |
| --- | --- | --- |
| `wip/assets/*` | no (gitignored) | scratch space for source stills/video — **this is where the raw generated material belongs** |
| `assets/flax.png` | yes | static square avatar: the footer icon, the favicon, and the `/about` hover-lightbox trigger |
| `assets/flax.gif` | yes | the animation shown in the hover lightbox on `/about`, and at the top of all three READMEs |
| `web/public/flax.png` | yes | the same PNG, served by the SPA — byte-identical to `assets/flax.png` |
| `web/public/flax.gif` | yes | the same GIF, served by the SPA — byte-identical to `assets/flax.gif` |
| `assets/flax.jpeg` | yes | an earlier static portrait, kept for reference — nothing links to it anymore |

The favicon is `assets/flax.png` itself (`<link rel="icon" type="image/png" href="/flax.png" />` in `web/index.html`), not a separate file or an emoji — the static PNG doubles as both the footer icon and the tab icon. The GIF only ever plays in the larger hover lightbox; an always-animating 40px footer icon would be distracting, which is why the footer/favicon stays the static PNG rather than the GIF.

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

4. Commit all four files (`assets/flax.png`, `assets/flax.gif`, `web/public/flax.png`, `web/public/flax.gif`) — they're independent copies, so all four need to be staged even though only two actually changed in content.

## keeping the concept intact

flax is the plant spun into linen: raw fibre in, finished cloth out — which is what the app does to a job description. Any regeneration should read as that rather than as an office-comedy reference; the Holly Flax connection is left to the README text, not the art itself.
