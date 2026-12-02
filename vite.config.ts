import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const apiPort = process.env.PORT ?? '3001'

export default defineConfig({
  plugins: [svelte()],
  // The lazy scene imports three plus its addons; dedupe keeps one Three.js instance in dev.
  resolve: {
    dedupe: ['three'],
  },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
})
