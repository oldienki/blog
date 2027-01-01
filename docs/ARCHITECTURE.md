<!-- Generated: 2026-12-26 | Base commit: 00f9c05 -->

# Project Architecture: SysNotes Blog

## 1. Overview & Domain Model

SysNotes is a static multilingual technical blog built with Astro 7, Tailwind CSS 4, and TypeScript 6.
The repository authors content in Russian (`ru`) and publishes localized pages in English (`en`), Russian (`ru`), and Spanish (`es`).
Local Python CLI tools handle media publishing to Cloudflare R2 and AI-assisted translation via the `agy` CLI.
GitHub Actions builds the static site and deploys `./dist` to GitHub Pages.

```mermaid
classDiagram
    class Post {
        +string id
        +Lang locale
        +string title
        +string description
        +Date pubDatetime
        +Date modDatetime
        +string[] tags
        +string ogImage
        +string sourceHash
        +boolean draft
        +boolean featured
    }
    class Page {
        +string id
        +Lang locale
        +string title
        +string description
        +string ogImage
    }
    class MediaEntry {
        +string name
        +string object
        +string hash
        +string url
        +string source
        +number width
        +number height
        +Record description
    }
    class DiagramEntry {
        +string name
        +boolean caption
        +string renderer
        +DiagramSvgPayload payload
    }
    class SlidecastEntry {
        +string name
        +string defaultLang
        +string slideFormat
        +string packFile
        +SlidecastCover cover
    }
    class TagMap {
        +string ruTag
        +string en
        +string es
    }
    class SiteConfig {
        +string url
        +string mediaBaseUrl
        +string title
        +string lang
        +string timezone
    }

    Post --> MediaEntry : references via media:name
    Page --> MediaEntry : references via media:name
    Post --> DiagramEntry : references via diagram:name
    Page --> DiagramEntry : references via diagram:name
    Post --> SlidecastEntry : references via slidecast:name
    Page --> SlidecastEntry : references via slidecast:name
    Post --> TagMap : maps tags across locales
    SiteConfig --> MediaEntry : sets mediaBaseUrl
```

## 2. Component Architecture

The codebase separates into 3 subsystems: Astro static site generation (`src/`), local content automation (`upload-media`, `translate`, `Justfile`), and build/deploy pipelines (`.github/workflows/`, `Dockerfile`).

```mermaid
flowchart TD
    JUST[Justfile] --> UM[upload-media CLI]
    JUST --> US[upload-slidecast CLI]
    JUST --> UD[update-diagram CLI]
    JUST --> TR[translate CLI]
    JUST --> DEV[pnpm dev]

    UM --> MSRC[media/src raw images]
    UM --> MTOML[media/*.toml catalog]
    US --> SCTOML[slidecast/*.toml + *.json]
    UD --> RHELP[scripts/render-diagram.mjs]
    UD --> DTOML[diagram/*.toml catalog]
    TR --> CONTENT[src/content/posts & pages]
    TR --> TAGS[tags.toml]

    CFG[astro.config.ts] --> UNI[unified rehype pipeline]
    CFG --> SHIKI[Shiki highlighter]
    CFG --> AUTOPUB[autoPubDatetime integration]
    CFG --> SCINT[slidecastIntegration]
    UNI --> RMEDIA[rehypeMedia]
    UNI --> RDIAG[rehypeDiagram]
    UNI --> RSCAST[rehypeSlidecast]
    UNI --> RTABLE[rehypeTableWrapper]
    UNI --> RCALL[rehypeCallouts]
    UNI --> RTOC[rehypeInlineToc]

    RMEDIA --> MEDIAUTIL[src/utils/media.ts]
    MEDIAUTIL --> MTOML
    RDIAG --> DIAGUTIL[src/utils/diagram.ts]
    DIAGUTIL --> DTOML
    RSCAST --> SCUTIL[src/utils/slidecast.ts]
    SCUTIL --> SCTOML
    SCINT --> SCTOML
    CCONF[src/content.config.ts] --> MEDIAUTIL
    CCONF --> CONTENT

    PAGES[src/pages/[lang]/*] --> LAYOUT[Layout & PostLayout]
    PAGES --> I18N[src/i18n]
    PAGES --> OG[satori + sharp OG generator]
    BUILD[pnpm run build] --> PF[Pagefind indexer]
    PF --> DIST[dist/ static output]
```

## 3. External Integrations & Trust Boundaries

The local authoring environment holds credentials for Cloudflare R2 (`rclone`) and the `agy` CLI.
The CI environment runs with read-only repository access and deploys static artifacts to GitHub Pages without external API secrets.

```mermaid
C4Context
    Person(author, "Blog Author", "Writes Russian posts and runs local CLI scripts")
    Person(reader, "Site Reader", "Reads localized posts in browser or RSS client")
    System(blog, "SysNotes Static Site", "Astro 7 static site served from GitHub Pages")
    System(cli, "Local Authoring CLIs", "upload-media and translate Python scripts")
    System_Ext(r2, "Cloudflare R2", "Hosts WebP and SVG media at media.oldienki.xyz")
    System_Ext(agy, "agy CLI", "Generates image descriptions and en/es translations")
    System_Ext(ghp, "GitHub Actions & Pages", "Runs lint, format check, Astro build, and hosting")
    System_Ext(gfonts, "Google Fonts", "Provides Google Sans Code at build time")

    Rel(author, cli, "Runs via Justfile")
    Rel(cli, r2, "Uploads content-addressed files via rclone")
    Rel(cli, agy, "Requests translations and descriptions over CLI")
    Rel(author, ghp, "Pushes commits to master branch")
    Rel(ghp, gfonts, "Downloads font files during Astro build")
    Rel(ghp, blog, "Deploys dist/ artifact")
    Rel(reader, blog, "Fetches HTML, CSS, JS, RSS, and Pagefind index")
    Rel(reader, r2, "Loads post images over HTTPS")
```

## 4. Data Flow, Concurrency & State Management

All content processing runs sequentially at authoring time or build time.
Runtime state consists only of browser-local theme preference (`localStorage["theme"]`) and Astro `ClientRouter` view transitions in `src/scripts/theme.ts`.

```mermaid
stateDiagram-v2
    [*] --> RawMedia : Drop file in media/src/
    RawMedia --> UploadedMedia : upload-media converts WebP & uploads to R2
    UploadedMedia --> CatalogedMedia : Write media/<name>.toml with SHA-256 & descriptions
    CatalogedMedia --> ResolvedInBuild : rehypeMedia / content.config resolves media:<name>

    [*] --> RuPost : Author writes src/content/posts/ru/<slug>.md
    RuPost --> TranslatedPost : translate generates en/ and es/ via agy
    TranslatedPost --> StaticBuild : astro check && astro build && pagefind
    StaticBuild --> Deployed : GitHub Actions deploys dist/ to Pages
```

## 5. Key Sequence Diagrams

### Media Publishing and Build Resolution

```mermaid
sequenceDiagram
    participant A as Author
    participant UM as upload-media
    participant R2 as Cloudflare R2
    participant AGY as agy CLI
    participant ASTRO as Astro Build
    participant RM as rehypeMedia

    A->>UM: Run just upload
    UM->>UM: Hash media/src/<file> and convert to WebP
    UM->>R2: Check existence and upload <hash>.webp
    UM->>AGY: Request en/ru/es alt descriptions
    AGY-->>UM: Return localized descriptions
    UM->>UM: Write media/<name>.toml
    A->>ASTRO: Run pnpm run build
    ASTRO->>RM: Process Markdown HAST tree
    RM->>RM: Resolve media:<name> from media/<name>.toml
    RM-->>ASTRO: Rewrite img src and attach width/height/loading
```

### Content Translation Flow

```mermaid
sequenceDiagram
    participant A as Author
    participant TR as translate
    participant GIT as Git History
    participant AGY as agy CLI

    A->>TR: Run just translate
    TR->>GIT: Check dirty files and commit timestamps
    TR->>TR: Detect missing or outdated en/es posts
    TR->>AGY: Translate one ru file to en or es
    AGY-->>TR: Return translated Markdown
    TR->>TR: Write src/content/posts/{en,es}/<slug>.md
```

## 6. Architectural Invariants

| Invariant | Level | Verification Mechanism | Status |
| :--- | :--- | :--- | :--- |
| TypeScript and Astro templates pass strict type checking | Compile-time | `pnpm astro check` in `pnpm run build` | Enforced |
| No `console.*` calls exist in linted JS/TS/Astro files | Lint | `pnpm run lint` (`eslint.config.js:20`) | Enforced |
| Code conforms to Prettier formatting rules | Format | `pnpm run format:check` in `.github/workflows/ci.yml` | Enforced |
| `media:<name>` references cannot escape `media/` directory | Runtime (build) | Path prefix check in `src/utils/media.ts:48-50` | Enforced |
| Missing `media:<name>` TOML files fail the Astro build | Runtime (build) | `existsSync` throw in `src/utils/media.ts:52-56` | Enforced |
| `diagram:<name>` rejects subdirectories and path traversal | Runtime (build) | Flat name regex and prefix check in `src/utils/diagram.ts` + `tests/diagram.test.ts` | Enforced |
| Missing `diagram:<name>` TOML or SVG fails the Astro build | Runtime (build) | `resolveDiagramRef` throw in `src/utils/diagram.ts` + `tests/diagram.test.ts` | Enforced |
| `slidecast:<name>` rejects subdirectories, traversal, and missing `.toml`/`.json` | Runtime (build) | `resolveSlidecastRef` in `src/utils/slidecast.ts` + `tests/slidecast.test.ts` | Enforced |
| `upload-slidecast` rejects embedded raster `data:image/` payloads in SVG decks | CLI / Import | `EMBEDDED_RASTER_RE` check in `upload-slidecast` + `tests/test_upload_slidecast.py` | Enforced |
| Ordinary posts without `slidecast:` download zero player JavaScript | Runtime (client) | Dynamic `import("@/scripts/sysnotes-player")` gated on `document.querySelector("sysnotes-player")` in `src/layouts/Layout.astro` | Enforced |
| Inline diagram SVGs never collide on `id` attributes | Build / CLI | Prefixing in `scripts/render-diagram.mjs` + occurrence suffixing in `src/utils/rehypeDiagram.ts` | Enforced |
| Frontmatter schemas validate all posts and pages | Compile-time (build) | Zod schema in `src/content.config.ts:22-58` | Enforced |
| CI build requires zero external credentials or browser binaries | Infrastructure | `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` | Enforced |
| Theme preference syncs `data-theme` attribute and `.dark` class on `<html>` | Runtime (client) | `reflect()` in `src/scripts/theme.ts:23-35` | Enforced |

## 7. Architectural Debt & Bottlenecks

- **No automated test runner configured:** `package.json:7-16` defines no `test` script for TypeScript utilities (`src/utils/media.ts`, `src/utils/rehypeMedia.ts`) or Python CLI scripts (`upload-media`, `translate`). Regressions in build utilities surface only during `pnpm run build`.
- **Untyped JS rehype plugins:** `src/utils/rehypeTableWrapper.js:1-29` and `src/utils/rehypeInlineToc.js:1-153` remain plain JavaScript files while newer plugins such as `src/utils/rehypeMedia.ts:1-51` use TypeScript.
- **No CI check for Python CLI scripts:** `.github/workflows/ci.yml:16-44` runs ESLint, Prettier, and Astro build, but runs no linter or test suite on `upload-media` or `translate`.
- **Deprecated remark dependencies kept in manifest:** `package.json:27-28` retains `remark-collapse` and `remark-toc` for backwards compatibility until AstroPaper v8 (`astro.config.ts:45-47`).
