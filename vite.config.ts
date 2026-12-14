import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveStreams } from './src/lib/stream';

/**
 * `npm run dev` answers the match page's stream lookup (`/stream/?url=…`) itself, so the livestream
 * panel works locally without the PHP host. It reads the same pages the PHP endpoint reads, through
 * the same parser; in a build the request goes to the PHP host instead.
 */
function streamLookup(): Plugin {
  const read = async (url: string): Promise<string | null> => {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          'accept-language': 'en-US,en;q=0.9',
        },
        redirect: 'follow',
      });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  };

  return {
    name: 'ftcdash-stream-lookup',
    configureServer(server) {
      server.middlewares.use('/stream/', (request, response) => {
        const query = new URL(request.url ?? '/', 'http://localhost');
        const target = query.searchParams.get('url');
        const answer = (status: number, body: unknown) => {
          response.statusCode = status;
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.end(JSON.stringify(body));
        };
        if (!target) {
          answer(400, { error: 'Missing url.' });
          return;
        }
        resolveStreams(target, read).then(
          (streams) => answer(200, { streams }),
          () => answer(502, { error: 'The stream page could not be read.' }),
        );
      });
    },
  };
}

export default defineConfig({
  // GitHub Pages project sites live under /<repo>/, so the deploy workflow sets BASE_PATH.
  // Root-domain hosts (Netlify, Vercel, custom domains) keep the default "/".
  base: process.env.BASE_PATH || '/',
  plugins: [react(), streamLookup()],
  build: {
    // three.js plus the GLB loader live in their own lazily imported chunk (the 3D playback).
    chunkSizeWarningLimit: 700,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
