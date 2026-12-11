import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lock, Plus, Search, ShieldAlert, ShoppingBasket, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { useApp } from '../context/AppContext';
import { FairnessMetrics, Meal, MealIngredient, MealSlot, SlotPlanData } from '../types';
import { MealFinder } from '../components/MealFinder';
import { MealCard } from '../components/MealCard';
import { Modal } from '../components/Modal';

interface MealsPageProps {
  activeSlot: MealSlot;
  onChangeSlot: (slot: MealSlot) => void;
}

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner'];

export const MealsPage: React.FC<MealsPageProps> = ({ activeSlot, onChangeSlot }) => {
  const { user, t, notify } = useApp();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [slotPlans, setSlotPlans] = useState<Record<MealSlot, SlotPlanData> | null>(null);
  const [fairness, setFairness] = useState<FairnessMetrics | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // Inspect Missing Ingredients Modal
  const [inspectMeal, setInspectMeal] = useState<Meal | null>(null);

  // Finalise Modal State
  const [finalisingMeal, setFinalisingMeal] = useState<Meal | null>(null);
  const [servings, setServings] = useState(4);
  const [selectedVariationIds, setSelectedVariationIds] = useState<number[]>([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [submittingFinalise, setSubmittingFinalise] = useState(false);

  // Add Custom Meal Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<MealSlot>(activeSlot);
  const [customDesc, setCustomDesc] = useState('');
  const [customAllergens, setCustomAllergens] = useState('');
  const [customAllergensUnknown, setCustomAllergensUnknown] = useState(false);
  const [customIngredients, setCustomIngredients] = useState<MealIngredient[]>([
    { name: '', quantity: 100, unit: 'g' },
  ]);
  const [submittingCustom, setSubmittingCustom] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [mealsRes, plansRes] = await Promise.all([
        apiFetch<{ meals: Meal[]; fairness: FairnessMetrics }>('/api/meals'),
        apiFetch<{ slots: Record<MealSlot, SlotPlanData> }>('/api/plans/today'),
      ]);
      setMeals(mealsRes.meals);
      setFairness(mealsRes.fairness);
      setSlotPlans(plansRes.slots);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentPlan = slotPlans?.[activeSlot];
  const myPrefIds = currentPlan?.myPreferenceMealIds || [];
  const isPlanLocked =
    currentPlan?.status === 'meal_finalised' || currentPlan?.status === 'meal_prepared';
  const canCook = Boolean(user?.permissions.canFinaliseMeals);

  const handleTogglePreference = async (meal: Meal) => {
    if (isPlanLocked) return;
    const exists = myPrefIds.includes(meal.id);
    const nextIds = exists ? myPrefIds.filter((id) => id !== meal.id) : [...myPrefIds, meal.id];

    try {
      await apiFetch(`/api/plans/${activeSlot}/preferences`, {
        method: 'PUT',
        body: JSON.stringify({ mealIds: nextIds }),
      });
      await loadData();
      notify(exists ? 'Removed from preferences' : 'Added to your preferences', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const openFinaliseModal = (meal: Meal) => {
    setFinalisingMeal(meal);
    setServings(meal.servingsDefault || 4);
    const autoVars =
      meal.allergySafety?.safeWithOptionFor
        .map((s) => s.safeVariation?.id)
        .filter((id): id is number => Boolean(id)) || [];
    setSelectedVariationIds(Array.from(new Set(autoVars)));
    setOverrideReason('');
  };

  const handleFinaliseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalisingMeal) return;
    setSubmittingFinalise(true);
    try {
      await apiFetch(`/api/plans/${activeSlot}/finalise`, {
        method: 'POST',
        body: JSON.stringify({
          mealId: finalisingMeal.id,
          selectedVariationIds,
          servings,
          overrideReason,
        }),
      });
      notify(`${finalisingMeal.name} finalised for ${t.slots[activeSlot]}!`, 'success');
      setFinalisingMeal(null);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSubmittingFinalise(false);
    }
  };

  const handleAddMissingToShopping = async (meal: Meal) => {
    const missing = meal.feasibility?.missingIngredients || [];
    if (!missing.length) return;
    try {
      await apiFetch('/api/pantry/shopping-list', {
        method: 'POST',
        body: JSON.stringify({
          items: missing.map((m) => ({
            ingredientName: m.name,
            quantity: m.shortfallQty,
            unit: m.unit,
          })),
        }),
      });
      notify(`Added ${missing.length} missing ingredient(s) to shopping list`, 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleAddCustomMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCustom(true);
    try {
      const allergens = customAllergens
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const ingredients = customIngredients.filter((i) => i.name.trim().length > 0);
      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          name: customName,
          category: customCategory,
          description: customDesc,
          allergens,
          allergensUnknown: customAllergensUnknown,
          ingredients,
        }),
      });
      notify('Custom meal added!', 'success');
      setShowAddModal(false);
      setCustomName('');
      setCustomDesc('');
      setCustomAllergens('');
      setCustomAllergensUnknown(false);
      setCustomIngredients([{ name: '', quantity: 100, unit: 'g' }]);
      await loadData();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSubmittingCustom(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const slotMeals = meals.filter(
    (m) =>
      m.category === activeSlot &&
      (!q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q))
  );

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#2C2A29]">{t.meals.title}</h1>
          <p className="text-xs text-[#6B6560] mt-0.5">
            Tap any meal to view missing ingredients.
          </p>
        </div>
        {canCook && (
          <button
            type="button"
            onClick={() => {
              setCustomCategory(activeSlot);
              setShowAddModal(true);
            }}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.meals.addCustomMeal}</span>
          </button>
        )}
      </header>

      {/* Breakfast / Lunch / Dinner Pills */}
      <div className="flex gap-2">
        {SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            onClick={() => onChangeSlot(slot)}
            className={`flex-1 min-w-0 [overflow-wrap:anywhere] min-h-[42px] rounded-2xl text-xs sm:text-sm font-semibold border transition-colors ${
              activeSlot === slot
                ? 'bg-[#C86D51] text-white border-[#C86D51] shadow-xs'
                : 'bg-white text-[#6B6560] border-[#E5DDD0] hover:text-[#2C2A29]'
            }`}
          >
            {t.slots[slot]}
          </button>
        ))}
      </div>

      {!loading && <MealFinder key={activeSlot} slot={activeSlot} meals={meals} onInspect={setInspectMeal} />}

      {/* Search Bar & Color Legend */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-[#6B6560] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.slots[activeSlot]+' · '+t.call.find}
            className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-[#E5DDD0] bg-white text-sm focus:outline-none focus:border-[#C86D51]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B6560] px-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#5E7E63]" /> 0 {t.meals.missing}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C78A3B]" /> 1–2 {t.meals.missing}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B84A39]" /> 3+ {t.meals.missing}
          </span>
        </div>
      </div>

      {/* Locked Banner */}
      {isPlanLocked && currentPlan?.finalisedMeal && (
        <div className="bg-[#C86D51]/10 border border-[#C86D51]/30 rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#A85339]">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            <strong>{currentPlan.finalisedMeal.name}</strong> · {t.home.finalisedMeal} · 
            {t.slots[activeSlot]}.
          </span>
        </div>
      )}

      {/* Meal List (Mobile-first grid, no images) */}
      {loading ? (
        <div className="p-8 text-center text-sm text-[#6B6560]">{t.common.loading}</div>
      ) : slotMeals.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5DDD0] p-6 text-center text-sm text-[#6B6560]">
          No meals match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {slotMeals.map((meal) => (
            <MealCard
              key={meal.id}
              meal={meal}
              isSelectedPref={myPrefIds.includes(meal.id)}
              isFinalised={currentPlan?.finalisedMeal?.id === meal.id}
              isPlanLocked={isPlanLocked}
              canFinalise={canCook}
              onInspect={() => setInspectMeal(meal)}
              onTogglePref={() => handleTogglePreference(meal)}
              onFinalise={() => openFinaliseModal(meal)}
            />
          ))}
        </div>
      )}

      {/* Inspect Missing Ingredients Modal */}
      <Modal
        open={inspectMeal !== null}
        onClose={() => setInspectMeal(null)}
        title={inspectMeal?.name || ''}
      >
        {inspectMeal && (
          <div className="space-y-4">
            <p className="text-sm text-[#6B6560]">{inspectMeal.description}</p>

            {/* Missing Ingredients */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#2C2A29] flex items-center gap-1.5">
                  <ShoppingBasket className="w-4 h-4 text-[#C86D51]" />
                  Missing Ingredients ({inspectMeal.feasibility?.missingIngredients.length || 0})
                </h4>
                {canCook && (inspectMeal.feasibility?.missingIngredients.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => handleAddMissingToShopping(inspectMeal)}
                    className="text-xs font-semibold text-[#C86D51] hover:underline"
                  >
                    + {t.pantry.shoppingList}
                  </button>
                )}
              </div>

              {(inspectMeal.feasibility?.missingIngredients.length || 0) === 0 ? (
                <div className="bg-[#E9F0EA] text-[#3F5C44] border border-[#C6D9C9] rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  All required ingredients are available in the pantry!
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {inspectMeal.feasibility?.missingIngredients.map((m) => (
                    <li
                      key={m.name}
                      className="bg-[#FCECE9]/70 border border-[#E8BEB6] rounded-xl px-3 py-2 text-xs flex items-center justify-between"
                    >
                      <span className="font-semibold text-[#2C2A29]">{m.name}</span>
                      <span className="text-[#B84A39] font-medium">
                        Need {m.shortfallQty} {m.unit} (have {m.availableQty})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Available Ingredients */}
            {(inspectMeal.feasibility?.availableIngredients.length || 0) > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#3F5C44]">
                  In Pantry ({inspectMeal.feasibility?.availableIngredients.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {inspectMeal.feasibility?.availableIngredients.map((a) => (
                    <span
                      key={a.name}
                      className="px-2.5 py-1 rounded-full text-xs bg-[#E9F0EA]/70 text-[#3F5C44] border border-[#C6D9C9]"
                    >
                      {a.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Allergens */}
            {inspectMeal.allergens.length > 0 && (
              <p className="text-xs text-[#6B6560]">
                Allergens:{' '}
                <strong className="text-[#B84A39] capitalize">
                  {inspectMeal.allergens.join(', ')}
                </strong>
              </p>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isPlanLocked || inspectMeal.isSafeForCurrentUser === false}
                onClick={() => {
                  handleTogglePreference(inspectMeal);
                  setInspectMeal(null);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#5E7E63] text-white text-xs font-semibold disabled:opacity-50"
              >
                {myPrefIds.includes(inspectMeal.id) ? 'Remove Preference' : t.meals.addToMyPrefs}
              </button>
              {canCook && (
                <button
                  type="button"
                  onClick={() => {
                    const m = inspectMeal;
                    setInspectMeal(null);
                    openFinaliseModal(m);
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] text-white text-xs font-semibold"
                >
                  {t.meals.finaliseThisMeal}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Finalise Meal Modal */}
      <Modal
        open={finalisingMeal !== null}
        onClose={() => setFinalisingMeal(null)}
        title={`Finalise ${finalisingMeal?.name || ''}`}
      >
        {finalisingMeal && (
          <form onSubmit={handleFinaliseSubmit} className="space-y-4">
            {finalisingMeal.allergySafety &&
              finalisingMeal.allergySafety.unsafeFor.length > 0 && (
                <div className="bg-[#FCECE9] border border-[#E8BEB6] rounded-xl p-3 text-xs text-[#B84A39] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t.meals.allergyWarning}</p>
                    <p>
                      Unsafe for:{' '}
                      {finalisingMeal.allergySafety.unsafeFor
                        .map((u) => `${u.displayName} (${u.conflictingAllergens.join(', ')})`)
                        .join('; ')}
                    </p>
                  </div>
                </div>
              )}

            {fairness && fairness.underrepresentedNames.length > 0 && (
              <p className="text-xs text-[#9A631D] bg-[#FBF3E4] border border-[#EAD4AE] rounded-xl px-3 py-2">
                Fairness note: Underrepresented recently:{' '}
                <strong>{fairness.underrepresentedNames.join(', ')}</strong>
              </p>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                {t.home.servingsLabel}
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
            </div>

            {finalisingMeal.variations.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#6B6560]">
                  Meal Variations & Allergen-Free Options
                </label>
                {finalisingMeal.variations.map((v) => {
                  const checked = selectedVariationIds.includes(v.id);
                  return (
                    <label
                      key={v.id}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer text-xs ${
                        v.isAllergenFreeOption
                          ? 'bg-[#E9F0EA]/60 border-[#C6D9C9]'
                          : 'bg-[#FAF7F2] border-[#E5DDD0]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedVariationIds((prev) =>
                            checked ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                          )
                        }
                        className="mt-0.5 accent-[#C86D51]"
                      />
                      <div>
                        <p className="font-semibold text-[#2C2A29]">
                          {v.name}{' '}
                          {v.isAllergenFreeOption && (
                            <span className="text-[#3F5C44] font-bold">(Allergen-Free Option)</span>
                          )}
                        </p>
                        <p className="text-[#6B6560] mt-0.5">{v.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                {t.home.overrideNote} (optional)
              </label>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Using fresh batter before it spoils"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFinalisingMeal(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submittingFinalise}
                className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white text-sm font-semibold disabled:opacity-60"
              >
                {submittingFinalise ? t.common.loading : t.meals.finaliseThisMeal}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Custom Meal Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={t.meals.addCustomMeal}
      >
        <form onSubmit={handleAddCustomMeal} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">Meal Name</label>
            <input
              type="text"
              required
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Vegetable Upma"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">Category</label>
            <select
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value as MealSlot)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            >
              {SLOTS.map((s) => (
                <option key={s} value={s}>
                  {t.slots[s]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">Description</label>
            <textarea
              rows={2}
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder="Short description..."
              className="w-full p-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">
              Known Allergens (comma-separated)
            </label>
            <input
              type="text"
              value={customAllergens}
              onChange={(e) => setCustomAllergens(e.target.value)}
              placeholder="e.g. dairy, peanuts"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-[#6B6560] mt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={customAllergensUnknown}
                onChange={(e) => setCustomAllergensUnknown(e.target.checked)}
                className="accent-[#C86D51]"
              />
              <span>{t.meals.unknownAllergens}</span>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#6B6560]">{t.call.ingredients}</label>
              <button
                type="button"
                onClick={() =>
                  setCustomIngredients([
                    ...customIngredients,
                    { name: '', quantity: 100, unit: 'g' },
                  ])
                }
                className="text-xs font-semibold text-[#C86D51]"
              >
                + Add row
              </button>
            </div>
            {customIngredients.map((ing, idx) => (
              <div key={idx} className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="Ingredient"
                  value={ing.name}
                  onChange={(e) => {
                    const next = [...customIngredients];
                    next[idx].name = e.target.value;
                    setCustomIngredients(next);
                  }}
                  className="flex-1 min-h-[38px] px-2.5 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] text-xs"
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={ing.quantity}
                  onChange={(e) => {
                    const next = [...customIngredients];
                    next[idx].quantity = Number(e.target.value);
                    setCustomIngredients(next);
                  }}
                  className="w-16 min-h-[38px] px-2 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] text-xs"
                />
                <input
                  type="text"
                  value={ing.unit}
                  onChange={(e) => {
                    const next = [...customIngredients];
                    next[idx].unit = e.target.value;
                    setCustomIngredients(next);
                  }}
                  className="w-14 min-h-[38px] px-2 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] text-xs"
                />
                {customIngredients.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustomIngredients(customIngredients.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 text-[#B84A39]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submittingCustom}
              className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] text-white text-sm font-semibold"
            >
              {submittingCustom ? t.common.loading : t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
