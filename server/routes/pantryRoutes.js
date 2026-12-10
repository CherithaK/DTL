import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireCookOrAdmin, requireHousehold } from '../auth.js';
import { normalizeName } from '../intelligence.js';

const router = express.Router();

router.get('/', requireAuth, requireHousehold, (req, res) => {
  const items = db
    .prepare('SELECT * FROM pantry_items WHERE household_id = ? ORDER BY name ASC')
    .all(req.user.householdId);

  const shoppingList = db
    .prepare(
      'SELECT * FROM shopping_list_items WHERE household_id = ? ORDER BY is_checked ASC, created_at DESC'
    )
    .all(req.user.householdId);

  res.json({
    pantryItems: items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      updatedAt: i.updated_at,
    })),
    shoppingList: shoppingList.map((s) => ({
      id: s.id,
      ingredientName: s.ingredient_name,
      quantity: s.quantity,
      unit: s.unit,
      isChecked: Boolean(s.is_checked),
      createdAt: s.created_at,
    })),
  });
});

router.post('/items', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const { name, quantity, unit = 'g' } = req.body || {};
  const cleanName = String(name || '').trim();
  const numQty = Number(quantity);

  if (!cleanName) {
    return res.status(400).json({ error: 'Ingredient name is required' });
  }
  if (!Number.isFinite(numQty) || numQty < 0) {
    return res.status(400).json({ error: 'Quantity must be a non-negative number' });
  }

  const existing = db
    .prepare('SELECT * FROM pantry_items WHERE household_id = ? AND LOWER(name) = ?')
    .get(req.user.householdId, normalizeName(cleanName));

  if (existing) {
    const newQty = Number((existing.quantity + numQty).toFixed(2));
    db.prepare(
      "UPDATE pantry_items SET quantity = ?, unit = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(newQty, String(unit || existing.unit).trim(), existing.id);
    const updated = db.prepare('SELECT * FROM pantry_items WHERE id = ?').get(existing.id);
    return res.json({ item: updated });
  }

  const result = db
    .prepare('INSERT INTO pantry_items (household_id, name, quantity, unit) VALUES (?, ?, ?, ?)')
    .run(req.user.householdId, cleanName, numQty, String(unit || 'pcs').trim());
  const created = db
    .prepare('SELECT * FROM pantry_items WHERE id = ?')
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ item: created });
});

router.patch('/items/:id', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM pantry_items WHERE id = ? AND household_id = ?')
    .get(id, req.user.householdId);
  if (!existing) {
    return res.status(404).json({ error: 'Pantry item not found' });
  }

  const { name, quantity, unit } = req.body || {};
  const newName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
  const newQty = quantity !== undefined ? Number(quantity) : existing.quantity;
  const newUnit = typeof unit === 'string' && unit.trim() ? unit.trim() : existing.unit;

  if (!Number.isFinite(newQty) || newQty < 0) {
    return res.status(400).json({ error: 'Quantity must be a non-negative number' });
  }

  db.prepare(
    "UPDATE pantry_items SET name = ?, quantity = ?, unit = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(newName, newQty, newUnit, id);

  const updated = db.prepare('SELECT * FROM pantry_items WHERE id = ?').get(id);
  res.json({ item: updated });
});

router.delete('/items/:id', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  const resDel = db
    .prepare('DELETE FROM pantry_items WHERE id = ? AND household_id = ?')
    .run(id, req.user.householdId);
  if (resDel.changes === 0) {
    return res.status(404).json({ error: 'Pantry item not found' });
  }
  res.json({ ok: true });
});

router.post('/seed-starter', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const starter = [
    { name: 'Rice & Lentil Batter', quantity: 1000, unit: 'ml' },
    { name: 'Basmati Rice', quantity: 1000, unit: 'g' },
    { name: 'Toor Dal', quantity: 600, unit: 'g' },
    { name: 'Potatoes', quantity: 600, unit: 'g' },
    { name: 'Onions', quantity: 500, unit: 'g' },
    { name: 'Tomatoes', quantity: 600, unit: 'g' },
    { name: 'Cooking Oil', quantity: 250, unit: 'ml' },
    { name: 'Mustard Seeds', quantity: 50, unit: 'g' },
    { name: 'Pasta', quantity: 500, unit: 'g' },
    { name: 'Garlic', quantity: 100, unit: 'g' },
  ];

  const insert = db.prepare(
    'INSERT OR IGNORE INTO pantry_items (household_id, name, quantity, unit) VALUES (?, ?, ?, ?)'
  );
  db.exec('BEGIN');
  try {
    for (const s of starter) {
      insert.run(req.user.householdId, s.name, s.quantity, s.unit);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json({ ok: true });
});

router.post('/shopping-list', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Items array is required' });
  }

  const insert = db.prepare(
    'INSERT INTO shopping_list_items (household_id, ingredient_name, quantity, unit, added_by) VALUES (?, ?, ?, ?, ?)'
  );
  db.exec('BEGIN');
  try {
    for (const item of items) {
      const name = String(item.ingredientName || item.name || '').trim();
      const qty = Number(item.quantity || 1);
      const unit = String(item.unit || 'pcs').trim();
      if (name) {
        insert.run(req.user.householdId, name, Number.isFinite(qty) && qty > 0 ? qty : 1, unit, req.user.id);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.status(201).json({ ok: true });
});

router.patch('/shopping-list/:id', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM shopping_list_items WHERE id = ? AND household_id = ?')
    .get(id, req.user.householdId);
  if (!existing) {
    return res.status(404).json({ error: 'Shopping list item not found' });
  }

  const { isChecked } = req.body || {};
  db.prepare('UPDATE shopping_list_items SET is_checked = ? WHERE id = ?').run(
    isChecked ? 1 : 0,
    id
  );
  res.json({ ok: true });
});

router.delete('/shopping-list/:id', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM shopping_list_items WHERE id = ? AND household_id = ?').run(
    id,
    req.user.householdId
  );
  res.json({ ok: true });
});

export default router;
