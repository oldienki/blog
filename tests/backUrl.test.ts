import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveBackUrl } from "../src/utils/backUrl.ts";

const SUPPORTED_LOCALES = ["en", "ru", "es"] as const;

describe("resolveBackUrl", () => {
  describe("Happy path", () => {
    it("preserves same-locale URLs verbatim including pagination, tags, query, and hash", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/ru/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/ru/posts/2/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/posts/2/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/ru/tags/openwrt/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/tags/openwrt/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/ru/search/?q=uart#results",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/search/?q=uart#results"
      );
    });

    it("rewrites safe cross-locale sections to the active locale", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/posts/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/posts/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/archives/",
          activeLocale: "es",
          defaultBackUrl: "/es/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/es/archives/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/about/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/about/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/tags/",
          activeLocale: "es",
          defaultBackUrl: "/es/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/es/tags/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/search/?q=flint2",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/search/?q=flint2"
      );
    });

    it("respects a custom Astro BASE_URL prefix for same-locale and cross-locale paths", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/blog/ru/posts/2/",
          activeLocale: "ru",
          defaultBackUrl: "/blog/ru/",
          supportedLocales: SUPPORTED_LOCALES,
          baseUrl: "/blog/",
        }),
        "/blog/ru/posts/2/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/blog/en/archives/",
          activeLocale: "ru",
          defaultBackUrl: "/blog/ru/",
          supportedLocales: SUPPORTED_LOCALES,
          baseUrl: "/blog",
        }),
        "/blog/ru/archives/"
      );
    });
  });

  describe("Edge cases", () => {
    it("falls back safely for cross-locale translated tag slugs and paginated post subpages", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/tags/architecture/",
          activeLocale: "es",
          defaultBackUrl: "/es/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/es/tags/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/es/tags/arquitectura/2/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/tags/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/posts/2/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/posts/"
      );
    });

    it("handles missing trailing slashes, empty values, and dot-segment normalization", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/posts",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/posts/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/posts/../archives/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/archives/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: null,
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
    });
  });

  describe("Negative cases", () => {
    it("rejects external, protocol-relative, backslash, and javascript URLs", () => {
      for (const bad of [
        "https://evil.example/ru/",
        "//evil.example/ru/",
        "/\\evil.example/ru/",
        "javascript:alert(1)",
        "ru/posts/",
      ]) {
        assert.equal(
          resolveBackUrl({
            storedBackUrl: bad,
            activeLocale: "ru",
            defaultBackUrl: "/ru/",
            supportedLocales: SUPPORTED_LOCALES,
          }),
          "/ru/",
          `expected fallback for ${bad}`
        );
      }
    });

    it("falls back for unsupported locales, unlocalized root, base mismatch, unknown routes, and invalid activeLocale", () => {
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/fr/posts/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/other/en/posts/",
          activeLocale: "ru",
          defaultBackUrl: "/blog/ru/",
          supportedLocales: SUPPORTED_LOCALES,
          baseUrl: "/blog/",
        }),
        "/blog/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/unknown-page/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/archives/extra/",
          activeLocale: "ru",
          defaultBackUrl: "/ru/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/ru/"
      );
      assert.equal(
        resolveBackUrl({
          storedBackUrl: "/en/posts/",
          activeLocale: "de",
          defaultBackUrl: "/en/",
          supportedLocales: SUPPORTED_LOCALES,
        }),
        "/en/"
      );
    });
  });
});
