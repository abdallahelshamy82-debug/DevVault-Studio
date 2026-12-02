"use client";

import React, { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Send,
  Plus,
  Trash2,
  Bookmark,
  Code2,
  Sparkles,
  Copy,
  Check,
  Search,
  Lock,
  ShieldCheck,
  AlertTriangle,
  Clock,
  FolderOpen,
  History,
  Zap,
  AlertCircle,
  Terminal,
  Upload,
  Download,
  CheckCircle2,
  XCircle,
  GitCompareArrows,
  Pin,
} from "lucide-react";
import type {
  ApiRequestConfig,
  AssertionKind,
  AuthMode,
  HttpMethod,
  KeyValueRow,
  ProxyResponseData,
  RequestHistoryItem,
  ResponseAssertionRule,
} from "@/types/studio";
import type { Dictionary } from "@/lib/i18n";
import { extractTemplateVars } from "@/lib/vaultCrypto";
import { downloadTextFile, formatBytes, makeId } from "@/lib/formatters";
import { parseCurlCommand } from "@/lib/curlParser";
import { exportPostmanCollection, importPostmanCollection } from "@/lib/postmanCodec";
import { evaluateAssertions } from "@/lib/assertions";
import { computeResponseDiff } from "@/lib/responseDiff";
import { JsonViewer, countSearchMatches } from "@/components/ui/JsonViewer";

interface ApiRunnerPanelProps {
  t: Dictionary;
  request: ApiRequestConfig;
  onChangeRequest: (next: ApiRequestConfig) => void;
  response: ProxyResponseData | null;
  loading: boolean;
  error: string | null;
  vaultUnlocked: boolean;
  activeEnvName: string;
  activeSecretsMap: Record<string, string>;
  collections: ApiRequestConfig[];
  history: RequestHistoryItem[];
  onSendRequest: () => void;
  onSaveToCollection: (name: string, collectionName: string) => void;
  onImportCollections?: (reqs: ApiRequestConfig[]) => void;
  onLoadCollectionRequest: (req: ApiRequestConfig) => void;
  onDeleteCollectionRequest: (id: string) => void;
  onClearHistory: () => void;
  onJumpToCodegen: () => void;
  onJumpToVault: () => void;
}

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: "text-emerald-500 bg-emerald-500/15 border-emerald-500/30",
  POST: "text-amber-500 bg-amber-500/15 border-amber-500/30",
  PUT: "text-indigo-500 bg-indigo-500/15 border-indigo-500/30",
  PATCH: "text-violet-500 bg-violet-500/15 border-violet-500/30",
  DELETE: "text-rose-500 bg-rose-500/15 border-rose-500/30",
};

interface PresetItem {
  label: string;
  method: HttpMethod;
  url: string;
  headers: KeyValueRow[];
  body: string;
}

const LIVE_API_PRESETS: PresetItem[] = [
  {
    label: "GitHub API (Next.js)",
    method: "GET",
    url: "https://api.github.com/repos/vercel/next.js",
    headers: [{ id: "h-gh", key: "Accept", value: "application/vnd.github+json", enabled: true }],
    body: "",
  },
  {
    label: "JSONPlaceholder POST",
    method: "POST",
    url: "https://jsonplaceholder.typicode.com/posts",
    headers: [{ id: "h-jp", key: "Content-Type", value: "application/json", enabled: true }],
    body: JSON.stringify(
      {
        title: "DevVault Studio Live Probe",
        body: "Sent via zero-CORS Node.js local proxy",
        userId: 1,
      },
      null,
      2
    ),
  },
  {
    label: "HTTPBin Echo",
    method: "GET",
    url: "https://httpbin.org/headers",
    headers: [
      { id: "h-hb", key: "X-DevVault-Client", value: "DevVault-Studio/1.0", enabled: true },
    ],
    body: "",
  },
];

function getAssertionOperator(kind: AssertionKind): string {
  switch (kind) {
    case "latency_lt":
      return "<";
    case "header_contains":
    case "body_contains":
      return "contains";
    case "json_path_exists":
      return "exists";
    default:
      return "==";
  }
}

export function ApiRunnerPanel({
  t,
  request,
  onChangeRequest,
  response,
  loading,
  error,
  vaultUnlocked,
  activeEnvName,
  activeSecretsMap,
  collections,
  history,
  onSendRequest,
  onSaveToCollection,
  onImportCollections,
  onLoadCollectionRequest,
  onDeleteCollectionRequest,
  onClearHistory,
  onJumpToCodegen,
  onJumpToVault,
}: ApiRunnerPanelProps) {
  const [reqTab, setReqTab] = useState<"params" | "headers" | "auth" | "body">("headers");
  const [respTab, setRespTab] = useState<"pretty" | "raw" | "headers" | "assertions" | "diff">(
    "pretty"
  );
  const [sideTab, setSideTab] = useState<"collections" | "history">("collections");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedResp, setCopiedResp] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [saveFolder, setSaveFolder] = useState("Default");

  // v2.0 cURL importer, Postman v2.1 codec, Assertions, & Baseline Diff
  const [curlOpen, setCurlOpen] = useState(false);
  const [curlText, setCurlText] = useState("");
  const [curlError, setCurlError] = useState<string | null>(null);
  const [postmanMsg, setPostmanMsg] = useState<string | null>(null);
  const postmanFileRef = useRef<HTMLInputElement | null>(null);
  const [baselineResponse, setBaselineResponse] = useState<ProxyResponseData | null>(null);
  const [assertionRules, setAssertionRules] = useState<ResponseAssertionRule[]>([
    { id: "rule-status", kind: "status_eq", target: "", expected: "200", enabled: true },
    { id: "rule-latency", kind: "latency_lt", target: "", expected: "1500", enabled: true },
  ]);
  const [newRuleKind, setNewRuleKind] = useState<AssertionKind>("json_path_exists");
  const [newRuleTarget, setNewRuleTarget] = useState("");
  const [newRuleExpected, setNewRuleExpected] = useState("");

  // Detect any {{VAR}} placeholders across URL, params, headers, auth, body
  const detectedVars = useMemo(() => {
    const corpus: string[] = [
      request.url,
      request.body,
      request.auth.bearerToken,
      request.auth.basicUsername,
      request.auth.basicPassword,
      request.auth.apiKeyName,
      request.auth.apiKeyValue,
      ...request.params.filter((r) => r.enabled).flatMap((r) => [r.key, r.value]),
      ...request.headers.filter((r) => r.enabled).flatMap((r) => [r.key, r.value]),
    ];
    return extractTemplateVars(corpus);
  }, [request]);

  const bodyJsonValid = useMemo(() => {
    if (!request.body.trim()) return true;
    try {
      JSON.parse(request.body);
      return true;
    } catch {
      return false;
    }
  }, [request.body]);

  const searchMatches = useMemo(() => {
    if (!response || !searchQuery.trim()) return 0;
    return countSearchMatches(response.bodyText, response.isJson, searchQuery);
  }, [response, searchQuery]);

  const updateKeyValue = (
    field: "params" | "headers",
    id: string,
    patch: Partial<KeyValueRow>
  ) => {
    const nextRows = request[field].map((row) =>
      row.id === id ? { ...row, ...patch } : row
    );
    onChangeRequest({ ...request, [field]: nextRows });
  };

  const addKeyValueRow = (field: "params" | "headers") => {
    const nextRow: KeyValueRow = {
      id: makeId(field === "params" ? "prm" : "hdr"),
      key: "",
      value: "",
      enabled: true,
    };
    onChangeRequest({ ...request, [field]: [...request[field], nextRow] });
  };

  const removeKeyValueRow = (field: "params" | "headers", id: string) => {
    onChangeRequest({
      ...request,
      [field]: request[field].filter((row) => row.id !== id),
    });
  };

  const handlePrettifyJson = () => {
    if (!request.body.trim()) return;
    try {
      const formatted = JSON.stringify(JSON.parse(request.body), null, 2);
      onChangeRequest({ ...request, body: formatted });
    } catch {
      // Keep invalid text untouched so user can fix it
    }
  };

  const handleMinifyJson = () => {
    if (!request.body.trim()) return;
    try {
      const compact = JSON.stringify(JSON.parse(request.body));
      onChangeRequest({ ...request, body: compact });
    } catch {
      // Ignore
    }
  };

  const handleCopyResponse = () => {
    if (!response) return;
    let toCopy = response.bodyText;
    if (response.isJson && respTab === "pretty") {
      try {
        toCopy = JSON.stringify(JSON.parse(response.bodyText), null, 2);
      } catch {
        toCopy = response.bodyText;
      }
    }
    navigator.clipboard?.writeText(toCopy).catch(() => undefined);
    setCopiedResp(true);
    setTimeout(() => setCopiedResp(false), 1600);
  };

  const handleApplyPreset = (preset: PresetItem) => {
    onChangeRequest({
      ...request,
      id: makeId("req"),
      name: preset.label,
      method: preset.method,
      url: preset.url,
      headers: preset.headers,
      params: [],
      body: preset.body,
    });
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    const title = saveTitle.trim() || request.name || `${request.method} ${request.url.slice(0, 32)}`;
    const folder = saveFolder.trim() || "Default";
    onSaveToCollection(title, folder);
    setSaveOpen(false);
    setSaveTitle("");
  };

  const assertionResults = useMemo(() => {
    if (!response) return [];
    return evaluateAssertions(response, assertionRules);
  }, [response, assertionRules]);

  const diffSummary = useMemo(() => {
    if (!response || !baselineResponse) return null;
    return computeResponseDiff(baselineResponse, response);
  }, [response, baselineResponse]);

  const handleParseCurl = (e: React.FormEvent) => {
    e.preventDefault();
    setCurlError(null);
    try {
      const parsed = parseCurlCommand(curlText);
      onChangeRequest(parsed);
      setCurlOpen(false);
      setCurlText("");
    } catch (err) {
      setCurlError(err instanceof Error ? err.message : "Unable to parse cURL command.");
    }
  };

  const handleImportPostmanFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = importPostmanCollection(
          typeof reader.result === "string" ? reader.result : ""
        );
        onImportCollections?.(imported);
        onChangeRequest(imported[0]);
        setPostmanMsg(`+${imported.length}`);
        setTimeout(() => setPostmanMsg(null), 2500);
      } catch (err) {
        setPostmanMsg(err instanceof Error ? err.message : "Invalid Postman file");
        setTimeout(() => setPostmanMsg(null), 3500);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleExportPostman = async () => {
    const sourceList = collections.length > 0 ? collections : [request];
    const json = exportPostmanCollection(sourceList, "DevVault Studio Collection");
    await downloadTextFile(
      json,
      "devvault.postman_collection.json",
      "Postman Collection v2.1",
      "json"
    );
  };

  const handleAddAssertionRule = (e: React.FormEvent) => {
    e.preventDefault();
    setAssertionRules((prev) => [
      ...prev,
      {
        id: makeId("asr"),
        kind: newRuleKind,
        target: newRuleTarget.trim(),
        expected: newRuleExpected,
        enabled: true,
      },
    ]);
    setNewRuleTarget("");
    setNewRuleExpected("");
  };

  const statusBadgeClass = (status: number) => {
    if (status >= 200 && status < 300) {
      return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
    }
    if (status >= 300 && status < 400) {
      return "bg-indigo-500/15 text-indigo-400 border-indigo-500/30";
    }
    if (status >= 400 && status < 500) {
      return "bg-amber-500/15 text-amber-500 border-amber-500/30";
    }
    return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  };

  return (
    <div className="space-y-5">
      {/* Top Request Workbench Card */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-ink">{t.runner.title}</h1>
              <p className="text-xs text-ink-secondary mt-0.5">{t.runner.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCurlError(null);
                setCurlOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-500" />
              {t.runner.importCurl}
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveTitle(request.name || "");
                setSaveFolder(request.collectionName || "Default");
                setSaveOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-500" />
              {t.runner.saveToCollection}
            </button>
            <button
              type="button"
              onClick={onJumpToCodegen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-500/15 hover:bg-violet-500/25 text-violet-500 dark:text-violet-300 border border-violet-500/30 transition-colors"
            >
              <Code2 className="w-3.5 h-3.5" />
              {t.runner.openCodegen}
            </button>
          </div>
        </div>

        {/* 1-Click cURL Importer Drawer */}
        {curlOpen && (
          <form
            onSubmit={handleParseCurl}
            className="mb-4 p-3.5 rounded-lg bg-canvas-subtle border border-emerald-500/35 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                {t.runner.importCurlTitle}
              </span>
              <button
                type="submit"
                disabled={!curlText.trim()}
                className="px-3 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition-colors"
              >
                {t.runner.parseCurlBtn}
              </button>
            </div>
            <textarea
              dir="ltr"
              value={curlText}
              onChange={(e) => setCurlText(e.target.value)}
              rows={3}
              placeholder={t.runner.importCurlPlaceholder}
              className="w-full p-2.5 rounded-md bg-canvas border border-stroke focus:border-emerald-500 outline-none text-xs font-mono text-ink ltr-data"
            />
            {curlError && <p className="text-xs text-rose-500">{curlError}</p>}
          </form>
        )}

        {/* Save Request Inline Drawer */}
        {saveOpen && (
          <form
            onSubmit={handleConfirmSave}
            className="mb-4 p-3 rounded-lg bg-canvas-subtle border border-amber-500/30 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder={t.runner.requestNamePlaceholder}
              className="flex-1 min-w-[180px] h-9 px-3 rounded-md bg-canvas border border-stroke text-xs text-ink outline-none focus:border-indigo-500"
            />
            <input
              type="text"
              value={saveFolder}
              onChange={(e) => setSaveFolder(e.target.value)}
              placeholder={t.runner.collectionNamePlaceholder}
              className="w-44 h-9 px-3 rounded-md bg-canvas border border-stroke text-xs text-ink outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="h-9 px-4 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
            >
              {t.common.save}
            </button>
          </form>
        )}

        {/* Method + URL + Send Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendRequest();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <select
            dir="ltr"
            value={request.method}
            onChange={(e) =>
              onChangeRequest({ ...request, method: e.target.value as HttpMethod })
            }
            aria-label="HTTP Method"
            className={`h-11 px-3.5 rounded-lg border font-mono font-bold text-xs outline-none cursor-pointer shrink-0 ltr-data ${METHOD_COLORS[request.method]}`}
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m} className="bg-canvas-elevated text-ink">
                {m}
              </option>
            ))}
          </select>

          <input
            dir="ltr"
            type="text"
            value={request.url}
            onChange={(e) => onChangeRequest({ ...request, url: e.target.value })}
            placeholder={t.runner.urlPlaceholder}
            className="flex-1 h-11 px-3.5 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none text-sm font-mono text-ink placeholder:font-sans placeholder:text-ink-muted ltr-data transition-all"
          />

          <button
            type="submit"
            disabled={loading || !request.url.trim()}
            className="h-11 px-6 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-glowIndigo transition-all shrink-0"
          >
            <Send className={`w-4 h-4 ${loading ? "animate-pulse" : ""}`} />
            {loading ? t.runner.sending : t.runner.send}
          </button>
        </form>

        {/* Live Public API Presets */}
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-[11px] font-medium text-ink-muted">{t.runner.presetsLabel}:</span>
          {LIVE_API_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              dir="ltr"
              onClick={() => handleApplyPreset(preset)}
              className="px-2.5 py-1 rounded-md text-[11px] font-mono ltr-data bg-canvas-subtle hover:bg-indigo-500/15 hover:text-indigo-400 hover:border-indigo-500/35 border border-stroke text-ink-secondary inline-flex items-center gap-1.5 transition-colors"
            >
              <span className="font-bold text-amber-500">{preset.method}</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        {/* Detected {{VAULT_VAR}} Injection Banner */}
        {detectedVars.length > 0 && (
          <div className="mt-3 p-2.5 rounded-lg bg-canvas-subtle border border-stroke flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-ink-secondary">
                {vaultUnlocked ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                )}
                {t.runner.vaultVarsDetected}:
              </span>
              {detectedVars.map((varName) => {
                const isDefined =
                  vaultUnlocked && Object.prototype.hasOwnProperty.call(activeSecretsMap, varName);
                return (
                  <span
                    key={varName}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[11px] border ltr-data ${
                      isDefined
                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                        : "bg-amber-500/15 text-amber-500 border-amber-500/30"
                    }`}
                  >
                    <span>{`{{${varName}}}`}</span>
                    <span className="text-[10px] opacity-80">
                      {isDefined ? "••••••" : vaultUnlocked ? "!" : "🔒"}
                    </span>
                  </span>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onJumpToVault}
              className="text-[11px] font-semibold text-violet-500 dark:text-violet-400 hover:underline"
            >
              {vaultUnlocked
                ? `${activeEnvName} • ${t.runner.vaultResolved}`
                : t.runner.vaultLockedWarn}
            </button>
          </div>
        )}

        {/* Request Config Sub-Tabs */}
        <div className="mt-4 border-t border-stroke pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["params", t.runner.tabParams, request.params.filter((r) => r.enabled && r.key).length],
                  ["headers", t.runner.tabHeaders, request.headers.filter((r) => r.enabled && r.key).length],
                  ["auth", t.runner.tabAuth, request.auth.mode !== "none" ? 1 : 0],
                  ["body", t.runner.tabBody, request.body.trim() ? 1 : 0],
                ] as const
              ).map(([tabKey, label, badge]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setReqTab(tabKey)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                    reqTab === tabKey
                      ? "bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border-indigo-500/40"
                      : "bg-canvas-subtle text-ink-secondary border-stroke hover:border-stroke-strong"
                  }`}
                >
                  <span>{label}</span>
                  {badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-canvas border border-stroke text-amber-500 ltr-data">
                      {badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {reqTab === "body" && (
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                    bodyJsonValid
                      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/25"
                      : "bg-rose-500/15 text-rose-500 border-rose-500/25"
                  }`}
                >
                  {bodyJsonValid ? t.runner.jsonValid : t.runner.jsonInvalid}
                </span>
                <button
                  type="button"
                  onClick={handlePrettifyJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/30 transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  {t.runner.prettifyJson}
                </button>
                <button
                  type="button"
                  onClick={handleMinifyJson}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-canvas-subtle hover:bg-stroke text-ink-secondary border border-stroke transition-colors"
                >
                  {t.runner.minifyJson}
                </button>
              </div>
            )}
          </div>

          {/* Params / Headers Table */}
          {(reqTab === "params" || reqTab === "headers") && (
            <div className="space-y-2">
              {request[reqTab].map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 sm:p-0 rounded-lg sm:rounded-none bg-canvas-subtle/40 sm:bg-transparent border border-stroke/60 sm:border-0"
                >
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) =>
                      updateKeyValue(reqTab, row.id, { enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
                  />
                  <input
                    dir="ltr"
                    type="text"
                    value={row.key}
                    onChange={(e) =>
                      updateKeyValue(reqTab, row.id, { key: e.target.value })
                    }
                    placeholder={reqTab === "headers" ? "Authorization" : "page"}
                    className="flex-1 min-w-[140px] sm:flex-none sm:w-2/5 h-9 px-3 rounded-md bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                  />
                  <button
                    type="button"
                    onClick={() => removeKeyValueRow(reqTab, row.id)}
                    className="sm:order-last p-2 rounded-md bg-canvas-subtle hover:bg-rose-500/15 text-ink-muted hover:text-rose-500 border border-stroke transition-colors shrink-0"
                    title={t.common.delete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <input
                    dir="ltr"
                    type="text"
                    value={row.value}
                    onChange={(e) =>
                      updateKeyValue(reqTab, row.id, { value: e.target.value })
                    }
                    placeholder={
                      reqTab === "headers" ? "Bearer {{API_TOKEN}}" : "1"
                    }
                    className="w-full sm:flex-1 h-9 px-3 rounded-md bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => addKeyValueRow(reqTab)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink-secondary hover:text-ink border border-dashed border-stroke-strong transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-indigo-400" />
                {t.common.addRow}
              </button>
            </div>
          )}

          {/* Auth Tab */}
          {reqTab === "auth" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["none", t.runner.authNone],
                    ["bearer", t.runner.authBearer],
                    ["basic", t.runner.authBasic],
                    ["apikey", t.runner.authApiKey],
                  ] as [AuthMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onChangeRequest({
                        ...request,
                        auth: { ...request.auth, mode },
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      request.auth.mode === mode
                        ? "bg-amber-500/15 text-amber-500 border-amber-500/40"
                        : "bg-canvas-subtle text-ink-secondary border-stroke hover:border-stroke-strong"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {request.auth.mode === "bearer" && (
                <div>
                  <label className="block text-[11px] font-medium text-ink-muted mb-1">
                    {t.runner.bearerLabel}
                  </label>
                  <input
                    type="text"
                    value={request.auth.bearerToken}
                    onChange={(e) =>
                      onChangeRequest({
                        ...request,
                        auth: { ...request.auth, bearerToken: e.target.value },
                      })
                    }
                    placeholder="{{API_TOKEN}}"
                    className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                  />
                </div>
              )}

              {request.auth.mode === "basic" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      {t.runner.usernameLabel}
                    </label>
                    <input
                      type="text"
                      value={request.auth.basicUsername}
                      onChange={(e) =>
                        onChangeRequest({
                          ...request,
                          auth: { ...request.auth, basicUsername: e.target.value },
                        })
                      }
                      placeholder="{{BASIC_USER}}"
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      {t.runner.passwordLabel}
                    </label>
                    <input
                      type="password"
                      value={request.auth.basicPassword}
                      onChange={(e) =>
                        onChangeRequest({
                          ...request,
                          auth: { ...request.auth, basicPassword: e.target.value },
                        })
                      }
                      placeholder="••••••••"
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                    />
                  </div>
                </div>
              )}

              {request.auth.mode === "apikey" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      {t.runner.apiKeyNameLabel}
                    </label>
                    <input
                      type="text"
                      value={request.auth.apiKeyName}
                      onChange={(e) =>
                        onChangeRequest({
                          ...request,
                          auth: { ...request.auth, apiKeyName: e.target.value },
                        })
                      }
                      placeholder="X-API-Key"
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      {t.runner.apiKeyValueLabel}
                    </label>
                    <input
                      type="text"
                      value={request.auth.apiKeyValue}
                      onChange={(e) =>
                        onChangeRequest({
                          ...request,
                          auth: { ...request.auth, apiKeyValue: e.target.value },
                        })
                      }
                      placeholder="{{API_KEY}}"
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      Location
                    </label>
                    <select
                      value={request.auth.apiKeyIn}
                      onChange={(e) =>
                        onChangeRequest({
                          ...request,
                          auth: {
                            ...request.auth,
                            apiKeyIn: e.target.value as "header" | "query",
                          },
                        })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke outline-none text-xs text-ink"
                    >
                      <option value="header">{t.runner.apiKeyInHeader}</option>
                      <option value="query">{t.runner.apiKeyInQuery}</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* JSON Body Tab */}
          {reqTab === "body" && (
            <div className="space-y-2">
              {request.method === "GET" && (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-500 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.runner.bodyDisabledHint}</span>
                </div>
              )}
              <textarea
                dir="ltr"
                value={request.body}
                onChange={(e) => onChangeRequest({ ...request, body: e.target.value })}
                rows={6}
                placeholder={'{\n  "name": "DevVault",\n  "token": "{{API_TOKEN}}"\n}'}
                className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data resize-y"
              />
            </div>
          )}
        </div>

        {loading && (
          <div className="mt-4 h-1.5 w-full rounded-full bg-canvas-subtle overflow-hidden">
            <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-indigo-500 via-violet-400 to-amber-400 animate-scan-line" />
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{t.common.errorPrefix}:</strong> {error}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Split: Response Inspector (8 cols) + Collections & History (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Live Response Viewer */}
        <div className="xl:col-span-8 rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-stroke">
            <h2 className="text-sm font-bold text-ink">{t.runner.responseTitle}</h2>

            {response && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span
                  dir="ltr"
                  className={`px-2.5 py-0.5 rounded-md font-bold border ltr-data ${statusBadgeClass(response.status)}`}
                >
                  {response.status} {response.statusText}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-canvas-subtle border border-stroke text-indigo-400">
                  {t.runner.ttfb}:{" "}
                  <span dir="ltr" className="ltr-data">
                    {response.ttfbMs}ms
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-canvas-subtle border border-stroke text-amber-500">
                  {t.runner.totalTime}:{" "}
                  <span dir="ltr" className="ltr-data">
                    {response.totalMs}ms
                  </span>
                </span>
                <span
                  dir="ltr"
                  className="px-2 py-0.5 rounded-md bg-canvas-subtle border border-stroke text-ink-secondary ltr-data"
                >
                  {formatBytes(response.sizeBytes)}
                </span>
              </div>
            )}
          </div>

          {!response ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/25 text-indigo-400 flex items-center justify-center mb-3">
                <Send className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-ink">{t.runner.responseEmptyTitle}</h3>
              <p className="text-xs text-ink-secondary max-w-md mt-1 leading-relaxed">
                {t.runner.responseEmptyDesc}
              </p>
            </div>
          ) : (
            <motion.div
              key={response.executedAt}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="space-y-3"
            >
              {/* Response Sub-tabs + Pin Baseline + Search + Copy */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["pretty", t.runner.respTabPretty],
                      ["raw", t.runner.respTabRaw],
                      [
                        "headers",
                        `${t.runner.respTabHeaders} (${Object.keys(response.headers).length})`,
                      ],
                      [
                        "assertions",
                        `${t.runner.respTabAssertions} (${
                          assertionResults.filter((r) => r.passed).length
                        }/${assertionResults.length})`,
                      ],
                      ["diff", t.runner.respTabDiff],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRespTab(key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        respTab === key
                          ? "bg-violet-500/15 text-violet-500 dark:text-violet-300 border-violet-500/40"
                          : "bg-canvas-subtle text-ink-secondary border-stroke hover:border-stroke-strong"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBaselineResponse(response)}
                    className={`h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                      baselineResponse?.executedAt === response.executedAt
                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/35"
                        : "bg-canvas-subtle hover:bg-stroke text-ink-secondary border-stroke"
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                    {baselineResponse?.executedAt === response.executedAt
                      ? t.runner.baselinePinned
                      : t.runner.pinBaseline}
                  </button>

                  {respTab === "pretty" && (
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-ink-muted absolute start-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t.runner.searchBodyPlaceholder}
                        className="h-8 w-44 ps-8 pe-2.5 rounded-md bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs text-ink"
                      />
                      {searchQuery.trim() && (
                        <span className="ms-1.5 text-[10px] font-mono text-amber-500 shrink-0">
                          {searchMatches} {t.runner.matchesFound}
                        </span>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyResponse}
                    className="h-8 px-2.5 rounded-md bg-canvas-subtle hover:bg-stroke border border-stroke text-xs text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors"
                  >
                    {copiedResp ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        {t.common.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        {t.common.copy}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {respTab === "pretty" && (
                <JsonViewer
                  rawText={response.bodyText}
                  isJson={response.isJson}
                  searchQuery={searchQuery}
                />
              )}

              {respTab === "raw" && (
                <pre
                  dir="ltr"
                  className="font-mono text-xs ltr-data overflow-auto max-h-[430px] rounded-lg bg-canvas border border-stroke p-3 whitespace-pre-wrap break-all text-ink-secondary"
                >
                  {response.bodyText}
                </pre>
              )}

              {respTab === "headers" && (
                <div dir="ltr" className="overflow-auto max-h-[430px] rounded-lg border border-stroke ltr-data">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-stroke font-mono ltr-data">
                      {Object.entries(response.headers).map(([k, v]) => (
                        <tr key={k} className="hover:bg-canvas-subtle/60">
                          <td className="py-2 px-3 font-semibold text-indigo-400 align-top whitespace-nowrap">
                            {k}
                          </td>
                          <td className="py-2 px-3 text-ink-secondary break-all">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {respTab === "assertions" && (
                <div className="space-y-3">
                  <div className="space-y-2 max-h-[260px] overflow-y-auto">
                    {assertionResults.map(({ rule, passed, actual }) => {
                      const op = getAssertionOperator(rule.kind);
                      return (
                        <div
                          key={rule.id}
                          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
                            passed
                              ? "bg-emerald-500/10 border-emerald-500/30"
                              : "bg-rose-500/10 border-rose-500/30"
                          }`}
                        >
                          <div dir="ltr" className="flex flex-wrap items-center gap-2 min-w-0 font-mono ltr-data">
                            {passed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                            )}
                            <span className="font-bold text-ink">{rule.kind}</span>
                            {rule.target && <span className="text-indigo-400">{rule.target}</span>}
                            {rule.kind === "json_path_exists" ? (
                              <span className="text-amber-500">exists</span>
                            ) : (
                              rule.expected && (
                                <span className="text-amber-500">
                                  {op} {rule.expected}
                                  {rule.kind === "latency_lt" ? "ms" : ""}
                                </span>
                              )
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span dir="ltr" className="text-[11px] font-mono text-ink-secondary ltr-data">
                              actual: {actual}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAssertionRules((prev) => prev.filter((r) => r.id !== rule.id))
                              }
                              className="p-1 text-ink-muted hover:text-rose-500"
                              title={t.common.delete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={handleAddAssertionRule}
                    className="p-2.5 rounded-lg bg-canvas-subtle border border-stroke flex flex-wrap items-center gap-2"
                  >
                    <select
                      dir="ltr"
                      value={newRuleKind}
                      onChange={(e) => setNewRuleKind(e.target.value as AssertionKind)}
                      className="h-8 px-2 rounded-md bg-canvas border border-stroke text-xs font-mono text-ink ltr-data"
                    >
                      <option value="status_eq">status_eq</option>
                      <option value="latency_lt">latency_lt</option>
                      <option value="json_path_exists">json_path_exists</option>
                      <option value="json_path_eq">json_path_eq</option>
                      <option value="header_contains">header_contains</option>
                      <option value="body_contains">body_contains</option>
                    </select>
                    <input
                      dir="ltr"
                      type="text"
                      value={newRuleTarget}
                      onChange={(e) => setNewRuleTarget(e.target.value)}
                      placeholder="target (e.g. owner.login or content-type)"
                      className="flex-1 min-w-[140px] h-8 px-2.5 rounded-md bg-canvas border border-stroke text-xs font-mono text-ink ltr-data"
                    />
                    <input
                      dir="ltr"
                      type="text"
                      value={newRuleExpected}
                      onChange={(e) => setNewRuleExpected(e.target.value)}
                      placeholder="expected value"
                      className="w-36 h-8 px-2.5 rounded-md bg-canvas border border-stroke text-xs font-mono text-ink ltr-data"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold"
                    >
                      {t.runner.addRule}
                    </button>
                  </form>
                </div>
              )}

              {respTab === "diff" && (
                <div>
                  {!diffSummary ? (
                    <div className="p-8 rounded-lg bg-canvas-subtle border border-dashed border-stroke text-center text-xs text-ink-secondary space-y-2">
                      <GitCompareArrows className="w-6 h-6 text-violet-400 mx-auto" />
                      <p>{t.runner.noBaselineHint}</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div dir="ltr" className="flex flex-wrap items-center gap-2 text-[11px] font-mono ltr-data">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          +{diffSummary.addedCount} added
                        </span>
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 border border-rose-500/30">
                          -{diffSummary.removedCount} removed
                        </span>
                        <span className="px-2 py-0.5 rounded bg-canvas-subtle text-ink-secondary border border-stroke">
                          Δ Total: {diffSummary.totalDeltaMs > 0 ? `+${diffSummary.totalDeltaMs}` : diffSummary.totalDeltaMs}ms
                        </span>
                        <span className="px-2 py-0.5 rounded bg-canvas-subtle text-ink-secondary border border-stroke">
                          Δ Size: {diffSummary.sizeDeltaBytes > 0 ? `+${diffSummary.sizeDeltaBytes}` : diffSummary.sizeDeltaBytes}B
                        </span>
                      </div>

                      <pre dir="ltr" className="font-mono text-[11px] ltr-data overflow-auto max-h-[380px] rounded-lg bg-canvas border border-stroke p-3 space-y-0.5">
                        {diffSummary.lines.map((ln, idx) => (
                          <div
                            key={idx}
                            className={
                              ln.type === "added"
                                ? "bg-emerald-500/15 text-emerald-400 px-1.5 rounded"
                                : ln.type === "removed"
                                  ? "bg-rose-500/15 text-rose-400 px-1.5 rounded"
                                  : "text-ink-muted px-1.5"
                            }
                          >
                            {ln.type === "added" ? "+ " : ln.type === "removed" ? "- " : "  "}
                            {ln.text}
                          </div>
                        ))}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Collections & History Sidebar Card */}
        <div className="xl:col-span-4 rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel flex flex-col">
          <input
            ref={postmanFileRef}
            type="file"
            accept=".json,.postman_collection.json"
            onChange={handleImportPostmanFile}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-stroke">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-ink">{t.runner.collectionsTitle}</h2>
              {postmanMsg && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  {postmanMsg}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {sideTab === "collections" && (
                <>
                  <button
                    type="button"
                    onClick={() => postmanFileRef.current?.click()}
                    className="px-2 py-1 rounded text-[10px] font-medium bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary inline-flex items-center gap-1"
                    title={t.runner.importPostman}
                  >
                    <Upload className="w-3 h-3 text-indigo-400" />
                    Postman
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPostman()}
                    className="px-2 py-1 rounded text-[10px] font-medium bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary inline-flex items-center gap-1"
                    title={t.runner.exportPostman}
                  >
                    <Download className="w-3 h-3 text-amber-500" />
                    v2.1
                  </button>
                </>
              )}
              {sideTab === "history" && history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[11px] text-rose-500 hover:underline"
                >
                  {t.common.clear}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 mb-3">
            <button
              type="button"
              onClick={() => setSideTab("collections")}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors ${
                sideTab === "collections"
                  ? "bg-indigo-500/15 text-indigo-400 border-indigo-500/35"
                  : "bg-canvas-subtle text-ink-secondary border-stroke"
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t.runner.collectionsTab} ({collections.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab("history")}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors ${
                sideTab === "history"
                  ? "bg-violet-500/15 text-violet-400 border-violet-500/35"
                  : "bg-canvas-subtle text-ink-secondary border-stroke"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              {t.runner.historyTab} ({history.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[430px] space-y-2 pe-0.5">
            {sideTab === "collections" ? (
              collections.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-muted rounded-lg bg-canvas-subtle border border-dashed border-stroke">
                  {t.runner.noCollections}
                </div>
              ) : (
                collections.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-lg bg-canvas-subtle border border-stroke hover:border-indigo-500/40 transition-colors flex items-start justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => onLoadCollectionRequest(item)}
                      className="text-start min-w-0 flex-1"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          dir="ltr"
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ltr-data ${METHOD_COLORS[item.method]}`}
                        >
                          {item.method}
                        </span>
                        <span className="text-xs font-semibold text-ink truncate">
                          {item.name}
                        </span>
                      </div>
                      <div dir="ltr" className="text-[11px] font-mono text-ink-muted truncate mt-1 ltr-data">
                        {item.url}
                      </div>
                      <div className="text-[10px] text-violet-400 mt-0.5">
                        {item.collectionName}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCollectionRequest(item.id)}
                      className="p-1 text-ink-muted hover:text-rose-500 shrink-0"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )
            ) : history.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted rounded-lg bg-canvas-subtle border border-dashed border-stroke">
                {t.runner.noHistory}
              </div>
            ) : (
              history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onLoadCollectionRequest(item.request)}
                  className="w-full text-start p-2.5 rounded-lg bg-canvas-subtle border border-stroke hover:border-violet-500/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      dir="ltr"
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ltr-data ${METHOD_COLORS[item.method]}`}
                    >
                      {item.method}
                    </span>
                    <div dir="ltr" className="flex items-center gap-1.5 text-[10px] font-mono ltr-data">
                      {item.status !== null && (
                        <span
                          className={
                            item.status < 300
                              ? "text-emerald-500 font-bold"
                              : "text-amber-500 font-bold"
                          }
                        >
                          {item.status}
                        </span>
                      )}
                      {item.totalMs !== null && (
                        <span className="text-ink-muted inline-flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" />
                          {item.totalMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                  <div dir="ltr" className="text-[11px] font-mono text-ink truncate mt-1 ltr-data">
                    {item.url}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
