"use client";
import "@/lib/components/math-inline";
import "@/lib/devtools";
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
  type AssistantMessageComponent,
} from "@openuidev/react-ui";
import type { ActionEvent } from "@openuidev/react-lang";
import {
  ChartColumn,
  ChefHat,
  Dog,
  Drum,
  Eye,
  EyeOff,
  Hammer,
  MapPinned,
  Plane,
  RefreshCw,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { runLibraryAction } from "@/lib/actions";
import { withBase } from "@/lib/base-path";
import { localChatStorage, SaveMessages } from "@/lib/chat-storage";
import { AttachmentUserMessage } from "@/lib/components/attachment-user-message";
import { RepairedAssistantMessage } from "@/lib/components/assistant-message";
import { FileComposer } from "@/lib/components/file-composer";
import { webUrl } from "@/lib/components/style";
import { WorkingStatus } from "@/lib/components/working-status";
import { library } from "@/lib/library";
import {
  isHttpUrl,
  isModelProtocol,
  MODEL_PROTOCOLS,
  modelConfigError,
  normalizeBaseUrl,
  protocolOption,
  type ModelConfig,
  type ModelProtocol,
} from "@/lib/model-config";
import { isValidModelId } from "@/lib/model-id";
import { modelFetch, readModelConfig, writeModelConfig } from "@/lib/model-settings";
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
const starters = [
  { displayText: "Build an IKEA KALLAX", prompt: "I just bought an IKEA KALLAX. Can you walk me through building it?", icon: <Hammer size={16} /> },
  { displayText: "Plan a day in San Francisco", prompt: "I'm in San Francisco for a day, plan a sightseeing route for me", icon: <MapPinned size={16} /> },
  { displayText: "Visit Kyoto in November", prompt: "Plan a slow four-day trip to Kyoto in November, with temples, gardens and a map", icon: <Plane size={16} /> },
  { displayText: "Plan a dinner menu", prompt: "Plan a dinner menu for friends, with a shopping list that scales with the number of guests", icon: <UtensilsCrossed size={16} /> },
  { displayText: "Cook a slow-roasted lamb", prompt: "Walk me through a slow-roasted lamb shoulder with potatoes and herbs", icon: <ChefHat size={16} /> },
  { displayText: "Design a dog vest", prompt: "Make a moodboard for a dog vest, with material options and colour choices", icon: <Dog size={16} /> },
  { displayText: "Build a sales dashboard", prompt: "Build an analytics dashboard over demo sales data, with a chart and a what-if scenario slider", icon: <ChartColumn size={16} /> },
  { displayText: "Jam in a drum lab", prompt: "Make a drum lab I can play: a 16-step sequencer with tempo, swing and a few performance pads", icon: <Drum size={16} /> },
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
  return (
    <AgentInterface.SidebarItem icon={<Settings size="1em" strokeWidth={2} />} path="settings">
      Settings
    </AgentInterface.SidebarItem>
  );
}

// The endpoint the model uses. Saved in this browser; the next message picks it up.
function SettingsPage() {
  const [server, setServer] = useState<{ provider: string; model: string } | null>(null);
  const [hasCustom, setHasCustom] = useState(false);
  const [protocol, setProtocol] = useState<ModelProtocol>("openai-chat");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [triedSave, setTriedSave] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const saved = readModelConfig();
    if (saved) {
      setHasCustom(true);
      setProtocol(saved.protocol);
      setBaseUrl(saved.baseUrl);
      setApiKey(saved.apiKey);
      setModel(saved.model);
    }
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
  const validationError = modelConfigError(draft);
  const showErrors = triedSave && validationError !== null;
  const option = protocolOption(protocol);
  const modelFromList = models.includes(draft.model) ? draft.model : "";

  // Editing a field clears the previous save status and error marks.
  const edited = () => {
    setStatus(null);
    setTriedSave(false);
  };

  const onProtocolChange = (next: string) => {
    if (!isModelProtocol(next)) return;
    setProtocol(next);
    setModels([]);
    setModelsError("");
    edited();
  };

  const loadModels = async () => {
    setStatus(null);
    setModelsError("");
    if (!draft.baseUrl || !isHttpUrl(draft.baseUrl)) {
      setModelsError("Enter a Base URL that starts with http:// or https:// first.");
      return;
    }
    if (!draft.apiKey) {
      setModelsError("Enter an API key first.");
      return;
    }
    setLoadingModels(true);
    try {
      const response = await fetch(withBase("/api/models"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ protocol, baseUrl: draft.baseUrl, apiKey: draft.apiKey }),
      });
      const data = (await response.json()) as { models?: string[]; error?: { message?: string } };
      if (!response.ok || !Array.isArray(data.models)) {
        setModels([]);
        setModelsError(data.error?.message ?? "Could not load the model list.");
        return;
      }
      setModels(data.models);
      if (data.models.length === 0) {
        setModelsError("The endpoint returned no models. Type a model id instead.");
      }
    } catch {
      setModels([]);
      setModelsError("Could not load the model list.");
    } finally {
      setLoadingModels(false);
    }
  };

  const onSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTriedSave(true);
    if (validationError) {
      setStatus({ kind: "error", text: validationError });
      return;
    }
    writeModelConfig(draft);
    setBaseUrl(draft.baseUrl);
    setApiKey(draft.apiKey);
    setModel(draft.model);
    setHasCustom(true);
    setStatus({ kind: "success", text: `Saved. New messages will use ${draft.model}.` });
  };

  const useServerDefault = () => {
    writeModelConfig(null);
    setBaseUrl("");
    setApiKey("");
    setModel("");
    setModels([]);
    setModelsError("");
    setTriedSave(false);
    setHasCustom(false);
    setStatus({ kind: "success", text: "Using the server default." });
  };

  return (
    <div className="settings-page">
      <div className="settings-page__inner">
        <header className="settings-page__header">
          <h1 className="settings-page__title">Settings</h1>
          <p className="settings-page__subtitle">
            Point the chat at any model endpoint. The choice is kept in this browser and applied to the next message.
          </p>
        </header>

        <form className="settings-card" onSubmit={onSave} noValidate>
          <div className="settings-card__header">
            <h2 className="settings-card__title">Model endpoint</h2>
            <p className="settings-card__description">
              {server?.model ? (
                <>
                  The server default is <strong>{server.model}</strong>
                  {server.provider ? ` via ${server.provider}` : ""}. Saving below overrides it for this browser.
                </>
              ) : (
                "Enter the endpoint and key your model provider gives you."
              )}
            </p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-protocol">
              Protocol
            </label>
            <Select value={protocol} onValueChange={onProtocolChange}>
              <SelectTrigger id="settings-protocol" size="sm" className="settings-select" aria-label="Protocol">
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
            <p className="settings-field__hint">{option.description}</p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-base-url">
              Base URL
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
                ? "Anthropic's API root. /v1 is added if you leave it off."
                : "The OpenAI-compatible API root, usually ending in /v1."}
            </p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-api-key">
              API key
            </label>
            <div className="settings-field__control">
              <Input
                id="settings-api-key"
                size="small"
                type={showKey ? "text" : "password"}
                value={apiKey}
                placeholder="sk-..."
                spellCheck={false}
                autoComplete="off"
                hasError={showErrors && !draft.apiKey}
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
                aria-label={showKey ? "Hide API key" : "Show API key"}
                onClick={() => setShowKey((visible) => !visible)}
              />
            </div>
            <p className="settings-field__hint">
              Kept in this browser and sent only to this app&apos;s server to call your endpoint.
            </p>
          </div>

          <div className="settings-field">
            <label className="settings-field__label" htmlFor="settings-model">
              Model
            </label>
            <div className="settings-field__row">
              <Input
                id="settings-model"
                size="small"
                value={model}
                placeholder="e.g. gpt-4.1-mini"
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
                {loadingModels ? "Loading" : "Load models"}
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
                <SelectTrigger size="sm" className="settings-select" aria-label="Choose a model from the list">
                  <SelectValue placeholder={`Choose from ${models.length} models`} />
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
              <p className="settings-field__hint">{models.length} models loaded. Pick one or type a model id.</p>
            ) : (
              <p className="settings-field__hint">Type a model id, or load the list from the endpoint.</p>
            )}
          </div>

          <div className="settings-card__footer">
            <div className="settings-card__actions">
              <Button type="submit" size="small" variant="primary">
                Save
              </Button>
              {hasCustom ? (
                <Button type="button" size="small" variant="tertiary" onClick={useServerDefault}>
                  Use server default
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
      </div>
    </div>
  );
}

export default function Home() {
  // The library reads its mode from its own ThemeProvider, not from AgentInterface's theme.
  return (
    <ThemeProvider mode="light">
      <div className="chat-shell">
        <AgentInterface
          llm={llm}
          storage={storage}
          componentLibrary={library}
          onAction={onAction}
          components={{ UserMessage: AttachmentUserMessage, AssistantMessage }}
          agentName="OpenUI"
          logoUrl={withBase("/shiro-face.svg")}
          theme={{ mode: "light" }}
          starters={starters}
        >
          <AgentInterface.ThreadHeader showChatTitle={false} />
          <AgentInterface.Welcome
            image={<img src={withBase("/shiro-woodworker.svg")} alt="" className="welcome-mascot" />}
            title="What can I help with?"
            starterVariant="card"
            glowAnimation
          />
          <SaveMessages />
          {/* Replaces the built-in composer: same look, plus an attach-file button. */}
          <AgentInterface.Composer>
            <WorkingStatus />
            <FileComposer />
          </AgentInterface.Composer>
          <AgentInterface.SidebarFooter>
            <SettingsButton />
          </AgentInterface.SidebarFooter>
          <AgentInterface.Route path="settings">
            <SettingsPage />
          </AgentInterface.Route>
        </AgentInterface>
      </div>
    </ThemeProvider>
  );
}
