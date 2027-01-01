# Design Sketch: Interactive and Time-Based Media in SysNotes

> **Note:** This sketch follows the workflow defined in [SKETCH.md](../../agentic/SKETCH.md).

- **Author:** oldienki + Antigravity
- **Created:** 2027-01-01
- **Updated:** 2027-01-01
- **Status:** active

## 1. Vision and Goals

SysNotes publishes static multilingual technical posts (`ru`, `en`, `es`) backed by two static media pipelines (`media:` raster images in Cloudflare R2 and `diagram:` inline SVGs; see [ARCHITECTURE.md](../ARCHITECTURE.md)).
This sketch extends SysNotes with time-based and interactive content: **slidecasts** (both silent embedded presentations and narrated multi-language deep dives), **video demos** up to 30 minutes, and optional **terminal recordings**.
An authoring sub-pipeline in `agentic` (`Article -> Presentation -> DeepDive`) produces portable, dual-theme (`light` and `dark`) slidecast bundles that SysNotes imports and renders through one lightweight player.

Core goals:

1. Support silent embedded presentations and narrated deep dives (up to 30 minutes) through a single `slidecast:` primitive.
2. Support hardware, UI, and live-action video demos (up to 30 minutes) plus short silent clips through a `video:` primitive.
3. Deliver first-class multilingual support (`ru`, `en`, `es`) with synchronized slide decks, audio tracks, WebVTT subtitles, and chapters.
4. Match the active SysNotes light/dark theme seamlessly across player chrome and slide visuals.
5. Preserve zero-JS overhead on ordinary posts and keep CI builds free of `ffmpeg`, external credentials, and headless browsers.

## 2. Core Principles and Constraints

- **No heavy binaries in Git:** Store video, audio, and raster slide images content-addressed (SHA-256) in Cloudflare R2 (`r2:blog-media` at `https://media.oldienki.xyz`).
- **Text artifacts stay in Git:** Track `.toml` catalogs, `.vtt` subtitles, chapter metadata, timelines, and pure vector SVG slide decks (without embedded `data:image/...;base64` rasters) in Git.
- **Clean Markdown syntax:** Reference interactive media in posts through short declarative URLs (`![Caption](slidecast:name)` and `![Caption](video:name)`) so `translate` edits only visible text.
- **Autonomous CI build:** Perform all encoding, slide rendering, TTS synthesis, and R2 uploads locally. GitHub Actions runs only static checks, Astro build, and Pagefind indexing.
- **Zero-JS default and graceful fallback:** Load player JavaScript lazily only on pages that embed a player, and load `hls.js` only on pages that embed HLS video. Render a static cover image or first slide at build time for RSS feeds and no-JS readers.
- **1080p visual fidelity:** The post column spans `max-w-3xl` (`736px` CSS in [global.css](../../src/styles/global.css), `1472px` on 2x HiDPI) and readers open diagrams in fullscreen. Target `1080p` for video and raster slides, and vector resolution for SVG slides.
- **Clean `agentic` vs. `blog` boundary:** `agentic` owns authoring and bundle export ([PRESENTATION.md](../../agentic/PRESENTATION.md), [DEEPDIVE.md](../../agentic/DEEPDIVE.md)); SysNotes owns bundle import, R2 upload, Astro rehype integration, and browser playback.

## 3. High-Level Architecture

The system splits into two decoupled stages linked by a portable **Slidecast Bundle** contract, plus a parallel **Video** pipeline for real-time footage.

```mermaid
flowchart TD
    ART["Article, Docs & Codebase"] --> PRES["agentic: presentation.py (Marp or Vector Engine)"]
    PRES -->|"Dual themes (light + dark) x 3 langs"| SB["Portable Slidecast Bundle (Silent Deck)"]
    SB --> DD["agentic: deepdive.py (Piper RU / Kokoro EN, ES)"]
    DD -->|"Adds AAC audio + per-lang timeline + VTT"| NB["Portable Slidecast Bundle (Narrated)"]

    SB --> IMP_SC["blog: upload-slidecast CLI"]
    NB --> IMP_SC
    IMP_SC -->|"Audio + WebP slides"| R2["Cloudflare R2 (CORS enabled)"]
    IMP_SC -->|"TOML + VTT + optional SVG deck"| GIT["Git Catalog (slidecast/*.toml)"]

    RAW["Raw Video (Screencast / Camera)"] --> IMP_VID["blog: upload-video CLI (ffmpeg)"]
    IMP_VID -->|"HLS CMAF single-file + poster"| R2
    IMP_VID -->|"TOML + VTT"| GITV["Git Catalog (video/*.toml)"]

    GIT --> REH_SC["rehypeSlidecast"]
    GITV --> REH_VID["rehypeVideo"]
    REH_SC --> PLAYER["Lazy Web Component: sysnotes-player"]
    REH_VID --> PLAYER
    PLAYER -->|"Video HLS only"| HLS["Dynamic import: hls.js"]
```

### Content Primitives

| Primitive | Use Case | Media Format | Storage Split |
| :--- | :--- | :--- | :--- |
| `slidecast:` (Deck mode) | Embedded presentation without audio | Hybrid: WebP (`1600x900` / `1080p`) or pure vector SVG, both `light` + `dark` | TOML + SVG deck in Git; WebP slides in R2 |
| `slidecast:` (DeepDive mode) | Narrated presentation/diagram walkthrough (up to 30 min) | Same slide deck + AAC audio (`.m4a`) + per-language timeline + `.vtt` | TOML + `.vtt` + SVG deck in Git; AAC + WebP in R2 |
| `video:` (HLS mode) | Hardware demos, live UI, smooth animation (up to 30 min) | HLS CMAF single-file byte-range (AV1 `scm=1` + H.264 fallback + separate AAC tracks + poster) | TOML + `.vtt` in Git; `.m3u8`, `.m4s`, poster in R2 |
| `video:` (Clip mode) | Short silent loops (5–20 s, GIF replacement) | Progressive `.mp4` (`faststart`, muted, respects `prefers-reduced-motion`) | TOML in Git; `.mp4` + poster in R2 |
| `cast:` *(optional)* | Terminal or UART sessions | Asciinema `.cast` | TOML + `.cast` in Git |

### Authoring Sub-Pipeline (`agentic`)

1. **Presentation (`presentation.py`):** Compiles Markdown + Mermaid segments using either the existing **Marp** engine (raster WebP export) or a second **vector-capable engine** (pure SVG export, for example Typst). Both engines emit dual theme outputs (`light` and `dark`) for every deck.
2. **DeepDive (`deepdive.py`):** Consumes a presentation and two-host dialogue segments with `<!-- slide: ... -->` cues. Instead of encoding pixels into MP4, `slidecast` export emits normalized AAC audio, computed per-language slide timestamps, chapter markers, and WebVTT subtitles into the portable bundle.
3. **Blog Import (`upload-slidecast`):** Validates the bundle (rejects embedded base64 rasters in SVG), uploads binary assets (audio and WebP slides) to R2 by SHA-256, and writes `slidecast/<name>.toml` plus `.vtt` (and optional SVG deck) into Git.

### Unified Browser Player (`<sysnotes-player>`)

One custom TypeScript Web Component styled with CSS variables from [theme.css](../../src/styles/theme.css) serves all modes:

- **Silent Deck mode:** Slide viewport (switches `light`/`dark` asset with `data-theme` in [theme.ts](../../src/scripts/theme.ts)), previous/next slide controls, slide counter, chapter selector, keyboard navigation, fullscreen, and optional collapsible speaker notes.
- **Narrated Slidecast mode:** Adds `<audio>` playback, play/pause, buffered progress bar with chapter ticks, playback speed (`0.75x`–`2x` saved in `localStorage`), audio/slide/subtitle language menus, subtitles rendered in a dedicated bar below the slide (toggleable overlay in fullscreen), and `Media Session API`.
- **Video mode:** Dynamically imports `hls.js` for HLS CMAF streams (native HLS on Safari), adds Picture-in-Picture, and shares the same controls, chapters, subtitles, and keyboard shortcuts.
- **Astro integration:** `rehypeSlidecast` and `rehypeVideo` read the post locale (matching [rehypeDiagram.ts](../../src/utils/rehypeDiagram.ts)), pass `data-lang`, and copy `.vtt`/deck assets to `dist/` (same-origin). The component stops playback and destroys `hls.js` instances on Astro `ClientRouter` transitions.

### Illustrative Catalog Layout

```toml
# slidecast/<name>.toml (illustrative)
title = { ru = "...", en = "...", es = "..." }
default_lang = "ru"
slide_format = "webp" # or "svg"
themes = ["light", "dark"]

[langs.ru]
audio = "<sha256>.m4a"   # optional; omit for silent deck mode
subtitles = "<name>.ru.vtt"
slides = "..."           # R2 manifest or local SVG bundle

[[langs.ru.timeline]]
start = "00:00"
slide = "intro.md#1"
title = "Постановка задачи"
```

## 4. Key Design Decisions and Trade-offs

1. **Separate Slidecast and Video instead of one MP4 format:**
   - *Decision:* Use Slidecast for presentations/diagrams and HLS CMAF single-file for real-time video.
   - *Rationale:* Multi-track audio inside plain `.mp4` fails in Chrome and Firefox (`HTMLMediaElement.audioTracks` disabled), soft MP4 subtitles (`mov_text`) lack consistent browser support, and encoding static slides to `yuv420p` blurs crisp text.
   - *Trade-off:* Maintain two media pipelines instead of one, mitigated by sharing one player component and one `.vtt`/chapter/R2 architecture.

2. **Hybrid Slidecast contract (WebP in R2 + pure SVG in Git) with a second `agentic` vector engine:**
   - *Decision:* Support both raster WebP slides (from Marp, stored in R2) and pure vector SVG slides (from a second vector engine in `agentic`, stored in Git).
   - *Rationale:* Marp outputs HTML inside `<svg><foreignObject>`, which breaks cross-browser SVG isolation and cannot be SVGO-optimized, whereas Marp WebP guarantees 100% visual fidelity today. Adding a vector-native engine unlocks sharp, selectable, Git-tracked SVG decks without blocking Marp decks.
   - *Trade-off:* Slightly broader manifest schema and two slide rendering paths in `<sysnotes-player>`.

3. **Dual theme (`light` and `dark`) generated in `agentic` regardless of output format:**
   - *Decision:* Produce both `light` and `dark` slide variants at authoring time and match the blog's active theme at runtime.
   - *Rationale:* Prevents jarring white slide boxes on dark posts (and dark boxes on light posts). Visual verification runs once per publication.
   - *Trade-off:* Doubles slide image count in R2 (still only ~2–4 MB per 20-slide deck) and requires checking both themes during authoring QA.

4. **Shared structural blueprint + language-native adaptation for `ru` / `en` / `es`:**
   - *Decision:* Lock one master deck's structural skeleton (identical slide count, stable slide IDs such as `intro.md#1`, chapter boundaries, and diagram topology) across all 3 languages. Adapt slide copy and Mermaid labels natively per language (grounded in localized blog posts) with mandatory overflow checks (`presentation.py check`). Re-script DeepDive dialogue natively per language (`piper` for RU, `kokoro` for EN and ES) with independent per-language timelines.
   - *Rationale:* Fully independent generation causes slide-count drift and breaks mid-playback language switching; blind literal translation causes slide text overflow (RU/ES are 15–30% longer than EN) and stiff TTS dialogue.
   - *Player UX consequence:* Switching language mid-playback maps by **active slide ID** (or relative offset inside the active slide) rather than raw elapsed seconds.

5. **Custom lightweight Web Component over Media Chrome:**
   - *Decision:* Build a zero-dependency TypeScript `<sysnotes-player>` Web Component (with lazy `hls.js` only for HLS video).
   - *Rationale:* Media Chrome assumes a backing `<video>`/`<audio>` element and fits poorly for silent Deck mode, adds UI bundle weight, and complicates custom slide-strip and Astro `ClientRouter` lifecycles.
   - *Trade-off:* Own accessibility, keyboard handling, and custom controls in-house.

6. **AAC-only audio over Opus + AAC fallback:**
   - *Decision:* Encode mono AAC (`.m4a`, 64–96 kbps) for both Slidecast and HLS audio.
   - *Rationale:* AAC works natively across Safari, iOS, Chrome, and Firefox, reuses one audio encoding path across Slidecast and HLS, and avoids duplicating files. Cloudflare R2 charges zero egress, making the ~3–5 MB size difference over 30 minutes negligible.
   - *Trade-off:* ~20% larger audio payload than Opus.

7. **WebVTT subtitles in Git served same-origin from `dist/`:**
   - *Decision:* Keep UTF-8 `.vtt` files in Git beside `.toml` descriptors and copy them into `dist/`.
   - *Rationale:* Enables `git diff`, fast typo fixes, `agy` translation assistance, zero CORS issues for `<track>`, and future static Pagefind transcript generation.

## 5. Phased Roadmap

Each slice maps to one concrete proposal under [PROPOSAL.md](../../agentic/PROPOSAL.md) (with Slice 1 living in the `agentic` repository and Slices 2–4 in SysNotes).

1. **Agentic Slidecast Export, Dual Themes, Vector Engine, and Packer** *(implemented in `agentic`: `9b6978f`, `aed3c88`, `312a45c`, `62b0063`, `3013d3d`, `519ace6`, `d051d28`, `5cbef83`, `6451ce8`, `2f08c29`, `3764325`, `28e67d0`, `e61d3d5`, `1948d8e`, `fd53ed2`, `c27aa93`, `b775c47`, `2249bbd`)*:
   - Define the portable Slidecast Bundle and single-file `slidecast-pack` v1 schemas (slides, dual `light`/`dark` themes, chapters, speaker notes, optional audio, per-language timelines, `.vtt`).
   - Add Typst pure-vector SVG engine alongside Marp in `agentic/tools/presentation/` and enforce dual-theme (`light` + `dark`) output across engines.
   - Add `slidecast` export and `pack` + standalone single-page HTML previewer to `presentation.py` and `deepdive.py`.
   - Document and validate the 3-language (`ru`/`en`/`es`) shared-blueprint localization workflow (`Article -> Presentation -> DeepDive`).
2. **R2 CORS, Shared Player Core, and Slidecast Pipeline** *(implemented: `94b3f14`, `b6b19aa`, `3129cb4`, `5ff6a86`)*:
   - Add Cloudflare R2 CORS template (`docs/r2-cors.json`) and preflight verifier (`just check-r2-cors` / `./upload-slidecast --check-cors`).
   - Implement `upload-slidecast` CLI (imports single packed `.slidecast.json` or 1–3 raw `agentic` bundles into `slidecast/<name>.toml` + `slidecast/<name>.json` with SHA-256 R2 uploads), `slidecastIntegration` (dev middleware + `dist/slidecast/` copy), `rehypeSlidecast` (SSR cover slide + `default_lang` fallback), and lightbox exclusion.
   - Build lazy zero-dependency `<sysnotes-player>` Shadow DOM Web Component supporting silent Deck and narrated DeepDive modes (theme-matched inline SVG / R2 WebP slides, slide-ID-aligned language switching, default-off subtitles auto-enabled on locale mismatch with blog dropdown drawer and fullscreen multi-line overlay, chapters, speed, keyboard shortcuts, `Media Session API`, View Transitions teardown).
3. **Video Pipeline (`video:` HLS CMAF and Short Clips)** *(planned)*:
   - Implement `video/<name>.toml`, `upload-video` CLI (`ffmpeg` presets for `screencast` and `camera` producing HLS CMAF single-file AV1 + H.264 + AAC tracks + poster, plus progressive `.mp4` for short silent clips).
   - Implement `rehypeVideo` and lazy `hls.js` integration inside `<sysnotes-player>`.
4. **Pagefind Transcripts and Terminal Casts** *(planned)*:
   - Render an optional collapsible transcript from `.vtt` below the player so Pagefind indexes deep-dive and video speech content.
   - Add lightweight `asciinema` (`.cast`) embedding for console and UART sessions.

## 6. Out of Scope and Non-Goals

- **Server-side transcoding or streaming backend:** SysNotes remains a 100% static site deployed to GitHub Pages with static object hosting on Cloudflare R2.
- **CI media rendering:** GitHub Actions never runs `ffmpeg`, Docker TTS engines, or headless Chromium to render slides or video.
- **Full presentation frameworks inside blog posts:** Exclude heavy frameworks such as Reveal.js, Paella Player, or jQuery-based Able Player.
- **External platform distribution in blog tooling:** Building standalone `.mp4` files for YouTube stays inside `agentic`'s `deepdive.py` workflow, not inside SysNotes build or `upload-slidecast`.
- **DRM, adaptive multi-bitrate ladders, or live streaming:** Single-quality 1080p AV1 + H.264 fallback covers technical blog demos without multi-rung bitrate ladders.
- **Authoring slide edits inside blog catalog files:** Treat imported slidecast decks in SysNotes as read-only outputs from `agentic` (analogous to rendered SVGs in `diagram/*.toml`).

## 7. Open Questions and Future Ideas

- **Second vector engine choice in `agentic`:** Evaluate **Typst** (native clean SVG export, fast compilation, strict layout control, native math/code) vs. alternatives when drafting the Slice 1 proposal.
- **SVG deck packaging format:** Decide in the Slice 1/2 proposals between a single `deck.<lang>.<theme>.json` (isolated `<svg>` strings, zero ID collision, simple SSR of slide 1) vs. a layered `slides.<lang>.<theme>.svg` (`<g data-slide="...">` with prefixed IDs).
- **Default subtitle visibility:** Decide whether subtitles start enabled by default below the slide or enable automatically only when the post locale differs from the available audio language.
- **Master language default per workflow:** Use `ru` as default master when originating from a SysNotes post and allow any manifest-declared `master_lang` (for example `en`) when importing decks from external engineering repositories.
- **Catalog directory naming:** Keep `slidecast/` and `video/` as top-level directories alongside `media/` and `diagram/`, or group interactive catalogs under a shared namespace.
- **Cross-linking timestamps in post prose:** Future enhancement allowing inline post links (for example `[04:15](#slidecast-name-t255)`) to seek the embedded player directly.
