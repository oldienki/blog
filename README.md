# SysNotes

Personal multilingual technical blog — [blog.oldienki.xyz](https://blog.oldienki.xyz/).

> Diving into the systems engineering abyss of Abzu.

Built with [Astro](https://astro.build/) (based on [AstroPaper](https://github.com/satnaing/astro-paper)), published in English (`en`), Russian (`ru`), and Spanish (`es`), and deployed to GitHub Pages.

## Structure

- `src/content/posts/{ru,en,es}/` — blog posts (authored in `ru/`, translated to `en/` and `es/`).
- `src/content/pages/{ru,en,es}/` — static pages (`about.md`).
- `media/` — tracked `.toml` metadata descriptors for images hosted in Cloudflare R2 (`https://media.oldienki.xyz`). Raw sources live in `media/src/` (git-ignored).
- `diagram/` — tracked flat `.toml` Mermaid diagram descriptors containing source text, optional `en`/`es` translations, and SVGO-optimized inline SVGs.
- `tags.toml` — canonical tag translation map (`en`/`es`), editable manually to override translations.
- `upload-media` — compresses images from `media/src/` to WebP, uploads them content-addressed by SHA-256 to R2, writes `media/*.toml`, and generates `en`/`ru`/`es` descriptions via `agy`.
- `update-diagram` — translates Cyrillic Mermaid labels via `agy` (preserving English terms), renders SVGs with `beautiful-mermaid` (or Docker `mermaid-cli` fallback / `browser = true`), optimizes SVGs with SVGO, and stores them inside `diagram/*.toml`.
- `translate` — deterministic translation runner (`ru` → `en`/`es`) with frontmatter/tag sync (`--sync-meta`).
- `Justfile` — common workflow shortcuts.

## Workflow

```bash
just start      # start local Astro dev server (http://localhost:4321)
just upload     # upload new media from media/src/ to R2 and generate TOML descriptions
just diagrams   # translate and render Mermaid diagrams in diagram/*.toml
just sync       # sync non-translatable frontmatter flags & tags via tags.toml
just translate  # translate missing or outdated posts/pages
just refresh    # upload + diagrams + translate
```

### Writing a Post

1. Create a Markdown/MDX post in `src/content/posts/ru/` (prefixing the filename with `YYMMDD-`, e.g. `261225-my-post.md`, automatically populates `pubDatetime` in dev/build and `translate`).
2. Drop raw images into `media/src/`, run `just upload`, and reference them in Markdown or `ogImage` as:

   ```markdown
   ![Alt text](media:MY_IMAGE)
   ```

   At build time, `media:<name>` resolves against `media/<name>.toml` into the R2 URL with `width`, `height`, and `loading="lazy"`.

3. Add Mermaid diagrams in `diagram/<name>.toml` (`source = """..."""`, optional `browser = true` and `caption = true`), run `just diagrams`, and embed them in Markdown/MDX as:

   ```markdown
   ![Caption text](diagram:my-own-diagram)
   ```

   At build time, `diagram:<name>` resolves against `diagram/<name>.toml` into a localized, theme-aware inline `<svg>`.

4. Run `just translate` (or `just sync` after toggling flags like `featured` or editing `tags.toml`).

## Build & Checks

```bash
pnpm install
pnpm run lint
pnpm run format:check
pnpm run build
pnpm run preview
```

## License

Code and theme customizations are licensed under [MIT](LICENSE).
