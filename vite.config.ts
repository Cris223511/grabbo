import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import pkg from './package.json'

export default defineConfig({
  plugins: [react()],
  // la versión del paquete llega al código para mostrarla en el footer
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022' },
  // en desarrollo las rutas del servidor las atiende server/dev.ts, y la página les habla como si fueran suyas
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
