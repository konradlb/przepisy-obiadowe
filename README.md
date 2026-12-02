# Spiżarnia — Książka kucharska

Minimalistyczna aplikacja statyczna w czystym TypeScript i czystym CSS (bez Reacta, Tailwinda i backendu).

Kod źródłowy napisany jest w TypeScript i korzysta z paczek npm (`js-yaml`, `marked`, `dompurify`), dlatego **wymaga jednorazowego kroku budowania** za pomocą Vite. Wynikowy katalog `dist/` jest w **100% statyczny** (HTML, JS, CSS, obrazy oraz pliki `.md` z przepisami) i nie potrzebuje żadnego serwera Node.js ani backendu — można go wrzucić bezpośrednio na dowolny hosting statyczny (GitHub Pages, Netlify, Cloudflare Pages, Vercel, Nginx itp.).

## Wymagania

- Node.js (zalecana wersja 20 lub nowsza) oraz npm

## Komendy

1. **Instalacja zależności:**

```bash
npm install
```

2. **Uruchomienie w trybie deweloperskim:**

```bash
npm run dev
```

3. **Sprawdzenie typów TypeScript:**

```bash
npm run lint
```

4. **Zbudowanie wersji statycznej do katalogu `dist/`:**

```bash
npm run build
```

5. **Lokalny podgląd zbudowanej wersji statycznej:**

```bash
npm run preview
```

> **Uwaga przy uruchamianiu lokalnym:** Przepisy `.md` są pobierane przez `fetch()`, dlatego po zbudowaniu aplikacji należy serwować zawartość katalogu `dist/` przez HTTP (np. poleceniem `npm run preview` lub na hostingu statycznym), a nie otwierać `dist/index.html` bezpośrednio z dysku przez protokół `file://`.

## Dodawanie własnych przepisów

1. Dodaj plik `.md` z nagłówkiem YAML do katalogu `public/recipes/`.
2. Dopisz nazwę nowego pliku do listy w `public/recipes/manifest.json`.
3. Jeśli chcesz opublikować zaktualizowaną paczkę produkcyjną, uruchom ponownie `npm run build` (lub podmień pliki bezpośrednio w `dist/recipes/` na serwerze statycznym).
