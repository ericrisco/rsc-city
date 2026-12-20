import { defineConfig } from 'vite';
import { handleApi, injectToken } from './server/api.mjs';

// En desarrollo, el propio Vite sirve /api: un solo comando (npm run dev).
export default defineConfig({
  server: { port: 4318, host: '127.0.0.1' },
  plugins: [{
    name: 'rsc-city-api',
    apply: 'serve', // en el build no: el token lo pone el servidor en cada arranque
    transformIndexHtml(html) { return injectToken(html); },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!(await handleApi(req, res))) next();
      });
    },
  }],
});
