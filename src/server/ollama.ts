import type {
  OllamaModelInfo,
  OllamaRunningModel,
  OllamaStatus,
  PullProgressState,
} from "../shared/types.js";

let currentPull: PullProgressState = {
  model: "",
  status: "idle",
  detail: "",
  percent: 0,
  completedBytes: 0,
  totalBytes: 0,
};

function normalizeBaseUrl(baseUrl: string): string {
  return (baseUrl || "http://127.0.0.1:11434").trim().replace(/\/+$/, "");
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 4000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getOllamaStatus(baseUrl: string): Promise<OllamaStatus> {
  const base = normalizeBaseUrl(baseUrl);
  try {
    const [verRes, tagsRes, psRes] = await Promise.all([
      fetchJsonWithTimeout<{ version?: string }>(`${base}/api/version`, undefined, 3000).catch(() => ({
        version: undefined,
      })),
      fetchJsonWithTimeout<{
        models?: Array<{
          name: string;
          size?: number;
          modified_at?: string;
          details?: {
            family?: string;
            parameter_size?: string;
            quantization_level?: string;
          };
        }>;
      }>(`${base}/api/tags`, undefined, 3500),
      fetchJsonWithTimeout<{
        models?: Array<{
          name: string;
          size?: number;
          size_vram?: number;
          expires_at?: string;
        }>;
      }>(`${base}/api/ps`, undefined, 3500).catch(() => ({ models: [] })),
    ]);

    const installedModels: OllamaModelInfo[] = (tagsRes.models ?? []).map((m) => ({
      name: m.name,
      sizeBytes: m.size ?? 0,
      modifiedAt: m.modified_at ?? "",
      family: m.details?.family,
      parameterSize: m.details?.parameter_size,
      quantizationLevel: m.details?.quantization_level,
    }));

    const runningModels: OllamaRunningModel[] = (psRes.models ?? []).map((m) => ({
      name: m.name,
      sizeBytes: m.size ?? 0,
      sizeVramBytes: m.size_vram ?? 0,
      expiresAt: m.expires_at ?? "",
    }));

    return {
      available: true,
      baseUrl: base,
      version: verRes.version,
      installedModels,
      runningModels,
    };
  } catch (err) {
    return {
      available: false,
      baseUrl: base,
      installedModels: [],
      runningModels: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function parseOllamaKeepAlive(keepAlive: string): number | string {
  const v = (keepAlive ?? "0").trim();
  if (v === "" || v === "0" || v === "0s" || v === "0m") {
    return 0;
  }
  return v;
}

export async function unloadOllamaModel(baseUrl: string, model: string): Promise<void> {
  const base = normalizeBaseUrl(baseUrl);
  await fetchJsonWithTimeout(
    `${base}/api/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt: "",
        stream: false,
        keep_alive: 0,
      }),
    },
    10000,
  );
}

export async function unloadAllOllamaModels(baseUrl: string): Promise<string[]> {
  const status = await getOllamaStatus(baseUrl);
  if (!status.available) return [];
  const unloaded: string[] = [];
  for (const m of status.runningModels) {
    try {
      await unloadOllamaModel(baseUrl, m.name);
      unloaded.push(m.name);
    } catch {
      // continue unloading others
    }
  }
  return unloaded;
}

export function getPullProgress(): PullProgressState {
  return { ...currentPull };
}

export function startOllamaPull(baseUrl: string, model: string): PullProgressState {
  const cleanModel = model.trim();
  if (!cleanModel) {
    throw new Error("Model name cannot be empty");
  }
  if (currentPull.status === "pulling") {
    return { ...currentPull };
  }

  const base = normalizeBaseUrl(baseUrl);
  currentPull = {
    model: cleanModel,
    status: "pulling",
    detail: "Connecting to Ollama registry...",
    percent: 0,
    completedBytes: 0,
    totalBytes: 0,
    startedAt: new Date().toISOString(),
  };

  void (async () => {
    try {
      const res = await fetch(`${base}/api/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanModel, stream: true }),
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        throw new Error(`Ollama pull failed (${res.status}): ${text.slice(0, 200)}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const evt = JSON.parse(trimmed) as {
              status?: string;
              completed?: number;
              total?: number;
              error?: string;
            };
            if (evt.error) {
              throw new Error(evt.error);
            }
            const total = evt.total ?? currentPull.totalBytes;
            const completed = evt.completed ?? currentPull.completedBytes;
            const pct =
              total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : currentPull.percent;
            currentPull = {
              ...currentPull,
              status: evt.status === "success" ? "done" : "pulling",
              detail: evt.status ?? currentPull.detail,
              completedBytes: completed,
              totalBytes: total,
              percent: evt.status === "success" ? 100 : pct,
            };
          } catch (innerErr) {
            if (innerErr instanceof Error && !innerErr.message.includes("JSON")) {
              throw innerErr;
            }
          }
        }
      }

      if (currentPull.status !== "error") {
        currentPull = {
          ...currentPull,
          status: "done",
          detail: "Completed",
          percent: 100,
        };
      }
    } catch (err) {
      currentPull = {
        ...currentPull,
        status: "error",
        detail: "Failed",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  })();

  return { ...currentPull };
}
