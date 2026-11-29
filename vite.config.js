import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Static assets live in client/public — without this, Vite copies nothing
  // and every <img> on the public site 404s (the broken-image bug).
  publicDir: 'client/public',
  plugins: [react()],
  server: {
    port: 3000,
    proxy: { '/api': 'http://localhost:4000' }
  }
});
