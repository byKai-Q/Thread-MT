import { render, type ComponentChildren } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import {
  DEFAULT_CONFIG,
  RECOMMENDED_OLLAMA_MODELS,
  TARGET_LANGUAGES,
  UI_LANGUAGES,
  type ConversationSummary,
  type DisplayMode,
  type OllamaStatus,
  type OverlayPlacement,
  type OverlayRuntimeStatus,
  type ProviderId,
  type PullProgressState,
  type ThoughtEntry,
  type ThreadMtConfig,
  type TranslationRecord,
  type TranslationStyle,
  type UiLang,
  type UpdateApplyResult,
  type UpdateCheckResult,
} from "../shared/types";
import { alignParagraphPairs } from "./bilingual";
import { getUiStrings, resolveUiLocale } from "./i18n";
import { getExtraStrings } from "./i18n-extra";
import {
  IconCheck,
  IconChevron,
  IconClose,
  IconCopy,
  IconDownload,
  IconExport,
  IconKeyboard,
  IconLayers,
  IconRefresh,
  IconSearch,
  IconShield,
  IconSliders,
  IconSpark,
  IconTranslate,
} from "./icons";

interface StateSnapshot {
  config: ThreadMtConfig;
  conversations: ConversationSummary[];
  activeConversation: ConversationSummary | null;
  thoughts: ThoughtEntry[];
  cacheCount: number;
  overlayStatus?: OverlayRuntimeStatus;
  currentVersion?: string;
  brainDir: string;
  dataDir: string;
  serverTime: string;
}

interface TurnGroup {
  turnIndex: number;
  userPromptPreview: string;
  items: ThoughtEntry[];
}

type SettingsSectionId = "sec-overlay" | "sec-language" | "sec-engine" | "sec-storage";

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "";
  }
}

function formatBytesMb(bytes: number): number {
  return Math.round(bytes / (1024 * 1024));
}

function providerSummary(cfg: ThreadMtConfig): string {
  const lang = cfg.targetLang === "custom" ? cfg.customTargetLang || "zh-CN" : cfg.targetLang;
  switch (cfg.provider) {
    case "ollama":
      return `Ollama · ${cfg.ollama.model} · keep_alive=${cfg.ollama.keepAlive} → ${lang}`;
    case "public":
      return `${cfg.publicChannel.engine === "google_gtx" ? "Google GTX" : "MyMemory"} → ${lang}`;
    case "openai_compat":
      return `${cfg.openaiCompat.model || "OpenAI-Compat"} → ${lang}`;
    case "gemini":
      return `${cfg.gemini.model || "Gemini"} → ${lang}`;
  }
}

function modeIndex(mode: DisplayMode): number {
  if (mode === "bilingual") return 1;
  if (mode === "original") return 2;
  return 0;
}

function renderHighlighted(text: string, query: string): ComponentChildren {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} class="tm-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function BilingualView({
  original,
  translated,
  highlightQuery,
}: {
  original: string;
  translated: string;
  highlightQuery: string;
}) {
  const pairs = useMemo(() => alignParagraphPairs(original, translated), [original, translated]);

  return (
    <div class="tm-bi tm-swap">
      {pairs.map((pair) => (
        <div key={pair.index} class="tm-bi-pair">
          <div class="tm-bi-trans">{renderHighlighted(pair.translated, highlightQuery)}</div>
          <div class="tm-bi-orig">{renderHighlighted(pair.original, highlightQuery)}</div>
        </div>
      ))}
    </div>
  );
}

const mcpApp = new App({ name: "Thread-MT", version: "1.3.2" }, {});

function ThreadMtApp() {
  const [connected, setConnected] = useState(false);
  const [hostLocale, setHostLocale] = useState<string>("");
  const [view, setView] = useState<"settings" | "feed">("settings");
  const [activeSec, setActiveSec] = useState<SettingsSectionId>("sec-overlay");
  const [config, setConfig] = useState<ThreadMtConfig>(DEFAULT_CONFIG);
  const [draftConfig, setDraftConfig] = useState<ThreadMtConfig>(DEFAULT_CONFIG);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>("");
  const [thoughts, setThoughts] = useState<ThoughtEntry[]>([]);
  const [cacheCount, setCacheCount] = useState<number>(0);
  const [overlayStatus, setOverlayStatus] = useState<OverlayRuntimeStatus | null>(null);
  const [currentVersion, setCurrentVersion] = useState<string>("1.3.2");
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const [translations, setTranslations] = useState<Record<string, TranslationRecord>>({});
  const [displayModes, setDisplayModes] = useState<Record<string, DisplayMode>>({});
  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string>("");
  const [focusedCardId, setFocusedCardId] = useState<string>("");
  const [expandedTurns, setExpandedTurns] = useState<Record<number, boolean>>({});
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [toast, setToast] = useState<string>("");

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [pullState, setPullState] = useState<PullProgressState | null>(null);
  const [customModelInput, setCustomModelInput] = useState("");
  const [checkingOllama, setCheckingOllama] = useState(false);

  const pollingRef = useRef(false);
  const activeConvRef = useRef("");
  const followLatestRef = useRef(true);
  const configRef = useRef<ThreadMtConfig>(DEFAULT_CONFIG);
  const latestTurnSeenRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const settingsScrollRef = useRef<HTMLDivElement | null>(null);

  activeConvRef.current = activeConvId;
  followLatestRef.current = config.autoFollowLatestConversation;
  configRef.current = config;

  const effectiveLocale = useMemo(
    () => resolveUiLocale(view === "settings" ? draftConfig.uiLang : config.uiLang, hostLocale),
    [view, draftConfig.uiLang, config.uiLang, hostLocale],
  );
  const t = useMemo(() => getUiStrings(effectiveLocale), [effectiveLocale]);
  const tx = useMemo(() => getExtraStrings(effectiveLocale), [effectiveLocale]);

  const isDirty = useMemo(
    () => JSON.stringify(draftConfig) !== JSON.stringify(config),
    [draftConfig, config],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? "" : prev));
    }, 2200);
  }, []);

  const applySnapshot = useCallback((snap: StateSnapshot | undefined, syncDraft = false) => {
    if (!snap) return;
    if (snap.config) {
      setConfig(snap.config);
      if (syncDraft) setDraftConfig(snap.config);
    }
    if (Array.isArray(snap.conversations)) {
      setConversations(snap.conversations);
    }
    if (snap.activeConversation?.id) {
      if (snap.activeConversation.id !== activeConvRef.current) {
        latestTurnSeenRef.current = 0;
        setExpandedTurns({});
        setFocusedCardId("");
      }
      setActiveConvId(snap.activeConversation.id);
    }
    if (typeof snap.cacheCount === "number") {
      setCacheCount(snap.cacheCount);
    }
    if (snap.overlayStatus) {
      setOverlayStatus(snap.overlayStatus);
    }
    if (snap.currentVersion) {
      setCurrentVersion(snap.currentVersion);
    }
    if (Array.isArray(snap.thoughts)) {
      setThoughts(snap.thoughts);
      const maxTurn = snap.thoughts.reduce((acc, x) => Math.max(acc, x.turnIndex), 0);
      if (maxTurn > latestTurnSeenRef.current) {
        latestTurnSeenRef.current = maxTurn;
        setExpandedTurns((prev) => ({ ...prev, [maxTurn]: true }));
      }

      setTranslations((prev) => {
        const next = { ...prev };
        for (const item of snap.thoughts) {
          if (item.cached && !next[item.id]) {
            next[item.id] = item.cached;
          }
        }
        return next;
      });
      setDisplayModes((prev) => {
        const next = { ...prev };
        const defaultMode = snap.config?.defaultDisplayAfterTranslate ?? "translated";
        for (const item of snap.thoughts) {
          if (item.cached && !next[item.id]) {
            next[item.id] = defaultMode;
          }
        }
        return next;
      });
    }
  }, []);

  const fetchState = useCallback(
    async (convIdOverride?: string, syncDraft = false) => {
      if (pollingRef.current) return;
      pollingRef.current = true;
      try {
        const targetId =
          convIdOverride !== undefined
            ? convIdOverride
            : followLatestRef.current
              ? ""
              : activeConvRef.current;

        const res = await mcpApp.callServerTool({
          name: "tm_get_state",
          arguments: targetId ? { conversation_id: targetId } : {},
        });
        const snap = res.structuredContent as unknown as StateSnapshot | undefined;
        applySnapshot(snap, syncDraft);
      } catch {
        // Ignore transient poll errors
      } finally {
        pollingRef.current = false;
      }
    },
    [applySnapshot],
  );

  useEffect(() => {
    mcpApp.ontoolresult = (result) => {
      const snap = result.structuredContent as unknown as StateSnapshot | undefined;
      if (snap && Array.isArray(snap.thoughts)) {
        applySnapshot(snap, true);
      }
    };

    mcpApp.onhostcontextchanged = (ctx) => {
      if (ctx.theme) applyDocumentTheme(ctx.theme);
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      if (ctx.locale) setHostLocale(ctx.locale);
    };

    void (async () => {
      try {
        await mcpApp.connect();
        const ctx = mcpApp.getHostContext();
        const caps = mcpApp.getHostCapabilities();
        if (ctx?.theme) applyDocumentTheme(ctx.theme);
        if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
        if (ctx?.locale) setHostLocale(ctx.locale);

        const isInConversationSidePane = Boolean(caps?.message);
        setView(isInConversationSidePane ? "feed" : "settings");

        setConnected(true);
        await fetchState("", true);
      } catch (err) {
        console.error("[thread-mt] connect failed", err);
      }
    })();
  }, [applySnapshot, fetchState]);

  useEffect(() => {
    if (!connected) return;
    const ms = Math.max(1500, config.pollIntervalMs || 2500);
    const timer = setInterval(() => {
      if (view === "feed") {
        void fetchState();
      }
    }, ms);
    return () => clearInterval(timer);
  }, [connected, view, config.pollIntervalMs, fetchState]);

  const handleTranslateOne = useCallback(async (item: ThoughtEntry, forceRefresh = false) => {
    setTranslatingIds((prev) => ({ ...prev, [item.id]: true }));
    setCardErrors((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    try {
      const res = await mcpApp.callServerTool({
        name: "tm_translate",
        arguments: {
          text: item.thinking,
          force_refresh: forceRefresh,
        },
      });
      const payload = res.structuredContent as
        | { ok: boolean; record?: TranslationRecord; error?: string; cacheCount?: number }
        | undefined;

      if (!payload?.ok || !payload.record) {
        throw new Error(payload?.error || "Translation failed");
      }

      setTranslations((prev) => ({ ...prev, [item.id]: payload.record! }));
      setDisplayModes((prev) => ({
        ...prev,
        [item.id]: configRef.current.defaultDisplayAfterTranslate || "translated",
      }));
      if (typeof payload.cacheCount === "number") {
        setCacheCount(payload.cacheCount);
      }
    } catch (err) {
      setCardErrors((prev) => ({
        ...prev,
        [item.id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setTranslatingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  }, []);

  const handleTranslateAll = useCallback(async () => {
    const pending = thoughts.filter((item) => !translations[item.id]);
    if (pending.length === 0) {
      showToast(t.allDoneToast);
      return;
    }
    setBatchProgress({ done: 0, total: pending.length });
    for (let i = 0; i < pending.length; i++) {
      await handleTranslateOne(pending[i], false);
      setBatchProgress({ done: i + 1, total: pending.length });
    }
    setBatchProgress(null);
  }, [thoughts, translations, handleTranslateOne, showToast, t.allDoneToast]);

  const refreshOllamaStatus = useCallback(async (baseUrl?: string) => {
    setCheckingOllama(true);
    try {
      const res = await mcpApp.callServerTool({
        name: "tm_ollama_status",
        arguments: baseUrl ? { base_url: baseUrl } : {},
      });
      const payload = res.structuredContent as
        | { status: OllamaStatus; pull: PullProgressState }
        | undefined;
      if (payload?.status) setOllamaStatus(payload.status);
      if (payload?.pull) setPullState(payload.pull);
    } finally {
      setCheckingOllama(false);
    }
  }, []);

  useEffect(() => {
    if (view === "settings" && connected) {
      void refreshOllamaStatus(draftConfig.ollama.baseUrl);
      const timer = setInterval(async () => {
        try {
          const res = await mcpApp.callServerTool({
            name: "tm_overlay_control",
            arguments: { action: "status" },
          });
          const payload = res.structuredContent as { overlayStatus?: OverlayRuntimeStatus } | undefined;
          if (payload?.overlayStatus) setOverlayStatus(payload.overlayStatus);
        } catch {
          // ignore
        }
      }, 3000);
      return () => clearInterval(timer);
    }
  }, [view, connected, refreshOllamaStatus]);

  useEffect(() => {
    if (!pullState || pullState.status !== "pulling") return;
    const timer = setInterval(async () => {
      try {
        const res = await mcpApp.callServerTool({
          name: "tm_ollama_pull_progress",
          arguments: {},
        });
        const payload = res.structuredContent as { pull?: PullProgressState } | undefined;
        if (payload?.pull) {
          setPullState(payload.pull);
          if (payload.pull.status === "done" || payload.pull.status === "error") {
            void refreshOllamaStatus(draftConfig.ollama.baseUrl);
          }
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [pullState?.status, draftConfig.ollama.baseUrl, refreshOllamaStatus]);

  const handlePullModel = useCallback(
    async (modelName: string) => {
      const m = modelName.trim();
      if (!m) return;
      const res = await mcpApp.callServerTool({
        name: "tm_ollama_pull",
        arguments: { model: m, base_url: draftConfig.ollama.baseUrl },
      });
      const payload = res.structuredContent as { pull?: PullProgressState } | undefined;
      if (payload?.pull) setPullState(payload.pull);
    },
    [draftConfig.ollama.baseUrl],
  );

  const handleUnloadVram = useCallback(async () => {
    const res = await mcpApp.callServerTool({
      name: "tm_ollama_unload",
      arguments: { base_url: draftConfig.ollama.baseUrl },
    });
    const payload = res.structuredContent as { status?: OllamaStatus } | undefined;
    if (payload?.status) setOllamaStatus(payload.status);
    showToast(t.vramReleasedToast);
  }, [draftConfig.ollama.baseUrl, showToast, t.vramReleasedToast]);

  const handleSaveSettings = useCallback(async () => {
    const res = await mcpApp.callServerTool({
      name: "tm_save_config",
      arguments: { config: draftConfig as unknown as Record<string, unknown> },
    });
    const payload = res.structuredContent as
      | { ok?: boolean; config?: ThreadMtConfig; overlayStatus?: OverlayRuntimeStatus }
      | undefined;
    if (payload?.config) {
      setConfig(payload.config);
      setDraftConfig(payload.config);
      if (payload.overlayStatus) setOverlayStatus(payload.overlayStatus);
      showToast(t.saved);
      void fetchState(undefined, false);
    }
  }, [draftConfig, fetchState, showToast, t.saved]);

  const handleRestartOverlay = useCallback(async () => {
    const res = await mcpApp.callServerTool({
      name: "tm_overlay_control",
      arguments: { action: "restart" },
    });
    const payload = res.structuredContent as { overlayStatus?: OverlayRuntimeStatus } | undefined;
    if (payload?.overlayStatus) setOverlayStatus(payload.overlayStatus);
    showToast(t.overlayRestart);
  }, [showToast, t.overlayRestart]);

  const handleClearCache = useCallback(async () => {
    await mcpApp.callServerTool({ name: "tm_clear_cache", arguments: {} });
    setCacheCount(0);
    setTranslations({});
    setDisplayModes({});
    showToast(t.cacheCleared);
  }, [showToast, t.cacheCleared]);

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateDismissed(false);
    try {
      const res = await mcpApp.callServerTool({ name: "tm_check_update", arguments: {} });
      const payload = res.structuredContent as unknown as UpdateCheckResult | undefined;
      if (payload) {
        setUpdateCheck(payload);
        if (payload.ok && !payload.hasUpdate) {
          showToast(tx.upToDate(payload.currentVersion));
        }
      }
    } catch (err) {
      setUpdateCheck({
        ok: false,
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        repoUrl: "https://github.com/byKai-Q/Thread-MT",
        releaseUrl: "https://github.com/byKai-Q/Thread-MT",
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCheckingUpdate(false);
    }
  }, [currentVersion, showToast, tx]);

  const handleApplyUpdate = useCallback(async () => {
    setApplyingUpdate(true);
    try {
      const res = await mcpApp.callServerTool({
        name: "tm_apply_update",
        arguments: { ref: "main" },
      });
      const payload = res.structuredContent as unknown as UpdateApplyResult | undefined;
      if (payload?.ok) {
        const ver = payload.updatedVersion || updateCheck?.latestVersion || currentVersion;
        setCurrentVersion(ver);
        setUpdateCheck((prev) =>
          prev ? { ...prev, currentVersion: ver, latestVersion: ver, hasUpdate: false } : prev,
        );
        showToast(tx.updateDone(ver));
      } else {
        showToast(payload?.error || "Update failed");
      }
    } finally {
      setApplyingUpdate(false);
    }
  }, [currentVersion, showToast, tx, updateCheck]);

  const handleCopyText = useCallback(
    async (cardId: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(cardId);
        setTimeout(() => setCopiedId((prev) => (prev === cardId ? "" : prev)), 1500);
      } catch {
        showToast("Clipboard blocked");
      }
    },
    [showToast],
  );

  const handleExportMarkdown = useCallback(async () => {
    const conv = conversations.find((c) => c.id === activeConvId);
    const lines: string[] = [
      `# Thread-MT Export: ${conv?.title ?? activeConvId}`,
      ``,
      `> Exported at ${new Date().toLocaleString()} | Steps: ${thoughts.length}`,
      ``,
    ];
    for (const item of thoughts) {
      const tr = translations[item.id];
      lines.push(`## Turn ${item.turnIndex} · Step #${item.stepIndex}`);
      if (item.userPromptPreview) {
        lines.push(`> **User:** ${item.userPromptPreview}`);
      }
      lines.push("");
      if (tr) {
        const pairs = alignParagraphPairs(item.thinking, tr.translatedText);
        for (const p of pairs) {
          lines.push(p.translated);
          lines.push("");
          lines.push(`> ${p.original.replace(/\n/g, "\n> ")}`);
          lines.push("");
        }
      } else {
        lines.push(item.thinking);
        lines.push("");
      }
      lines.push("---\n");
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast(t.exported);
    } catch {
      showToast("Clipboard export failed");
    }
  }, [activeConvId, conversations, thoughts, translations, showToast, t.exported]);

  const filteredThoughts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return thoughts;
    return thoughts.filter((item) => {
      const tr = translations[item.id]?.translatedText ?? "";
      return (
        item.thinking.toLowerCase().includes(q) ||
        tr.toLowerCase().includes(q) ||
        item.userPromptPreview.toLowerCase().includes(q) ||
        item.toolNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [thoughts, translations, searchQuery]);

  const turnGroups = useMemo<TurnGroup[]>(() => {
    const map = new Map<number, TurnGroup>();
    for (const item of filteredThoughts) {
      let g = map.get(item.turnIndex);
      if (!g) {
        g = {
          turnIndex: item.turnIndex,
          userPromptPreview: item.userPromptPreview,
          items: [],
        };
        map.set(item.turnIndex, g);
      }
      g.items.push(item);
    }
    return Array.from(map.values()).sort((a, b) => b.turnIndex - a.turnIndex);
  }, [filteredThoughts]);

  const orderedFeedItems = useMemo(
    () => turnGroups.flatMap((g) => g.items),
    [turnGroups],
  );

  const translatedCount = useMemo(
    () => thoughts.filter((x) => Boolean(translations[x.id])).length,
    [thoughts, translations],
  );

  const installedModelNames = useMemo(
    () => new Set((ollamaStatus?.installedModels ?? []).map((m) => m.name)),
    [ollamaStatus],
  );

  const totalVramMb = useMemo(
    () =>
      (ollamaStatus?.runningModels ?? []).reduce(
        (acc, m) => acc + formatBytesMb(m.sizeVramBytes),
        0,
      ),
    [ollamaStatus],
  );

  const isSearching = searchQuery.trim().length > 0;

  // Power-user keyboard workflow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (view === "settings" && isDirty) {
          e.preventDefault();
          void handleSaveSettings();
        }
        return;
      }

      if (e.key === "Escape") {
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        if (isEditable) {
          target.blur();
          if (target === searchInputRef.current && searchQuery) {
            setSearchQuery("");
          }
          return;
        }
      }

      if (isEditable) return;

      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      if (view !== "feed") return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "e") {
        e.preventDefault();
        const next: Record<number, boolean> = {};
        for (const g of turnGroups) next[g.turnIndex] = true;
        setExpandedTurns(next);
        return;
      }

      if (e.key === "c") {
        e.preventDefault();
        setExpandedTurns({});
        return;
      }

      if (e.key === "j" || e.key === "k" || e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (orderedFeedItems.length === 0) return;
        e.preventDefault();
        const delta = e.key === "j" || e.key === "ArrowDown" ? 1 : -1;
        const idx = orderedFeedItems.findIndex((x) => x.id === focusedCardId);
        const nextIdx =
          idx < 0
            ? 0
            : Math.max(0, Math.min(orderedFeedItems.length - 1, idx + delta));
        const nextItem = orderedFeedItems[nextIdx];
        if (!nextItem) return;
        setFocusedCardId(nextItem.id);
        setExpandedTurns((prev) => ({ ...prev, [nextItem.turnIndex]: true }));
        requestAnimationFrame(() => {
          document.getElementById(`card-${nextItem.id}`)?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
        return;
      }

      const activeItem =
        orderedFeedItems.find((x) => x.id === focusedCardId) ?? orderedFeedItems[0];
      if (!activeItem) return;

      if (e.key === "t" || e.key === "Enter") {
        e.preventDefault();
        setFocusedCardId(activeItem.id);
        void handleTranslateOne(activeItem, Boolean(translations[activeItem.id]));
        return;
      }

      if ((e.key === "1" || e.key === "2" || e.key === "3") && translations[activeItem.id]) {
        e.preventDefault();
        const m: DisplayMode =
          e.key === "1" ? "translated" : e.key === "2" ? "bilingual" : "original";
        setDisplayModes((p) => ({ ...p, [activeItem.id]: m }));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    view,
    isDirty,
    showShortcuts,
    searchQuery,
    turnGroups,
    orderedFeedItems,
    focusedCardId,
    translations,
    handleSaveSettings,
    handleTranslateOne,
  ]);

  const jumpToSection = useCallback((secId: SettingsSectionId) => {
    setActiveSec(secId);
    const el = document.getElementById(secId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const overallPercent =
    thoughts.length > 0 ? Math.round((translatedCount / thoughts.length) * 100) : 0;

  return (
    <div class="tm-shell">
      {/* Top Bar */}
      <header class="tm-topbar">
        <div class="tm-brand">
          <div class="tm-glyph">
            <IconTranslate size={14} />
          </div>
          <div class="tm-brand-text">
            <div class="tm-brand-name">
              <span>Thread-MT</span>
              <span class="tm-live">{t.zeroInvasion}</span>
            </div>
            <div class="tm-brand-sub" title={providerSummary(config)}>
              {providerSummary(config)}
            </div>
          </div>
        </div>

        <nav
          class="tm-tabs"
          data-active={view === "feed" ? "1" : "0"}
          aria-label="Primary Navigation"
        >
          <span class="tm-tabs-indicator" aria-hidden="true" />
          <button
            type="button"
            class={`tm-tab ${view === "settings" ? "active" : ""}`}
            onClick={() => setView("settings")}
          >
            <IconSliders size={13} />
            <span>{t.tabSettings}</span>
          </button>
          <button
            type="button"
            class={`tm-tab ${view === "feed" ? "active" : ""}`}
            onClick={() => {
              setView("feed");
              void fetchState();
            }}
          >
            <IconLayers size={13} />
            <span>{t.tabArchive}</span>
            <span class="tm-tab-count">{thoughts.length}</span>
          </button>
        </nav>

        <div class="tm-topbar-right">
          {view === "feed" && (
            <>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={Boolean(batchProgress) || thoughts.length === 0}
                onClick={handleTranslateAll}
              >
                {batchProgress ? (
                  <>
                    <span class="tm-spin" />
                    <span class="num">
                      {batchProgress.done}/{batchProgress.total}
                    </span>
                  </>
                ) : (
                  <>
                    <IconTranslate size={13} />
                    <span>{t.translateAll}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                class="btn btn-line btn-sm"
                disabled={thoughts.length === 0}
                onClick={handleExportMarkdown}
              >
                <IconExport size={13} />
                <span>{t.exportMd}</span>
              </button>
            </>
          )}
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title={tx.shortcuts}
            onClick={() => setShowShortcuts(true)}
          >
            <IconKeyboard size={14} />
          </button>
        </div>
      </header>

      {/* LEVEL 1: Editorial Settings Studio */}
      {view === "settings" ? (
        <div
          ref={settingsScrollRef}
          class="tm-scroll"
          onScroll={(e) => {
            const container = e.currentTarget;
            const ids: SettingsSectionId[] = [
              "sec-overlay",
              "sec-language",
              "sec-engine",
              "sec-storage",
            ];
            for (let i = ids.length - 1; i >= 0; i--) {
              const el = document.getElementById(ids[i]);
              if (el && el.offsetTop - container.scrollTop <= 130) {
                setActiveSec(ids[i]);
                break;
              }
            }
          }}
        >
          <div class="tm-settings">
            <aside class="tm-toc" aria-label="Settings sections">
              {(
                [
                  ["sec-overlay", tx.navOverlay, <IconSpark size={14} />],
                  ["sec-language", tx.navLanguage, <IconSliders size={14} />],
                  ["sec-engine", tx.navEngine, <IconTranslate size={14} />],
                  ["sec-storage", tx.navStorage, <IconShield size={14} />],
                ] as Array<[SettingsSectionId, string, ComponentChildren]>
              ).map(([id, label, icon]) => (
                <button
                  key={id}
                  type="button"
                  class={`tm-toc-item ${activeSec === id ? "active" : ""}`}
                  onClick={() => jumpToSection(id)}
                >
                  {icon}
                  <span>{label}</span>
                </button>
              ))}
            </aside>

            <div class="tm-settings-main">
              {/* Section 1: Floating Badge */}
              <section id="sec-overlay" class="tm-sec">
                <div class="tm-sec-head">
                  <h2 class="tm-sec-title">{tx.navOverlay}</h2>
                  <p class="tm-sec-desc">{tx.descOverlay}</p>
                </div>

                <div class="tm-group">
                  {overlayStatus && !overlayStatus.supported ? (
                    <div class="tm-row">
                      <div class="tm-row-desc">{t.overlayUnsupported}</div>
                    </div>
                  ) : (
                    <>
                      <div class="tm-row">
                        <div>
                          <div class="tm-row-title">{t.overlayEnableLabel}</div>
                          <div class="tm-row-desc">{t.overlayEnableHint}</div>
                        </div>
                        <div class="tm-row-control">
                          <label class="switch">
                            <input
                              type="checkbox"
                              checked={draftConfig.overlay.enabled}
                              onChange={(e) =>
                                setDraftConfig((p) => ({
                                  ...p,
                                  overlay: {
                                    ...p.overlay,
                                    enabled: (e.target as HTMLInputElement).checked,
                                  },
                                }))
                              }
                            />
                            <span class="switch-track" />
                          </label>
                        </div>
                      </div>

                      <div class="tm-row">
                        <div>
                          <div class="tm-row-title">{tx.statusLabel}</div>
                          <div class="tm-row-desc">
                            <span class="tm-status">
                              <span
                                class={`tm-dot ${
                                  overlayStatus?.running
                                    ? overlayStatus.antigravityWindowFound
                                      ? "ok"
                                      : "warn"
                                    : ""
                                }`}
                              />
                              <span>
                                {overlayStatus?.running
                                  ? t.overlayRunning(
                                      overlayStatus.antigravityWindowFound,
                                      overlayStatus.detectedThoughtCount,
                                    )
                                  : t.overlayStopped}
                              </span>
                            </span>
                            {overlayStatus?.lastError && (
                              <div style={{ color: "var(--c-err)", marginTop: 4 }}>
                                {overlayStatus.lastError}
                              </div>
                            )}
                          </div>
                        </div>
                        <div class="tm-row-control">
                          {overlayStatus?.supported && overlayStatus.binaryAvailable && (
                            <button
                              type="button"
                              class="btn btn-line btn-sm"
                              onClick={handleRestartOverlay}
                            >
                              <IconRefresh size={12} />
                              <span>{t.overlayRestart}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div class="tm-row">
                        <div>
                          <div class="tm-row-title">{t.overlayPlacementLabel}</div>
                          <div class="tm-row-desc">{t.overlayTip}</div>
                        </div>
                        <div class="tm-row-control">
                          <select
                            class="select"
                            value={draftConfig.overlay.placement}
                            onChange={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                overlay: {
                                  ...p.overlay,
                                  placement: (e.target as HTMLSelectElement)
                                    .value as OverlayPlacement,
                                },
                              }))
                            }
                          >
                            <option value="beside">{t.overlayBesideOpt}</option>
                            <option value="cover">{t.overlayCoverOpt}</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </section>

              {/* Section 2: Language & Style */}
              <section id="sec-language" class="tm-sec">
                <div class="tm-sec-head">
                  <h2 class="tm-sec-title">{tx.navLanguage}</h2>
                  <p class="tm-sec-desc">{tx.descLanguage}</p>
                </div>

                <div class="tm-group">
                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{t.uiLangLabel}</div>
                    </div>
                    <div class="tm-row-control">
                      <select
                        class="select"
                        value={draftConfig.uiLang}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            uiLang: (e.target as HTMLSelectElement).value as UiLang,
                          }))
                        }
                      >
                        {UI_LANGUAGES.map((ul) => (
                          <option key={ul.code} value={ul.code}>
                            {ul.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{t.targetLang}</div>
                      {draftConfig.targetLang === "custom" && (
                        <div class="tm-sub">
                          <input
                            class="input"
                            type="text"
                            value={draftConfig.customTargetLang}
                            placeholder={t.customLangPlaceholder}
                            onInput={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                customTargetLang: (e.target as HTMLInputElement).value,
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                    <div class="tm-row-control">
                      <select
                        class="select"
                        value={draftConfig.targetLang}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            targetLang: (e.target as HTMLSelectElement).value,
                          }))
                        }
                      >
                        {TARGET_LANGUAGES.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{t.styleLabel}</div>
                    </div>
                    <div class="tm-row-control">
                      <select
                        class="select"
                        value={draftConfig.translationStyle || "natural"}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            translationStyle: (e.target as HTMLSelectElement)
                              .value as TranslationStyle,
                          }))
                        }
                      >
                        <option value="natural">{t.styleNatural}</option>
                        <option value="faithful">{t.styleFaithful}</option>
                        <option value="concise">{t.styleConcise}</option>
                        <option value="custom">{t.styleCustom}</option>
                      </select>
                    </div>
                  </div>

                  {draftConfig.translationStyle === "custom" && (
                    <div class="tm-row stack">
                      <textarea
                        class="textarea"
                        value={draftConfig.customSystemPrompt || ""}
                        placeholder={t.customPromptPlaceholder}
                        onInput={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            customSystemPrompt: (e.target as HTMLTextAreaElement).value,
                          }))
                        }
                      />
                    </div>
                  )}

                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{t.displayAfter}</div>
                    </div>
                    <div class="tm-row-control">
                      <select
                        class="select"
                        value={draftConfig.defaultDisplayAfterTranslate}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            defaultDisplayAfterTranslate: (e.target as HTMLSelectElement).value as
                              | "translated"
                              | "bilingual",
                          }))
                        }
                      >
                        <option value="translated">{t.overwriteOpt}</option>
                        <option value="bilingual">{t.bilingualOpt}</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 3: Translation Engine */}
              <section id="sec-engine" class="tm-sec">
                <div class="tm-sec-head">
                  <h2 class="tm-sec-title">{tx.navEngine}</h2>
                  <p class="tm-sec-desc">{tx.descEngine}</p>
                </div>

                <div class="tm-group">
                  <div class="tm-row stack">
                    <div class="tm-providers">
                      {(
                        [
                          [
                            "ollama",
                            t.ollamaName,
                            t.ollamaDesc(draftConfig.ollama.model, draftConfig.ollama.keepAlive),
                          ],
                          ["public", t.publicName, t.publicDesc],
                          [
                            "openai_compat",
                            t.openaiName,
                            t.openaiDesc(draftConfig.openaiCompat.model),
                          ],
                          ["gemini", t.geminiName, t.geminiDesc(draftConfig.gemini.model)],
                        ] as Array<[ProviderId, string, string]>
                      ).map(([pid, name, desc]) => (
                        <button
                          key={pid}
                          type="button"
                          class={`tm-provider ${draftConfig.provider === pid ? "selected" : ""}`}
                          onClick={() => setDraftConfig((p) => ({ ...p, provider: pid }))}
                        >
                          <span class="tm-radio" aria-hidden="true" />
                          <span class="tm-provider-body">
                            <div class="tm-provider-name">{name}</div>
                            <div class="tm-provider-desc" title={desc}>
                              {desc}
                            </div>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {draftConfig.provider === "ollama" && (
                    <>
                      <div class="tm-row stack">
                        <div class="tm-fields">
                          <div class="tm-field">
                            <label class="tm-field-label">{t.ollamaUrl}</label>
                            <div class="tm-inline">
                              <input
                                class="input"
                                value={draftConfig.ollama.baseUrl}
                                onInput={(e) =>
                                  setDraftConfig((p) => ({
                                    ...p,
                                    ollama: {
                                      ...p.ollama,
                                      baseUrl: (e.target as HTMLInputElement).value,
                                    },
                                  }))
                                }
                              />
                              <button
                                type="button"
                                class="btn btn-line"
                                disabled={checkingOllama}
                                onClick={() => void refreshOllamaStatus(draftConfig.ollama.baseUrl)}
                              >
                                <IconRefresh size={12} />
                                <span>{checkingOllama ? "..." : t.checkOllama}</span>
                              </button>
                            </div>
                          </div>

                          <div class="tm-field">
                            <label class="tm-field-label">{t.keepAliveLabel}</label>
                            <select
                              class="select"
                              value={draftConfig.ollama.keepAlive}
                              onChange={(e) =>
                                setDraftConfig((p) => ({
                                  ...p,
                                  ollama: {
                                    ...p.ollama,
                                    keepAlive: (e.target as HTMLSelectElement).value,
                                  },
                                }))
                              }
                            >
                              <option value="0">{t.keepAlive0}</option>
                              <option value="30s">{t.keepAlive30s}</option>
                              <option value="2m">{t.keepAlive2m}</option>
                              <option value="5m">{t.keepAlive5m}</option>
                            </select>
                          </div>
                        </div>

                        {ollamaStatus?.available ? (
                          <div class="tm-row" style={{ padding: "8px 0 0", minHeight: 0 }}>
                            <span class="tm-status">
                              <span class="tm-dot ok" />
                              <span>
                                Ollama {ollamaStatus.version ? `v${ollamaStatus.version}` : ""} ·{" "}
                                {ollamaStatus.runningModels.length === 0
                                  ? t.vramIdle
                                  : t.vramUsing(
                                      ollamaStatus.runningModels.map((m) => m.name).join(", "),
                                      totalVramMb,
                                    )}
                              </span>
                            </span>
                            <button
                              type="button"
                              class="btn btn-danger btn-sm"
                              disabled={ollamaStatus.runningModels.length === 0}
                              onClick={handleUnloadVram}
                            >
                              {t.unloadNow}
                            </button>
                          </div>
                        ) : (
                          <div class="tm-inline-alert">{t.ollamaOffline}</div>
                        )}

                        {pullState && pullState.status !== "idle" && (
                          <div>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: 12,
                              }}
                            >
                              <span class="mono">
                                {pullState.model} · {pullState.detail}
                              </span>
                              <span class="num">{pullState.percent}%</span>
                            </div>
                            <div class="tm-meter">
                              <span style={{ width: `${pullState.percent}%` }} />
                            </div>
                            {pullState.error && (
                              <div class="tm-card-err" style={{ margin: "8px 0 0" }}>
                                {pullState.error}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div class="tm-row stack">
                        <div class="tm-field-label">{t.recommendedModels}</div>
                        <div>
                          {RECOMMENDED_OLLAMA_MODELS.map((rm) => {
                            const isInstalled =
                              installedModelNames.has(rm.id) ||
                              installedModelNames.has(`${rm.id}:latest`);
                            const isSelected = draftConfig.ollama.model === rm.id;
                            return (
                              <div
                                key={rm.id}
                                class={`tm-model ${isSelected ? "active" : ""}`}
                              >
                                <div>
                                  <div class="tm-model-name">
                                    <span>{rm.label}</span>
                                    <span class="tm-tag">{rm.sizeHint}</span>
                                    {isInstalled && <span class="tm-tag ok">{t.installed}</span>}
                                  </div>
                                  <div class="tm-model-note">
                                    {effectiveLocale.startsWith("zh") ? rm.noteZh : rm.noteEn}
                                  </div>
                                </div>
                                <div>
                                  {isInstalled ? (
                                    <button
                                      type="button"
                                      class={`btn btn-sm ${isSelected ? "btn-accent" : "btn-line"}`}
                                      onClick={() =>
                                        setDraftConfig((p) => ({
                                          ...p,
                                          ollama: { ...p.ollama, model: rm.id },
                                        }))
                                      }
                                    >
                                      {isSelected ? t.inUse : t.useModel}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      class="btn btn-line btn-sm"
                                      disabled={
                                        !ollamaStatus?.available || pullState?.status === "pulling"
                                      }
                                      onClick={() => {
                                        setDraftConfig((p) => ({
                                          ...p,
                                          ollama: { ...p.ollama, model: rm.id },
                                        }));
                                        void handlePullModel(rm.id);
                                      }}
                                    >
                                      <IconDownload size={12} />
                                      <span>{t.pullModel}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div class="tm-inline" style={{ marginTop: 4 }}>
                          <input
                            class="input mono"
                            value={customModelInput || draftConfig.ollama.model}
                            placeholder={t.customModelPlaceholder}
                            onInput={(e) => {
                              const v = (e.target as HTMLInputElement).value;
                              setCustomModelInput(v);
                              setDraftConfig((p) => ({
                                ...p,
                                ollama: { ...p.ollama, model: v },
                              }));
                            }}
                          />
                          <button
                            type="button"
                            class="btn btn-line"
                            disabled={!ollamaStatus?.available || pullState?.status === "pulling"}
                            onClick={() =>
                              void handlePullModel(customModelInput || draftConfig.ollama.model)
                            }
                          >
                            <IconDownload size={12} />
                            <span>{t.pullModel}</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {draftConfig.provider === "public" && (
                    <div class="tm-row">
                      <div class="tm-row-title">Public Channel</div>
                      <div class="tm-row-control">
                        <select
                          class="select"
                          value={draftConfig.publicChannel.engine}
                          onChange={(e) =>
                            setDraftConfig((p) => ({
                              ...p,
                              publicChannel: {
                                engine: (e.target as HTMLSelectElement).value as
                                  | "google_gtx"
                                  | "mymemory",
                              },
                            }))
                          }
                        >
                          <option value="google_gtx">
                            Google Translate GTX (MyMemory fallback)
                          </option>
                          <option value="mymemory">MyMemory Public API</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {draftConfig.provider === "openai_compat" && (
                    <div class="tm-row stack">
                      <div class="tm-presets">
                        {[
                          ["DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat"],
                          ["OpenAI", "https://api.openai.com/v1", "gpt-4.1-mini"],
                          ["OpenRouter", "https://openrouter.ai/api/v1", "google/gemini-2.5-flash"],
                          ["LM Studio", "http://127.0.0.1:1234/v1", "local-model"],
                        ].map(([label, url, mdl]) => (
                          <button
                            key={label}
                            type="button"
                            class="btn btn-line btn-sm"
                            onClick={() =>
                              setDraftConfig((p) => ({
                                ...p,
                                openaiCompat: { ...p.openaiCompat, baseUrl: url, model: mdl },
                              }))
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div class="tm-fields">
                        <div class="tm-field">
                          <label class="tm-field-label">Base URL</label>
                          <input
                            class="input mono"
                            value={draftConfig.openaiCompat.baseUrl}
                            onInput={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                openaiCompat: {
                                  ...p.openaiCompat,
                                  baseUrl: (e.target as HTMLInputElement).value,
                                },
                              }))
                            }
                          />
                        </div>
                        <div class="tm-field">
                          <label class="tm-field-label">Model</label>
                          <input
                            class="input mono"
                            value={draftConfig.openaiCompat.model}
                            onInput={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                openaiCompat: {
                                  ...p.openaiCompat,
                                  model: (e.target as HTMLInputElement).value,
                                },
                              }))
                            }
                          />
                        </div>
                      </div>
                      <div class="tm-field">
                        <label class="tm-field-label">API Key</label>
                        <input
                          class="input mono"
                          type="password"
                          placeholder="sk-..."
                          value={draftConfig.openaiCompat.apiKey}
                          onInput={(e) =>
                            setDraftConfig((p) => ({
                              ...p,
                              openaiCompat: {
                                ...p.openaiCompat,
                                apiKey: (e.target as HTMLInputElement).value,
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                  )}

                  {draftConfig.provider === "gemini" && (
                    <div class="tm-row stack">
                      <div class="tm-fields">
                        <div class="tm-field">
                          <label class="tm-field-label">Gemini API Key</label>
                          <input
                            class="input mono"
                            type="password"
                            placeholder="AIza... (or GEMINI_API_KEY env)"
                            value={draftConfig.gemini.apiKey}
                            onInput={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                gemini: {
                                  ...p.gemini,
                                  apiKey: (e.target as HTMLInputElement).value,
                                },
                              }))
                            }
                          />
                        </div>
                        <div class="tm-field">
                          <label class="tm-field-label">Model</label>
                          <input
                            class="input mono"
                            placeholder="e.g. gemini-3.5-flash-lite"
                            value={draftConfig.gemini.model}
                            onInput={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                gemini: {
                                  ...p.gemini,
                                  model: (e.target as HTMLInputElement).value,
                                },
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {!isDirty && (
                    <div class="tm-row" style={{ minHeight: 48, justifyContent: "flex-end" }}>
                      <div />
                      <div class="tm-row-control">
                        <button
                          type="button"
                          class="btn btn-line btn-sm"
                          onClick={handleSaveSettings}
                        >
                          {t.saveBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 4: Cache & Safety */}
              <section id="sec-storage" class="tm-sec">
                <div class="tm-sec-head">
                  <h2 class="tm-sec-title">{tx.navStorage}</h2>
                  <p class="tm-sec-desc">{tx.descStorage}</p>
                </div>

                <div class="tm-group">
                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{tx.versionTitle}</div>
                      <div class="tm-row-desc">
                        <span class="mono">v{currentVersion}</span>
                        {updateCheck && updateCheck.ok && !updateCheck.hasUpdate && (
                          <span> · {tx.upToDate(updateCheck.currentVersion)}</span>
                        )}
                        {updateCheck && !updateCheck.ok && updateCheck.error && (
                          <span style={{ color: "var(--c-err)" }}> · {updateCheck.error}</span>
                        )}
                      </div>
                    </div>
                    <div class="tm-row-control">
                      <button
                        type="button"
                        class="btn btn-line btn-sm"
                        disabled={checkingUpdate || applyingUpdate}
                        onClick={() => void handleCheckUpdate()}
                      >
                        {checkingUpdate ? (
                          <span class="tm-spin" />
                        ) : (
                          <IconRefresh size={12} />
                        )}
                        <span>{checkingUpdate ? tx.checkingUpdate : tx.checkUpdate}</span>
                      </button>
                    </div>
                  </div>

                  {updateCheck && updateCheck.ok && updateCheck.hasUpdate && !updateDismissed && (
                    <div class="tm-row stack" style={{ background: "var(--c-accent-soft)" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          <div class="tm-row-title" style={{ color: "var(--c-accent-ink)" }}>
                            {tx.updateAvailable(updateCheck.latestVersion, updateCheck.currentVersion)}
                          </div>
                          {updateCheck.releaseNotes && (
                            <div class="tm-row-desc" style={{ whiteSpace: "pre-wrap" }}>
                              {updateCheck.releaseNotes}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            class="btn btn-ghost btn-sm"
                            disabled={applyingUpdate}
                            onClick={() => setUpdateDismissed(true)}
                          >
                            {tx.skipUpdate}
                          </button>
                          <button
                            type="button"
                            class="btn btn-line btn-sm"
                            disabled={applyingUpdate}
                            onClick={() => {
                              try {
                                void mcpApp.openLink({ url: updateCheck.releaseUrl });
                              } catch {
                                window.open(updateCheck.releaseUrl, "_blank");
                              }
                            }}
                          >
                            {tx.viewOnGithub}
                          </button>
                          <button
                            type="button"
                            class="btn btn-accent btn-sm"
                            disabled={applyingUpdate}
                            onClick={() => void handleApplyUpdate()}
                          >
                            {applyingUpdate ? (
                              <span class="tm-spin" />
                            ) : (
                              <IconDownload size={12} />
                            )}
                            <span>
                              {applyingUpdate ? tx.downloadingUpdate : tx.downloadUpdate}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div class="tm-row">
                    <div>
                      <div class="tm-row-title">{tx.cacheCountLabel(cacheCount)}</div>
                    </div>
                    <div class="tm-row-control">
                      <button
                        type="button"
                        class="btn btn-line btn-sm"
                        disabled={cacheCount === 0}
                        onClick={handleClearCache}
                      >
                        {t.clearCache}
                      </button>
                    </div>
                  </div>
                  <div class="tm-note">
                    <IconShield size={15} />
                    <span>{t.safetyDesc}</span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {isDirty && (
            <div class="tm-dirty" role="status">
              <span>{tx.unsaved}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  onClick={() => setDraftConfig(config)}
                >
                  {tx.discard}
                </button>
                <button
                  type="button"
                  class="btn btn-accent btn-sm"
                  onClick={handleSaveSettings}
                >
                  {t.saveBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LEVEL 2: Editorial Timeline Archive & Side-Pane Feed */
        <>
          <div class="tm-filter">
            <div class="tm-filter-inner">
              <div class="tm-filter-row">
                <select
                  class="select"
                  value={activeConvId}
                  onChange={(e) => {
                    const id = (e.target as HTMLSelectElement).value;
                    setActiveConvId(id);
                    setConfig((prev) => ({ ...prev, autoFollowLatestConversation: false }));
                    void mcpApp.callServerTool({
                      name: "tm_save_config",
                      arguments: { config: { autoFollowLatestConversation: false } },
                    });
                    void fetchState(id, false);
                  }}
                >
                  {conversations.length === 0 && <option value="">No conversations found</option>}
                  {conversations.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.thoughtCount}] {c.title}
                    </option>
                  ))}
                </select>

                <div class="tm-search">
                  <IconSearch size={14} />
                  <input
                    ref={searchInputRef}
                    class="input"
                    type="text"
                    value={searchQuery}
                    placeholder={t.searchPlaceholder}
                    onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
                  />
                  {!searchQuery && <span class="kbd">/</span>}
                </div>

                <button
                  type="button"
                  class="btn btn-line btn-icon"
                  style={{ height: 32, width: 32 }}
                  onClick={() => void fetchState()}
                  title="Refresh"
                >
                  <IconRefresh size={13} />
                </button>
              </div>

              <div class="tm-filter-meta">
                <span class="num">{t.stepsCount(thoughts.length, translatedCount)}</span>
                <div class="tm-filter-meta-right">
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    onClick={() => {
                      const next: Record<number, boolean> = {};
                      for (const g of turnGroups) next[g.turnIndex] = true;
                      setExpandedTurns(next);
                    }}
                  >
                    {t.expandAll}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    onClick={() => setExpandedTurns({})}
                  >
                    {t.collapseAll}
                  </button>
                  <label class="tm-follow">
                    <span class="switch switch-sm">
                      <input
                        type="checkbox"
                        checked={config.autoFollowLatestConversation}
                        onChange={(e) => {
                          const checked = (e.target as HTMLInputElement).checked;
                          setConfig((prev) => ({ ...prev, autoFollowLatestConversation: checked }));
                          void mcpApp.callServerTool({
                            name: "tm_save_config",
                            arguments: { config: { autoFollowLatestConversation: checked } },
                          });
                          if (checked) void fetchState("", false);
                        }}
                      />
                      <span class="switch-track" />
                    </span>
                    <span>{t.followLatest}</span>
                  </label>
                </div>
              </div>
            </div>

            {thoughts.length > 0 && (
              <div class="tm-progress-line" aria-hidden="true">
                <span style={{ width: `${overallPercent}%` }} />
              </div>
            )}
          </div>

          <div class="tm-scroll">
            <div class="tm-feed">
              {turnGroups.length === 0 ? (
                <div class="tm-empty">
                  <div class="tm-glyph">
                    <IconTranslate size={18} />
                  </div>
                  <div class="tm-empty-title">
                    {isSearching ? tx.noMatch(searchQuery) : t.emptyTitle}
                  </div>
                  {!isSearching && <div>{t.emptyDesc}</div>}
                </div>
              ) : (
                turnGroups.map((group) => {
                  const isOpen = isSearching || Boolean(expandedTurns[group.turnIndex]);
                  const groupTranslated = group.items.filter((i) =>
                    Boolean(translations[i.id]),
                  ).length;
                  const ringPct =
                    group.items.length > 0
                      ? Math.round((groupTranslated / group.items.length) * 100)
                      : 0;

                  return (
                    <section key={group.turnIndex} class="tm-turn">
                      <div class="tm-turn-head">
                        <button
                          type="button"
                          class="tm-turn-btn"
                          onClick={() =>
                            setExpandedTurns((prev) => ({
                              ...prev,
                              [group.turnIndex]: !prev[group.turnIndex],
                            }))
                          }
                        >
                          <span class={`tm-chev ${isOpen ? "open" : ""}`}>
                            <IconChevron size={13} />
                          </span>
                          <span class="tm-turn-no">
                            #{String(group.turnIndex).padStart(2, "0")}
                          </span>
                          <span class="tm-turn-prompt" title={group.userPromptPreview}>
                            {group.userPromptPreview || t.turnLabel(group.turnIndex)}
                          </span>
                          <span class="tm-turn-stat">
                            <span>
                              {groupTranslated}/{group.items.length}
                            </span>
                            <span
                              class="tm-ring"
                              style={{ "--p": String(ringPct) } as Record<string, string>}
                              aria-hidden="true"
                            />
                          </span>
                        </button>
                      </div>

                      <div class={`tm-collapse ${isOpen ? "open" : ""}`}>
                        <div class="tm-collapse-inner">
                          <div class="tm-timeline">
                            {group.items.map((item) => {
                              const tr = translations[item.id];
                              const isBusy = Boolean(translatingIds[item.id]);
                              const mode: DisplayMode = tr
                                ? displayModes[item.id] ||
                                  config.defaultDisplayAfterTranslate ||
                                  "translated"
                                : "original";
                              const errMsg = cardErrors[item.id];
                              const isFocused = focusedCardId === item.id;
                              const isCopied = copiedId === item.id;

                              return (
                                <article
                                  id={`card-${item.id}`}
                                  key={item.id}
                                  class={`tm-card ${tr ? "is-translated" : ""} ${
                                    isBusy ? "is-busy" : ""
                                  } ${isFocused ? "is-focused" : ""}`}
                                  onClick={() => setFocusedCardId(item.id)}
                                >
                                  <span class="tm-node" aria-hidden="true" />
                                  {isBusy && <div class="tm-shimmer" aria-hidden="true" />}

                                  <div class="tm-card-head">
                                    <div class="tm-card-meta">
                                      <span class="tm-step">Step #{item.stepIndex}</span>
                                      <span class="tm-sep" />
                                      <span>{formatTime(item.createdAt)}</span>
                                      <span class="tm-sep" />
                                      <span>{item.charCount} chars</span>
                                    </div>

                                    <div
                                      class="tm-card-actions"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {tr ? (
                                        <>
                                          <div class="tm-seg" data-i={String(modeIndex(mode))}>
                                            <span class="tm-seg-ind" aria-hidden="true" />
                                            <button
                                              type="button"
                                              class={`tm-seg-btn ${
                                                mode === "translated" ? "active" : ""
                                              }`}
                                              onClick={() =>
                                                setDisplayModes((p) => ({
                                                  ...p,
                                                  [item.id]: "translated",
                                                }))
                                              }
                                            >
                                              {t.modeTranslated}
                                            </button>
                                            <button
                                              type="button"
                                              class={`tm-seg-btn ${
                                                mode === "bilingual" ? "active" : ""
                                              }`}
                                              onClick={() =>
                                                setDisplayModes((p) => ({
                                                  ...p,
                                                  [item.id]: "bilingual",
                                                }))
                                              }
                                            >
                                              {t.modeBilingual}
                                            </button>
                                            <button
                                              type="button"
                                              class={`tm-seg-btn ${
                                                mode === "original" ? "active" : ""
                                              }`}
                                              onClick={() =>
                                                setDisplayModes((p) => ({
                                                  ...p,
                                                  [item.id]: "original",
                                                }))
                                              }
                                            >
                                              {t.modeOriginal}
                                            </button>
                                          </div>
                                          <button
                                            type="button"
                                            class="btn btn-ghost btn-sm btn-icon tm-quiet"
                                            disabled={isBusy}
                                            onClick={() => void handleTranslateOne(item, true)}
                                            title={t.retranslate}
                                          >
                                            {isBusy ? (
                                              <span class="tm-spin" />
                                            ) : (
                                              <IconRefresh size={12} />
                                            )}
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          class="btn btn-soft btn-sm"
                                          disabled={isBusy}
                                          onClick={() => void handleTranslateOne(item, false)}
                                        >
                                          {isBusy ? (
                                            <>
                                              <span class="tm-spin" />
                                              <span>{t.translating}</span>
                                            </>
                                          ) : (
                                            <>
                                              <IconTranslate size={12} />
                                              <span>{t.translate}</span>
                                            </>
                                          )}
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        class={`btn btn-ghost btn-sm btn-icon ${
                                          isCopied ? "" : "tm-quiet"
                                        }`}
                                        style={isCopied ? { color: "var(--c-ok)" } : undefined}
                                        onClick={() =>
                                          void handleCopyText(
                                            item.id,
                                            mode === "translated" && tr
                                              ? tr.translatedText
                                              : mode === "bilingual" && tr
                                                ? alignParagraphPairs(
                                                    item.thinking,
                                                    tr.translatedText,
                                                  )
                                                    .map((p) => `${p.translated}\n${p.original}`)
                                                    .join("\n\n")
                                                : item.thinking,
                                          )
                                        }
                                        title={isCopied ? t.copied : t.copy}
                                      >
                                        {isCopied ? <IconCheck size={13} /> : <IconCopy size={12} />}
                                      </button>
                                    </div>
                                  </div>

                                  <div class="tm-card-body">
                                    {mode === "bilingual" && tr ? (
                                      <BilingualView
                                        original={item.thinking}
                                        translated={tr.translatedText}
                                        highlightQuery={searchQuery}
                                      />
                                    ) : (
                                      <div
                                        key={mode}
                                        class={`tm-prose tm-swap ${
                                          mode === "original" ? "is-original" : ""
                                        } ${isBusy ? "is-pending" : ""}`}
                                      >
                                        {(mode === "translated" && tr
                                          ? tr.translatedText
                                          : item.thinking
                                        )
                                          .split(/\n{2,}/)
                                          .map((para, pi) => (
                                            <p key={pi}>
                                              {renderHighlighted(para, searchQuery)}
                                            </p>
                                          ))}
                                      </div>
                                    )}
                                  </div>

                                  {errMsg && <div class="tm-card-err">{errMsg}</div>}

                                  {(item.toolNames.length > 0 || tr) && (
                                    <div class="tm-card-foot">
                                      <div class="tm-tools">
                                        {item.toolNames.slice(0, 5).map((tn, ti) => (
                                          <span key={`${tn}-${ti}`} class="tm-tool">
                                            {tn}
                                          </span>
                                        ))}
                                        {item.toolNames.length > 5 && (
                                          <span class="tm-tool">+{item.toolNames.length - 5}</span>
                                        )}
                                      </div>
                                      {tr && (
                                        <div class="tm-prov">
                                          <span class="mono">
                                            {tr.provider}/{tr.model}
                                          </span>
                                          <span>·</span>
                                          <span>
                                            {tr.fromCache
                                              ? "cache"
                                              : `${(tr.elapsedMs / 1000).toFixed(2)}s`}
                                          </span>
                                          {tr.vramAction && !tr.fromCache && (
                                            <span class="tm-tag ok">{tr.vramAction}</span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {/* Keyboard Shortcut Sheet */}
      {showShortcuts && (
        <div class="tm-scrim" onClick={() => setShowShortcuts(false)}>
          <div class="tm-sheet" onClick={(e) => e.stopPropagation()}>
            <div class="tm-sheet-head">
              <span>{tx.shortcuts}</span>
              <button
                type="button"
                class="btn btn-ghost btn-sm btn-icon"
                title={tx.close}
                onClick={() => setShowShortcuts(false)}
              >
                <IconClose size={14} />
              </button>
            </div>
            <div class="tm-sheet-list">
              {[
                [tx.scSearch, ["/"]],
                [tx.scNav, ["J", "K"]],
                [tx.scTranslate, ["T"]],
                [tx.scMode, ["1", "2", "3"]],
                [tx.scExpand, ["E"]],
                [tx.scCollapse, ["C"]],
                [tx.scSave, ["Ctrl", "S"]],
                [tx.scHelp, ["?"]],
              ].map(([label, keys]) => (
                <div key={String(label)} class="tm-sheet-item">
                  <span>{label}</span>
                  <span class="tm-keys">
                    {(keys as string[]).map((k) => (
                      <kbd key={k} class="kbd">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div class="tm-toast" role="status">
          <IconCheck size={14} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

const root = document.getElementById("root");
if (root) {
  render(<ThreadMtApp />, root);
}
