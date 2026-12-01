# Thread-MT

> **Zero-Invasion, On-Demand Chain-of-Thought Translator for Google Antigravity**
>
> Keep native model reasoning untouched. **0 MB idle VRAM.** Click `[译 / Translate]` on any thought step to pull up a local AI model (auto-unloads GPU immediately via Ollama `keep_alive=0`), or switch seamlessly to free public channels / OpenAI-compatible APIs / Gemini API.

[简体中文说明](#-核心亮点中文) · [Why Zero-Invasion?](#-why-zero-invasion) · [Quick Install](#-quick-install) · [Engines & 0-VRAM Design](#-0-vram-on-demand-local-ai)

---

## ✨ Key Features

- **✦ Zero-Invasion Floating Badge Overlay (Windows UIA)** — A tiny 30 KB native companion window listens read-only via Windows UI Automation. Whenever you expand a `Thought for ...` block in Antigravity, a non-focus-stealing **`✦ 译`** floating badge softly appears right next to it. Click to pop up the translation right beside (or over) the thought block—**zero DOM injection, zero `app.asar` patching, zero account risk.**
- **100% Zero-Invasion Official MCP App** — Ships as a standard Antigravity plugin (`~/.gemini/config/plugins/thread-mt`) with a clean Level-1 **Settings Console** and Level-2 **Turn-Collapsed Thought Archive** + Side-Pane live feed. Read-only local transcript monitoring (`transcript_full.jsonl`) automatically reconstructs full untruncated thoughts even when scrolled.
- **Native Reasoning Quality Preserved** — Never forces the LLM to think in a non-native language. Thoughts stay in their original form until *you* click **Translate** on a specific step.
- **0 MB Idle VRAM Local AI (Ollama)** — Built-in support for dedicated compact translation models (`TranslateGemma 4B/12B`, `Qwen3 1.7B`, `Qwen2.5 3B`, or any custom tag like `hy-mt:1.8b`).
  - Live VRAM monitor + one-click **Release VRAM** button.
  - Configurable `keep_alive` (`0` = unload immediately after each translation; `30s` / `2m` / `5m`).
  - Built-in one-click model pull with live progress bar.
- **4-in-1 Swappable Backends**:
  1. **Local Ollama AI** (private, fast, 0 idle VRAM)
  2. **Free Public Channel** (Google Translate GTX with automatic MyMemory fallback — works out of the box with zero API keys)
  3. **OpenAI-Compatible API** (DeepSeek, OpenAI, OpenRouter, LM Studio, vLLM, etc.)
  4. **Gemini Native API** (`gemini-2.5-flash`, etc.)
- **Any Target Language** — Presets for Simplified Chinese, Traditional Chinese, Japanese, Korean, Spanish, French, German, Russian, English, plus any custom target language.
- **In-Place Toggle & Productivity Extras** — Click to replace original text and switch instantaneously between **`Translated` / `Bilingual` / `Original`**, search across original & translated traces, browse past sessions, and export bilingual Markdown reports in one click.

---

## 🛡️ Why Zero-Invasion?

| Approach | Modifies Antigravity App? | Intercepts Network Traffic? | Account Risk | Survives App Updates? |
| :--- | :---: | :---: | :---: | :---: |
| Client UI Injection / Mod | Yes | Sometimes | ⚠️ Possible | Breaks on updates |
| **Thread-MT (Official MCP App)** | **No** | **No** | **✅ Zero** | **✅ Yes** |

---

## 🚀 Quick Install

### Option A: One-Line Install via Antigravity CLI (Recommended)

 Pre-built bundles (`dist/`) are included in the repository so it works out of the box with zero build steps:

```bash
agy plugin install https://github.com/byKai-Q/Thread-MT
```

> Installed plugins automatically sync to the **Antigravity Desktop App** (**Customizations → Installed**).

### Option B: Build & Install from Source

#### Prerequisites
- **Node.js 18+**
- **Google Antigravity** (Desktop App / CLI / IDE)
- *(Optional)* **[Ollama](https://ollama.com)** if you want local 0-VRAM AI translation

```bash
git clone https://github.com/byKai-Q/Thread-MT.git
cd Thread-MT
npm install
npm run build:install
```

`npm run build:install` compiles the single-file server (`dist/server.cjs`) and self-contained UI (`dist/app.html`) and syncs the complete plugin bundle into:

```text
~/.gemini/config/plugins/thread-mt/
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/` without requiring a restart. Open **Thread-MT** from the **Side Pane `+` menu** (or ask your agent: *"Open Thread-MT"*).

---

## ⚡ 0-VRAM On-Demand Local AI

1. Install [Ollama](https://ollama.com).
2. Open **Thread-MT → ⚙ Settings → Local Ollama AI**.
3. Pick a recommended model such as **`translategemma:4b`** (~3.3 GB) or **`qwen3:1.7b`** (~1.4 GB) and click **Pull**.
4. Keep **`keep_alive = 0`** (default) — VRAM stays at **0 MB** while idle, spins up in ~1–2 seconds when you click **Translate**, and unloads immediately once done.

---

## 🇨🇳 核心亮点（中文）

- **100% 零侵入·零封号风险**：严格基于 Google Antigravity 官方 **MCP App 侧边栏插件**规范开发，仅只读监听本地 `transcript_full.jsonl` 日志。不改客户端、不注入 DOM、不劫持流量、不修改原生思维链提示词。
- **平时 0 显存 / 0 算力 / 0 Token**：默认展示原汁原味英文思维链，每条卡片右上角提供 **`[译]`** 按钮，点哪条才翻哪条；翻完直接覆盖原文，并支持 **`译文 / 双语 / 原文`** 一键秒切。
- **本地 AI 秒拉秒卸显存**：接入 Ollama `keep_alive=0` 机制，支持在插件设置页一键下载 `TranslateGemma 4B/12B`、`Qwen3 1.7B` 等专职翻译小模型，实时查看显存占用并一键释放。
- **四合一翻译通道 + 任意目标语种**：开箱即用的**公开免费通道**（免 Key）、**本地 Ollama**、**DeepSeek / OpenAI 兼容 API**、**Gemini 原生 API** 随时切换。

---

## 📄 License

[MIT](./LICENSE)
