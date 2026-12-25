import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API and WebSocket are proxied to the backend on port 3000.
// "npm run build" writes the finished site into ../backend/public,
// which the backend serves, so one Render service hosts everything.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../backend/public',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
