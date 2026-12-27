import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import glsl from 'vite-plugin-glsl';

export default defineConfig({
  plugins: [
    react(),
    glsl({ include: ['**/*.glsl', '**/*.vert', '**/*.frag'] }),
    // link previews need a full image address: set SITE_URL once the site has one
    {
      name: 'site-url',
      transformIndexHtml: (html: string) =>
        html.replaceAll('__SITE__', (process.env.SITE_URL ?? '').replace(/\/$/, '')),
    },
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: { target: 'es2022', sourcemap: false },
  server: { port: 5180, strictPort: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
