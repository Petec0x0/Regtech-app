import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * Replaces Create React App, which is no longer maintained. CRA 5 pulled in a
 * build toolchain carrying 132 reported vulnerabilities (webpack-dev-server,
 * babel, postcss, loader-utils and friends) none of which were application code.
 *
 * The jsconfig `baseUrl: "src"` style of bare imports (`import Layout from
 * "pages/Layout"`) is preserved here so component imports did not have to change.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: ['components', 'pages', 'styles', 'utils', 'images'].reduce(
      (acc, dir) => ({ ...acc, [dir]: path.resolve(import.meta.dirname, 'src', dir) }),
      {}
    ),
  },
  server: {
    port: 5173,
    // Replaces CRA's `"proxy": "http://localhost:8080"`.
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:8080',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'build',
    sourcemap: false,
    // face-api.js and the video stack are large; raise the ceiling so the build
    // does not fail on a warning about chunk size.
    chunkSizeWarningLimit: 2048,
  },
});
