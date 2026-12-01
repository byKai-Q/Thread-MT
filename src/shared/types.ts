export type ProviderId = "ollama" | "public" | "openai_compat" | "gemini";

export type PublicChannelId = "google_gtx" | "mymemory";

export type DisplayMode = "translated" | "bilingual" | "original";

export type UiLang = "auto" | "zh-CN" | "zh-TW" | "en" | "ja" | "ko";

export type TranslationStyle = "natural" | "faithful" | "concise" | "custom";

export type OverlayPlacement = "beside" | "cover";

export interface UpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  repoUrl: string;
  releaseUrl: string;
  releaseNotes?: string;
  publishedAt?: string;
  checkedAt: string;
  error?: string;
}

export interface UpdateApplyResult {
  ok: boolean;
  updatedVersion?: string;
  updatedFiles?: string[];
  message?: string;
  error?: string;
}

export interface OverlayRuntimeStatus {
  supported: boolean;
  platform: string;
  enabled: boolean;
  running: boolean;
  pid?: number;
  binaryAvailable: boolean;
  bridgePort?: number;
  antigravityWindowFound: boolean;
  detectedThoughtCount: number;
  lastHeartbeatAt?: string;
  lastError?: string;
}

export interface ThreadMtConfig {
  provider: ProviderId;
  targetLang: string;
  customTargetLang: string;
  translationStyle: TranslationStyle;
  customSystemPrompt: string;
  defaultDisplayAfterTranslate: "translated" | "bilingual";
  autoFollowLatestConversation: boolean;
  pollIntervalMs: number;
  uiLang: UiLang;

  overlay: {
    enabled: boolean;
    placement: OverlayPlacement;
  };

  ollama: {
    baseUrl: string;
    model: string;
    /** "0" = unload from VRAM immediately after translation; "30s" | "2m" | "5m" */
    keepAlive: string;
    temperature: number;
  };

  publicChannel: {
    engine: PublicChannelId;
  };

  openaiCompat: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
  };

  gemini: {
    apiKey: string;
    model: string;
  };
}

export interface TranslationRecord {
  translatedText: string;
  provider: ProviderId;
  model: string;
  targetLang: string;
  elapsedMs: number;
  updatedAt: string;
  fromCache?: boolean;
  vramAction?: string;
}

export interface ThoughtEntry {
  id: string;
  conversationId: string;
  stepIndex: number;
  turnIndex: number;
  userPromptPreview: string;
  createdAt: string;
  thinking: string;
  charCount: number;
  toolNames: string[];
  cached?: TranslationRecord;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  updatedAtMs: number;
  thoughtCount: number;
  hasFullTranscript: boolean;
}

export interface OllamaModelInfo {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  family?: string;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface OllamaRunningModel {
  name: string;
  sizeVramBytes: number;
  sizeBytes: number;
  expiresAt: string;
}

export interface OllamaStatus {
  available: boolean;
  baseUrl: string;
  version?: string;
  installedModels: OllamaModelInfo[];
  runningModels: OllamaRunningModel[];
  error?: string;
}

export interface PullProgressState {
  model: string;
  status: "idle" | "pulling" | "done" | "error";
  detail: string;
  percent: number;
  completedBytes: number;
  totalBytes: number;
  error?: string;
  startedAt?: string;
}

export interface RecommendedModel {
  id: string;
  label: string;
  sizeHint: string;
  badge: string;
  noteZh: string;
  noteEn: string;
}

export const RECOMMENDED_OLLAMA_MODELS: RecommendedModel[] = [
  {
    id: "translategemma:4b",
    label: "TranslateGemma 4B",
    sizeHint: "~3.3 GB",
    badge: "Google 专职翻译 · 首选",
    noteZh: "Google 专为 55 语种翻译微调，技术语境精准，按需秒拉秒卸显存。",
    noteEn: "Google's dedicated 55-language MT model. Fast load & auto-unload.",
  },
  {
    id: "translategemma:12b",
    label: "TranslateGemma 12B",
    sizeHint: "~8.1 GB",
    badge: "高精度旗舰",
    noteZh: "12GB+ 显存推荐，复杂长链推理与架构术语译文极度自然。",
    noteEn: "Higher fidelity for complex reasoning traces (12GB+ VRAM).",
  },
  {
    id: "qwen3:1.7b",
    label: "Qwen3 1.7B",
    sizeHint: "~1.4 GB",
    badge: "极速轻量",
    noteZh: "超小体积冷启动不到 1 秒，低显存/核显机器也能飞速翻译。",
    noteEn: "Ultra-fast ~1s cold load, great for low-VRAM GPUs.",
  },
  {
    id: "qwen2.5:3b",
    label: "Qwen2.5 3B",
    sizeHint: "~1.9 GB",
    badge: "中英均衡",
    noteZh: "中文表达顺滑、指令遵循稳健，适合中英技术思维链精翻。",
    noteEn: "Balanced speed and fluent Chinese/English technical translation.",
  },
];

export interface LanguageOption {
  code: string;
  label: string;
  promptName: string;
}

export const TARGET_LANGUAGES: LanguageOption[] = [
  { code: "zh-CN", label: "简体中文 (Simplified Chinese)", promptName: "Simplified Chinese" },
  { code: "zh-TW", label: "繁體中文 (Traditional Chinese)", promptName: "Traditional Chinese" },
  { code: "ja", label: "日本語 (Japanese)", promptName: "Japanese" },
  { code: "ko", label: "한국어 (Korean)", promptName: "Korean" },
  { code: "es", label: "Español (Spanish)", promptName: "Spanish" },
  { code: "fr", label: "Français (French)", promptName: "French" },
  { code: "de", label: "Deutsch (German)", promptName: "German" },
  { code: "ru", label: "Русский (Russian)", promptName: "Russian" },
  { code: "en", label: "English", promptName: "English" },
  { code: "custom", label: "自定义语种 (Custom...)", promptName: "" },
];

export const DEFAULT_CONFIG: ThreadMtConfig = {
  provider: "public",
  targetLang: "zh-CN",
  customTargetLang: "",
  translationStyle: "natural",
  customSystemPrompt: "",
  defaultDisplayAfterTranslate: "translated",
  autoFollowLatestConversation: true,
  pollIntervalMs: 2500,
  uiLang: "auto",
  overlay: {
    enabled: true,
    placement: "beside",
  },
  ollama: {
    baseUrl: "http://127.0.0.1:11434",
    model: "translategemma:4b",
    keepAlive: "0",
    temperature: 0.1,
  },
  publicChannel: {
    engine: "google_gtx",
  },
  openaiCompat: {
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "",
    model: "deepseek-chat",
    temperature: 0.1,
  },
  gemini: {
    apiKey: "",
    model: "gemini-2.5-flash",
  },
};

export const UI_LANGUAGES: Array<{ code: UiLang; label: string }> = [
  { code: "auto", label: "Auto (Follow Antigravity / 跟随宿主语言)" },
  { code: "zh-CN", label: "简体中文" },
  { code: "zh-TW", label: "繁體中文" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
];
