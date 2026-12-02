import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'https://api.uyol.app',
        changeOrigin: true,
      },
      '/ws': {
        target: 'https://api.uyol.app',
        changeOrigin: true,
        ws: true,
      },
      '/mail-api': {
        target: 'https://admin.uyol.app',
        changeOrigin: true,
      },
      '/analytics-api': {
        target: 'https://admin.uyol.app',
        changeOrigin: true,
      },
      '/tasks-api': {
        target: 'https://admin.uyol.app',
        changeOrigin: true,
      },
    },
  },
})

