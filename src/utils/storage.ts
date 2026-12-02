import type { Ingredient, ShoppingItem, ShoppingState } from '../types.ts';

const STORAGE_KEY = 'spizarnia_shopping_state_v1';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatAmount(value: number): string {
  const rounded = roundAmount(value);
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
}

function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('pl-PL');
}

export function getSmartStep(amount: number, unit: string): number {
  const normalizedUnit = normalizeText(unit);
  if (normalizedUnit === 'g' || normalizedUnit === 'ml') {
    if (amount >= 100) return 50;
    if (amount >= 20) return 10;
    return 5;
  }
  if (amount < 1) return 0.5;
  return 1;
}

export function loadShoppingState(): ShoppingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { items: [], hideBought: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { items: [], hideBought: false };
    }
    const record = parsed as Partial<ShoppingState>;
    const items = Array.isArray(record.items)
      ? record.items
          .map((entry): ShoppingItem | null => {
            if (!entry || typeof entry !== 'object') return null;
            const item = entry as Partial<ShoppingItem>;
            const name = typeof item.name === 'string' ? item.name.trim() : '';
            if (!name) return null;
            const amount =
              typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount > 0
                ? roundAmount(item.amount)
                : 1;
            const unit = typeof item.unit === 'string' ? item.unit.trim() : '';
            return {
              id: typeof item.id === 'string' && item.id ? item.id : createId(),
              name,
              amount,
              unit,
              bought: Boolean(item.bought),
              addedAt: typeof item.addedAt === 'number' ? item.addedAt : Date.now(),
            };
          })
          .filter((item): item is ShoppingItem => item !== null)
      : [];

    return {
      items,
      hideBought: Boolean(record.hideBought),
    };
  } catch {
    return { items: [], hideBought: false };
  }
}

export function saveShoppingState(state: ShoppingState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures gracefully
  }
}

export function mergeIngredientsIntoList(
  currentItems: ShoppingItem[],
  ingredients: Ingredient[],
): { nextItems: ShoppingItem[]; addedCount: number; mergedCount: number } {
  const nextItems = currentItems.map((item) => ({ ...item }));
  let addedCount = 0;
  let mergedCount = 0;

  for (const ing of ingredients) {
    const nameKey = normalizeText(ing.name);
    const unitKey = normalizeText(ing.unit);
    if (!nameKey) continue;

    const incomingAmount = ing.amount > 0 ? roundAmount(ing.amount) : 1;

    const existingUnbought = nextItems.find(
      (item) =>
        !item.bought &&
        normalizeText(item.name) === nameKey &&
        normalizeText(item.unit) === unitKey,
    );

    if (existingUnbought) {
      existingUnbought.amount = roundAmount(existingUnbought.amount + incomingAmount);
      mergedCount += 1;
      continue;
    }

    const existingBought = nextItems.find(
      (item) =>
        item.bought &&
        normalizeText(item.name) === nameKey &&
        normalizeText(item.unit) === unitKey,
    );

    if (existingBought) {
      existingBought.bought = false;
      existingBought.amount = incomingAmount;
      existingBought.addedAt = Date.now();
      addedCount += 1;
      continue;
    }

    nextItems.unshift({
      id: createId(),
      name: ing.name.trim(),
      amount: incomingAmount,
      unit: ing.unit.trim(),
      bought: false,
      addedAt: Date.now(),
    });
    addedCount += 1;
  }

  return { nextItems, addedCount, mergedCount };
}
