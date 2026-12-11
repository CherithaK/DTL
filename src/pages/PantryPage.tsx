import React, { useCallback, useEffect, useState } from 'react';
import { Check, Package, Plus, ShoppingCart, Sparkles, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { useApp } from '../context/AppContext';
import { Meal, PantryItem, ShoppingListItem } from '../types';
import { IngredientCard } from '../components/IngredientCard';
import { Modal } from '../components/Modal';

export const PantryPage: React.FC = () => {
  const { user, t, notify } = useApp();
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'pantry' | 'shopping' | 'feasibility'>('pantry');

  // Add/Edit Pantry Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<PantryItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState<number>(100);
  const [itemUnit, setItemUnit] = useState('g');

  // Add Shopping Item
  const [shopName, setShopName] = useState('');
  const [shopQty, setShopQty] = useState(1);
  const [shopUnit, setShopUnit] = useState('pcs');

  const canEdit = Boolean(user?.permissions.canManagePantry);

  const loadAll = useCallback(async () => {
    try {
      const [pantryRes, mealsRes] = await Promise.all([
        apiFetch<{ pantryItems: PantryItem[]; shoppingList: ShoppingListItem[] }>('/api/pantry'),
        apiFetch<{ meals: Meal[] }>('/api/meals'),
      ]);
      setPantryItems(pantryRes.pantryItems);
      setShoppingList(pantryRes.shoppingList);
      setMeals(mealsRes.meals);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openAddModal = () => {
    setEditingItem(null);
    setItemName('');
    setItemQty(250);
    setItemUnit('g');
    setShowItemModal(true);
  };

  const openEditModal = (item: PantryItem) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemQty(item.quantity);
    setItemUnit(item.unit);
    setShowItemModal(true);
  };

  const handleSavePantryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingItem) {
        await apiFetch(`/api/pantry/items/${editingItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: itemName, quantity: Number(itemQty), unit: itemUnit }),
        });
        notify('Ingredient updated', 'success');
      } else {
        await apiFetch('/api/pantry/items', {
          method: 'POST',
          body: JSON.stringify({ name: itemName, quantity: Number(itemQty), unit: itemUnit }),
        });
        notify('Ingredient added', 'success');
      }
      setShowItemModal(false);
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleDeletePantryItem = async (item: PantryItem) => {
    if (!window.confirm(`Remove ${item.name} from pantry?`)) return;
    try {
      await apiFetch(`/api/pantry/items/${item.id}`, { method: 'DELETE' });
      notify('Ingredient removed', 'success');
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleSeedStarter = async () => {
    try {
      await apiFetch('/api/pantry/seed-starter', { method: 'POST' });
      notify('Sample staples added to pantry', 'success');
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleAddShoppingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    try {
      await apiFetch('/api/pantry/shopping-list', {
        method: 'POST',
        body: JSON.stringify({
          items: [{ ingredientName: shopName, quantity: shopQty, unit: shopUnit }],
        }),
      });
      setShopName('');
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleToggleShopItem = async (item: ShoppingListItem) => {
    if (!canEdit) return;
    try {
      await apiFetch(`/api/pantry/shopping-list/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isChecked: !item.isChecked }),
      });
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleDeleteShopItem = async (id: number) => {
    try {
      await apiFetch(`/api/pantry/shopping-list/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleAddMissingFromMeal = async (meal: Meal) => {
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
      notify('Added missing ingredients to shopping list', 'success');
      await loadAll();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const readyMeals = meals.filter((m) => m.feasibility?.isReady);
  const missingMeals = meals.filter((m) => !m.feasibility?.isReady);

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#2C2A29]">{t.pantry.title}</h1>
          <p className="text-xs text-[#6B6560] mt-0.5">{t.pantry.subtitle}</p>
        </div>
        {canEdit && tab === 'pantry' && (
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C86D51] hover:bg-[#B25B40] text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            {t.pantry.addIngredient}
          </button>
        )}
      </header>

      {/* Section Tabs */}
      <div className="grid grid-cols-3 gap-2 bg-[#F3EDE2] p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab('pantry')}
          className={`min-h-[42px] min-w-0 [overflow-wrap:anywhere] py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 ${
            tab === 'pantry' ? 'bg-white text-[#2C2A29] shadow-xs' : 'text-[#6B6560]'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>{t.nav.pantry} ({pantryItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('feasibility')}
          className={`min-h-[42px] min-w-0 [overflow-wrap:anywhere] py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 ${
            tab === 'feasibility' ? 'bg-white text-[#2C2A29] shadow-xs' : 'text-[#6B6560]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>{t.call.feasibility}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('shopping')}
          className={`min-h-[42px] min-w-0 [overflow-wrap:anywhere] py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 ${
            tab === 'shopping' ? 'bg-white text-[#2C2A29] shadow-xs' : 'text-[#6B6560]'
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span>{t.pantry.shoppingList}</span>
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-[#6B6560]">{t.common.loading}</div>
      ) : tab === 'pantry' ? (
        pantryItems.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5DDD0] p-6 text-center space-y-3">
            <p className="text-sm text-[#6B6560]">{t.pantry.emptyPantry}</p>
            {canEdit && (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={openAddModal}
                  className="min-h-[42px] px-4 rounded-xl bg-[#C86D51] text-white text-xs font-semibold"
                >
                  {t.pantry.addIngredient}
                </button>
                <button
                  type="button"
                  onClick={handleSeedStarter}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F3EDE2] text-[#2C2A29] text-xs font-semibold"
                >
                  {t.pantry.loadStarter}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pantryItems.map((item) => (
              <IngredientCard
                key={item.id}
                item={item}
                canEdit={canEdit}
                onEdit={openEditModal}
                onDelete={handleDeletePantryItem}
              />
            ))}
          </div>
        )
      ) : tab === 'feasibility' ? (
        <div className="space-y-5">
          <section className="space-y-2.5">
            <h2 className="text-sm font-bold text-[#3F5C44] uppercase tracking-wider">
              {t.meals.readyToPrepare} ({readyMeals.length})
            </h2>
            {readyMeals.length === 0 ? (
              <p className="text-xs text-[#6B6560]">
                No meals have all required ingredients in pantry yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {readyMeals.map((m) => (
                  <div
                    key={m.id}
                    className="bg-[#E9F0EA]/60 border border-[#C6D9C9] rounded-xl p-3.5 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-bold text-sm text-[#2C2A29]">{m.name}</p>
                      <p className="text-xs text-[#3F5C44]">{t.slots[m.category]}</p>
                    </div>
                    <Check className="w-5 h-5 text-[#3F5C44]" />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="text-sm font-bold text-[#9A631D] uppercase tracking-wider">
              {t.meals.requiresIngredients} ({missingMeals.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {missingMeals.map((m) => (
                <div
                  key={m.id}
                  className="bg-white border border-[#E5DDD0] rounded-xl p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-[#2C2A29]">{m.name}</p>
                      <p className="text-xs text-[#6B6560]">{t.slots[m.category]}</p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleAddMissingFromMeal(m)}
                        className="text-xs font-semibold text-[#C86D51] hover:underline shrink-0"
                      >
                        + {t.pantry.shoppingList}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#9A631D]">
                    {t.meals.missing}:{' '}
                    {m.feasibility?.missingIngredients
                      .map((ing) => `${ing.name} (${ing.shortfallQty} ${ing.unit})`)
                      .join(', ')}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {canEdit && (
            <form
              onSubmit={handleAddShoppingItem}
              className="bg-white rounded-2xl border border-[#E5DDD0] p-3.5 flex flex-wrap gap-2"
            >
              <input
                type="text"
                required
                placeholder={t.pantry.ingredientName}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="flex-1 min-w-[140px] min-h-[40px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
              <input
                type="number"
                step="any"
                min="0"
                value={shopQty}
                onChange={(e) => setShopQty(Number(e.target.value))}
                className="w-20 min-h-[40px] px-2.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
              <input
                type="text"
                value={shopUnit}
                onChange={(e) => setShopUnit(e.target.value)}
                className="w-16 min-h-[40px] px-2.5 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-[#C86D51] text-white text-xs font-semibold"
              >
                Add
              </button>
            </form>
          )}

          {shoppingList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5DDD0] p-6 text-center text-sm text-[#6B6560]">
              {t.pantry.emptyShopping}
            </div>
          ) : (
            <div className="space-y-2">
              {shoppingList.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-[#E5DDD0] px-4 py-3 flex items-center justify-between gap-3"
                >
                  <label className="flex items-center gap-3 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={item.isChecked}
                      onChange={() => handleToggleShopItem(item)}
                      className="w-4 h-4 accent-[#5E7E63]"
                    />
                    <span
                      className={`text-sm font-medium ${
                        item.isChecked ? 'line-through text-[#6B6560]' : 'text-[#2C2A29]'
                      }`}
                    >
                      {item.ingredientName} ({item.quantity} {item.unit})
                    </span>
                  </label>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDeleteShopItem(item.id)}
                      className="p-2 text-[#B84A39] hover:bg-[#FCECE9] rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Pantry Modal */}
      <Modal
        open={showItemModal}
        onClose={() => setShowItemModal(false)}
        title={editingItem ? t.common.edit : t.pantry.addIngredient}
      >
        <form onSubmit={handleSavePantryItem} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#6B6560] mb-1">
              {t.pantry.ingredientName}
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Basmati Rice"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                {t.pantry.quantity}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={itemQty}
                onChange={(e) => setItemQty(Number(e.target.value))}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B6560] mb-1">
                {t.pantry.unit}
              </label>
              <input
                type="text"
                required
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)}
                placeholder="g, ml, pcs"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] text-sm"
              />
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowItemModal(false)}
              className="flex-1 min-h-[44px] rounded-xl border border-[#E5DDD0] text-sm font-semibold"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-[#C86D51] text-white text-sm font-semibold"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
