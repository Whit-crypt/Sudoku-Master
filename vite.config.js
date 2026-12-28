import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false, minify: 'oxc' }
  // Keep Vite's development server bound to localhost. Do not expose it with --host
  // or server.host on an untrusted network.
});
