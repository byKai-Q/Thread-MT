import { type ChildProcess, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { OverlayRuntimeStatus, ThreadMtConfig } from "../shared/types.js";
import { loadConfig } from "./storage.js";
import { findBestMatchingThought, resolveEffectiveTargetLang } from "./transcripts.js";
import { translateThoughtText } from "./translators.js";

const BRIDGE_TOKEN = crypto.randomBytes(24).toString("hex");

let httpServer: http.Server | null = null;
let bridgePort: number | undefined;
let overlayProc: ChildProcess | null = null;

let lastHeartbeatAt: string | undefined;
let antigravityWindowFound = false;
let detectedThoughtCount = 0;
let lastError: string | undefined;

export function resolveOverlayBinaryPath(): string | null {
  if (process.platform !== "win32") return null;
  const envPath = process.env.THREAD_MT_OVERLAY_EXE?.trim();
  const candidates = [
    envPath && !envPath.includes("${") ? envPath : "",
    path.resolve(__dirname, "thread-mt-overlay.exe"),
    path.resolve(__dirname, "..", "dist", "thread-mt-overlay.exe"),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload, "utf8"),
  });
  res.end(payload);
}

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export async function ensureBridgeServer(): Promise<number> {
  if (httpServer && bridgePort) return bridgePort;

  httpServer = http.createServer(async (req, res) => {
    const auth = req.headers["x-thread-mt-token"];
    if (auth !== BRIDGE_TOKEN) {
      sendJson(res, 401, { ok: false, error: "Unauthorized" });
      return;
    }

    const urlPath = (req.url || "").split("?")[0];

    try {
      if (req.method === "GET" && urlPath === "/api/config") {
        const cfg = loadConfig();
        sendJson(res, 200, {
          ok: true,
          overlay: cfg.overlay,
          provider: cfg.provider,
          targetLang: resolveEffectiveTargetLang(cfg),
          defaultDisplayAfterTranslate: cfg.defaultDisplayAfterTranslate,
          uiLang: cfg.uiLang,
        });
        return;
      }

      if (req.method === "POST" && urlPath === "/api/heartbeat") {
        const body = await readJsonBody<{
          windowFound?: boolean;
          thoughtCount?: number;
          error?: string;
        }>(req);
        lastHeartbeatAt = new Date().toISOString();
        antigravityWindowFound = Boolean(body.windowFound);
        detectedThoughtCount = typeof body.thoughtCount === "number" ? body.thoughtCount : 0;
        if (body.error) {
          lastError = body.error;
        } else {
          lastError = undefined;
        }
        const cfg = loadConfig();
        sendJson(res, 200, {
          ok: true,
          enabled: cfg.overlay.enabled,
          placement: cfg.overlay.placement,
          defaultDisplayAfterTranslate: cfg.defaultDisplayAfterTranslate,
          targetLang: resolveEffectiveTargetLang(cfg),
          uiLang: cfg.uiLang,
        });
        return;
      }

      if (req.method === "POST" && urlPath === "/api/translate-snippet") {
        const body = await readJsonBody<{
          snippet?: string;
          forceRefresh?: boolean;
        }>(req);
        const snippet = (body.snippet || "").trim();
        if (!snippet) {
          sendJson(res, 400, { ok: false, error: "Empty thought snippet" });
          return;
        }

        const cfg = loadConfig();
        const matched = findBestMatchingThought(snippet, cfg);
        const record = await translateThoughtText(
          matched.fullText,
          cfg,
          Boolean(body.forceRefresh),
        );

        sendJson(res, 200, {
          ok: true,
          originalText: matched.fullText,
          matchedFromTranscript: matched.matchedFromTranscript,
          stepIndex: matched.stepIndex,
          record,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    httpServer!.once("error", reject);
    httpServer!.listen(0, "127.0.0.1", () => {
      const addr = httpServer!.address();
      if (addr && typeof addr === "object") {
        bridgePort = addr.port;
      }
      resolve();
    });
  });

  return bridgePort!;
}

export function stopOverlayProcess(): void {
  if (overlayProc && !overlayProc.killed) {
    try {
      overlayProc.kill();
    } catch {
      // ignore
    }
  }
  overlayProc = null;
  antigravityWindowFound = false;
  detectedThoughtCount = 0;
}

export async function syncOverlayWithConfig(cfg?: ThreadMtConfig): Promise<OverlayRuntimeStatus> {
  const activeCfg = cfg ?? loadConfig();
  const binary = resolveOverlayBinaryPath();

  if (process.platform !== "win32" || !binary) {
    stopOverlayProcess();
    return getOverlayRuntimeStatus(activeCfg);
  }

  if (!activeCfg.overlay.enabled) {
    stopOverlayProcess();
    lastError = undefined;
    return getOverlayRuntimeStatus(activeCfg);
  }

  const port = await ensureBridgeServer();

  if (overlayProc && overlayProc.exitCode === null && !overlayProc.killed) {
    return getOverlayRuntimeStatus(activeCfg);
  }

  try {
    lastError = undefined;
    const child = spawn(
      binary,
      [
        `--port=${port}`,
        `--token=${BRIDGE_TOKEN}`,
        `--parent-pid=${process.pid}`,
      ],
      {
        stdio: "ignore",
        windowsHide: false,
      },
    );

    overlayProc = child;
    child.on("exit", (code) => {
      if (overlayProc === child) {
        overlayProc = null;
        antigravityWindowFound = false;
        detectedThoughtCount = 0;
        if (code && code !== 0 && loadConfig().overlay.enabled) {
          lastError = `Overlay exited with code ${code}`;
        }
      }
    });
    child.on("error", (err) => {
      lastError = err.message;
      if (overlayProc === child) {
        overlayProc = null;
      }
    });
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
  }

  return getOverlayRuntimeStatus(activeCfg);
}

export async function restartOverlayProcess(): Promise<OverlayRuntimeStatus> {
  stopOverlayProcess();
  return syncOverlayWithConfig();
}

export function getOverlayRuntimeStatus(cfg?: ThreadMtConfig): OverlayRuntimeStatus {
  const activeCfg = cfg ?? loadConfig();
  const binary = resolveOverlayBinaryPath();
  const running = Boolean(overlayProc && overlayProc.exitCode === null && !overlayProc.killed);

  return {
    supported: process.platform === "win32",
    platform: process.platform,
    enabled: Boolean(activeCfg.overlay.enabled),
    running,
    pid: running ? overlayProc?.pid : undefined,
    binaryAvailable: Boolean(binary),
    bridgePort,
    antigravityWindowFound: running ? antigravityWindowFound : false,
    detectedThoughtCount: running ? detectedThoughtCount : 0,
    lastHeartbeatAt,
    lastError,
  };
}

export function shutdownOverlaySubsystem(): void {
  stopOverlayProcess();
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      // ignore
    }
    httpServer = null;
  }
}
