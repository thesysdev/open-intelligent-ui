# Open Intelligent UI

**基于 [OpenUI](https://openui.com) 构建的、对 ChatGPT 中引入的「Intelligent UI」体验的开源实现。**

**[体验在线演示](https://www.openui.com/demo/intelligent-ui)**

**[English](./README.md)**

在 ChatGPT 的 Intelligent UI 中，像「规划旧金山一日游」这样的请求会返回一个可交互的回答（地图、照片和可编辑的行程），而不是纯文本。本仓库用开源组件复现了这一体验，使同类界面可以在任何应用中被构建、修改和发布。

[OpenUI](https://github.com/thesysdev/openui) 是一个生成式 UI（Generative UI）的开放标准。

> 本项目是独立项目，与 OpenAI 没有关联，也未获其认可。「Intelligent UI」指本演示所复现的 ChatGPT 功能。

## 演示视频

ChatGPT 的 Intelligent UI（左）与本项目（右）回答同一个请求。点击图片播放视频。

[![ChatGPT 与 OpenUI 并排对比，各自展示一条带照片和地图的旧金山一日游路线](docs/openui-chatgpt-comparison.jpg)](docs/openui-chatgpt-comparison.mp4)

## 演示包含的内容

模型以流式方式输出 OpenUI Lang 1.0，应用通过一组由模型自行编排的基础组件原语（primitives）来渲染它：组件中不固定任何布局。这些原语和 `@functions` 来自 [`@openuidev/intelligent-ui-library`](https://www.npmjs.com/package/@openuidev/intelligent-ui-library) 组件库，`src/lib/library.ts` 通过 `library.extend` 扩展了它，加入只有本应用才具备的能力：`SearchImage`、带 `MapMarker` 的 `Map` 以及 `@CopyToClipboard`。这些组件带有浅色和深色两套 token（设计变量），但只有 `/gallery`（以及基准测试的 `/preview`）会切换到深色；聊天界面只有浅色：

- **布局：** `Col`、`Row`、`Box`（背景、圆角、边框、尺寸、flex）、`Grid`、`Card`、`Carousel`（可滚动、带吸附效果的横行）、`Popover`、`Divider`、`Spacer`。
- **文本：** `Title`、`Text`（支持行内 **粗体**、*斜体*、`code`、链接）、`Caption`、`Label`、`Badge`、`Link`、`List` 和 `ListItem`（项目符号、编号、时间线）、`Markdown`。
- **输入：** `Button`、`IconButton`、`Pressable`、`Input`、`TextArea`、`Select`、`SegmentedControl`、`Slider`、`Checkbox`、`RadioGroup`、`DatePicker`、`Timer`（倒计时）、`Form`。每个输入组件的第一个参数就是它的值，通常是某个 `$变量`，供其他语句读取。
- **媒体与数据：** `SearchImage`（应用为查询搜索到的照片，类似 ChatGPT 由服务端解析的图片）、`Image`（给定 URL）、`Icon`（lucide 图标名）、`Table`（单元格可以是组件）、`Chart`（柱状图、折线图、面积图、饼图、环形图、散点图）、带 `MapMarker` 的 `Map`（基于 [MapLibre GL](https://maplibre.org)，支持类别筛选、展开、街道路线）以及 `YouTube`。
- **更多文本与趣味效果：** `Text` 接受混合了字符串和行内组件的列表；`Quote`、`Code`（可复制）和 `Math`（KaTeX）；`Flashcard`（翻卡）和 `Celebration`（条件变为真时播放彩带）。
- **绘图：** `Svg` 搭配 `G`、`Circle`、`Ellipse`、`Rect`、`Line`、`Path`、`Polyline`、`Polygon` 和 `SvgText`，其属性可接受表达式，因此状态可以驱动它们变化；`HtmlView` 会在沙箱化 iframe 中运行一个 HTML 页面（游戏、画布等）。

- **函数：** 在 1.0 内置函数之外，还有组件库提供的 59 个通用 `@functions`，因此回答可以用自身状态进行计算：列表（`@Append`、`@Remove`、`@Update`、`@Toggle`、`@Includes`、`@Range`、`@Chunk`、`@Shuffle` 等）、数值（`@Pow`、`@Random`、`@Clamp`、`@Percent`、分摊到分、能完全加总的 `@Allocate`、贷款计算 `@Payment`、单位换算 `@Convert`）、文本（`@Format`、`@Join`、`@Split`、`@Replace`、`@Capitalize`、`@Plural`、`@Duration`、`@Default`）、颜色（`@MixColor`）、日期（`@Today`、`@FormatDate`、`@AddDays`、`@AddMonths`、`@DaysBetween`、`@MonthsBetween`、`@StartOf`）以及用于仪表盘的数据函数（`@GroupBy`、`@Pivot`、`@Top`、`@Between`、`@Bucket`、`@Cumulative`、`@MovingAvg`、`@Change`、`@Histogram`、`@Stats`）。与 1.0 一样，参数不合法时调用会求值为 null。
- **动作：** `@CopyToClipboard(text)`，用于复制购物清单或分摊结果。

仅在开发环境可用的页面 `/gallery` 会渲染手写的程序：16 个 Intelligent UI 示例各有一个可用的回答（从 7 速自行车到街机游戏）、两个基于演示数据的仪表盘、提示词中给出的示例，以及覆盖每个组件的程序。

## 安装配置

需要 Node 24。

```bash
cp .env.example .env
npm install
npm run generate:apiKey   # 将 THESYS_API_KEY 写入 .env
npm run dev
```

打开 http://localhost:3000 并尝试：`I'm in San Francisco for a day, plan a sightseeing route for me`

| 变量 | 是否必需 | 用途 |
| --- | --- | --- |
| `THESYS_API_KEY` | 必需（除非直接使用其他 API） | OpenUI Cloud（Gateway）密钥，仅在服务端使用。 |
| `THESYS_MODEL` | 否 | `{provider}/{model}` 形式的 id。默认为 `openai/gpt-6.1-sol`。 |
| `THESYS_BASE_URL` | 否 | Gateway 的 Responses 端点。默认为 `https://api.thesys.dev/v1/embed`。 |
| `LLM_BASE_URL` | 否 | 直接使用任意兼容 OpenAI 的 Chat Completions API 替代 Cloud，例如 `https://openrouter.ai/api/v1`；参见[使用任意兼容 OpenAI 的 API](#使用任意兼容-openai-的-api)。 |
| `LLM_API_KEY` | 配合 `LLM_BASE_URL` | 该 API 的密钥。 |
| `LLM_MODEL` | 配合 `LLM_BASE_URL` | 该 API 提供的模型 id，例如 OpenRouter 上的 `openai/gpt-6.1-sol`。 |
| `LLM_REASONING_EFFORT` | 否 | 两条路径共用的推理强度。默认为 `low`（在 gpt-6.1-sol 上，产出首行 UI 的速度约快五倍，质量相同）；`default` 表示不发送该参数。 |
| `MODEL_PROVIDER` | 否 | 设为 `ollama` 即可使用本地模型替代 Gateway；参见[使用本地模型（Ollama）运行](#使用本地模型ollama运行)。 |
| `OLLAMA_MODEL` | 否 | 使用的 Ollama 模型。默认为 `qwen3.8:27b`。 |
| `OLLAMA_BASE_URL` | 否 | Ollama 的 OpenAI 兼容端点。默认为 `http://localhost:11434/v1`。 |

## 使用任意兼容 OpenAI 的 API

设置 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL` 即可跳过 OpenUI Cloud，直接调用模型，例如通过 OpenRouter：

```bash
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_API_KEY=sk-or-...
LLM_MODEL=openai/gpt-6.1-sol
```

此时 `/api/chat` 会在服务端根据同一个库规范与提示词选项（`generateSystemPrompt`）构建完整的 OpenUI 1.0 系统提示词，流式调用 Chat Completions，并将文本作为 Responses 事件转发，因此浏览器端无需任何改动。下文所述的 Ollama 变量是同一路径的快捷方式。输出按原样渲染：不包含 Cloud 的纠错步骤。

## 使用本地模型（Ollama）运行

本演示也可通过 [Ollama](https://ollama.com) 在本地模型上运行，无需 API 密钥。

通过 `OLLAMA_BASE_URL`，它可以配合任何兼容 OpenAI 的本地服务（Ollama、LM Studio）使用。

1. 安装 Ollama 并拉取模型。默认模型是 `qwen3.8:27b`（约 18 GB，建议内存 32 GB 或以上）；`gpt-oss:20b` 和 `qwen3:8b` 是更小的选择。

   ```bash
   ollama pull qwen3.8:27b
   ```

2. 为模型提供更大的上下文窗口。本应用的 OpenUI 提示词约 8,000 token，而 Ollama 默认窗口为 4,096，会静默截断提示词并导致输出损坏。可以以更大的默认值启动 Ollama：

   ```bash
   OLLAMA_CONTEXT_LENGTH=32768 ollama serve
   ```

   或者创建一个窗口更大的模型变体，并把它作为 `OLLAMA_MODEL` 使用：

   ```bash
   printf 'FROM qwen3.8:27b\nPARAMETER num_ctx 32768\n' > Modelfile
   ollama create qwen3.8-32k -f Modelfile
   ```

3. 在 `.env` 中设置 `MODEL_PROVIDER=ollama`（如需使用其他模型，同时设置 `OLLAMA_MODEL`），然后运行 `npm run dev`。

使用本地模型时的变化：

- **没有输出纠正。** Gateway 会校验并纠正生成的 OpenUI Lang；使用本地模型时，模型输出按原样渲染，因此模型越大效果越好。
- **速度取决于硬件。** Ollama 加载模型后的第一个请求需要读取整个提示词；后续请求会复用提示词，速度会快很多。对于推理模型，设置 `LLM_REASONING_EFFORT=low` 可显著减少等待时间。
## 工作原理

- **生成。** `/api/chat` 使用 `generateSystemPrompt({ cloud: true })` 调用 OpenUI Gateway 的 Responses API，因此 Gateway 会按照本应用的组件库校验并纠正生成的 OpenUI Lang。不会发送搜索工具：`SearchImage` 会自行查找照片（见下文「照片」一节），因此模型不会宣称正在搜索却什么也不显示。请求使用较低的推理强度（`LLM_REASONING_EFFORT`）。
- **Chat Completions。** OpenUI Gateway 也支持 Chat Completions API，OpenUI 两种都兼容。本示例使用 Responses API，因为 Gateway 的托管工具仅在该 API 中可用。已经基于 Chat Completions 构建的应用可以继续使用该协议，并在浏览器中配合 `openAIReadableStreamAdapter` 或 `openAIAdapter` 使用。
- **状态。** 输入组件绑定到 `$变量`（`Slider($price, 0, 100)`），任何读取这些变量的语句都会随用户操作而更新。按钮和 `Pressable` 会执行 `@Set`、`@Reset`、`@ToAssistant`、`@OpenUrl` 和 `@CopyToClipboard` 步骤。
- **可用的工具。** `src/lib/prompt-options.ts` 中的提示词选项（规则和示例）教会模型用能在页面中真正运行的工具来回答：列表和输入保存在 `$变量` 中，所有展示内容都由 `@functions` 基于它们计算得出，按钮则通过 `@Set` 修改它们，而不是把表单发回给助手。`@Each` 把列表映射为行，例如 `@Each(@Range(0, $years + 1), "y", {year: y, balance: $p * @Pow(1 + $r / 100, y)})`。
- **照片。** `SearchImage` 先向 `/api/wiki` 请求与查询同名的 Wikipedia 条目的首图，再向 `/api/image-search` 请求标题匹配的 Wikipedia 与 Wikimedia Commons 结果。
- **会话。** 会话和消息（包括用户在回答中输入或勾选的内容）保存在浏览器的 localStorage 中（`src/lib/chat-storage.tsx`），因此切换会话和重新加载后仍然保留。
- **地图数据。** 街道几何来自 `/api/street-route`，该接口会校验输入并缓存公共 OSRM 演示服务器驾车路线的结果：是道路概览，而非步行或公交路线。当该服务不可用时，改为绘制一条带标签的直线连接。
- **主题。** 回答的主题由组件库的 `ThemeProvider` 控制，每个页面将其设为浅色或深色模式。应用自身的组件（SearchImage、地图、教练和棋子）使用 `src/lib/components/theme.css` 中的 token，深色版本位于 `data-theme="dark"` 下。聊天外壳的样式在 `src/app/globals.css` 中。

## 项目结构

| 文件 | 用途 |
| --- | --- |
| `src/app/layout.tsx` | 根布局：页面元数据、Inter 字体和 `globals.css`。 |
| `src/app/page.tsx` | 聊天页面。使用组件库、主题、欢迎界面和起始提示词渲染 `AgentInterface`，并将其连接到 `/api/chat`。 |
| `src/app/globals.css` | 全局 CSS 重置。 |
| `src/app/api/chat/route.ts` | 聊天端点。校验请求，将对话转发给 OpenUI Cloud（或者，在设置 `LLM_BASE_URL` 或 Ollama 变量时，使用此处构建的提示词转发给任意兼容 OpenAI 的 API），并将响应流式返回。 |
| `src/app/api/street-route/route.ts` | 站点之间的街道几何（来自 OSRM），在服务端缓存。 |
| `src/app/api/wiki/route.ts` | Wikipedia 查询：条目的首图（及坐标），在服务端缓存。 |
| `src/app/api/image-search/route.ts` | 供 `SearchImage` 使用的照片搜索：先匹配 Wikipedia 首图，再查 Wikimedia Commons，在服务端缓存。 |
| `src/app/gallery/` | 仅开发环境可用的 `/gallery` 页面及其 OpenUI Lang 程序；`tool-programs.ts` 包含 16 个示例和仪表盘。 |
| `src/app/preview/` | 仅开发环境可用的页面，渲染由脚本传入的一个程序，用于基准测试截图。 |
| `src/lib/library.ts` | 应用的组件库：在 `@openuidev/intelligent-ui-library` 基础上扩展了 `SearchImage`、`Map`、`MapMarker` 和 `@CopyToClipboard`。 |
| `src/lib/actions.ts` | `@CopyToClipboard` 动作及其处理函数。 |
| `src/lib/demo-data.ts` | 供由 Query 驱动的仪表盘使用的演示数据工具（`get_orders`、`get_tickets`、`get_traffic`）：包括提供给提示词的规范说明和一个函数映射工具提供器。 |
| `src/lib/prompt-options.ts` | 提示词选项：组件库的规则和示例，其中照片和地图规则已针对 `SearchImage` 和 `Map` 改写，另有一个带演示数据工具的仪表盘变体。 |
| `src/lib/components/` | 应用自身的组件：`SearchImage`、`map/` 中的地图及其样式和 token。 |
| `src/generated/spec.json` | 在系统提示词中发送给 Gateway 的库规范。更改组件 schema 后，用 `npm run generate` 重新生成。 |
| `src/generated/system-prompt.txt` | 该库的完整系统提示词；`dashboard-system-prompt.txt` 额外加入了演示数据工具。用 `npm run prompt` 重新生成。 |
| `scripts/bench/` | 基准测试：16 个示例提示词和 8 个仪表盘提示词，针对模型运行并检查；参见[基准测试](#基准测试)。 |
| `docs/openui-chatgpt-comparison.mp4` | ChatGPT 与本项目的并排对比视频；`docs/openui-chatgpt-comparison.jpg` 是其 README 预览图。 |
| `.env.example` | 需要复制到 `.env` 的环境变量。 |

## 面向设计师

运行 `npm install && npm run dev`，然后打开 http://localhost:3000/gallery。它不需要 API 密钥：每个示例和组件都由手写程序渲染，右上角可切换浅色和深色。也请在手机宽度下检查。

- **组件** 来自 `@openuidev/intelligent-ui-library`，其样式也在该库中定义。应用自身的组件位于 `src/lib/components/`（`search-image.tsx`，由 `components.css` 提供样式，以及 `map/`），此外还有 `src/lib/coach/` 和 `src/lib/chess/` 中的教练与棋子组件。
- **Token**（颜色、字体、圆角、间距）位于 `src/lib/components/theme.css`，深色版本位于 `[data-theme="dark"]` 下。回答外围的聊天外壳样式在 `src/app/globals.css` 中。
- **`/gallery`** 是设计工作台：「Working tools」包含 16 个示例和两个仪表盘，「Components」中每个组件对应一个程序。

外观可以自由更改。但模型写出的内容必须保持可用，因此以下内容请保持不变；如果必须修改，请重新生成提示词（`npm run generate && npm run prompt`）并通知相关负责人：

- 组件和 `@function` 的名称、其参数的顺序，以及选项值，例如 Button 的 `"solid" | "outline" | "soft" | "ghost"`；
- 模型可使用的颜色名：`ink`、`muted`、`faint`、`surface`、`info`、`success`、`warning`、`danger`、`purple`、`pink`、`chart1` 至 `chart6`。

## 检查

```bash
npm run generate && npm run prompt   # 更改组件 schema、函数或提示词选项之后
npm test                             # 函数，以及每个 gallery 程序和提示词示例通过 1.0 解析器解析
npm run typecheck
npm run build
```

然后打开 `/gallery`（`npm run dev`），在浅色与深色之间切换，并在手机宽度下试用。

## 基准测试

`scripts/bench/run.mjs` 将 16 个示例提示词（配合 `system-prompt.txt`）和 8 个仪表盘提示词（配合 `dashboard-system-prompt.txt`）发送给任意兼容 OpenAI 端点上的模型，保存每个回答，用 1.0 解析器检查，标出库中不存在的 `@名称` 和组件，并通过 `/preview` 在 390 px 和 1280 px 下分别为浅色和深色模式截取每个回答的截图。密钥在运行时从环境变量读取。

```bash
npm run dev   # 在另一个终端中运行，用于截图
PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome-headless-shell \
  OPENROUTER_API_KEY=... npm run bench -- --model <id> --base-url https://openrouter.ai/api/v1 --key-env OPENROUTER_API_KEY
npm run bench -- --fake                 # 用手写程序代替模型
npm run bench -- --answers <dir>        # 重新检查并重新截图已保存的 <id>.oui 回答
```

结果保存在 `bench-out/<model>-<time>/`：`answers/`、`shots/`、`report.json` 和 `report.md`。其他选项：`--only id,id`、`--kind tool|dashboard`、`--widths`、`--no-shots`、`--concurrency`、`--temperature`、`--max-tokens`、`--app`。

## 许可证

[MIT](LICENSE)

## 皇室战争卡组教练（`/clash`）

`/clash` 处的第二个聊天页面，用实时卡牌 UI 回答皇室战争问题：卡组保存在 `$deck` 变量中，点按即可替换备选卡，还有圣水计量条和每次换卡都会重新计算的卡组健康检查，无需再次调用模型。

- 卡牌数据：`src/lib/coach/cards.ts`（手写的名称、圣水、稀有度、类型、角色表；可能落后于平衡性调整）。
- 组件：`src/lib/coach/components.tsx` 中的 `GameCard`、`ElixirMeter`、`DeckSummary`。
- 卡牌美术：`npm run cards:art` 将卡牌图片从 [RoyaleAPI/cr-api-assets](https://github.com/RoyaleAPI/cr-api-assets) 复制到 `public/cards/`（已加入 gitignore，属于 Supercell 同人内容）。Vercel 构建会先运行该命令（`vercel.json`），因此部署时无需提交美术资源也有图片可用。没有图片时，卡牌会回退为稀有度颜色和字母组合。
- 函数：`@Elixir`、`@CardInfo`、`@DeckStats`、`@CardsWith`、`@SwapCard`。
- 对战模拟：`DeckSim`（`src/lib/coach/sim.ts`）以固定种子模拟 150 场 3 分钟对局，分别对阵 8 种流派，包含圣水、循环的 4 张手牌以及应对各类威胁的卡牌选择经验规则，并与基准天梯卡组对比评分。每次换卡都会重新运行并显示变化。这只是简单模型，并非真实对局数据。
- 可玩竞技场：`Arena` 内嵌 `public/arena/`（沙箱化 iframe），让用户可以用当前卡组与流派 AI 对战：塔、河流与桥梁、圣水、循环手牌、法术、建筑和出兵建筑，3 分钟加时赛。`public/arena/cards.js` 中的单位属性是近似值。每次换卡都会用新卡组重新开始。
- 提示词：`src/lib/coach/prompt-options.ts`；API 路由 `src/app/api/clash/route.ts` 与 `/api/chat` 共用 `src/lib/chat-handler.ts`。
- 提示词：编辑 `src/lib/coach/prompt-options.ts`；`src/generated/coach-system-prompt.txt` 是它生成的完整提示词，保留用于阅读和审阅变更（路由在运行时构建相同的提示词）。
- 更改库或提示词之后：`npm run generate && npm run prompt`。

同人制作的演示，与 Supercell 没有关联，也未获其认可。

## 国际象棋教练（`/chess`）

`/chess` 处的聊天页面，用可玩的棋盘回答国际象棋问题：对局是 `$moves` 变量中的着法列表，棋盘、记录表和局面检查在每次走子时重新计算，无需再次调用模型。

- 棋盘模式：`view`（带箭头和高亮的棋图）、`free`（双方均可走子）、`computer`（执一方与内置小型引擎对弈，难度分简单、中等、困难）和 `line`（执一方走开局或残局题目的解答；棋盘会用另一方应对，拒绝错误的着法，并可给出提示）。
- 规则：[chess.js](https://github.com/jhlywa/chess.js) 负责校验着法、将军、将杀和和棋。`src/lib/chess/position.ts` 中的引擎是一个简短的 alpha-beta 搜索（子力、棋子位置表、吃子和将军），适合陪练和提示，而非深度分析。
- 组件：`src/lib/chess/components.tsx` 中的 `ChessBoard`、`MoveList`、`PositionSummary`、`EvalBar`、`ChessPiece`。棋子是 Unicode 字符，因此没有图片资源。
- 函数：`@Fen`、`@Position`、`@LegalMoves`、`@PlayMove`、`@LineProgress`、`@BestMove`、`@Score`。
- 提示词：编辑 `src/lib/chess/prompt-options.ts`（包含开局练习、陪练对局和残局题目三个示例）；`src/generated/chess-system-prompt.txt` 是它生成的完整提示词，保留用于阅读和审阅变更（路由在运行时构建相同的提示词）。API 路由为 `src/app/api/chess/route.ts`；`/preview?library=chess` 使用该库渲染程序。
- 更改库或提示词之后：`npm run generate && npm run prompt`。
