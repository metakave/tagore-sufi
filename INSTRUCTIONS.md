# Book Reader App Creation Instructions (`tagore-sufi`)

This document captures the exact mechanism, architecture, and workflow used in `../murtad-book` so you can create another mobile-first Bengali (or multilingual) book reader web app in this folder (`tagore-sufi`).

> **How to use:** Drop your source PDF (or manuscript) into this folder, open this project with an AI coding agent, and ask it to follow `INSTRUCTIONS.md` to extract the book into `app/src/book_data.json` and build the Vite + React reader app.

---

## 1. End-to-End Mechanism Overview

The project consists of two parts:

1. **Content Extraction Pipeline (Python)**
   - Reads the source PDF and converts it into a structured `book_data.json`.
   - Handles **broken Bengali PDF `ToUnicode` maps** by reading embedded TrueType fonts and reversing OpenType `GSUB` substitutions rather than trusting plain PDF text extraction.
   - Reorders Bengali visual glyphs into logical Unicode order, cleans OCR/font artifacts, splits pages into chapters by Table of Contents, and computes word counts & reading times.
2. **Mobile-First Reader Web App (`app/` — Vite + React)**
   - Native-feeling mobile app shell (`max-width: 640px`, safe-area insets, sticky header, translucent blurred bottom navigation bar).
   - 4 tabs: **Home**, **Reader**, **Table of Contents (TOC)**, and **Profile**.
   - 4 themes (`sepia`, `light`, `midnight`, `dark`), adjustable font size (`15px–28px`), and Serif/Sans Bengali webfont toggle, all persisted in `localStorage`.
   - Optional reader registration gate saving reader info to `readers.csv` during local dev (via a custom Vite middleware plugin at `POST /api/register`), which can be swapped for Cloudflare Pages Functions + D1 (or Supabase) in production.

---

## 2. Target Directory Structure

```text
tagore-sufi/
├── INSTRUCTIONS.md              # This guide
├── <your-book>.pdf              # Source PDF (place here)
├── parse_entire_book_to_json.py # PDF -> book_data.json extractor
├── book_data.json               # Extracted structured book JSON (copy to app/src/)
└── app/
    ├── index.html               # Bengali meta tags + Google Fonts
    ├── package.json             # React 19 + Vite + lucide-react
    ├── vite.config.js           # Includes /api/register -> readers.csv middleware
    ├── readers.csv              # Auto-created on first run (dev registration store)
    ├── public/
    │   ├── favicon.svg
    │   └── icons.svg
    └── src/
        ├── main.jsx
        ├── App.jsx              # Full 4-tab reader shell, modals, formatting rules
        ├── index.css            # Theme CSS variables, typography, safe areas, sheets
        └── book_data.json       # Bundled book data imported by App.jsx
```

---

## 3. Step 1 — PDF Extraction Pipeline (`parse_entire_book_to_json.py`)

### Dependencies
```bash
pip install pymupdf fonttools
```

### Key Extraction Technique (for Bengali PDFs with Custom/Broken Font Encodings)
If `page.get_text()` produces garbled Bengali (swapped kar `ি/ে/ৈ`, broken `reph`, missing conjuncts, or wrong characters), use the `murtad-book` font-stream decoding approach:

1. **Load & cache embedded fonts** via `fitz` (`doc.extract_font(xref)`) and `fontTools.ttLib.TTFont(io.BytesIO(fbytes[3]))`.
2. **Build reverse lookup maps**:
   - `g_to_u`: reverse of Unicode `cmap` (`glyph_name -> unicode_char`).
   - `single_rev`: reverse of GSUB `LookupType == 1` (`SingleSubst`) mappings (`substituted_glyph -> original_glyph`).
   - `lig_map`: GSUB `LookupType == 4` (`LigatureSubst`) mappings (`lig_glyph -> [first_glyph, ...components]`).
3. **Parse raw content streams** (`page.get_contents()` -> `doc.xref_stream(s)`):
   - Track active font via `/(\w+)\s+([\d\.]+)\s+Tf`.
   - On `TJ`/`Tj` lines, decode `<hex>` 4-hex-digit CIDs into glyph indices, resolve recursively through `lig_map`, `single_rev`, `g_to_u`, and `uniXXXX` names.
   - Convert large negative kerning numbers (`val < -250`) to spaces.
   - Treat `T*` or `' ` operators as paragraph breaks (`\n\n`).
4. **Fix Bengali visual-to-logical order** (`clean_bengali_text`):
   - Compose `o-kar`: `\u09C7\u09BE` → `\u09CB`
   - Move pre-base vowel signs (`ি`, `ে`, `ৈ`) after their full consonant cluster:
     ```python
     C = r'(?:[\u0995-\u09B9\u09DC-\u09DF]\u09BC?)'
     CLUSTER = rf'(?:{C}(?:\u09CD{C})*)'
     text = re.sub(rf'([\u09BF\u09C7\u09C8])({CLUSTER})', r'\2\1', text)
     ```
   - Fix `reph` (`র্`) and `rafala` (`্র`) ordering where font glyphs place them after the base consonant.
   - Apply a book-specific dictionary of common font corruption replacements (inspect a few pages first to discover any book-specific ligature glitches).
   - Strip repeating running headers/footers (e.g., book title + `page / totalPages`) via regex.
5. **Post-check formatting**:
   - Verify balanced parentheses, quotation marks, Bengali vs. English numerals, and footnote markers before finalizing `book_data.json`.

> **Note:** If the source PDF is already clean Unicode (check `page.get_text("text")` first), you can extract paragraphs directly with PyMuPDF without needing GSUB reversal—only use the GSUB decoder when `page.get_text()` is garbled.

### Required `book_data.json` Schema
Save the final output to both `book_data.json` and `app/src/book_data.json`:

```json
{
  "title": "বইয়ের বাংলা শিরোনাম",
  "englishTitle": "English Subtitle / Translation",
  "compiler": "লেখক / সংকলক",
  "editor": "সম্পাদক (optional)",
  "publisher": "প্রকাশনা (optional)",
  "publicationDate": "প্রকাশকাল (e.g., ২০২৬)",
  "totalPages": 200,
  "totalChapters": 12,
  "chapters": [
    {
      "id": "intro",
      "title": "ভূমিকা",
      "startPage": 1,
      "endPage": 6,
      "wordCount": 1200,
      "readTimeMinutes": 7,
      "paragraphs": [
        "প্রথম অনুচ্ছেদ...",
        "দ্বিতীয় অনুচ্ছেদ..."
      ],
      "subsections": [
        { "title": "উপ-শিরোনাম", "page": 3 }
      ]
    }
  ]
}
```
- **Reading time formula:** `max(1, round(wordCount / 180))` (average Bengali reading speed ≈ 180 words/minute).
- **Chapter IDs:** Use stable slug IDs (e.g., `intro`, `chapter_1`, `poetry`, `terminology`, `bibliography`, `about_book`).

---

## 4. Step 2 — Initialize the Reader Web App (`app/`)

```bash
cd app
npm create vite@latest . -- --template react
npm install lucide-react
```

### Reference `package.json` Dependencies
- Runtime: `react`, `react-dom`, `lucide-react`
- Dev: `vite`, `@vitejs/plugin-react`, `oxlint`
- Optional for full offline PWA: `vite-plugin-pwa`

### `index.html` Setup
- `<html lang="bn">`
- Mobile viewport with notch/safe-area support and disabled accidental zoom:
  ```html
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#0f172a" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  ```
- Load Google Fonts:
  - `Noto Serif Bengali` (weights 400, 500, 600, 700) — primary reading serif
  - `Hind Siliguri` (weights 400, 500, 600, 700) — clean sans UI / alternate reading font
  - `Inter` (weights 400, 500, 600, 700) — UI labels / English text

---

## 5. Step 3 — Reader UI, Themes & Features

Copy and adapt the design patterns from `../murtad-book/app/src/index.css` and `../murtad-book/app/src/App.jsx`:

### Visual System (`src/index.css`)
- **CSS Variables** for safe areas (`--sat`, `--sab`, `--sal`, `--sar`), font stacks, and 4 switchable themes via `[data-theme='...']` on `<html>`:
  - `sepia` (default warm paper: bg `#fbf0d9`, surface `#f4e8c1`, text `#433422`, accent `#b45309`)
  - `light` (clean white: bg `#f8fafc`, surface `#ffffff`, text `#0f172a`, accent `#2563eb`)
  - `midnight` (slate navy: bg `#0b1120`, surface `#0f172a`, text `#e2e8f0`, accent `#6366f1`)
  - `dark` (OLED black: bg `#000000`, surface `#121212`, text `#f1f5f9`, accent `#38bdf8`)
- **App Shell:** Centered column (`max-width: 640px`), sticky blurred top header (`.top-header`), fixed blurred bottom nav (`.bottom-nav`) with `padding-bottom: calc(8px + var(--sab))`.
- **Reader Typography:** Default `19px`, adjustable `15px–28px`, line-height `1.85`, justified text with `word-break: break-word`.

### Core Tabs (`src/App.jsx`)
1. **Home**
   - Gradient book cover card with badge, Bengali title, English title, author/compiler, editor, publisher, and **পড়া শুরু করুন (Start Reading)** button.
   - 3-card stats grid (total chapters, total word count in Bengali digits via `toBnNum()`, and a book-specific highlight metric).
   - **Resume Last Read** card showing the last saved chapter.
   - Book overview / blurb card.
2. **Reader**
   - Sticky top progress bar reflecting scroll percentage inside the current chapter.
   - Chapter header card (chapter index / total, title, estimated read time).
   - Rich paragraph rendering — adapt special blocks to fit **Tagore & Sufi** content:
     - Blockquotes / poems / songs / verses (styled like `.quran-verse` with left accent border, soft background, and citation badge).
     - Glossary / terminology bolding (term before `:`) for any glossary chapter.
     - Bibliography / references formatted line-by-line for source lists.
     - Interactive footnote jump links (`#fn-item-N`) with highlight flash and `↑ মূল লেখায় যান` back-reference button.
   - Bottom **Previous / Next Chapter** navigation buttons.
3. **TOC (সূচিপত্র)**
   - Live search bar filtering chapters by title.
   - Numbered chapter cards displaying Bengali index, title, page range (`startPage - endPage`), and read time.
4. **Profile (প্রোফাইল ও সেটিংস)**
   - Reader profile summary (or sign-up prompt).
   - Overall chapter progress bar (`(currentChapterIndex + 1) / chapters.length`).
   - About the author / publisher card.

### Settings Bottom Sheet
- Triggered by the `Type` (`Aa`) icon in the top header.
- Controls: 4 theme buttons, `A-` / `A+` font size buttons, `Serif` / `Sans` font style buttons.
- Persist all settings and `reader-last-chapter` in `localStorage`.

---

## 6. Step 4 — Registration Gate (Optional)

If you want to gate access behind a free registration form (Name, WhatsApp, Email, City):

- **Local Development (`vite.config.js`):** Add a Vite `configureServer` middleware handling `POST /api/register` that validates inputs and appends quoted CSV rows to `app/readers.csv` (`Timestamp,Name,WhatsApp,Email,City`).
- **Production Deployment (Cloudflare Pages):** Because Vite dev middleware does **not** run on static builds, replace `/api/register` with a **Cloudflare Pages Function** (`functions/api/register.js`) writing to **Cloudflare D1** (or Supabase / Firebase).
- If you do **not** need a registration gate for `tagore-sufi`, remove `showRegisterModal` gating inside `handleStartReading()` and the TOC tab handler so readers enter immediately.

---

## 7. Quick Customization Checklist for `tagore-sufi`

When creating this book from `../murtad-book`, be sure to update **every** book-specific string:
- [ ] Replace `<title>`, `meta description`, and theme color in `app/index.html`.
- [ ] Replace `book_data.json` in both root and `app/src/book_data.json`.
- [ ] Update header title on the `home` tab in `app/src/App.jsx`.
- [ ] Update cover card badge, metadata labels (Author/Compiler/Editor/Publisher), 3rd stat card, and summary blurb in `App.jsx`.
- [ ] Adapt special paragraph renderers (swap Quran/Hadith badges for Poetry/Song/Sufi Quote/Reference badges as appropriate for Rabindranath Tagore & Sufism).
- [ ] Update the "About Publisher" card on the `profile` tab.
- [ ] Verify Bengali conjuncts (যুক্তবর্ণ), vowel signs (কার), `reph`/`rafala`, and numerals render cleanly on both `serif` and `sans` fonts.
- [ ] Run `npm run build` in `app/` to confirm a clean production bundle.

---

## 8. Reference Files in `../murtad-book`

For exact implementation details, inspect:
- `../murtad-book/PLAN.md` — High-level PWA & Cloudflare architecture plan.
- `../murtad-book/parse_entire_book_to_json.py` — Working PDF GSUB-reversing extractor & TOC splitter.
- `../murtad-book/build_perfect_extractor.py` — Minimal reference test for GSUB glyph resolution.
- `../murtad-book/app/vite.config.js` — Dev CSV registration middleware.
- `../murtad-book/app/index.html` — Mobile meta tags & Bengali Google Fonts.
- `../murtad-book/app/src/index.css` — 4-theme CSS variables & native reader styling.
- `../murtad-book/app/src/App.jsx` — Complete 4-tab React reader application.
