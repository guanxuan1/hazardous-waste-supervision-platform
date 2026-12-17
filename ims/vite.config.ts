import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const proxy = {
  '/api': process.env.WASTE_API_ORIGIN || 'http://127.0.0.1:18091',
  '/assets': process.env.WASTE_PORTAL_ORIGIN || 'http://127.0.0.1:5175',
}
export default defineConfig({
  base: '/ims/',
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', port: 5176, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 4176, strictPort: true, proxy },
})
