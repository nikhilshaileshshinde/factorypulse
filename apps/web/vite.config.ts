import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Page and API share one origin, as in production, so the SameSite=Strict cookie works and CORS is not needed.
    proxy: {
      '/api': {
        target: process.env['API_URL'] ?? 'http://127.0.0.1:3000',
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
