import { db } from './db.js';

export function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function toBaseUnit(qty, unit) {
  const u = normalizeName(unit);
  if (u === 'kg') return { qty: qty * 1000, unit: 'g' };
  if (u === 'l' || u === 'liter' || u === 'liters') return { qty: qty * 1000, unit: 'ml' };
  return { qty, unit: u };
}

export function hydrateMeals(mealRows) {
  if (!mealRows.length) return [];
  const mealIds = mealRows.map((m) => m.id);
  const placeholders = mealIds.map(() => '?').join(',');

  const ingredients = db
    .prepare(`SELECT * FROM meal_ingredients WHERE meal_id IN (${placeholders}) ORDER BY id ASC`)
    .all(...mealIds);

  const variations = db
    .prepare(`SELECT * FROM meal_variations WHERE meal_id IN (${placeholders}) ORDER BY id ASC`)
    .all(...mealIds);

  const ingByMeal = new Map();
  for (const ing of ingredients) {
    if (!ingByMeal.has(ing.meal_id)) ingByMeal.set(ing.meal_id, []);
    ingByMeal.get(ing.meal_id).push({
      id: ing.id,
      name: ing.ingredient_name,
      quantity: ing.quantity,
      unit: ing.unit,
      isOptional: Boolean(ing.is_optional),
    });
  }

  const varByMeal = new Map();
  for (const v of variations) {
    if (!varByMeal.has(v.meal_id)) varByMeal.set(v.meal_id, []);
    varByMeal.get(v.meal_id).push({
      id: v.id,
      name: v.name,
      description: v.description,
      allergens: JSON.parse(v.allergens_json || '[]'),
      excludesAllergens: JSON.parse(v.excludes_allergens_json || '[]'),
      isAllergenFreeOption: Boolean(v.is_allergen_free_option),
      extraIngredients: JSON.parse(v.extra_ingredients_json || '[]'),
    });
  }

  return mealRows.map((m) => ({
    id: m.id,
    householdId: m.household_id,
    name: m.name,
    category: m.category,
    description: m.description,
    imageUrl: m.image_url,
    baseGroup: m.base_group,
    baseName: m.base_name,
    prepTimeMins: m.prep_time_mins,
    servingsDefault: m.servings_default,
    allergens: JSON.parse(m.allergens_json || '[]'),
    allergensUnknown: Boolean(m.allergens_unknown),
    isSeeded: Boolean(m.is_seeded),
    createdBy: m.created_by,
    ingredients: ingByMeal.get(m.id) || [],
    variations: varByMeal.get(m.id) || [],
  }));
}

/**
 * Feature 1: Ingredient-Based Meal Feasibility
 */
export function evaluateFeasibility(meal, pantryItems) {
  const pantryMap = new Map();
  for (const p of pantryItems) {
    pantryMap.set(normalizeName(p.name), p);
  }

  const missingIngredients = [];
  const availableIngredients = [];

  for (const ing of meal.ingredients) {
    if (ing.isOptional) continue;
    const key = normalizeName(ing.name);
    const pantry = pantryMap.get(key);

    if (!pantry || pantry.quantity <= 0) {
      missingIngredients.push({
        name: ing.name,
        requiredQty: ing.quantity,
        availableQty: 0,
        shortfallQty: ing.quantity,
        unit: ing.unit,
      });
      continue;
    }

    const reqNorm = toBaseUnit(ing.quantity, ing.unit);
    const panNorm = toBaseUnit(pantry.quantity, pantry.unit);

    if (reqNorm.unit === panNorm.unit) {
      if (panNorm.qty + 1e-6 < reqNorm.qty) {
        const shortfallBase = reqNorm.qty - panNorm.qty;
        const shortfall =
          normalizeName(ing.unit) === 'kg' || normalizeName(ing.unit) === 'l'
            ? Number((shortfallBase / 1000).toFixed(2))
            : Number(shortfallBase.toFixed(2));
        missingIngredients.push({
          name: ing.name,
          requiredQty: ing.quantity,
          availableQty: pantry.quantity,
          shortfallQty: shortfall,
          unit: ing.unit,
        });
      } else {
        availableIngredients.push({
          name: ing.name,
          requiredQty: ing.quantity,
          availableQty: pantry.quantity,
          unit: ing.unit,
        });
      }
    } else {
      // Different units (e.g. pcs vs g): if pantry has positive stock, treat as available
      availableIngredients.push({
        name: ing.name,
        requiredQty: ing.quantity,
        availableQty: pantry.quantity,
        unit: pantry.unit,
      });
    }
  }

  return {
    status: missingIngredients.length === 0 ? 'ready' : 'missing_ingredients',
    isReady: missingIngredients.length === 0,
    missingIngredients,
    availableIngredients,
  };
}

/**
 * Section 6: Allergy Handling – Critical Constraint
 * Strict restriction: never recommend a meal containing a member's allergen unless
 * an explicitly defined allergen-free preparation option exists for that allergen.
 */
export function evaluateAllergySafety(meal, membersWithAllergies) {
  const mealAllergens = new Set(meal.allergens.map(normalizeName));
  const memberConflicts = [];

  for (const member of membersWithAllergies) {
    const memberAllergens = (member.allergies || []).map(normalizeName);
    if (memberAllergens.length === 0) continue;

    if (meal.allergensUnknown) {
      memberConflicts.push({
        userId: member.id,
        displayName: member.displayName,
        conflictingAllergens: memberAllergens,
        reason: 'Allergen information for this meal is incomplete or unknown',
        safeVariation: null,
        isSafe: false,
      });
      continue;
    }

    const conflicts = memberAllergens.filter((a) => mealAllergens.has(a));
    if (conflicts.length > 0) {
      // Check for an explicitly defined allergen-free variation
      const safeVar = meal.variations.find((v) => {
        if (!v.isAllergenFreeOption) return false;
        const excluded = new Set(v.excludesAllergens.map(normalizeName));
        const varAllergens = new Set(v.allergens.map(normalizeName));
        const coversAll = conflicts.every((c) => excluded.has(c));
        const introducesNone = memberAllergens.every((ma) => !varAllergens.has(ma));
        return coversAll && introducesNone;
      });

      memberConflicts.push({
        userId: member.id,
        displayName: member.displayName,
        conflictingAllergens: conflicts,
        reason: safeVar
          ? `Requires explicit allergen-free option: ${safeVar.name}`
          : `Contains ${conflicts.join(', ')}`,
        safeVariation: safeVar ? { id: safeVar.id, name: safeVar.name } : null,
        isSafe: Boolean(safeVar),
      });
    }
  }

  const unsafeFor = memberConflicts.filter((c) => !c.isSafe);
  const safeWithOptionFor = memberConflicts.filter((c) => c.isSafe);

  return {
    isSafeForAll: !meal.allergensUnknown && unsafeFor.length === 0,
    allergensUnknown: Boolean(meal.allergensUnknown),
    unsafeFor,
    safeWithOptionFor,
  };
}

/**
 * Feature 2: Fairness-Based Meal Rotation
 */
export function computeFairnessMetrics(householdId, members) {
  const history = db
    .prepare(
      `SELECT * FROM meal_selection_history
       WHERE household_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 21`
    )
    .all(householdId);

  const memberStats = members.map((m) => {
    let satisfiedCount = 0;
    const totalMeals = history.length;
    for (const h of history) {
      const satisfiedIds = JSON.parse(h.satisfied_user_ids_json || '[]');
      if (satisfiedIds.includes(m.id)) {
        satisfiedCount += 1;
      }
    }
    const rate = totalMeals > 0 ? satisfiedCount / totalMeals : 1;
    return {
      userId: m.id,
      displayName: m.displayName,
      satisfiedCount,
      totalMeals,
      satisfactionRate: Number((rate * 100).toFixed(0)),
    };
  });

  const avgRate =
    memberStats.length > 0
      ? memberStats.reduce((sum, s) => sum + s.satisfactionRate, 0) / memberStats.length
      : 100;

  const underrepresented = memberStats
    .filter((s) => s.totalMeals > 0 && s.satisfactionRate < avgRate)
    .sort((a, b) => a.satisfactionRate - b.satisfactionRate);

  return {
    recentHistoryCount: history.length,
    averageSatisfactionRate: Number(avgRate.toFixed(0)),
    memberStats,
    underrepresentedUserIds: underrepresented.map((u) => u.userId),
    underrepresentedNames: underrepresented.map((u) => u.displayName),
  };
}

/**
 * Feature 3: Common Base, Multiple Meal Variations
 */
export function computeCommonBaseSuggestions(meals, slotPreferences, membersWithAllergies) {
  const prefsByMeal = new Map();
  for (const p of slotPreferences) {
    if (!prefsByMeal.has(p.meal_id)) prefsByMeal.set(p.meal_id, []);
    prefsByMeal.get(p.meal_id).push(p.user_id);
  }

  const memberMap = new Map(membersWithAllergies.map((m) => [m.id, m]));
  const baseGroups = new Map();

  for (const meal of meals) {
    if (!meal.baseGroup) continue;
    if (!baseGroups.has(meal.baseGroup)) {
      baseGroups.set(meal.baseGroup, {
        baseGroup: meal.baseGroup,
        baseName: meal.baseName || meal.baseGroup,
        meals: [],
        preferredByUserIds: new Set(),
      });
    }
    const g = baseGroups.get(meal.baseGroup);
    g.meals.push(meal);
    for (const uid of prefsByMeal.get(meal.id) || []) {
      g.preferredByUserIds.add(uid);
    }
  }

  const suggestions = [];
  for (const group of baseGroups.values()) {
    // Only suggest if it covers >= 2 members or has multiple preferred meals in the same base
    const preferredMealsInGroup = group.meals.filter((m) => (prefsByMeal.get(m.id) || []).length > 0);
    if (group.preferredByUserIds.size >= 2 || preferredMealsInGroup.length >= 2) {
      const memberPlans = [];
      for (const uid of group.preferredByUserIds) {
        const member = memberMap.get(uid);
        if (!member) continue;
        const memberAllergens = new Set((member.allergies || []).map(normalizeName));

        // Find the preferred meal in this group that is safe for this member
        const matchingMeal =
          preferredMealsInGroup.find((m) => {
            const liked = (prefsByMeal.get(m.id) || []).includes(uid);
            if (!liked) return false;
            const safety = evaluateAllergySafety(m, [member]);
            return safety.isSafeForAll;
          }) || preferredMealsInGroup[0];

        if (!matchingMeal) continue;
        const safety = evaluateAllergySafety(matchingMeal, [member]);

        const safeVariations = matchingMeal.variations.filter((v) => {
          const vAllergens = v.allergens.map(normalizeName);
          return !vAllergens.some((a) => memberAllergens.has(a));
        });

        memberPlans.push({
          userId: member.id,
          displayName: member.displayName,
          preferredMealName: matchingMeal.name,
          isSafe: safety.isSafeForAll,
          safeVariations: safeVariations.map((v) => ({
            id: v.id,
            name: v.name,
            description: v.description,
            isAllergenFreeOption: v.isAllergenFreeOption,
          })),
        });
      }

      if (memberPlans.length > 0) {
        suggestions.push({
          baseGroup: group.baseGroup,
          baseName: group.baseName,
          meals: group.meals.map((m) => ({ id: m.id, name: m.name })),
          coveredMembersCount: group.preferredByUserIds.size,
          memberPlans,
        });
      }
    }
  }

  return suggestions.sort((a, b) => b.coveredMembersCount - a.coveredMembersCount);
}

/**
 * Feature 4: Automatic Inventory Deduction Estimation
 */
export function estimateConsumption(meal, servings, selectedVariationIds, pantryItems) {
  const pantryMap = new Map(pantryItems.map((p) => [normalizeName(p.name), p]));
  const scale = servings / Math.max(1, meal.servingsDefault || 4);
  const aggregated = new Map();

  for (const ing of meal.ingredients) {
    if (ing.isOptional) continue;
    const key = normalizeName(ing.name);
    const estQty = Number((ing.quantity * scale).toFixed(2));
    aggregated.set(key, {
      ingredientName: ing.name,
      estimatedQty: estQty,
      unit: ing.unit,
    });
  }

  const varSet = new Set(selectedVariationIds || []);
  for (const v of meal.variations) {
    if (!varSet.has(v.id)) continue;
    for (const extra of v.extraIngredients || []) {
      const key = normalizeName(extra.name);
      const existing = aggregated.get(key);
      const extraQty = Number((Number(extra.quantity || 1) * scale).toFixed(2));
      if (existing && normalizeName(existing.unit) === normalizeName(extra.unit || 'pcs')) {
        existing.estimatedQty = Number((existing.estimatedQty + extraQty).toFixed(2));
      } else if (!existing) {
        aggregated.set(key, {
          ingredientName: extra.name,
          estimatedQty: extraQty,
          unit: extra.unit || 'pcs',
        });
      }
    }
  }

  return Array.from(aggregated.values()).map((item) => {
    const pantry = pantryMap.get(normalizeName(item.ingredientName));
    return {
      ingredientName: item.ingredientName,
      estimatedQty: item.estimatedQty,
      actualQty: item.estimatedQty,
      currentPantryQty: pantry ? pantry.quantity : 0,
      pantryUnit: pantry ? pantry.unit : item.unit,
      unit: item.unit,
    };
  });
}
