import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { formatUser, requireAdmin, requireAuth, requireHousehold } from '../auth.js';
import { normalizeName } from '../intelligence.js';

const router = express.Router();

function generateJoiningCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function getUniqueCode() {
  for (let i = 0; i < 10; i++) {
    const code = generateJoiningCode();
    const exists = db.prepare('SELECT id FROM households WHERE joining_code = ?').get(code);
    if (!exists) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

router.post('/', requireAuth, (req, res) => {
  if (req.user.householdId) {
    return res.status(400).json({ error: 'Account already belongs to a household' });
  }
  const { name, isCook = true, allergies = [] } = req.body || {};
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Household name must be at least 2 characters' });
  }

  const code = getUniqueCode();
  db.exec('BEGIN');
  try {
    const hRes = db
      .prepare('INSERT INTO households (name, joining_code, created_by) VALUES (?, ?, ?)')
      .run(cleanName, code, req.user.id);
    const householdId = Number(hRes.lastInsertRowid);

    db.prepare('UPDATE users SET household_id = ?, role = ?, is_cook = ? WHERE id = ?').run(
      householdId,
      'admin',
      isCook ? 1 : 0,
      req.user.id
    );

    if (Array.isArray(allergies)) {
      const insertAllergy = db.prepare(
        'INSERT OR IGNORE INTO member_allergies (user_id, household_id, allergen) VALUES (?, ?, ?)'
      );
      for (const a of allergies) {
        const cleanA = normalizeName(a);
        if (cleanA) insertAllergy.run(req.user.id, householdId, cleanA);
      }
    }
    db.exec('COMMIT');

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const household = db.prepare('SELECT * FROM households WHERE id = ?').get(householdId);
    res.status(201).json({
      user: formatUser(userRow),
      household: {
        id: household.id,
        name: household.name,
        joiningCode: household.joining_code,
      },
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.post('/join', requireAuth, (req, res) => {
  if (req.user.householdId) {
    return res.status(400).json({ error: 'Account already belongs to a household' });
  }
  const { joiningCode, allergies = [] } = req.body || {};
  const cleanCode = String(joiningCode || '').trim().toUpperCase();
  if (!cleanCode) {
    return res.status(400).json({ error: 'Joining code is required' });
  }

  const household = db.prepare('SELECT * FROM households WHERE joining_code = ?').get(cleanCode);
  if (!household) {
    return res.status(404).json({ error: 'Invalid household joining code' });
  }

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE users SET household_id = ?, role = ?, is_cook = 0 WHERE id = ?').run(
      household.id,
      'member',
      req.user.id
    );

    if (Array.isArray(allergies)) {
      const insertAllergy = db.prepare(
        'INSERT OR IGNORE INTO member_allergies (user_id, household_id, allergen) VALUES (?, ?, ?)'
      );
      for (const a of allergies) {
        const cleanA = normalizeName(a);
        if (cleanA) insertAllergy.run(req.user.id, household.id, cleanA);
      }
    }
    db.exec('COMMIT');

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({
      user: formatUser(userRow),
      household: {
        id: household.id,
        name: household.name,
      },
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.get('/current', requireAuth, requireHousehold, (req, res) => {
  const household = db.prepare('SELECT * FROM households WHERE id = ?').get(req.user.householdId);
  const membersRows = db
    .prepare(
      'SELECT id, username, display_name, role, is_cook, created_at FROM users WHERE household_id = ? ORDER BY role ASC, display_name ASC'
    )
    .all(req.user.householdId);

  const allergyRows = db
    .prepare('SELECT user_id, allergen FROM member_allergies WHERE household_id = ?')
    .all(req.user.householdId);

  const allergyMap = new Map();
  for (const r of allergyRows) {
    if (!allergyMap.has(r.user_id)) allergyMap.set(r.user_id, []);
    allergyMap.get(r.user_id).push(r.allergen);
  }

  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  const todayPrefs = db
    .prepare(
      `SELECT mp.user_id, mp.slot, m.name as meal_name
       FROM meal_preferences mp
       JOIN meals m ON m.id = mp.meal_id
       WHERE mp.household_id = ? AND mp.plan_date = ?`
    )
    .all(req.user.householdId, today);

  const prefsMap = new Map();
  for (const p of todayPrefs) {
    if (!prefsMap.has(p.user_id)) prefsMap.set(p.user_id, { breakfast: [], lunch: [], dinner: [] });
    prefsMap.get(p.user_id)[p.slot].push(p.meal_name);
  }

  const members = membersRows.map((m) => ({
    id: m.id,
    username: m.username,
    displayName: m.display_name,
    role: m.role,
    isCook: Boolean(m.is_cook),
    allergies: allergyMap.get(m.id) || [],
    todayPreferences: prefsMap.get(m.id) || { breakfast: [], lunch: [], dinner: [] },
  }));

  res.json({
    household: {
      id: household.id,
      name: household.name,
      joiningCode: req.user.role === 'admin' ? household.joining_code : undefined,
      createdAt: household.created_at,
    },
    members,
  });
});

router.post('/regenerate-code', requireAuth, requireHousehold, requireAdmin, (req, res) => {
  const newCode = getUniqueCode();
  db.prepare('UPDATE households SET joining_code = ? WHERE id = ?').run(
    newCode,
    req.user.householdId
  );
  res.json({ joiningCode: newCode });
});

router.patch(
  '/members/:memberId/role',
  requireAuth,
  requireHousehold,
  requireAdmin,
  (req, res) => {
    const memberId = Number(req.params.memberId);
    const { role, isCook } = req.body || {};

    if (!['admin', 'cook', 'member'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const target = db
      .prepare('SELECT * FROM users WHERE id = ? AND household_id = ?')
      .get(memberId, req.user.householdId);
    if (!target) {
      return res.status(404).json({ error: 'Member not found in your household' });
    }

    // Prevent removing the last administrator
    if (target.role === 'admin' && role !== 'admin') {
      const adminCount = db
        .prepare("SELECT COUNT(*) as cnt FROM users WHERE household_id = ? AND role = 'admin'")
        .get(req.user.householdId).cnt;
      if (adminCount <= 1) {
        return res
          .status(400)
          .json({ error: 'Cannot remove the only administrator in the household' });
      }
    }

    const cookFlag = role === 'cook' ? 1 : role === 'admin' ? (isCook ? 1 : 0) : 0;
    db.prepare('UPDATE users SET role = ?, is_cook = ? WHERE id = ?').run(
      role,
      cookFlag,
      memberId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(memberId);
    res.json({ member: formatUser(updated) });
  }
);

router.patch('/members/:memberId', requireAuth, requireHousehold, requireAdmin, (req, res) => {
  const memberId = Number(req.params.memberId);
  const { displayName, allergies } = req.body || {};

  const target = db
    .prepare('SELECT * FROM users WHERE id = ? AND household_id = ?')
    .get(memberId, req.user.householdId);
  if (!target) {
    return res.status(404).json({ error: 'Member not found in your household' });
  }

  db.exec('BEGIN');
  try {
    if (typeof displayName === 'string' && displayName.trim().length >= 1) {
      db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(
        displayName.trim(),
        memberId
      );
    }

    if (Array.isArray(allergies)) {
      db.prepare('DELETE FROM member_allergies WHERE user_id = ?').run(memberId);
      const insertAllergy = db.prepare(
        'INSERT OR IGNORE INTO member_allergies (user_id, household_id, allergen) VALUES (?, ?, ?)'
      );
      for (const a of allergies) {
        const cleanA = normalizeName(a);
        if (cleanA) insertAllergy.run(memberId, req.user.householdId, cleanA);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updatedAllergies = db
    .prepare('SELECT allergen FROM member_allergies WHERE user_id = ?')
    .all(memberId)
    .map((r) => r.allergen);

  const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(memberId);
  res.json({
    member: {
      ...formatUser(updatedUser),
      allergies: updatedAllergies,
    },
  });
});

export default router;
