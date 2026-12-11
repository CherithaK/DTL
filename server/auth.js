import {appLanguage} from './languages.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from './db.js';

const SALT_ROUNDS = 10;
const SESSION_DAYS = 30;

export function hashPassword(password) {
  return bcrypt.hashSync(password, SALT_ROUNDS);
}

export function verifyPassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

export function deleteSession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function formatUser(row) {
  if (!row) return null;
  const isCook = row.role === 'cook' || Boolean(row.is_cook);
  const isAdmin = row.role === 'admin';
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    language: appLanguage(row.language),
    householdId: row.household_id,
    role: row.role,
    isCook: Boolean(row.is_cook),
    permissions: {
      canManageHousehold: isAdmin,
      canManageMeals: isAdmin || isCook,
      canFinaliseMeals: isAdmin || isCook,
      canManagePantry: isAdmin || isCook,
      canManageShoppingList: isAdmin || isCook,
      canConfirmConsumption: isAdmin || isCook,
    },
  };
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const session = db
    .prepare(
      `SELECT s.token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!session) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }

  if (new Date(session.expires_at).getTime() < Date.now()) {
    deleteSession(token);
    return res.status(401).json({ error: 'Session expired' });
  }

  req.token = token;
  req.user = formatUser(session);
  next();
}

export function requireHousehold(req, res, next) {
  if (!req.user?.householdId) {
    return res.status(403).json({ error: 'You must create or join a household first' });
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator permission required' });
  }
  next();
}

export function requireCookOrAdmin(req, res, next) {
  if (!req.user?.permissions?.canFinaliseMeals) {
    return res.status(403).json({ error: 'Cook or Administrator permission required' });
  }
  next();
}
