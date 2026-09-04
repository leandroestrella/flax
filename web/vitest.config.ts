import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Tests must run in mock mode regardless of a developer's local
// `.env.local` — Vite loads that file for every mode, `test` included, so
// without this override a populated VITE_API_URL/VITE_GOOGLE_CLIENT_ID
// makes the whole suite try to hit the real backend and fail on auth.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      env: {
        VITE_API_URL: '',
        VITE_GOOGLE_CLIENT_ID: '',
      },
    },
  }),
)
