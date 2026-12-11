import { findMeal } from '../mealFinder.js';
import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireCookOrAdmin, requireHousehold } from '../auth.js';
import {
  computeFairnessMetrics,
  evaluateAllergySafety,
  evaluateFeasibility,
  hydrateMeals,
  normalizeName,
} from '../intelligence.js';

const router = express.Router();

export function getHouseholdMembersWithAllergies(householdId) {
  const members = db
    .prepare('SELECT id, username, display_name, role, is_cook FROM users WHERE household_id = ?')
    .all(householdId);
  const allergies = db
    .prepare('SELECT user_id, allergen FROM member_allergies WHERE household_id = ?')
    .all(householdId);
  const map = new Map();
  for (const a of allergies) {
    if (!map.has(a.user_id)) map.set(a.user_id, []);
    map.get(a.user_id).push(a.allergen);
  }
  return members.map((m) => ({
    id: m.id,
    username: m.username,
    displayName: m.display_name,
    role: m.role,
    isCook: Boolean(m.is_cook),
    allergies: map.get(m.id) || [],
  }));
}

router.post('/voice', requireAuth, requireHousehold, express.raw({type:'audio/wav',limit:800044}), (req, res) =>
  findMeal(req, res, getHouseholdMembersWithAllergies(req.user.householdId))
);

router.post('/find', requireAuth, requireHousehold, (req, res) =>
  findMeal(req, res, getHouseholdMembersWithAllergies(req.user.householdId))
);

router.get('/', requireAuth, requireHousehold, (req, res) => {
  const date = String(req.query.date || new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date()));
  const rawMeals = db
    .prepare(
      'SELECT * FROM meals WHERE household_id IS NULL OR household_id = ? ORDER BY is_seeded ASC, id ASC'
    )
    .all(req.user.householdId);

  const meals = hydrateMeals(rawMeals);
  const pantryItems = db
    .prepare('SELECT * FROM pantry_items WHERE household_id = ?')
    .all(req.user.householdId);
  const members = getHouseholdMembersWithAllergies(req.user.householdId);
  const fairness = computeFairnessMetrics(req.user.householdId, members);
  const underrepSet = new Set(fairness.underrepresentedUserIds);

  const prefs = db
    .prepare('SELECT * FROM meal_preferences WHERE household_id = ? AND plan_date = ?')
    .all(req.user.householdId, date);

  const prefsByMeal = new Map();
  for (const p of prefs) {
    if (!prefsByMeal.has(p.meal_id)) prefsByMeal.set(p.meal_id, []);
    prefsByMeal.get(p.meal_id).push(p.user_id);
  }

  const enriched = meals.map((meal) => {
    const feasibility = evaluateFeasibility(meal, pantryItems);
    const allergySafety = evaluateAllergySafety(meal, members);
    const preferredByUserIds = prefsByMeal.get(meal.id) || [];
    const satisfiesUnderrepresented = preferredByUserIds.filter((uid) => underrepSet.has(uid));
    const currentUserSafety = evaluateAllergySafety(
      meal,
      members.filter((m) => m.id === req.user.id)
    );

    return {
      ...meal,
      feasibility,
      allergySafety,
      isSafeForCurrentUser: currentUserSafety.isSafeForAll,
      currentUserAllergyConflict: currentUserSafety.unsafeFor[0] || null,
      preferredByUserIds,
      fairness: {
        satisfiesUnderrepresentedIds: satisfiesUnderrepresented,
        isFairnessRecommended:
          allergySafety.isSafeForAll &&
          (satisfiesUnderrepresented.length > 0 || fairness.underrepresentedUserIds.length === 0),
      },
    };
  });

  // Sort: Safe + Ready first, then Safe + Missing, then Unsafe/Unknown
  enriched.sort((a, b) => {
    const scoreA =
      (a.isSafeForCurrentUser ? 100 : 0) +
      (a.allergySafety.isSafeForAll ? 50 : 0) +
      (a.feasibility.isReady ? 25 : 0) +
      a.fairness.satisfiesUnderrepresentedIds.length * 10;
    const scoreB =
      (b.isSafeForCurrentUser ? 100 : 0) +
      (b.allergySafety.isSafeForAll ? 50 : 0) +
      (b.feasibility.isReady ? 25 : 0) +
      b.fairness.satisfiesUnderrepresentedIds.length * 10;
    return scoreB - scoreA;
  });

  res.json({ meals: enriched, fairness });
});

router.post('/', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const {
    name,
    category,
    description = '',
    imageUrl = '',
    baseGroup = null,
    baseName = null,
    prepTimeMins = 25,
    servingsDefault = 4,
    allergens = [],
    allergensUnknown = false,
    ingredients = [],
    variations = [],
  } = req.body || {};

  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Meal name is required' });
  }
  if (!['breakfast', 'lunch', 'dinner'].includes(category)) {
    return res.status(400).json({ error: 'Category must be breakfast, lunch, or dinner' });
  }

  const cleanAllergens = Array.isArray(allergens)
    ? allergens.map(normalizeName).filter(Boolean)
    : [];

  db.exec('BEGIN');
  try {
    const mRes = db
      .prepare(
        `INSERT INTO meals (
          household_id, name, category, description, image_url,
          base_group, base_name, prep_time_mins, servings_default,
          allergens_json, allergens_unknown, is_seeded, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        req.user.householdId,
        cleanName,
        category,
        String(description || '').trim(),
        String(imageUrl || '').trim(),
        baseGroup ? String(baseGroup).trim() : null,
        baseName ? String(baseName).trim() : null,
        Number(prepTimeMins) || 25,
        Number(servingsDefault) || 4,
        JSON.stringify(cleanAllergens),
        allergensUnknown ? 1 : 0,
        req.user.id
      );

    const mealId = Number(mRes.lastInsertRowid);

    if (Array.isArray(ingredients)) {
      const insertIng = db.prepare(
        'INSERT INTO meal_ingredients (meal_id, ingredient_name, quantity, unit, is_optional) VALUES (?, ?, ?, ?, ?)'
      );
      for (const ing of ingredients) {
        const ingName = String(ing.name || '').trim();
        if (!ingName) continue;
        insertIng.run(
          mealId,
          ingName,
          Number(ing.quantity) || 1,
          String(ing.unit || 'pcs').trim(),
          ing.isOptional ? 1 : 0
        );
      }
    }

    if (Array.isArray(variations)) {
      const insertVar = db.prepare(
        `INSERT INTO meal_variations (
          meal_id, name, description, allergens_json, excludes_allergens_json,
          is_allergen_free_option, extra_ingredients_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const v of variations) {
        const vName = String(v.name || '').trim();
        if (!vName) continue;
        insertVar.run(
          mealId,
          vName,
          String(v.description || '').trim(),
          JSON.stringify((v.allergens || []).map(normalizeName).filter(Boolean)),
          JSON.stringify((v.excludesAllergens || []).map(normalizeName).filter(Boolean)),
          v.isAllergenFreeOption ? 1 : 0,
          JSON.stringify(v.extraIngredients || [])
        );
      }
    }

    db.exec('COMMIT');
    const createdRow = db.prepare('SELECT * FROM meals WHERE id = ?').get(mealId);
    res.status(201).json({ meal: hydrateMeals([createdRow])[0] });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.delete('/:id', requireAuth, requireHousehold, requireCookOrAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM meals WHERE id = ? AND household_id = ? AND is_seeded = 0')
    .get(id, req.user.householdId);
  if (!existing) {
    return res.status(404).json({ error: 'Custom meal not found or cannot be deleted' });
  }
  db.prepare('DELETE FROM meals WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
