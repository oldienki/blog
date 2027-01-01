# Architecture Proposal: Slidecast Player, Importer, and R2 CORS Pipeline
<!-- Link base: write standard relative Markdown links resolved from this file's directory (docs/proposals/). -->

> **Note:** This proposal follows the workflow defined in [PROPOSAL.md](../../agentic/PROPOSAL.md).

- **Author:** oldienki + Antigravity
- **Created:** 2027-01-01
- **Status:** implemented
- **Implemented:** 2027-01-01

## 1. Summary

This proposal introduces the complete SysNotes blog slidecast pipeline: Cloudflare R2 CORS configuration and verification, a local Python `upload-slidecast` CLI that imports packed multilingual dual-theme slidecasts or raw `agentic` slidecast bundles, an Astro build/dev integration with `rehypeSlidecast` for `![Caption](slidecast:<name>)` embeds, and a zero-dependency `<sysnotes-player>` Web Component loaded lazily only on pages that embed a slidecast. It solves the gap between static images/diagrams and time-based technical presentations or narrated deep dives across Russian, English, and Spanish without adding JavaScript overhead to ordinary posts or external secrets to CI.

## 2. Motivation

SysNotes currently supports two static media primitives: `media:<name>` raster images in Cloudflare R2 ([media.ts](../../src/utils/media.ts)) and `diagram:<name>` inline SVGs ([diagram.ts](../../src/utils/diagram.ts)). Neither primitive supports multi-slide presentations, synchronized narration audio, chapters, speaker notes, or multi-language subtitles.

Authoring tools in `agentic` now produce portable dual-theme (`light` + `dark`) slidecast bundles in both Marp WebP and Typst pure-vector SVG formats, as well as narrated DeepDive bundles with mono AAC `.m4a` audio and WebVTT subtitles. SysNotes needs a matching import, storage, build-time resolution, and browser playback layer that:

- Imports either one self-contained packed `.slidecast.json` file (copied directly from another repository) or 1–3 raw `agentic` bundle directories.
- Serves pure-vector SVG decks across all available languages and both themes in a single HTTP request with zero ID collision.
- Fetches AAC audio and WebP slides from Cloudflare R2 (`https://media.oldienki.xyz`) with proper CORS headers.
- Keeps ordinary posts at zero player JS overhead and preserves autonomous GitHub Actions builds (see [ARCHITECTURE.md](../ARCHITECTURE.md)).

## 3. Current Architecture

SysNotes builds static localized HTML in `src/` via Astro 7, Tailwind CSS 4, and TypeScript 6. Local Python CLIs (`upload-media`, `update-diagram`, `translate`) prepare Git-tracked `.toml` catalogs and R2 objects before commit.

Relevant existing components:

- **Rehype pipeline ([astro.config.ts](../../astro.config.ts)):** Runs `rehypeMedia` and `rehypeDiagram` inside `unified()`.
- **Locale inference & flat catalog validation ([diagram.ts](../../src/utils/diagram.ts), [rehypeDiagram.ts](../../src/utils/rehypeDiagram.ts)):** Infers `ru`/`en`/`es` from the Markdown file path, enforces flat names via `FLAT_NAME_RE`, and switches `.diagram-light`/`.diagram-dark` via `html[data-theme="dark"]` in [typography.css](../../src/styles/typography.css).
- **Theme & transitions ([theme.ts](../../src/scripts/theme.ts), [Layout.astro](../../src/layouts/Layout.astro)):** Syncs `data-theme` and `.dark` on `<html>` across Astro `ClientRouter` swaps.
- **Image lightbox ([index.astro](../../src/pages/%5Blang%5D/posts/%5B...slug%5D/index.astro)):** Binds click/keyboard zoom to every `img` inside `#article` not inside `<a>`.
- **R2 publishing ([upload-media](../../upload-media)):** Uploads SHA-256 content-addressed objects to `r2:blog-media` via `rclone` and records object keys in `media/*.toml`.

```mermaid
flowchart TD
    MD["Markdown Post (ru/en/es)"] --> RM["rehypeMedia (media:name)"]
    MD --> RD["rehypeDiagram (diagram:name)"]
    RM --> R2["Cloudflare R2 (no CORS yet)"]
    RD --> HTML["Static HTML + Theme CSS"]
    HTML --> LB["Article Image Lightbox"]
```

## 4. Proposed Changes

### Structural Changes

1. **R2 CORS Configuration & Verification (`docs/r2-cors.json`, `upload-slidecast --check-cors`):**
   - Add `docs/r2-cors.json` defining the Cloudflare R2 CORS policy for `blog-media` (`AllowedOrigins`: `https://blog.oldienki.xyz`, `http://localhost:4321`, `http://127.0.0.1:4321`; `AllowedMethods`: `GET`, `HEAD`; `AllowedHeaders`: `Range`, `If-None-Match`, `If-Modified-Since`; `ExposeHeaders`: `Content-Range`, `Content-Length`, `Accept-Ranges`, `ETag`; `MaxAgeSeconds`: `86400`).
   - Add `--check-cors` mode to `upload-slidecast` (and `just check-r2-cors` in [Justfile](../../Justfile)) that sends an HTTP `OPTIONS` preflight request via Python stdlib `urllib.request` to verify `Access-Control-Allow-Origin` and `Access-Control-Allow-Methods` on `https://media.oldienki.xyz` without storing Cloudflare API tokens in the repository.

2. **Slidecast Importer CLI (`upload-slidecast`, `Justfile`):**
   - Add a stdlib-only Python 3.11+ executable `upload-slidecast` at the repository root (matching `upload-media` and `update-diagram`) and a `slidecasts` recipe in [Justfile](../../Justfile).
   - Support two input forms:
     - **Packed single file:** A `slidecast-pack` v1 JSON file (`<name>.slidecast.json`, produced by external projects via `agentic` `pack`) containing 1–3 languages and both `light`/`dark` themes, with optional sibling or referenced `.m4a` audio files.
     - **Bundle directories:** 1–3 `agentic` `slidecast.json` v1 bundle directories (`output/slidecasts/<slug>` or `output/deepdives/<slug>.slidecast`), merged by language into one catalog entry.
   - Validate flat output name (`^[A-Za-z0-9][A-Za-z0-9._-]*$`), reject path traversal, enforce `slide_format` consistency (`"svg"` or `"webp"`), reject embedded raster payloads (`data:image/(?!svg\+xml\b)`) inside SVG strings, and verify slide-ID parity across languages when multiple languages are imported.
   - Upload binary assets (`.m4a` audio and `.webp` slides) to `r2:blog-media` by SHA-256 (`<sha256>.m4a`, `<sha256>.webp`) via `rclone`, skipping objects already present on remote.
   - Write two Git-tracked files per slidecast under `slidecast/`:
     - `slidecast/<name>.toml` — concise human-readable catalog for build-time resolution and Git review.
     - `slidecast/<name>.json` — single runtime payload containing all imported languages (`ru`/`en`/`es`), both themes (`light`/`dark`), inline SVG strings (for `svg`) or R2 object keys (for `webp`), chapters, speaker notes, timelines, and WebVTT text.

3. **Build-Time Resolver, Rehype Plugin, and Astro Static Asset Integration:**
   - `src/utils/slidecast.ts`: Resolves `slidecast:<name>` against `slidecast/<name>.toml` and reads slide 1 metadata/cover payload from `slidecast/<name>.json`. Enforces flat names and directory containment matching [diagram.ts](../../src/utils/diagram.ts). Falls back cleanly to `default_lang` when the post locale is not present in `[langs]`.
   - `src/utils/rehypeSlidecast.ts`: Replaces standalone `<p><img src="slidecast:<name>" alt="..."></p>` (and inline `img`) with `<figure class="slidecast-wrapper">` containing `<sysnotes-player>` and lightweight SSR cover markup (slide 1 in `light` and `dark` variants for no-JS readers and RSS feeds) plus optional `<figcaption>`.
   - `src/utils/slidecastIntegration.ts`: Custom Astro integration registered in [astro.config.ts](../../astro.config.ts) that:
     - Serves `slidecast/*.json` at `/slidecast/<name>.json` during `astro dev` via `astro:server:setup` Vite middleware.
     - Copies `slidecast/*.json` into `dist/slidecast/` during `astro:build:done`.
     - Eliminates file duplication in `public/`.
   - **Lightbox exclusion ([index.astro](../../src/pages/%5Blang%5D/posts/%5B...slug%5D/index.astro)):** Update `initLightbox()` selectors (`image.closest("a, sysnotes-player")`) so player cover images and slides never open the article image zoom dialog.

4. **Lazy `<sysnotes-player>` Web Component (`src/scripts/sysnotes-player.ts`, `src/scripts/vtt.ts`):**
   - **Lazy boot in [Layout.astro](../../src/layouts/Layout.astro):** Add a 6-line boot check on `astro:page-load` that executes `void import("@/scripts/sysnotes-player")` only when `document.querySelector("sysnotes-player")` matches. Ordinary posts download zero player JS.
   - **Shadow DOM rendering & theme sync:** Encapsulates player UI and inline SVG slides inside Shadow DOM to guarantee zero SVG `id` collisions across multiple players and full support for selectable slide text and nested Mermaid `data:image/svg+xml` in Safari/Chrome/Firefox. Inherits SysNotes design tokens (`--background`, `--foreground`, `--accent`, `--muted`, `--border`, `--font-app`) from [theme.css](../../src/styles/theme.css). Watches `<html data-theme>` via `MutationObserver` to switch `light`/`dark` slides and chrome immediately.
   - **Deck & DeepDive playback:**
     - Fetches `/slidecast/<name>.json` once; switching themes or languages requires zero additional HTTP requests (WebP slides preload the next slide from R2).
     - Silent Deck mode: slide stage, previous/next buttons, slide counter (`N / M`), chapter selector, language selector (when > 1 language), collapsible speaker notes, fullscreen presentation mode, keyboard shortcuts (`ArrowLeft`/`ArrowRight`, `Home`/`End`, `F`, `N`).
     - Narrated DeepDive mode: adds `<audio crossorigin="anonymous">`, play/pause (`Space`/`K`), scrubbable progress bar with chapter markers, playback speed (`0.75x`, `1x`, `1.25x`, `1.5x`, `2x` saved in `localStorage`), `Media Session API`, and slide-ID-aligned language switching (maps active `slide_id` and relative progress inside that slide when switching `ru`/`en`/`es` mid-playback).
   - **Subtitle UX (`src/scripts/vtt.ts` + `<sysnotes-player>`):**
     - Parses UTF-8 WebVTT cues including `<v Speaker>` voice tags.
     - Disabled by default when `postLang === activeAudioLang`; enabled automatically when `postLang !== activeAudioLang`; manual toggle via `CC` button or `C` key persists user choice in `localStorage`.
     - **Blog (page) mode:** Renders as a collapsible dropdown overlay panel directly below the slide presentation frame so it never obscures slide content.
     - **Presentation (fullscreen) mode:** Renders as a multi-line (2–3 lines) high-contrast overlay at the bottom of the fullscreen stage.
   - **Localized chrome strings:** Extend [types.ts](../../src/i18n/types.ts) and [ru.ts](../../src/i18n/lang/ru.ts), [en.ts](../../src/i18n/lang/en.ts), [es.ts](../../src/i18n/lang/es.ts) with an optional `player` UI string table, embedded on `<sysnotes-player>` via `data-lang` (with built-in `ru`/`en`/`es` dictionary inside `sysnotes-player.ts` so the component remains self-contained).

### Data and Type Changes

1. **Catalog descriptor (`slidecast/<name>.toml`):**
```toml
schema_version = 1
name = "uart-overview"
default_lang = "ru"
slide_format = "svg" # "svg" | "webp"
aspect_ratio = "16:9"
width = 960
height = 540
themes = ["light", "dark"]
caption = true
pack = "uart-overview.json"

[title]
ru = "Обзор UART"
en = "UART Overview"
es = "Resumen de UART"

[langs.ru]
mode = "deepdive" # "deck" | "deepdive"
slide_count = 10
audio = "<sha256>.m4a" # omitted in deck mode
duration_ms = 245000
has_subtitles = true
```

2. **Packed runtime payload (`slidecast/<name>.json`, `slidecast-pack` v1):**
```json
{
  "schema_version": 1,
  "pack_format": "slidecast-pack",
  "id": "uart-overview",
  "default_lang": "ru",
  "slide_format": "svg",
  "aspect_ratio": "16:9",
  "width": 960,
  "height": 540,
  "themes": ["light", "dark"],
  "langs": {
    "ru": {
      "mode": "deepdive",
      "title": "Обзор UART",
      "subtitle": "",
      "audio": {
        "object": "<sha256>.m4a",
        "codec": "aac",
        "sample_rate": 48000,
        "channels": 1,
        "duration_ms": 245000
      },
      "subtitles_vtt": "WEBVTT\n\n00:00:00.000 --> 00:00:04.200\n<v Alex>...",
      "slides": [
        {
          "id": "title",
          "index": 1,
          "heading": "Обзор UART",
          "chapter_index": 0,
          "notes": "...",
          "light": "<svg ...>...</svg>",
          "dark": "<svg ...>...</svg>"
        }
      ],
      "chapters": [
        { "index": 1, "id": "intro.md", "title": "Введение", "slide_id": "title", "start_ms": 0, "end_ms": 45000 }
      ],
      "timeline": [
        { "start_ms": 0, "end_ms": 12400, "slide_id": "title", "chapter_index": 1 }
      ]
    }
  }
}
```
For `slide_format = "webp"`, `slides[i].light` and `slides[i].dark` in `blog`'s runtime `slidecast/<name>.json` hold the R2 object keys (`"<sha256>.webp"`), resolved at runtime against `data-media-base`. For `slide_format = "svg"`, they hold optimized pure-vector `<svg>...</svg>` strings. When importing an external `agentic` `slidecast-pack` v1 file (`<name>.slidecast.json`), `upload-slidecast` maps input relative paths (`audio.file` and WebP slide paths) to uploaded SHA-256 R2 object keys (`audio.object` and `"<sha256>.webp"`).

### Concurrency and State Changes

- **Browser lifecycle:** Each `<sysnotes-player>` instance owns its `<audio>` element, `MutationObserver`, fullscreen listener, and keyboard handlers. `disconnectedCallback()` and an `astro:before-swap` listener pause audio, release object/event listeners, and exit fullscreen cleanly on Astro `ClientRouter` navigation.
- **Persistent client preferences:** Playback speed (`sysnotes-player-rate`) and explicit subtitle toggle (`sysnotes-player-cc`) persist in `localStorage` with `try/catch` guards for private browsing.
- **Single-active-audio policy:** Starting playback on one `<sysnotes-player>` dispatches a `CustomEvent("sysnotes-player:play")` on `window` so any other playing player on the same page pauses automatically.

### Integration Changes

- **Cloudflare R2 (`r2:blog-media`):** Gains CORS policy via `docs/r2-cors.json` so browsers can fetch `.m4a` with `crossorigin="anonymous"` and byte-range requests (`Range`).
- **Companion `agentic` repository:** `agentic` separately implements `pack` + standalone single-page HTML previewer targeting the exact `slidecast-pack` v1 schema defined above so external projects export one portable `.slidecast.json` file directly ready for `./upload-slidecast`.

```mermaid
flowchart TD
    PACK["External Project: name.slidecast.json (1 file)"] --> CLI["blog: ./upload-slidecast"]
    RAW["Or 1-3 agentic bundle dirs"] --> CLI
    CLI -->|"m4a / webp by SHA-256"| R2["Cloudflare R2 (CORS enabled)"]
    CLI -->|"slidecast/name.toml + slidecast/name.json"| GIT["Git Catalog"]
    GIT --> INT["slidecastIntegration (dev middleware + dist/ copy)"]
    GIT --> REH["rehypeSlidecast (SSR cover slide 1)"]
    REH --> DOM["figure > sysnotes-player (data-src)"]
    DOM --> BOOT["Layout lazy import (0 JS if absent)"]
    BOOT --> WC["sysnotes-player (Shadow DOM + 1 JSON fetch)"]
    WC --> R2
```

## 5. Trade-offs

### Benefits
- **Single-file portability & 1-request load:** Storing all available languages and both themes in `slidecast/<name>.json` simplifies copying presentations from external projects into `blog`, loads the entire deck in one HTTP request (~200–350 KB brotli/gzip for a 12-slide vector deck), and makes theme/language switching instantaneous.
- **Zero-JS impact on ordinary posts:** Dynamic `import()` ensures posts without `slidecast:` pay zero player JavaScript download or parse cost.
- **Shadow DOM & pure-vector fidelity:** Inline SVG inside Shadow DOM isolates IDs across multiple players, enables selectable text on slides, and avoids Safari nested-`data:image/svg+xml` quirks inside `<img>`.
- **Clean Astro + lightbox integration:** Excluding `sysnotes-player` in `initLightbox()` prevents click conflicts, and soft `default_lang` fallback avoids blocking post translations when only the master language slidecast exists.

### Costs and Risks
- **Larger JSON payload for very long SVG decks (30+ slides × 3 langs):** A very large deck could exceed 1 MB compressed. Mitigation: `upload-slidecast` emits a warning when `slidecast/<name>.json` exceeds 3 MB raw (recommending Marp WebP in R2 for heavy decks).
- **CORS misconfiguration on R2:** Missing CORS headers break `<audio crossorigin="anonymous">` playback on production or localhost. Mitigation: Provide `docs/r2-cors.json` and `./upload-slidecast --check-cors` preflight verification.
- **Custom Web Component accessibility maintenance:** Owning keyboard navigation, ARIA roles, and fullscreen focus management in-house. Mitigation: Keep DOM structure minimal, use native `<button>`/`<select>`/`<input type="range">` controls inside Shadow DOM, and add unit + browser smoke tests.

### Alternatives Considered
- **Separate `.svg` file per slide/lang/theme in Git:** Rejected because it creates 60–90 small files per 15-slide 3-language deck, complicates copying presentations from external repositories, and adds multi-request waterfall complexity for small vector payloads.
- **Rendering SVG slides via `<img src="...svg">`:** Rejected because it disables text selection on slides and risks Safari issues with Typst's embedded Mermaid `data:image/svg+xml` payloads.
- **Media Chrome / Vidstack / Reveal.js:** Rejected due to unnecessary bundle size, awkward silent-deck handling, and Astro `ClientRouter` lifecycle friction.

## 6. Implementation Plan

Execute this proposal under [WORKFLOW.md](../../agentic/WORKFLOW.md) using the **Standard** plan tier in `project/PLAN_slidecast_player_and_pipeline.md` (local-only; matches High-Risk Categories: public interface/Markdown syntax and deployment/R2 CORS configuration).

1. **Task 1: R2 CORS Policy Template and Verification Helper**
   - **Goal:** Document and automate verification of Cloudflare R2 CORS headers for `blog-media`.
   - **Files to touch:** `docs/r2-cors.json` (new), `Justfile` (modify).
   - **Approach:** Create `docs/r2-cors.json` with `AllowedOrigins` (`https://blog.oldienki.xyz`, `http://localhost:4321`, `http://127.0.0.1:4321`), `AllowedMethods` (`GET`, `HEAD`), `AllowedHeaders` (`Range`, `If-None-Match`, `If-Modified-Since`), `ExposeHeaders` (`Content-Range`, `Content-Length`, `Accept-Ranges`, `ETag`), and `MaxAgeSeconds` (`86400`). Add `check-r2-cors` recipe in `Justfile` calling `./upload-slidecast --check-cors`.
   - **Tips and hints:** Verify `docs/r2-cors.json` parses with `python3 -m json.tool` and matches Cloudflare R2 dashboard JSON schema (`rules` array or standard S3 CORS rule format — document exact R2 dashboard paste format).
   - **References:** `upload-media:18-20`, `astro-paper.config.ts:5-6`.

2. **Task 2: `upload-slidecast` Python CLI Importer**
   - **Goal:** Import packed `.slidecast.json` files or 1–3 `agentic` slidecast bundles into `slidecast/<name>.toml` + `slidecast/<name>.json` and upload binary assets to R2.
   - **Files to touch:** `upload-slidecast` (new, executable), `Justfile` (modify), `tests/test_upload_slidecast.py` (new).
   - **Approach:** Implement stdlib-only Python 3.11+ CLI reusing `sha256_file`, `remote_exists`, and `rclone copyto` conventions from `upload-media`. Parse either `slidecast-pack` v1 JSON or raw `agentic` `slidecast.json` v1 bundle directories (`--name`, `--default-lang`, `--caption`, `--dry-run`, `--check-cors`). Validate flat names, reject embedded raster `data:image/(?!svg\+xml\b)` in SVG, verify slide-ID parity across languages, upload `.m4a` and `.webp` to `r2:blog-media` with bounded subprocess timeouts, and atomically write `slidecast/<name>.toml` and `slidecast/<name>.json`. Warn if packed JSON exceeds 3 MB raw.
   - **Tips and hints:** Keep pure validation/merging functions separate from CLI `main()` so `tests/test_upload_slidecast.py` tests every edge case with mocked `rclone` and no network access. Use `PYTHONDONTWRITEBYTECODE=1`.
   - **References:** `upload-media:1-140`, `agentic/tools/presentation/slidecast_pack.py`, `agentic/tools/presentation/engines/typst/runner.py:1557-1579`, `agentic/tools/deepdive/common.py:1123-1157`.

3. **Task 3: Build-Time Resolver, `rehypeSlidecast`, and Astro Static Asset Integration**
   - **Goal:** Resolve `![Caption](slidecast:<name>)` in Markdown/MDX, emit SSR cover slide 1, serve/copy `slidecast/*.json` in dev and build, and exclude player from the article lightbox.
   - **Files to touch:** `src/utils/slidecast.ts` (new), `src/utils/rehypeSlidecast.ts` (new), `src/utils/slidecastIntegration.ts` (new), `astro.config.ts` (modify), `src/styles/typography.css` (modify), `src/pages/[lang]/posts/[...slug]/index.astro` (modify), `tests/slidecast.test.ts` (new).
   - **Approach:** Mirror `src/utils/diagram.ts` and `src/utils/rehypeDiagram.ts` for flat-name validation, path-containment checks, locale inference (`inferLocaleFromPath`), and standalone-paragraph replacement. Fall back to `default_lang` if the post locale is absent in `[langs]`. Render slide 1 (`light` + `dark`) inside `<sysnotes-player>` as SSR cover markup styled by `.slidecast-wrapper` in `typography.css` (with `suffixSvgIds` applied when inline SVG cover is embedded so multiple players never collide in light DOM). Register `slidecastIntegration()` in `astro.config.ts` to serve `/slidecast/<name>.json` via Vite middleware in `astro:server:setup` (enforcing `FLAT_NAME_RE` and path containment) and copy `slidecast/*.json` into `fileURLToPath(dir)` (`dist/slidecast/`) in `astro:build:done`. Update `initLightbox()` in `index.astro` to skip any `img` matching `image.closest("a, sysnotes-player")`.
   - **Tips and hints:** Respect ESLint's `"no-console": "error"` (`eslint.config.js:20`) in all `.ts`/`.astro` files. Do not import `src/utils/withBase.ts` inside `rehypeSlidecast.ts` because `withBase.ts` reads `import.meta.env.BASE_URL` at module load and crashes direct `node --test` runs; accept an optional `basePath` option (default `"/"`) in `rehypeSlidecast` instead.
   - **References:** `src/utils/diagram.ts:1-225`, `src/utils/rehypeDiagram.ts:1-178`, `src/utils/autoPubDatetime.ts:90-123`, `src/pages/[lang]/posts/[...slug]/index.astro:298-330,640-650`.

4. **Task 4: WebVTT Parser and Lazy `<sysnotes-player>` Web Component**
   - **Goal:** Implement the unified Shadow DOM player for silent Deck and narrated DeepDive modes with zero-JS overhead on ordinary posts.
   - **Files to touch:** `src/scripts/vtt.ts` (new), `src/scripts/sysnotes-player.ts` (new), `src/layouts/Layout.astro` (modify), `src/i18n/types.ts` (modify), `src/i18n/lang/ru.ts` (modify), `src/i18n/lang/en.ts` (modify), `src/i18n/lang/es.ts` (modify), `tests/vtt.test.ts` (new).
   - **Approach:** Implement `parseVtt(text)` in `src/scripts/vtt.ts` handling `WEBVTT` headers, `HH:MM:SS.mmm` and `MM:SS.mmm` timestamps, `<v Speaker>` tags, and multi-line cues. Implement `SysNotesPlayer extends HTMLElement` in `src/scripts/sysnotes-player.ts` using Shadow DOM styled with inherited CSS variables from `src/styles/theme.css`. Implement theme observation (`MutationObserver` on `document.documentElement`), single-fetch JSON loading, inline SVG vs R2 WebP rendering (with next-slide preload), Deck controls, DeepDive `<audio crossorigin="anonymous">` + timeline + chapter ticks + speed + `Media Session API`, slide-ID-aligned language switching, and subtitle UX (off by default, auto-on when `postLang !== activeAudioLang`, dropdown overlay below viewport in blog mode, multi-line overlay in fullscreen presentation mode). Add the 6-line lazy `import("@/scripts/sysnotes-player")` loader in `Layout.astro` on `astro:page-load`, and clean teardown on `disconnectedCallback` + `astro:before-swap`.
   - **Tips and hints:** Never call `console.*` in TypeScript (`eslint.config.js`). Guard `localStorage` and `navigator.mediaSession` access for restricted environments. Escape or safely construct DOM nodes for subtitle text and speaker names (never inject untrusted `innerHTML` for VTT text; use `textContent`). Validate SVG strings come from trusted repo-checked `slidecast/*.json` and sanitize `<script>` tags defensively before inserting into Shadow DOM.
   - **References:** `src/scripts/theme.ts:1-69`, `src/styles/theme.css:1-34`, `src/layouts/Layout.astro:210-239`.

5. **Task 5: End-to-End Verification, Lint/Build Gates, and Docs Sync**
   - **Goal:** Verify full pipeline in a real `astro dev` / `astro build` run, pass all tests and CI checks, and update `docs/ARCHITECTURE.md` and `docs/sketches/interactive_media.md`.
   - **Files to touch:** `docs/ARCHITECTURE.md` (modify), `docs/sketches/interactive_media.md` (modify).
   - **Approach:** Run `node --test tests/slidecast.test.ts tests/vtt.test.ts tests/diagram.test.ts`, `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -v`, `pnpm run lint`, `pnpm run format:check`, and `pnpm run build`. Verify in browser (`astro dev` + `ide-browser`) using a temporary smoke-test slidecast post (removed before commit) across light/dark themes, blog/fullscreen subtitle modes, and `ClientRouter` navigation. Update `docs/ARCHITECTURE.md` with the new slidecast components and invariants.
   - **Tips and hints:** Never leave temporary test posts or `slidecast/` fixture files committed unless explicitly requested. Check that ordinary posts in `dist/` reference zero `sysnotes-player` script chunks in HTML.
   - **References:** `.github/workflows/ci.yml:1-44`, `docs/ARCHITECTURE.md:1-219`.

## 7. Implementation Guidance

### Approach Rationale
- **Single packed JSON (`slidecast/<name>.json`) over per-slide files:** Vector SVG slides are small (15–30 KB each) and compress heavily together across themes and languages. One file makes cross-repository handoff trivial (copy 1 file from `agentic` into `blog`), loads deterministically in 1 HTTP request, and guarantees instant theme/language switches.
- **Shadow DOM inline SVG over `<img>`:** Inline SVG preserves selectable text and avoids Safari's restrictions on nested `data:image/svg+xml` payloads (which Typst produces for Mermaid diagrams), while Shadow DOM isolates SVG `id` namespaces completely per player instance.
- **Vite middleware + `astro:build:done` copy over `public/slidecast/`:** Keeps `slidecast/` as the single source of truth in Git (parallel to `media/` and `diagram/`) without committing duplicate copies under `public/`.
- **Dynamic `import()` in `Layout.astro`:** Astro bundles static `<script>` imports into every page using that layout; checking `document.querySelector("sysnotes-player")` before calling `import("@/scripts/sysnotes-player")` lets Vite code-split the player into a separate chunk fetched only when needed.

### Prerequisites
- Read `src/utils/diagram.ts` and `src/utils/rehypeDiagram.ts` to match error messages, flat-name regexes, and `hast` helpers.
- Read `src/scripts/theme.ts` and `src/styles/theme.css` to understand `data-theme`, `.dark`, and Astro `ClientRouter` events (`astro:page-load`, `astro:before-swap`, `astro:after-swap`).
- Read `upload-media` to match `rclone` bucket naming (`r2:blog-media`) and SHA-256 content-addressing conventions.
- Note ESLint's strict `"no-console": "error"` rule in `eslint.config.js` and Prettier formatting enforced by `.github/workflows/ci.yml`.

### Tips and Hints
- **Slide-ID language alignment math:** When switching from language A at `currentTimeMs` to language B, find the active timeline cue `cA` (`start_ms <= t < end_ms`), compute `ratio = (t - cA.start_ms) / max(1, cA.end_ms - cA.start_ms)`, find cue `cB` with `cB.slide_id === cA.slide_id` in language B, and seek to `cB.start_ms + ratio * (cB.end_ms - cB.start_ms)` (clamped to `[0, duration_ms]`).
- **Audio element CORS order:** Set `audio.crossOrigin = "anonymous"` **before** setting `audio.src`, otherwise browsers send a non-CORS request first and cache a CORS-less response.
- **Subtitle dropdown geometry:** In blog mode, place the collapsible subtitle drawer in normal document flow or anchored immediately below the `.player-controls` row so it never overlaps the 16:9 slide stage; in `:fullscreen`, switch it via CSS `:host(:fullscreen)` / fullscreen class to a bottom-centered 2–3 line semi-transparent scrim overlay.
- **Fullscreen target:** Call `this.requestFullscreen()` on the `<sysnotes-player>` host element (with `webkitRequestFullscreen` fallback if needed) so controls, slides, and the multi-line subtitle overlay all remain visible in fullscreen.

### Reference Material
- [ARCHITECTURE.md](../ARCHITECTURE.md) — Current SysNotes subsystems, rehype pipeline, and enforced invariants.
- [interactive_media.md](../sketches/interactive_media.md) — Parent design sketch defining the `agentic` vs `blog` boundary and Slice 2–4 roadmap.
- [diagram.ts](../../src/utils/diagram.ts) & [rehypeDiagram.ts](../../src/utils/rehypeDiagram.ts) — Reference implementation for flat catalog resolution, locale inference, and SVG ID suffixing.
- [autoPubDatetime.ts](../../src/utils/autoPubDatetime.ts) — Reference Astro integration using `astro:server:setup`.
- [upload-media](../../upload-media) — Reference Python CLI for SHA-256 hashing and `rclone` uploads to `r2:blog-media`.
- [index.astro](../../src/pages/%5Blang%5D/posts/%5B...slug%5D/index.astro) — Post template containing `initLightbox()` that must exclude `sysnotes-player`.

## 8. Testing Strategy

`docs/TESTING_NOTES.md` does not exist in this repository; tests follow the existing harnesses in `tests/` (`node --test` for TypeScript utilities using Node 24 native TS stripping, and `python3 -m unittest` for Python CLIs).

- **Unit tests:**
  - `tests/test_upload_slidecast.py`: Triad coverage for importing packed `slidecast-pack` v1 JSON, merging 1–3 raw `agentic` bundles (both Typst SVG and Marp WebP, silent and narrated), rejecting raster `data:image/png` inside SVG while allowing `data:image/svg+xml`, rejecting slide-ID mismatch across languages, rejecting path traversal, mocked `rclone` deduplication/upload, 3 MB warning threshold, and `--check-cors` preflight response validation (200 with headers vs missing CORS header).
  - `tests/slidecast.test.ts`: Triad coverage for `isSlidecastRef`, `resolveSlidecastRef`, flat-name validation, path-traversal rejection, `default_lang` fallback when post locale is absent, missing TOML/JSON build failure, `rehypeSlidecast` standalone paragraph vs inline replacement, SSR cover slide 1 rendering (`light` + `dark`), and ID suffixing on repeated slidecasts on one page.
  - `tests/vtt.test.ts`: Triad coverage for `parseVtt` (standard `HH:MM:SS.mmm` and `MM:SS.mmm`, `<v Speaker>` extraction, multi-line cues, UTF-8 Cyrillic/Spanish diacritics, malformed cues ignored safely, binary/linear active cue lookup).
- **Integration tests:**
  - Verify `slidecastIntegration` copies `slidecast/*.json` into `dist/slidecast/` on `pnpm run build` and serves `/slidecast/<name>.json` with `application/json` in `astro dev`.
  - Verify `pnpm run lint`, `pnpm run format:check`, and `pnpm run build` (`astro check && astro build && pagefind`) pass cleanly.
- **End-to-end tests:**
  - Live browser check (via `astro dev` and `ide-browser`) verifying: zero player JS requested on ordinary posts, lazy chunk load on a slidecast post, `light`/`dark` theme switch, `ru`/`en`/`es` language switch aligned by `slide_id`, default-off subtitles auto-enabling on locale mismatch, blog dropdown subtitle panel vs fullscreen multi-line subtitle overlay, article lightbox not triggering on player clicks, and clean audio teardown on `ClientRouter` navigation.
- **Invariant checks (carried into `PLAN_slidecast_player_and_pipeline.md`):**
  - `slidecast:<name>` rejects subdirectories, `..`, and missing `slidecast/<name>.toml` or `slidecast/<name>.json` at Astro build time.
  - `upload-slidecast` rejects embedded raster `data:image/` payloads (other than `data:image/svg+xml`) in SVG decks.
  - Ordinary posts without `slidecast:` emit zero `<sysnotes-player>` markup and trigger zero player chunk fetches.
  - All `.ts`/`.astro` files pass `pnpm run lint` (`no-console`), `pnpm run format:check`, and `pnpm astro check`.
  - CI build requires zero R2 credentials, `rclone`, or external network calls to `media.oldienki.xyz`.

## 9. Open Questions

None. The companion `agentic` packer (`presentation.py pack` / `deepdive.py pack`) and standalone single-page HTML previewer implementing `slidecast-pack` v1 are already implemented in `agentic` (`a417a5f`).

## Validation Record

- **Validated:** 2027-01-01 @ `b2dc90b` (body `sha256:2b6ca3a7a75e`)
- **Findings:** 0 critical, 4 warning, 0 note — all resolved in place
  - `warning` (#1): Section 4 did not explicitly distinguish `agentic` input pack relative paths (`audio.file`, WebP relative paths) from `blog` runtime `slidecast/<name>.json` R2 object keys (`audio.object`, `"<sha256>.webp"`); clarified the mapping in Section 4.
  - `warning` (#2): Section 6 Task 3 suggested `getAssetPath` from `src/utils/withBase.ts`, which accesses `import.meta.env.BASE_URL` at module load and breaks direct `node --test` execution; updated Task 3 to accept an optional `basePath` option (default `"/"`) in `rehypeSlidecast`.
  - `warning` (#3): Section 6 Task 3 hardcoded `dist/slidecast/` and omitted path-traversal guards in the Vite dev middleware; updated Task 3 to use `fileURLToPath(dir)` in `astro:build:done` and enforce `FLAT_NAME_RE` + path containment in `astro:server:setup`.
  - `warning` (#4): Section 9 still listed the companion `agentic` packer as pending; updated to record completion at `a417a5f` in `agentic`.

