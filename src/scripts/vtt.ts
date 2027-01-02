export interface VttCue {
  startMs: number;
  endMs: number;
  speaker: string;
  text: string;
}

export interface TimelineCue {
  start_ms: number;
  end_ms: number;
  slide_id: string;
  chapter_index?: number;
}

/**
 * Parse a WebVTT timestamp (`HH:MM:SS.mmm` or `MM:SS.mmm`, comma or dot decimal)
 * into integer milliseconds, or return null for malformed input.
 */
export function parseVttTimestamp(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const parts = cleaned.split(":");
  if (parts.length < 2 || parts.length > 3) return null;

  const secRaw = parts[parts.length - 1];
  const secParts = secRaw.split(".");
  if (secParts.length > 2) return null;
  if (!/^\d+$/.test(secParts[0])) return null;
  if (secParts.length === 2 && !/^\d+$/.test(secParts[1])) return null;

  const sec = Number(secParts[0]);
  const ms = Number((secParts[1] ?? "0").padEnd(3, "0").slice(0, 3));
  const minRaw = parts[parts.length - 2];
  if (!/^\d+$/.test(minRaw)) return null;
  const min = Number(minRaw);

  let hr = 0;
  if (parts.length === 3) {
    if (!/^\d+$/.test(parts[0])) return null;
    hr = Number(parts[0]);
  }

  return (hr * 3600 + min * 60 + sec) * 1000 + ms;
}

/**
 * Parse a UTF-8 WebVTT document into ordered cues with optional `<v Speaker>` metadata.
 * Malformed cue blocks are skipped safely.
 */
export function parseVtt(text: string): VttCue[] {
  if (!text || typeof text !== "string") return [];
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const cues: VttCue[] = [];

  for (const block of blocks) {
    const lines = block.trim().split("\n");
    let tsIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("-->")) {
        tsIndex = i;
        break;
      }
    }
    if (tsIndex === -1) continue;

    const arrowParts = lines[tsIndex].split("-->");
    if (arrowParts.length < 2) continue;

    const startMs = parseVttTimestamp(arrowParts[0]);
    const endToken = arrowParts[1].trim().split(/\s+/)[0] ?? "";
    const endMs = parseVttTimestamp(endToken);
    if (startMs === null || endMs === null || endMs < startMs) continue;

    const body = lines
      .slice(tsIndex + 1)
      .join("\n")
      .trim();
    if (!body) continue;

    let speaker = "";
    let cleanText = body;
    const voiceMatch = /^<v(?:\.[^>\s]+)*\s+([^>]+)>([\s\S]*)$/i.exec(body);
    if (voiceMatch) {
      speaker = voiceMatch[1].trim();
      cleanText = voiceMatch[2].replace(/<\/v>/gi, "").trim();
    }

    cues.push({ startMs, endMs, speaker, text: cleanText });
  }

  return cues;
}

/**
 * Find the index of the cue active at `ms`, or -1 when outside any cue interval.
 * Uses half-open `[startMs, endMs)` intervals for adjacent cues (inclusive `endMs` on final cue).
 */
export function findActiveCueIndex(
  cues: readonly VttCue[],
  ms: number
): number {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const isLast = i === cues.length - 1;
    if (ms >= cue.startMs && (isLast ? ms <= cue.endMs : ms < cue.endMs)) {
      return i;
    }
  }
  return -1;
}

/** Find the cue active at `ms`, or null when outside any cue interval. */
export function findActiveCue(
  cues: readonly VttCue[],
  ms: number
): VttCue | null {
  const idx = findActiveCueIndex(cues, ms);
  return idx >= 0 ? cues[idx] : null;
}

/**
 * Map a playback position from one language timeline to another by preserving
 * the active `slide_id` and proportional offset within that slide's cue.
 */
export function mapTimelinePosition(
  fromTimeline: readonly TimelineCue[],
  toTimeline: readonly TimelineCue[],
  currentMs: number,
  fallbackSlideId: string | null = null
): { slideId: string | null; targetMs: number } {
  let activeSlideId = fallbackSlideId;
  let ratio = 0;

  const fromCue = fromTimeline.find(
    t => currentMs >= t.start_ms && currentMs < t.end_ms
  );
  if (fromCue) {
    activeSlideId = fromCue.slide_id;
    const span = Math.max(1, fromCue.end_ms - fromCue.start_ms);
    ratio = Math.max(0, Math.min(1, (currentMs - fromCue.start_ms) / span));
  } else if (
    fromTimeline.length > 0 &&
    currentMs >= fromTimeline[fromTimeline.length - 1].end_ms
  ) {
    activeSlideId = fromTimeline[fromTimeline.length - 1].slide_id;
    ratio = 1;
  }

  if (activeSlideId) {
    const toCue = toTimeline.find(t => t.slide_id === activeSlideId);
    if (toCue) {
      const span = Math.max(0, toCue.end_ms - toCue.start_ms);
      return {
        slideId: activeSlideId,
        targetMs: Math.round(toCue.start_ms + ratio * span),
      };
    }
  }

  return { slideId: activeSlideId, targetMs: 0 };
}

/**
 * Default subtitle visibility:
 * - explicit user preference ("on"/"off") wins;
 * - otherwise OFF when post locale matches active audio language,
 *   and auto-ON when post locale differs from available audio language.
 */
export function shouldAutoEnableSubtitles(
  postLang: string,
  audioLang: string,
  storedPref: string | null
): boolean {
  if (storedPref === "on") return true;
  if (storedPref === "off") return false;
  return postLang.trim().toLowerCase() !== audioLang.trim().toLowerCase();
}
