export type Language = 'en' | 'hi' | 'kn' | 'te' | 'ta';
export type Role = 'admin' | 'cook' | 'member';
export type MealSlot = 'breakfast' | 'lunch' | 'dinner';
export type PlanStatus =
  | 'awaiting_preferences'
  | 'preferences_submitted'
  | 'meal_finalised'
  | 'meal_prepared';

export interface UserPermissions {
  canManageHousehold: boolean;
  canManageMeals: boolean;
  canFinaliseMeals: boolean;
  canManagePantry: boolean;
  canManageShoppingList: boolean;
  canConfirmConsumption: boolean;
}

export interface User {
  id: number;
  username: string;
  displayName: string;
  language: Language;
  householdId: number | null;
  role: Role;
  isCook: boolean;
  permissions: UserPermissions;
}

export interface Household {
  id: number;
  name: string;
  joiningCode?: string;
  createdAt?: string;
}

export interface HouseholdMember {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  isCook: boolean;
  allergies: string[];
  todayPreferences?: Record<MealSlot, string[]>;
}

export interface MealIngredient {
  id?: number;
  name: string;
  quantity: number;
  unit: string;
  isOptional?: boolean;
}

export interface MealVariation {
  id: number;
  name: string;
  description: string;
  allergens: string[];
  excludesAllergens: string[];
  isAllergenFreeOption: boolean;
  extraIngredients: MealIngredient[];
}

export interface MissingIngredient {
  name: string;
  requiredQty: number;
  availableQty: number;
  shortfallQty: number;
  unit: string;
}

export interface MealFeasibility {
  status: 'ready' | 'missing_ingredients';
  isReady: boolean;
  missingIngredients: MissingIngredient[];
  availableIngredients: { name: string; requiredQty: number; availableQty: number; unit: string }[];
}

export interface AllergyConflict {
  userId: number;
  displayName: string;
  conflictingAllergens: string[];
  reason: string;
  safeVariation: { id: number; name: string } | null;
  isSafe: boolean;
}

export interface MealAllergySafety {
  isSafeForAll: boolean;
  allergensUnknown: boolean;
  unsafeFor: AllergyConflict[];
  safeWithOptionFor: AllergyConflict[];
}

export interface Meal {
  id: number;
  householdId: number | null;
  name: string;
  category: MealSlot;
  description: string;
  imageUrl: string;
  baseGroup: string | null;
  baseName: string | null;
  prepTimeMins: number;
  servingsDefault: number;
  allergens: string[];
  allergensUnknown: boolean;
  isSeeded: boolean;
  ingredients: MealIngredient[];
  variations: MealVariation[];
  feasibility?: MealFeasibility;
  allergySafety?: MealAllergySafety;
  isSafeForCurrentUser?: boolean;
  currentUserAllergyConflict?: AllergyConflict | null;
  preferredByUserIds?: number[];
  fairness?: {
    satisfiesUnderrepresentedIds: number[];
    isFairnessRecommended: boolean;
  };
}

export interface PantryItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  updatedAt: string;
}

export interface ShoppingListItem {
  id: number;
  ingredientName: string;
  quantity: number;
  unit: string;
  isChecked: boolean;
  createdAt: string;
}

export interface CommonBaseSuggestion {
  baseGroup: string;
  baseName: string;
  meals: { id: number; name: string }[];
  coveredMembersCount: number;
  memberPlans: {
    userId: number;
    displayName: string;
    preferredMealName: string;
    isSafe: boolean;
    safeVariations: {
      id: number;
      name: string;
      description: string;
      isAllergenFreeOption: boolean;
    }[];
  }[];
}

export interface ConsumptionEstimateItem {
  ingredientName: string;
  estimatedQty: number;
  actualQty: number;
  currentPantryQty: number;
  pantryUnit: string;
  unit: string;
}

export interface SlotPlanData {
  slot: MealSlot;
  planDate: string;
  status: PlanStatus;
  finalisedMeal:
    | (Meal & {
        servings: number;
        selectedVariationIds: number[];
        selectedVariations: MealVariation[];
        overrideReason: string;
        allergySafety: MealAllergySafety;
      })
    | null;
  myPreferenceMealIds: number[];
  preferencesByMeal: {
    mealId: number;
    mealName: string;
    imageUrl: string;
    users: { id: number; displayName: string }[];
  }[];
  submittedMembersCount: number;
  totalMembersCount: number;
  pendingMembers: { id: number; displayName: string; role: Role }[];
  commonBaseSuggestions: CommonBaseSuggestion[];
  estimatedConsumption: ConsumptionEstimateItem[];
  confirmedConsumption: {
    confirmedAt: string;
    items: { ingredientName: string; actualQty: number; unit: string }[];
  } | null;
}

export interface FairnessMetrics {
  recentHistoryCount: number;
  averageSatisfactionRate: number;
  memberStats: {
    userId: number;
    displayName: string;
    satisfiedCount: number;
    totalMeals: number;
    satisfactionRate: number;
  }[];
  underrepresentedUserIds: number[];
  underrepresentedNames: string[];
}
