import { defineConfig } from 'vite';
import { handleApi, injectToken, isLocal, admit, failed } from './server/api.mjs';

// En desarrollo, el propio Vite sirve /api: un solo comando (npm run dev).
export default defineConfig({
  // sin CORS: si no, otra web abierta en localhost podría leer la página y su token
  server: { port: 4318, host: '127.0.0.1', cors: false },
  plugins: [{
    name: 'rsc-city-api',
    apply: 'serve', // en el build no: el token lo pone el servidor en cada arranque
    transformIndexHtml(html) { return injectToken(html); },
    configureServer(server) {
      // la recarga en vivo va por WebSocket, que no pasa por lo de abajo
      server.httpServer?.prependListener('upgrade', (req, socket) => { if (!isLocal(req)) socket.destroy(); });
      server.middlewares.use((req, res, next) => {
        if (!admit(req, res)) return;
        handleApi(req, res).then((done) => { if (!done) next(); }).catch((err) => failed(res, err));
      });
    },
  }],
});
