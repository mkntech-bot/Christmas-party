import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { GAMES_REGISTRY } from './shared/games/registry.ts';
import { attachAuthoritativeSocketServer } from './server/ws/socketServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const httpServer = http.createServer(app);
  const { roomManager, getOnlineCount } = attachAuthoritativeSocketServer(httpServer);

  // Public platform endpoints (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    const stats = roomManager.getStats();
    res.json({
      ok: true,
      service: 'christmas-party-authoritative-server',
      activeRooms: stats.activeRooms,
      activePlayers: stats.activePlayers,
      connectedSockets: getOnlineCount(),
    });
  });

  app.get('/api/games', (_req, res) => {
    res.json({ games: GAMES_REGISTRY });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Christmas Party server running on http://0.0.0.0:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Christmas Party server:', err);
  process.exit(1);
});
