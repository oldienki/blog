import {
  findActiveCue,
  findActiveCueIndex,
  mapTimelinePosition,
  parseVtt,
  shouldAutoEnableSubtitles,
  type TimelineCue,
  type VttCue,
} from "./vtt";

interface PackSlide {
  id: string;
  index: number;
  heading: string;
  chapter_index: number;
  notes: string;
  light?: string;
  dark?: string;
  [key: string]: unknown;
}

interface PackChapter {
  index: number;
  id: string;
  title: string;
  slide_id: string;
  start_ms?: number;
  end_ms?: number;
}

interface PackAudio {
  object: string;
  codec: string;
  sample_rate: number;
  channels: number;
  duration_ms: number;
}

interface PackSpeaker {
  name: string;
  role?: string;
}

interface PackLangData {
  mode: "deck" | "deepdive";
  title: string;
  subtitle?: string;
  speakers?: PackSpeaker[];
  slides: PackSlide[];
  chapters?: PackChapter[];
  audio?: PackAudio;
  subtitles_vtt?: string;
  timeline?: TimelineCue[];
}

interface SlidecastPack {
  schema_version: number;
  pack_format: string;
  id: string;
  default_lang: string;
  slide_format: "svg" | "webp" | "html";
  aspect_ratio: string;
  width: number;
  height: number;
  themes: string[];
  langs: Record<string, PackLangData>;
}

interface PlayerLabels {
  play: string;
  pause: string;
  prevSlide: string;
  nextSlide: string;
  chapters: string;
  speed: string;
  subtitles: string;
  transcript: string;
  notes: string;
  presentation: string;
  exitPresentation: string;
  fullscreen: string;
  exitFullscreen: string;
  language: string;
  noActiveCue: string;
  loadError: string;
}

const LABELS: Record<string, PlayerLabels> = {
  en: {
    play: "Play",
    pause: "Pause",
    prevSlide: "Previous slide",
    nextSlide: "Next slide",
    chapters: "Jump to chapter",
    speed: "Playback speed",
    subtitles: "Toggle subtitles",
    transcript: "Transcript",
    notes: "Notes",
    presentation: "Presentation mode",
    exitPresentation: "Exit presentation mode",
    fullscreen: "Fullscreen",
    exitFullscreen: "Exit fullscreen",
    language: "Slidecast language",
    noActiveCue: "Subtitles enabled (waiting for next cue).",
    loadError: "Failed to load slidecast.",
  },
  ru: {
    play: "Старт",
    pause: "Пауза",
    prevSlide: "Предыдущий слайд",
    nextSlide: "Следующий слайд",
    chapters: "Перейти к главе",
    speed: "Скорость воспроизведения",
    subtitles: "Субтитры",
    transcript: "Диалог",
    notes: "Заметки",
    presentation: "Режим презентации",
    exitPresentation: "Выйти из режима презентации",
    fullscreen: "Во весь экран",
    exitFullscreen: "Выйти из полноэкранного режима",
    language: "Язык презентации",
    noActiveCue: "Субтитры включены (ожидание следующей реплики).",
    loadError: "Не удалось загрузить слайдкэст.",
  },
  es: {
    play: "Reproducir",
    pause: "Pausar",
    prevSlide: "Diapositiva anterior",
    nextSlide: "Diapositiva siguiente",
    chapters: "Ir al capítulo",
    speed: "Velocidad de reproducción",
    subtitles: "Subtítulos",
    transcript: "Diálogo",
    notes: "Notas",
    presentation: "Modo presentación",
    exitPresentation: "Salir del modo presentación",
    fullscreen: "Pantalla completa",
    exitFullscreen: "Salir de pantalla completa",
    language: "Idioma de la presentación",
    noActiveCue: "Subtítulos activados (esperando la siguiente frase).",
    loadError: "No se pudo cargar la presentación.",
  },
};

const ICON_PLAY =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
const ICON_TRANSCRIPT =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 8h8M8 12h6"/></svg>';
const ICON_NOTES =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="15 3 15 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>';
const ICON_PRESENTATION =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
const ICON_FULLSCREEN =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
const ICON_EXIT_FULLSCREEN =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const RATE_STORAGE_KEY = "sysnotes-player-rate";
const CC_STORAGE_KEY = "sysnotes-player-cc";
const PLAY_EVENT = "sysnotes-player:play";

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function sanitizeHtmlSlide(htmlMarkup: string): DocumentFragment {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlMarkup, "text/html");
  doc.body
    .querySelectorAll("script, iframe, object, embed, foreignObject")
    .forEach(el => el.remove());
  doc.body.querySelectorAll("style").forEach(el => {
    if (!el.closest("svg")) {
      el.remove();
    } else if (el.textContent) {
      el.textContent = el.textContent
        .replace(/@import[^;]*;?/gi, "")
        .replace(/javascript:/gi, "");
    }
  });
  for (const el of Array.from(doc.body.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || "").trim().toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (
        (name === "href" || name === "xlink:href" || name === "src") &&
        (val.startsWith("javascript:") || val.startsWith("data:text/html"))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  const frag = document.createDocumentFragment();
  for (const child of Array.from(doc.body.childNodes)) {
    frag.appendChild(document.importNode(child, true));
  }
  return frag;
}

function sanitizeSvgNode(svgMarkup: string): Node | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, "image/svg+xml");
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== "svg") return null;

  svg.querySelectorAll("script, foreignObject").forEach(el => el.remove());
  const allNodes: Element[] = [svg, ...Array.from(svg.querySelectorAll("*"))];
  for (const el of allNodes) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || "").trim().toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (
        (name === "href" || name === "xlink:href") &&
        (val.startsWith("javascript:") || val.startsWith("data:text/html"))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return document.importNode(svg, true);
}

function getDocumentTheme(): "light" | "dark" {
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? "dark"
    : "light";
}

const SHADOW_TEMPLATE = `
<style>
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  :host {
    display: block;
    width: 100%;
    color: var(--foreground, #282728);
    font-family: var(--font-app, ui-monospace, monospace);
  }
  :host(:fullscreen),
  :host([data-pseudo-fs]),
  :host([data-presentation]) {
    background: var(--background, #fdfdfd);
    width: 100vw;
    height: 100dvh;
    padding: 0.75rem 1rem;
    display: flex !important;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    overflow-y: auto;
  }
  :host([data-presentation]) {
    position: fixed;
    inset: 0;
    z-index: 9998;
  }
  :host([data-pseudo-fs]) {
    position: fixed;
    inset: 0;
    z-index: 9999;
  }
  .fs-shell {
    width: 100%;
  }
  :host(:fullscreen) .fs-shell,
  :host([data-pseudo-fs]) .fs-shell,
  :host([data-presentation]) .fs-shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
  }
  :host(:fullscreen) .player,
  :host([data-pseudo-fs]) .player,
  :host([data-presentation]) .player {
    width: min(100%, calc((100dvh - 110px) * 16 / 9));
    max-height: 100%;
    margin: auto;
    display: flex;
    flex-direction: column;
  }
  :host([data-presentation]) .notes-drawer,
  :host([data-presentation]) .transcript-drawer {
    max-height: 22dvh;
    overflow-y: auto;
  }
  .player {
    border: 1px solid var(--border, #ece9e9);
    border-radius: 6px;
    overflow: hidden;
    background: var(--background, #fdfdfd);
  }
  .stage-wrap {
    position: relative;
    width: 100%;
    aspect-ratio: var(--sc-aspect-ratio, 16 / 9);
    container-type: inline-size;
    background: var(--background, #fdfdfd);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* Native HTML + SVG slide styling using cqw units (native browser web fonts, zero scale blur) */
  .sc-slide {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 4.2cqw 5cqw 3.2cqw;
    font-family: var(--font-inter, Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    font-size: 1.85cqw;
    line-height: 1.5;
    overflow: hidden;
    --sc-bg: #ffffff;
    --sc-bg-subtle: #f5f7fb;
    --sc-bg-code: #f3f5f9;
    --sc-fg: #18202c;
    --sc-fg-heading: #0f172a;
    --sc-fg-muted: #556275;
    --sc-accent: #1d5fd6;
    --sc-accent-soft: #e8f0fe;
    --sc-border: #d8e0ec;
    --sc-ok-bg: #eaf7ef;
    --sc-ok-brd: #1e8e4e;
    --sc-warn-bg: #fff6e5;
    --sc-warn-brd: #d97706;
    --sc-err-bg: #fdecec;
    --sc-err-brd: #dc2626;
    background: var(--sc-bg);
    color: var(--sc-fg);
  }
  .sc-slide.sc-theme-dark {
    --sc-bg: #0f141e;
    --sc-bg-subtle: #182030;
    --sc-bg-code: #141b29;
    --sc-fg: #e5ebf5;
    --sc-fg-heading: #f8fafc;
    --sc-fg-muted: #93a3bc;
    --sc-accent: #58a6ff;
    --sc-accent-soft: #17253a;
    --sc-border: #2a364c;
    --sc-ok-bg: #13281d;
    --sc-ok-brd: #3fb950;
    --sc-warn-bg: #2c2211;
    --sc-warn-brd: #d29922;
    --sc-err-bg: #2f1619;
    --sc-err-brd: #f85149;
  }
  .sc-slide.sc-compact { font-size: 1.56cqw; line-height: 1.42; }
  .sc-body { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; overflow-y: auto; }
  .sc-slide.sc-lead .sc-body { justify-content: center; align-items: center; text-align: center; }
  .sc-slide.sc-section .sc-body { justify-content: center; }
  .sc-slide h1 { font-size: 3cqw; line-height: 1.2; font-weight: 700; color: var(--sc-fg-heading); margin: 0 0 1.4cqw; padding-bottom: 0.7cqw; border-bottom: 1.5px solid var(--sc-border); }
  .sc-slide h1.sc-title-main { font-size: 4.1cqw; line-height: 1.15; margin: 0 0 1.4cqw; border-bottom: none; padding-bottom: 0; color: var(--sc-fg-heading); }
  .sc-title-sub { font-size: 2.1cqw; color: var(--sc-fg-muted); margin: 0 0 2.4cqw; max-width: 88%; }
  .sc-title-meta { font-size: 1.5cqw; color: var(--sc-fg-muted); margin: 0; }
  .sc-badge-row { margin-bottom: 1.2cqw; }
  .sc-badge { display: inline-block; padding: 0.35cqw 1.1cqw; border-radius: 999px; border: 1px solid var(--sc-accent); background: var(--sc-accent-soft); color: var(--sc-accent); font-size: 1.2cqw; font-weight: 600; line-height: 1.2; }
  .sc-slide h2 { font-size: 2.2cqw; font-weight: 700; color: var(--sc-accent); margin: 0 0 0.9cqw; }
  .sc-slide h3 { font-size: 1.8cqw; font-weight: 700; color: var(--sc-fg-heading); margin: 0 0 0.8cqw; }
  .sc-slide p { margin: 0 0 0.9cqw; }
  .sc-slide ul, .sc-slide ol { margin: 0 0 0.9cqw; padding-left: 2.1cqw; }
  .sc-slide li { margin-bottom: 0.65cqw; }
  .sc-slide code { font-family: var(--font-app, ui-monospace, monospace); font-size: 0.88em; background: var(--sc-bg-code); padding: 0.1em 0.35em; border-radius: 3px; color: var(--sc-fg); }
  .sc-slide pre.sc-code { margin: 0 0 1cqw; padding: 1cqw 1.2cqw; border-radius: 6px; border: 1px solid var(--sc-border); background: var(--sc-bg-code); overflow: auto; }
  .sc-slide pre.sc-code code { background: transparent; padding: 0; font-size: 1.28cqw; line-height: 1.45; white-space: pre; display: block; }
  .sc-two-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 2.2cqw; align-items: start; }
  .sc-two-cols.sc-wide-left { grid-template-columns: 3fr 2fr; }
  .sc-two-cols.sc-wide-right { grid-template-columns: 2fr 3fr; }
  .sc-col { min-width: 0; }
  .sc-callout { border-left: 4px solid var(--sc-accent); background: var(--sc-accent-soft); padding: 1cqw 1.4cqw; border-radius: 0 6px 6px 0; margin-bottom: 1cqw; }
  .sc-callout p:last-child { margin-bottom: 0; }
  .sc-callout-ok { background: var(--sc-ok-bg); border-left-color: var(--sc-ok-brd); }
  .sc-callout-warn { background: var(--sc-warn-bg); border-left-color: var(--sc-warn-brd); }
  .sc-callout-err { background: var(--sc-err-bg); border-left-color: var(--sc-err-brd); }
  .sc-diagram { display: flex; justify-content: center; align-items: center; margin: 0 0 1.2cqw; }
  .sc-diagram svg { max-width: 100%; height: auto; max-height: 22cqw; display: block; }
  .sc-table-wrap { margin: 0 0 1cqw; }
  .sc-table { width: 100%; border-collapse: collapse; font-size: 1.38cqw; line-height: 1.35; }
  .sc-table th, .sc-table td { border: 1px solid var(--sc-border); padding: 0.65cqw 0.9cqw; text-align: left; }
  .sc-table th { background: var(--sc-bg-subtle); font-weight: 700; color: var(--sc-fg-heading); }
  .sc-footer { margin-top: auto; padding-top: 0.6cqw; display: flex; justify-content: space-between; font-size: 1.1cqw; color: var(--sc-fg-muted); }
  .stage {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .stage > svg,
  .stage > img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
  }
  /* Presentation (fullscreen) mode: multi-line bottom scrim subtitle overlay */
  .sub-overlay {
    display: none;
    position: absolute;
    left: 5%;
    right: 5%;
    bottom: 4%;
    padding: 0.55rem 0.9rem;
    border-radius: 8px;
    background: rgba(15, 20, 32, 0.86);
    color: #f8fafc;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: clamp(14px, 1.8vw, 22px);
    line-height: 1.4;
    text-align: center;
    max-height: 4.9em;
    overflow: hidden;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  }
  :host(:fullscreen) .sub-overlay.visible,
  :host([data-pseudo-fs]) .sub-overlay.visible,
  :host([data-presentation]) .sub-overlay.visible {
    display: block;
  }
  .progress-row {
    display: none;
    width: 100%;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.65rem 0;
    border-top: 1px solid var(--border, #ece9e9);
    background: color-mix(in srgb, var(--muted, #e6e6e6) 35%, var(--background, #fdfdfd));
    font-size: 11px;
    color: var(--muted-foreground, #6b7280);
  }
  .progress-row.visible {
    display: flex;
  }
  .progress-track {
    position: relative;
    flex: 1 1 auto;
    display: flex;
    align-items: center;
  }
  .progress-range {
    width: 100%;
    accent-color: var(--accent, #006cac);
    cursor: pointer;
    margin: 0;
  }
  .chapter-ticks {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .chapter-tick {
    position: absolute;
    top: 50%;
    width: 2px;
    height: 10px;
    transform: translate(-50%, -50%);
    background: var(--foreground, #282728);
    opacity: 0.45;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    padding: 0.45rem 0.65rem;
    border-top: 1px solid var(--border, #ece9e9);
    background: color-mix(in srgb, var(--muted, #e6e6e6) 35%, var(--background, #fdfdfd));
    font-size: 12px;
  }
  .btn {
    appearance: none;
    border: 1px solid var(--border, #ece9e9);
    background: var(--background, #fdfdfd);
    color: var(--foreground, #282728);
    font: inherit;
    font-size: 12px;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    min-height: 26px;
  }
  .btn-icon {
    width: 28px;
    height: 26px;
    padding: 0;
  }
  .btn-icon svg,
  .btn-play svg {
    display: block;
    pointer-events: none;
  }
  .btn-play {
    gap: 0.3rem;
    font-variant-numeric: tabular-nums;
  }
  .btn:hover:not(:disabled) {
    border-color: var(--accent, #006cac);
    color: var(--accent, #006cac);
  }
  .btn:focus-visible,
  .chapter-select:focus-visible {
    outline: 2px dashed var(--accent, #006cac);
    outline-offset: 1px;
  }
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .btn[aria-pressed="true"] {
    background: var(--accent, #006cac);
    color: var(--accent-foreground, #ffffff);
    border-color: var(--accent, #006cac);
    font-weight: 600;
  }
  .counter {
    min-width: 3.2rem;
    text-align: center;
    color: var(--muted-foreground, #6b7280);
    font-size: 12px;
  }
  .chapter-select {
    max-width: 190px;
    background: var(--background, #fdfdfd);
    color: var(--foreground, #282728);
    border: 1px solid var(--border, #ece9e9);
    border-radius: 4px;
    padding: 0.2rem 0.35rem;
    font: inherit;
    font-size: 12px;
  }
  .lang-group {
    display: inline-flex;
    gap: 2px;
  }
  .spacer {
    flex: 1 1 auto;
  }
  /* Blog/page mode: collapsible dropdown subtitle panel BELOW the presentation */
  .sub-drawer {
    display: none;
    border-top: 1px solid var(--border, #ece9e9);
    background: var(--background, #fdfdfd);
    padding: 0.6rem 0.85rem;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 14px;
    line-height: 1.5;
    color: var(--foreground, #282728);
  }
  .sub-drawer.visible {
    display: block;
  }
  :host(:fullscreen) .sub-drawer,
  :host([data-pseudo-fs]) .sub-drawer,
  :host([data-presentation]) .sub-drawer,
  :host(:fullscreen) .transcript-drawer,
  :host([data-pseudo-fs]) .transcript-drawer {
    display: none !important;
  }
  .sub-speaker {
    display: inline-block;
    margin-right: 0.45rem;
    padding: 0.08rem 0.48rem;
    border-radius: 4px;
    background: #e8f0fe;
    color: #1d5fd6;
    font-family: var(--font-app, ui-monospace, monospace);
    font-size: 11px;
    font-weight: 700;
  }
  .sub-speaker-1 {
    background: #e6f6ee;
    color: #117a51;
  }
  .sub-speaker-2 {
    background: #fff4e5;
    color: #b45309;
  }
  .player[data-theme="dark"] .sub-speaker {
    background: #17253a;
    color: #58a6ff;
  }
  .player[data-theme="dark"] .sub-speaker-1 {
    background: #13281d;
    color: #3fb950;
  }
  .player[data-theme="dark"] .sub-speaker-2 {
    background: #2e2111;
    color: #f0a03a;
  }
  .sub-overlay .sub-speaker {
    background: #17253a;
    color: #58a6ff;
  }
  .sub-overlay .sub-speaker-1 {
    background: #13281d;
    color: #3fb950;
  }
  .sub-overlay .sub-speaker-2 {
    background: #2e2111;
    color: #f0a03a;
  }
  .sub-empty {
    color: var(--muted-foreground, #6b7280);
    font-style: italic;
  }
  .transcript-drawer {
    display: none;
    border-top: 1px solid var(--border, #ece9e9);
    background: var(--background, #fdfdfd);
    max-height: 220px;
    overflow-y: auto;
    padding: 0.35rem 0;
    font-family: var(--font-inter, Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    font-size: 13px;
    line-height: 1.45;
  }
  .transcript-drawer.visible {
    display: block;
  }
  .transcript-row {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    text-align: left;
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    color: var(--foreground, #282728);
    padding: 0.35rem 0.8rem;
    cursor: pointer;
    font: inherit;
  }
  .transcript-row:hover {
    background: color-mix(in srgb, var(--muted, #e6e6e6) 45%, var(--background, #fdfdfd));
  }
  .transcript-row.active {
    border-left-color: var(--accent, #006cac);
    background: color-mix(in srgb, var(--accent, #006cac) 12%, var(--background, #fdfdfd));
  }
  .transcript-row .sub-speaker {
    flex: 0 0 auto;
    white-space: nowrap;
    margin-right: 0;
  }
  .transcript-ts {
    flex: 0 0 auto;
    font-family: var(--font-app, ui-monospace, monospace);
    font-size: 11px;
    color: var(--muted-foreground, #6b7280);
  }
  .transcript-text {
    flex: 1 1 auto;
    min-width: 0;
  }
  .notes-drawer {
    display: none;
    border-top: 1px dashed var(--border, #ece9e9);
    background: var(--background, #fdfdfd);
    padding: 0.6rem 0.85rem;
    font-size: 12px;
    line-height: 1.55;
    color: var(--muted-foreground, #6b7280);
    white-space: pre-wrap;
  }
  .notes-drawer.visible {
    display: block;
  }
  .error-msg {
    padding: 0.75rem 1rem;
    font-size: 13px;
    color: var(--muted-foreground, #6b7280);
  }
  .hidden {
    display: none !important;
  }
</style>
<div class="fs-shell">
<div class="player" tabindex="0">
  <div class="stage-wrap">
    <div class="stage" aria-live="polite"><slot></slot></div>
    <div class="sub-overlay" aria-live="polite"></div>
  </div>
  <div class="progress-row">
    <span class="time-cur">00:00</span>
    <div class="progress-track">
      <input type="range" min="0" max="1000" value="0" class="progress-range" aria-label="Seek timeline" />
      <div class="chapter-ticks"></div>
    </div>
    <span class="time-dur">00:00</span>
  </div>
  <div class="controls">
    <button type="button" class="btn btn-play hidden" aria-label="Play">${ICON_PLAY}</button>
    <button type="button" class="btn btn-prev">&larr;</button>
    <span class="counter">1 / 1</span>
    <button type="button" class="btn btn-next">&rarr;</button>
    <select class="chapter-select hidden"></select>
    <span class="spacer"></span>
    <div class="lang-group hidden" role="group"></div>
    <button type="button" class="btn btn-speed hidden">1x</button>
    <button type="button" class="btn btn-cc hidden" aria-pressed="false">CC</button>
    <button type="button" class="btn btn-icon btn-transcript hidden" aria-pressed="false" aria-label="Transcript">${ICON_TRANSCRIPT}</button>
    <button type="button" class="btn btn-icon btn-notes" aria-pressed="false" aria-label="Notes">${ICON_NOTES}</button>
    <button type="button" class="btn btn-icon btn-pres" aria-pressed="false" aria-label="Presentation mode">${ICON_PRESENTATION}</button>
    <button type="button" class="btn btn-icon btn-fs" aria-pressed="false" aria-label="Fullscreen">${ICON_FULLSCREEN}</button>
  </div>
  <div class="sub-drawer" aria-live="polite"></div>
  <div class="transcript-drawer" role="region" aria-label="Transcript"></div>
  <div class="notes-drawer"></div>
  <audio preload="metadata"></audio>
</div>
</div>
`;

export class SysNotesPlayer extends HTMLElement {
  private root: ShadowRoot;
  private pack: SlidecastPack | null = null;
  private postLang = "en";
  private activeLang = "en";
  private theme: "light" | "dark" = "light";
  private slideIndex = 0;
  private ccEnabled = false;
  private notesOpen = false;
  private transcriptOpen = false;
  private speedIndex = 1;
  private playing = false;
  private vttCues: VttCue[] = [];
  private speakerMeta = new Map<string, { colorIdx: number; role: string }>();
  private themeObserver: MutationObserver | null = null;
  private initialized = false;

  private playerEl!: HTMLDivElement;
  private stageWrap!: HTMLDivElement;
  private stageEl!: HTMLDivElement;
  private subOverlay!: HTMLDivElement;
  private subDrawer!: HTMLDivElement;
  private transcriptDrawer!: HTMLDivElement;
  private notesDrawer!: HTMLDivElement;
  private progressRow!: HTMLDivElement;
  private progressInput!: HTMLInputElement;
  private ticksEl!: HTMLDivElement;
  private timeCurEl!: HTMLSpanElement;
  private timeDurEl!: HTMLSpanElement;
  private btnPlay!: HTMLButtonElement;
  private btnPrev!: HTMLButtonElement;
  private btnNext!: HTMLButtonElement;
  private counterEl!: HTMLSpanElement;
  private chaptersEl!: HTMLSelectElement;
  private langGroupEl!: HTMLDivElement;
  private btnSpeed!: HTMLButtonElement;
  private btnCc!: HTMLButtonElement;
  private btnTranscript!: HTMLButtonElement;
  private btnNotes!: HTMLButtonElement;
  private btnPres!: HTMLButtonElement;
  private btnFs!: HTMLButtonElement;
  private audioEl!: HTMLAudioElement;

  private readonly onOtherPlay = (ev: Event) => {
    const custom = ev as CustomEvent<HTMLElement>;
    if (custom.detail !== this && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  };

  private readonly onBeforeSwap = () => {
    this.teardownPlayback();
  };

  private pseudoFs = false;
  private presentationMode = false;

  private readonly onOverlayKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      if (this.pseudoFs) {
        ev.preventDefault();
        this.setPseudoFullscreen(false);
      } else if (this.presentationMode) {
        ev.preventDefault();
        this.setPresentationMode(false);
      }
    }
  };

  private syncBodyScrollLock(): void {
    const locked = this.pseudoFs || this.presentationMode;
    document.documentElement.style.overflow = locked ? "hidden" : "";
    if (locked) {
      window.addEventListener("keydown", this.onOverlayKeyDown);
    } else {
      window.removeEventListener("keydown", this.onOverlayKeyDown);
    }
  }

  private isFullscreenActive(): boolean {
    return document.fullscreenElement === this || this.pseudoFs;
  }

  private syncPresentationButton(): void {
    const t = this.labels();
    const label = this.presentationMode ? t.exitPresentation : t.presentation;
    this.btnPres.innerHTML = ICON_PRESENTATION;
    this.btnPres.setAttribute("aria-label", label);
    this.btnPres.title = label;
    this.btnPres.setAttribute("aria-pressed", String(this.presentationMode));
  }

  private setPresentationMode(active: boolean): void {
    if (this.presentationMode === active) return;
    this.presentationMode = active;
    if (active) {
      this.setAttribute("data-presentation", "");
    } else {
      this.removeAttribute("data-presentation");
    }
    this.syncBodyScrollLock();
    this.syncPresentationButton();
  }

  private syncFullscreenButton(): void {
    const isFs = this.isFullscreenActive();
    const t = this.labels();
    const label = isFs ? t.exitFullscreen : t.fullscreen;
    this.btnFs.innerHTML = isFs ? ICON_EXIT_FULLSCREEN : ICON_FULLSCREEN;
    this.btnFs.setAttribute("aria-label", label);
    this.btnFs.title = label;
    this.btnFs.setAttribute("aria-pressed", String(isFs));
  }

  private setPseudoFullscreen(active: boolean): void {
    if (this.pseudoFs === active) return;
    this.pseudoFs = active;
    if (active) {
      this.setAttribute("data-pseudo-fs", "");
    } else {
      this.removeAttribute("data-pseudo-fs");
    }
    this.syncBodyScrollLock();
    this.syncFullscreenButton();
  }

  private readonly onFullscreenChange = () => {
    this.syncFullscreenButton();
  };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = SHADOW_TEMPLATE;
    this.bindElements();
  }

  private bindElements(): void {
    const q = <T extends HTMLElement>(sel: string) =>
      this.root.querySelector(sel) as T;
    this.playerEl = q<HTMLDivElement>(".player");
    this.stageWrap = q<HTMLDivElement>(".stage-wrap");
    this.stageEl = q<HTMLDivElement>(".stage");
    this.subOverlay = q<HTMLDivElement>(".sub-overlay");
    this.subDrawer = q<HTMLDivElement>(".sub-drawer");
    this.transcriptDrawer = q<HTMLDivElement>(".transcript-drawer");
    this.notesDrawer = q<HTMLDivElement>(".notes-drawer");
    this.progressRow = q<HTMLDivElement>(".progress-row");
    this.progressInput = q<HTMLInputElement>(".progress-range");
    this.ticksEl = q<HTMLDivElement>(".chapter-ticks");
    this.timeCurEl = q<HTMLSpanElement>(".time-cur");
    this.timeDurEl = q<HTMLSpanElement>(".time-dur");
    this.btnPlay = q<HTMLButtonElement>(".btn-play");
    this.btnPrev = q<HTMLButtonElement>(".btn-prev");
    this.btnNext = q<HTMLButtonElement>(".btn-next");
    this.counterEl = q<HTMLSpanElement>(".counter");
    this.chaptersEl = q<HTMLSelectElement>(".chapter-select");
    this.langGroupEl = q<HTMLDivElement>(".lang-group");
    this.btnSpeed = q<HTMLButtonElement>(".btn-speed");
    this.btnCc = q<HTMLButtonElement>(".btn-cc");
    this.btnTranscript = q<HTMLButtonElement>(".btn-transcript");
    this.btnNotes = q<HTMLButtonElement>(".btn-notes");
    this.btnPres = q<HTMLButtonElement>(".btn-pres");
    this.btnFs = q<HTMLButtonElement>(".btn-fs");
    this.audioEl = q<HTMLAudioElement>("audio");
  }

  connectedCallback(): void {
    this.postLang = (this.dataset.lang || "en").trim().toLowerCase();
    this.theme = getDocumentTheme();
    this.playerEl.setAttribute("data-theme", this.theme);

    const aspect = this.dataset.aspectRatio?.trim();
    if (aspect) {
      this.stageWrap.style.setProperty(
        "--sc-aspect-ratio",
        aspect.replace(":", " / ")
      );
    }

    const savedRate = Number(readStorage(RATE_STORAGE_KEY));
    const rateIdx = SPEED_OPTIONS.indexOf(savedRate);
    if (rateIdx >= 0) {
      this.speedIndex = rateIdx;
      this.btnSpeed.textContent = `${SPEED_OPTIONS[rateIdx]}x`;
    }

    this.applyLocalizedLabels();

    if (!this.initialized) {
      this.initialized = true;
      this.attachControlListeners();
    }

    this.themeObserver = new MutationObserver(() => {
      const next = getDocumentTheme();
      if (next !== this.theme) {
        this.theme = next;
        this.playerEl.setAttribute("data-theme", this.theme);
        this.renderSlide();
      }
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    window.addEventListener(PLAY_EVENT, this.onOtherPlay);
    document.addEventListener("astro:before-swap", this.onBeforeSwap);
    document.addEventListener("fullscreenchange", this.onFullscreenChange);

    if (!this.pack && this.dataset.src) {
      void this.fetchPack(this.dataset.src);
    }
  }

  disconnectedCallback(): void {
    this.teardownPlayback();
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    window.removeEventListener(PLAY_EVENT, this.onOtherPlay);
    document.removeEventListener("astro:before-swap", this.onBeforeSwap);
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
  }

  private teardownPlayback(): void {
    if (!this.audioEl.paused) {
      this.audioEl.pause();
    }
    this.playing = false;
    if (document.fullscreenElement === this) {
      void document.exitFullscreen?.().catch(() => {});
    }
    if (this.pseudoFs) {
      this.setPseudoFullscreen(false);
    }
    if (this.presentationMode) {
      this.setPresentationMode(false);
    }
  }

  private labels(): PlayerLabels {
    return LABELS[this.postLang] ?? LABELS.en;
  }

  private updatePlayButtonLabel(overrideCurMs?: number): void {
    const t = this.labels();
    const label = this.playing ? t.pause : t.play;
    const icon = this.playing ? ICON_PAUSE : ICON_PLAY;
    const data = this.activeLangData();
    const durMs =
      this.audioEl.duration && Number.isFinite(this.audioEl.duration)
        ? this.audioEl.duration * 1000
        : (data?.audio?.duration_ms ?? 0);
    const hasDur = durMs > 0;
    const stateKey = `${this.playing ? "1" : "0"}:${hasDur ? "1" : "0"}`;
    if (this.btnPlay.dataset.playState !== stateKey) {
      this.btnPlay.dataset.playState = stateKey;
      this.btnPlay.innerHTML = hasDur
        ? `${icon}<span class="play-time"></span>`
        : icon;
      this.btnPlay.classList.toggle("btn-icon", !hasDur);
    }
    if (hasDur) {
      const curMs =
        typeof overrideCurMs === "number"
          ? overrideCurMs
          : (this.audioEl.currentTime || 0) * 1000;
      const remText = formatTime(Math.max(0, durMs - curMs));
      const span = this.btnPlay.querySelector(".play-time");
      if (span && span.textContent !== remText) {
        span.textContent = remText;
      }
    }
    this.btnPlay.setAttribute("aria-label", label);
    this.btnPlay.title = label;
  }

  private applyLocalizedLabels(): void {
    const t = this.labels();
    this.updatePlayButtonLabel();
    this.btnPrev.setAttribute("aria-label", t.prevSlide);
    this.btnPrev.title = t.prevSlide;
    this.btnNext.setAttribute("aria-label", t.nextSlide);
    this.btnNext.title = t.nextSlide;
    this.chaptersEl.setAttribute("aria-label", t.chapters);
    this.langGroupEl.setAttribute("aria-label", t.language);
    this.btnSpeed.setAttribute("aria-label", t.speed);
    this.btnSpeed.title = t.speed;
    this.btnCc.setAttribute("aria-label", t.subtitles);
    this.btnCc.title = t.subtitles;
    this.btnTranscript.innerHTML = ICON_TRANSCRIPT;
    this.btnTranscript.setAttribute("aria-label", t.transcript);
    this.btnTranscript.title = t.transcript;
    this.transcriptDrawer.setAttribute("aria-label", t.transcript);
    this.btnNotes.innerHTML = ICON_NOTES;
    this.btnNotes.setAttribute("aria-label", t.notes);
    this.btnNotes.title = t.notes;
    this.syncPresentationButton();
    this.syncFullscreenButton();
  }

  private attachControlListeners(): void {
    this.btnPrev.addEventListener("click", () => this.stepSlide(-1));
    this.btnNext.addEventListener("click", () => this.stepSlide(1));

    this.chaptersEl.addEventListener("change", () => {
      const data = this.activeLangData();
      if (!data) return;
      const chIdx = Number(this.chaptersEl.value);
      const ch = (data.chapters ?? []).find(c => c.index === chIdx);
      if (!ch) return;
      const idx = data.slides.findIndex(s => s.id === ch.slide_id);
      if (idx >= 0) this.slideIndex = idx;
      if (data.mode === "deepdive" && typeof ch.start_ms === "number") {
        this.audioEl.currentTime = ch.start_ms / 1000;
        this.updatePlayButtonLabel(ch.start_ms);
      }
      this.renderSlide();
    });

    this.btnPlay.addEventListener("click", () => {
      if (this.audioEl.paused) {
        window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: this }));
        void this.audioEl.play().catch(() => {});
      } else {
        this.audioEl.pause();
      }
    });

    this.btnSpeed.addEventListener("click", () => {
      this.speedIndex = (this.speedIndex + 1) % SPEED_OPTIONS.length;
      const rate = SPEED_OPTIONS[this.speedIndex];
      this.audioEl.playbackRate = rate;
      this.btnSpeed.textContent = `${rate}x`;
      writeStorage(RATE_STORAGE_KEY, String(rate));
    });

    this.btnCc.addEventListener("click", () => {
      this.ccEnabled = !this.ccEnabled;
      writeStorage(CC_STORAGE_KEY, this.ccEnabled ? "on" : "off");
      this.updateSubtitles();
    });

    this.btnTranscript.addEventListener("click", () => {
      this.transcriptOpen = !this.transcriptOpen;
      this.renderTranscriptDrawer();
    });

    this.btnNotes.addEventListener("click", () => {
      this.notesOpen = !this.notesOpen;
      this.renderSlide();
    });

    this.btnPres.addEventListener("click", () => {
      if (document.fullscreenElement === this) {
        void document.exitFullscreen?.().catch(() => {});
      }
      if (this.pseudoFs) {
        this.setPseudoFullscreen(false);
      }
      this.setPresentationMode(!this.presentationMode);
    });

    this.btnFs.addEventListener("click", () => {
      if (this.pseudoFs) {
        this.setPseudoFullscreen(false);
        return;
      }
      if (document.fullscreenElement === this) {
        void document.exitFullscreen?.().catch(() => {});
        return;
      }
      if (typeof this.requestFullscreen === "function") {
        void this.requestFullscreen().catch(() => {
          this.setPseudoFullscreen(true);
        });
      } else {
        this.setPseudoFullscreen(true);
      }
    });

    this.audioEl.addEventListener("play", () => {
      this.playing = true;
      this.updatePlayButtonLabel();
      this.updateMediaSession();
    });

    this.audioEl.addEventListener("pause", () => {
      this.playing = false;
      this.updatePlayButtonLabel();
    });

    this.audioEl.addEventListener("loadedmetadata", () => {
      this.updatePlayButtonLabel();
    });

    this.audioEl.addEventListener("seeked", () => {
      this.updatePlayButtonLabel();
    });

    this.audioEl.addEventListener("ended", () => {
      this.playing = false;
      this.updatePlayButtonLabel();
    });

    this.audioEl.addEventListener("timeupdate", () => {
      const data = this.activeLangData();
      if (!data) return;
      const durMs =
        this.audioEl.duration && Number.isFinite(this.audioEl.duration)
          ? this.audioEl.duration * 1000
          : (data.audio?.duration_ms ?? 0);
      const curMs = (this.audioEl.currentTime || 0) * 1000;
      this.timeCurEl.textContent = formatTime(curMs);
      this.updatePlayButtonLabel(curMs);
      if (durMs > 0) {
        this.progressInput.value = String(Math.round((curMs / durMs) * 1000));
      }
      if (Array.isArray(data.timeline)) {
        const cue = data.timeline.find(
          t => curMs >= t.start_ms && curMs < t.end_ms
        );
        if (cue) {
          const idx = data.slides.findIndex(s => s.id === cue.slide_id);
          if (idx >= 0 && idx !== this.slideIndex) {
            this.slideIndex = idx;
            this.renderSlide();
            return;
          }
        }
      }
      this.updateSubtitles();
    });

    this.progressInput.addEventListener("input", () => {
      const data = this.activeLangData();
      const durSec =
        this.audioEl.duration && Number.isFinite(this.audioEl.duration)
          ? this.audioEl.duration
          : (data?.audio?.duration_ms ?? 0) / 1000;
      if (durSec > 0) {
        const nextSec = (Number(this.progressInput.value) / 1000) * durSec;
        this.audioEl.currentTime = nextSec;
        this.updatePlayButtonLabel(nextSec * 1000);
      }
    });

    this.playerEl.addEventListener("keydown", e => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) {
        return;
      }
      const data = this.activeLangData();
      if (!data) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        this.stepSlide(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        this.stepSlide(-1);
      } else if (e.key === "Home") {
        e.preventDefault();
        this.stepSlide(-this.slideIndex);
      } else if (e.key === "End") {
        e.preventDefault();
        this.stepSlide(data.slides.length - 1 - this.slideIndex);
      } else if (e.key === " " || e.key.toLowerCase() === "k") {
        if (data.mode === "deepdive") {
          e.preventDefault();
          this.btnPlay.click();
        }
      } else if (e.key.toLowerCase() === "c") {
        if (!this.btnCc.classList.contains("hidden")) {
          e.preventDefault();
          this.btnCc.click();
        }
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        this.btnNotes.click();
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        this.btnPres.click();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        this.btnFs.click();
      }
    });
  }

  private async fetchPack(url: string): Promise<void> {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as SlidecastPack;
      if (
        !json ||
        json.pack_format !== "slidecast-pack" ||
        !json.langs ||
        typeof json.langs !== "object"
      ) {
        throw new Error("Invalid slidecast-pack payload");
      }
      this.pack = json;
      const available = Object.keys(json.langs);
      if (available.length === 0) return;

      if (json.aspect_ratio) {
        this.stageWrap.style.setProperty(
          "--sc-aspect-ratio",
          json.aspect_ratio.replace(":", " / ")
        );
      }

      this.buildLangButtons(available);
      const initialLang = json.langs[this.postLang]
        ? this.postLang
        : json.langs[json.default_lang]
          ? json.default_lang
          : available[0];
      this.selectLanguage(initialLang);
    } catch {
      const msg = document.createElement("div");
      msg.className = "error-msg";
      msg.textContent = this.labels().loadError;
      this.stageEl.replaceChildren(msg);
    }
  }

  private buildLangButtons(langs: string[]): void {
    this.langGroupEl.replaceChildren();
    if (langs.length <= 1) {
      this.langGroupEl.classList.add("hidden");
      return;
    }
    this.langGroupEl.classList.remove("hidden");
    for (const code of langs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.dataset.lang = code;
      btn.textContent = code.toUpperCase();
      btn.addEventListener("click", () => this.selectLanguage(code));
      this.langGroupEl.appendChild(btn);
    }
  }

  private activeLangData(): PackLangData | null {
    if (!this.pack) return null;
    return this.pack.langs[this.activeLang] ?? null;
  }

  private mediaUrl(objectKey: string): string {
    const base = (
      this.dataset.mediaBase || "https://media.oldienki.xyz"
    ).replace(/\/+$/, "");
    return `${base}/${objectKey.replace(/^\/+/, "")}`;
  }

  private selectLanguage(nextLang: string): void {
    if (!this.pack || !this.pack.langs[nextLang]) return;

    const prevData = this.activeLangData();
    const nextData = this.pack.langs[nextLang];
    const wasPlaying = this.playing;
    const prevSlideId = prevData?.slides[this.slideIndex]?.id ?? null;

    const mapped =
      prevData?.mode === "deepdive" && nextData.mode === "deepdive"
        ? mapTimelinePosition(
            prevData.timeline ?? [],
            nextData.timeline ?? [],
            Math.round((this.audioEl.currentTime || 0) * 1000),
            prevSlideId
          )
        : { slideId: prevSlideId, targetMs: 0 };

    this.activeLang = nextLang;
    if (mapped.slideId) {
      const nextIdx = nextData.slides.findIndex(s => s.id === mapped.slideId);
      if (nextIdx >= 0) this.slideIndex = nextIdx;
    }

    this.langGroupEl.querySelectorAll("button").forEach(btn => {
      btn.setAttribute("aria-pressed", String(btn.dataset.lang === nextLang));
    });

    this.setupModeForActiveLang(mapped.targetMs, wasPlaying);
    this.renderSlide();
  }

  private setupModeForActiveLang(targetMs: number, resumePlay: boolean): void {
    const data = this.activeLangData();
    if (!data) return;

    const isDeepDive = Boolean(data.mode === "deepdive" && data.audio?.object);
    this.progressRow.classList.toggle("visible", isDeepDive);
    this.btnPlay.classList.toggle("hidden", !isDeepDive);
    this.btnSpeed.classList.toggle("hidden", !isDeepDive);

    this.vttCues = isDeepDive ? parseVtt(data.subtitles_vtt ?? "") : [];
    this.rebuildSpeakerMeta(data);
    this.ccEnabled = isDeepDive
      ? shouldAutoEnableSubtitles(
          this.postLang,
          this.activeLang,
          readStorage(CC_STORAGE_KEY)
        )
      : false;
    this.renderTranscriptDrawer();

    this.chaptersEl.replaceChildren();
    const chapters = data.chapters ?? [];
    if (chapters.length > 0) {
      for (const ch of chapters) {
        const opt = document.createElement("option");
        opt.value = String(ch.index);
        opt.textContent = `${ch.index}. ${ch.title || ch.id}`;
        this.chaptersEl.appendChild(opt);
      }
      this.chaptersEl.classList.remove("hidden");
    } else {
      this.chaptersEl.classList.add("hidden");
    }

    this.ticksEl.replaceChildren();
    if (isDeepDive && data.audio) {
      const durMs = data.audio.duration_ms || 0;
      this.timeDurEl.textContent = formatTime(durMs);
      this.timeCurEl.textContent = formatTime(targetMs);
      if (durMs > 0) {
        for (const ch of chapters) {
          if (
            typeof ch.start_ms === "number" &&
            ch.start_ms > 0 &&
            ch.start_ms < durMs
          ) {
            const tick = document.createElement("span");
            tick.className = "chapter-tick";
            tick.style.left = `${(ch.start_ms / durMs) * 100}%`;
            this.ticksEl.appendChild(tick);
          }
        }
      }

      this.audioEl.pause();
      this.audioEl.removeAttribute("crossorigin");
      this.audioEl.src = this.mediaUrl(data.audio.object);
      this.audioEl.playbackRate = SPEED_OPTIONS[this.speedIndex];
      this.updatePlayButtonLabel(targetMs);

      if (targetMs > 0 || resumePlay) {
        this.audioEl.addEventListener(
          "loadedmetadata",
          () => {
            if (targetMs > 0) this.audioEl.currentTime = targetMs / 1000;
            if (resumePlay) void this.audioEl.play().catch(() => {});
          },
          { once: true }
        );
      }
    } else {
      this.audioEl.pause();
      this.audioEl.removeAttribute("src");
      this.playing = false;
      this.updatePlayButtonLabel();
    }
  }

  private rebuildSpeakerMeta(data: PackLangData): void {
    this.speakerMeta.clear();
    for (const item of data.speakers ?? []) {
      const name = (item?.name ?? "").trim();
      if (!name || this.speakerMeta.has(name)) continue;
      this.speakerMeta.set(name, {
        colorIdx: this.speakerMeta.size % 3,
        role: (item?.role ?? "").trim(),
      });
    }
    for (const cue of this.vttCues) {
      if (cue.speaker && !this.speakerMeta.has(cue.speaker)) {
        this.speakerMeta.set(cue.speaker, {
          colorIdx: this.speakerMeta.size % 3,
          role: "",
        });
      }
    }
  }

  private createSpeakerBadge(speakerName: string): HTMLSpanElement {
    const meta = this.speakerMeta.get(speakerName) ?? { colorIdx: 0, role: "" };
    const badge = document.createElement("span");
    badge.className = `sub-speaker sub-speaker-${meta.colorIdx}`;
    badge.textContent = meta.role
      ? `${speakerName} · ${meta.role}`
      : speakerName;
    return badge;
  }

  private renderTranscriptDrawer(): void {
    const data = this.activeLangData();
    const hasCues = Boolean(
      data && data.mode === "deepdive" && this.vttCues.length > 0
    );
    this.btnTranscript.classList.toggle("hidden", !hasCues);
    this.btnTranscript.setAttribute(
      "aria-pressed",
      String(this.transcriptOpen && hasCues)
    );
    this.transcriptDrawer.replaceChildren();
    if (!hasCues || !this.transcriptOpen || !data) {
      this.transcriptDrawer.classList.remove("visible");
      return;
    }

    this.vttCues.forEach((cue, idx) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "transcript-row";
      row.dataset.cueIndex = String(idx);

      const ts = document.createElement("span");
      ts.className = "transcript-ts";
      ts.textContent = formatTime(cue.startMs);
      row.appendChild(ts);

      if (cue.speaker) {
        row.appendChild(this.createSpeakerBadge(cue.speaker));
      }

      const txt = document.createElement("span");
      txt.className = "transcript-text";
      txt.textContent = cue.text;
      row.appendChild(txt);

      row.addEventListener("click", () => {
        this.audioEl.currentTime = cue.startMs / 1000;
        if (Array.isArray(data.timeline)) {
          const tl = data.timeline.find(
            t => cue.startMs >= t.start_ms && cue.startMs < t.end_ms
          );
          if (tl) {
            const sIdx = data.slides.findIndex(s => s.id === tl.slide_id);
            if (sIdx >= 0) this.slideIndex = sIdx;
          }
        }
        this.renderSlide();
        if (this.audioEl.paused) {
          window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: this }));
          void this.audioEl.play().catch(() => {});
        }
      });

      this.transcriptDrawer.appendChild(row);
    });
    this.transcriptDrawer.classList.add("visible");
    this.highlightActiveTranscriptCue();
  }

  private highlightActiveTranscriptCue(): void {
    if (!this.transcriptOpen || this.vttCues.length === 0) return;
    const curMs = Math.round((this.audioEl.currentTime || 0) * 1000);
    const activeIdx = findActiveCueIndex(this.vttCues, curMs);
    const rows = this.transcriptDrawer.querySelectorAll(".transcript-row");
    rows.forEach((row, idx) => {
      const isActive = idx === activeIdx;
      row.classList.toggle("active", isActive);
      if (isActive && this.playing) {
        row.scrollIntoView({ block: "nearest" });
      }
    });
  }

  private stepSlide(delta: number): void {
    const data = this.activeLangData();
    if (!data) return;
    const next = Math.max(
      0,
      Math.min(data.slides.length - 1, this.slideIndex + delta)
    );
    if (next === this.slideIndex) return;
    this.slideIndex = next;
    if (data.mode === "deepdive" && Array.isArray(data.timeline)) {
      const targetId = data.slides[next]?.id;
      const cue = data.timeline.find(t => t.slide_id === targetId);
      if (cue) {
        this.audioEl.currentTime = cue.start_ms / 1000;
        this.updatePlayButtonLabel(cue.start_ms);
      }
    }
    this.renderSlide();
  }

  private renderSlide(): void {
    const data = this.activeLangData();
    if (!data || !this.pack || data.slides.length === 0) return;

    this.slideIndex = Math.max(
      0,
      Math.min(data.slides.length - 1, this.slideIndex)
    );
    const slide = data.slides[this.slideIndex];
    const payload =
      (slide[this.theme] as string | undefined) ||
      slide.light ||
      slide.dark ||
      "";

    this.stageEl.replaceChildren();
    if (this.pack.slide_format === "svg") {
      const node = sanitizeSvgNode(payload);
      if (node) this.stageEl.appendChild(node);
    } else if (this.pack.slide_format === "html") {
      this.stageEl.appendChild(sanitizeHtmlSlide(payload));
    } else {
      const img = document.createElement("img");
      img.src = this.mediaUrl(payload);
      img.alt = slide.heading || `Slide ${this.slideIndex + 1}`;
      this.stageEl.appendChild(img);

      const nextSlide = data.slides[this.slideIndex + 1];
      if (nextSlide) {
        const nextPayload =
          (nextSlide[this.theme] as string | undefined) ||
          nextSlide.light ||
          "";
        if (nextPayload) {
          const preload = new Image();
          preload.src = this.mediaUrl(nextPayload);
        }
      }
    }

    this.counterEl.textContent = `${this.slideIndex + 1} / ${data.slides.length}`;
    this.btnPrev.disabled = this.slideIndex <= 0;
    this.btnNext.disabled = this.slideIndex >= data.slides.length - 1;

    const notes = (slide.notes || "").trim();
    this.btnNotes.disabled = false;
    this.btnNotes.setAttribute("aria-pressed", String(this.notesOpen));
    if (this.notesOpen && notes) {
      this.notesDrawer.textContent = notes;
      this.notesDrawer.classList.add("visible");
    } else {
      this.notesDrawer.classList.remove("visible");
    }

    if (this.chaptersEl.options.length > 0 && slide.chapter_index) {
      this.chaptersEl.value = String(slide.chapter_index);
    }

    this.updateSubtitles();
  }

  private renderCueInto(container: HTMLElement, cue: VttCue | null): void {
    container.replaceChildren();
    if (!cue) {
      const span = document.createElement("span");
      span.className = "sub-empty";
      span.textContent = this.labels().noActiveCue;
      container.appendChild(span);
      return;
    }
    if (cue.speaker) {
      container.appendChild(this.createSpeakerBadge(cue.speaker));
    }
    container.appendChild(document.createTextNode(cue.text));
  }

  private updateSubtitles(): void {
    const data = this.activeLangData();
    const hasSubs = Boolean(
      data && data.mode === "deepdive" && this.vttCues.length > 0
    );
    this.btnCc.classList.toggle("hidden", !hasSubs);
    this.btnCc.setAttribute("aria-pressed", String(this.ccEnabled));

    this.highlightActiveTranscriptCue();

    if (!hasSubs || !this.ccEnabled || !data) {
      this.subDrawer.classList.remove("visible");
      this.subOverlay.classList.remove("visible");
      return;
    }

    const curMs = Math.round((this.audioEl.currentTime || 0) * 1000);
    let cue = findActiveCue(this.vttCues, curMs);
    if (!cue && !this.playing && curMs === 0) {
      const slideId = data.slides[this.slideIndex]?.id;
      const tl = (data.timeline ?? []).find(t => t.slide_id === slideId);
      if (tl) {
        cue =
          this.vttCues.find(
            c => c.startMs >= tl.start_ms && c.startMs < tl.end_ms
          ) ?? findActiveCue(this.vttCues, tl.start_ms + 50);
      }
    }

    this.renderCueInto(this.subDrawer, cue);
    this.renderCueInto(this.subOverlay, cue);
    this.subDrawer.classList.add("visible");
    this.subOverlay.classList.add("visible");
  }

  private updateMediaSession(): void {
    if (!("mediaSession" in navigator) || !this.pack) return;
    const data = this.activeLangData();
    if (!data) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: data.title || this.dataset.title || this.pack.id,
        artist: "SysNotes",
      });
      navigator.mediaSession.setActionHandler("play", () => {
        void this.audioEl.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        this.audioEl.pause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        this.stepSlide(-1);
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        this.stepSlide(1);
      });
    } catch {
      // Ignore browsers with partial Media Session support.
    }
  }
}

if (!customElements.get("sysnotes-player")) {
  customElements.define("sysnotes-player", SysNotesPlayer);
}
