import React from 'react';
import {
  Check,
  ChefHat,
  ChevronRight,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { Meal } from '../types';
import { useApp } from '../context/AppContext';

interface MealCardProps {
  meal: Meal;
  isSelectedPref: boolean;
  isFinalised: boolean;
  isPlanLocked: boolean;
  canFinalise: boolean;
  onInspect: () => void;
  onTogglePref: () => void;
  onFinalise?: () => void;
}

export const MealCard: React.FC<MealCardProps> = ({
  meal,
  isSelectedPref,
  isFinalised,
  isPlanLocked,
  canFinalise,
  onInspect,
  onTogglePref,
  onFinalise,
}) => {
  const { t } = useApp();
  const missingCount = meal.feasibility?.missingIngredients?.length ?? 0;
  const unsafeForCurrentUser = meal.isSafeForCurrentUser === false;
  const unsafeCount = meal.allergySafety?.unsafeFor.length || 0;

  // Color code card based on number of ingredients missing
  const colorClasses =
    missingCount === 0
      ? 'bg-[#E9F0EA]/75 border-[#9EC2A3]'
      : missingCount <= 2
        ? 'bg-[#FBF3E4]/85 border-[#E5C185]'
        : 'bg-[#FCECE9]/75 border-[#E2A99E]';

  const badgeClasses =
    missingCount === 0
      ? 'bg-[#5E7E63] text-white'
      : missingCount <= 2
        ? 'bg-[#C78A3B] text-white'
        : 'bg-[#B84A39] text-white';

  return (
    <article
      className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 transition-all ${colorClasses} ${
        isFinalised
          ? 'ring-2 ring-[#C86D51]'
          : isSelectedPref
            ? 'ring-2 ring-[#5E7E63]'
            : ''
      }`}
    >
      {/* Clickable header to inspect missing ingredients */}
      <button
        type="button"
        onClick={onInspect}
        className="w-full text-left flex items-start justify-between gap-2 group"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-base font-bold text-[#2C2A29] leading-snug group-hover:underline">
              {meal.name}
            </h3>
            {isFinalised && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#C86D51] text-white">
                {t.home.finalisedMeal}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badgeClasses}`}>
              {missingCount === 0
                ? t.meals.readyToPrepare
                : `${missingCount} ${t.meals.missing}`}
            </span>

            {meal.fairness?.isFairnessRecommended &&
              meal.fairness.satisfiesUnderrepresentedIds.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/80 text-[#9A631D] border border-[#EAD4AE]">
                  <Scale className="w-3 h-3" />
                  {t.meals.fairnessBoost}
                </span>
              )}

            {(meal.allergensUnknown || unsafeCount > 0) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/90 text-[#B84A39] border border-[#E8BEB6]">
                <ShieldAlert className="w-3 h-3" />
                {meal.allergensUnknown
                  ? t.meals.unknownAllergens
                  : `${t.meals.allergyWarning}`}
              </span>
            )}
          </div>
        </div>

        <ChevronRight className="w-5 h-5 text-[#6B6560] shrink-0 mt-0.5" />
      </button>

      {/* Action buttons */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={isPlanLocked || unsafeForCurrentUser}
          onClick={onTogglePref}
          className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            unsafeForCurrentUser
              ? 'bg-white/70 text-[#B84A39] cursor-not-allowed opacity-75'
              : isSelectedPref
                ? 'bg-[#5E7E63] text-white'
                : 'bg-white/90 text-[#2C2A29] border border-[#E5DDD0] hover:bg-white disabled:opacity-50'
          }`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>
            {unsafeForCurrentUser
              ? t.meals.allergyWarning
              : isSelectedPref
                ? t.meals.selectedPref
                : t.meals.addToMyPrefs}
          </span>
        </button>

        {canFinalise && onFinalise && (
          <button
            type="button"
            onClick={onFinalise}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#C86D51] hover:bg-[#B25B40] text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            <ChefHat className="w-3.5 h-3.5" />
            <span>{t.meals.finaliseThisMeal}</span>
          </button>
        )}
      </div>
    </article>
  );
};
