import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

function umbralDevApi(): Plugin {
  return {
    name: 'umbral-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) {
          next();
          return;
        }
        void (async () => {
          const { handle: handler } = (await server.ssrLoadModule('/src/dev/dev-api.ts')) as {
            handle: (request: Request) => Promise<Response>;
          };
          const { getRequestListener } = await import('@hono/node-server');
          await getRequestListener(handler)(req, res);
        })().catch((error: unknown) => {
          server.config.logger.error(String(error));
          res.statusCode = 500;
          res.end('Dev API failed');
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), umbralDevApi()],
  server: { port: 5173 },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
