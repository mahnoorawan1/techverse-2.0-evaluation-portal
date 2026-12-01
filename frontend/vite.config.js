import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // xfwd passes each browser's real IP so per-client login rate limits work.
      '/api': { target: 'http://localhost:3001', xfwd: true },
    },
  },
})
