import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import satori, { type Font } from "satori";
import sharp from "sharp";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

let cachedFonts: Font[] | null = null;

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

async function renderSvgToPng(
  element: Parameters<typeof satori>[0]
): Promise<Buffer> {
  const fonts = await loadOgFonts();
  const svg = await satori(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    embedFont: true,
    fonts,
  });

  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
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
        background:
          "linear-gradient(135deg, #0d191b 0%, #112228 55%, #121c2a 100%)",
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
    return renderSvgToPng(renderReleaseOgElement(options));
  }
  const title = truncateText(options.title, 110);
  const description = options.description
    ? truncateText(options.description, 150)
    : "";
  const titleSize = getPostTitleFontSize(title);
  const visibleTags = (options.tags ?? []).slice(0, 3);
  const formattedDate = formatDate(options.pubDatetime);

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
                                color: "#a8b3c7",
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
                              background: "rgba(51, 224, 102, 0.14)",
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
  });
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
