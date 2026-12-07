import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ConversationSummary,
  ThoughtEntry,
  ThreadMtConfig,
} from "../shared/types.js";
import { buildStyleSignature, getCachedTranslation } from "./storage.js";

interface RawTranscriptStep {
  step_index?: number;
  type?: string;
  created_at?: string;
  content?: string;
  thinking?: string;
  tool_calls?: Array<{ name?: string; tool_name?: string }>;
}

export function resolveBrainDir(): string {
  const custom = process.env.THREAD_MT_BRAIN_DIR?.trim();
  if (custom && fs.existsSync(custom)) return custom;
  return path.join(os.homedir(), ".gemini", "antigravity", "brain");
}

function getTranscriptFilePath(convDir: string): { path: string; isFull: boolean } | null {
  const fullPath = path.join(convDir, ".system_generated", "logs", "transcript_full.jsonl");
  if (fs.existsSync(fullPath)) {
    return { path: fullPath, isFull: true };
  }
  const compactPath = path.join(convDir, ".system_generated", "logs", "transcript.jsonl");
  if (fs.existsSync(compactPath)) {
    return { path: compactPath, isFull: false };
  }
  return null;
}

function cleanUserPrompt(raw?: string): string {
  if (!raw) return "";
  const cleaned = raw
    .replace(/<USER_REQUEST>/gi, "")
    .replace(/<\/USER_REQUEST>/gi, "")
    .replace(/<ADDITIONAL_METADATA>[\s\S]*$/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 90 ? `${cleaned.slice(0, 90)}…` : cleaned;
}

interface CachedParse {
  mtimeMs: number;
  size: number;
  steps: RawTranscriptStep[];
}

const parsedFileCache = new Map<string, CachedParse>();
const MAX_PARSED_FILES = 40;

function parseJsonlLines(filePath: string, stat?: fs.Stats): RawTranscriptStep[] {
  const st = stat ?? fs.statSync(filePath);
  const hit = parsedFileCache.get(filePath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
    return hit.steps;
  }

  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  const steps: RawTranscriptStep[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      steps.push(JSON.parse(trimmed) as RawTranscriptStep);
    } catch {
      // Ignore partial line currently being flushed by Antigravity
    }
  }

  if (parsedFileCache.size >= MAX_PARSED_FILES) {
    const oldestKey = parsedFileCache.keys().next().value;
    if (oldestKey) parsedFileCache.delete(oldestKey);
  }
  parsedFileCache.set(filePath, {
    mtimeMs: st.mtimeMs,
    size: st.size,
    steps,
  });
  return steps;
}

export function listConversations(limit = 30): ConversationSummary[] {
  const brainDir = resolveBrainDir();
  if (!fs.existsSync(brainDir)) return [];

  const entries = fs.readdirSync(brainDir, { withFileTypes: true });
  const candidates: Array<{
    id: string;
    filePath: string;
    isFull: boolean;
    mtimeMs: number;
  }> = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const convDir = path.join(brainDir, entry.name);
    const found = getTranscriptFilePath(convDir);
    if (!found) continue;
    try {
      const stat = fs.statSync(found.path);
      candidates.push({
        id: entry.name,
        filePath: found.path,
        isFull: found.isFull,
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // ignore inaccessible
    }
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const sliced = candidates.slice(0, limit);

  const summaries: ConversationSummary[] = [];
  for (const item of sliced) {
    let title = item.id.slice(0, 8);
    let thoughtCount = 0;
    try {
      const steps = parseJsonlLines(item.filePath);
      for (const s of steps) {
        if (s.type === "USER_INPUT" && title === item.id.slice(0, 8)) {
          const preview = cleanUserPrompt(s.content);
          if (preview) title = preview;
        }
        if (s.thinking && s.thinking.trim().length > 0) {
          thoughtCount++;
        }
      }
    } catch {
      // keep fallback title
    }
    summaries.push({
      id: item.id,
      title,
      updatedAt: new Date(item.mtimeMs).toISOString(),
      updatedAtMs: item.mtimeMs,
      thoughtCount,
      hasFullTranscript: item.isFull,
    });
  }

  return summaries;
}

export function resolveEffectiveTargetLang(config: ThreadMtConfig): string {
  if (config.targetLang === "custom") {
    return config.customTargetLang.trim() || "zh-CN";
  }
  return config.targetLang || "zh-CN";
}

export function resolveActiveModelName(config: ThreadMtConfig): string {
  switch (config.provider) {
    case "ollama":
      return config.ollama.model;
    case "public":
      return config.publicChannel.engine;
    case "openai_compat":
      return config.openaiCompat.model;
    case "gemini":
      return config.gemini.model;
  }
}

export function readConversationThoughts(
  conversationId: string,
  config: ThreadMtConfig,
): { conversation: ConversationSummary | null; thoughts: ThoughtEntry[] } {
  const brainDir = resolveBrainDir();
  const safeId = path.basename(conversationId);
  const convDir = path.join(brainDir, safeId);
  const found = getTranscriptFilePath(convDir);
  if (!found) {
    return { conversation: null, thoughts: [] };
  }

  const stat = fs.statSync(found.path);
  const steps = parseJsonlLines(found.path, stat);
  const thoughts: ThoughtEntry[] = [];

  let firstTitle = safeId.slice(0, 8);
  let turnIndex = 0;
  let currentPromptPreview = "";

  const targetLang = resolveEffectiveTargetLang(config);
  const activeModel = resolveActiveModelName(config);
  const styleSig = buildStyleSignature(config);

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.type === "USER_INPUT") {
      turnIndex++;
      currentPromptPreview = cleanUserPrompt(s.content);
      if (turnIndex === 1 && currentPromptPreview) {
        firstTitle = currentPromptPreview;
      }
      continue;
    }

    const thinkingText = (s.thinking ?? "").trim();
    if (!thinkingText) continue;

    const stepIndex = typeof s.step_index === "number" ? s.step_index : i;
    const toolNames = (s.tool_calls ?? [])
      .map((tc) => tc.name || tc.tool_name || "")
      .filter(Boolean);

    const cached = getCachedTranslation(
      thinkingText,
      targetLang,
      config.provider,
      activeModel,
      styleSig,
    );

    thoughts.push({
      id: `${safeId}:${stepIndex}`,
      conversationId: safeId,
      stepIndex,
      turnIndex: Math.max(1, turnIndex),
      userPromptPreview: currentPromptPreview,
      createdAt: s.created_at ?? new Date(stat.mtimeMs).toISOString(),
      thinking: thinkingText,
      charCount: thinkingText.length,
      toolNames,
      cached,
    });
  }

  return {
    conversation: {
      id: safeId,
      title: firstTitle,
      updatedAt: new Date(stat.mtimeMs).toISOString(),
      updatedAtMs: stat.mtimeMs,
      thoughtCount: thoughts.length,
      hasFullTranscript: found.isFull,
    },
    thoughts,
  };
}

function normalizeForMatch(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Given a visible snippet scraped read-only from Windows UI Automation under an
 * expanded "Thought for ..." block, locate the exact full untruncated thought
 * from recent Antigravity local transcript logs.
 */
export function findBestMatchingThought(
  snippet: string,
  config: ThreadMtConfig,
): { fullText: string; matchedFromTranscript: boolean; stepIndex?: number } {
  const cleanSnippet = snippet.trim();
  const normSnippet = normalizeForMatch(cleanSnippet);
  if (normSnippet.length < 16) {
    return { fullText: cleanSnippet, matchedFromTranscript: false };
  }

  const probe = normSnippet.slice(0, Math.min(120, normSnippet.length));
  const probeShort = normSnippet.slice(0, Math.min(50, normSnippet.length));
  const recentConvs = listConversations(8);

  let bestScore = 0;
  let bestMatch: { fullText: string; stepIndex: number } | null = null;

  for (const conv of recentConvs) {
    const { thoughts } = readConversationThoughts(conv.id, config);
    for (let i = thoughts.length - 1; i >= 0; i--) {
      const th = thoughts[i];
      const normFull = normalizeForMatch(th.thinking);
      if (normFull.includes(probe)) {
        return {
          fullText: th.thinking,
          matchedFromTranscript: true,
          stepIndex: th.stepIndex,
        };
      }
      if (normFull.includes(probeShort)) {
        const score = probeShort.length + 100;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = { fullText: th.thinking, stepIndex: th.stepIndex };
        }
        continue;
      }
      // Token overlap fallback when screen snippet has minor line-wrap artifacts
      const words = probe.split(" ").filter((w) => w.length >= 4);
      if (words.length >= 4) {
        let hits = 0;
        for (const w of words) {
          if (normFull.includes(w)) hits++;
        }
        const ratio = hits / words.length;
        if (ratio >= 0.72 && ratio * 100 > bestScore) {
          bestScore = ratio * 100;
          bestMatch = { fullText: th.thinking, stepIndex: th.stepIndex };
        }
      }
    }
  }

  if (bestMatch) {
    return {
      fullText: bestMatch.fullText,
      matchedFromTranscript: true,
      stepIndex: bestMatch.stepIndex,
    };
  }
  return { fullText: cleanSnippet, matchedFromTranscript: false };
}
