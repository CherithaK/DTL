import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { initSchema } from './db.js';
import { seedCatalogIfEmpty } from './seed.js';
import authRoutes from './routes/authRoutes.js';
import householdRoutes from './routes/householdRoutes.js';
import pantryRoutes from './routes/pantryRoutes.js';
import mealRoutes from './routes/mealRoutes.js';
import planRoutes from './routes/planRoutes.js';

initSchema();
seedCatalogIfEmpty();

const app = express();
app.use(express.json({ limit: '2mb' }));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/households', householdRoutes);
app.use('/api/pantry', pantryRoutes);
app.use('/api/meals', mealRoutes);
app.use('/api/plans', planRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Serve static meal images from public/meals if present
const publicDir = path.resolve(process.cwd(), 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// Serve built frontend in production
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log(`Hearth server running on http://localhost:${PORT}`);
});
