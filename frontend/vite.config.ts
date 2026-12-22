import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'WASTE_')
  // API takes priority: the workbench falls back to HTML for unknown paths.
  const proxy = {
    '/api': {
      target: env.WASTE_API_ORIGIN || 'http://127.0.0.1:18091',
      changeOrigin: false,
    },
    '^/ims/api': {
      target: env.WASTE_API_ORIGIN || 'http://127.0.0.1:18091',
      changeOrigin: false,
      rewrite: (path: string) => path.replace(/^\/ims/, ''),
    },
    '/ims': {
      target: env.WASTE_IMS_ORIGIN || 'http://127.0.0.1:5180',
      changeOrigin: true,
      ws: true,
    },
  }

  return {
    plugins: [react(), tailwindcss()],
    // Cache Three's shared geometry and math separately from the portal shaders and renderer.
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          },
        },
      },
    },
    cacheDir: mode === 'test' ? 'node_modules/.vite-test' : 'node_modules/.vite',
    server: { host: '127.0.0.1', port: 5175, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 4175, strictPort: true, proxy },
  }
})
