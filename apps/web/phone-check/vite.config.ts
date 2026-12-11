// PHONE-SIZE CHECK HARNESS (CI only, never deployed).
//
// Builds the real Create screens with the account, the API and the server
// swapped for fixed, fictional answers, so a headless phone can open them with
// no sign-in and no network. scripts/e2e/phone-create.spec.mjs drives it.
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const src = resolve(here, '..', 'src')
const SWAP: Record<string, string> = {
  [resolve(src, 'context/AuthContext')]: resolve(here, 'stubs/auth.tsx'),
  [resolve(src, 'lib/api')]: resolve(here, 'stubs/api.ts'),
  [resolve(src, 'lib/createFlowV1')]: resolve(here, 'stubs/flow.ts'),
  [resolve(src, 'lib/entryDoors')]: resolve(here, 'stubs/entryDoors.ts'),
  [resolve(src, 'lib/creatorIdeas')]: resolve(here, 'stubs/ideas.ts'),
}

/** Swaps a module only when it is imported by its extension-less name, so a stub can import the real file by its full path. */
function swap(): Plugin {
  return {
    name: 'phone-check-swap',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return null
      return SWAP[resolve(dirname(importer), source)] ?? null
    },
  }
}

export default defineConfig({
  root: here,
  plugins: [swap(), react()],
  css: { postcss: resolve(here, '..') },
  build: { outDir: resolve(here, 'dist'), emptyOutDir: true },
})
