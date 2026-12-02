export interface Ingredient {
  name: string;
  amount: number;
  unit: string;
}

export interface Recipe {
  slug: string;
  title: string;
  prepTime: string;
  servings: number;
  image?: string;
  ingredients: Ingredient[];
  bodyHtml: string;
  excerpt: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  amount: number;
  unit: string;
  bought: boolean;
  addedAt: number;
}

export interface ShoppingState {
  items: ShoppingItem[];
  hideBought: boolean;
}

export type ActiveTab = 'recipes' | 'shopping';
