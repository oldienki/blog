import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import type { AstroIntegration } from "astro";

const POSTS_DIR = resolve(process.cwd(), "src/content/posts");
const POST_EXTS = new Set([".md", ".mdx"]);
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const PUB_DATETIME_RE = /^\s*pubDatetime\s*:\s*\S+/m;
const TITLE_RE = /^\s*title\s*:\s*\S+/m;
const FILENAME_DATE_RE = /^(\d{2})(\d{2})(\d{2})-/;

function formatLocalIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absOff = Math.abs(offsetMin);
  const offH = pad(Math.floor(absOff / 60));
  const offM = pad(absOff % 60);
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offH}:${offM}`;
}

function inferPubDatetime(filename: string): string {
  const now = new Date();
  const match = FILENAME_DATE_RE.exec(filename);
  if (match) {
    const year = 2000 + Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(
      year,
      month - 1,
      day,
      now.getHours(),
      now.getMinutes(),
      now.getSeconds()
    );
    if (
      dt.getFullYear() === year &&
      dt.getMonth() === month - 1 &&
      dt.getDate() === day
    ) {
      return formatLocalIso(dt);
    }
  }
  return formatLocalIso(now);
}

function ensurePubDatetimeInFile(filePath: string): boolean {
  if (!POST_EXTS.has(extname(filePath).toLowerCase())) return false;
  if (!existsSync(filePath)) return false;

  const text = readFileSync(filePath, "utf-8");
  const match = FRONTMATTER_RE.exec(text);
  if (!match) return false;

  const fmBody = match[1];
  if (PUB_DATETIME_RE.test(fmBody) || !TITLE_RE.test(fmBody)) return false;

  const pubDt = inferPubDatetime(basename(filePath));
  const newline = match[0].includes("\r\n") ? "\r\n" : "\n";
  const fmLines = fmBody.split(/\r?\n/);

  let insertIdx = 0;
  for (let i = 0; i < fmLines.length; i++) {
    if (/^\s*title\s*:/.test(fmLines[i])) {
      insertIdx = i + 1;
      break;
    }
  }
  fmLines.splice(insertIdx, 0, `pubDatetime: ${pubDt}`);

  const newFm = `---${newline}${fmLines.join(newline)}${newline}---${newline}`;
  writeFileSync(filePath, newFm + text.slice(match[0].length), "utf-8");
  return true;
}

function scanPostsDir(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const updated: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      updated.push(...scanPostsDir(full));
    } else if (entry.isFile() && ensurePubDatetimeInFile(full)) {
      updated.push(full);
    }
  }
  return updated;
}

/**
 * Astro integration that automatically inserts `pubDatetime` into post
 * frontmatter when missing (on dev startup, file add/change, and build start).
 */
export function autoPubDatetime(): AstroIntegration {
  return {
    name: "auto-pub-datetime",
    hooks: {
      "astro:config:setup": ({ logger }) => {
        for (const file of scanPostsDir(POSTS_DIR)) {
          logger.info(`Inserted pubDatetime in ${file}`);
        }
      },
      "astro:server:setup": ({ server, logger }) => {
        const handleFile = (filePath: string) => {
          const resolved = resolve(filePath);
          if (!resolved.startsWith(POSTS_DIR)) return;
          if (ensurePubDatetimeInFile(resolved)) {
            logger.info(`Inserted pubDatetime in ${resolved}`);
          }
        };
        server.watcher.on("add", handleFile);
        server.watcher.on("change", handleFile);
      },
    },
  };
}
