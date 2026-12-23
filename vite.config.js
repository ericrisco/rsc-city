import { defineConfig } from 'vite';
import { handleApi, injectToken, isLocal, admit, failed } from './server/api.mjs';

// In development, Vite itself serves /api: a single command (npm run dev).
export default defineConfig({
  build: { license: { fileName: 'licenses.md' } }, // three.js and lucide travel inside the page, with their licences
  // no CORS: otherwise, another page open on localhost could read this page and its token
  server: { port: 4318, host: '127.0.0.1', cors: false },
  plugins: [{
    name: 'rsc-city-api',
    apply: 'serve', // not in the build: the server sets the token on every start
    transformIndexHtml(html) { return injectToken(html); },
    configureServer(server) {
      // live reload goes over WebSocket, which does not pass through the code below
      server.httpServer?.prependListener('upgrade', (req, socket) => { if (!isLocal(req)) socket.destroy(); });
      server.middlewares.use((req, res, next) => {
        if (!admit(req, res)) return;
        handleApi(req, res).then((done) => { if (!done) next(); }).catch((err) => failed(res, err));
      });
    },
  }],
});
