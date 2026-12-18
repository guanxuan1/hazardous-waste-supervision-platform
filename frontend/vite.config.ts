import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'WASTE_')
  const proxy = {
    '/ims': {
      target: env.WASTE_IMS_ORIGIN || 'http://127.0.0.1:5176',
      changeOrigin: true,
      ws: true,
    },
    '/api': {
      target: env.WASTE_API_ORIGIN || 'http://127.0.0.1:18091',
      changeOrigin: false,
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
