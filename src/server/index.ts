import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { ThreadMtConfig } from "../shared/types.js";
import {
  getOllamaStatus,
  getPullProgress,
  startOllamaPull,
  unloadAllOllamaModels,
  unloadOllamaModel,
} from "./ollama.js";
import {
  getOverlayRuntimeStatus,
  restartOverlayProcess,
  shutdownOverlaySubsystem,
  syncOverlayWithConfig,
} from "./overlay.js";
import {
  clearTranslationCache,
  getCacheCount,
  getDataDir,
  loadConfig,
  saveConfig,
} from "./storage.js";
import {
  listConversations,
  readConversationThoughts,
  resolveBrainDir,
} from "./transcripts.js";
import { translateThoughtText } from "./translators.js";
import {
  applyGitHubUpdate,
  checkForUpdates,
  getCurrentVersion,
} from "./updater.js";

const APP_URI = "ui://thread-mt/app.html";

const PANE_META = {
  ui: { resourceUri: APP_URI },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "Thread-MT" },
      { type: "global", title: "Thread-MT" },
    ],
  },
};

const APP_ONLY_META = {
  ui: { visibility: ["app"] as const },
};

function readAppHtml(): string {
  const envPath = process.env.THREAD_MT_APP_HTML?.trim();
  const candidates = [
    envPath && !envPath.includes("${") ? envPath : "",
    path.resolve(__dirname, "app.html"),
    path.resolve(__dirname, "..", "dist", "app.html"),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, "utf8");
    }
  }
  return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;"><h2>Thread-MT UI bundle not found</h2><p>Run <code>npm run build</code> to generate dist/app.html.</p></body></html>`;
}

function buildStateSnapshot(requestedConversationId?: string) {
  const config = loadConfig();
  const conversations = listConversations(30);
  let activeId = requestedConversationId?.trim() || "";
  if (!activeId || !conversations.some((c) => c.id === activeId)) {
    activeId = conversations[0]?.id ?? "";
  }
  const { conversation, thoughts } = activeId
    ? readConversationThoughts(activeId, config)
    : { conversation: null, thoughts: [] };

  return {
    config,
    conversations,
    activeConversation: conversation,
    thoughts,
    cacheCount: getCacheCount(),
    overlayStatus: getOverlayRuntimeStatus(config),
    currentVersion: getCurrentVersion(),
    brainDir: resolveBrainDir(),
    dataDir: getDataDir(),
    serverTime: new Date().toISOString(),
  };
}

const server = new McpServer({
  name: "thread-mt",
  version: "1.3.3",
});

server.registerResource(
  "thread-mt-app",
  APP_URI,
  {
    title: "Thread-MT Sidecar UI",
    description: "Zero-invasion on-demand Chain-of-Thought translator UI",
    mimeType: "text/html;profile=mcp-app",
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: "text/html;profile=mcp-app",
        text: readAppHtml(),
      },
    ],
  }),
);

// Primary entrypoint tool (callable by model AND launched from Side Pane '+' / Sidebar)
server.registerTool(
  "open_thread_mt",
  {
    title: "Thread-MT",
    description:
      "Open the Thread-MT zero-invasion Chain-of-Thought translator side pane. Shows English thinking traces on demand with click-to-translate via local Ollama (auto VRAM unload), public channels, or external APIs.",
    inputSchema: {
      conversation_id: z
        .string()
        .optional()
        .describe("Optional conversation ID to focus. Defaults to the most recently active conversation."),
    },
    _meta: PANE_META,
  },
  async ({ conversation_id }) => {
    const snapshot = buildStateSnapshot(conversation_id);
    const convTitle = snapshot.activeConversation?.title ?? "No active conversation yet";
    const count = snapshot.thoughts.length;
    return {
      content: [
        {
          type: "text",
          text: `Thread-MT opened for "${convTitle}" (${count} thought step(s), provider: ${snapshot.config.provider}).`,
        },
      ],
      structuredContent: snapshot as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Poll latest conversations and thoughts
server.registerTool(
  "tm_get_state",
  {
    title: "Get Thread-MT State",
    description: "Fetch conversations, active thought steps, cached translations, and settings.",
    inputSchema: {
      conversation_id: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ conversation_id }) => {
    const snapshot = buildStateSnapshot(conversation_id);
    return {
      content: [{ type: "text", text: "ok" }],
      structuredContent: snapshot as unknown as Record<string, unknown>,
    };
  },
);

// App-only: On-demand click-to-translate for a single thought block
server.registerTool(
  "tm_translate",
  {
    title: "Translate Thought",
    description: "Translate a specific thinking trace on demand using the configured engine.",
    inputSchema: {
      text: z.string().min(1),
      force_refresh: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ text, force_refresh }) => {
    try {
      const config = loadConfig();
      const record = await translateThoughtText(text, config, Boolean(force_refresh));
      return {
        content: [{ type: "text", text: record.translatedText }],
        structuredContent: {
          ok: true,
          record,
          cacheCount: getCacheCount(),
        } as unknown as Record<string, unknown>,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text", text: `Translation error: ${message}` }],
        structuredContent: {
          ok: false,
          error: message,
        },
      };
    }
  },
);

// App-only: Save configuration
server.registerTool(
  "tm_save_config",
  {
    title: "Save Thread-MT Config",
    description: "Persist Thread-MT provider, language, Ollama keep_alive, overlay, and API settings.",
    inputSchema: {
      config: z.record(z.string(), z.unknown()),
    },
    _meta: APP_ONLY_META,
  },
  async ({ config }) => {
    const saved = saveConfig(config as Partial<ThreadMtConfig>);
    const overlayStatus = await syncOverlayWithConfig(saved);
    return {
      content: [{ type: "text", text: "saved" }],
      structuredContent: {
        ok: true,
        config: saved,
        overlayStatus,
      } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Inspect or restart the Windows UIA floating badge companion
server.registerTool(
  "tm_overlay_control",
  {
    title: "Overlay Control",
    description: "Query status, start, stop, or restart the zero-invasion floating overlay.",
    inputSchema: {
      action: z.enum(["status", "sync", "restart"]).optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ action }) => {
    let overlayStatus;
    if (action === "restart") {
      overlayStatus = await restartOverlayProcess();
    } else if (action === "sync") {
      overlayStatus = await syncOverlayWithConfig();
    } else {
      overlayStatus = getOverlayRuntimeStatus();
    }
    return {
      content: [{ type: "text", text: overlayStatus.running ? "running" : "stopped" }],
      structuredContent: { overlayStatus } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Clear translation cache
server.registerTool(
  "tm_clear_cache",
  {
    title: "Clear Cache",
    description: "Clear local cached translations.",
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    const cleared = clearTranslationCache();
    return {
      content: [{ type: "text", text: `cleared ${cleared}` }],
      structuredContent: { ok: true, cleared, cacheCount: 0 },
    };
  },
);

// App-only: Ollama status + VRAM check
server.registerTool(
  "tm_ollama_status",
  {
    title: "Ollama Status",
    description: "Inspect local Ollama service, installed models, and active VRAM usage.",
    inputSchema: {
      base_url: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ base_url }) => {
    const cfg = loadConfig();
    const status = await getOllamaStatus(base_url || cfg.ollama.baseUrl);
    return {
      content: [{ type: "text", text: status.available ? "online" : "offline" }],
      structuredContent: {
        status,
        pull: getPullProgress(),
      } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Trigger Ollama model download
server.registerTool(
  "tm_ollama_pull",
  {
    title: "Pull Ollama Model",
    description: "Start downloading an Ollama translation model in the background.",
    inputSchema: {
      model: z.string().min(1),
      base_url: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ model, base_url }) => {
    const cfg = loadConfig();
    const pull = startOllamaPull(base_url || cfg.ollama.baseUrl, model);
    return {
      content: [{ type: "text", text: `pulling ${model}` }],
      structuredContent: { pull } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Poll Ollama pull progress
server.registerTool(
  "tm_ollama_pull_progress",
  {
    title: "Ollama Pull Progress",
    description: "Read current Ollama model download progress.",
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    return {
      content: [{ type: "text", text: "ok" }],
      structuredContent: { pull: getPullProgress() } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Force-unload Ollama VRAM
server.registerTool(
  "tm_ollama_unload",
  {
    title: "Unload Ollama VRAM",
    description: "Immediately unload one or all Ollama models from GPU VRAM.",
    inputSchema: {
      model: z.string().optional(),
      base_url: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ model, base_url }) => {
    const cfg = loadConfig();
    const base = base_url || cfg.ollama.baseUrl;
    if (model && model.trim()) {
      await unloadOllamaModel(base, model.trim());
    } else {
      await unloadAllOllamaModels(base);
    }
    const status = await getOllamaStatus(base);
    return {
      content: [{ type: "text", text: "unloaded" }],
      structuredContent: { ok: true, status } as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Check GitHub repository for newer Thread-MT version
server.registerTool(
  "tm_check_update",
  {
    title: "Check Thread-MT Updates",
    description: "Compare local Thread-MT version against the latest GitHub release/main version.",
    inputSchema: {},
    _meta: APP_ONLY_META,
  },
  async () => {
    const result = await checkForUpdates();
    return {
      content: [
        {
          type: "text",
          text: result.hasUpdate
            ? `Update available: v${result.latestVersion} (current v${result.currentVersion})`
            : `Up to date (v${result.currentVersion})`,
        },
      ],
      structuredContent: result as unknown as Record<string, unknown>,
    };
  },
);

// App-only: Download and install latest Thread-MT bundle from GitHub when user opts in
server.registerTool(
  "tm_apply_update",
  {
    title: "Download & Apply Update",
    description: "Download the latest Thread-MT plugin bundle from GitHub and update local files.",
    inputSchema: {
      ref: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ ref }) => {
    const result = await applyGitHubUpdate(ref || "main");
    return {
      content: [
        {
          type: "text",
          text: result.ok
            ? result.message || "Updated"
            : `Update failed: ${result.error || "unknown error"}`,
        },
      ],
      structuredContent: result as unknown as Record<string, unknown>,
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Launch zero-invasion Windows UIA floating badge if enabled in settings
  void syncOverlayWithConfig();
}

process.on("exit", () => shutdownOverlaySubsystem());
process.on("SIGINT", () => {
  shutdownOverlaySubsystem();
  process.exit(0);
});
process.on("SIGTERM", () => {
  shutdownOverlaySubsystem();
  process.exit(0);
});

main().catch((err) => {
  console.error("[thread-mt] Fatal error:", err);
  process.exit(1);
});
