# Architecture Proposal: Blog Slidecast Player Multi-Persona Narration & Interactive Transcript
<!-- Link base: write standard relative Markdown links resolved from this file's directory (docs/proposals/). -->

> **Note:** This proposal follows the workflow defined in [PROPOSAL.md](../../agentic/PROPOSAL.md).

- **Author:** AI Agent Session
- **Created:** 2027-01-01
- **Status:** implemented
- **Implemented:** 2027-01-01

## 1. Summary

Upgrade the blog slidecast importer ([upload-slidecast](../../upload-slidecast)), WebVTT helper ([vtt.ts](../../src/scripts/vtt.ts)), and `<sysnotes-player>` web component ([sysnotes-player.ts](../../src/scripts/sysnotes-player.ts)) to reach full feature parity with the `agentic` 2–3 persona narrated slidecast format: preserve `speakers` (`[{ name, role }]`), display duration on the `▶ Play` button, distinguish 2–3 personas with themed badge colors and roles, add a collapsible clickable dialogue transcript, and fix boundary-timestamp cue selection.

## 2. Motivation

With `agentic/` now emitting `speakers` metadata (`[{ name, role }]`) for 2–3 persona DeepDive-narrated slidecasts alongside `slide_format = "html"`, the blog pipeline has four small gaps:

1. [upload-slidecast](../../upload-slidecast) strips optional `speakers` metadata when normalizing packed or raw bundles into `slidecast/<name>.json`.
2. [vtt.ts](../../src/scripts/vtt.ts) (`findActiveCue`) uses inclusive `ms <= cue.endMs`, causing an exact cue boundary timestamp (e.g., clicking cue #3 at `00:04`) to match cue #2 (`00:02..00:04`) instead of cue #3 (`00:04..00:06`).
3. [sysnotes-player.ts](../../src/scripts/sysnotes-player.ts) renders all speaker badges in one monochrome color without roles, omits total audio duration on the Play button, and has no collapsible interactive transcript drawer.
4. `Home` / `End` keyboard jumps do not route through `stepSlide`, leaving audio desynchronized compared to `←` / `→`.

## 3. Current Architecture

- [upload-slidecast](../../upload-slidecast) validates and imports packed `.slidecast.json` or raw `agentic` bundles into `slidecast/<name>.{toml,json}` and uploads binary `.m4a` / `.webp` objects to Cloudflare R2.
- [vtt.ts](../../src/scripts/vtt.ts) parses WebVTT cues (`<v Speaker>`) and maps timeline positions across language switches.
- [sysnotes-player.ts](../../src/scripts/sysnotes-player.ts) renders `svg` / `html` / `webp` slides inside Shadow DOM, syncs Light/Dark theme via `MutationObserver`, and exposes audio controls when `mode === "deepdive"`.

## 4. Proposed Changes

1. **Preserve & validate `speakers` in [upload-slidecast](../../upload-slidecast):**
   - Add `_normalize_speakers(raw_speakers, source_label)` validating optional `list[{"name": non-empty str, "role": str}]` and copy normalized `speakers` into `out_lang["speakers"]` in both `_load_from_packed_json` and `_load_from_bundle_dirs`.
2. **Half-open cue lookup in [vtt.ts](../../src/scripts/vtt.ts):**
   - Export `findActiveCueIndex(cues, ms)` using `[startMs, endMs)` for non-final cues and `[startMs, endMs]` for the final cue; implement `findActiveCue` via `findActiveCueIndex`.
3. **Multi-persona narrated UX in [sysnotes-player.ts](../../src/scripts/sysnotes-player.ts):**
   - Add `PackSpeaker { name: string; role?: string }` and `speakers?: PackSpeaker[]` to `PackLangData`, plus localized `transcript` labels (`Transcript` / `Диалог` / `Transcripción`).
   - Show `▶ <Play> · MM:SS` on `.btn-play` when paused and `❚❚ <Pause>` when playing (audio controls stay hidden in silent `mode === "deck"`).
   - Sync `data-theme` on `.player` in `connectedCallback` and `MutationObserver` so 3 distinct Light/Dark speaker badge palettes (`.sub-speaker-0/1/2`) switch cleanly; display `Name · Role` via `textContent`.
   - Add collapsible `.transcript-drawer` + `.btn-transcript` (collapsed by default, hidden during fullscreen/pseudo-fullscreen); clicking any cue seeks `audioEl.currentTime`, updates the active slide, and starts playback; `timeupdate` highlights and auto-scrolls the active row.
   - Route `Home` / `End` keys through `stepSlide` so audio seeks consistently.

## 5. Trade-offs

### Benefits
- **Zero extra JSON payload:** Transcript renders directly from existing `subtitles_vtt`.
- **Full parity with standalone viewer:** Authors previewing `<slug>.preview.html` see the exact same playback UX as readers on the blog.
- **Backwards compatible:** Existing silent and 2-speaker packs without `speakers` continue to work unchanged.

### Costs and Risks
- Slightly larger `<sysnotes-player>` client bundle (~1.5 KB minified) — still lazy-loaded only on pages containing `<sysnotes-player>`.

### Alternatives Considered
- **Separate transcript JSON array:** Rejected because `subtitles_vtt` already carries every timestamp, speaker, and text turn.

## 6. Implementation Plan

Execute via [WORKFLOW.md](../../agentic/WORKFLOW.md) (Standard plan tier in local `project/PLAN_narrated_slidecast_player_upgrade.md`).

- **Task 1 — `upload-slidecast` `speakers` support & Triad tests:**
  - **Files to touch:** `upload-slidecast`, `tests/test_upload_slidecast.py`.
- **Task 2 — `vtt.ts` half-open cue index & Triad tests:**
  - **Files to touch:** `src/scripts/vtt.ts`, `tests/vtt.test.ts`.
- **Task 3 — `<sysnotes-player>` multi-persona badges, Play duration, interactive transcript, and `Home`/`End` sync:**
  - **Files to touch:** `src/scripts/sysnotes-player.ts`.

## 7. Implementation Guidance

- Never use `innerHTML` for speaker names, roles, or VTT cue text — always use `textContent` and `createTextNode`.
- Follow repo ESLint (`no-console: "error"`) and Prettier formatting rules; keep Python stdlib-only.

## 8. Testing Strategy

- `node --test tests/*.test.ts tests/*.test.mjs` (covering `vtt.test.ts` half-open boundary + `findActiveCueIndex`, `slidecast.test.ts`).
- `PYTHONDONTWRITEBYTECODE=1 python3 -W error::ResourceWarning -m unittest discover -s tests` (covering `test_upload_slidecast.py` `speakers` passthrough + malformed `speakers` rejection).
- `pnpm exec eslint src tests scripts astro.config.ts`, `pnpm exec prettier --check src tests scripts astro.config.ts`, `pnpm run build`.
- Headless Chrome verification of `<sysnotes-player>` with a 3-speaker narrated HTML+SVG slidecast (Light/Dark badges + roles, `▶ Старт · MM:SS`, clickable transcript, slide-to-audio seek).

## 9. Open Questions

- None (`blocking`: none; `non-blocking`: none).

## Validation Record

- **Validated:** 2027-01-01
- **Commit:** a563f77
- **Body fingerprint:** sha256:8a3e345e0e19
- **Scope checked:** `upload-slidecast`, `src/scripts/vtt.ts`, `src/scripts/sysnotes-player.ts`, `tests/vtt.test.ts`, `tests/test_upload_slidecast.py`.
- **Findings:** Verified `_load_from_packed_json` and `_load_from_bundle_dirs` function names in `upload-slidecast`, confirmed half-open `[startMs, endMs)` boundary handling in `vtt.ts`, and verified `data-theme` sync on `.player` in `sysnotes-player.ts`.
- **Outcome:** ready
