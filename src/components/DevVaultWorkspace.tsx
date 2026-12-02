"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Shield } from "lucide-react";
import { translations, type Locale } from "@/lib/i18n";
import {
  clearEncryptedVault,
  clearRequestHistory,
  deleteCollectionRequest,
  loadEncryptedVault,
  loadRequestHistory,
  loadSavedCollections,
  saveCollectionRequest,
  saveCollectionRequestsBulk,
  saveEncryptedVault,
  appendRequestHistory,
} from "@/lib/storage";
import {
  createEmptyVaultData,
  decryptVaultData,
  encryptVaultData,
} from "@/lib/vaultCrypto";
import { buildEffectiveRequest } from "@/lib/codegen";
import { makeId } from "@/lib/formatters";
import type {
  ApiRequestConfig,
  EncryptedVaultEnvelope,
  ProxyResponseData,
  RequestHistoryItem,
  VaultPlaintextData,
} from "@/types/studio";
import type { AppUpdateInfo } from "@/types/electron";
import { DesktopTitleBar } from "@/components/shell/DesktopTitleBar";
import { DesktopSidebar, type StudioModule } from "@/components/shell/DesktopSidebar";
import { ApiRunnerPanel } from "@/components/panels/ApiRunnerPanel";
import { SecretsVaultPanel } from "@/components/panels/SecretsVaultPanel";
import { CodegenPanel } from "@/components/panels/CodegenPanel";
import { CryptoLabPanel } from "@/components/panels/CryptoLabPanel";

const INITIAL_REQUEST: ApiRequestConfig = {
  id: "req-initial-github",
  name: "GitHub API — Next.js Repository",
  collectionName: "Public APIs",
  method: "GET",
  url: "https://api.github.com/repos/vercel/next.js",
  params: [],
  headers: [
    {
      id: "hdr-accept-initial",
      key: "Accept",
      value: "application/vnd.github+json",
      enabled: true,
    },
  ],
  auth: {
    mode: "none",
    bearerToken: "",
    basicUsername: "",
    basicPassword: "",
    apiKeyName: "X-API-Key",
    apiKeyValue: "",
    apiKeyIn: "header",
  },
  body: "",
};

interface DevVaultWorkspaceProps {
  initialCloudMode?: boolean;
}

export function DevVaultWorkspace({ initialCloudMode = false }: DevVaultWorkspaceProps = {}) {
  const [lang, setLang] = useState<Locale>("en");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [isElectron, setIsElectron] = useState(false);
  const [cloudMode] = useState(initialCloudMode);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [activeModule, setActiveModule] = useState<StudioModule>("runner");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const mainScrollRef = useRef<HTMLElement | null>(null);

  // Tool 1: API Runner State
  const [request, setRequest] = useState<ApiRequestConfig>(INITIAL_REQUEST);
  const [response, setResponse] = useState<ProxyResponseData | null>(null);
  const [reqLoading, setReqLoading] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [collections, setCollections] = useState<ApiRequestConfig[]>([]);
  const [reqHistory, setReqHistory] = useState<RequestHistoryItem[]>([]);

  // Tool 2: Zero-Knowledge AES-256-GCM Vault State
  const [encryptedEnvelope, setEncryptedEnvelope] =
    useState<EncryptedVaultEnvelope | null>(null);
  const [vaultData, setVaultData] = useState<VaultPlaintextData | null>(null);
  const [masterPassphrase, setMasterPassphrase] = useState<string | null>(null);

  const t = translations[lang];

  // Hydrate persisted client preferences & encrypted vault envelope
  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem("devvault_theme_v1");
      if (savedTheme === "light" || savedTheme === "dark") {
        setTheme(savedTheme);
      }
      const savedLang = window.localStorage.getItem("devvault_lang_v1");
      if (savedLang === "ar" || savedLang === "en") {
        setLang(savedLang);
      }
    } catch {
      // Ignore storage access failures
    }

    if (window.devvaultElectron?.isElectron) {
      setIsElectron(true);
      window.devvaultElectron.checkForUpdate?.().then(setUpdateInfo).catch(() => undefined);
    }

    setEncryptedEnvelope(loadEncryptedVault());
    setCollections(loadSavedCollections());
    setReqHistory(loadRequestHistory());

    // Zero-Knowledge guarantee: clear volatile decrypted memory on page unload
    const clearVolatile = () => {
      setMasterPassphrase(null);
      setVaultData(null);
    };
    window.addEventListener("beforeunload", clearVolatile);
    return () => window.removeEventListener("beforeunload", clearVolatile);
  }, []);

  // Sync theme & RTL/LTR attributes
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      window.localStorage.setItem("devvault_theme_v1", theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dir = "ltr";
    root.lang = lang;
    try {
      window.localStorage.setItem("devvault_lang_v1", lang);
    } catch {
      // Ignore
    }
  }, [lang]);

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo?.downloadUrl || !window.devvaultElectron?.installUpdate) return;
    setUpdatingApp(true);
    try {
      await window.devvaultElectron.installUpdate(updateInfo.downloadUrl);
    } finally {
      setUpdatingApp(false);
    }
  }, [updateInfo]);

  // Reset scroll to top on tool switch
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeModule]);

  // Build active environment secrets lookup map for {{VAR}} injection
  const activeEnvName = vaultData?.activeEnv ?? "Production";
  const activeSecretsMap = useMemo<Record<string, string>>(() => {
    if (!vaultData) return {};
    const list = vaultData.environments[vaultData.activeEnv] ?? [];
    const map: Record<string, string> = {};
    for (const item of list) {
      if (item.key.trim()) {
        map[item.key.trim()] = item.value;
      }
    }
    return map;
  }, [vaultData]);

  const activeSecretsCount = Object.keys(activeSecretsMap).length;

  // Vault Lifecycle Handlers (Real Web Crypto AES-256-GCM)
  const handleInitVault = useCallback(async (passphrase: string) => {
    const fresh = createEmptyVaultData();
    const envelope = await encryptVaultData(fresh, passphrase);
    saveEncryptedVault(envelope);
    setEncryptedEnvelope(envelope);
    setVaultData(fresh);
    setMasterPassphrase(passphrase);
  }, []);

  const handleUnlockVault = useCallback(
    async (passphrase: string) => {
      if (!encryptedEnvelope) {
        throw new Error("No encrypted vault found.");
      }
      const decrypted = await decryptVaultData(encryptedEnvelope, passphrase);
      setVaultData(decrypted);
      setMasterPassphrase(passphrase);
    },
    [encryptedEnvelope]
  );

  const handleLockVault = useCallback(() => {
    setVaultData(null);
    setMasterPassphrase(null);
  }, []);

  const handleUpdateVaultData = useCallback(
    async (nextData: VaultPlaintextData) => {
      if (!masterPassphrase) return;
      const envelope = await encryptVaultData(nextData, masterPassphrase);
      saveEncryptedVault(envelope);
      setEncryptedEnvelope(envelope);
      setVaultData(nextData);
    },
    [masterPassphrase]
  );

  const handleImportEncryptedEnvelope = useCallback(
    (envelope: EncryptedVaultEnvelope) => {
      saveEncryptedVault(envelope);
      setEncryptedEnvelope(envelope);
      setVaultData(null);
      setMasterPassphrase(null);
    },
    []
  );

  const handleResetVault = useCallback(() => {
    clearEncryptedVault();
    setEncryptedEnvelope(null);
    setVaultData(null);
    setMasterPassphrase(null);
  }, []);

  // Tool 1: Execute Live HTTP Request via /api/request-proxy
  const handleSendRequest = useCallback(async () => {
    if (!request.url.trim()) return;
    setReqLoading(true);
    setReqError(null);

    try {
      const prepared = buildEffectiveRequest(request, activeSecretsMap, true);
      const res = await fetch("/api/request-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: prepared.method,
          url: prepared.url,
          headers: prepared.headers,
          body: prepared.body,
          timeoutMs: 15000,
        }),
      });

      const data = (await res.json()) as ProxyResponseData & { error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || `Proxy returned HTTP ${res.status}`);
      }

      setResponse(data);

      // Save sanitized request template (never resolved secret values!) in history
      const histItem: RequestHistoryItem = {
        id: makeId("hist"),
        executedAt: data.executedAt,
        method: request.method,
        url: request.url,
        status: data.status,
        totalMs: data.totalMs,
        sizeBytes: data.sizeBytes,
        request: { ...request },
      };
      setReqHistory(appendRequestHistory(histItem));
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Failed to execute request.");
    } finally {
      setReqLoading(false);
    }
  }, [request, activeSecretsMap]);

  const handleSaveToCollection = useCallback(
    (name: string, collectionName: string) => {
      const entry: ApiRequestConfig = {
        ...request,
        id: makeId("col"),
        name,
        collectionName,
      };
      setCollections(saveCollectionRequest(entry));
    },
    [request]
  );

  const handleDeleteCollection = useCallback((id: string) => {
    setCollections(deleteCollectionRequest(id));
  }, []);

  const handleImportCollectionsBulk = useCallback((reqs: ApiRequestConfig[]) => {
    setCollections(saveCollectionRequestsBulk(reqs));
  }, []);

  const handleClearHistory = useCallback(() => {
    clearRequestHistory();
    setReqHistory([]);
  }, []);

  return (
    <div dir="ltr" className="h-screen w-screen flex flex-col overflow-hidden bg-canvas text-ink">
      {/* Custom Native Desktop Titlebar */}
      <DesktopTitleBar
        t={t}
        lang={lang}
        theme={theme}
        isElectron={isElectron}
        cloudMode={cloudMode && !isElectron}
        vaultUnlocked={Boolean(vaultData)}
        activeEnvName={activeEnvName}
        activeSecretsCount={activeSecretsCount}
        updateInfo={updateInfo}
        updatingApp={updatingApp}
        onInstallUpdate={() => void handleInstallUpdate()}
        onToggleTheme={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
        onToggleLang={() => setLang((prev) => (prev === "en" ? "ar" : "en"))}
        onClickVaultBadge={() => setActiveModule("vault")}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
      />

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <DesktopSidebar
          t={t}
          lang={lang}
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          isElectron={isElectron}
          vaultUnlocked={Boolean(vaultData)}
          activeEnvName={activeEnvName}
          activeSecretsCount={activeSecretsCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto vault-grid p-4 sm:p-6"
        >
          <div
            dir={lang === "ar" ? "rtl" : "ltr"}
            className="max-w-7xl mx-auto pb-8"
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeModule}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                {activeModule === "runner" && (
                  <ApiRunnerPanel
                    t={t}
                    request={request}
                    onChangeRequest={setRequest}
                    response={response}
                    loading={reqLoading}
                    error={reqError}
                    vaultUnlocked={Boolean(vaultData)}
                    activeEnvName={activeEnvName}
                    activeSecretsMap={activeSecretsMap}
                    collections={collections}
                    history={reqHistory}
                    onSendRequest={handleSendRequest}
                    onSaveToCollection={handleSaveToCollection}
                    onImportCollections={handleImportCollectionsBulk}
                    onLoadCollectionRequest={(loaded) => setRequest({ ...loaded })}
                    onDeleteCollectionRequest={handleDeleteCollection}
                    onClearHistory={handleClearHistory}
                    onJumpToCodegen={() => setActiveModule("codegen")}
                    onJumpToVault={() => setActiveModule("vault")}
                  />
                )}

                {activeModule === "vault" && (
                  <SecretsVaultPanel
                    t={t}
                    lang={lang}
                    cloudMode={cloudMode && !isElectron}
                    encryptedEnvelope={encryptedEnvelope}
                    vaultData={vaultData}
                    onInitVault={handleInitVault}
                    onUnlockVault={handleUnlockVault}
                    onLockVault={handleLockVault}
                    onUpdateVaultData={handleUpdateVaultData}
                    onImportEncryptedEnvelope={handleImportEncryptedEnvelope}
                    onResetVault={handleResetVault}
                  />
                )}

                {activeModule === "codegen" && (
                  <CodegenPanel
                    t={t}
                    request={request}
                    activeSecretsMap={activeSecretsMap}
                    onJumpToRunner={() => setActiveModule("runner")}
                  />
                )}

                {activeModule === "crypto" && <CryptoLabPanel t={t} lang={lang} />}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Bottom Desktop Status Bar */}
      <footer
        dir="ltr"
        className="h-7 shrink-0 bg-canvas-elevated border-t border-stroke px-3 flex items-center justify-between text-[11px] font-mono text-ink-muted select-none"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-indigo-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span
              dir={lang === "ar" ? "rtl" : "ltr"}
              className="font-sans font-medium truncate bidi-isolate"
            >
              {cloudMode && !isElectron ? t.engineCloudOnline : t.engineOnline}
            </span>
          </span>
          <span dir="ltr" className="hidden md:inline-flex items-center gap-1 text-amber-500 ltr-data">
            <Shield className="w-3 h-3" />
            AES-256-GCM • PBKDF2-SHA256
          </span>
        </div>

        <div dir="ltr" className="flex items-center gap-3 shrink-0 ltr-data">
          <span className="hidden sm:inline text-ink-secondary">
            Env: <strong className="text-violet-400">{activeEnvName}</strong>
          </span>
          <span>v2.0.1</span>
        </div>
      </footer>
    </div>
  );
}
