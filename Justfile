# Default recipe: list available targets
default:
    @just --list

# Upload new media from media/src/ to R2 and generate missing TOML descriptions
upload *args:
    ./upload-media {{args}}

# Translate Cyrillic Mermaid labels and render localized SVGs into diagram/*.toml
diagrams *args:
    ./update-diagram {{args}}

# Translate missing or outdated posts/pages
translate *args:
    ./translate {{args}}

# Sync non-translatable frontmatter flags and tag translations via tags.toml (calls agy only for new tags)
sync *args:
    ./translate --sync-meta {{args}}

# Start local Astro dev server
start *args:
    pnpm dev {{args}}

# Upload media, update diagrams, and run translations
refresh: upload diagrams translate
