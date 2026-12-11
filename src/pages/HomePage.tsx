import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Scale,
  ShieldAlert,
  Sparkles,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useApp } from '../context/AppContext';
import { ConsumptionEstimateItem, FairnessMetrics, MealSlot, SlotPlanData } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { KitchenCall } from '../components/KitchenCall';
import { Modal } from '../components/Modal';

interface HomePageProps {
  onNavigateToMeals: (slot: MealSlot) => void;
}

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner'];

export const HomePage: React.FC<HomePageProps> = ({ onNavigateToMeals }) => {
  const { user, household, language, t, notify } = useApp();
  const [selectedSlot, setSelectedSlot] = useState<MealSlot>('breakfast');
  const [slots, setSlots] = useState<Record<MealSlot, SlotPlanData> | null>(null);
  const [fairness, setFairness] = useState<FairnessMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  // Feature 4: Cook confirmation modal
  const [confirmSlot, setConfirmSlot] = useState<MealSlot | null>(null);
  const [consumptionItems, setConsumptionItems] = useState<ConsumptionEstimateItem[]>([]);
  const [confirming, setConfirming] = useState(false);

  const loadPlans = useCallback(async () => {
    try {
      const data = await apiFetch<{
        planDate: string;
        slots: Record<MealSlot, SlotPlanData>;
        fairness: FairnessMetrics;
      }>('/api/plans/today');
      setSlots(data.slots);
      setFairness(data.fairness);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const openConsumptionModal = (slotData: SlotPlanData) => {
    setConfirmSlot(slotData.slot);
    setConsumptionItems(slotData.estimatedConsumption.map((i) => ({ ...i })));
  };

  const handleConfirmConsumption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmSlot) return;
    setConfirming(true);
    try {
      await apiFetch(`/api/plans/${confirmSlot}/confirm-consumption`, {
        method: 'POST',
        body: JSON.stringify({
          items: consumptionItems.map((i) => ({
            ingredientName: i.ingredientName,
            actualQty: Number(i.actualQty),
            unit: i.unit,
          })),
        }),
      });
      notify(t.home.preparedDone, 'success');
      setConfirmSlot(null);
      await loadPlans();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 text-center text-sm text-[#6B6560]">{t.common.loading}</div>
    );
  }

  const canCook = Boolean(user?.permissions.canFinaliseMeals);
  const activeData = slots?.[selectedSlot];

  const getStatusDotColor = (status?: string) => {
    if (status === 'meal_prepared') return 'bg-[#5E7E63]';
    if (status === 'meal_finalised') return 'bg-[#C86D51]';
    if (status === 'preferences_submitted') return 'bg-[#C78A3B]';
    return 'bg-[#D5C9B6]';
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C86D51]">
            {household?.name}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-[#2C2A29]">{t.home.title}</h1>
        </div>
        <div className="text-[11px] text-[#6B6560] bg-white px-2.5 py-1 rounded-full border border-[#E5DDD0] shrink-0">
          {new Date().toLocaleDateString(language+'-IN', { timeZone:'Asia/Kolkata',
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })}
        </div>
      </header>
      <KitchenCall />

      {/* Breakfast / Lunch / Dinner Pills */}
      <div className="flex gap-2" role="tablist" aria-label="Daily meal slots">
        {SLOTS.map((slot) => {
          const isSelected = selectedSlot === slot;
          const slotStatus = slots?.[slot]?.status;
          return (
            <button
              key={slot}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedSlot(slot)}
              className={`flex-1 min-w-0 [overflow-wrap:anywhere] min-h-[44px] py-1 px-1 sm:px-3 rounded-2xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                isSelected
                  ? 'bg-[#C86D51] text-white border-[#C86D51] shadow-xs'
                  : 'bg-white text-[#2C2A29] border-[#E5DDD0] hover:bg-[#F3EDE2]/60'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSelected ? 'bg-white' : getStatusDotColor(slotStatus)
                }`}
              />
              <span>{t.slots[slot]}</span>
            </button>
          );
        })}
      </div>

      {/* Feature 2: Fairness-Based Meal Rotation Banner */}
      {fairness && fairness.underrepresentedNames.length > 0 && (
        <div className="bg-[#FBF3E4] border border-[#EAD4AE] rounded-2xl p-3.5 flex items-start gap-2.5">
          <Scale className="w-4 h-4 text-[#9A631D] shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-[#2C2A29]">{t.home.fairnessTitle}</p>
            <p className="text-[#6B6560] mt-0.5">
              {t.home.fairnessDesc}{' '}
              <span className="font-semibold text-[#9A631D]">
                {fairness.underrepresentedNames.join(', ')}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Active Meal Slot Card */}
      {activeData && (
        <section className="bg-white rounded-2xl border border-[#E5DDD0] overflow-hidden shadow-xs">
          {/* Section Header */}
          <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DDD0] flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#2C2A29]">
              {t.slots[selectedSlot]}
            </h2>
            <StatusBadge status={activeData.status} />
          </div>

          <div className="p-4 space-y-4">
            {/* 1. Finalised Meal */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6560] mb-2">
                {t.home.finalisedMeal}
              </p>

              {activeData.finalisedMeal ? (
                <div className="bg-[#FAF7F2] rounded-2xl border border-[#E5DDD0] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#C86D51]/12 text-[#C86D51] flex items-center justify-center shrink-0">
                        <UtensilsCrossed className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base sm:text-lg font-bold text-[#2C2A29] leading-tight">
                          {activeData.finalisedMeal.name}
                        </h3>
                        <p className="text-xs text-[#6B6560] mt-0.5">
                          {activeData.finalisedMeal.servings} {t.common.servings}
                        </p>
                      </div>
                    </div>
                  </div>

                  {activeData.finalisedMeal.selectedVariations.length > 0 && (
                    <div className="text-xs bg-white rounded-xl p-2.5 border border-[#E5DDD0]">
                      <span className="font-semibold text-[#6B6560]">
                        {t.home.variationsLabel}:{' '}
                      </span>
                      <span className="text-[#2C2A29] font-medium">
                        {activeData.finalisedMeal.selectedVariations.map((v) => v.name).join(', ')}
                      </span>
                    </div>
                  )}

                  {activeData.finalisedMeal.overrideReason && (
                    <p className="text-xs text-[#6B6560]">
                      <span className="font-semibold">{t.home.overrideNote}:</span>{' '}
                      {activeData.finalisedMeal.overrideReason}
                    </p>
                  )}

                  {activeData.finalisedMeal.allergySafety?.unsafeFor.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B84A39] bg-[#FCECE9] px-2.5 py-1.5 rounded-lg border border-[#E8BEB6]">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Allergen alert for{' '}
                        {activeData.finalisedMeal.allergySafety.unsafeFor
                          .map((u) => u.displayName)
                          .join(', ')}
                      </span>
                    </div>
                  )}

                  {/* Cook / Admin Consumption Confirmation CTA */}
                  {canCook && activeData.status === 'meal_finalised' && (
                    <button
                      type="button"
                      onClick={() => openConsumptionModal(activeData)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#5E7E63] hover:bg-[#4E6B53] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ChefHat className="w-4 h-4" />
                      {t.home.confirmConsumptionCta}
                    </button>
                  )}

                  {activeData.status === 'meal_prepared' && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F5C44]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t.home.preparedDone}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-[#FAF7F2] rounded-xl border border-dashed border-[#D5C9B6] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm text-[#6B6560]">
                    <UtensilsCrossed className="w-4 h-4 text-[#C86D51]" />
                    <span>{t.home.noFinalisedYet}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigateToMeals(selectedSlot)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#F3EDE2] hover:bg-[#E7DEC9] text-[#2C2A29] text-xs font-semibold transition-colors"
                    >
                      {t.home.selectPreferencesCta}
                    </button>
                    {canCook && (
                      <button
                        type="button"
                        onClick={() => onNavigateToMeals(selectedSlot)}
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white text-xs font-semibold transition-colors"
                      >
                        {t.home.finaliseCta}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Household Preferences */}
            <div className="pt-3 border-t border-[#E5DDD0]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6560] mb-2">
                {t.home.preferencesSection} ({activeData.submittedMembersCount}/
                {activeData.totalMembersCount})
              </p>

              {activeData.preferencesByMeal.length > 0 ? (
                <div className="space-y-2">
                  {activeData.preferencesByMeal.map((pref) => (
                    <div
                      key={pref.mealId}
                      className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#2C2A29] truncate">
                          {pref.mealName}
                        </p>
                        <p className="text-xs text-[#6B6560] truncate">
                          {pref.users.map((u) => u.displayName).join(', ')}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white border border-[#E5DDD0] text-[#C86D51]">
                        {pref.users.length}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6B6560]">{t.home.noPreferencesYet}</p>
              )}

              {canCook && activeData.pendingMembers.length > 0 && (
                <p className="text-xs text-[#6B6560] mt-2.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#9A631D] shrink-0" />
                  <span>
                    {t.home.waitingOn}:{' '}
                    <strong className="text-[#2C2A29]">
                      {activeData.pendingMembers.map((m) => m.displayName).join(', ')}
                    </strong>
                  </span>
                </p>
              )}
            </div>

            {/* 3. Feature 3: Common Base, Multiple Meal Variations */}
            {activeData.commonBaseSuggestions.length > 0 && (
              <div className="bg-[#E9F0EA]/60 border border-[#C6D9C9] rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#3F5C44]">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>
                    {t.home.commonBaseTitle}: {activeData.commonBaseSuggestions[0].baseName}
                  </span>
                </div>
                <p className="text-xs text-[#6B6560]">{t.home.commonBaseDesc}</p>
                <div className="space-y-1.5">
                  {activeData.commonBaseSuggestions[0].memberPlans.map((mp) => (
                    <div
                      key={mp.userId}
                      className="text-xs bg-white/80 rounded-lg px-2.5 py-1.5 border border-[#C6D9C9]/70 flex flex-wrap items-center justify-between gap-1"
                    >
                      <span>
                        <strong>{mp.displayName}</strong> → {mp.preferredMealName}
                      </span>
                      {mp.safeVariations.length > 0 && (
                        <span className="text-[#3F5C44] font-medium">
                          {mp.safeVariations[0].name}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Feature 4: Confirm Ingredient Consumption Modal */}
      <Modal
        open={confirmSlot !== null}
        onClose={() => setConfirmSlot(null)}
        title={t.home.confirmConsumptionCta}
      >
        <form onSubmit={handleConfirmConsumption} className="space-y-4">
          <p className="text-xs text-[#6B6560]">
            Review estimated ingredient usage and adjust to match what was actually used. Pantry
            stock is only deducted after you confirm.
          </p>

          <div className="space-y-2.5">
            {consumptionItems.map((item, idx) => (
              <div
                key={item.ingredientName}
                className="bg-[#FAF7F2] rounded-xl border border-[#E5DDD0] p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#2C2A29]">{item.ingredientName}</p>
                  <p className="text-xs text-[#6B6560]">
                    Est: {item.estimatedQty} {item.unit} • In pantry: {item.currentPantryQty}{' '}
                    {item.pantryUnit}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={item.actualQty}
                    onChange={(e) => {
                      const next = [...consumptionItems];
                      next[idx] = { ...next[idx], actualQty: Number(e.target.value) };
                      setConsumptionItems(next);
                    }}
                    className="w-20 min-h-[38px] px-2 rounded-lg border border-[#E5DDD0] bg-white text-sm text-right"
                  />
                  <span className="text-xs text-[#6B6560] w-8">{item.unit}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmSlot(null)}
              className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold text-[#2C2A29]"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={confirming}
              className="flex-1 min-h-[44px] rounded-xl bg-[#5E7E63] hover:bg-[#4E6B53] text-white text-sm font-semibold disabled:opacity-60"
            >
              {confirming ? t.common.loading : t.common.confirm}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
