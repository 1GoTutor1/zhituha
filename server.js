import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const apiNames = [
  'auth',
  'bot',
  'casino',
  'chat',
  'daily-reminders',
  'donations',
  'leaderboard',
  'maintenance',
  'notify',
  'players',
  'register',
  'report-bug',
  'rpc',
];

const handlers = new Map();
for (const name of apiNames) {
  const module = await import(`./api/${name}.js`);
  if (typeof module.default !== 'function') throw new Error(`API handler missing: ${name}`);
  handlers.set(name, module.default);
}

const app = express();
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));

app.all('/api/:name', async (req, res) => {
  const handler = handlers.get(req.params.name);
  if (!handler) return res.status(404).json({ error: 'API route not found' });

  try {
    await handler(req, res);
  } catch (error) {
    console.error(`API ${req.method} /api/${req.params.name} failed:`, error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
  }
});

app.use(express.static(path.join(rootDir, 'dist'), { index: 'index.html' }));
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  return res.sendFile(path.join(rootDir, 'dist', 'index.html'));
});

app.listen(port, '127.0.0.1', () => {
  console.log(`Zhituha server listening on http://127.0.0.1:${port}`);
});
