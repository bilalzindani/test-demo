import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` serves over HTTPS on your local network, so a phone can open the dev
// server and use the camera/AR (browsers only allow AR on secure origins).
// Set BASE_PATH when hosting under a sub-folder, e.g. BASE_PATH=/ar-showroom/ for GitHub Pages.
export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  server: { host: true },
  preview: { host: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    sourcemap: false,
  },
}));
