import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), {
    name: 'browser-workspace-entry',
    transformIndexHtml: { order: 'pre', handler: (html: string) => mode === 'preview'
      ? html.replace('/src/main.tsx', '/preview/start.js') : html },
  }],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: { strict: true, allow: [fileURLToPath(new URL('.', import.meta.url))], deny: ['.env', '.env.*', '**/*.pem', '**/*.key'] },
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/auth': 'http://127.0.0.1:8000',
    },
  },
}))
