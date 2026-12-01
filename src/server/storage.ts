import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  type ThreadMtConfig,
  type TranslationRecord,
} from "../shared/types.js";

function resolveDataDir(): string {
  const fromEnv = process.env.THREAD_MT_DATA_DIR?.trim();
  const dir = fromEnv && !fromEnv.includes("${")
    ? fromEnv
    : path.join(os.homedir(), ".gemini", "antigravity", "thread-mt-data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const DATA_DIR = resolveDataDir();
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const CACHE_PATH = path.join(DATA_DIR, "translation-cache.json");

type CacheStore = Record<string, TranslationRecord>;

let memoryCache: CacheStore | null = null;
const MAX_CACHE_ENTRIES = 2000;

export function getDataDir(): string {
  return DATA_DIR;
}

export function loadConfig(): ThreadMtConfig {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      return structuredClone(DEFAULT_CONFIG);
    }
    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<ThreadMtConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      overlay: { ...DEFAULT_CONFIG.overlay, ...(parsed.overlay ?? {}) },
      ollama: { ...DEFAULT_CONFIG.ollama, ...(parsed.ollama ?? {}) },
      publicChannel: { ...DEFAULT_CONFIG.publicChannel, ...(parsed.publicChannel ?? {}) },
      openaiCompat: { ...DEFAULT_CONFIG.openaiCompat, ...(parsed.openaiCompat ?? {}) },
      gemini: { ...DEFAULT_CONFIG.gemini, ...(parsed.gemini ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(patch: Partial<ThreadMtConfig>): ThreadMtConfig {
  const current = loadConfig();
  const merged: ThreadMtConfig = {
    ...current,
    ...patch,
    overlay: { ...current.overlay, ...(patch.overlay ?? {}) },
    ollama: { ...current.ollama, ...(patch.ollama ?? {}) },
    publicChannel: { ...current.publicChannel, ...(patch.publicChannel ?? {}) },
    openaiCompat: { ...current.openaiCompat, ...(patch.openaiCompat ?? {}) },
    gemini: { ...current.gemini, ...(patch.gemini ?? {}) },
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${CONFIG_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2), "utf8");
  fs.renameSync(tmp, CONFIG_PATH);
  return merged;
}

function ensureCacheLoaded(): CacheStore {
  if (memoryCache !== null) return memoryCache;
  try {
    if (fs.existsSync(CACHE_PATH)) {
      memoryCache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")) as CacheStore;
      return memoryCache;
    }
  } catch {
    // ignore corrupt cache and start clean
  }
  memoryCache = {};
  return memoryCache;
}

function persistCache(store: CacheStore): void {
  const keys = Object.keys(store);
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys.sort((a, b) => (store[a].updatedAt < store[b].updatedAt ? -1 : 1));
    const dropCount = keys.length - MAX_CACHE_ENTRIES;
    for (let i = 0; i < dropCount; i++) {
      delete store[keys[i]];
    }
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${CACHE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store), "utf8");
  fs.renameSync(tmp, CACHE_PATH);
}

export function buildStyleSignature(config: ThreadMtConfig): string {
  const style = config.translationStyle || "natural";
  if (style !== "custom") return style;
  const promptHash = crypto
    .createHash("sha256")
    .update((config.customSystemPrompt || "").trim())
    .digest("hex")
    .slice(0, 10);
  return `custom:${promptHash}`;
}

export function buildCacheKey(
  thinkingText: string,
  targetLang: string,
  provider: string,
  model: string,
  styleSig = "natural",
): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${provider}|${model}|${styleSig}|${targetLang}|${thinkingText}`)
    .digest("hex")
    .slice(0, 24);
  return hash;
}

export function getCachedTranslation(
  thinkingText: string,
  targetLang: string,
  provider: string,
  model: string,
  styleSig = "natural",
): TranslationRecord | undefined {
  const store = ensureCacheLoaded();

  // Priority 1: Exact match (provider + model + style + targetLang)
  const exactKey = buildCacheKey(thinkingText, targetLang, provider, model, styleSig);
  const exact = store[exactKey];
  if (exact) return { ...exact, fromCache: true };

  // Priority 2: Same style + targetLang (across providers/models)
  const styleAnyHash = crypto
    .createHash("sha256")
    .update(`any|${styleSig}|${targetLang}|${thinkingText}`)
    .digest("hex")
    .slice(0, 24);
  const styleFallback = store[`any:${styleAnyHash}`];
  if (styleFallback) return { ...styleFallback, fromCache: true };

  // Priority 3: Cross-style & legacy v1.0 fallback so past translations never vanish on upgrades or style switches
  const legacyAnyHash = crypto
    .createHash("sha256")
    .update(`any|${targetLang}|${thinkingText}`)
    .digest("hex")
    .slice(0, 24);
  const legacyFallback = store[`any:${legacyAnyHash}`];
  return legacyFallback ? { ...legacyFallback, fromCache: true } : undefined;
}

export function setCachedTranslation(
  thinkingText: string,
  record: TranslationRecord,
  styleSig = "natural",
): void {
  const store = ensureCacheLoaded();
  const key = buildCacheKey(
    thinkingText,
    record.targetLang,
    record.provider,
    record.model,
    styleSig,
  );
  store[key] = record;

  const styleAnyHash = crypto
    .createHash("sha256")
    .update(`any|${styleSig}|${record.targetLang}|${thinkingText}`)
    .digest("hex")
    .slice(0, 24);
  store[`any:${styleAnyHash}`] = record;

  const legacyAnyHash = crypto
    .createHash("sha256")
    .update(`any|${record.targetLang}|${thinkingText}`)
    .digest("hex")
    .slice(0, 24);
  store[`any:${legacyAnyHash}`] = record;

  persistCache(store);
}

export function clearTranslationCache(): number {
  const store = ensureCacheLoaded();
  const count = Object.keys(store).length;
  memoryCache = {};
  if (fs.existsSync(CACHE_PATH)) {
    fs.unlinkSync(CACHE_PATH);
  }
  return count;
}

export function getCacheCount(): number {
  const store = ensureCacheLoaded();
  return Object.keys(store).filter((k) => !k.startsWith("any:")).length;
}
