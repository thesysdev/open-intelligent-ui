// UI copy for the app's own chrome (settings, composer, status rows, map
// controls) in the languages offered in Settings. Strings built into the
// OpenUI packages stay in the package's own language.

export type Locale = "zh" | "en";

export const LOCALE_STORAGE_KEY = "oiu:locale";

/** Language choices shown in Settings, each in its own language. */
export const LOCALE_OPTIONS: { id: Locale; label: string }[] = [
  { id: "zh", label: "简体中文" },
  { id: "en", label: "English" },
];

const zh = {
  "sidebar.settings": "设置",
  "welcome.title": "有什么可以帮你的？",

  "starters.kallax": "组装宜家 KALLAX",
  "starters.kallaxPrompt": "我刚买了宜家 KALLAX，能一步步教我组装吗？",
  "starters.sf": "规划旧金山一日游",
  "starters.sfPrompt": "我在旧金山待一天，帮我规划一条观光路线",
  "starters.kyoto": "十一月去京都",
  "starters.kyotoPrompt": "规划一趟十一月京都四日慢游，包含寺庙、庭园和地图",
  "starters.dinner": "规划晚餐菜单",
  "starters.dinnerPrompt": "帮我规划一份招待朋友的晚餐菜单，并附一份随人数调整的购物清单",
  "starters.lamb": "做慢烤羊肩",
  "starters.lambPrompt": "教我一步步做香草土豆慢烤羊肩",
  "starters.vest": "设计狗狗背心",
  "starters.vestPrompt": "为狗狗背心做一份情绪板，包含材质选项和颜色选择",
  "starters.dashboard": "制作销售仪表盘",
  "starters.dashboardPrompt": "用演示销售数据做一个分析仪表盘，带图表和一个假设情景滑块",
  "starters.drum": "玩转鼓机实验室",
  "starters.drumPrompt": "做一个可以玩的鼓机实验室：16 步音序器，带速度、摇摆和几个演奏打击垫",

  "settings.title": "设置",
  "settings.subtitle": "将聊天指向任意模型端点。模型端点会保存在服务器上，并在所有浏览器中生效。",
  "settings.categories.label": "设置分类",
  "settings.categories.appearance": "外观与语言",
  "settings.categories.model": "模型",
  "settings.categories.developer": "开发者",
  "settings.theme.title": "主题",
  "settings.theme.description": "选择日光、夜间，或跟随设备。选择保存在此浏览器中。",
  "settings.theme.system": "跟随系统",
  "settings.theme.light": "日光模式",
  "settings.theme.dark": "夜间模式",
  "settings.language.title": "语言选择",
  "settings.language.description": "选择界面显示语言。选择保存在此浏览器中。",
  "settings.language.label": "界面语言",
  "settings.inspector.title": "OpenUI 检查器",
  "settings.inspector.description": "在开发环境中显示或隐藏 OpenUI 检查器。检查器的主题会跟随当前主题设置。",
  "settings.inspector.show": "显示 OpenUI 检查器",
  "settings.inspector.showHint": "关闭后，页面角落里的检查器按钮会隐藏。",
  "settings.model.title": "模型端点",
  "settings.model.serverDefaultPrefix": "服务器默认模型为",
  "settings.model.serverVia": "（经由 {provider}）",
  "settings.model.serverDefaultSuffix": "。在下方保存会覆盖服务器上的此设置。",
  "settings.model.enterEndpoint": "输入模型服务商提供的端点和密钥。",
  "settings.protocol.label": "协议",
  "settings.protocol.openaiChat.description": "OpenAI、OpenRouter、DeepSeek、Ollama 及其他 OpenAI 兼容端点。",
  "settings.protocol.openaiResponses.description": "实现 OpenAI Responses API 的端点。",
  "settings.protocol.anthropic.description": "Claude 及 Anthropic 兼容端点。",
  "settings.baseUrl.label": "Base URL",
  "settings.baseUrl.hintAnthropic": "Anthropic 的 API 根地址。未填写 /v1 时会自动补上。",
  "settings.baseUrl.hintOpenAI": "OpenAI 兼容的 API 根地址，通常以 /v1 结尾。",
  "settings.apiKey.label": "API 密钥",
  "settings.apiKey.show": "显示 API 密钥",
  "settings.apiKey.hide": "隐藏 API 密钥",
  "settings.apiKey.hint": "保存在服务器上，只会发送到本应用的服务器用于调用你的端点。",
  "settings.model.label": "模型",
  "settings.model.placeholder": "例如 gpt-4.1-mini",
  "settings.model.loading": "加载中",
  "settings.model.loadModels": "加载模型",
  "settings.model.chooseListAria": "从列表中选择模型",
  "settings.model.chooseFrom": "从 {count} 个模型中选择",
  "settings.model.loadedHint": "已加载 {count} 个模型。选择一个，或输入模型 ID。",
  "settings.model.typeHint": "输入模型 ID，或从端点加载模型列表。",
  "settings.save": "保存",
  "settings.useServerDefault": "使用服务器默认",
  "settings.saved": "已保存。新消息将使用 {model}。",
  "settings.usingServerDefault": "正在使用服务器默认模型。",
  "settings.error.serverSaveFailed": "已保存到当前浏览器，但无法保存到服务器。请检查服务器是否可写。",
  "settings.error.serverClearFailed": "已清除当前浏览器设置，但无法清除服务器上的设置。",
  "settings.error.baseUrlFirst": "请先输入以 http:// 或 https:// 开头的 Base URL。",
  "settings.error.apiKeyFirst": "请先输入 API 密钥。",
  "settings.error.couldNotLoadModels": "无法加载模型列表。",
  "settings.error.modelsNotSupported": "该端点未提供模型列表接口（HTTP {status}）。请直接手动输入模型 ID。",
  "settings.error.modelsAuth": "API 密钥无效或没有权限读取模型列表。",
  "settings.error.modelsRateLimit": "请求过于频繁，请稍后再试。",
  "settings.error.modelsTimeout": "获取模型列表超时。",
  "settings.error.noModels": "端点未返回任何模型。请直接输入模型 ID。",
  "settings.error.protocol": "请选择协议。",
  "settings.error.baseUrlRequired": "请填写 Base URL。",
  "settings.error.baseUrlInvalid": "Base URL 必须以 http:// 或 https:// 开头。",
  "settings.error.apiKeyRequired": "请填写 API 密钥。",
  "settings.error.modelRequired": "请填写模型。",
  "settings.error.modelInvalid": "模型 ID 不能包含空格或特殊字符。",

  "agent.labels.defaultCategory": "产物",
  "agent.labels.workspaceToggle": "会话工作区",
  "agent.labels.all": "全部",
  "agent.labels.artifacts": "产物",
  "agent.labels.apps": "应用",

  "composer.defaultPrompt.files": "请阅读我上传的文件内容，并结合文件回答我的问题。",
  "composer.defaultPrompt.images": "请查看我上传的图片，并结合图片内容回答我的问题。",
  "composer.defaultPrompt.both": "请阅读我上传的文件和图片，并结合它们回答我的问题。",
  "composer.notice.maxFiles": "最多添加 {max} 个文件，请先移除部分文件。",
  "composer.notice.maxFilesIgnored": "最多添加 {max} 个文件，超出的 {count} 个已忽略。",
  "composer.notice.maxImagesIgnored": "最多添加 {max} 张图片，超出的 {count} 张已忽略。",
  "composer.chip.reading": "正在读取文件…",
  "composer.chip.readFailed": "读取失败",
  "composer.chip.image": "图片 · {size}",
  "composer.chip.text": "{size} · {chars} 字符",
  "composer.chip.truncated": " · 已截断",
  "composer.chip.removeAria": "移除文件 {name}",
  "composer.chip.removeTitle": "移除",
  "composer.hint.image": "图片会直接发给当前模型理解；若提示不支持图片，请到“设置”中切换支持视觉的模型（如 GPT-4o、Qwen-VL、Claude）。",
  "composer.attach.aria": "添加文件",
  "composer.attach.title": "添加文件（文本、代码、Office、PDF、图片）",
  "composer.input.placeholder": "输入消息，或点左侧回形针添加文件…",
  "composer.input.aria": "消息输入框",
  "composer.send": "发送消息",
  "composer.stop": "停止生成",

  "working.aria": "正在处理",
  "working.label": "正在处理",
  "working.hint.understanding": "正在理解你的问题",
  "working.hint.connecting": "正在整合信息",
  "working.hint.shaping": "正在组织答案",
  "working.hint.finishing": "正在做最后润色",
  "working.thinking": "思考过程",
  "working.live": "实时",

  "thinking.thinking": "正在思考…",
  "thinking.process": "思考过程",
  "thinking.thoughtFor": "思考了 {duration}",
  "thinking.chars": "{count} 字符",

  "attachment.imageAlt": "图片 {index}",
  "attachment.imageSent": "图片已随消息发送",
  "attachment.fileSent": "文件内容已随消息发送",

  "fileRead.empty": "文件为空",
  "fileRead.tooLarge": "文件超过 10 MB 上限",
  "fileRead.imageTooLarge": "图片过大，压缩后仍超出大小限制",
  "fileRead.pdfEmpty": "未从 PDF 中提取到文字（可能是扫描件图片）",
  "fileRead.officeEmpty": "未从文档中提取到文字（可能是空文档或纯图片内容）",
  "fileRead.textEmpty": "文件内容为空",
  "fileRead.unsupported": "暂不支持此类型，请选择文本、代码、CSV/JSON、PDF、Word/Excel/PPT 或图片文件",
  "fileRead.failed": "读取文件失败",
  "fileRead.decodeFailed": "图片解码失败",
  "fileRead.parseFailed": "{kind} 解析失败（HTTP {status}）",
  "fileRead.kind.pdf": "PDF",
  "fileRead.kind.office": "Office 文档",

  "map.aria": "地图",
  "map.filterAria": "筛选地点",
  "map.allPlaces": "全部地点",
  "map.showAll": "显示所有地点",
  "map.about": "关于此地图",
  "map.collapse": "收起",
  "map.expand": "展开",
  "map.note": "拖动浏览，使用 + 和 − 缩放。选择地点可高亮显示。",
  "map.routeStreet": "路线沿街道行进（OSRM / OpenStreetMap，驾车模式）；仅为概览，不提供逐步导航。",
  "map.routeOverview": "路线按顺序连接各地点。街道路线正在加载或不可用。",
  "map.routeStatus.street": "街道路线已加载。",
  "map.routeStatus.overview": "街道路线不可用，显示直线连接。",
  "map.routeStatus.loading": "街道路线加载中。",
  "map.overview": "路线概览",
  "map.tilesError": "地图瓦片暂时不可用，地点仍会显示。",
} as const;

export type MessageKey = keyof typeof zh;

const en: Record<MessageKey, string> = {
  "sidebar.settings": "Settings",
  "welcome.title": "What can I help with?",

  "starters.kallax": "Build an IKEA KALLAX",
  "starters.kallaxPrompt": "I just bought an IKEA KALLAX. Can you walk me through building it?",
  "starters.sf": "Plan a day in San Francisco",
  "starters.sfPrompt": "I'm in San Francisco for a day, plan a sightseeing route for me",
  "starters.kyoto": "Visit Kyoto in November",
  "starters.kyotoPrompt": "Plan a slow four-day trip to Kyoto in November, with temples, gardens and a map",
  "starters.dinner": "Plan a dinner menu",
  "starters.dinnerPrompt": "Plan a dinner menu for friends, with a shopping list that scales with the number of guests",
  "starters.lamb": "Cook a slow-roasted lamb",
  "starters.lambPrompt": "Walk me through a slow-roasted lamb shoulder with potatoes and herbs",
  "starters.vest": "Design a dog vest",
  "starters.vestPrompt": "Make a moodboard for a dog vest, with material options and colour choices",
  "starters.dashboard": "Build a sales dashboard",
  "starters.dashboardPrompt": "Build an analytics dashboard over demo sales data, with a chart and a what-if scenario slider",
  "starters.drum": "Jam in a drum lab",
  "starters.drumPrompt": "Make a drum lab I can play: a 16-step sequencer with tempo, swing and a few performance pads",

  "settings.title": "Settings",
  "settings.subtitle": "Point the chat at any model endpoint. Model settings are saved on the server and apply in every browser.",
  "settings.categories.label": "Settings sections",
  "settings.categories.appearance": "Appearance & language",
  "settings.categories.model": "Model",
  "settings.categories.developer": "Developer",
  "settings.theme.title": "Theme",
  "settings.theme.description": "Choose light, dark, or follow your device. The choice is kept in this browser.",
  "settings.theme.system": "Follow system",
  "settings.theme.light": "Light mode",
  "settings.theme.dark": "Dark mode",
  "settings.language.title": "Language",
  "settings.language.description": "Choose the language used by the interface. The choice is kept in this browser.",
  "settings.language.label": "Interface language",
  "settings.inspector.title": "OpenUI Inspector",
  "settings.inspector.description": "Show or hide the OpenUI Inspector in development. Its theme follows the selected theme.",
  "settings.inspector.show": "Show OpenUI Inspector",
  "settings.inspector.showHint": "When off, the Inspector button in the corner is hidden.",
  "settings.model.title": "Model endpoint",
  "settings.model.serverDefaultPrefix": "The server default is",
  "settings.model.serverVia": " via {provider}",
  "settings.model.serverDefaultSuffix": ". Saving below overrides it on the server.",
  "settings.model.enterEndpoint": "Enter the endpoint and key your model provider gives you.",
  "settings.protocol.label": "Protocol",
  "settings.protocol.openaiChat.description": "OpenAI, OpenRouter, DeepSeek, Ollama and other OpenAI-compatible endpoints.",
  "settings.protocol.openaiResponses.description": "Endpoints that implement the OpenAI Responses API.",
  "settings.protocol.anthropic.description": "Claude and Anthropic-compatible endpoints.",
  "settings.baseUrl.label": "Base URL",
  "settings.baseUrl.hintAnthropic": "Anthropic's API root. /v1 is added if you leave it off.",
  "settings.baseUrl.hintOpenAI": "The OpenAI-compatible API root, usually ending in /v1.",
  "settings.apiKey.label": "API key",
  "settings.apiKey.show": "Show API key",
  "settings.apiKey.hide": "Hide API key",
  "settings.apiKey.hint": "Saved on the server and sent only to this app's server to call your endpoint.",
  "settings.model.label": "Model",
  "settings.model.placeholder": "e.g. gpt-4.1-mini",
  "settings.model.loading": "Loading",
  "settings.model.loadModels": "Load models",
  "settings.model.chooseListAria": "Choose a model from the list",
  "settings.model.chooseFrom": "Choose from {count} models",
  "settings.model.loadedHint": "{count} models loaded. Pick one or type a model id.",
  "settings.model.typeHint": "Type a model id, or load the list from the endpoint.",
  "settings.save": "Save",
  "settings.useServerDefault": "Use server default",
  "settings.saved": "Saved. New messages will use {model}.",
  "settings.usingServerDefault": "Using the server default.",
  "settings.error.serverSaveFailed": "Saved in this browser, but could not save to the server. Check that the server can write its config file.",
  "settings.error.serverClearFailed": "Cleared in this browser, but could not clear the server settings.",
  "settings.error.baseUrlFirst": "Enter a Base URL that starts with http:// or https:// first.",
  "settings.error.apiKeyFirst": "Enter an API key first.",
  "settings.error.couldNotLoadModels": "Could not load the model list.",
  "settings.error.modelsNotSupported": "This endpoint doesn't provide a model list (HTTP {status}). Type the model id manually.",
  "settings.error.modelsAuth": "The API key is invalid or cannot list models.",
  "settings.error.modelsRateLimit": "Too many requests. Try again later.",
  "settings.error.modelsTimeout": "Timed out fetching the model list.",
  "settings.error.noModels": "The endpoint returned no models. Type a model id instead.",
  "settings.error.protocol": "Choose a protocol.",
  "settings.error.baseUrlRequired": "Base URL is required.",
  "settings.error.baseUrlInvalid": "Base URL must start with http:// or https://.",
  "settings.error.apiKeyRequired": "API key is required.",
  "settings.error.modelRequired": "Model is required.",
  "settings.error.modelInvalid": "Model id cannot contain spaces or special characters.",

  "agent.labels.defaultCategory": "Artifacts",
  "agent.labels.workspaceToggle": "Thread workspace",
  "agent.labels.all": "All",
  "agent.labels.artifacts": "Artifacts",
  "agent.labels.apps": "Apps",

  "composer.defaultPrompt.files": "Please read the files I uploaded and answer my question based on them.",
  "composer.defaultPrompt.images": "Please look at the images I uploaded and answer based on them.",
  "composer.defaultPrompt.both": "Please read the files and images I uploaded and answer based on them.",
  "composer.notice.maxFiles": "You can attach up to {max} files. Remove some first.",
  "composer.notice.maxFilesIgnored": "You can attach up to {max} files; {count} extra were ignored.",
  "composer.notice.maxImagesIgnored": "You can attach up to {max} images; {count} extra were ignored.",
  "composer.chip.reading": "Reading file…",
  "composer.chip.readFailed": "Read failed",
  "composer.chip.image": "Image · {size}",
  "composer.chip.text": "{size} · {chars} chars",
  "composer.chip.truncated": " · truncated",
  "composer.chip.removeAria": "Remove file {name}",
  "composer.chip.removeTitle": "Remove",
  "composer.hint.image": "Images are sent directly to the current model. If it says images aren't supported, switch to a vision model in Settings (e.g. GPT-4o, Qwen-VL, Claude).",
  "composer.attach.aria": "Attach files",
  "composer.attach.title": "Attach files (text, code, Office, PDF, images)",
  "composer.input.placeholder": "Type a message, or use the paperclip to attach files…",
  "composer.input.aria": "Message input",
  "composer.send": "Send message",
  "composer.stop": "Stop generating",

  "working.aria": "Working",
  "working.label": "Working",
  "working.hint.understanding": "Understanding your request",
  "working.hint.connecting": "Connecting the pieces",
  "working.hint.shaping": "Shaping the answer",
  "working.hint.finishing": "Adding the finishing touches",
  "working.thinking": "Thinking process",
  "working.live": "live",

  "thinking.thinking": "Thinking…",
  "thinking.process": "Thinking process",
  "thinking.thoughtFor": "Thought for {duration}",
  "thinking.chars": "{count} chars",

  "attachment.imageAlt": "Image {index}",
  "attachment.imageSent": "Image sent with message",
  "attachment.fileSent": "File content sent with message",

  "fileRead.empty": "File is empty",
  "fileRead.tooLarge": "File exceeds the 10 MB limit",
  "fileRead.imageTooLarge": "Image is too large even after compression",
  "fileRead.pdfEmpty": "No text extracted from the PDF (it may be a scanned image)",
  "fileRead.officeEmpty": "No text extracted from the document (it may be empty or image-only)",
  "fileRead.textEmpty": "File content is empty",
  "fileRead.unsupported": "Unsupported type. Choose a text, code, CSV/JSON, PDF, Word/Excel/PPT, or image file.",
  "fileRead.failed": "Failed to read the file",
  "fileRead.decodeFailed": "Failed to decode the image",
  "fileRead.parseFailed": "{kind} parsing failed (HTTP {status})",
  "fileRead.kind.pdf": "PDF",
  "fileRead.kind.office": "Office document",

  "map.aria": "Map",
  "map.filterAria": "Filter places",
  "map.allPlaces": "All places",
  "map.showAll": "Show every place",
  "map.about": "About this map",
  "map.collapse": "Collapse",
  "map.expand": "Expand",
  "map.note": "Drag to explore and use + and − to zoom. Select a place to highlight it.",
  "map.routeStreet": "The line follows streets (OSRM / OpenStreetMap, driving profile); it is an overview, not turn-by-turn directions.",
  "map.routeOverview": "The line joins the places in order. Street routing is loading or unavailable.",
  "map.routeStatus.street": "Street route loaded.",
  "map.routeStatus.overview": "Street routing unavailable. Showing direct connections.",
  "map.routeStatus.loading": "Street route loading.",
  "map.overview": "Route overview",
  "map.tilesError": "Map tiles are temporarily unavailable. The places are still shown.",
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = { zh, en };

// Current locale for plain modules (file reading, etc.) outside React render.
let currentLocale: Locale = "zh";

export function getLocale(): Locale {
  return currentLocale;
}

export function setCurrentLocale(locale: Locale) {
  currentLocale = locale;
}

export function readSavedLocale(): Locale | null {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return raw === "zh" || raw === "en" ? raw : null;
  } catch {
    return null;
  }
}

export function writeSavedLocale(locale: Locale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Blocked storage: the choice applies to this page only.
  }
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = dictionaries[locale][key] ?? zh[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Translation using the current locale, for non-React modules. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return translate(currentLocale, key, params);
}
