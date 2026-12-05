import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The Django server. Set VITE_BACKEND to point at another one (for example a test copy).
const backend = process.env.VITE_BACKEND || 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // listen on the LAN so phones can open /remote
    // Vercel dev owns the public routes and assigns each service its own port.
    proxy: process.env.VERCEL === '1' ? undefined : {
      '/api': { target: backend, changeOrigin: true },
      '/media': { target: backend, changeOrigin: true }, // uploaded backgrounds and fonts
      '/ws': { target: backend.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
    },
  },
})
