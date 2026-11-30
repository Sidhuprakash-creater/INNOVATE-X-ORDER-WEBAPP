import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VERCEL ? '/staff/' : '/',
  build: {
    outDir: process.env.VERCEL ? 'dist/staff' : 'dist',
    emptyOutDir: true,
  },
  plugins: [react()],
  server: {
    port: 5174,
    host: true,
  },
})
