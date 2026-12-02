import DOMPurify from 'dompurify';
import { load as loadYaml } from 'js-yaml';
import { marked } from 'marked';
import type { Ingredient, Recipe } from '../types.ts';

interface RawFrontmatter {
  title?: unknown;
  prepTime?: unknown;
  servings?: unknown;
  image?: unknown;
  ingredients?: unknown;
}

interface RawIngredient {
  name?: unknown;
  amount?: unknown;
  unit?: unknown;
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

marked.setOptions({
  breaks: false,
  gfm: true,
});

function toSlug(filename: string): string {
  return filename.replace(/\.md$/i, '').trim();
}

function parseIngredients(raw: unknown): Ingredient[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((entry): Ingredient | null => {
      if (!entry || typeof entry !== 'object') {
        return null;
      }
      const item = entry as RawIngredient;
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name) {
        return null;
      }
      const parsedAmount =
        typeof item.amount === 'number'
          ? item.amount
          : typeof item.amount === 'string'
            ? Number.parseFloat(item.amount.replace(',', '.'))
            : 1;
      const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 1;
      const unit = typeof item.unit === 'string' ? item.unit.trim() : '';

      return { name, amount, unit };
    })
    .filter((item): item is Ingredient => item !== null);
}

function extractExcerpt(markdownBody: string): string {
  const lines = markdownBody
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('-') && !/^\d+\./.test(line));

  const firstParagraph = lines[0] ?? '';
  const plain = firstParagraph
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .trim();

  if (plain.length <= 135) {
    return plain;
  }
  return `${plain.slice(0, 132).trimEnd()}…`;
}

export function parseRecipeMarkdown(rawContent: string, filename: string): Recipe {
  const match = rawContent.match(FRONTMATTER_REGEX);
  let frontmatter: RawFrontmatter = {};
  let markdownBody = rawContent;

  if (match) {
    const [, yamlBlock, bodyBlock] = match;
    const loaded = loadYaml(yamlBlock);
    if (loaded && typeof loaded === 'object') {
      frontmatter = loaded as RawFrontmatter;
    }
    markdownBody = bodyBlock;
  }

  const slug = toSlug(filename);
  const title =
    typeof frontmatter.title === 'string' && frontmatter.title.trim().length > 0
      ? frontmatter.title.trim()
      : slug;
  const prepTime =
    typeof frontmatter.prepTime === 'string' && frontmatter.prepTime.trim().length > 0
      ? frontmatter.prepTime.trim()
      : '—';
  const servingsNum =
    typeof frontmatter.servings === 'number'
      ? frontmatter.servings
      : typeof frontmatter.servings === 'string'
        ? Number.parseInt(frontmatter.servings, 10)
        : 2;
  const servings = Number.isFinite(servingsNum) && servingsNum > 0 ? servingsNum : 2;
  const image =
    typeof frontmatter.image === 'string' && frontmatter.image.trim().length > 0
      ? frontmatter.image.trim()
      : undefined;

  const ingredients = parseIngredients(frontmatter.ingredients);
  const rawHtml = marked.parse(markdownBody, { async: false }) as string;
  const bodyHtml = DOMPurify.sanitize(rawHtml);
  const excerpt = extractExcerpt(markdownBody);

  return {
    slug,
    title,
    prepTime,
    servings,
    image,
    ingredients,
    bodyHtml,
    excerpt,
  };
}

export async function loadAllRecipes(): Promise<Recipe[]> {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const manifestUrl = `${normalizedBase}recipes/manifest.json`;

  const manifestResponse = await fetch(manifestUrl);
  if (!manifestResponse.ok) {
    throw new Error(`Nie udało się wczytać listy przepisów (${manifestResponse.status}).`);
  }

  const filenames: unknown = await manifestResponse.json();
  if (!Array.isArray(filenames)) {
    throw new Error('Plik manifest.json ma nieprawidłowy format.');
  }

  const validFiles = filenames.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);

  const recipes = await Promise.all(
    validFiles.map(async (filename) => {
      const recipeUrl = `${normalizedBase}recipes/${encodeURIComponent(filename)}`;
      const response = await fetch(recipeUrl);
      if (!response.ok) {
        throw new Error(`Nie udało się wczytać przepisu: ${filename}`);
      }
      const markdown = await response.text();
      return parseRecipeMarkdown(markdown, filename);
    }),
  );

  return recipes;
}
