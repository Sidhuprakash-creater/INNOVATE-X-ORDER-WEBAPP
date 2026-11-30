import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VERCEL ? '/volunteer/' : '/',
  build: {
    outDir: process.env.VERCEL ? 'dist/volunteer' : 'dist',
    emptyOutDir: true,
  },
  plugins: [react()],
  server: {
    port: 5175,
    host: true,
  },
})
