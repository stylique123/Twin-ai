import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// WHICH COMMIT IS THE LIVE SITE? Writes /version.json into the build so the
// hourly deploy-drift check (.github/workflows/deploy-drift.yml) can compare the
// live website with main without a Vercel token. Vercel sets
// VERCEL_GIT_COMMIT_SHA for git and deploy-hook builds; a local build says
// "unknown", which the drift check reports instead of guessing.
function versionFile(): Plugin {
  return {
    name: 'twin-version-file',
    apply: 'build',
    generateBundle() {
      const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || 'unknown'
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ commit }) + '\n' })
    },
  }
}

export default defineConfig({
  plugins: [react(), versionFile()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // ONE 639 kB CHUNK EVERY VISITOR DOWNLOADS BEFORE SEEING ANYTHING.
        //
        // The routes were already lazy — 37 chunks, with Result and V2Capture
        // split out. What was not split is the shared core, and on the mobile
        // networks this product is used on (a creator filming away from their
        // desk) a single blocking chunk is the whole first-paint budget spent
        // before the app can decide what to render.
        //
        // Splitting by VENDOR rather than by route, because these are the parts
        // whose cache lifetimes genuinely differ: app code changes on every
        // deploy, React does not. A returning creator re-downloads only what
        // actually moved, and the four fetch in parallel rather than in series.
        //
        // `manualChunks` is deliberately narrow. Over-splitting costs a request
        // per chunk and turns one large download into many small round trips,
        // which is WORSE on a high-latency connection — the exact condition
        // this is meant to help.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          // Order matters: react-router and react-dom both match /react/, so
          // the more specific tests come first.
          if (id.includes('react-router')) return 'vendor-router'
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'vendor-react'
          }
          // The data layer. Large, and independent of the UI framework's
          // release cadence.
          if (id.includes('@supabase')) return 'vendor-supabase'
          // Animation is used on every screen but changes rarely, and it is the
          // single biggest non-essential weight in the core.
          if (id.includes('framer-motion') || id.includes('motion-dom') || id.includes('motion-utils')) {
            return 'vendor-motion'
          }
          return undefined
        },
      },
    },
  },
})
