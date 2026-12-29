"use client";
import "@/lib/crypto-polyfill";
import "@/lib/devtools";
import "@/lib/components/math-inline";
import "@openuidev/react-ui/styles/index.css";

import {
  AgentInterface,
  Button,
  fetchLLM,
  IconButton,
  Input,
  openAIConversationMessageFormat,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SwitchGroup,
  SwitchItem,
  useThemeModePreference,
  type AssistantMessageComponent,
  type ThemeModePreference,
} from "@openuidev/react-ui";
import type { ActionEvent } from "@openuidev/react-lang";
import {
  ChartColumn,
  ChefHat,
  Cpu,
  Dog,
  Drum,
  Eye,
  EyeOff,
  Hammer,
  Image as ImageIcon,
  MapPinned,
  Monitor,
  Moon,
  Palette,
  Plane,
  RefreshCw,
  Settings,
  Sun,
  UtensilsCrossed,
  Wrench,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { runLibraryAction } from "@/lib/actions";
import { withBase } from "@/lib/base-path";
import { localChatStorage, SaveMessages } from "@/lib/chat-storage";
import { AttachmentUserMessage } from "@/lib/components/attachment-user-message";
import { RepairedAssistantMessage } from "@/lib/components/assistant-message";
import { FileComposer } from "@/lib/components/file-composer";
import { FolderThreadList } from "@/lib/components/sidebar/thread-folders";
import { webUrl } from "@/lib/components/style";
import { WorkingStatus } from "@/lib/components/working-status";
import { LOCALE_OPTIONS, type MessageKey } from "@/lib/i18n";
import {
  imageSearchConfigErrorKey,
  normalizeImageSearchConfig,
  type ImageSearchApiConfig,
  type ImageSearchConfigErrorKey,
} from "@/lib/image-search-config";
import { fetchImageSearchConfig, saveImageSearchConfig } from "@/lib/image-search-settings";
import { Inspector } from "@/lib/inspector";
import { useShowInspector } from "@/lib/inspector-settings";
import { library } from "@/lib/library";
import { useLocale } from "@/lib/locale-context";
import {
  isHttpUrl,
  isModelProtocol,
  maskSecret,
  MODEL_PROTOCOLS,
  modelConfigErrorKey,
  normalizeBaseUrl,
  protocolOption,
  type ModelConfig,
  type ModelConfigErrorKey,
  type ModelProtocol,
} from "@/lib/model-config";
import { isValidModelId } from "@/lib/model-id";
import {
  fetchServerModelConfig,
  modelFetch,
  readModelConfig,
  saveServerModelConfig,
  writeModelConfig,
} from "@/lib/model-settings";
import { createReasoningStreamAdapter, tagResponseThread } from "@/lib/reasoning-adapter";
import { reasoning } from "@/lib/reasoning-store";
import { ThemeProvider } from "@openuidev/intelligent-ui-library";

// The chat opens @OpenUrl with a plain window.open of whatever URL the model wrote, and on
// openui.com this page shares its origin with the rest of the site. So only http(s) URLs open,
// in a new tab without an opener; a javascript: or data: URL does nothing.
if (typeof window !== "undefined") {
  const open = window.open.bind(window);
  window.open = (url?: string | URL) => {
    const safe = webUrl(String(url ?? ""));
    return safe ? open(safe, "_blank", "noopener,noreferrer") : null;
  };
}

// The examples OpenUI uses across its marketing: the homepage showcase (KALLAX, Kyoto),
// the README video (San Francisco) and the Intelligent UI blog posts (the rest).
const starterDefs: { displayKey: MessageKey; promptKey: MessageKey; icon: ReactNode }[] = [
  { displayKey: "starters.kallax", promptKey: "starters.kallaxPrompt", icon: <Hammer size={16} /> },
  { displayKey: "starters.sf", promptKey: "starters.sfPrompt", icon: <MapPinned size={16} /> },
  { displayKey: "starters.kyoto", promptKey: "starters.kyotoPrompt", icon: <Plane size={16} /> },
  { displayKey: "starters.dinner", promptKey: "starters.dinnerPrompt", icon: <UtensilsCrossed size={16} /> },
  { displayKey: "starters.lamb", promptKey: "starters.lambPrompt", icon: <ChefHat size={16} /> },
  { displayKey: "starters.vest", promptKey: "starters.vestPrompt", icon: <Dog size={16} /> },
  { displayKey: "starters.dashboard", promptKey: "starters.dashboardPrompt", icon: <ChartColumn size={16} /> },
  { displayKey: "starters.drum", promptKey: "starters.drumPrompt", icon: <Drum size={16} /> },
];

const baseLlm = fetchLLM({
  url: withBase("/api/chat"),
  streamAdapter: createReasoningStreamAdapter(),
  messageFormat: openAIConversationMessageFormat,
  // Adds the model chosen in Settings to each request; absent means the server default.
  fetch: modelFetch,
});

// Wraps the transport so each run's streamed reasoning is attributed to its
// thread (shown live in the Working indicator and folded into the answer's
// thinking block), and so the reasoning state resets on every new send.
const llm = {
  ...baseLlm,
  async send(params: Parameters<typeof baseLlm.send>[0]) {
    reasoning.begin(params.threadId);
    let response: Response;
    try {
      response = await baseLlm.send(params);
    } catch (error) {
      reasoning.finish(params.threadId);
      throw error;
    }
    if (response.ok && response.body) tagResponseThread(response, params.threadId);
    else reasoning.finish(params.threadId);
    return response;
  },
};

// Threads and messages persist in localStorage (created once, on the client).
const storage = typeof window === "undefined" ? undefined : localChatStorage();

// The chat sends @ToAssistant and opens @OpenUrl itself; every other action,
// such as the library's @CopyToClipboard, reaches onAction.
function onAction(event: ActionEvent) {
  void runLibraryAction(event);
}

// The built-in assistant message, plus repair of common model mistakes in the
// generated OpenUI Lang (see program-repair.ts), so stored chats benefit too.
const AssistantMessage: AssistantMessageComponent = ({ message }) => (
  <RepairedAssistantMessage message={message} library={library} onAction={onAction} />
);

// Pinned to the bottom of the sidebar. SidebarItem handles the collapsed rail
// (icon only, with a tooltip) and closing the drawer on mobile.
function SettingsButton() {
  const { t } = useLocale();
  return (
    <AgentInterface.SidebarItem icon={<Settings size="1em" strokeWidth={2} />} path="settings">
      {t("sidebar.settings")}
    </AgentInterface.SidebarItem>
  );
}

// Icon-only theme choices shown in Settings. The labels are read by assistive
// technology and on hover; the buttons themselves show only the icon.
const themeOptions: { id: ThemeModePreference; labelKey: MessageKey; icon: ReactNode }[] = [
  { id: "system", labelKey: "settings.theme.system", icon: <Monitor size="1em" strokeWidth={2} aria-hidden="true" /> },
  { id: "light", labelKey: "settings.theme.light", icon: <Sun size="1em" strokeWidth={2} aria-hidden="true" /> },
  { id: "dark", labelKey: "settings.theme.dark", icon: <Moon size="1em" strokeWidth={2} aria-hidden="true" /> },
];

type SettingsCategory = "appearance" | "model" | "search" | "developer";

const settingsCategories: { id: SettingsCategory; labelKey: MessageKey; icon: ReactNode }[] = [
  { id: "appearance", labelKey: "settings.categories.appearance", icon: <Palette size="1em" strokeWidth={2} aria-hidden="true" /> },
  { id: "model", labelKey: "settings.categories.model", icon: <Cpu size="1em" strokeWidth={2} aria-hidden="true" /> },
  { id: "search", labelKey: "settings.categories.search", icon: <ImageIcon size="1em" strokeWidth={2} aria-hidden="true" /> },
  { id: "developer", labelKey: "settings.categories.developer", icon: <Wrench size="1em" strokeWidth={2} aria-hidden="true" /> },
];

const protocolDescriptionKeys: Record<ModelProtocol, MessageKey> = {
  "openai-chat": "settings.protocol.openaiChat.description",
  "openai-responses": "settings.protocol.openaiResponses.description",
  anthropic: "settings.protocol.anthropic.description",
};

const configErrorKeys: Record<ModelConfigErrorKey, MessageKey> = {
  protocol: "settings.error.protocol",
  baseUrlRequired: "settings.error.baseUrlRequired",
  baseUrlInvalid: "settings.error.baseUrlInvalid",
  apiKeyRequired: "settings.error.apiKeyRequired",
  modelRequired: "settings.error.modelRequired",
  modelInvalid: "settings.error.modelInvalid",
};

const imageConfigErrorKeys: Record<ImageSearchConfigErrorKey, MessageKey> = {
  urlRequired: "settings.error.imageUrlRequired",
  urlInvalid: "settings.error.imageUrlInvalid",
};

// The endpoint the model uses. Saved in this browser; the next message picks it up.
function SettingsPage({
  themePreference,
  onThemePreferenceChange,
}: {
  themePreference: ThemeModePreference;
  onThemePreferenceChange: (next: ThemeModePreference) => void;
}) {
  const { locale, setLocale, t } = useLocale();
  const [showInspector, setShowInspector] = useShowInspector();
  const inspectorAvailable = process.env.NODE_ENV !== "production";
  const [category, setCategory] = useState<SettingsCategory>("appearance");
  const categories = settingsCategories.filter((item) => item.id !== "developer" || inspectorAvailable);
  const activeCategory = categories.some((item) => item.id === category) ? category : "appearance";
  const [server, setServer] = useState<{ provider: string; model: string } | null>(null);
  const [hasCustom, setHasCustom] = useState(false);
  const [protocol, setProtocol] = useState<ModelProtocol>("openai-chat");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [showKey, setShowKey] = useState(false);
  // The server-stored key is write-only: the form tracks only whether one is
  // saved and a short masked hint, never the secret itself.
  const [serverKeySet, setServerKeySet] = useState(false);
  const [serverKeyHint, setServerKeyHint] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [triedSave, setTriedSave] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [hasCustomImageApi, setHasCustomImageApi] = useState(false);
  const [imageApiUrl, setImageApiUrl] = useState("");
  const [imageApiKey, setImageApiKey] = useState("");
  const [imageHeaderName, setImageHeaderName] = useState("");
  const [imageHeaderValue, setImageHeaderValue] = useState("");
  const [imageResponsePath, setImageResponsePath] = useState("");
  const [showImageKey, setShowImageKey] = useState(false);
  const [imageServerKeySet, setImageServerKeySet] = useState(false);
  const [imageEnvConfigured, setImageEnvConfigured] = useState(false);
  const [imageTriedSave, setImageTriedSave] = useState(false);
  const [imageStatus, setImageStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const apply = (config: ModelConfig) => {
      setHasCustom(true);
      setProtocol(config.protocol);
      setBaseUrl(config.baseUrl);
      setApiKey(config.apiKey);
      setModel(config.model);
    };

    const saved = readModelConfig();
    if (saved) apply(saved);

    let cancelled = false;
    fetch(withBase("/api/chat"))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { provider?: string; model?: string } | null) => {
        if (cancelled || !data) return;
        setServer({ provider: data.provider ?? "", model: data.model ?? "" });
      })
      .catch(() => {
        // No server config to show; a custom endpoint still works.
      });

    // The server copy survives restarts and is shared across browsers. Its key
    // is never sent to the browser, so only the non-secret fields fill the form;
    // this browser's own saved key (if any) stays as loaded above. A browser-only
    // config is uploaded once to persist it on the server.
    void fetchServerModelConfig().then(({ ok, config }) => {
      if (cancelled) return;
      if (config) {
        setHasCustom(true);
        setProtocol(config.protocol);
        setBaseUrl(config.baseUrl);
        setModel(config.model);
        setServerKeySet(config.apiKeySet);
        setServerKeyHint(config.apiKeyHint);
      } else if (ok && saved) {
        void saveServerModelConfig(saved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchImageSearchConfig().then(({ ok, config, envConfigured, keySet }) => {
      if (cancelled) return;
      setImageEnvConfigured(envConfigured);
      setImageServerKeySet(keySet);
      if (!ok || !config) return;
      setHasCustomImageApi(true);
      setImageApiUrl(config.url);
      // The saved key is write-only; the field stays blank and a save with a
      // blank key preserves the server copy.
      setImageApiKey("");
      setImageHeaderName(config.headerName);
      setImageHeaderValue(config.headerValue);
      setImageResponsePath(config.responsePath);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const draft: ModelConfig = {
    protocol,
    baseUrl: normalizeBaseUrl(baseUrl),
    apiKey: apiKey.trim(),
    model: model.trim(),
  };
  // A blank key is valid while the server already stores one: the save route
  // preserves it. The sentinel only satisfies client validation and never leaves.
  const validationDraft: ModelConfig = {
    ...draft,
    apiKey: draft.apiKey || (serverKeySet ? "server-managed-key" : ""),
  };
  const validationErrorKey = modelConfigErrorKey(validationDraft);
  const validationError = validationErrorKey ? t(configErrorKeys[validationErrorKey]) : null;
  const showErrors = triedSave && validationError !== null;
  const option = protocolOption(protocol);
  const modelFromList = models.includes(draft.model) ? draft.model : "";

  const imageDraft: ImageSearchApiConfig = normalizeImageSearchConfig({
    url: imageApiUrl,
    apiKey: imageApiKey,
    headerName: imageHeaderName,
    headerValue: imageHeaderValue,
    responsePath: imageResponsePath,
  });
  const imageValidationErrorKey = hasCustomImageApi ? imageSearchConfigErrorKey(imageDraft) : null;
  const showImageErrors = imageTriedSave && imageValidationErrorKey !== null;

  // Editing a field clears the previous save status and error marks.
  const edited = () => {
    setStatus(null);
    setTriedSave(false);
  };

  const editedImage = () => {
    setImageStatus(null);
    setImageTriedSave(false);
  };

  const onProtocolChange = (next: string) => {
    if (!isModelProtocol(next)) return;
    setProtocol(next);
    setModels([]);
    setModelsError("");
    edited();
  };

  const modelListError = (error?: { message?: string; code?: string; status?: number | null }): string => {
    switch (error?.code) {
      case "notFound":
        return t("settings.error.modelsNotSupported", { status: error.status ?? 404 });
      case "auth":
        return t("settings.error.modelsAuth");
      case "rateLimit":
        return t("settings.error.modelsRateLimit");
      case "timeout":
        return t("settings.error.modelsTimeout");
      default:
        return error?.message ?? t("settings.error.couldNotLoadModels");
    }
  };

  const loadModels = async () => {
    setStatus(null);
    setModelsError("");
    if (!draft.baseUrl || !isHttpUrl(draft.baseUrl)) {
      setModelsError(t("settings.error.baseUrlFirst"));
      return;
    }
    if (!draft.apiKey && !serverKeySet) {
      setModelsError(t("settings.error.apiKeyFirst"));
      return;
    }
    setLoadingModels(true);
    try {
      const response = await fetch(withBase("/api/models"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ protocol, baseUrl: draft.baseUrl, apiKey: draft.apiKey }),
      });
      const data = (await response.json()) as {
        models?: string[];
        error?: { message?: string; code?: string; status?: number | null };
      };
      if (!response.ok || !Array.isArray(data.models)) {
        setModels([]);
        setModelsError(modelListError(data.error));
        return;
      }
      setModels(data.models);
      if (data.models.length === 0) {
        setModelsError(t("settings.error.noModels"));
      }
    } catch {
      setModels([]);
      setModelsError(t("settings.error.couldNotLoadModels"));
    } finally {
      setLoadingModels(false);
    }
  };

  const onSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTriedSave(true);
    if (validationError) {
      setStatus({ kind: "error", text: validationError });
      return;
    }
    // Cache a key in this browser only when the user actually typed one; with a
    // blank field the server keeps its stored key and chat falls back to it.
    if (draft.apiKey) writeModelConfig(draft);
    else writeModelConfig(null);
    setBaseUrl(draft.baseUrl);
    setModel(draft.model);
    setHasCustom(true);
    const persisted = await saveServerModelConfig(draft);
    if (persisted) {
      setServerKeySet(true);
      if (draft.apiKey) setServerKeyHint(maskSecret(draft.apiKey));
    }
    setStatus(
      persisted
        ? { kind: "success", text: t("settings.saved", { model: draft.model }) }
        : { kind: "error", text: t("settings.error.serverSaveFailed") },
    );
  };

  const useServerDefault = async () => {
    writeModelConfig(null);
    setBaseUrl("");
    setApiKey("");
    setModel("");
    setModels([]);
    setModelsError("");
    setTriedSave(false);
    setHasCustom(false);
    setServerKeySet(false);
    setServerKeyHint("");
    const cleared = await saveServerModelConfig(null);
    setStatus(
      cleared
        ? { kind: "success", text: t("settings.usingServerDefault") }
        : { kind: "error", text: t("settings.error.serverClearFailed") },
    );
  };

  const onSaveImageSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setImageTriedSave(true);
    if (hasCustomImageApi) {
      if (imageValidationErrorKey) {
        setImageStatus({ kind: "error", text: t(imageConfigErrorKeys[imageValidationErrorKey]) });
        return;
      }
      const saved = await saveImageSearchConfig(imageDraft);
      if (saved) {
        setImageApiUrl(imageDraft.url);
        setImageApiKey(imageDraft.apiKey);
        if (imageDraft.apiKey) setImageServerKeySet(true);
        setImageHeaderName(imageDraft.headerName);
        setImageHeaderValue(imageDraft.headerValue);
        setImageResponsePath(imageDraft.responsePath);
        setImageStatus({ kind: "success", text: t("settings.imageSearch.saved") });
      } else {
        setImageStatus({ kind: "error", text: t("settings.error.imageSearchSaveFailed") });
      }
      return;
    }
    const cleared = await saveImageSearchConfig(null);
    setImageStatus(
      cleared
        ? { kind: "success", text: t("settings.imageSearch.usingDefault") }
        : { kind: "error", text: t("settings.error.imageSearchClearFailed") },
    );
  };

  const useDefaultImageSearch = async () => {
    setHasCustomImageApi(false);
    setImageApiUrl("");
    setImageApiKey("");
    setImageServerKeySet(false);
    setImageHeaderName("");
    setImageHeaderValue("");
    setImageResponsePath("");
    setImageTriedSave(false);
    const cleared = await saveImageSearchConfig(null);
    setImageStatus(
      cleared
        ? { kind: "success", text: t("settings.imageSearch.usingDefault") }
        : { kind: "error", text: t("settings.error.imageSearchClearFailed") },
    );
  };

  return (
    <div className="settings-page">
      <div className="settings-page__inner">
        <header className="settings-page__header">
          <h1 className="settings-page__title">{t("settings.title")}</h1>
          <p className="settings-page__subtitle">{t("settings.subtitle")}</p>
        </header>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label={t("settings.categories.label")}>
            {categories.map((item) => {
              const active = activeCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`settings-nav__item${active ? " settings-nav__item--active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setCategory(item.id)}
                >
                  <span className="settings-nav__icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{t(item.labelKey)}</span>
                </button>
              );
            })}
          </nav>

          <div className="settings-content">
            {activeCategory === "appearance" ? (
              <>
                <section className="settings-card" aria-labelledby="settings-theme-title">
          <div className="settings-card__header">
            <h2 className="settings-card__title" id="settings-theme-title">
              {t("settings.theme.title")}
            </h2>
            <p className="settings-card__description">{t("settings.theme.description")}</p>
          </div>
          <div className="settings-theme" role="group" aria-labelledby="settings-theme-title">
            {themeOptions.map((option) => {
              const selected = themePreference === option.id;
              const label = t(option.labelKey);
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`settings-theme__option${selected ? " settings-theme__option--selected" : ""}`}
                  aria-label={label}
                  aria-pressed={selected}
                  title={label}
                  onClick={() => onThemePreferenceChange(option.id)}
                >
                  {option.icon}
                </button>
              );
            })}
          </div>
        </section>

        <section className="settings-card" aria-labelledby="settings-language-title">
          <div className="settings-card__header">
            <h2 className="settings-card__title" id="settings-language-title">
              {t("settings.language.title")}
            </h2>
            <p className="settings-card__description">{t("settings.language.description")}</p>
          </div>
          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-language">
              {t("settings.language.label")}
            </label>
            <Select
              value={locale}
              onValueChange={(next) => {
                if (next === "zh" || next === "en") setLocale(next);
              }}
            >
              <SelectTrigger
                id="settings-language"
                size="sm"
                className="settings-select"
                aria-label={t("settings.language.label")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" className="settings-select__content">
                {LOCALE_OPTIONS.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
                </section>
              </>
            ) : null}

            {activeCategory === "search" ? (
              <form className="settings-card" onSubmit={onSaveImageSearch} noValidate>
                <div className="settings-card__header">
                  <h2 className="settings-card__title">{t("settings.imageSearch.title")}</h2>
                  <p className="settings-card__description">{t("settings.imageSearch.description")}</p>
                  {imageEnvConfigured ? (
                    <p className="settings-field__hint">{t("settings.imageSearch.envConfigured")}</p>
                  ) : null}
                </div>

                <SwitchGroup variant="sunk">
                  <SwitchItem
                    label={t("settings.imageSearch.useCustom")}
                    description={t("settings.imageSearch.useCustomHint")}
                    checked={hasCustomImageApi}
                    onChange={(checked) => {
                      setHasCustomImageApi(checked);
                      editedImage();
                    }}
                  />
                </SwitchGroup>

                {hasCustomImageApi ? (
                  <>
                    <div className="settings-field">
                      <label className="settings-field__label" htmlFor="settings-image-url">
                        {t("settings.imageSearch.url.label")}
                      </label>
                      <Input
                        id="settings-image-url"
                        size="small"
                        value={imageApiUrl}
                        placeholder={t("settings.imageSearch.url.placeholder")}
                        spellCheck={false}
                        autoComplete="off"
                        hasError={showImageErrors && imageValidationErrorKey !== null}
                        onChange={(event) => {
                          setImageApiUrl(event.target.value);
                          editedImage();
                        }}
                      />
                      <p className="settings-field__hint">{t("settings.imageSearch.url.hint")}</p>
                    </div>

                    <div className="settings-field">
                      <label className="settings-field__label" htmlFor="settings-image-key">
                        {t("settings.imageSearch.key.label")}
                      </label>
                      <div className="settings-field__control">
                        <Input
                          id="settings-image-key"
                          size="small"
                          type={showImageKey ? "text" : "password"}
                          value={imageApiKey}
                          placeholder={
                            !imageApiKey && imageServerKeySet
                              ? t("settings.imageSearch.key.savedPlaceholder")
                              : "sk-..."
                          }
                          spellCheck={false}
                          autoComplete="off"
                          onChange={(event) => {
                            setImageApiKey(event.target.value);
                            editedImage();
                          }}
                        />
                        <IconButton
                          type="button"
                          className="settings-field__reveal"
                          size="2-extra-small"
                          variant="tertiary"
                          icon={showImageKey ? <EyeOff size="1em" /> : <Eye size="1em" />}
                          aria-label={
                            showImageKey
                              ? t("settings.imageSearch.key.hide")
                              : t("settings.imageSearch.key.show")
                          }
                          onClick={() => setShowImageKey((visible) => !visible)}
                        />
                      </div>
                      <p className="settings-field__hint">{t("settings.imageSearch.key.hint")}</p>
                    </div>

                    <div className="settings-field">
                      <label className="settings-field__label" htmlFor="settings-image-header-name">
                        {t("settings.imageSearch.headerName.label")}
                      </label>
                      <Input
                        id="settings-image-header-name"
                        size="small"
                        value={imageHeaderName}
                        placeholder={t("settings.imageSearch.headerName.placeholder")}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(event) => {
                          setImageHeaderName(event.target.value);
                          editedImage();
                        }}
                      />
                      <p className="settings-field__hint">{t("settings.imageSearch.headerName.hint")}</p>
                    </div>

                    <div className="settings-field">
                      <label className="settings-field__label" htmlFor="settings-image-header-value">
                        {t("settings.imageSearch.headerValue.label")}
                      </label>
                      <Input
                        id="settings-image-header-value"
                        size="small"
                        value={imageHeaderValue}
                        placeholder={t("settings.imageSearch.headerValue.placeholder")}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(event) => {
                          setImageHeaderValue(event.target.value);
                          editedImage();
                        }}
                      />
                      <p className="settings-field__hint">{t("settings.imageSearch.headerValue.hint")}</p>
                    </div>

                    <div className="settings-field">
                      <label className="settings-field__label" htmlFor="settings-image-response-path">
                        {t("settings.imageSearch.responsePath.label")}
                      </label>
                      <Input
                        id="settings-image-response-path"
                        size="small"
                        value={imageResponsePath}
                        placeholder={t("settings.imageSearch.responsePath.placeholder")}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(event) => {
                          setImageResponsePath(event.target.value);
                          editedImage();
                        }}
                      />
                      <p className="settings-field__hint">{t("settings.imageSearch.responsePath.hint")}</p>
                    </div>
                  </>
                ) : null}

                <div className="settings-card__footer">
                  <div className="settings-card__actions">
                    <Button type="submit" size="small" variant="primary">
                      {t("settings.save")}
                    </Button>
                    {hasCustomImageApi ? (
                      <Button type="button" size="small" variant="tertiary" onClick={useDefaultImageSearch}>
                        {t("settings.imageSearch.useDefault")}
                      </Button>
                    ) : null}
                  </div>
                  {imageStatus ? (
                    <p
                      className={`settings-feedback settings-feedback--${imageStatus.kind}`}
                      role={imageStatus.kind === "error" ? "alert" : "status"}
                    >
                      {imageStatus.text}
                    </p>
                  ) : null}
                </div>
              </form>
            ) : null}

            {activeCategory === "developer" && inspectorAvailable ? (
          <section className="settings-card" aria-labelledby="settings-inspector-title">
            <div className="settings-card__header">
              <h2 className="settings-card__title" id="settings-inspector-title">
                {t("settings.inspector.title")}
              </h2>
              <p className="settings-card__description">{t("settings.inspector.description")}</p>
            </div>
            <SwitchGroup variant="sunk">
              <SwitchItem
                label={t("settings.inspector.show")}
                description={t("settings.inspector.showHint")}
                checked={showInspector}
                onChange={setShowInspector}
              />
            </SwitchGroup>
          </section>
            ) : null}

            {activeCategory === "model" ? (
              <form className="settings-card" onSubmit={onSave} noValidate>
          <div className="settings-card__header">
            <h2 className="settings-card__title">{t("settings.model.title")}</h2>
            <p className="settings-card__description">
              {server?.model ? (
                <>
                  {t("settings.model.serverDefaultPrefix")} <strong>{server.model}</strong>
                  {server.provider ? t("settings.model.serverVia", { provider: server.provider }) : ""}
                  {t("settings.model.serverDefaultSuffix")}
                </>
              ) : (
                t("settings.model.enterEndpoint")
              )}
            </p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-protocol">
              {t("settings.protocol.label")}
            </label>
            <Select value={protocol} onValueChange={onProtocolChange}>
              <SelectTrigger
                id="settings-protocol"
                size="sm"
                className="settings-select"
                aria-label={t("settings.protocol.label")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" className="settings-select__content">
                {MODEL_PROTOCOLS.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="settings-field__hint">{t(protocolDescriptionKeys[protocol])}</p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-base-url">
              {t("settings.baseUrl.label")}
            </label>
            <Input
              id="settings-base-url"
              size="small"
              value={baseUrl}
              placeholder={option.baseUrlPlaceholder}
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              hasError={showErrors && (!draft.baseUrl || !isHttpUrl(draft.baseUrl))}
              onChange={(event) => {
                setBaseUrl(event.target.value);
                setModels([]);
                setModelsError("");
                edited();
              }}
            />
            <p className="settings-field__hint">
              {protocol === "anthropic"
                ? t("settings.baseUrl.hintAnthropic")
                : t("settings.baseUrl.hintOpenAI")}
            </p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-api-key">
              {t("settings.apiKey.label")}
            </label>
            <div className="settings-field__control">
              <Input
                id="settings-api-key"
                size="small"
                type={showKey ? "text" : "password"}
                value={apiKey}
                placeholder={
                  !apiKey && serverKeySet && serverKeyHint
                    ? t("settings.apiKey.savedPlaceholder", { hint: serverKeyHint })
                    : "sk-..."
                }
                spellCheck={false}
                autoComplete="off"
                hasError={showErrors && !draft.apiKey && !serverKeySet}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  edited();
                }}
              />
              <IconButton
                type="button"
                className="settings-field__reveal"
                size="2-extra-small"
                variant="tertiary"
                icon={showKey ? <EyeOff size="1em" /> : <Eye size="1em" />}
                aria-label={showKey ? t("settings.apiKey.hide") : t("settings.apiKey.show")}
                onClick={() => setShowKey((visible) => !visible)}
              />
            </div>
            <p className="settings-field__hint">{t("settings.apiKey.hint")}</p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-model">
              {t("settings.model.label")}
            </label>
            <div className="settings-field__row">
              <Input
                id="settings-model"
                size="small"
                value={model}
                placeholder={t("settings.model.placeholder")}
                spellCheck={false}
                autoComplete="off"
                hasError={showErrors && (!draft.model || !isValidModelId(draft.model))}
                onChange={(event) => {
                  setModel(event.target.value);
                  edited();
                }}
              />
              <Button
                type="button"
                size="small"
                variant="secondary"
                iconLeft={<RefreshCw size="1em" className={loadingModels ? "settings-spin" : undefined} />}
                disabled={loadingModels}
                onClick={loadModels}
              >
                {loadingModels ? t("settings.model.loading") : t("settings.model.loadModels")}
              </Button>
            </div>
            {models.length > 0 ? (
              <Select
                value={modelFromList}
                onValueChange={(next) => {
                  setModel(next);
                  edited();
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="settings-select"
                  aria-label={t("settings.model.chooseListAria")}
                >
                  <SelectValue placeholder={t("settings.model.chooseFrom", { count: models.length })} />
                </SelectTrigger>
                <SelectContent align="start" className="settings-select__content">
                  {models.map((id) => (
                    <SelectItem key={id} value={id}>
                      {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {modelsError ? (
              <p className="settings-field__hint settings-field__hint--error" role="alert">
                {modelsError}
              </p>
            ) : models.length > 0 ? (
              <p className="settings-field__hint">
                {t("settings.model.loadedHint", { count: models.length })}
              </p>
            ) : (
              <p className="settings-field__hint">{t("settings.model.typeHint")}</p>
            )}
          </div>

          <div className="settings-card__footer">
            <div className="settings-card__actions">
              <Button type="submit" size="small" variant="primary">
                {t("settings.save")}
              </Button>
              {hasCustom ? (
                <Button type="button" size="small" variant="tertiary" onClick={useServerDefault}>
                  {t("settings.useServerDefault")}
                </Button>
              ) : null}
            </div>
            {status ? (
              <p
                className={`settings-feedback settings-feedback--${status.kind}`}
                role={status.kind === "error" ? "alert" : "status"}
              >
                {status.text}
              </p>
            ) : null}
          </div>
        </form>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { preference, setPreference, mode } = useThemeModePreference();
  const { t } = useLocale();
  const starters = starterDefs.map((starter) => ({
    displayText: t(starter.displayKey),
    prompt: t(starter.promptKey),
    icon: starter.icon,
  }));
  const labels = {
    defaultCategory: t("agent.labels.defaultCategory"),
    workspaceToggle: t("agent.labels.workspaceToggle"),
    tabs: {
      all: t("agent.labels.all"),
      artifacts: t("agent.labels.artifacts"),
      apps: t("agent.labels.apps"),
    },
  };
  // The library reads its mode from its own ThemeProvider, not from AgentInterface's theme.
  return (
    <ThemeProvider mode={mode}>
      <div className="chat-shell" data-theme={mode}>
        <AgentInterface
          llm={llm}
          storage={storage}
          componentLibrary={library}
          onAction={onAction}
          components={{ UserMessage: AttachmentUserMessage, AssistantMessage }}
          agentName="OpenUI"
          logoUrl={withBase("/shiro-face.svg")}
          theme={{ mode }}
          labels={labels}
          starters={starters}
        >
          <AgentInterface.Sidebar>
            <div className="openui-agent-sidebar-actions">
              <AgentInterface.SidebarHeader />
              <div className="openui-agent-sidebar-primary-actions">
                <AgentInterface.NewChatButton />
                <AgentInterface.HistoryButton />
                <AgentInterface.ArtifactNav className="openui-agent-sidebar-artifact-nav" />
              </div>
            </div>
            <AgentInterface.SidebarContent className="chat-folder-sidebar-content">
              <FolderThreadList />
            </AgentInterface.SidebarContent>
            <AgentInterface.SidebarFooter>
              <SettingsButton />
            </AgentInterface.SidebarFooter>
          </AgentInterface.Sidebar>
          <AgentInterface.ThreadHeader showChatTitle={false} />
          <AgentInterface.Welcome
            image={<img src={withBase("/shiro-woodworker.svg")} alt="" className="welcome-mascot" />}
            title={t("welcome.title")}
            starterVariant="card"
            glowAnimation
          />
          <SaveMessages />
          {/* Replaces the built-in composer: same look, plus an attach-file button. */}
          <AgentInterface.Composer>
            <WorkingStatus />
            <FileComposer />
          </AgentInterface.Composer>
          <AgentInterface.Route path="settings">
            <SettingsPage themePreference={preference} onThemePreferenceChange={setPreference} />
          </AgentInterface.Route>
        </AgentInterface>
      </div>
      <Inspector mode={mode} />
    </ThemeProvider>
  );
}
