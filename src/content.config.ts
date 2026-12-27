import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import config from "@/config";
import { isMediaRef, resolveMediaRef } from "@/utils/media";

export const BLOG_PATH = "src/content/posts";

const mediaRefSchema = z
  .string()
  .refine(isMediaRef)
  .transform(
    v => resolveMediaRef(v, { baseUrl: config.site.mediaBaseUrl }).url
  );

const ogBackgroundSchema = z.string().refine(v => {
  if (!isMediaRef(v)) return true;
  resolveMediaRef(v, { baseUrl: config.site.mediaBaseUrl });
  return true;
});

const releaseMetaSchema = z.object({
  name: z.string().optional(),
  version: z.string().optional(),
  install: z.string().optional(),
  highlights: z.array(z.string()).max(4).optional(),
});

const posts = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: `./${BLOG_PATH}` }),
  schema: ({ image }) =>
    z.object({
      author: z.string().default(config.site.author),
      pubDatetime: z.date().default(() => new Date()),
      modDatetime: z.date().optional().nullable(),
      title: z.string(),
      featured: z.boolean().optional(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).default(["others"]),
      ogImage: mediaRefSchema.or(image()).or(z.string()).optional(),
      ogStyle: z.enum(["default", "release"]).optional(),
      ogBackground: ogBackgroundSchema.optional(),
      ogBackgroundOpacity: z.number().min(0).max(1).optional(),
      release: releaseMetaSchema.optional(),
      description: z.string(),
      canonicalURL: z.string().optional(),
      sourceHash: z.string().optional(),
      hideEditPost: z.boolean().optional(),
      hideToc: z.boolean().optional(),
      // An empty value means "not set", so the site timezone applies.
      timezone: z
        .string()
        .optional()
        .transform(tz => tz || undefined),
    }),
});

const pages = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/pages" }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    ogImage: mediaRefSchema.or(z.string()).optional(),
    canonicalURL: z.string().optional(),
  }),
});

export const collections = { posts, pages };
