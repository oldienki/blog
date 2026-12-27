import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import satori, { type Font } from "satori";
import sharp from "sharp";
import config from "@/config";
import { MEDIA_SCHEME, resolveMediaRef } from "@/utils/media";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const DEFAULT_BG_OPACITY = 0.5;

let cachedFonts: Font[] | null = null;
const cachedBgBuffers = new Map<string, Promise<Buffer>>();

async function loadOgFonts(): Promise<Font[]> {
  if (cachedFonts) return cachedFonts;

  const fontsDir = resolve(process.cwd(), "src/assets/fonts");
  const [sansRegular, sansBold, monoRegular, monoBold] = await Promise.all([
    readFile(resolve(fontsDir, "NotoSans-Regular.ttf")),
    readFile(resolve(fontsDir, "NotoSans-Bold.ttf")),
    readFile(resolve(fontsDir, "NotoSansMono-Regular.ttf")),
    readFile(resolve(fontsDir, "NotoSansMono-Bold.ttf")),
  ]);

  cachedFonts = [
    {
      name: "Noto Sans",
      data: sansRegular,
      weight: 400,
      style: "normal",
    },
    {
      name: "Noto Sans",
      data: sansBold,
      weight: 700,
      style: "normal",
    },
    {
      name: "Noto Sans Mono",
      data: monoRegular,
      weight: 400,
      style: "normal",
    },
    {
      name: "Noto Sans Mono",
      data: monoBold,
      weight: 700,
      style: "normal",
    },
  ];

  return cachedFonts;
}

function truncateText(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

function getPostTitleFontSize(title: string): number {
  const len = title.length;
  if (len <= 32) return 60;
  if (len <= 52) return 52;
  if (len <= 76) return 44;
  return 38;
}

function formatDate(date?: Date): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch OG background image "${url}": HTTP ${response.status}`
    );
  }
  return Buffer.from(await response.arrayBuffer());
}

async function loadBackgroundImage(src: string): Promise<Buffer> {
  const key = src.trim();
  const existing = cachedBgBuffers.get(key);
  if (existing) return existing;

  const promise = (async () => {
    if (key.startsWith(MEDIA_SCHEME)) {
      const entry = resolveMediaRef(key, {
        baseUrl: config.site.mediaBaseUrl,
      });
      if (entry.source) {
        const mediaSrcDir = resolve(process.cwd(), "media/src");
        const localSource = resolve(mediaSrcDir, entry.source);
        if (
          localSource.startsWith(`${mediaSrcDir}${sep}`) &&
          existsSync(localSource)
        ) {
          return readFile(localSource);
        }
      }
      return fetchBuffer(entry.url);
    }

    if (/^https?:\/\//i.test(key)) {
      return fetchBuffer(key);
    }

    const publicDir = resolve(process.cwd(), "public");
    const relPath = key.replace(/^\/+/, "");
    const publicCandidate = resolve(publicDir, relPath);
    if (
      publicCandidate.startsWith(`${publicDir}${sep}`) &&
      existsSync(publicCandidate)
    ) {
      return readFile(publicCandidate);
    }

    const rootDir = resolve(process.cwd());
    const rootCandidate = resolve(rootDir, relPath);
    if (
      rootCandidate.startsWith(`${rootDir}${sep}`) &&
      existsSync(rootCandidate)
    ) {
      return readFile(rootCandidate);
    }

    throw new Error(`OG background image not found: "${key}"`);
  })();

  cachedBgBuffers.set(key, promise);
  return promise;
}

async function renderSvgToPng(
  element: Parameters<typeof satori>[0],
  backgroundOptions?: {
    src?: string;
    opacity?: number;
    baseColor?: { r: number; g: number; b: number };
  }
): Promise<Buffer> {
  const fonts = await loadOgFonts();
  const svg = await satori(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    embedFont: true,
    fonts,
  });

  if (!backgroundOptions?.src) {
    return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  }

  const rawBg = await loadBackgroundImage(backgroundOptions.src);
  const opacity = Math.max(
    0,
    Math.min(1, backgroundOptions.opacity ?? DEFAULT_BG_OPACITY)
  );
  const { data, info } = await sharp(rawBg)
    .rotate()
    .resize(OG_WIDTH, OG_HEIGHT, { fit: "cover", position: "attention" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 3; i < data.length; i += 4) {
    data[i] = Math.round(data[i] * opacity);
  }

  const base = backgroundOptions.baseColor ?? { r: 21, g: 26, b: 38 };

  return sharp({
    create: {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      channels: 4,
      background: { ...base, alpha: 1 },
    },
  })
    .composite([
      {
        input: data,
        raw: {
          width: info.width,
          height: info.height,
          channels: 4,
        },
      },
      {
        input: Buffer.from(svg),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export type OgCardStyle = "default" | "release";

export interface ReleaseOgMeta {
  name?: string;
  version?: string;
  install?: string;
  highlights?: string[];
}

export interface PostOgOptions {
  title: string;
  description?: string;
  author: string;
  tags?: string[];
  pubDatetime?: Date;
  siteTitle: string;
  hostname: string;
  ogStyle?: OgCardStyle;
  ogBackground?: string;
  ogBackgroundOpacity?: number;
  release?: ReleaseOgMeta;
}

const RELEASE_TAGS = new Set([
  "release",
  "releases",
  "релиз",
  "релизы",
  "lanzamiento",
  "lanzamientos",
]);

export function resolveOgCardStyle(
  options: Pick<PostOgOptions, "ogStyle" | "release" | "tags">
): OgCardStyle {
  if (options.ogStyle) return options.ogStyle;
  if (options.release) return "release";
  if (options.tags?.some(tag => RELEASE_TAGS.has(tag.trim().toLowerCase()))) {
    return "release";
  }
  return "default";
}

function renderReleaseOgElement(
  options: PostOgOptions
): Parameters<typeof satori>[0] {
  const heading = truncateText(options.release?.name ?? options.title, 72);
  const version = options.release?.version?.trim();
  const description = options.description
    ? truncateText(options.description, 130)
    : "";
  const highlights = (options.release?.highlights ?? [])
    .slice(0, 3)
    .map(item => truncateText(item, 74));
  const installCmd = options.release?.install
    ? truncateText(options.release.install, 68)
    : "";
  const visibleTags = (options.tags ?? [])
    .filter(tag => !RELEASE_TAGS.has(tag.trim().toLowerCase()))
    .slice(0, 3);
  const formattedDate = formatDate(options.pubDatetime);

  const headingSize =
    heading.length <= 24 ? 58 : heading.length <= 42 ? 48 : 40;

  return {
    key: null,
    type: "div",
    props: {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: options.ogBackground
          ? "linear-gradient(135deg, rgba(13, 25, 27, 0.55) 0%, rgba(17, 34, 40, 0.3) 55%, rgba(18, 28, 42, 0.55) 100%)"
          : "linear-gradient(135deg, #0d191b 0%, #112228 55%, #121c2a 100%)",
        color: "#e6f4f1",
        fontFamily: "Noto Sans",
        position: "relative",
      },
      children: [
        // Top emerald-to-cyan accent bar
        {
          type: "div",
          props: {
            style: {
              width: "100%",
              height: "8px",
              background: "linear-gradient(90deg, #10b981 0%, #06b6d4 100%)",
              display: "flex",
            },
          },
        },
        // Main card container
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              flex: 1,
              padding: "42px 60px 40px",
            },
            children: [
              // Top header: RELEASE badge + brand + date
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "18px",
                        },
                        children: [
                          {
                            type: "div",
                            props: {
                              style: {
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                fontFamily: "Noto Sans Mono",
                                fontSize: 20,
                                fontWeight: 700,
                                color: "#34d399",
                                background: "rgba(16, 185, 129, 0.14)",
                                border: "1px solid rgba(16, 185, 129, 0.55)",
                                borderRadius: "999px",
                                padding: "6px 18px",
                                letterSpacing: "0.08em",
                              },
                              children: [
                                {
                                  type: "div",
                                  props: {
                                    style: {
                                      width: "10px",
                                      height: "10px",
                                      borderRadius: "999px",
                                      background: "#34d399",
                                      display: "flex",
                                    },
                                  },
                                },
                                {
                                  type: "span",
                                  props: { children: "RELEASE" },
                                },
                              ],
                            },
                          },
                          {
                            type: "div",
                            props: {
                              style: {
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                fontFamily: "Noto Sans Mono",
                                fontSize: 24,
                                fontWeight: 700,
                              },
                              children: [
                                {
                                  type: "span",
                                  props: {
                                    style: { color: "#33e066" },
                                    children: ">_",
                                  },
                                },
                                {
                                  type: "span",
                                  props: {
                                    style: { color: "#cbd5e1" },
                                    children: options.siteTitle,
                                  },
                                },
                              ],
                            },
                          },
                        ],
                      },
                    },
                    ...(formattedDate
                      ? [
                          {
                            type: "span",
                            props: {
                              style: {
                                fontFamily: "Noto Sans Mono",
                                fontSize: 22,
                                color: "#8ba6ad",
                              },
                              children: formattedDate,
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },

              // Middle: Package name + version pill + description + optional highlights / install bar
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    gap: "18px",
                    marginTop: "12px",
                    marginBottom: "12px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "18px",
                        },
                        children: [
                          {
                            type: "span",
                            props: {
                              style: {
                                fontSize: headingSize,
                                fontWeight: 700,
                                lineHeight: 1.15,
                                color: "#f8fafc",
                                letterSpacing: "-0.015em",
                              },
                              children: heading,
                            },
                          },
                          ...(version
                            ? [
                                {
                                  type: "span",
                                  props: {
                                    style: {
                                      fontFamily: "Noto Sans Mono",
                                      fontSize: 28,
                                      fontWeight: 700,
                                      color: "#0b191c",
                                      background: "#34d399",
                                      borderRadius: "8px",
                                      padding: "6px 18px",
                                    },
                                    children: version,
                                  },
                                },
                              ]
                            : []),
                        ],
                      },
                    },
                    ...(description
                      ? [
                          {
                            type: "div",
                            props: {
                              style: {
                                fontSize: 24,
                                fontWeight: 400,
                                lineHeight: 1.38,
                                color: "#a7c4c9",
                              },
                              children: description,
                            },
                          },
                        ]
                      : []),
                    ...(highlights.length > 0
                      ? [
                          {
                            type: "div",
                            props: {
                              style: {
                                display: "flex",
                                flexDirection: "column",
                                gap: "8px",
                                background: "rgba(9, 17, 22, 0.55)",
                                border: "1px solid #1f3c44",
                                borderRadius: "10px",
                                padding: "16px 22px",
                              },
                              children: highlights.map(item => ({
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "12px",
                                    fontSize: 21,
                                    color: "#e2f1f3",
                                  },
                                  children: [
                                    {
                                      type: "span",
                                      props: {
                                        style: {
                                          fontFamily: "Noto Sans Mono",
                                          fontWeight: 700,
                                          color: "#34d399",
                                        },
                                        children: "+",
                                      },
                                    },
                                    {
                                      type: "span",
                                      props: { children: item },
                                    },
                                  ],
                                },
                              })),
                            },
                          },
                        ]
                      : []),
                    ...(installCmd
                      ? [
                          {
                            type: "div",
                            props: {
                              style: {
                                display: "flex",
                                alignItems: "center",
                                gap: "12px",
                                fontFamily: "Noto Sans Mono",
                                fontSize: 21,
                                background: "#091217",
                                border: "1px solid #1f3c44",
                                borderRadius: "8px",
                                padding: "12px 20px",
                                color: "#e2f1f3",
                              },
                              children: [
                                {
                                  type: "span",
                                  props: {
                                    style: {
                                      color: "#34d399",
                                      fontWeight: 700,
                                    },
                                    children: "$",
                                  },
                                },
                                {
                                  type: "span",
                                  props: {
                                    style: { color: "#67e8f9" },
                                    children: installCmd,
                                  },
                                },
                              ],
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },

              // Bottom bar: Tags + Author/Domain
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    paddingTop: "20px",
                    borderTop: "2px solid #1f3c44",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                        },
                        children: visibleTags.map(tag => ({
                          type: "span",
                          props: {
                            style: {
                              fontFamily: "Noto Sans Mono",
                              fontSize: 19,
                              color: "#7dd3fc",
                              background: "rgba(6, 182, 212, 0.12)",
                              border: "1px solid rgba(6, 182, 212, 0.4)",
                              borderRadius: "6px",
                              padding: "5px 13px",
                            },
                            children: `#${tag}`,
                          },
                        })),
                      },
                    },
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          fontFamily: "Noto Sans Mono",
                          fontSize: 22,
                          color: "#cbd5e1",
                        },
                        children: [
                          {
                            type: "span",
                            props: {
                              style: { fontWeight: 700, color: "#f8fafc" },
                              children: options.author,
                            },
                          },
                          {
                            type: "span",
                            props: {
                              style: { color: "#64748b" },
                              children: "·",
                            },
                          },
                          {
                            type: "span",
                            props: {
                              style: { color: "#34d399", fontWeight: 700 },
                              children: options.hostname,
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };
}

export async function renderPostOgImage(
  options: PostOgOptions
): Promise<Buffer> {
  if (resolveOgCardStyle(options) === "release") {
    return renderSvgToPng(renderReleaseOgElement(options), {
      src: options.ogBackground,
      opacity: options.ogBackgroundOpacity,
      baseColor: { r: 13, g: 25, b: 27 },
    });
  }
  const title = truncateText(options.title, 110);
  const description = options.description
    ? truncateText(options.description, 150)
    : "";
  const titleSize = getPostTitleFontSize(title);
  const visibleTags = (options.tags ?? []).slice(0, 3);
  const formattedDate = formatDate(options.pubDatetime);
  const hasBg = Boolean(options.ogBackground);

  return renderSvgToPng(
    {
      key: null,
      type: "div",
      props: {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: hasBg
            ? "linear-gradient(135deg, rgba(15, 20, 30, 0.55) 0%, rgba(21, 26, 38, 0.28) 55%, rgba(15, 20, 30, 0.58) 100%)"
            : "linear-gradient(135deg, #151a26 0%, #212737 60%, #1a2130 100%)",
          color: "#eaedf3",
          fontFamily: "Noto Sans",
          position: "relative",
        },
        children: [
          // Top accent bar
          {
            type: "div",
            props: {
              style: {
                width: "100%",
                height: "8px",
                background: "linear-gradient(90deg, #33e066 0%, #6ef094 100%)",
                display: "flex",
              },
            },
          },
          // Main card container
          {
            type: "div",
            props: {
              style: {
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                flex: 1,
                padding: "48px 64px 44px",
              },
              children: [
                // Top header: brand + date
                {
                  type: "div",
                  props: {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                    },
                    children: [
                      {
                        type: "div",
                        props: {
                          style: {
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            fontFamily: "Noto Sans Mono",
                            fontSize: 28,
                            fontWeight: 700,
                          },
                          children: [
                            {
                              type: "span",
                              props: {
                                style: { color: "#33e066" },
                                children: ">_",
                              },
                            },
                            {
                              type: "span",
                              props: {
                                style: { color: "#f3f5f9" },
                                children: options.siteTitle,
                              },
                            },
                          ],
                        },
                      },
                      ...(formattedDate
                        ? [
                            {
                              type: "span",
                              props: {
                                style: {
                                  fontFamily: "Noto Sans Mono",
                                  fontSize: 22,
                                  color: "#94a3b8",
                                },
                                children: formattedDate,
                              },
                            },
                          ]
                        : []),
                    ],
                  },
                },

                // Middle: Title + Description
                {
                  type: "div",
                  props: {
                    style: {
                      display: "flex",
                      flexDirection: "column",
                      gap: "22px",
                      marginTop: "16px",
                      marginBottom: "16px",
                    },
                    children: [
                      {
                        type: "div",
                        props: {
                          style: {
                            fontSize: titleSize,
                            fontWeight: 700,
                            lineHeight: 1.18,
                            color: "#f8fafc",
                            letterSpacing: "-0.015em",
                          },
                          children: title,
                        },
                      },
                      ...(description
                        ? [
                            {
                              type: "div",
                              props: {
                                style: {
                                  fontSize: 26,
                                  fontWeight: 400,
                                  lineHeight: 1.42,
                                  color: hasBg ? "#d8e0ed" : "#a8b3c7",
                                },
                                children: description,
                              },
                            },
                          ]
                        : []),
                    ],
                  },
                },

                // Bottom bar: Tags + Author/Domain
                {
                  type: "div",
                  props: {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                      paddingTop: "24px",
                      borderTop: "2px solid #343f60",
                    },
                    children: [
                      {
                        type: "div",
                        props: {
                          style: {
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                          },
                          children: visibleTags.map(tag => ({
                            type: "span",
                            props: {
                              style: {
                                fontFamily: "Noto Sans Mono",
                                fontSize: 20,
                                color: "#86efac",
                                background: hasBg
                                  ? "rgba(15, 25, 24, 0.7)"
                                  : "rgba(51, 224, 102, 0.14)",
                                border: "1px solid rgba(51, 224, 102, 0.45)",
                                borderRadius: "6px",
                                padding: "6px 14px",
                              },
                              children: `#${tag}`,
                            },
                          })),
                        },
                      },
                      {
                        type: "div",
                        props: {
                          style: {
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            fontFamily: "Noto Sans Mono",
                            fontSize: 22,
                            color: "#cbd5e1",
                          },
                          children: [
                            {
                              type: "span",
                              props: {
                                style: { fontWeight: 700, color: "#f8fafc" },
                                children: options.author,
                              },
                            },
                            {
                              type: "span",
                              props: {
                                style: { color: "#64748b" },
                                children: "·",
                              },
                            },
                            {
                              type: "span",
                              props: {
                                style: { color: "#33e066", fontWeight: 700 },
                                children: options.hostname,
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      src: options.ogBackground,
      opacity: options.ogBackgroundOpacity,
    }
  );
}

export interface SiteOgOptions {
  siteTitle: string;
  description: string;
  subtitle?: string;
  author: string;
  hostname: string;
}

export async function renderSiteOgImage(
  options: SiteOgOptions
): Promise<Buffer> {
  return renderSvgToPng({
    key: null,
    type: "div",
    props: {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background:
          "linear-gradient(135deg, #151a26 0%, #212737 60%, #1a2130 100%)",
        color: "#eaedf3",
        fontFamily: "Noto Sans",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              width: "100%",
              height: "8px",
              background: "linear-gradient(90deg, #33e066 0%, #6ef094 100%)",
              display: "flex",
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              flex: 1,
              padding: "64px 72px 52px",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    gap: "28px",
                    marginTop: "24px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "20px",
                          fontFamily: "Noto Sans Mono",
                          fontSize: 74,
                          fontWeight: 700,
                        },
                        children: [
                          {
                            type: "span",
                            props: {
                              style: { color: "#33e066" },
                              children: ">_",
                            },
                          },
                          {
                            type: "span",
                            props: {
                              style: { color: "#f8fafc" },
                              children: options.siteTitle,
                            },
                          },
                        ],
                      },
                    },
                    {
                      type: "div",
                      props: {
                        style: {
                          fontSize: 34,
                          fontWeight: 400,
                          lineHeight: 1.38,
                          color: "#cbd5e1",
                        },
                        children: truncateText(options.description, 140),
                      },
                    },
                    ...(options.subtitle
                      ? [
                          {
                            type: "div",
                            props: {
                              style: {
                                fontSize: 24,
                                fontWeight: 400,
                                lineHeight: 1.45,
                                color: "#8895ad",
                              },
                              children: truncateText(options.subtitle, 140),
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    paddingTop: "24px",
                    borderTop: "2px solid #343f60",
                    fontFamily: "Noto Sans Mono",
                    fontSize: 24,
                  },
                  children: [
                    {
                      type: "span",
                      props: {
                        style: { color: "#cbd5e1", fontWeight: 700 },
                        children: options.author,
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: { color: "#33e066", fontWeight: 700 },
                        children: options.hostname,
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  });
}
