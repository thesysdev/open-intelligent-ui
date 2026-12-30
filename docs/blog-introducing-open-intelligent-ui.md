---
title: "Open Intelligent UI：用开源方式复刻 ChatGPT 的「智能界面」"
date: 2026-12-28
tags: [OpenUI, Generative UI, Next.js, React, AI, 开源项目]
summary: "一个基于 OpenUI 构建的开源项目，把 ChatGPT Intelligent UI 那种「可交互回答」的体验带进任何应用：模型流式输出界面描述语言，前端用组件库实时渲染成可操作的地图、图表、表单和小游戏。"
---

# Open Intelligent UI：用开源方式复刻 ChatGPT 的「智能界面」

在 ChatGPT 里问一句「我在旧金山待一天，帮我规划一条观光路线」，你得到的往往不再是一段纯文本，而是一个能直接操作的界面：地图、照片、可编辑的行程卡片，甚至能点按钮、拖滑块、实时重算预算。

这类体验通常被称为 **Intelligent UI**（智能界面），也是 **Generative UI**（生成式 UI）最直观的形态之一：模型输出的不只是文字，而是一段描述界面的程序；前端拿到这段程序后，用一套受控的组件把它渲染成真正的交互界面。

**Open Intelligent UI** 就是一个开源的复刻实现。它基于 [OpenUI](https://github.com/thesysdev/openui) 这个生成式 UI 开放标准，把「模型生成界面」的整条链路——提示词、流式协议、组件库、状态计算、服务端能力——都摆在明面上，方便你阅读、修改，并集成到自己的产品里。

项目地址：<https://github.com/sulan-hub/open-intelligent-ui>

> 说明：本项目是独立开源项目，与 OpenAI 没有关联，也未获其认可。「Intelligent UI」在这里指 ChatGPT 中同名功能所代表的交互形态。

---

## 它到底解决了什么问题

传统聊天机器人只有一条通道：用户发文本，模型回文本。想让它展示一个表格、一张图、一个可调参数的仪表盘，通常得靠 Markdown 或前端硬编码的卡片模板，交互性非常有限。

Open Intelligent UI 换了一种思路：

1. 模型不再直接写 HTML，而是输出 **OpenUI Lang 1.0**——一种受约束的、声明式的界面描述语言；
2. 前端用组件库解析并渲染这段语言，得到真正的 React 组件；
3. 界面里的输入组件绑定到 `$变量`，用户一操作，所有引用这些变量的表达式就地重算；
4. 复杂计算交给 `@functions` 完成，不需要把表单再发回给模型。

于是，一次模型调用就能生成一个「活着」的界面：滑块会改变图表，勾选会更新购物清单，按钮能复制内容、跳转链接，甚至能启动一局小游戏。

---

## 核心能力一览

### 1. 由模型自由编排的组件原语

项目没有把「行程卡片」「仪表盘」这类页面写死，而是提供一组基础原语，让模型自己组合：

- **布局**：`Col`、`Row`、`Box`、`Grid`、`Card`、`Carousel`、`Popover`、`Divider`、`Spacer`
- **文本**：`Title`、`Text`（支持行内粗体、斜体、代码、链接）、`Caption`、`Label`、`Badge`、`Link`、`List`、`Markdown`
- **输入**：`Button`、`IconButton`、`Pressable`、`Input`、`TextArea`、`Select`、`SegmentedControl`、`Slider`、`Checkbox`、`RadioGroup`、`DatePicker`、`Timer`、`Form`
- **媒体与数据**：`SearchImage`、`Image`、`Icon`、`Table`、`Chart`（柱状/折线/面积/饼图/环形/散点）、`Map` + `MapMarker`、`YouTube`
- **文本与趣味**：`Quote`、`Code`、`Math`（KaTeX）、`Flashcard`、`Celebration`
- **绘图**：`Svg` 系列原语（`G`、`Circle`、`Rect`、`Line`、`Path`、`Polyline`、`Polygon`、`SvgText`），属性支持表达式，可以被状态驱动
- **嵌入式页面**：`HtmlView`，在沙箱化 iframe 中运行一段 HTML，用来承载小游戏或 Canvas 应用

其中大部分来自 `@openuidev/intelligent-ui-library`，本项目通过 `library.extend` 扩展了只有自己才有的能力：`SearchImage`、带 `MapMarker` 的 `Map`、`Mermaid` 图表，以及 `@CopyToClipboard` 动作。

### 2. 59 个通用 `@functions`，让界面自己算

除了 OpenUI 1.0 的内置函数，组件库还提供了 59 个通用函数，覆盖：

- **列表**：`@Append`、`@Remove`、`@Update`、`@Toggle`、`@Includes`、`@Range`、`@Chunk`、`@Shuffle` 等
- **数值**：`@Pow`、`@Random`、`@Clamp`、`@Percent`、`@Allocate`、`@Payment`、`@Convert` 等
- **文本**：`@Format`、`@Join`、`@Split`、`@Replace`、`@Capitalize`、`@Plural`、`@Duration`、`@Default` 等
- **颜色与日期**：`@MixColor`、`@Today`、`@FormatDate`、`@AddDays`、`@AddMonths`、`@DaysBetween`、`@MonthsBetween`、`@StartOf`
- **数据聚合**：`@GroupBy`、`@Pivot`、`@Top`、`@Between`、`@Bucket`、`@Cumulative`、`@MovingAvg`、`@Change`、`@Histogram`、`@Stats`

参数不合法时，调用会求值为 `null`，不会让整个界面崩掉。配合 `@Each` 把列表映射成行，就能写出这样的程序：

```
@Each(@Range(0, $years + 1), "y", {year: y, balance: $p * @Pow(1 + $r / 100, y)})
```

一个复利计算器就此诞生，全部计算都在浏览器里完成。

### 3. 真正的交互状态

输入组件的第一个参数就是它的值，通常绑定到某个 `$变量`：

```
Slider($price, 0, 100)
```

按钮和 `Pressable` 可以执行 `@Set`、`@Reset`、`@ToAssistant`、`@OpenUrl`、`@CopyToClipboard` 等动作。比如点击「复制购物清单」，直接调用 `@CopyToClipboard` 把计算好的清单写入剪贴板，无需再请求模型。

### 4. 服务端能力：图片、地图、路线

- **`SearchImage`**：为查询词寻找照片。优先使用你在设置中配置的自定义图片搜索 API；没有配置时，依次尝试中国地区搜索引擎（百度、360、必应中国），再回退到 Wikipedia / Wikimedia Commons。所有请求都在服务端完成，带超时和短期缓存。
- **`Map` + `MapMarker`**：基于 [MapLibre GL](https://maplibre.org) 的地图，支持类别筛选、展开和街道路线。
- **`Mermaid`**：本地 Mermaid 组件，把模型给出的 Mermaid 文本绘制成流程图、时序图、状态图、甘特图等，样式随明暗主题切换。
- **`/api/street-route`**：向公共 OSRM 演示服务器请求驾车路线几何，服务端校验输入并缓存；服务不可用时退化为带标签的直线连接。

### 5. 模型接入非常灵活

项目默认走 OpenUI Cloud Gateway（Responses API），由 Gateway 负责校验和纠正模型生成的 OpenUI Lang。但它并不绑定任何一家服务：

- **任意 OpenAI 兼容 API**：设置 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` 即可直连，例如 OpenRouter；服务端会用同一份组件库规范和提示词选项构建完整的 OpenUI 系统提示词，再把文本流转发成 Responses 事件，浏览器端无需改动。
- **本地模型（Ollama）**：设置 `MODEL_PROVIDER=ollama` 即可，无需 API Key。默认模型是 `qwen3.8:27b`，也兼容 LM Studio 等本地 OpenAI 兼容服务。
- **界面内配置模型**：在应用的「设置 → 模型」中，可以直接填写协议（OpenAI Chat Completions / OpenAI Responses / Anthropic Messages）、Base URL、API Key 和模型 ID，还能拉取模型列表。配置会持久化到服务端，所有浏览器共享。
- **推理强度**：`LLM_REASONING_EFFORT` 默认 `low`，在保证界面质量的同时明显缩短首屏等待。

### 6. 文件附件与多模态输入

输入框支持附带文件：

- 文本、代码、JSON、CSV 等格式在浏览器端直接解码；
- PDF 与 Office 文档（docx / xlsx / pptx）通过 `/api/extract-file` 在服务端提取文本；
- 图片会压缩后作为视觉输入转发给模型。

每次最多 6 个文件、单文件 10 MB，提取文本按 24,000 字符截断。附件内容会嵌在用户消息里，后续追问仍保留上下文。

### 7. 中英双语与主题

界面文案支持简体中文和 English，可在设置中切换；主题支持跟随系统、日光、夜间三种模式。组件库自带浅色和深色两套设计 token，应用自己的组件（`SearchImage`、地图）使用 `src/lib/components/theme.css` 中的 token。

---

## 我在原项目基础上做了哪些改动

这个仓库 fork 自 OpenUI 的 Intelligent UI 示例，上游的核心能力（OpenUI Lang 渲染、组件库、`/gallery` 设计工作台、基准测试）都保留了下来。我在自己的 fork 里主要补了下面这些工程化与可用性方面的能力。

### 1. 模型配置系统（界面 + 服务端持久化）

- 在「设置 → 模型」里可以直接配置端点：支持 **OpenAI Chat Completions**、**OpenAI Responses**、**Anthropic Messages** 三种协议，填写 Base URL、API Key 和模型 ID。
- 粘贴完整 endpoint（如 `.../chat/completions`、`.../responses`、`.../messages`、`.../models`）会自动剥离后缀并按需补上 `/v1`，减少填错地址的概率。
- 「加载模型列表」通过服务端 `/api/models` 代理请求提供商的 `/models` 接口，绕开浏览器 CORS，并对 404、鉴权失败、限流、超时分别给出提示。
- 配置保存到服务端 `~/.openui-intelligent-ui/model-config.json`（可用 `OPENUI_MODEL_CONFIG_PATH` 覆盖），采用临时文件 + 重命名原子写入、权限 `0600`；重启后仍然生效，所有浏览器共享，也可以一键恢复服务端默认配置。
- 服务端的 `chat-handler` 原生支持 Anthropic Messages 协议，并把 Chat Completions / Anthropic 的流式输出统一转换成浏览器端已有的 Responses 事件流，前端无需改动。

### 2. 自定义图片搜索 API 与国内引擎回退

- 在「设置 → 图片搜索」中可开启自定义图片搜索 API：支持 `{query}`、`{key}`、`{limit}` 占位符的 URL、API Key、自定义请求头（Header 名和值）以及响应字段路径（如 `data.images`）。
- 搜索优先级调整为：**设置页自定义 API → `.env` 中的配置 → 国内引擎（百度、360、必应中国）→ Wikipedia / Wikimedia Commons**。自定义接口失败时会自动回退，不会让图片区域空着。
- 配置通过 `/api/image-search-config` 在服务端持久化；解析器兼容多种常见 JSON 结构，会过滤图标、logo、SVG 等无关结果，把已知 CDN 的 `http` 图片升级为 `https`，并带请求超时和 30 分钟结果缓存。

### 3. 中英双语

- 新增 `src/lib/i18n.ts`、`locale-context` 等，覆盖设置页、输入框、状态提示、地图控件等应用自有界面文案，可在设置中切换简体中文 / English，选择保存在 `localStorage`。
- 对 OpenUI 内置组件的部分文案也做了本地化处理（`builtin-messages` / `builtin-i18n`）。
- 输入框额外处理了中文输入法的组合输入状态：候选词确认时的 Enter 不会误触发发送。

### 4. 推理过程可视化

- 新增 `reasoning-adapter` 和 `reasoning-store`：以旁路方式监听响应流中的 `response.reasoning_text.delta`、`response.reasoning_summary_text.delta` 等事件，不改动上游解析逻辑；推理内容按线程归属，切换会话不会串台。
- Working 状态会实时显示模型的思考内容，回答开始输出后折叠进回答里的 Thinking 块。
- 直连 Chat Completions 时模型返回的 `reasoning_content` / `reasoning` 字段，以及 Anthropic 的 thinking 事件，也会被统一转换为 Responses 风格的推理事件，保证三种协议下体验一致。
- 为适配器、线程隔离和 chat-handler 推理转换补充了单元测试。

### 5. 切换会话不中断生成

上游的 `createChatStore` 在切换线程时会取消正在进行的请求，导致回答中途丢失。我通过 `scripts/patch-openui.mjs` 给 `@openuidev/react-headless` 打了个补丁，把聊天 store 改成按线程作用域管理运行：

- 切到别的会话时，当前回答继续在后台流式生成，切回来能恢复实时内容和停止按钮；
- 后台完成的回答通过存储钩子落盘；
- 删除线程时会中止它的运行。

脚本是幂等的，并挂在 `postinstall` / `dev` / `build` 上，安装依赖后自动生效。

### 6. 文件附件与多模态输入

- 用自定义的 `FileComposer` 替换内置输入框，增加附件按钮。
- 文本、代码、JSON、CSV 等格式在浏览器端直接解码；PDF 和 Office 文档（docx / xlsx / pptx）通过服务端 `/api/extract-file` 提取文本；图片压缩后作为视觉输入转发给模型。
- 附件内容以哨兵标记嵌在用户消息中，后续追问仍保留上下文；消息气泡里会渲染成文件卡片和图片缩略图，而不是把提取出的原始文本直接铺出来。
- 限制为每次最多 6 个文件、单文件 10 MB、单文件最多提取 24,000 字符。

### 7. OpenUI Inspector 与开发工具

- 在「设置 → 开发者」中增加 Inspector 开关（仅开发环境可见）。
- Inspector 小部件从 CDN 动态加载，主题跟随当前页面主题，避免把开发工具打包进生产构建。

### 8. 输出修复与兼容函数

- 新增 `program-repair.ts`：在渲染前对模型生成的 OpenUI Lang 做保守、幂等的修复，例如把 `@Min($a, 4)` 修正为 `@Min([$a, 4])`、补上漏写的 `$` 状态变量前缀、处理 `rows[$field]` 这类取列写法等；修复逻辑不会碰字符串字面量和注释，对已保存的历史对话同样生效。
- 增加兼容函数 `@Len` 和 `@SecondLast`，防止模型偶发调用未定义函数时整段表达式求值为 `null`。
- 新增行内数学公式渲染（`math-inline`），同时支持 Unicode 公式与 LaTeX（KaTeX）。

### 9. 测试补充

新增了多组 Vitest 测试，覆盖推理流适配器、线程作用域运行、chat-handler 推理转换、行内数学渲染和程序修复逻辑等，方便后续继续改动上游代码时做回归验证。

---

## 技术架构

### 技术栈

- **Next.js 16**（App Router）+ **React 19** + **TypeScript**
- **Node.js ≥ 24**
- OpenUI 相关包：`@openuidev/intelligent-ui-library`、`@openuidev/lang-core`、`@openuidev/react-lang`、`@openuidev/react-ui`、`@openuidev/react-headless`
- 其他：`openai` SDK、`maplibre-gl`、`katex`、`pdf-parse`、`mammoth`、`xlsx`、`fflate`、`zod`、`vitest`

### 一次对话的完整链路

1. **浏览器端**：`AgentInterface` 负责聊天外壳，`fetchLLM` 指向 `/api/chat`。发送请求时附带当前选择的模型配置（如果有）和线程 ID。
2. **`/api/chat`**：校验请求体和同源来源，整理对话（只保留 user / assistant 内容，限制 60 条消息和 12 MB 请求体），然后按环境变量或请求中的模型配置选择后端：
   - 默认：OpenUI Gateway 的 Responses API，`cloud: true` 让 Gateway 按组件库规范校验并纠正输出；
   - 直连：任意 OpenAI 兼容端点或 Ollama，由服务端用 `generateSystemPrompt` 现场构建提示词；
   - 也支持 Anthropic Messages 协议。
3. **流式返回**：模型输出被统一转换为 Responses 事件流回浏览器；推理内容会经过 `reasoning-adapter` 归属到对应线程，实时显示在 Working 状态里，并折叠进回答的思考块。
4. **渲染**：`RepairedAssistantMessage` 用 OpenUI 解析器渲染 OpenUI Lang，并通过 `program-repair.ts` 修复模型常见的书写错误——已保存的历史对话也能受益。
5. **交互**：输入组件更新 `$变量`，`@functions` 本地求值；需要服务端支持的动作（如自定义动作）走 `onAction`。
6. **持久化**：会话和消息（包括用户在回答里输入或勾选的内容）保存在浏览器 `localStorage` 中，刷新或切换会话后仍在。

### 目录结构速览

| 路径 | 作用 |
| --- | --- |
| `src/app/page.tsx` | 主聊天页与设置页 |
| `src/app/api/chat/route.ts` | 聊天端点 |
| `src/lib/chat-handler.ts` | 两种后端（Gateway / 直连）的统一处理 |
| `src/lib/library.ts` | 应用组件库：扩展 `SearchImage`、`Map`、`MapMarker`、`Mermaid`、`@CopyToClipboard` |
| `src/lib/prompt-options.ts` | 教模型写出可用界面的规则与示例 |
| `src/lib/image-search-service.ts` | 图片搜索：自定义 API → 国内引擎 → 国际来源 |
| `src/lib/components/` | 应用自有组件：搜索图片、地图、Mermaid 图表、文件输入框等 |
| `src/app/gallery/` | 仅开发环境可用的设计工作台 |
| `src/generated/` | 由 CLI 生成的库规范和系统提示词 |
| `scripts/bench/` | 基准测试脚本 |

---

## 快速开始

需要 Node.js 24。

```bash
cp .env.example .env
npm install
npm run generate:apiKey   # 将 THESYS_API_KEY 写入 .env
npm run dev
```

打开 <http://localhost:3000>，试试这个提示词：

> I'm in San Francisco for a day, plan a sightseeing route for me

### 常见环境变量

| 变量 | 说明 |
| --- | --- |
| `THESYS_API_KEY` | OpenUI Cloud Gateway 密钥（默认路径） |
| `THESYS_MODEL` | Gateway 模型，形如 `{provider}/{model}` |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | 直连任意 OpenAI 兼容 API |
| `LLM_REASONING_EFFORT` | 推理强度，默认 `low` |
| `MODEL_PROVIDER=ollama` | 使用本地 Ollama 模型 |
| `OLLAMA_MODEL` / `OLLAMA_BASE_URL` | Ollama 模型与端点 |
| `IMAGE_SEARCH_API_URL` 等 | 可选的自定义图片搜索 API |

使用 Ollama 时有一个容易踩的坑：OpenUI 提示词约 8,000 token，而 Ollama 默认上下文只有 4,096，会静默截断提示词导致输出损坏。需要以更大的上下文启动：

```bash
OLLAMA_CONTEXT_LENGTH=32768 ollama serve
```

---

## 给设计师和开发者的工作台

项目特意把「设计验证」做得很轻量：

- **`/gallery`（仅开发环境）**：不需要 API Key，就能看到 16 个手写的 Intelligent UI 示例、两个演示数据仪表盘，以及覆盖每个组件的程序。右上角可切换浅色/深色，也方便在手机宽度下检查。
- **`/preview`（仅开发环境）**：渲染脚本传入的单个程序，用于基准测试截图。
- **基准测试**：`scripts/bench/run.mjs` 会把 16 个示例提示词和 8 个仪表盘提示词发给任意 OpenAI 兼容模型，用 OpenUI 1.0 解析器检查输出，标出不存在的组件或函数，并在 390px / 1280px 下分别截取浅色和深色截图，结果输出为 `report.json` / `report.md`。

日常检查命令：

```bash
npm run generate && npm run prompt   # 修改组件 schema、函数或提示词选项后重新生成
npm test                             # 函数与 gallery 程序解析测试
npm run typecheck
npm run build
```

---

## 一些实现细节与安全考量

- **模型不会写 HTML**：所有输出都是受约束的 OpenUI Lang，渲染范围被限制在组件库内；`HtmlView` 则运行在沙箱化 iframe 中。
- **外链只允许 http(s)**：`@OpenUrl` 通过重写的 `window.open` 打开，自动加 `noopener,noreferrer`，`javascript:`、`data:` 之类的 URL 直接忽略。
- **API Key 留在服务端**：默认路径下密钥只存在于服务端环境变量；用户在设置中填写的模型配置虽然会随请求发送，但由服务端持久化保存，浏览器本地只作为缓存。
- **请求体与来源校验**：聊天端点检查同源来源，限制消息数量、请求体大小和输出 token 数。
- **服务端缓存**：Wikipedia、图片搜索、街道路线都有缓存与超时，避免上游变慢拖住页面。
- **提示词与规范由 CLI 生成**：组件 schema、函数或提示词选项变化后，用 `npm run generate && npm run prompt` 重新生成 `src/generated/` 下的文件，保证模型看到的规范与前端实现一致。

---

## 适合谁

- **想研究 Generative UI 的开发者**：从提示词、协议到渲染、状态、工具的完整链路都在一个仓库里，适合通读和改造。
- **想给产品加「可交互回答」的团队**：可以直接复用组件库和解析器，替换成自己的组件和业务函数。
- **设计师**：`/gallery` 是一个零成本的设计工作台，改 token、看效果、手机宽度验证都不需要密钥。

---

## 许可证

MIT License。

---

**参考链接**

- 项目仓库：<https://github.com/sulan-hub/open-intelligent-ui>
- OpenUI：<https://github.com/thesysdev/openui>
- OpenUI 官网：<https://openui.com>
- 在线演示：<https://www.openui.com/demo/intelligent-ui>
