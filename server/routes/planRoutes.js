import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireCookOrAdmin, requireHousehold } from '../auth.js';
import {
  computeCommonBaseSuggestions,
  computeFairnessMetrics,
  estimateConsumption,
  evaluateAllergySafety,
  hydrateMeals,
  normalizeName,
} from '../intelligence.js';
import { getHouseholdMembersWithAllergies } from './mealRoutes.js';

const router = express.Router();
const SLOTS = ['breakfast', 'lunch', 'dinner'];

function getTodayDate(queryDate) {
  if (typeof queryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(queryDate)) {
    return queryDate;
  }
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
}

router.get('/today', requireAuth, requireHousehold, (req, res) => {
  const planDate = getTodayDate(req.query.date);
  const householdId = req.user.householdId;

  const members = getHouseholdMembersWithAllergies(householdId);
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const pantryItems = db
    .prepare('SELECT * FROM pantry_items WHERE household_id = ?')
    .all(householdId);

  const rawMeals = db
    .prepare('SELECT * FROM meals WHERE household_id IS NULL OR household_id = ?')
    .all(householdId);
  const allMeals = hydrateMeals(rawMeals);
  const mealMap = new Map(allMeals.map((m) => [m.id, m]));

  const plans = db
    .prepare('SELECT * FROM daily_meal_plans WHERE household_id = ? AND plan_date = ?')
    .all(householdId, planDate);
  const planBySlot = new Map(plans.map((p) => [p.slot, p]));

  const allPrefs = db
    .prepare('SELECT * FROM meal_preferences WHERE household_id = ? AND plan_date = ?')
    .all(householdId, planDate);

  const fairness = computeFairnessMetrics(householdId, members);

  const slotsData = {};
  for (const slot of SLOTS) {
    const plan = planBySlot.get(slot);
    const slotPrefs = allPrefs.filter((p) => p.slot === slot);

    const submittedUserIds = new Set(slotPrefs.map((p) => p.user_id));
    const pendingMembers = members
      .filter((m) => !submittedUserIds.has(m.id))
      .map((m) => ({ id: m.id, displayName: m.displayName, role: m.role }));

    // Group preferences by meal
    const prefsByMealMap = new Map();
    for (const p of slotPrefs) {
      if (!prefsByMealMap.has(p.meal_id)) {
        const m = mealMap.get(p.meal_id);
        if (!m) continue;
        prefsByMealMap.set(p.meal_id, {
          mealId: p.meal_id,
          mealName: m.name,
          imageUrl: m.imageUrl,
          users: [],
        });
      }
      const user = memberMap.get(p.user_id);
      if (user) {
        prefsByMealMap.get(p.meal_id).users.push({
          id: user.id,
          displayName: user.displayName,
        });
      }
    }

    const myPreferenceMealIds = slotPrefs
      .filter((p) => p.user_id === req.user.id)
      .map((p) => p.meal_id);

    const slotMeals = allMeals.filter((m) => m.category === slot);
    const commonBaseSuggestions = computeCommonBaseSuggestions(slotMeals, slotPrefs, members);

    let status = 'awaiting_preferences';
    if (plan) {
      status = plan.status;
    } else if (slotPrefs.length > 0) {
      status = 'preferences_submitted';
    }

    let finalisedMeal = null;
    let estimatedConsumption = [];
    let confirmedConsumption = null;

    if (plan && plan.finalised_meal_id) {
      const m = mealMap.get(plan.finalised_meal_id);
      if (m) {
        const selectedVariationIds = JSON.parse(plan.selected_variation_ids_json || '[]');
        const selectedVariations = m.variations.filter((v) => selectedVariationIds.includes(v.id));
        const allergySafety = evaluateAllergySafety(m, members);

        finalisedMeal = {
          ...m,
          servings: plan.servings,
          selectedVariationIds,
          selectedVariations,
          overrideReason: plan.override_reason || '',
          finalisedBy: plan.finalised_by,
          finalisedAt: plan.finalised_at,
          preparedAt: plan.prepared_at,
          allergySafety,
        };

        if (status === 'meal_finalised') {
          estimatedConsumption = estimateConsumption(
            m,
            plan.servings,
            selectedVariationIds,
            pantryItems
          );
        } else if (status === 'meal_prepared') {
          const log = db
            .prepare(
              'SELECT * FROM consumption_logs WHERE plan_id = ? ORDER BY confirmed_at DESC LIMIT 1'
            )
            .get(plan.id);
          if (log) {
            confirmedConsumption = {
              confirmedAt: log.confirmed_at,
              items: JSON.parse(log.items_json || '[]'),
            };
          }
        }
      }
    }

    slotsData[slot] = {
      slot,
      planDate,
      status,
      finalisedMeal,
      myPreferenceMealIds,
      preferencesByMeal: Array.from(prefsByMealMap.values()).sort(
        (a, b) => b.users.length - a.users.length
      ),
      submittedMembersCount: submittedUserIds.size,
      totalMembersCount: members.length,
      pendingMembers,
      commonBaseSuggestions,
      estimatedConsumption,
      confirmedConsumption,
    };
  }

  res.json({
    planDate,
    slots: slotsData,
    fairness,
  });
});

router.put('/:slot/preferences', requireAuth, requireHousehold, (req, res) => {
  const slot = req.params.slot;
  if (!SLOTS.includes(slot)) {
    return res.status(400).json({ error: 'Invalid meal slot' });
  }

  const planDate = getTodayDate(req.body?.date);
  const mealIds = Array.isArray(req.body?.mealIds) ? req.body.mealIds.map(Number) : [];

  const existingPlan = db
    .prepare(
      'SELECT * FROM daily_meal_plans WHERE household_id = ? AND plan_date = ? AND slot = ?'
    )
    .get(req.user.householdId, planDate, slot);

  if (
    existingPlan &&
    (existingPlan.status === 'meal_finalised' || existingPlan.status === 'meal_prepared')
  ) {
    return res
      .status(400)
      .json({ error: 'Cannot modify preferences after the meal has been finalised' });
  }

  // Enforce Allergy Critical Constraint for the submitting user
  const members = getHouseholdMembersWithAllergies(req.user.householdId);
  const currentUser = members.find((m) => m.id === req.user.id);

  if (mealIds.length > 0 && currentUser) {
    const placeholders = mealIds.map(() => '?').join(',');
    const rawMeals = db
      .prepare(
        `SELECT * FROM meals WHERE id IN (${placeholders}) AND category = ? AND (household_id IS NULL OR household_id = ?)`
      )
      .all(...mealIds, slot, req.user.householdId);

    const hydrated = hydrateMeals(rawMeals);
    for (const m of hydrated) {
      const safety = evaluateAllergySafety(m, [currentUser]);
      if (!safety.isSafeForAll) {
        const conflict = safety.unsafeFor[0];
        return res.status(400).json({
          error: `Allergy restriction: "${m.name}" is unsafe for you (${conflict?.reason || 'contains registered allergen'})`,
        });
      }
    }
  }

  db.exec('BEGIN');
  try {
    db.prepare(
      'DELETE FROM meal_preferences WHERE household_id = ? AND plan_date = ? AND slot = ? AND user_id = ?'
    ).run(req.user.householdId, planDate, slot, req.user.id);

    const insertPref = db.prepare(
      'INSERT OR IGNORE INTO meal_preferences (household_id, plan_date, slot, user_id, meal_id) VALUES (?, ?, ?, ?, ?)'
    );
    for (const mid of mealIds) {
      if (Number.isInteger(mid) && mid > 0) {
        insertPref.run(req.user.householdId, planDate, slot, req.user.id, mid);
      }
    }

    const totalPrefs = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM meal_preferences WHERE household_id = ? AND plan_date = ? AND slot = ?'
      )
      .get(req.user.householdId, planDate, slot).cnt;

    const newStatus = totalPrefs > 0 ? 'preferences_submitted' : 'awaiting_preferences';
    if (existingPlan) {
      db.prepare('UPDATE daily_meal_plans SET status = ? WHERE id = ?').run(
        newStatus,
        existingPlan.id
      );
    } else {
      db.prepare(
        'INSERT INTO daily_meal_plans (household_id, plan_date, slot, status) VALUES (?, ?, ?, ?)'
      ).run(req.user.householdId, planDate, slot, newStatus);
    }

    db.exec('COMMIT');
    res.json({ ok: true, status: newStatus, mealIds });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.post('/:slot/finalise', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const slot = req.params.slot;
  if (!SLOTS.includes(slot)) {
    return res.status(400).json({ error: 'Invalid meal slot' });
  }

  const planDate = getTodayDate(req.body?.date);
  const {
    mealId,
    selectedVariationIds = [],
    servings = 4,
    overrideReason = '',
  } = req.body || {};

  const mealRow = db
    .prepare(
      'SELECT * FROM meals WHERE id = ? AND category = ? AND (household_id IS NULL OR household_id = ?)'
    )
    .get(Number(mealId), slot, req.user.householdId);

  if (!mealRow) {
    return res.status(404).json({ error: 'Meal not found for this category' });
  }

  const numServings = Math.max(1, Math.min(30, Number(servings) || 4));
  const cleanVarIds = Array.isArray(selectedVariationIds)
    ? selectedVariationIds.map(Number).filter(Number.isInteger)
    : [];

  const slotPrefs = db
    .prepare(
      'SELECT user_id, meal_id FROM meal_preferences WHERE household_id = ? AND plan_date = ? AND slot = ?'
    )
    .all(req.user.householdId, planDate, slot);

  const satisfiedUserIds = slotPrefs
    .filter((p) => p.meal_id === mealRow.id)
    .map((p) => p.user_id);

  const totalMembersCount = db
    .prepare('SELECT COUNT(*) as cnt FROM users WHERE household_id = ?')
    .get(req.user.householdId).cnt;

  db.exec('BEGIN');
  try {
    const existingPlan = db
      .prepare(
        'SELECT * FROM daily_meal_plans WHERE household_id = ? AND plan_date = ? AND slot = ?'
      )
      .get(req.user.householdId, planDate, slot);

    if (existingPlan) {
      db.prepare(
        `UPDATE daily_meal_plans
         SET finalised_meal_id = ?, selected_variation_ids_json = ?, servings = ?,
             status = 'meal_finalised', override_reason = ?, finalised_by = ?, finalised_at = datetime('now')
         WHERE id = ?`
      ).run(
        mealRow.id,
        JSON.stringify(cleanVarIds),
        numServings,
        String(overrideReason || '').trim(),
        req.user.id,
        existingPlan.id
      );
    } else {
      db.prepare(
        `INSERT INTO daily_meal_plans (
          household_id, plan_date, slot, finalised_meal_id, selected_variation_ids_json,
          servings, status, override_reason, finalised_by, finalised_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'meal_finalised', ?, ?, datetime('now'))`
      ).run(
        req.user.householdId,
        planDate,
        slot,
        mealRow.id,
        JSON.stringify(cleanVarIds),
        numServings,
        String(overrideReason || '').trim(),
        req.user.id
      );
    }

    // Retain selection history for Fairness-Based Meal Rotation (prevent duplicate for same date/slot)
    db.prepare(
      'DELETE FROM meal_selection_history WHERE household_id = ? AND plan_date = ? AND slot = ?'
    ).run(req.user.householdId, planDate, slot);

    db.prepare(
      `INSERT INTO meal_selection_history (
        household_id, plan_date, slot, meal_id, meal_name,
        satisfied_user_ids_json, total_members_count, finalised_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user.householdId,
      planDate,
      slot,
      mealRow.id,
      mealRow.name,
      JSON.stringify(satisfiedUserIds),
      totalMembersCount,
      req.user.id
    );

    db.exec('COMMIT');
    res.json({ ok: true, status: 'meal_finalised' });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.post(
  '/:slot/confirm-consumption',
  requireAuth,
  requireHousehold,
  requireCookOrAdmin,
  (req, res) => {
    const slot = req.params.slot;
    if (!SLOTS.includes(slot)) {
      return res.status(400).json({ error: 'Invalid meal slot' });
    }

    const planDate = getTodayDate(req.body?.date);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];

    const plan = db
      .prepare(
        'SELECT * FROM daily_meal_plans WHERE household_id = ? AND plan_date = ? AND slot = ?'
      )
      .get(req.user.householdId, planDate, slot);

    if (!plan || plan.status !== 'meal_finalised') {
      return res
        .status(400)
        .json({ error: 'Meal must be in finalised status before confirming consumption' });
    }

    const pantryItems = db
      .prepare('SELECT * FROM pantry_items WHERE household_id = ?')
      .all(req.user.householdId);
    const pantryMap = new Map(pantryItems.map((p) => [normalizeName(p.name), p]));

    // Validate quantities before deducting inventory
    const updates = [];
    for (const item of items) {
      const name = String(item.ingredientName || '').trim();
      const actualQty = Number(item.actualQty || 0);
      if (!name) continue;
      if (!Number.isFinite(actualQty) || actualQty < 0) {
        return res
          .status(400)
          .json({ error: `Invalid consumption quantity for ${name}` });
      }
      if (actualQty === 0) continue;

      const pantry = pantryMap.get(normalizeName(name));
      if (!pantry) {
        return res.status(400).json({
          error: `"${name}" is not in the pantry. Set actual usage to 0 or add it to the pantry first.`,
        });
      }
      if (pantry.quantity + 1e-6 < actualQty) {
        return res.status(400).json({
          error: `Insufficient pantry stock for "${pantry.name}" (available: ${pantry.quantity} ${pantry.unit}, requested: ${actualQty})`,
        });
      }
      updates.push({
        pantryId: pantry.id,
        newQty: Math.max(0, Number((pantry.quantity - actualQty).toFixed(2))),
      });
    }

    db.exec('BEGIN');
    try {
      const updateStmt = db.prepare(
        "UPDATE pantry_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?"
      );
      for (const u of updates) {
        updateStmt.run(u.newQty, u.pantryId);
      }

      db.prepare(
        'INSERT INTO consumption_logs (household_id, plan_id, meal_id, confirmed_by, items_json) VALUES (?, ?, ?, ?, ?)'
      ).run(
        req.user.householdId,
        plan.id,
        plan.finalised_meal_id,
        req.user.id,
        JSON.stringify(items)
      );

      db.prepare(
        "UPDATE daily_meal_plans SET status = 'meal_prepared', prepared_at = datetime('now') WHERE id = ?"
      ).run(plan.id);

      db.exec('COMMIT');
      res.json({ ok: true, status: 'meal_prepared' });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
);

export default router;
