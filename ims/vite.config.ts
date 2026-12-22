import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const proxy = {
  '/api': process.env.WASTE_API_ORIGIN || 'http://127.0.0.1:18091',
  '/assets': process.env.WASTE_PORTAL_ORIGIN || 'http://127.0.0.1:5175',
}
export default defineConfig({
  base: '/ims/',
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          framework: [
            'react',
            'react-dom',
            'react-router-dom',
            '@radix-ui/react-collapsible',
            'zustand',
            'axios',
          ],
          charts: ['recharts'],
        },
      },
    },
  },
  server: {
    fs: {
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        fileURLToPath(
          new URL(
            '../backend/waste-regulation/src/main/resources/demo/dongguan-routes.json',
            import.meta.url,
          ),
        ),
        fileURLToPath(new URL('../frontend/src/components', import.meta.url)),
      ],
    },
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    proxy,
  },
  preview: { host: '127.0.0.1', port: 4176, strictPort: true, proxy },
})
