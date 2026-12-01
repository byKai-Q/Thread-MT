import type { UiLang } from "../shared/types";

type Locale = Exclude<UiLang, "auto">;

export interface ExtraStrings {
  navOverlay: string;
  navLanguage: string;
  navEngine: string;
  navStorage: string;
  descOverlay: string;
  descLanguage: string;
  descEngine: string;
  descStorage: string;
  statusLabel: string;
  unsaved: string;
  discard: string;
  shortcuts: string;
  scSearch: string;
  scNav: string;
  scTranslate: string;
  scMode: string;
  scExpand: string;
  scCollapse: string;
  scHelp: string;
  scSave: string;
  noMatch: (q: string) => string;
  cacheCountLabel: (n: number) => string;
  close: string;
}

const ZH_CN: ExtraStrings = {
  navOverlay: "灵动浮标",
  navLanguage: "语言与风格",
  navEngine: "翻译引擎",
  navStorage: "缓存与安全",
  descOverlay: "在 Antigravity 里展开 Thought 时，旁边浮出翻译入口。",
  descLanguage: "界面语言、目标语种，以及译文读起来的口吻。",
  descEngine: "选择谁来翻译。本地模型平时不占显存，用时才加载。",
  descStorage: "译文只存在本机，随时可以清空。",
  statusLabel: "运行状态",
  unsaved: "有未保存的更改",
  discard: "放弃",
  shortcuts: "键盘快捷键",
  scSearch: "搜索",
  scNav: "上一条 / 下一条思考",
  scTranslate: "翻译当前条目",
  scMode: "切换 译文 / 双语 / 原文",
  scExpand: "展开全部轮次",
  scCollapse: "折叠全部轮次",
  scHelp: "显示快捷键",
  scSave: "保存设置",
  noMatch: (q) => `没有找到包含「${q}」的思考`,
  cacheCountLabel: (n) => `本机已缓存 ${n} 条译文`,
  close: "关闭",
};

const ZH_TW: ExtraStrings = {
  ...ZH_CN,
  navOverlay: "靈動浮標",
  navLanguage: "語言與風格",
  navEngine: "翻譯引擎",
  navStorage: "快取與安全",
  descOverlay: "在 Antigravity 展開 Thought 時，旁邊浮出翻譯入口。",
  descLanguage: "介面語言、目標語種，以及譯文的口吻。",
  descEngine: "選擇由誰翻譯。本機模型平時不佔顯存，用時才載入。",
  descStorage: "譯文只存在本機，隨時可以清空。",
  statusLabel: "執行狀態",
  unsaved: "有未儲存的變更",
  discard: "捨棄",
  shortcuts: "鍵盤快捷鍵",
  scSearch: "搜尋",
  scNav: "上一條 / 下一條思考",
  scTranslate: "翻譯目前條目",
  scMode: "切換 譯文 / 雙語 / 原文",
  scExpand: "展開全部輪次",
  scCollapse: "折疊全部輪次",
  scHelp: "顯示快捷鍵",
  scSave: "儲存設定",
  noMatch: (q) => `找不到包含「${q}」的思考`,
  cacheCountLabel: (n) => `本機已快取 ${n} 條譯文`,
  close: "關閉",
};

const EN: ExtraStrings = {
  navOverlay: "Floating badge",
  navLanguage: "Language & style",
  navEngine: "Engine",
  navStorage: "Cache & safety",
  descOverlay: "Shows a translate affordance next to expanded thoughts in Antigravity.",
  descLanguage: "Interface language, target language, and how translations should read.",
  descEngine: "Choose who translates. Local models stay out of VRAM until needed.",
  descStorage: "Translations are stored on this machine only.",
  statusLabel: "Status",
  unsaved: "Unsaved changes",
  discard: "Discard",
  shortcuts: "Keyboard shortcuts",
  scSearch: "Search",
  scNav: "Previous / next thought",
  scTranslate: "Translate focused thought",
  scMode: "Translated / Bilingual / Original",
  scExpand: "Expand all turns",
  scCollapse: "Collapse all turns",
  scHelp: "Show shortcuts",
  scSave: "Save settings",
  noMatch: (q) => `No thoughts match “${q}”`,
  cacheCountLabel: (n) => `${n} translations cached locally`,
  close: "Close",
};

const JA: ExtraStrings = {
  navOverlay: "フローティング",
  navLanguage: "言語とスタイル",
  navEngine: "翻訳エンジン",
  navStorage: "キャッシュと安全性",
  descOverlay: "Antigravity で Thought を開くと、横に翻訳ボタンを表示します。",
  descLanguage: "UI 言語、翻訳先、訳文の口調を設定します。",
  descEngine: "翻訳担当を選択。ローカルモデルは使う時だけ VRAM を使用します。",
  descStorage: "訳文はこの端末内にのみ保存されます。",
  statusLabel: "状態",
  unsaved: "未保存の変更があります",
  discard: "破棄",
  shortcuts: "キーボードショートカット",
  scSearch: "検索",
  scNav: "前 / 次の思考",
  scTranslate: "選択中を翻訳",
  scMode: "訳文 / 対訳 / 原文 を切替",
  scExpand: "すべて展開",
  scCollapse: "すべて折りたたむ",
  scHelp: "ショートカットを表示",
  scSave: "設定を保存",
  noMatch: (q) => `「${q}」に一致する思考はありません`,
  cacheCountLabel: (n) => `${n} 件の訳文をローカル保存中`,
  close: "閉じる",
};

const KO: ExtraStrings = {
  navOverlay: "플로팅 배지",
  navLanguage: "언어 및 스타일",
  navEngine: "번역 엔진",
  navStorage: "캐시 및 보안",
  descOverlay: "Antigravity에서 Thought를 펼치면 옆에 번역 버튼을 띄웁니다.",
  descLanguage: "인터페이스 언어, 대상 언어, 번역 어조를 설정합니다.",
  descEngine: "번역 담당을 선택합니다. 로컬 모델은 필요할 때만 VRAM을 사용합니다.",
  descStorage: "번역은 이 기기에만 저장됩니다.",
  statusLabel: "상태",
  unsaved: "저장되지 않은 변경 사항",
  discard: "취소",
  shortcuts: "키보드 단축키",
  scSearch: "검색",
  scNav: "이전 / 다음 사고",
  scTranslate: "선택 항목 번역",
  scMode: "번역문 / 이중언어 / 원문 전환",
  scExpand: "모두 펼치기",
  scCollapse: "모두 접기",
  scHelp: "단축키 보기",
  scSave: "설정 저장",
  noMatch: (q) => `“${q}”와 일치하는 사고가 없습니다`,
  cacheCountLabel: (n) => `로컬에 ${n}개 번역 캐시됨`,
  close: "닫기",
};

export function getExtraStrings(locale: Locale): ExtraStrings {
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
