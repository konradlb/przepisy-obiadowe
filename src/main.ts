import './styles/main.css';
import type { ActiveTab, Recipe, ShoppingItem, ShoppingState } from './types.ts';
import { icons } from './utils/icons.ts';
import { loadAllRecipes } from './utils/recipeParser.ts';
import {
  formatAmount,
  getSmartStep,
  loadShoppingState,
  mergeIngredientsIntoList,
  roundAmount,
  saveShoppingState,
} from './utils/storage.ts';

interface AppState {
  activeTab: ActiveTab;
  recipes: Recipe[];
  recipesLoading: boolean;
  recipesError: string | null;
  selectedSlug: string | null;
  servingsOverride: Record<string, number>;
  shopping: ShoppingState;
  confirmClearAllOpen: boolean;
  toast: {
    message: string;
    showListLink: boolean;
  } | null;
}

const appEl = document.getElementById('app');
if (!appEl) {
  throw new Error('Brak elementu #app w dokumencie.');
}
const appRoot: HTMLElement = appEl;

const state: AppState = {
  activeTab: 'recipes',
  recipes: [],
  recipesLoading: true,
  recipesError: null,
  selectedSlug: null,
  servingsOverride: {},
  shopping: loadShoppingState(),
  confirmClearAllOpen: false,
  toast: null,
};

let toastTimer: number | null = null;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPluralPorcje(count: number): string {
  if (count === 1) return 'porcja';
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'porcje';
  }
  return 'porcji';
}

function getPluralSkladniki(count: number): string {
  if (count === 1) return 'składnik';
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'składniki';
  }
  return 'składników';
}

function getToBuyCount(): number {
  return state.shopping.items.filter((item) => !item.bought).length;
}

function showToast(message: string, showListLink = false): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  state.toast = { message, showListLink };
  renderToastOnly();
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    renderToastOnly();
  }, 4200);
}

function updateShoppingState(updater: (prev: ShoppingState) => ShoppingState): void {
  state.shopping = updater(state.shopping);
  saveShoppingState(state.shopping);
}

function syncRouteFromHash(): void {
  const hash = window.location.hash;
  if (hash.startsWith('#/lista-zakupow')) {
    state.activeTab = 'shopping';
    state.selectedSlug = null;
  } else if (hash.startsWith('#/przepisy/')) {
    state.activeTab = 'recipes';
    state.selectedSlug = decodeURIComponent(hash.slice('#/przepisy/'.length));
  } else {
    state.activeTab = 'recipes';
    state.selectedSlug = null;
  }
}

function navigateTo(tab: ActiveTab, slug: string | null = null): void {
  state.activeTab = tab;
  state.selectedSlug = slug;
  const nextHash =
    tab === 'shopping'
      ? '#/lista-zakupow'
      : slug
        ? `#/przepisy/${encodeURIComponent(slug)}`
        : '#/przepisy';

  if (window.location.hash !== nextHash) {
    window.history.pushState(null, '', nextHash);
  }
  render();
  window.scrollTo(0, 0);
}

function getSelectedRecipe(): Recipe | undefined {
  if (!state.selectedSlug) return undefined;
  return state.recipes.find((recipe) => recipe.slug === state.selectedSlug);
}

function getRecipeServings(recipe: Recipe): number {
  return state.servingsOverride[recipe.slug] ?? recipe.servings;
}

function renderMediaFallback(title: string): string {
  return `
    <div class="media-fallback">
      ${icons.utensils}
      <span>${escapeHtml(title)}</span>
    </div>
  `;
}

function renderRecipeCard(recipe: Recipe): string {
  const ingredientCount = recipe.ingredients.length;
  const mediaHtml = recipe.image
    ? `<img src="${escapeHtml(recipe.image)}" alt="${escapeHtml(recipe.title)}" referrerpolicy="no-referrer" loading="lazy" data-fallback-title="${escapeHtml(recipe.title)}" />`
    : renderMediaFallback(recipe.title);

  return `
    <button type="button" class="recipe-card" data-action="open-recipe" data-slug="${escapeHtml(recipe.slug)}">
      <div class="recipe-card-media">
        ${mediaHtml}
      </div>
      <div class="recipe-card-body">
        <h2 class="recipe-card-title">${escapeHtml(recipe.title)}</h2>
        <div class="meta-line">
          <span>${escapeHtml(recipe.prepTime)}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${recipe.servings} ${getPluralPorcje(recipe.servings)}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${ingredientCount} ${getPluralSkladniki(ingredientCount)}</span>
        </div>
        ${recipe.excerpt ? `<p class="recipe-card-excerpt">${escapeHtml(recipe.excerpt)}</p>` : ''}
        <span class="recipe-card-cta">Otwórz przepis</span>
      </div>
    </button>
  `;
}

function renderRecipesListView(): string {
  if (state.recipesLoading) {
    return `
      <section class="page-header">
        <div>
          <h1 class="page-title">Przepisy</h1>
          <p class="page-subtitle">Ładowanie książki kucharskiej…</p>
        </div>
      </section>
    `;
  }

  if (state.recipesError) {
    return `
      <section class="page-header">
        <div>
          <h1 class="page-title">Przepisy</h1>
        </div>
      </section>
      <div class="empty-state">
        <div class="empty-state-icon">${icons.book}</div>
        <h2 class="empty-state-title">Nie udało się wczytać przepisów</h2>
        <p class="empty-state-desc">${escapeHtml(state.recipesError)}</p>
        <button type="button" class="btn-secondary" data-action="retry-recipes">Spróbuj ponownie</button>
      </div>
    `;
  }

  if (state.recipes.length === 0) {
    return `
      <section class="page-header">
        <div>
          <h1 class="page-title">Przepisy</h1>
        </div>
      </section>
      <div class="empty-state">
        <div class="empty-state-icon">${icons.book}</div>
        <h2 class="empty-state-title">Brak przepisów w książce</h2>
        <p class="empty-state-desc">Dodaj pliki .md do katalogu public/recipes/ i wpisz je w manifest.json.</p>
      </div>
    `;
  }

  return `
    <section class="page-header">
      <div>
        <h1 class="page-title">Przepisy</h1>
        <p class="page-subtitle">Wybierz danie, sprawdź proporcje składników i dodaj brakujące produkty jednym kliknięciem na listę zakupów.</p>
      </div>
    </section>
    <div class="recipes-grid">
      ${state.recipes.map(renderRecipeCard).join('')}
    </div>
  `;
}

function renderRecipeDetailView(recipe: Recipe): string {
  const currentServings = getRecipeServings(recipe);
  const scaleFactor = currentServings / recipe.servings;

  const ingredientsHtml = recipe.ingredients
    .map((ing) => {
      const scaledAmount = roundAmount(ing.amount * scaleFactor);
      const unitText = ing.unit ? ` ${escapeHtml(ing.unit)}` : '';
      return `
        <li class="ingredient-row">
          <span class="ingredient-name">${escapeHtml(ing.name)}</span>
          <span class="ingredient-qty">${escapeHtml(formatAmount(scaledAmount))}${unitText}</span>
        </li>
      `;
    })
    .join('');

  const heroMedia = recipe.image
    ? `
      <div class="recipe-hero-media">
        <img src="${escapeHtml(recipe.image)}" alt="${escapeHtml(recipe.title)}" referrerpolicy="no-referrer" data-fallback-title="${escapeHtml(recipe.title)}" />
      </div>
    `
    : '';

  return `
    <div class="back-row">
      <button type="button" class="btn-back" data-action="back-to-recipes">
        ${icons.arrowLeft}
        <span>Wszystkie przepisy</span>
      </button>
    </div>

    <header class="recipe-detail-header">
      <h1 class="recipe-detail-title">${escapeHtml(recipe.title)}</h1>
      <div class="meta-line">
        <span>Czas przygotowania: ${escapeHtml(recipe.prepTime)}</span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span>Bazowo ${recipe.servings} ${getPluralPorcje(recipe.servings)}</span>
        <span class="meta-sep" aria-hidden="true">·</span>
        <span>${recipe.ingredients.length} ${getPluralSkladniki(recipe.ingredients.length)}</span>
      </div>
    </header>

    <div class="recipe-detail-layout">
      <aside class="ingredients-panel" aria-label="Składniki">
        <div class="ingredients-header">
          <h2 class="section-heading">Składniki</h2>
          <div class="servings-control" aria-label="Liczba porcji">
            <button
              type="button"
              class="icon-btn icon-btn--compact"
              data-action="recipe-servings-dec"
              data-slug="${escapeHtml(recipe.slug)}"
              aria-label="Zmniejsz liczbę porcji"
              ${currentServings <= 1 ? 'disabled' : ''}
            >
              ${icons.minus}
            </button>
            <span class="servings-label">${currentServings} ${getPluralPorcje(currentServings)}</span>
            <button
              type="button"
              class="icon-btn icon-btn--compact"
              data-action="recipe-servings-inc"
              data-slug="${escapeHtml(recipe.slug)}"
              aria-label="Zwiększ liczbę porcji"
              ${currentServings >= 20 ? 'disabled' : ''}
            >
              ${icons.plus}
            </button>
          </div>
        </div>

        <ul class="ingredients-list">
          ${ingredientsHtml}
        </ul>

        <button
          type="button"
          class="btn-primary"
          data-action="add-recipe-ingredients"
          data-slug="${escapeHtml(recipe.slug)}"
        >
          ${icons.basket}
          <span>Dodaj składniki do listy zakupowej</span>
        </button>
      </aside>

      <div>
        ${heroMedia}
        <article class="recipe-prose">
          ${recipe.bodyHtml}
        </article>
      </div>
    </div>
  `;
}

function renderShoppingItemRow(item: ShoppingItem): string {
  const step = getSmartStep(item.amount, item.unit);
  const amountDisplay = formatAmount(item.amount).replace(',', '.');

  return `
    <li class="shopping-item ${item.bought ? 'is-bought' : ''}" data-item-id="${escapeHtml(item.id)}">
      <button
        type="button"
        class="shopping-item-toggle"
        data-action="toggle-item"
        data-id="${escapeHtml(item.id)}"
        aria-pressed="${item.bought ? 'true' : 'false'}"
        aria-label="${item.bought ? 'Oznacz jako do kupienia' : 'Oznacz jako kupione'}: ${escapeHtml(item.name)}"
      >
        <span class="checkbox-box" aria-hidden="true">
          ${item.bought ? icons.check : ''}
        </span>
        <span class="shopping-item-text">
          <span class="shopping-item-name">${escapeHtml(item.name)}</span>
        </span>
      </button>

      <div class="shopping-item-controls">
        <div class="qty-stepper">
          <button
            type="button"
            class="icon-btn"
            data-action="dec-item"
            data-id="${escapeHtml(item.id)}"
            data-step="${step}"
            aria-label="Zmniejsz ilość: ${escapeHtml(item.name)}"
            ${item.amount <= 0.25 ? 'disabled' : ''}
          >
            ${icons.minus}
          </button>

          <label class="qty-input-wrap">
            <span class="sr-only">Ilość dla ${escapeHtml(item.name)}</span>
            <input
              type="number"
              class="qty-input"
              data-action="edit-item-qty"
              data-id="${escapeHtml(item.id)}"
              value="${escapeHtml(amountDisplay)}"
              min="0.1"
              step="any"
              inputmode="decimal"
            />
            ${item.unit ? `<span class="qty-unit">${escapeHtml(item.unit)}</span>` : ''}
          </label>

          <button
            type="button"
            class="icon-btn"
            data-action="inc-item"
            data-id="${escapeHtml(item.id)}"
            data-step="${step}"
            aria-label="Zwiększ ilość: ${escapeHtml(item.name)}"
          >
            ${icons.plus}
          </button>
        </div>

        <button
          type="button"
          class="icon-btn icon-btn--ghost"
          data-action="delete-item"
          data-id="${escapeHtml(item.id)}"
          aria-label="Usuń z listy: ${escapeHtml(item.name)}"
        >
          ${icons.trash}
        </button>
      </div>
    </li>
  `;
}

function renderShoppingView(): string {
  const toBuyItems = state.shopping.items.filter((item) => !item.bought);
  const boughtItems = state.shopping.items.filter((item) => item.bought);
  const totalItems = state.shopping.items.length;

  const activeListHtml =
    toBuyItems.length > 0
      ? `
        <div class="shopping-card">
          <ul class="shopping-items-list">
            ${toBuyItems.map(renderShoppingItemRow).join('')}
          </ul>
        </div>
      `
      : `
        <div class="empty-state">
          <div class="empty-state-icon">${icons.basket}</div>
          <h2 class="empty-state-title">
            ${boughtItems.length > 0 ? 'Wszystko z listy kupione' : 'Lista zakupów jest pusta'}
          </h2>
          <p class="empty-state-desc">
            ${
              boughtItems.length > 0
                ? 'Wszystkie zaplanowane produkty zostały odhaczone. Możesz wyczyścić kupione pozycje albo dodać nowe.'
                : 'Dodaj własny produkt obok lub przejdź do przepisów i wrzuć składniki wybranego dania jednym kliknięciem.'
            }
          </p>
          ${
            boughtItems.length === 0
              ? `<button type="button" class="btn-secondary" data-action="go-recipes">Przeglądaj przepisy</button>`
              : ''
          }
        </div>
      `;

  const boughtSectionHtml =
    boughtItems.length > 0
      ? `
        <section class="bought-section" aria-label="Produkty kupione">
          <div class="bought-header">
            <h2 class="list-section-title">Kupione (${boughtItems.length})</h2>
            <button type="button" class="btn-secondary" data-action="toggle-hide-bought">
              ${state.shopping.hideBought ? icons.eye : icons.eyeOff}
              <span>${state.shopping.hideBought ? `Pokaż kupione (${boughtItems.length})` : 'Ukryj kupione'}</span>
            </button>
          </div>
          ${
            state.shopping.hideBought
              ? ''
              : `
                <div class="bought-card">
                  <ul class="shopping-items-list">
                    ${boughtItems.map(renderShoppingItemRow).join('')}
                  </ul>
                </div>
              `
          }
        </section>
      `
      : '';

  return `
    <section class="page-header">
      <div>
        <h1 class="page-title">Lista zakupów</h1>
        <p class="page-subtitle">
          <span class="tabular-nums">${toBuyItems.length}</span> do kupienia
          <span class="meta-sep" aria-hidden="true">·</span>
          <span class="tabular-nums">${boughtItems.length}</span> kupione
        </p>
      </div>
    </section>

    <div class="shopping-layout">
      <div>
        <div class="list-toolbar">
          <h2 class="list-section-title">Do kupienia (${toBuyItems.length})</h2>
          <div class="list-actions-cluster">
            <button
              type="button"
              class="btn-secondary"
              data-action="clear-bought"
              ${boughtItems.length === 0 ? 'disabled' : ''}
            >
              Wyczyść kupione
            </button>
            <button
              type="button"
              class="btn-danger-outline"
              data-action="open-clear-all"
              ${totalItems === 0 ? 'disabled' : ''}
            >
              Wyczyść całą listę
            </button>
          </div>
        </div>

        ${activeListHtml}
        ${boughtSectionHtml}
      </div>

      <aside class="shopping-sidebar">
        <div class="panel-card">
          <h2 class="panel-title">Dodaj własny produkt</h2>
          <form class="add-form" id="manual-add-form" novalidate>
            <div class="field-group">
              <label class="field-label" for="manual-item-name">Nazwa produktu</label>
              <input
                id="manual-item-name"
                name="name"
                type="text"
                class="text-input"
                placeholder="np. Masło, Pieczywo, Kawa"
                autocomplete="off"
                required
              />
            </div>

            <div class="add-form-row">
              <div class="field-group">
                <label class="field-label" for="manual-item-amount">Ilość</label>
                <input
                  id="manual-item-amount"
                  name="amount"
                  type="number"
                  class="text-input tabular-nums"
                  value="1"
                  min="0.1"
                  step="any"
                  inputmode="decimal"
                />
              </div>

              <div class="field-group">
                <label class="field-label" for="manual-item-unit">Jednostka</label>
                <input
                  id="manual-item-unit"
                  name="unit"
                  type="text"
                  class="text-input"
                  placeholder="szt., g, ml"
                  autocomplete="off"
                />
              </div>
            </div>

            <button type="submit" class="btn-primary">
              ${icons.plus}
              <span>Dodaj do listy</span>
            </button>
          </form>
        </div>
      </aside>
    </div>
  `;
}

function renderModal(): string {
  if (!state.confirmClearAllOpen) return '';
  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-clear-title">
        <h2 class="modal-title" id="confirm-clear-title">Wyczyścić całą listę?</h2>
        <p class="modal-body">
          Wszystkie produkty (zarówno do kupienia, jak i kupione) zostaną trwale usunięte z listy zakupów.
        </p>
        <div class="modal-actions">
          <button type="button" class="btn-secondary" data-action="cancel-clear-all">Anuluj</button>
          <button type="button" class="btn-danger-solid" data-action="confirm-clear-all">Wyczyść listę</button>
        </div>
      </div>
    </div>
  `;
}

function renderToastHtml(): string {
  if (!state.toast) return '';
  return `
    <div class="toast-container" role="status" aria-live="polite">
      <div class="toast">
        <span>${escapeHtml(state.toast.message)}</span>
        ${
          state.toast.showListLink
            ? `<button type="button" class="toast-action" data-action="go-shopping">Zobacz listę</button>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderToastOnly(): void {
  const existing = document.getElementById('toast-mount');
  if (existing) {
    existing.innerHTML = renderToastHtml();
  }
}

function attachImageFallbacks(): void {
  const imgs = appRoot.querySelectorAll<HTMLImageElement>('img[data-fallback-title]');
  imgs.forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        const parent = img.parentElement;
        if (parent) {
          parent.innerHTML = renderMediaFallback(img.dataset.fallbackTitle ?? 'Przepis');
        }
      },
      { once: true },
    );
  });
}

function render(): void {
  const toBuyCount = getToBuyCount();
  const selectedRecipe = getSelectedRecipe();

  let mainContentHtml = '';
  if (state.activeTab === 'shopping') {
    mainContentHtml = renderShoppingView();
  } else if (selectedRecipe) {
    mainContentHtml = renderRecipeDetailView(selectedRecipe);
  } else {
    mainContentHtml = renderRecipesListView();
  }

  appRoot.innerHTML = `
    <div class="app-shell">
      <header class="site-header">
        <div class="container header-inner">
          <button type="button" class="brand-link" data-action="go-recipes">Spiżarnia</button>
          <nav class="desktop-nav" aria-label="Nawigacja główna">
            <button
              type="button"
              class="nav-tab ${state.activeTab === 'recipes' ? 'is-active' : ''}"
              data-action="go-recipes"
              aria-current="${state.activeTab === 'recipes' ? 'page' : 'false'}"
            >
              ${icons.book}
              <span>Przepisy</span>
            </button>
            <button
              type="button"
              class="nav-tab ${state.activeTab === 'shopping' ? 'is-active' : ''}"
              data-action="go-shopping"
              aria-current="${state.activeTab === 'shopping' ? 'page' : 'false'}"
            >
              ${icons.basket}
              <span>Lista zakupów <span class="nav-count">(${toBuyCount})</span></span>
            </button>
          </nav>
        </div>
      </header>

      <main class="main-content">
        <div class="container">
          ${mainContentHtml}
        </div>
      </main>

      <nav class="mobile-bottom-nav" aria-label="Nawigacja mobilna">
        <button
          type="button"
          class="mobile-nav-btn ${state.activeTab === 'recipes' ? 'is-active' : ''}"
          data-action="go-recipes"
          aria-current="${state.activeTab === 'recipes' ? 'page' : 'false'}"
        >
          ${icons.book}
          <span>Przepisy</span>
        </button>
        <button
          type="button"
          class="mobile-nav-btn ${state.activeTab === 'shopping' ? 'is-active' : ''}"
          data-action="go-shopping"
          aria-current="${state.activeTab === 'shopping' ? 'page' : 'false'}"
        >
          ${icons.basket}
          <span class="mobile-nav-label">Lista zakupów <span class="tabular-nums">(${toBuyCount})</span></span>
        </button>
      </nav>

      <div id="toast-mount">${renderToastHtml()}</div>
      ${renderModal()}
    </div>
  `;

  attachImageFallbacks();
}

function handleAction(action: string, target: HTMLElement): void {
  switch (action) {
    case 'go-recipes':
    case 'back-to-recipes':
      navigateTo('recipes', null);
      break;

    case 'go-shopping':
      navigateTo('shopping', null);
      break;

    case 'open-recipe': {
      const slug = target.dataset.slug;
      if (slug) {
        navigateTo('recipes', slug);
      }
      break;
    }

    case 'retry-recipes':
      void initRecipes();
      break;

    case 'recipe-servings-dec': {
      const slug = target.dataset.slug;
      const recipe = state.recipes.find((r) => r.slug === slug);
      if (!recipe) break;
      const current = getRecipeServings(recipe);
      if (current > 1) {
        state.servingsOverride[recipe.slug] = current - 1;
        render();
      }
      break;
    }

    case 'recipe-servings-inc': {
      const slug = target.dataset.slug;
      const recipe = state.recipes.find((r) => r.slug === slug);
      if (!recipe) break;
      const current = getRecipeServings(recipe);
      if (current < 20) {
        state.servingsOverride[recipe.slug] = current + 1;
        render();
      }
      break;
    }

    case 'add-recipe-ingredients': {
      const slug = target.dataset.slug;
      const recipe = state.recipes.find((r) => r.slug === slug);
      if (!recipe) break;

      const currentServings = getRecipeServings(recipe);
      const scale = currentServings / recipe.servings;
      const scaledIngredients = recipe.ingredients.map((ing) => ({
        ...ing,
        amount: roundAmount(ing.amount * scale),
      }));

      let totalUpdated = 0;
      updateShoppingState((prev) => {
        const result = mergeIngredientsIntoList(prev.items, scaledIngredients);
        totalUpdated = result.addedCount + result.mergedCount;
        return { ...prev, items: result.nextItems };
      });

      render();
      showToast(`Dodano ${totalUpdated} ${getPluralSkladniki(totalUpdated)} z „${recipe.title}”`, true);
      break;
    }

    case 'toggle-item': {
      const id = target.dataset.id;
      if (!id) break;
      updateShoppingState((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === id ? { ...item, bought: !item.bought } : item)),
      }));
      render();
      break;
    }

    case 'dec-item': {
      const id = target.dataset.id;
      const step = Number.parseFloat(target.dataset.step ?? '1') || 1;
      if (!id) break;
      updateShoppingState((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          const nextAmount = roundAmount(Math.max(0.25, item.amount - step));
          return { ...item, amount: nextAmount };
        }),
      }));
      render();
      break;
    }

    case 'inc-item': {
      const id = target.dataset.id;
      const step = Number.parseFloat(target.dataset.step ?? '1') || 1;
      if (!id) break;
      updateShoppingState((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          return { ...item, amount: roundAmount(item.amount + step) };
        }),
      }));
      render();
      break;
    }

    case 'delete-item': {
      const id = target.dataset.id;
      if (!id) break;
      updateShoppingState((prev) => ({
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      }));
      render();
      break;
    }

    case 'toggle-hide-bought':
      updateShoppingState((prev) => ({
        ...prev,
        hideBought: !prev.hideBought,
      }));
      render();
      break;

    case 'clear-bought': {
      const boughtCount = state.shopping.items.filter((item) => item.bought).length;
      if (boughtCount === 0) break;
      updateShoppingState((prev) => ({
        ...prev,
        items: prev.items.filter((item) => !item.bought),
      }));
      render();
      showToast('Usunięto kupione produkty z listy.');
      break;
    }

    case 'open-clear-all':
      if (state.shopping.items.length === 0) break;
      state.confirmClearAllOpen = true;
      render();
      break;

    case 'cancel-clear-all':
      state.confirmClearAllOpen = false;
      render();
      break;

    case 'close-modal-backdrop':
      if (target.classList.contains('modal-backdrop')) {
        state.confirmClearAllOpen = false;
        render();
      }
      break;

    case 'confirm-clear-all':
      state.confirmClearAllOpen = false;
      updateShoppingState((prev) => ({
        ...prev,
        items: [],
      }));
      render();
      showToast('Wyczyszczono całą listę zakupów.');
      break;
  }
}

appRoot.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target) return;

  if (target.classList.contains('modal-backdrop')) {
    handleAction('close-modal-backdrop', target);
    return;
  }

  const actionEl = target.closest<HTMLElement>('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  if (action && action !== 'edit-item-qty') {
    handleAction(action, actionEl);
  }
});

appRoot.addEventListener('change', (event) => {
  const target = event.target as HTMLInputElement | null;
  if (!target || target.dataset.action !== 'edit-item-qty') return;

  const id = target.dataset.id;
  if (!id) return;

  const parsed = Number.parseFloat(target.value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    render();
    return;
  }

  updateShoppingState((prev) => ({
    ...prev,
    items: prev.items.map((item) => (item.id === id ? { ...item, amount: roundAmount(parsed) } : item)),
  }));
  render();
});

appRoot.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement | null;
  if (!form || form.id !== 'manual-add-form') return;
  event.preventDefault();

  const nameInput = form.elements.namedItem('name') as HTMLInputElement | null;
  const amountInput = form.elements.namedItem('amount') as HTMLInputElement | null;
  const unitInput = form.elements.namedItem('unit') as HTMLInputElement | null;

  const name = nameInput?.value.trim() ?? '';
  if (!name) {
    nameInput?.focus();
    showToast('Wpisz nazwę produktu przed dodaniem.');
    return;
  }

  const parsedAmount = Number.parseFloat((amountInput?.value ?? '1').replace(',', '.'));
  const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundAmount(parsedAmount) : 1;
  const unit = unitInput?.value.trim() ?? '';

  updateShoppingState((prev) => {
    const result = mergeIngredientsIntoList(prev.items, [{ name, amount, unit }]);
    return { ...prev, items: result.nextItems };
  });

  render();
  const nextNameInput = document.getElementById('manual-item-name') as HTMLInputElement | null;
  nextNameInput?.focus();
  showToast(`Dodano „${name}” do listy.`);
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.confirmClearAllOpen) {
    state.confirmClearAllOpen = false;
    render();
  }
});

window.addEventListener('popstate', () => {
  syncRouteFromHash();
  render();
});

async function initRecipes(): Promise<void> {
  state.recipesLoading = true;
  state.recipesError = null;
  render();

  try {
    state.recipes = await loadAllRecipes();
    state.recipesLoading = false;
  } catch (error) {
    state.recipesLoading = false;
    state.recipesError = error instanceof Error ? error.message : 'Nieznany błąd podczas wczytywania.';
  }
  render();
}

syncRouteFromHash();
void initRecipes();
