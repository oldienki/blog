import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shouldShowPost } from "../src/utils/postVisibility.ts";

describe("postVisibility / shouldShowPost", () => {
  const now = new Date("2027-01-01T15:00:00-03:00");

  describe("Happy path", () => {
    it("shows drafts and scheduled posts in dev mode, and published posts in prod", () => {
      assert.equal(
        shouldShowPost(
          { draft: true, pubDatetime: "2027-01-01T17:00:00-03:00" },
          { isDev: true, defaultTimezone: "America/Santiago", now }
        ),
        true
      );
      assert.equal(
        shouldShowPost(
          { draft: false, pubDatetime: "2027-01-10T10:00:00-03:00" },
          { isDev: true, defaultTimezone: "America/Santiago", now }
        ),
        true
      );
      assert.equal(
        shouldShowPost(
          { draft: false, pubDatetime: "2026-12-25T18:00:00-03:00" },
          { isDev: false, defaultTimezone: "America/Santiago", now }
        ),
        true
      );
    });
  });

  describe("Edge cases", () => {
    it("includes same-day posts later in the day in prod (day-granular publishing)", () => {
      assert.equal(
        shouldShowPost(
          { draft: false, pubDatetime: "2027-01-01T23:59:00-03:00" },
          { isDev: false, defaultTimezone: "America/Santiago", now }
        ),
        true
      );
    });
  });

  describe("Negative cases", () => {
    it("excludes drafts (even backdated) and future-day posts in prod builds", () => {
      assert.equal(
        shouldShowPost(
          { draft: true, pubDatetime: "2025-01-01T10:00:00-03:00" },
          { isDev: false, defaultTimezone: "America/Santiago", now }
        ),
        false
      );
      assert.equal(
        shouldShowPost(
          { draft: false, pubDatetime: "2027-01-02T00:05:00-03:00" },
          { isDev: false, defaultTimezone: "America/Santiago", now }
        ),
        false
      );
    });
  });
});
