import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// jsroot import()s these Node-only deps under isNodeJs() (headless SVG→PNG, server canvas): never in
// the browser, but rollup still tries to bundle them and their native .node binaries break the build.
const NODE_ONLY = ['@resvg/resvg-js', 'canvas', 'jsdom', 'xhr2', 'tmp', 'mathjax']
const STUB = resolve(__dirname, 'src-lilak/node-stub.js')

export default defineConfig({
  // Relative asset URLs: served behind the portal proxy under /pp/data_viewer/<project>/.
  base: './',
  plugins: [react()],
  resolve: {
    // One React for the app and the source-aliased kit.
    dedupe: ['react', 'react-dom', 'uplot'],
    alias: {
      racklist: resolve(__dirname, '../../lilak_rack/racklist'),
      'lilak-ui': resolve(process.env.LILAK_UI_PATH || resolve(__dirname, '../../lilak_ui'), 'src'),
      // NEON (the event viewer's look), source-aliased like lilak-ui.
      '@neon': resolve(process.env.NEON_UI_PATH || resolve(__dirname, '../../neon_ui'), 'src'),
      ...Object.fromEntries(NODE_ONLY.map((m) => [m, STUB])),
    },
  },
  // jsroot is ES modules already; pre-bundling it breaks its dynamic imports in dev.
  optimizeDeps: { exclude: ['jsroot'] },
  server: { fs: { allow: [resolve(__dirname), resolve(__dirname, '../../lilak_rack/racklist'), resolve(__dirname, '../../lilak_ui'), resolve(__dirname, '../../neon_ui')] } },
})
