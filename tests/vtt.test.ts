import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findActiveCue,
  findActiveCueIndex,
  mapTimelinePosition,
  parseVtt,
  parseVttTimestamp,
  shouldAutoEnableSubtitles,
} from "../src/scripts/vtt.ts";

describe("WebVTT parser and timeline alignment helpers", () => {
  describe("Happy path", () => {
    it("parses standard HH:MM:SS.mmm and MM:SS.mmm cues with <v Speaker> tags", () => {
      const sample = [
        "WEBVTT",
        "",
        "00:00:00.000 --> 00:00:03.500",
        "<v Alex>Привет, разбираем шину UART.",
        "",
        "00:04.250 --> 00:09.750 align:middle",
        "<v Maya>¡Hola! Línea uno",
        "y línea dos.",
      ].join("\n");

      const cues = parseVtt(sample);
      assert.equal(cues.length, 2);
      assert.deepEqual(cues[0], {
        startMs: 0,
        endMs: 3500,
        speaker: "Alex",
        text: "Привет, разбираем шину UART.",
      });
      assert.deepEqual(cues[1], {
        startMs: 4250,
        endMs: 9750,
        speaker: "Maya",
        text: "¡Hola! Línea uno\ny línea dos.",
      });

      assert.equal(findActiveCue(cues, 1200)?.speaker, "Alex");
      assert.equal(findActiveCue(cues, 3800), null);
      assert.equal(findActiveCue(cues, 5000)?.speaker, "Maya");
      assert.equal(findActiveCueIndex(cues, 9750), 1);
      assert.equal(findActiveCueIndex(cues, 9999), -1);

      // Adjacent boundary: exact endMs of cue 0 == startMs of cue 1 selects cue 1
      const adjacent = parseVtt(
        "WEBVTT\n\n00:00.000 --> 00:02.000\n<v Alex>One\n\n00:02.000 --> 00:04.000\n<v Maya>Two\n\n00:04.000 --> 00:06.000\n<v Sam>Three\n"
      );
      assert.equal(findActiveCueIndex(adjacent, 2000), 1);
      assert.equal(findActiveCue(adjacent, 4000)?.speaker, "Sam");
      assert.equal(findActiveCue(adjacent, 6000)?.speaker, "Sam");
    });

    it("maps mid-playback language switch by active slide_id and proportional offset", () => {
      const ruTimeline = [
        { start_ms: 0, end_ms: 4000, slide_id: "title" },
        { start_ms: 4000, end_ms: 14000, slide_id: "flow.md#1" },
      ];
      const enTimeline = [
        { start_ms: 0, end_ms: 3000, slide_id: "title" },
        { start_ms: 3000, end_ms: 11000, slide_id: "flow.md#1" },
      ];

      // Halfway through RU slide 2 (9000ms = 50% of 4000..14000) -> 50% of EN 3000..11000 = 7000ms
      const mapped = mapTimelinePosition(ruTimeline, enTimeline, 9000);
      assert.deepEqual(mapped, { slideId: "flow.md#1", targetMs: 7000 });
    });
  });

  describe("Edge cases", () => {
    it("handles BOM, CRLF, comma milliseconds, and auto-subtitle defaults", () => {
      const vtt = "\uFEFFWEBVTT\r\n\r\n1\r\n00:01,5 --> 00:03,25\r\nPlain cue\r\n";
      const cues = parseVtt(vtt);
      assert.equal(cues.length, 1);
      assert.equal(cues[0].startMs, 1500);
      assert.equal(cues[0].endMs, 3250);
      assert.equal(cues[0].speaker, "");
      assert.equal(cues[0].text, "Plain cue");

      // Default OFF when post locale == audio lang; auto-ON when mismatched; explicit pref wins
      assert.equal(shouldAutoEnableSubtitles("ru", "ru", null), false);
      assert.equal(shouldAutoEnableSubtitles("es", "ru", null), true);
      assert.equal(shouldAutoEnableSubtitles("ru", "ru", "on"), true);
      assert.equal(shouldAutoEnableSubtitles("es", "ru", "off"), false);
    });
  });

  describe("Negative cases", () => {
    it("ignores malformed timestamps and reversed cue intervals safely", () => {
      assert.equal(parseVttTimestamp("not-a-time"), null);
      assert.equal(parseVttTimestamp("1:2:3:4"), null);
      assert.equal(parseVttTimestamp(""), null);

      const broken = [
        "WEBVTT",
        "",
        "bad --> timestamps",
        "Ignored",
        "",
        "00:00:10.000 --> 00:00:05.000",
        "Reversed interval ignored",
        "",
        "00:00:01.000 --> 00:00:02.000",
        "Valid cue",
      ].join("\n");

      const cues = parseVtt(broken);
      assert.equal(cues.length, 1);
      assert.equal(cues[0].text, "Valid cue");
    });
  });
});
