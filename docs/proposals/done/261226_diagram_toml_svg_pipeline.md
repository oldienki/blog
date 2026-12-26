# Architecture Proposal: Localized Mermaid Diagram TOML-to-SVG Pipeline
<!-- Link base: write relative links with the repository root as the base. -->

> **Note:** This proposal follows the workflow defined in [ARCHITECT.md](agentic/ARCHITECT.md).

- **Author:** Antigravity Agent
- **Created:** 2026-12-26
- **Status:** implemented
- **Implemented:** 2026-12-26

## 1. Summary

This proposal adds a localized Mermaid diagram pipeline backed by tracked TOML files in `diagram/<name>.toml`.
A local CLI script (`update-diagram`) translates Cyrillic diagram labels to `en` and `es` via `agy`, renders Mermaid to optimized SVG, and stores the SVGs inside the same TOML file.
A build-time Astro rehype plugin (`rehypeDiagram`) resolves `![](diagram:<name>)` references in Markdown and MDX posts into inline SVGs matching the post locale and site theme.

## 2. Motivation

SysNotes publishes technical posts in Russian (`ru`), English (`en`), and Spanish (`es`), and builds static HTML in GitHub Actions without headless browsers ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
Authors currently cannot embed Mermaid diagrams in posts without shipping heavy client-side JavaScript or installing Chromium in CI.
Uploading small SVGs to Cloudflare R2 also breaks inline theme switching (`html[data-theme="dark"]`) and splits diagram sources from rendered assets.
Extending the existing `media:<name>` TOML pattern ([src/utils/media.ts](src/utils/media.ts)) to `diagram:<name>` keeps diagram sources, translations, and compact SVGs co-located in Git with zero CI browser dependencies and zero client JavaScript.

## 3. Current Architecture

The blog resolves custom image schemes during the Astro Markdown build inside the `unified` rehype pipeline ([astro.config.ts](astro.config.ts)).
Local Python CLI tools ([upload-media](upload-media), [translate](translate)) handle media preparation and `agy`-based translation before Git commits.
Theme switching updates `data-theme` and `.dark` on `<html>` via [src/scripts/theme.ts](src/scripts/theme.ts), backed by CSS tokens in [src/styles/theme.css](src/styles/theme.css).

```mermaid
flowchart TD
    POST[src/content/posts/{ru,en,es}/*.md] --> ASTRO[Astro unified pipeline]
    MTOML[media/*.toml] --> RM[rehypeMedia]
    ASTRO --> RM
    ASTRO --> RT[rehypeTableWrapper]
    RM --> HTML[Static HTML output]
    RT --> HTML
```

## 4. Proposed Changes

### Structural Changes

Add four new units and wire them into the existing build and authoring workflow:

- **`diagram/` directory:** Stores flat `<name>.toml` files at the repository root. Subdirectories are disallowed.
- **`scripts/render-diagram.mjs`:** Local Node helper that renders Mermaid with `beautiful-mermaid`, optimizes SVG output with `svgo`, and prefixes all SVG `id` references.
- **`update-diagram`:** Executable Python 3.12 CLI script at the repository root that manages TOML parsing, SHA-256 caching, Cyrillic detection, `agy` translation, hybrid rendering (`beautiful-mermaid` with Docker `mermaid-cli` fallback), and atomic TOML writes.
- **`src/utils/diagram.ts` and `src/utils/rehypeDiagram.ts`:** TypeScript modules that load `diagram/<name>.toml`, select the locale SVG, convert SVG markup into HAST nodes, and wrap the output in a responsive `<figure>` container.

### Data and Type Changes

Define a strict flat schema for `diagram/<name>.toml`:

- `source` (`string`, required): Original Mermaid diagram text authored in Russian or English.
- `browser` (`boolean`, optional, default `false`): Forces headless browser rendering in Docker instead of `beautiful-mermaid`.
- `caption` (`boolean`, optional, default `false`): Controls whether Markdown alt text renders as a visible `<figcaption>`.
- `source_sha256` (`string`, managed): SHA-256 hex digest of normalized `source`.
- `renderer` (`"beautiful" | "browser"`, managed): Records the renderer that produced the stored SVGs.
- `[translation]` (`table`, managed, omitted when `source` contains no Cyrillic): Holds `en` and `es` Mermaid strings. Never stores `ru`.
- `[render_sha256]` (`table`, managed): Maps target key (`default` or `ru`/`en`/`es`) to the SHA-256 digest of `(mermaidText, renderer, themeVersion)`.
- `[svg]` (`table`, managed for `beautiful` renderer): Maps `default` or `ru`/`en`/`es` to single CSS-variable SVG strings.
- `[svg.light]` and `[svg.dark]` (`tables`, managed for `browser` renderer): Map `default` or `ru`/`en`/`es` to palette-specific SVG strings matching [src/styles/theme.css](src/styles/theme.css).

Define TypeScript interfaces in `src/utils/diagram.ts`:

- `DiagramSvgPayload`: Discriminated union `{ mode: "adaptive"; svg: string } | { mode: "themed"; light: string; dark: string }`.
- `DiagramEntry`: `{ name: string; caption: boolean; renderer: "beautiful" | "browser"; payload: DiagramSvgPayload }`.

### Concurrency and State Changes

Both `update-diagram` and Astro builds process files sequentially with no shared mutable runtime state.
`update-diagram` writes updated TOML content through a temporary file in the same directory and renames it atomically.
`rehypeDiagram` tracks per-file diagram usage counts inside a local `Map<string, number>` scoped to a single `tree` transform call.
When a post embeds the same `diagram:<name>` more than once, `rehypeDiagram` appends an occurrence suffix (`-2`, `-3`) to SVG IDs in subsequent copies.

### Integration Changes

- **`agy` CLI integration:** `update-diagram` invokes `agy --dangerously-skip-permissions --disable-slash-commands --print-timeout 180s --model gemini-4-hydrogen-low -p <prompt>` and reads JSON from stdout. `agy` never edits `diagram/*.toml` directly.
- **Docker integration:** When `browser = true` or `beautiful-mermaid` cannot render a diagram type, `update-diagram` runs `docker run --rm` against `ghcr.io/mermaid-js/mermaid-cli/mermaid-cli` with temporary config and input mounts. CI and `Dockerfile` never run Docker or `update-diagram`.
- **Astro Markdown/MDX integration:** [astro.config.ts](astro.config.ts) registers `rehypeDiagram` inside `markdown.processor: unified({ rehypePlugins: [...] })`. `rehypeDiagram` reads `file.path` to infer locale (`ru`, `en`, `es`, defaulting to `ru`) and emits pure HAST nodes via `hast-util-from-html` so both `.md` and `.mdx` posts work.
- **CSS theme integration:** [src/styles/typography.css](src/styles/typography.css) styles `.diagram-wrapper`, `.diagram-scroll`, and toggles `.diagram-light` / `.diagram-dark` using `html[data-theme="dark"]`.

```mermaid
flowchart TD
    TOML[diagram/name.toml] --> CLI[update-diagram CLI]
    CLI -->|has Cyrillic| AGY[agy CLI stdout JSON]
    AGY --> CLI
    CLI -->|supported & !browser| BM[scripts/render-diagram.mjs beautiful-mermaid]
    CLI -->|fallback or browser=true| DKR[Docker mermaid-cli light & dark]
    BM --> SVGO[SVGO + ID prefixing]
    DKR --> SVGO
    SVGO --> TOML

    TOML --> DMOD[src/utils/diagram.ts]
    POST[Post ru/en/es MD/MDX] --> RDIAG[rehypeDiagram]
    DMOD --> RDIAG
    RDIAG --> HTML[Inline HAST SVG in figure]
```

## 5. Trade-offs

### Benefits

- **Zero client JavaScript:** Browsers receive static inline SVG markup with no Mermaid runtime bundle.
- **Zero CI browser dependencies:** `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, and `Dockerfile` stay fast and free of Chromium.
- **Native light/dark theme support:** `beautiful-mermaid` SVGs adapt via CSS tokens (`var(--background)`, `var(--foreground)`, `var(--accent)`), and Docker fallback SVGs switch cleanly via `html[data-theme="dark"]`.
- **Full Mermaid coverage:** Docker `mermaid-cli` handles every diagram type unsupported by `beautiful-mermaid` (such as `packet-beta`, `block-beta`, `architecture-beta`, `gantt`, `mindmap`).
- **Incremental workflow:** SHA-256 hashes skip unchanged diagrams and preserve manual edits in `[translation]`.

### Costs and Risks

- **Larger Git diffs for diagram files:** Rendered SVGs live inside `diagram/*.toml`. Mitigation: SVGO optimization and single `default` SVG storage when `source` has no Cyrillic.
- **Local Docker requirement for browser fallback:** Rendering unsupported diagram types locally requires a running Docker daemon. Mitigation: `beautiful-mermaid` handles the 6 most common diagram types without Docker, and `update-diagram` prints an actionable error if Docker is unavailable.
- **SVG ID collisions on multi-diagram pages:** Inline SVGs share one HTML document DOM. Mitigation: `scripts/render-diagram.mjs` prefixes every `id`, `url(#...)`, `href="#..."`, and `#id` CSS selector with `d-<slug>-`, and `rehypeDiagram` suffixes repeated occurrences on the same page.
- **ESLint `no-console` rule:** [eslint.config.js](eslint.config.js) forbids `console.*` in all non-ignored JS/TS files. Mitigation: `scripts/render-diagram.mjs` uses `process.stdout.write` and `process.stderr.write`.

### Alternatives Considered

- **`rehype-mermaid` at Astro build time:** Rejected because it requires Playwright and Chromium in GitHub Actions and `Dockerfile`, increasing build time and maintenance cost.
- **Client-side `mermaid` bundle:** Rejected because it ships heavy JavaScript to readers and causes layout shift on page load.
- **Uploading rendered SVGs to Cloudflare R2:** Rejected because `<img src="...svg">` blocks CSS variable inheritance for `data-theme` switching and splits small assets away from their text source.

## 6. Implementation Plan

Execute this proposal using [agentic/WORKFLOW.md](agentic/WORKFLOW.md).
This change introduces a new build-time public content interface (`diagram:<name>` and `diagram/*.toml`), which matches the High-Risk Category "public API or public interface".
Therefore, create a Standard change plan in `project/PLAN_diagram_toml_svg_pipeline.md` (local-only file) with minimum Verification Tier `dependency`.

### Task 1: Add Dependencies and Node Render/Optimize Helper

- **Goal:** Install `beautiful-mermaid`, `svgo`, and `hast-util-from-html`, and build `scripts/render-diagram.mjs` for rendering, SVGO optimization, and SVG ID prefixing.
- **Files to touch:**
  - [package.json](package.json)
  - [pnpm-lock.yaml](pnpm-lock.yaml)
  - `scripts/render-diagram.mjs` (new)
  - `tests/render-diagram.test.mjs` (new)
- **Approach:**
  - Run `pnpm add hast-util-from-html` (matching `smol-toml` and `rehype-callouts` in `dependencies`) and `pnpm add -D beautiful-mermaid svgo`.
  - Implement `scripts/render-diagram.mjs` with two exported functions and a JSON stdin/stdout CLI mode:
    - `renderBeautifulMermaid(source, options)`: calls `renderMermaidSVG` with `bg: "var(--background)"`, `fg: "var(--foreground)"`, `accent: "var(--accent)"`, `transparent: true`, and `font: "Google Sans Code, monospace"`.
    - `optimizeAndPrefixSvg(svg, idPrefix)`: runs `svgo` (preserving `viewBox`, disabling destructive `<style>` stripping), normalizes `xlink:href` to `href` and removes unused `xmlns:xlink` for MDX compatibility, and rewrites every `id="..."`, `url(#...)`, `href="#..."`, and `#id` selector inside `<style>` with `idPrefix`.
  - Use `process.stdout.write` and `process.stderr.write` instead of `console.*` to satisfy [eslint.config.js](eslint.config.js).
- **Tips and hints:**
  - Verify `beautiful-mermaid`'s exact option names against its installed `.d.ts` file before finalizing options.
  - Ensure `optimizeAndPrefixSvg` handles SVGs produced by both `beautiful-mermaid` and official `mermaid-cli` (which embeds `<style>#my-svg{...}</style>` and `<marker id="...">`).
  - Run `node --test tests/render-diagram.test.mjs` and `pnpm run lint`.
- **References:**
  - [eslint.config.js](eslint.config.js)
  - [src/styles/theme.css](src/styles/theme.css)

### Task 2: Implement `update-diagram` Python CLI

- **Goal:** Create executable `./update-diagram` that scans `diagram/*.toml`, translates Cyrillic labels via `agy`, renders SVGs via `scripts/render-diagram.mjs` or Docker `mermaid-cli`, optimizes SVGs, and updates TOML files incrementally.
- **Files to touch:**
  - `update-diagram` (new, `chmod +x`)
  - `tests/test_update_diagram.py` (new)
- **Approach:**
  - Use Python 3.12 stdlib only (`tomllib`, `hashlib`, `json`, `re`, `subprocess`, `tempfile`, `argparse`, `pathlib`) matching [upload-media](upload-media) and [translate](translate).
  - Detect Cyrillic using regex `re.search(r"[\u0400-\u04FF]", source)`.
  - Implement TOML writer that preserves key order (`browser`, `caption`, `source`, `source_sha256`, `renderer`, `[translation]`, `[render_sha256]`, `[svg]` or `[svg.light]`/`[svg.dark]`) and serializes multiline strings with `"""..."""` (escaped) or literal `'''...'''` (when safe, falling back to `"""..."""` if `'''` appears in content).
  - Compute `source_sha256` over normalized `source`. If changed or translations missing (when Cyrillic present and not `--no-translate`), invoke `agy` asking for strict JSON `{"en": "...", "es": "..."}` with rules: translate only Cyrillic terms, preserve Mermaid syntax, node IDs, and English words.
  - Detect `beautiful-mermaid` support from the first non-comment, non-directive Mermaid header (`flowchart`, `graph`, `sequenceDiagram`, `stateDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`, `xychart-beta`).
  - If `browser = true`, unsupported header, or `beautiful-mermaid` returns an error, run Docker `ghcr.io/mermaid-js/mermaid-cli/mermaid-cli` twice (`light` and `dark` configs matching [src/styles/theme.css](src/styles/theme.css)), then pipe each SVG through `scripts/render-diagram.mjs --optimize`.
  - Compute per-target render hashes (`[render_sha256]`) so manual edits in `[translation]` re-render only the modified language.
  - Write TOML atomically via temporary file + `os.replace`.
  - Support CLI flags: optional diagram names, `--force`, `--rerender`, `--no-translate`, `--dry-run`, `--model`, `--docker-image`.
- **Tips and hints:**
  - Handle Mermaid frontmatter (`--- ... ---`) or `%%{init:...}%%` directives before checking the diagram header keyword.
  - Mount the temp directory with `-u <uid>:<gid>` and `-e HOME=/tmp` in `docker run` so Chromium has a writable home directory and host owns generated SVGs.
  - Parse `agy` stdout defensively by stripping optional Markdown code fences before `json.loads`.
  - Run `python3 -m unittest discover -s tests -p "test_*.py"`.
- **References:**
  - [upload-media](upload-media) (lines 1–160, 380–500)
  - [translate](translate) (lines 1–80, 170–195)
  - [src/styles/theme.css](src/styles/theme.css)

### Task 3: Implement `src/utils/diagram.ts`, `src/utils/rehypeDiagram.ts`, Config, and Styles

- **Goal:** Resolve `![](diagram:<name>)` at Astro build time into localized, theme-aware inline SVG `<figure>` blocks.
- **Files to touch:**
  - `src/utils/diagram.ts` (new)
  - `src/utils/rehypeDiagram.ts` (new)
  - [astro.config.ts](astro.config.ts)
  - [src/styles/typography.css](src/styles/typography.css)
  - `tests/diagram.test.ts` (new)
- **Approach:**
  - In `src/utils/diagram.ts`:
    - Export `DIAGRAM_SCHEME = "diagram:"`, `isDiagramRef`, `inferLocaleFromPath`, `resolveDiagramRef`, and `prefixSvgIds`.
    - Validate flat diagram names strictly (`/^[A-Za-z0-9][A-Za-z0-9._-]*$/`, rejecting `/`, `\`, `..`).
    - Parse `diagram/<name>.toml` with `smol-toml`. Fail the build with a clear error if the file or required SVG key is missing.
    - Select `lang` key (`ru`/`en`/`es`) or fall back to `default` (for non-Cyrillic diagrams).
  - In `src/utils/rehypeDiagram.ts`:
    - Import `./diagram.ts` with an explicit `.ts` extension and use `import type` for type-only imports (`allowImportingTsExtensions` and `verbatimModuleSyntax` in `astro/tsconfigs/base.json`), so `node --test` and Astro both load the module without transpilation.
    - Infer locale from `file?.path ?? file?.history?.[0]` (supporting both `/` and `\` separators).
    - Walk HAST parents. Replace either a standalone `<p><img src="diagram:<name>"></p>` or an inline `<img src="diagram:<name>">` with a `<figure class="diagram-wrapper">`.
    - Parse SVG strings into HAST elements using `fromHtml(svg, { fragment: true })` from `hast-util-from-html`.
    - When a diagram appears more than once in the same file, suffix its SVG IDs with `-2`, `-3`, etc.
    - Wrap the SVG(s) in `<div class="diagram-scroll" tabindex="0">`. For `mode: "themed"`, render `<span class="diagram-light">` and `<span class="diagram-dark">`.
    - If `entry.caption` is `true` and `alt` is non-empty, append `<figcaption>{alt}</figcaption>`. Always set `aria-label` (when `alt` exists) and `role="img"` or accessible container labeling.
  - Register `rehypeDiagram` in [astro.config.ts](astro.config.ts) inside `markdown.processor: unified({ rehypePlugins: [...] })`.
  - Add `.diagram-wrapper`, `.diagram-scroll`, `.diagram-light`, and `.diagram-dark` rules in [src/styles/typography.css](src/styles/typography.css) using `html[data-theme="dark"]`.
- **Tips and hints:**
  - Notice that Markdown turns `![](diagram:foo)` into `<p><img src="diagram:foo" alt=""></p>`. Replacing the enclosing `<p>` when the `<img>` is its sole non-whitespace child avoids invalid `<p><figure>...</figure></p>` nesting.
  - Check `.prettierignore`: `src/` and `astro.config.ts` are formatted by Prettier; run `pnpm run format` and `pnpm run lint`.
  - Run `node --test tests/diagram.test.ts`.
- **References:**
  - [src/utils/media.ts](src/utils/media.ts)
  - [src/utils/rehypeMedia.ts](src/utils/rehypeMedia.ts)
  - [src/utils/rehypeTableWrapper.js](src/utils/rehypeTableWrapper.js)
  - [astro.config.ts](astro.config.ts) (lines 45–60)
  - [src/styles/typography.css](src/styles/typography.css) (lines 80–120)

### Task 4: Wire `Justfile`, Update Documentation, and Verify End-to-End

- **Goal:** Expose the workflow in [Justfile](Justfile), document it in [README.md](README.md), verify `beautiful-mermaid` and Docker fallback end-to-end, and confirm full build and lint gates pass.
- **Files to touch:**
  - [Justfile](Justfile)
  - [README.md](README.md)
  - [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Approach:**
  - Add `diagrams *args:` recipe calling `./update-diagram {{args}}` and update `refresh: upload diagrams translate` in [Justfile](Justfile).
  - Document `diagram/*.toml`, `just diagrams`, and `![](diagram:<name>)` in [README.md](README.md).
  - Update [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) incrementally per [agentic/REVERSE.md](agentic/REVERSE.md) to reflect the new diagram subsystem.
  - Run end-to-end verification with temporary test diagrams (one Cyrillic flowchart via `beautiful-mermaid`, one `browser = true` diagram via Docker `mermaid-cli`), verify `pnpm run build`, inspect rendered HTML, and remove temporary test artifacts before final commit.
- **Tips and hints:**
  - Confirm `pnpm run lint`, `pnpm run format:check`, `pnpm run build`, `node --test`, and `python3 -m unittest` all exit with code `0`.
  - Keep `diagram/` clean if no production post uses a diagram yet (or keep `.gitkeep` only if needed; `update-diagram` should exit `0` gracefully when `diagram/` is empty or absent).
- **References:**
  - [Justfile](Justfile)
  - [README.md](README.md)
  - [.github/workflows/ci.yml](.github/workflows/ci.yml)

## 7. Implementation Guidance

### Approach Rationale

The blog already relies on local Python CLIs (`upload-media`, `translate`) that write deterministic TOML descriptors consumed by build-time Astro rehype plugins (`rehypeMedia`).
Reusing this boundary keeps GitHub Actions and Docker builds fast, reproducible, and free of headless browsers.
Using `beautiful-mermaid` first gives instant local iteration and single CSS-variable SVGs, while falling back to Dockerized `mermaid-cli` preserves 100% Mermaid syntax coverage without depending on the host Chrome installation.

### Prerequisites

- **Astro `unified` rehype pipeline:** Read [astro.config.ts](astro.config.ts) and [src/utils/rehypeMedia.ts](src/utils/rehypeMedia.ts) to see how plugins receive `(tree, file)`.
- **HAST node structure:** Understand how `hast-util-from-html` turns an SVG fragment into HAST `element` nodes compatible with both Markdown and MDX.
- **Project theme tokens:** Read [src/styles/theme.css](src/styles/theme.css) and [src/scripts/theme.ts](src/scripts/theme.ts) to match light/dark colors and the `html[data-theme="dark"]` selector.
- **Project ESLint and Prettier rules:** Read [eslint.config.js](eslint.config.js) (`no-console: error`) and [.prettierignore](.prettierignore).

### Tips and Hints

- Node 24+ (and local Node 26) runs TypeScript test files directly via `node --test`, so no extra JS test framework is needed. Use explicit `.ts` relative import specifiers (`./diagram.ts`) and `import type` so `node --test` and `astro check` both pass.
- Python 3.12 stdlib includes `tomllib` and `unittest`; avoid adding third-party Python dependencies so `./update-diagram` works without a virtualenv like `upload-media` and `translate`.
- Always quote TOML SVG strings safely: prefer `'''...'''` literal strings when the SVG contains no `'''`, and fall back to escaped `"""..."""` otherwise.
- Never allow `agy` to edit `diagram/*.toml` directly, because large SVG blocks waste tokens and risk malformed TOML.
- [eslint.config.js](eslint.config.js) lints `scripts/` and `tests/` with `no-console: error`, while [.prettierignore](.prettierignore) ignores top-level paths outside its allowlist. Keep all JS/TS files free of `console.*`.

### Reference Material

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Current system topology and invariants.
- [src/utils/media.ts](src/utils/media.ts) — Reference `smol-toml` resolution and path traversal guard.
- [src/utils/rehypeMedia.ts](src/utils/rehypeMedia.ts) — Reference rehype plugin structure.
- [src/utils/rehypeTableWrapper.js](src/utils/rehypeTableWrapper.js) — Reference responsive scrollable wrapper pattern.
- [upload-media](upload-media) — Reference Python CLI structure, SHA-256 caching, and `agy` flags.
- [translate](translate) — Reference `ru` → `en`/`es` translation conventions.
- [src/styles/theme.css](src/styles/theme.css) — Exact hex values for light and dark themes.
- [src/styles/typography.css](src/styles/typography.css) — Existing `.app-prose`, `figcaption`, and `html[data-theme="dark"]` CSS rules.

## 8. Testing Strategy

No `docs/TESTING_NOTES.md` exists in this repository.
Tests use built-in `node --test` (for Node/TypeScript) and `python3 -m unittest` (for Python) to avoid extra test runner dependencies.

### Unit Tests

- **`tests/render-diagram.test.mjs`:**
  - Happy path: render flowchart via `beautiful-mermaid`, verify `<svg>` output with CSS variables, verify SVGO optimization and ID prefixing across `id`, `url(#...)`, `href="#..."`, and `<style>`.
  - Edge cases: SVG with no IDs, SVG with multiple `<marker>` and `<style>` IDs, Cyrillic labels, special XML characters (`&`, `<`, `>`).
  - Negative cases: unsupported diagram type (`packet-beta` or `gantt`) returns structured failure so caller falls back to Docker; malformed SVG input throws clear error.
- **`tests/test_update_diagram.py`:**
  - Happy path: Cyrillic detection, TOML round-trip formatting, `agy` JSON response parsing (raw and fenced), cache skip when hashes match, selective language re-render after manual `[translation].en` edit.
  - Edge cases: non-Cyrillic `source` skips translation and writes single `default` SVG; `browser = true` forces Docker path; Mermaid frontmatter/directives before diagram keyword; empty `diagram/` directory; SVG containing `'''` falls back to escaped `"""`.
  - Negative cases: invalid TOML file, missing `source`, invalid JSON from `agy`, Docker command non-zero exit (leaves original TOML untouched).
- **`tests/diagram.test.ts`:**
  - Happy path: resolve `diagram:<name>` for `ru`, `en`, `es`, and `default` fallback; resolve both `adaptive` and `themed` SVG payloads; infer locale from `src/content/posts/{ru,en,es}/...` and `src/content/pages/{ru,en,es}/...`.
  - Edge cases: `caption = true` vs `caption = false` with and without alt text; repeated `diagram:<name>` in the same document gets unique ID suffixes; standalone `<p><img src="diagram:foo"></p>` unwraps `<p>` cleanly; non-diagram `<img>` nodes stay untouched.
  - Negative cases: path traversal (`diagram:../secret`, `diagram:sub/dir`), empty name (`diagram:`), missing TOML file, missing SVG key for locale.

### Integration Tests

- Verify `update-diagram` end-to-end against `scripts/render-diagram.mjs` with mocked `agy` (and real `beautiful-mermaid` + `svgo`) in a temporary directory.
- Verify Docker `mermaid-cli` rendering path on a real diagram (`browser = true`) when Docker is available locally.

### End-to-End Tests

- Build the Astro site (`pnpm run build`) with a temporary post referencing a generated `diagram/*.toml` across locales and verify:
  - Inline `<svg>` renders inside `<figure class="diagram-wrapper">` in `dist/`.
  - `pnpm run lint` and `pnpm run format:check` pass cleanly.

### Invariant Checks

- CI build (`pnpm run build`) never invokes Docker, Chromium, or `agy`.
- `diagram:<name>` strictly rejects subdirectories and path traversal (`..`, `/`, `\`).
- Missing `diagram/<name>.toml` or missing rendered SVG fails the Astro build loudly.
- No two inline diagram SVGs on the same rendered page share an `id` attribute.
- `pnpm run lint` (`no-console: error`) and `pnpm run format:check` pass across all repository files.

### Migration or Rollback Tests

- No existing posts or `media/*.toml` files change. Removing `rehypeDiagram` from [astro.config.ts](astro.config.ts) rolls back the integration cleanly with zero data migration.

## 9. Open Questions

- **None (`blocking`):** All blocking decisions are resolved.
- **`non-blocking` — Docker image pinning:** Pinning `ghcr.io/mermaid-js/mermaid-cli/mermaid-cli` to a specific minor tag vs `:latest` can be adjusted via `--docker-image` or a constant in `update-diagram`.

## Validation Record

- **Date:** 2026-12-26 (validated per [VALIDATE.md](agentic/VALIDATE.md))
- **Findings:** 0 `critical`, 4 `warning`, 1 `note`
- **Resolved in place:**
  1. (`warning`) Required explicit `.ts` relative imports and `import type` in `src/utils/rehypeDiagram.ts` and `tests/diagram.test.ts` to satisfy both `node --test` and `astro/tsconfigs/base.json`.
  2. (`warning`) Moved `hast-util-from-html` from `devDependencies` to `dependencies` to match `smol-toml` and `rehype-callouts`.
  3. (`warning`) Added `file?.path ?? file?.history?.[0]` locale lookup and `xlink:href` → `href` normalization for MDX compatibility.
  4. (`warning`) Added `-e HOME=/tmp` alongside `-u <uid>:<gid>` in Docker `mermaid-cli` invocation so Chromium has a writable home directory.
  5. (`note`) Documented ESLint (`no-console: error`) and `.prettierignore` behavior for `scripts/` and `tests/`.
- **Remaining open findings:** None.
