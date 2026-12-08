import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { legacyCss } from './scripts/legacy-css';

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss(), {
    // Fallback für ältere Browser (siehe scripts/legacy-css.ts)
    name: 'legacy-css', apply: 'build', enforce: 'post',
    generateBundle(_o, bundle) {
      for (const f of Object.values(bundle)) if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = legacyCss(String(f.source));
    },
  }],
  build: { outDir: '../dist', emptyOutDir: true, target: ['chrome87', 'edge87', 'firefox85', 'safari14'] },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
