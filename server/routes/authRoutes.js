import express from 'express';
import { db } from '../db.js';
import {
  createSession,
  deleteSession,
  formatUser,
  hashPassword,
  requireAuth,
  verifyPassword,
} from '../auth.js';

const router = express.Router();

router.post('/register', (req, res) => {
  const { username, password, displayName, language } = req.body || {};
  const cleanUsername = String(username || '').trim().toLowerCase();
  const cleanDisplay = String(displayName || username || '').trim();
  const cleanPass = String(password || '');
  const lang = ['en', 'hi', 'es'].includes(language) ? language : 'en';

  if (cleanUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters' });
  }
  if (cleanPass.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUsername);
  if (existing) {
    return res.status(409).json({ error: 'Username is already taken' });
  }

  const passwordHash = hashPassword(cleanPass);
  const result = db
    .prepare(
      'INSERT INTO users (username, display_name, password_hash, language) VALUES (?, ?, ?, ?)'
    )
    .run(cleanUsername, cleanDisplay || cleanUsername, passwordHash, lang);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
  const session = createSession(userRow.id);

  res.status(201).json({
    token: session.token,
    user: formatUser(userRow),
  });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const cleanUsername = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  const userRow = db.prepare('SELECT * FROM users WHERE username = ?').get(cleanUsername);
  if (!userRow || !verifyPassword(cleanPass, userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const session = createSession(userRow.id);
  res.json({
    token: session.token,
    user: formatUser(userRow),
  });
});

router.post('/logout', requireAuth, (req, res) => {
  deleteSession(req.token);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  let household = null;
  let allergies = [];
  if (req.user.householdId) {
    const h = db
      .prepare('SELECT id, name, joining_code, created_at FROM households WHERE id = ?')
      .get(req.user.householdId);
    if (h) {
      household = {
        id: h.id,
        name: h.name,
        joiningCode: req.user.role === 'admin' ? h.joining_code : undefined,
        createdAt: h.created_at,
      };
    }
    allergies = db
      .prepare('SELECT allergen, notes FROM member_allergies WHERE user_id = ?')
      .all(req.user.id);
  }
  res.json({
    user: req.user,
    household,
    allergies,
  });
});

router.patch('/language', requireAuth, (req, res) => {
  const { language } = req.body || {};
  if (!['en', 'hi', 'es'].includes(language)) {
    return res.status(400).json({ error: 'Unsupported language' });
  }
  db.prepare('UPDATE users SET language = ? WHERE id = ?').run(language, req.user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: formatUser(updated) });
});

export default router;
