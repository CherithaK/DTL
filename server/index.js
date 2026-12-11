import { voiceKey } from './voiceAccess.js';
import { spawn } from 'node:child_process';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { initSchema } from './db.js';
import { seedCatalogIfEmpty } from './seed.js';
import authRoutes from './routes/authRoutes.js';
import householdRoutes from './routes/householdRoutes.js';
import pantryRoutes from './routes/pantryRoutes.js';
import mealRoutes from './routes/mealRoutes.js';
import callRoutes from './routes/callRoutes.js';
import planRoutes from './routes/planRoutes.js';

if (!process.env.VERCEL) { initSchema(); seedCatalogIfEmpty(); }

const app = express();
export default app;
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/households', householdRoutes);
app.use('/api/pantry', pantryRoutes);
app.use('/api/meals', mealRoutes);
app.use('/api/call', callRoutes);
app.use('/api/plans', planRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, gnaniConfigured: Boolean(voiceKey(_req)) });
});

// Serve static meal images from public/meals if present
const publicDir = path.resolve(process.cwd(), 'public');
if (!process.env.VERCEL && fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// Serve built frontend in production
const distDir = path.resolve(process.cwd(), 'dist');
if (!process.env.VERCEL && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err.name, err.code);
  res.status(err.status || 500).json({error:'Could not complete this request.'});
});

const PORT = Number(process.env.PORT || 3001);
if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') app.listen(PORT, (error) => {
  if (error) {
    console.error('Hearth could not start:', error.message);
    process.exitCode = 1;
    return;
  }
  console.log(`Hearth server running on http://localhost:${PORT}`);
  if (process.platform === 'win32' && process.argv.includes('--open-mobile')) {
    spawn('explorer.exe', [`http://localhost:${PORT}/mobile.html`], {
      detached: true, stdio: 'ignore', windowsHide: true
    }).unref();
  }
});
