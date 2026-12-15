import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const basePath = process.env.VITE_BASE_PATH || '/';

function injectBaseHref(): Plugin {
  return {
    name: 'vistra-inject-app-base',
    transformIndexHtml(html) {
      return html.replace(/__APP_BASE__/g, basePath);
    }
  };
}

export default defineConfig({
  base: basePath,
  root: path.resolve(__dirname, 'frontend'),
  publicDir: path.resolve(__dirname, 'public'),
  plugins: [react(), tailwindcss(), injectBaseHref()],
  build: {
    outDir: path.resolve(__dirname, 'dist/client'),
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'framer-motion', 'lucide-react'],
          player: ['hls.js']
        }
      }
    }
  },
  server: {
    port: 4173,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://localhost:4174',
        changeOrigin: true
      }
    }
  }
});
