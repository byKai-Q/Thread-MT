import type { UiLang } from "../shared/types";

export interface UiStrings {
  zeroInvasion: string;
  tabSettings: string;
  tabArchive: string;
  translate: string;
  translating: string;
  retranslate: string;
  translateAll: string;
  exportMd: string;
  followLatest: string;
  expandAll: string;
  collapseAll: string;
  searchPlaceholder: string;
  stepsCount: (total: number, done: number) => string;
  turnLabel: (n: number) => string;
  turnMeta: (steps: number, translated: number) => string;
  modeTranslated: string;
  modeBilingual: string;
  modeOriginal: string;
  translatedLabel: string;
  originalLabel: string;
  emptyTitle: string;
  emptyDesc: string;
  copy: string;
  copied: string;
  exported: string;
  saved: string;
  cacheCleared: string;
  allDoneToast: string;
  vramReleasedToast: string;
  settingsTitle: string;
  uiLangLabel: string;
  targetLang: string;
  customLangPlaceholder: string;
  styleLabel: string;
  styleNatural: string;
  styleFaithful: string;
  styleConcise: string;
  styleCustom: string;
  customPromptPlaceholder: string;
  displayAfter: string;
  overwriteOpt: string;
  bilingualOpt: string;
  providerTitle: string;
  ollamaName: string;
  ollamaDesc: (model: string, keepAlive: string) => string;
  publicName: string;
  publicDesc: string;
  openaiName: string;
  openaiDesc: (model: string) => string;
  geminiName: string;
  geminiDesc: (model: string) => string;
  ollamaUrl: string;
  keepAliveLabel: string;
  keepAlive0: string;
  keepAlive30s: string;
  keepAlive2m: string;
  keepAlive5m: string;
  checkOllama: string;
  unloadNow: string;
  vramIdle: string;
  vramUsing: (models: string, mb: number) => string;
  ollamaOffline: string;
  recommendedModels: string;
  installed: string;
  useModel: string;
  inUse: string;
  pullModel: string;
  customModelPlaceholder: string;
  saveBtn: string;
  cacheTitle: string;
  clearCache: string;
  safetyDesc: string;
  overlayTitle: string;
  overlayEnableLabel: string;
  overlayEnableHint: string;
  overlayPlacementLabel: string;
  overlayBesideOpt: string;
  overlayCoverOpt: string;
  overlayRestart: string;
  overlayRunning: (foundWin: boolean, count: number) => string;
  overlayStopped: string;
  overlayUnsupported: string;
  overlayTip: string;
}

const ZH_CN: UiStrings = {
  zeroInvasion: "0 侵入",
  tabSettings: "引擎与设置",
  tabArchive: "思维链汇总",
  translate: "译",
  translating: "翻译中...",
  retranslate: "重译",
  translateAll: "一键全译",
  exportMd: "导出 MD",
  followLatest: "跟随最新对话",
  expandAll: "全部展开",
  collapseAll: "全部折叠",
  searchPlaceholder: "搜索原文或译文关键词...",
  stepsCount: (total, done) => `共 ${total} 条思维链 · 已译 ${done} 条`,
  turnLabel: (n) => `第 ${n} 轮`,
  turnMeta: (steps, done) => `${steps} 条思考 · 已译 ${done}`,
  modeTranslated: "译文",
  modeBilingual: "双语",
  modeOriginal: "原文",
  translatedLabel: "译文",
  originalLabel: "原文 (Native Thought)",
  emptyTitle: "等待思维链到来",
  emptyDesc:
    "在对话中触发思考后，Antigravity 落盘的思维链会自动出现在这里。默认保持英文原文与 0 显存占用，点击「译」才按需翻译。",
  copy: "复制",
  copied: "已复制到剪贴板",
  exported: "已复制双语 Markdown 到剪贴板",
  saved: "配置已保存",
  cacheCleared: "翻译缓存已清空",
  allDoneToast: "当前对话已全部翻译",
  vramReleasedToast: "已释放本地显存",
  settingsTitle: "引擎与偏好设置",
  uiLangLabel: "插件界面语言",
  targetLang: "目标翻译语种",
  customLangPlaceholder: "输入任意语种名或代码，如 Thai / 粤语 / pt-BR",
  styleLabel: "译文表达风格（AI 引擎生效）",
  styleNatural: "自然意译 · 资深工程师母语口吻（推荐 · 去翻译腔）",
  styleFaithful: "严谨对照 · 贴合原文语序（适合双语精读）",
  styleConcise: "极简要点 · 提炼核心结论与排障步骤",
  styleCustom: "自定义系统提示词 (Custom System Prompt)",
  customPromptPlaceholder: "输入自定义 System Prompt（可用 {{targetLang}} 占位目标语种）",
  displayAfter: "翻译完成后默认展示方式",
  overwriteOpt: "覆盖原文（可随时一键切回双语/原文）",
  bilingualOpt: "中英双语对照",
  providerTitle: "翻译通道（4 选 1）",
  ollamaName: "本地 Ollama AI",
  ollamaDesc: (m, ka) => `当前: ${m || "未指定"} · keep_alive=${ka}`,
  publicName: "公开免费通道",
  publicDesc: "免 Key 开箱即用（Google GTX / MyMemory）",
  openaiName: "外部兼容 API",
  openaiDesc: (m) => `OpenAI 兼容接口 · 当前: ${m || "自定义模型"}`,
  geminiName: "Gemini 原生 API",
  geminiDesc: (m) => `直连 Google Gemini · 当前: ${m || "自定义模型"}`,
  ollamaUrl: "Ollama 服务地址",
  keepAliveLabel: "显存保活策略 (keep_alive)",
  keepAlive0: "0 — 翻完立刻卸载显存（平时 0 MB 占用）",
  keepAlive30s: "30s — 保留 30 秒方便连点，超时自动卸显存",
  keepAlive2m: "2m — 保留 2 分钟后自动卸载",
  keepAlive5m: "5m — 保留 5 分钟后自动卸载",
  checkOllama: "刷新状态",
  unloadNow: "立刻释放显存",
  vramIdle: "当前显存驻留：0 MB（空闲）",
  vramUsing: (models, mb) => `显存占用：${mb} MB (${models})`,
  ollamaOffline: "未检测到运行中的 Ollama（安装启动后即可按需拉起，或直接选用其他通道）",
  recommendedModels: "推荐专职翻译小模型（支持一键拉取）",
  installed: "已安装",
  useModel: "选用",
  inUse: "使用中",
  pullModel: "下载",
  customModelPlaceholder: "或输入任意模型名（如 hy-mt:1.8b）后点下载/选用",
  saveBtn: "保存配置",
  cacheTitle: "本地缓存与安全边界",
  clearCache: "清空缓存",
  safetyDesc:
    "Thread-MT 为 100% 官方 MCP App 侧边栏插件：仅只读本地日志文件，不修改反重力客户端、不拦截官方网络请求、不篡改原生思维链 Prompt，零封号风险。",
  overlayTitle: "灵动浮标模式（零侵入系统悬浮）",
  overlayEnableLabel: "展开 Thought for ... 时自动在旁浮现「✦ 译」小浮标",
  overlayEnableHint:
    "基于 Windows 原生无障碍辅助接口（UI Automation）与独立透明悬浮窗，不注入客户端前端、零封号风险。",
  overlayPlacementLabel: "点击浮标后译文弹出位置",
  overlayBesideOpt: "紧贴思考块旁弹出气泡（推荐 · 不遮挡原文）",
  overlayCoverOpt: "覆盖贴纸模式（直接盖在英文思考正文上方）",
  overlayRestart: "重启浮标",
  overlayRunning: (foundWin, count) =>
    foundWin
      ? `运行中 · 已锁定 Antigravity 窗口 · 当前检测到 ${count} 个展开思考块`
      : "运行中 · 切回 Antigravity 对话并展开 Thought for ... 即可自动浮现",
  overlayStopped: "未运行（开启上方开关并保存即可启动）",
  overlayUnsupported: "当前系统暂未内置原生悬浮窗，请使用右侧边栏实时陪聊模式",
  overlayTip:
    "小贴士：如果展开 Thought for ... 后未看到浮标，请确认在 Antigravity「设置 → 外观 → 无障碍（Screen Reader Mode）」已开启，或点击右侧重启浮标。",
};

const ZH_TW: UiStrings = {
  ...ZH_CN,
  tabSettings: "引擎與設定",
  tabArchive: "思維鏈彙總",
  translate: "譯",
  translating: "翻譯中...",
  retranslate: "重譯",
  translateAll: "一鍵全譯",
  exportMd: "匯出 MD",
  followLatest: "跟隨最新對話",
  expandAll: "全部展開",
  collapseAll: "全部折疊",
  searchPlaceholder: "搜尋原文或譯文關鍵字...",
  stepsCount: (total, done) => `共 ${total} 條思維鏈 · 已譯 ${done} 條`,
  turnLabel: (n) => `第 ${n} 輪`,
  turnMeta: (steps, done) => `${steps} 條思考 · 已譯 ${done}`,
  modeTranslated: "譯文",
  modeBilingual: "雙語",
  modeOriginal: "原文",
  translatedLabel: "譯文",
  settingsTitle: "引擎與偏好設定",
  uiLangLabel: "外掛介面語言",
  targetLang: "目標翻譯語種",
  displayAfter: "翻譯完成後預設顯示方式",
  overwriteOpt: "覆蓋原文（可隨時切回雙語/原文）",
  bilingualOpt: "雙語對照",
  providerTitle: "翻譯通道（4 選 1）",
  ollamaName: "本機 Ollama AI",
  ollamaDesc: (m, ka) => `目前: ${m || "未指定"} · keep_alive=${ka}`,
  publicName: "公開免費通道",
  publicDesc: "免 Key 開箱即用（Google GTX / MyMemory）",
  openaiName: "外部相容 API",
  openaiDesc: (m) => `OpenAI 相容介面 · 目前: ${m || "自訂模型"}`,
  geminiName: "Gemini 原生 API",
  geminiDesc: (m) => `直連 Google Gemini · 目前: ${m || "自訂模型"}`,
  saveBtn: "儲存設定",
  cacheTitle: "本機快取與安全邊界",
  clearCache: "清空快取",
  saved: "設定已儲存",
  cacheCleared: "翻譯快取已清空",
  copied: "已複製到剪貼簿",
  exported: "已複製雙語 Markdown 到剪貼簿",
};

const EN: UiStrings = {
  zeroInvasion: "Zero-Invasion",
  tabSettings: "Settings",
  tabArchive: "Thought Archive",
  translate: "Translate",
  translating: "Translating...",
  retranslate: "Retry",
  translateAll: "Translate All",
  exportMd: "Export MD",
  followLatest: "Follow latest chat",
  expandAll: "Expand All",
  collapseAll: "Collapse All",
  searchPlaceholder: "Search original or translated thoughts...",
  stepsCount: (total, done) => `${total} thought(s) · ${done} translated`,
  turnLabel: (n) => `Turn ${n}`,
  turnMeta: (steps, done) => `${steps} thought(s) · ${done} translated`,
  modeTranslated: "Translated",
  modeBilingual: "Bilingual",
  modeOriginal: "Original",
  translatedLabel: "Translation",
  originalLabel: "Original Thought",
  emptyTitle: "Waiting for Thought Traces",
  emptyDesc:
    "Thoughts from your Antigravity session will appear here automatically. Kept in original language with 0 VRAM idle usage—click Translate on demand.",
  copy: "Copy",
  copied: "Copied to clipboard",
  exported: "Exported bilingual Markdown to clipboard",
  saved: "Settings saved",
  cacheCleared: "Translation cache cleared",
  allDoneToast: "All steps already translated",
  vramReleasedToast: "VRAM released",
  settingsTitle: "Engine & Preferences",
  uiLangLabel: "Interface Language",
  targetLang: "Target Language",
  customLangPlaceholder: "Any language name or code (e.g. Thai, pt-BR)",
  styleLabel: "Translation Style (LLM Engines)",
  styleNatural: "Natural Idiomatic — Native senior engineer tone (Recommended)",
  styleFaithful: "Faithful — Closer to source phrasing for bilingual study",
  styleConcise: "Concise — Tight engineering summary per paragraph",
  styleCustom: "Custom System Prompt",
  customPromptPlaceholder: "Enter custom system prompt (use {{targetLang}} placeholder)",
  displayAfter: "Default View After Translation",
  overwriteOpt: "Replace Original (toggle Bilingual/Original anytime)",
  bilingualOpt: "Stacked Bilingual",
  providerTitle: "Translation Backend",
  ollamaName: "Local Ollama AI",
  ollamaDesc: (m, ka) => `Model: ${m || "unset"} · keep_alive=${ka}`,
  publicName: "Free Public Channel",
  publicDesc: "Zero-setup Google GTX / MyMemory",
  openaiName: "OpenAI-Compat API",
  openaiDesc: (m) => `Custom endpoint · Model: ${m || "custom"}`,
  geminiName: "Gemini Native API",
  geminiDesc: (m) => `Google Gemini API · Model: ${m || "custom"}`,
  ollamaUrl: "Ollama Base URL",
  keepAliveLabel: "VRAM Auto-Unload Policy (keep_alive)",
  keepAlive0: "0 — Unload VRAM immediately after each translation",
  keepAlive30s: "30s — Keep 30s for burst clicks, then auto-unload",
  keepAlive2m: "2m — Auto-unload after 2 minutes idle",
  keepAlive5m: "5m — Auto-unload after 5 minutes idle",
  checkOllama: "Refresh",
  unloadNow: "Release VRAM",
  vramIdle: "Active VRAM: 0 MB (Idle)",
  vramUsing: (models, mb) => `Active VRAM: ${mb} MB (${models})`,
  ollamaOffline: "Ollama not detected locally. Start Ollama or pick another engine.",
  recommendedModels: "Recommended MT Models (One-Click Pull)",
  installed: "Installed",
  useModel: "Use",
  inUse: "Active",
  pullModel: "Pull",
  customModelPlaceholder: "Or type any custom Ollama tag (e.g. hy-mt:1.8b)",
  saveBtn: "Save Settings",
  cacheTitle: "Cache & Safety Boundary",
  clearCache: "Clear Cache",
  safetyDesc:
    "Thread-MT is a 100% official MCP App plugin: read-only local transcript access, zero binary patching, zero traffic MITM, zero prompt interference.",
  overlayTitle: "Floating Badge Overlay (Zero-Invasion)",
  overlayEnableLabel: "Float a 「✦ Translate」 badge beside expanded Thought blocks",
  overlayEnableHint:
    "Powered by native Windows UI Automation + transparent overlay window. Zero DOM injection, zero account risk.",
  overlayPlacementLabel: "Popup Translation Placement",
  overlayBesideOpt: "Float beside the thought block (Recommended)",
  overlayCoverOpt: "Cover sticker over the original thought area",
  overlayRestart: "Restart Overlay",
  overlayRunning: (foundWin, count) =>
    foundWin
      ? `Running · Attached to Antigravity · ${count} expanded thought(s) detected`
      : "Running · Switch to an Antigravity chat and expand Thought for ... to trigger",
  overlayStopped: "Stopped (toggle on & save to launch)",
  overlayUnsupported: "Native overlay currently targets Windows; use Side Pane live view here.",
  overlayTip:
    "Tip: If the badge does not appear after expanding Thought for ..., ensure Accessibility / Screen Reader Mode is enabled in Antigravity Settings > Appearance.",
};

const JA: UiStrings = {
  zeroInvasion: "非侵襲",
  tabSettings: "エンジンと設定",
  tabArchive: "思考ログ一覧",
  translate: "翻訳",
  translating: "翻訳中...",
  retranslate: "再翻訳",
  translateAll: "一括翻訳",
  exportMd: "MD出力",
  followLatest: "最新の会話を追従",
  expandAll: "すべて展開",
  collapseAll: "すべて折りたたむ",
  searchPlaceholder: "原文または訳文を検索...",
  stepsCount: (total, done) => `全 ${total} 件 · 翻訳済 ${done} 件`,
  turnLabel: (n) => `ターン ${n}`,
  turnMeta: (steps, done) => `${steps} 件の思考 · 翻訳済 ${done}`,
  modeTranslated: "訳文",
  modeBilingual: "対訳",
  modeOriginal: "原文",
  translatedLabel: "翻訳",
  originalLabel: "原文 (Native Thought)",
  emptyTitle: "思考プロセスを待機中",
  emptyDesc:
    "Antigravity の思考ログが自動的に表示されます。待機時は VRAM 消費ゼロ、必要な項目だけ「翻訳」を押して翻訳できます。",
  copy: "コピー",
  copied: "クリップボードにコピーしました",
  exported: "対訳 Markdown をコピーしました",
  saved: "設定を保存しました",
  cacheCleared: "キャッシュを削除しました",
  allDoneToast: "すべて翻訳済みです",
  vramReleasedToast: "VRAM を解放しました",
  settingsTitle: "翻訳エンジンと設定",
  uiLangLabel: "UI 表示言語",
  targetLang: "翻訳先の言語",
  customLangPlaceholder: "任意の言語名またはコード（例: Thai, pt-BR）",
  styleLabel: "翻訳スタイル（AI エンジン向け）",
  styleNatural: "自然な意訳 · ネイティブ開発者の思考口調（おすすめ）",
  styleFaithful: "忠実訳 · 原文構造を維持（対訳精読向け）",
  styleConcise: "簡潔要約 · 重要ポイントのみ圧縮",
  styleCustom: "カスタム System Prompt",
  customPromptPlaceholder: "カスタムプロンプトを入力（{{targetLang}} が利用可能）",
  displayAfter: "翻訳後のデフォルト表示",
  overwriteOpt: "原文を上書き表示（対訳・原文へいつでも切替可）",
  bilingualOpt: "原文＋訳文の対訳表示",
  providerTitle: "翻訳バックエンド",
  ollamaName: "ローカル Ollama AI",
  ollamaDesc: (m, ka) => `モデル: ${m || "未設定"} · keep_alive=${ka}`,
  publicName: "無料パブリック翻訳",
  publicDesc: "APIキー不要（Google GTX / MyMemory）",
  openaiName: "OpenAI 互換 API",
  openaiDesc: (m) => `外部 API · モデル: ${m || "カスタム"}`,
  geminiName: "Gemini ネイティブ API",
  geminiDesc: (m) => `Google Gemini 直結 · モデル: ${m || "カスタム"}`,
  ollamaUrl: "Ollama サーバー URL",
  keepAliveLabel: "VRAM 自動解放ポリシー (keep_alive)",
  keepAlive0: "0 — 翻訳直後に VRAM を即解放（待機時 0 MB）",
  keepAlive30s: "30s — 30秒保持してから自動解放",
  keepAlive2m: "2m — 2分後に自動解放",
  keepAlive5m: "5m — 5分後に自動解放",
  checkOllama: "状態更新",
  unloadNow: "VRAM を即解放",
  vramIdle: "使用中 VRAM: 0 MB（待機中）",
  vramUsing: (models, mb) => `使用中 VRAM: ${mb} MB (${models})`,
  ollamaOffline: "ローカル Ollama が見つかりません。起動するか他のエンジンを選択してください。",
  recommendedModels: "おすすめ軽量翻訳モデル（ワンクリック取得）",
  installed: "導入済",
  useModel: "選択",
  inUse: "使用中",
  pullModel: "取得",
  customModelPlaceholder: "任意のモデルタグを入力（例: hy-mt:1.8b）",
  saveBtn: "設定を保存",
  cacheTitle: "キャッシュと安全性",
  clearCache: "キャッシュ削除",
  safetyDesc:
    "Thread-MT は公式 MCP App プラグインです。ローカルログの読み取り専用で、クライアント改変や通信傍受は一切行いません。",
  overlayTitle: "フローティング翻訳バッジ（非侵襲）",
  overlayEnableLabel: "Thought ブロック展開時に横へ「✦ 翻訳」バッジを自動表示",
  overlayEnableHint:
    "Windows 標準 UI Automation + 透過ウィンドウ方式。DOM 注入なし・安全設計。",
  overlayPlacementLabel: "訳文ポップアップの位置",
  overlayBesideOpt: "思考ブロックの横に表示（おすすめ）",
  overlayCoverOpt: "原文の上に重ねて表示",
  overlayRestart: "バッジ再起動",
  overlayRunning: (foundWin, count) =>
    foundWin
      ? `稼働中 · Antigravity を検出 · 展開中 ${count} 件`
      : "稼働中 · 会話画面で Thought for ... を開くと表示されます",
  overlayStopped: "停止中",
  overlayUnsupported: "現在 Windows 向け機能です（サイドパネルをご利用ください）",
  overlayTip:
    "ヒント: バッジが出ない場合は Antigravity の設定でアクセシビリティ機能を確認してください。",
};

const KO: UiStrings = {
  zeroInvasion: "무침습",
  tabSettings: "엔진 및 설정",
  tabArchive: "사고 체인 모음",
  translate: "번역",
  translating: "번역 중...",
  retranslate: "다시 번역",
  translateAll: "전체 번역",
  exportMd: "MD 내보내기",
  followLatest: "최신 대화 자동 추적",
  expandAll: "모두 펼치기",
  collapseAll: "모두 접기",
  searchPlaceholder: "원문 또는 번역문 검색...",
  stepsCount: (total, done) => `총 ${total}개 · 번역됨 ${done}개`,
  turnLabel: (n) => `턴 ${n}`,
  turnMeta: (steps, done) => `사고 ${steps}개 · 번역 ${done}`,
  modeTranslated: "번역문",
  modeBilingual: "이중언어",
  modeOriginal: "원문",
  translatedLabel: "번역",
  originalLabel: "원문 (Native Thought)",
  emptyTitle: "사고 로그 대기 중",
  emptyDesc:
    "대화의 사고 로그가 자동으로 표시됩니다. 대기 시 VRAM 점유율 0 MB이며 필요할 때만 번역을 클릭하세요.",
  copy: "복사",
  copied: "클립보드에 복사되었습니다",
  exported: "이중언어 Markdown이 복사되었습니다",
  saved: "설정이 저장되었습니다",
  cacheCleared: "번역 캐시가 삭제되었습니다",
  allDoneToast: "모든 항목이 이미 번역되었습니다",
  vramReleasedToast: "VRAM이 해제되었습니다",
  settingsTitle: "번역 엔진 및 환경설정",
  uiLangLabel: "인터페이스 언어",
  targetLang: "대상 번역 언어",
  customLangPlaceholder: "원하는 언어명 또는 코드 입력 (예: Thai, pt-BR)",
  styleLabel: "번역 스타일 (AI 엔진)",
  styleNatural: "자연스러운 의역 · 네이티브 엔지니어 어조 (추천)",
  styleFaithful: "원문 충실 · 이중언어 정독에 적합",
  styleConcise: "간결 요약 · 핵심 결론과 단계만 압축",
  styleCustom: "사용자 지정 System Prompt",
  customPromptPlaceholder: "커스텀 프롬프트 입력 ({{targetLang}} 변수 지원)",
  displayAfter: "번역 후 기본 표시 방식",
  overwriteOpt: "원문 덮어쓰기 (언제든 이중언어/원문 전환 가능)",
  bilingualOpt: "이중언어 함께 보기",
  providerTitle: "번역 엔진 선택",
  ollamaName: "로컬 Ollama AI",
  ollamaDesc: (m, ka) => `모델: ${m || "미지정"} · keep_alive=${ka}`,
  publicName: "무료 공개 채널",
  publicDesc: "API 키 불필요 (Google GTX / MyMemory)",
  openaiName: "OpenAI 호환 API",
  openaiDesc: (m) => `외부 호환 API · 모델: ${m || "사용자 지정"}`,
  geminiName: "Gemini 네이티브 API",
  geminiDesc: (m) => `Google Gemini API · 모델: ${m || "사용자 지정"}`,
  ollamaUrl: "Ollama 서버 주소",
  keepAliveLabel: "VRAM 자동 해제 정책 (keep_alive)",
  keepAlive0: "0 — 번역 즉시 VRAM 해제 (대기 시 0 MB)",
  keepAlive30s: "30s — 30초 유지 후 자동 해제",
  keepAlive2m: "2m — 2분 후 자동 해제",
  keepAlive5m: "5m — 5분 후 자동 해제",
  checkOllama: "새로고침",
  unloadNow: "VRAM 즉시 해제",
  vramIdle: "활성 VRAM: 0 MB (유휴)",
  vramUsing: (models, mb) => `활성 VRAM: ${mb} MB (${models})`,
  ollamaOffline: "로컬 Ollama가 실행 중이지 않습니다. 실행하거나 다른 엔진을 선택하세요.",
  recommendedModels: "추천 경량 번역 모델 (원클릭 다운로드)",
  installed: "설치됨",
  useModel: "선택",
  inUse: "사용 중",
  pullModel: "다운로드",
  customModelPlaceholder: "임의의 Ollama 모델 태그 입력 (예: hy-mt:1.8b)",
  saveBtn: "설정 저장",
  cacheTitle: "캐시 및 안전 보장",
  clearCache: "캐시 비우기",
  safetyDesc:
    "Thread-MT는 100% 공식 MCP App 플러그인으로 로컬 로그만 읽기 전용으로 접근하며 클라이언트 변조나 트래픽 가로채기를 하지 않습니다.",
  overlayTitle: "플로팅 번역 배지 (무침습 오버레이)",
  overlayEnableLabel: "Thought 블록을 펼칠 때 옆에 「✦ 번역」 배지 자동 표시",
  overlayEnableHint:
    "Windows 기본 UI Automation + 투명 오버레이 창 사용. DOM 주입 없음.",
  overlayPlacementLabel: "번역 팝업 위치",
  overlayBesideOpt: "사고 블록 옆에 표시 (추천)",
  overlayCoverOpt: "원문 위에 덮어쓰기 스타일로 표시",
  overlayRestart: "배지 재시작",
  overlayRunning: (foundWin, count) =>
    foundWin
      ? `실행 중 · Antigravity 감지됨 · 펼쳐진 사고 ${count}개`
      : "실행 중 · 대화창에서 Thought for ... 를 펼치면 자동 표시됩니다",
  overlayStopped: "중지됨",
  overlayUnsupported: "현재 Windows 전용 기능입니다 (사이드 패널을 이용해 주세요)",
  overlayTip:
    "팁: 배지가 보이지 않으면 Antigravity 설정 > 접근성 모드를 확인해 주세요.",
};

export function resolveUiLocale(
  pref: UiLang | string | undefined,
  hostLocale?: string,
): Exclude<UiLang, "auto"> {
  if (pref && pref !== "auto") {
    if (pref === "zh" || pref === "zh-CN") return "zh-CN";
    if (pref === "zh-TW") return "zh-TW";
    if (pref === "ja") return "ja";
    if (pref === "ko") return "ko";
    if (pref === "en") return "en";
  }
  const raw = (hostLocale || (typeof navigator !== "undefined" ? navigator.language : "en") || "en")
    .toLowerCase();
  if (raw.startsWith("zh-tw") || raw.startsWith("zh-hk") || raw.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (raw.startsWith("zh")) return "zh-CN";
  if (raw.startsWith("ja")) return "ja";
  if (raw.startsWith("ko")) return "ko";
  return "en";
}

export function getUiStrings(locale: Exclude<UiLang, "auto">): UiStrings {
  switch (locale) {
    case "zh-CN":
      return ZH_CN;
    case "zh-TW":
      return ZH_TW;
    case "ja":
      return JA;
    case "ko":
      return KO;
    default:
      return EN;
  }
}
