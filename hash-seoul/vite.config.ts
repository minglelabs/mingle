import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The web client. The world server (server/index.ts) is a separate process;
// in dev its address defaults to the same host on port 4311 (src/config.ts).
export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 4310, strictPort: true },
  preview: { host: true, port: 4310, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/livekit-client')) return 'livekit';
          return undefined;
        },
      },
    },
  },
  test: { include: ['shared/**/*.test.ts', 'server/**/*.test.ts', 'src/**/*.test.ts'], environment: 'node' },
});
