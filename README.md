# Thread-MT

> **告别 Google Antigravity 英文思维链黑箱 · 零侵入按需翻译插件**
>
> **让模型继续用英文思考（不降智），让你随时用中文看懂（不费眼）。** 不改客户端、不注入 DOM、0 封号风险，点击任意思考步骤旁的 **`[译]`** 即可原地翻译，支持免 Key 免费通道、Gemini API、DeepSeek 等 OpenAI 兼容接口及可选本地 Ollama。

[核心亮点](#-核心亮点) · [为什么选零侵入方案](#-为什么选择零侵入方案) · [快速安装](#-快速安装) · [四合一翻译引擎](#-四合一翻译引擎) · [English README](#english-overview)

<p align="center">
  <img src="./assets/demo-bilingual.jpg" alt="Thread-MT 零侵入悬浮徽章与逐句双语对照演示" width="880" />
</p>

---

## ✨ 核心亮点

- **Windows UIA 零侵入悬浮徽章**：内置仅 39 KB 的原生伴随小窗口，通过 Windows UI Automation **纯只读监听**界面状态。每当你在 Antigravity 中展开 `Thought for ...` 思考块，旁边就会轻巧浮现一个不抢焦点的 **`译`** 按钮，点一下即可在思考块旁弹出译文——**零 DOM 注入、零 `app.asar` 魔改、零封号风险**。
- **100% 遵循官方 MCP App 规范**：以标准 Antigravity 插件形式运行（`~/.gemini/config/plugins/thread-mt`），提供侧边栏实时信息流、双栏设置控制台与按轮次折叠的思考归档。通过只读监听本地 `transcript_full.jsonl` 日志，即使长对话页面折叠也能完整还原未截断的思考过程。
- **保留模型原生推理质量**：拒绝用“请用中文思考”的提示词污染上下文，让大模型保持最佳的原生英文推理水准；只有当你对某一步感兴趣、主动点击 **`[译]`** 时才触发翻译。
- **原地替换 · 逐句交错双语三态秒切**：翻译完成后支持在 **`译文` / `逐句双语对照`（中文一句 + 英文一句上下紧邻） / `原文`** 之间一键无缝切换；支持历史会话检索、全键盘快捷键操作（`/` 搜索、`J/K` 导航、`T` 翻译、`1/2/3` 切换模式）与一键导出双语 Markdown 报告。
- **支持任意目标语种、译文风格与按需更新**：内置简体中文、繁体中文、日语、韩语、法语、德语、俄语、西班牙语等预设，支持自然意译 / 严谨对照 / 极简要点 / 自定义提示词；设置页内置**检查 GitHub 新版本**功能，由你自主决定是否一键下载更新。

---

## 🛡️ 为什么选择零侵入方案？

| 方案对比 | 是否修改客户端文件 | 是否劫持网络流量 | 账号封禁风险 | Antigravity 更新后 |
| :--- | :---: | :---: | :---: | :---: |
| 注入脚本 / 魔改 `app.asar` | 是 | 部分拦截 | ⚠️ 存在风险 | 每次更新需重新打补丁 |
| **Thread-MT（官方 MCP 插件）** | **否** | **否** | **✅ 零风险** | **✅ 无缝兼容升级** |

---

## 🚀 快速安装

### 方式一：通过 Antigravity CLI 一键安装（推荐）

仓库已内置预编译产物（`dist/`），无需手动构建，一条命令开箱即用：

```bash
agy plugin install https://github.com/byKai-Q/Thread-MT
```

> 安装完成后会自动同步至 **Antigravity 桌面端**（可在 **Customizations → Installed** 中查看）。

### 方式二：从源码构建安装

#### 环境要求
- **Node.js 18+**
- **Google Antigravity**（桌面端 / CLI / IDE）
- *（可选）* **[Ollama](https://ollama.com)**（仅在需要离线本地模型翻译时安装）

```bash
git clone https://github.com/byKai-Q/Thread-MT.git
cd Thread-MT
npm install
npm run build:install
```

执行 `npm run build:install` 会自动打包服务端与前端界面，并将完整插件同步至：

```text
~/.gemini/config/plugins/thread-mt/
```

Antigravity 会自动识别该目录下的插件，无需重启即可生效。点击侧边栏 **`+` 菜单**打开 **Thread-MT**（或直接对 Agent 说：*“Open Thread-MT”*）。

---

## ⚡ 四合一翻译引擎

1. **公开免费通道（开箱即用）**：内置 Google Translate GTX（自动备选 MyMemory），**无需任何 API Key**，装好就能直接翻。
2. **云端大模型 API（强烈推荐）**：在 **Thread-MT → ⚙ Settings** 中填入 **Gemini 原生 API**（推荐 `gemini-2.5-flash-lite` / `gemini-3.5-flash-lite` 等轻量快模型，响应极快且成本几乎为零）或 **DeepSeek / OpenAI 兼容接口**（OpenRouter、LM Studio、vLLM 等），上下文理解更精准。
3. **可选本地 Ollama**：注重极致离线隐私的用户可安装 [Ollama](https://ollama.com)，在插件设置页一键拉取 `translategemma:4b`、`qwen3:1.7b` 等轻量翻译模型；默认开启 `keep_alive = 0`，翻译结束立即卸载模型释放显存，闲置时不占资源。

---

<a id="english-overview"></a>
<details>
<summary>🌐 <b>English Overview (Click to expand)</b></summary>

### Thread-MT — Zero-Invasion, On-Demand Chain-of-Thought Translator for Google Antigravity

Keep native English model reasoning untouched without modifying client files (`app.asar`) or injecting DOM scripts.

- **Zero-Invasion Architecture**: Built strictly as an official Antigravity MCP App (`~/.gemini/config/plugins/thread-mt`) paired with a read-only 38 KB Windows UI Automation floating badge. Zero traffic interception, zero account risk, and 100% compatible with app updates.
- **4-in-1 Swappable Engines**:
  1. **Free Public Channel** (Google Translate GTX + MyMemory fallback, zero API key required)
  2. **Gemini Native API** (`gemini-2.5-flash-lite`, `gemini-3.5-flash-lite`, etc.)
  3. **OpenAI-Compatible API** (DeepSeek, OpenAI, OpenRouter, LM Studio, vLLM, etc.)
  4. **Optional Local Ollama** (`translategemma:4b`, `qwen3:1.7b`, etc. with `keep_alive=0` auto-unload)
- **Quick Install**:
  ```bash
  agy plugin install https://github.com/byKai-Q/Thread-MT
  ```

</details>

---

## 📄 License

[MIT](./LICENSE)
