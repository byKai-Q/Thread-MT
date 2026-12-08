import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { UpdateApplyResult, UpdateCheckResult } from "../shared/types.js";
import { restartOverlayProcess, stopOverlayProcess } from "./overlay.js";

const GITHUB_OWNER = "byKai-Q";
const GITHUB_REPO = "Thread-MT";
const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const FALLBACK_VERSION = "1.3.3";

function resolvePluginRootDir(): string {
  const fromAppHtml = process.env.THREAD_MT_APP_HTML?.trim();
  if (fromAppHtml && !fromAppHtml.includes("${")) {
    const candidate = path.resolve(path.dirname(fromAppHtml), "..");
    if (fs.existsSync(path.join(candidate, "plugin.json"))) {
      return candidate;
    }
  }
  const parentOfDist = path.resolve(__dirname, "..");
  if (fs.existsSync(path.join(parentOfDist, "plugin.json"))) {
    return parentOfDist;
  }
  return path.join(os.homedir(), ".gemini", "config", "plugins", "thread-mt");
}

export function getCurrentVersion(): string {
  try {
    const manifestPath = path.join(resolvePluginRootDir(), "plugin.json");
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { version?: string };
      if (parsed.version && parsed.version.trim()) {
        return parsed.version.trim().replace(/^v/i, "");
      }
    }
  } catch {
    // ignore
  }
  return FALLBACK_VERSION;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        "User-Agent": `Thread-MT/${getCurrentVersion()}`,
        Accept: "application/vnd.github+json",
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = getCurrentVersion();
  const checkedAt = new Date().toISOString();

  try {
    // 1. Try GitHub Releases API first (gives release notes & published date)
    let latestVersion = "";
    let releaseUrl = `${REPO_URL}/releases`;
    let releaseNotes = "";
    let publishedAt: string | undefined;

    try {
      const relRes = await fetchWithTimeout(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
        8000,
      );
      if (relRes.ok) {
        const rel = (await relRes.json()) as {
          tag_name?: string;
          html_url?: string;
          body?: string;
          published_at?: string;
        };
        if (rel.tag_name) {
          latestVersion = rel.tag_name.replace(/^v/i, "").trim();
          releaseUrl = rel.html_url || releaseUrl;
          releaseNotes = (rel.body || "").trim().slice(0, 600);
          publishedAt = rel.published_at;
        }
      }
    } catch {
      // Fallback below
    }

    // 2. Fallback to raw plugin.json on main branch (always works even without formal Release)
    if (!latestVersion) {
      const rawRes = await fetchWithTimeout(
        `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/plugin.json?t=${Date.now()}`,
        10000,
      );
      if (!rawRes.ok) {
        throw new Error(`GitHub returned HTTP ${rawRes.status}`);
      }
      const manifest = (await rawRes.json()) as { version?: string; description?: string };
      latestVersion = (manifest.version || "").replace(/^v/i, "").trim();
      releaseUrl = `${REPO_URL}/commits/main`;
      if (!latestVersion) {
        throw new Error("Could not parse remote version from plugin.json");
      }
    }

    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    return {
      ok: true,
      currentVersion,
      latestVersion,
      hasUpdate,
      repoUrl: REPO_URL,
      releaseUrl,
      releaseNotes: releaseNotes || undefined,
      publishedAt,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      repoUrl: REPO_URL,
      releaseUrl: REPO_URL,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const BUNDLE_FILES = [
  "plugin.json",
  "mcp_config.json",
  "README.md",
  "assets/logo.svg",
  "dist/app.html",
  "dist/server.cjs",
  "dist/thread-mt-overlay.exe",
];

function writeFileSafely(dstPath: string, data: Buffer): void {
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  const tmpPath = `${dstPath}.download`;
  fs.writeFileSync(tmpPath, data);
  try {
    fs.renameSync(tmpPath, dstPath);
  } catch {
    // Handle Windows file lock on running .exe by rename-swap
    if (fs.existsSync(dstPath)) {
      const oldPath = `${dstPath}.old`;
      try {
        fs.rmSync(oldPath, { force: true });
      } catch {
        // ignore
      }
      fs.renameSync(dstPath, oldPath);
    }
    fs.renameSync(tmpPath, dstPath);
  }
}

export async function applyGitHubUpdate(ref = "main"): Promise<UpdateApplyResult> {
  const pluginDir = resolvePluginRootDir();
  const safeRef = /^[\w.\-/]+$/.test(ref) ? ref : "main";

  try {
    // Download all files into memory first so a network failure never leaves a half-updated plugin
    const downloaded: Array<{ rel: string; buf: Buffer }> = [];
    for (const rel of BUNDLE_FILES) {
      if (rel.endsWith(".exe") && process.platform !== "win32") continue;
      const url = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${safeRef}/${rel}`;
      const res = await fetchWithTimeout(url, 30000);
      if (!res.ok) {
        throw new Error(`Failed downloading ${rel} (HTTP ${res.status})`);
      }
      const arrBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      if (buf.length < 16) {
        throw new Error(`Downloaded file ${rel} appears empty or corrupt.`);
      }
      downloaded.push({ rel, buf });
    }

    // Stop running overlay before swapping .exe
    stopOverlayProcess();

    const updatedFiles: string[] = [];
    for (const item of downloaded) {
      const dst = path.join(pluginDir, item.rel);
      writeFileSafely(dst, item.buf);
      updatedFiles.push(item.rel);
    }

    // Restart overlay immediately with the fresh binary
    await restartOverlayProcess();

    const newVer = getCurrentVersion();
    return {
      ok: true,
      updatedVersion: newVer,
      updatedFiles,
      message: `Updated to v${newVer}. Reopen Thread-MT (or restart MCP server) to load the latest UI & backend.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
