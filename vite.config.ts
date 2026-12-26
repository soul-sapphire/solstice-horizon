import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    open: false,
    headers: {
      'Cache-Control': 'no-store',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
