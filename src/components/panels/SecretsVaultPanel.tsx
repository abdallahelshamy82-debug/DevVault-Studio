"use client";

import React, { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  KeyRound,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Check,
  Upload,
  Download,
  ShieldCheck,
  FileCode2,
  AlertCircle,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import type {
  EncryptedVaultEnvelope,
  VaultEnvName,
  VaultPlaintextData,
} from "@/types/studio";
import type { Dictionary, Locale } from "@/lib/i18n";
import { DESKTOP_RELEASE_URL } from "@/components/shell/DesktopTitleBar";
import {
  evaluatePassphraseStrength,
  parseDotEnv,
  serializeDotEnv,
} from "@/lib/vaultCrypto";
import { downloadTextFile, makeId } from "@/lib/formatters";

interface SecretsVaultPanelProps {
  t: Dictionary;
  lang: Locale;
  cloudMode?: boolean;
  encryptedEnvelope: EncryptedVaultEnvelope | null;
  vaultData: VaultPlaintextData | null;
  onInitVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<void>;
  onLockVault: () => void;
  onUpdateVaultData: (next: VaultPlaintextData) => Promise<void>;
  onImportEncryptedEnvelope: (envelope: EncryptedVaultEnvelope) => void;
  onResetVault: () => void;
}

const ENV_NAMES: VaultEnvName[] = ["Production", "Staging", "Local"];

export function SecretsVaultPanel({
  t,
  lang,
  cloudMode = false,
  encryptedEnvelope,
  vaultData,
  onInitVault,
  onUnlockVault,
  onLockVault,
  onUpdateVaultData,
  onImportEncryptedEnvelope,
  onResetVault,
}: SecretsVaultPanelProps) {
  const [passphrase, setPassphrase] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Unlocked editing states
  const [selectedEnv, setSelectedEnv] = useState<VaultEnvName>(
    vaultData?.activeEnv ?? "Production"
  );
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showEnvImporter, setShowEnvImporter] = useState(false);
  const [envPasteText, setEnvPasteText] = useState("");

  const encFileInputRef = useRef<HTMLInputElement | null>(null);
  const envFileInputRef = useRef<HTMLInputElement | null>(null);

  const isUnlocked = Boolean(vaultData);
  const hasExistingVault = Boolean(encryptedEnvelope);
  const strength = evaluatePassphraseStrength(passphrase);

  const strengthLabel = {
    weak: t.vault.strengthWeak,
    fair: t.vault.strengthFair,
    strong: t.vault.strengthStrong,
    fortress: t.vault.strengthFortress,
  }[strength.labelKey];

  const handleInitOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!hasExistingVault) {
      if (passphrase.length < 4) {
        setError("Master passphrase must be at least 4 characters.");
        return;
      }
      if (passphrase !== confirmPass) {
        setError(t.vault.passphraseMismatch);
        return;
      }
      setBusy(true);
      try {
        await onInitVault(passphrase);
        setPassphrase("");
        setConfirmPass("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Initialization failed.");
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await onUnlockVault(passphrase);
      setPassphrase("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unlock failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultData) return;
    const cleanKey = newKey.trim().replace(/\s+/g, "_");
    if (!cleanKey) return;

    const currentList = vaultData.environments[selectedEnv] ?? [];
    const existingIdx = currentList.findIndex((s) => s.key === cleanKey);
    const updatedList =
      existingIdx >= 0
        ? currentList.map((item, idx) =>
            idx === existingIdx ? { ...item, value: newValue } : item
          )
        : [
            ...currentList,
            {
              id: makeId("sec"),
              key: cleanKey,
              value: newValue,
            },
          ];

    await onUpdateVaultData({
      ...vaultData,
      environments: {
        ...vaultData.environments,
        [selectedEnv]: updatedList,
      },
      updatedAt: new Date().toISOString(),
    });

    setNewKey("");
    setNewValue("");
  };

  const handleDeleteSecret = async (id: string) => {
    if (!vaultData) return;
    const updatedList = (vaultData.environments[selectedEnv] ?? []).filter(
      (s) => s.id !== id
    );
    await onUpdateVaultData({
      ...vaultData,
      environments: {
        ...vaultData.environments,
        [selectedEnv]: updatedList,
      },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSetActiveEnv = async (env: VaultEnvName) => {
    setSelectedEnv(env);
    if (!vaultData) return;
    await onUpdateVaultData({
      ...vaultData,
      activeEnv: env,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleApplyDotEnvImport = async () => {
    if (!vaultData || !envPasteText.trim()) return;
    const parsed = parseDotEnv(envPasteText);
    if (parsed.length === 0) return;

    const existing = [...(vaultData.environments[selectedEnv] ?? [])];
    for (const item of parsed) {
      const idx = existing.findIndex((e) => e.key === item.key);
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], value: item.value };
      } else {
        existing.push(item);
      }
    }

    await onUpdateVaultData({
      ...vaultData,
      environments: {
        ...vaultData.environments,
        [selectedEnv]: existing,
      },
      updatedAt: new Date().toISOString(),
    });

    setEnvPasteText("");
    setShowEnvImporter(false);
  };

  const handleEnvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setEnvPasteText(text);
      setShowEnvImporter(true);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleEncFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === "string" ? reader.result : "";
        const parsed = JSON.parse(text) as EncryptedVaultEnvelope;
        if (
          parsed?.format === "devvault-aes-256-gcm" &&
          typeof parsed.ciphertext === "string" &&
          typeof parsed.salt === "string" &&
          typeof parsed.iv === "string"
        ) {
          onImportEncryptedEnvelope(parsed);
          setNotice(t.vault.importEncSuccess);
          setError(null);
        } else {
          setError(t.vault.importEncInvalid);
        }
      } catch {
        setError(t.vault.importEncInvalid);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleExportDotEnv = async () => {
    if (!vaultData) return;
    const content = serializeDotEnv(
      selectedEnv,
      vaultData.environments[selectedEnv] ?? []
    );
    await downloadTextFile(
      content,
      `.env.${selectedEnv.toLowerCase()}`,
      "Environment File",
      "env"
    );
  };

  const handleExportEncrypted = async () => {
    if (!encryptedEnvelope) return;
    await downloadTextFile(
      JSON.stringify(encryptedEnvelope, null, 2),
      "secrets.devvault.enc",
      "DevVault Encrypted Archive",
      "enc"
    );
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const activeList = vaultData ? vaultData.environments[selectedEnv] ?? [] : [];

  return (
    <div className="space-y-5">
      {/* Hidden File Inputs */}
      <input
        ref={encFileInputRef}
        type="file"
        accept=".enc,.json"
        onChange={handleEncFileUpload}
        className="hidden"
      />
      <input
        ref={envFileInputRef}
        type="file"
        accept=".env,.txt"
        onChange={handleEnvFileUpload}
        className="hidden"
      />

      {/* Header Card */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-500">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">{t.vault.title}</h1>
            <p className="text-xs text-ink-secondary mt-0.5">{t.vault.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => encFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-violet-400" />
            {t.vault.importEncBtn}
          </button>

          {encryptedEnvelope && (
            <button
              type="button"
              onClick={handleExportEncrypted}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-amber-500" />
              {t.vault.exportEncBtn}
            </button>
          )}

          {isUnlocked && (
            <button
              type="button"
              onClick={() => {
                setRevealedIds({});
                onLockVault();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-glowAmber transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              {t.vault.lockButton}
            </button>
          )}
        </div>
      </div>

      {/* Cloud Web Zero-Knowledge Transparency Notice */}
      {cloudMode && (
        <div
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-ink">{t.vault.cloudNoticeTitle}</div>
              <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                {t.vault.cloudNoticeDesc}
              </p>
            </div>
          </div>
          <a
            href={DESKTOP_RELEASE_URL}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 hover:bg-indigo-400 text-white shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.controls.desktopAppCta}</span>
          </a>
        </div>
      )}

      {/* LOCKED OR INITIAL SETUP SCREEN */}
      {!vaultData ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-xl mx-auto rounded-2xl bg-canvas-elevated border border-stroke p-6 sm:p-8 shadow-panel space-y-5"
        >
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-amber-500/20 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-ink">
              {hasExistingVault ? t.vault.unlockTitle : t.vault.setupTitle}
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {hasExistingVault ? t.vault.unlockDesc : t.vault.setupDesc}
            </p>
          </div>

          {notice && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleInitOrUnlock} className="space-y-3.5">
            <div>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={t.vault.passphrasePlaceholder}
                autoComplete="new-password"
                className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-stroke focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none text-sm font-mono text-ink ltr-data"
              />
              {!hasExistingVault && passphrase.length > 0 && (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="flex-1 flex gap-1">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          step <= strength.score
                            ? strength.score <= 1
                              ? "bg-rose-500"
                              : strength.score === 2
                                ? "bg-amber-500"
                                : strength.score === 3
                                  ? "bg-indigo-500"
                                  : "bg-emerald-500"
                            : "bg-canvas-subtle"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-semibold text-ink-secondary">
                    {strengthLabel}
                  </span>
                </div>
              )}
            </div>

            {!hasExistingVault && (
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder={t.vault.confirmPlaceholder}
                autoComplete="new-password"
                className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-stroke focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none text-sm font-mono text-ink ltr-data"
              />
            )}

            <button
              type="submit"
              disabled={busy || !passphrase}
              className="w-full h-11 rounded-lg bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-500 hover:brightness-110 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-glowIndigo transition-all"
            >
              {hasExistingVault ? (
                <>
                  <Unlock className="w-4 h-4" />
                  {t.vault.unlockButton}
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  {t.vault.initButton}
                </>
              )}
            </button>
          </form>

          {hasExistingVault && (
            <div className="pt-3 border-t border-stroke flex items-center justify-between text-[11px] text-ink-muted">
              <span className="font-mono ltr-data">
                AES-256-GCM • PBKDF2 ({encryptedEnvelope?.iterations.toLocaleString()} iter)
              </span>
              <button
                type="button"
                onClick={onResetVault}
                className="text-rose-500 hover:underline inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                {t.vault.resetVault}
              </button>
            </div>
          )}
        </motion.div>
      ) : (
        /* UNLOCKED VAULT WORKSPACE */
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          {/* Environment Selector + .env Import/Export Bar */}
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {ENV_NAMES.map((env) => {
                const count = vaultData.environments[env]?.length ?? 0;
                const isSelected = selectedEnv === env;
                const isRunnerActive = vaultData.activeEnv === env;
                return (
                  <button
                    key={env}
                    type="button"
                    onClick={() => handleSetActiveEnv(env)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors ${
                      isSelected
                        ? "bg-indigo-500/15 text-indigo-400 border-indigo-500/40"
                        : "bg-canvas-subtle text-ink-secondary border-stroke hover:border-stroke-strong"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        env === "Production"
                          ? "bg-rose-400"
                          : env === "Staging"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                      }`}
                    />
                    <span className="ltr-data">{env}</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-canvas border border-stroke text-ink-muted ltr-data">
                      {count}
                    </span>
                    {isRunnerActive && (
                      <span className="text-[10px] text-emerald-500 font-bold">●</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEnvImporter((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
                {t.vault.importEnvBtn}
              </button>
              <button
                type="button"
                onClick={handleExportDotEnv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                {t.vault.exportEnvBtn}
              </button>
            </div>
          </div>

          {/* Optional Paste / File .env Importer */}
          {showEnvImporter && (
            <div className="rounded-xl bg-canvas-elevated border border-indigo-500/35 p-4 shadow-panel space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">{t.vault.pasteEnvTitle}</span>
                <button
                  type="button"
                  onClick={() => envFileInputRef.current?.click()}
                  className="text-xs text-indigo-400 hover:underline inline-flex items-center gap-1"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {t.vault.uploadEnvFile}
                </button>
              </div>
              <textarea
                dir="ltr"
                value={envPasteText}
                onChange={(e) => setEnvPasteText(e.target.value)}
                rows={4}
                placeholder={t.vault.pasteEnvPlaceholder}
                className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEnvImporter(false)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-canvas-subtle border border-stroke text-ink-secondary"
                >
                  {t.common.clear}
                </button>
                <button
                  type="button"
                  onClick={handleApplyDotEnvImport}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 hover:bg-indigo-400 text-white inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t.vault.applyImportEnv}
                </button>
              </div>
            </div>
          )}

          {/* Add New Secret Row */}
          <form
            onSubmit={handleAddSecret}
            className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-ink">
                {t.vault.addSecretTitle} —{" "}
                <span className="font-mono text-indigo-400 ltr-data">{selectedEnv}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t.vault.activeInjectionBadge}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                dir="ltr"
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder={t.vault.keyPlaceholder}
                className="sm:w-1/3 h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono font-semibold text-amber-500 placeholder:text-ink-muted ltr-data"
              />
              <input
                dir="ltr"
                type="password"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder={t.vault.valPlaceholder}
                className="flex-1 h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none text-xs font-mono text-ink ltr-data"
              />
              <button
                type="submit"
                disabled={!newKey.trim()}
                className="h-10 px-4 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-glowIndigo shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {t.vault.addSecretBtn}
              </button>
            </div>
          </form>

          {/* Stored Encrypted Secrets Table */}
          <div className="rounded-xl bg-canvas-elevated border border-stroke overflow-hidden shadow-panel">
            {activeList.length === 0 ? (
              <div className="p-10 text-center text-xs text-ink-muted">
                {t.vault.noSecretsInEnv}
              </div>
            ) : (
              <>
                {/* Mobile Card Layout (< 640px) — Zero Horizontal Overflow */}
                <div className="sm:hidden divide-y divide-stroke">
                  {activeList.map((secret) => {
                    const revealed = Boolean(revealedIds[secret.id]);
                    const templateRef = `{{${secret.key}}}`;
                    return (
                      <div key={`mob-${secret.id}`} className="p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            dir="ltr"
                            className="font-mono text-xs font-bold text-amber-500 ltr-data truncate"
                          >
                            {secret.key}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedIds((prev) => ({
                                  ...prev,
                                  [secret.id]: !prev[secret.id],
                                }))
                              }
                              className="p-1.5 rounded-md bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary hover:text-ink"
                              title={revealed ? t.vault.hide : t.vault.reveal}
                            >
                              {revealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(`mob-val-${secret.id}`, secret.value)}
                              className="p-1.5 rounded-md bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary hover:text-ink"
                              title={t.common.copy}
                            >
                              {copiedId === `mob-val-${secret.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSecret(secret.id)}
                              className="p-1.5 rounded-md bg-canvas-subtle hover:bg-rose-500/15 border border-stroke text-ink-muted hover:text-rose-500"
                              title={t.common.delete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div
                          dir="ltr"
                          className="p-2 rounded-lg bg-canvas border border-stroke font-mono text-[11px] text-ink-secondary break-all ltr-data"
                        >
                          {revealed ? secret.value : "••••••••••••••••••••"}
                        </div>

                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            dir="ltr"
                            onClick={() => handleCopy(`mob-tpl-${secret.id}`, templateRef)}
                            className="px-2 py-1 rounded-md bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-violet-400 font-mono text-[10px] inline-flex items-center gap-1 ltr-data"
                            title={t.vault.copyTemplate}
                          >
                            {copiedId === `mob-tpl-${secret.id}` ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {templateRef}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop & Tablet Table (>= 640px) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-canvas-subtle border-b border-stroke text-ink-muted text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-4 text-start font-semibold">{t.common.key}</th>
                        <th className="py-2.5 px-4 text-start font-semibold">{t.common.value}</th>
                        <th className="py-2.5 px-4 text-end font-semibold">{t.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stroke">
                      {activeList.map((secret) => {
                        const revealed = Boolean(revealedIds[secret.id]);
                        const templateRef = `{{${secret.key}}}`;
                        return (
                          <tr key={secret.id} className="hover:bg-canvas-subtle/60 transition-colors">
                            <td
                              dir="ltr"
                              className="py-3 px-4 font-mono font-bold text-amber-500 ltr-data whitespace-nowrap"
                            >
                              {secret.key}
                            </td>
                            <td
                              dir="ltr"
                              className="py-3 px-4 font-mono text-ink-secondary ltr-data break-all"
                            >
                              {revealed ? secret.value : "••••••••••••••••••••"}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedIds((prev) => ({
                                      ...prev,
                                      [secret.id]: !prev[secret.id],
                                    }))
                                  }
                                  className="p-1.5 rounded-md bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary hover:text-ink"
                                  title={revealed ? t.vault.hide : t.vault.reveal}
                                >
                                  {revealed ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  dir="ltr"
                                  onClick={() => handleCopy(`tpl-${secret.id}`, templateRef)}
                                  className="px-2 py-1 rounded-md bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-violet-400 font-mono text-[10px] inline-flex items-center gap-1 ltr-data"
                                  title={t.vault.copyTemplate}
                                >
                                  {copiedId === `tpl-${secret.id}` ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  {templateRef}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(`val-${secret.id}`, secret.value)}
                                  className="p-1.5 rounded-md bg-canvas-subtle hover:bg-stroke border border-stroke text-ink-secondary hover:text-ink"
                                  title={t.common.copy}
                                >
                                  {copiedId === `val-${secret.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSecret(secret.id)}
                                  className="p-1.5 rounded-md bg-canvas-subtle hover:bg-rose-500/15 border border-stroke text-ink-muted hover:text-rose-500"
                                  title={t.common.delete}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Live AES-256-GCM Ciphertext Proof Panel */}
          {encryptedEnvelope && (
            <div className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stroke">
                <div className="flex items-center gap-2 text-xs font-bold text-ink">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>{t.vault.cryptoProofTitle}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  {t.vault.statusEncrypted}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono">
                <div className="p-2.5 rounded-lg bg-canvas border border-stroke">
                  <div className="text-[10px] font-sans text-ink-muted mb-1">
                    {t.vault.cipherMeta}
                  </div>
                  <div dir="ltr" className="text-indigo-400 font-semibold ltr-data">
                    AES-256-GCM • {encryptedEnvelope.kdf} ({encryptedEnvelope.iterations.toLocaleString()})
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-canvas border border-stroke">
                  <div className="text-[10px] font-sans text-ink-muted mb-1">
                    {t.vault.saltLabel}
                  </div>
                  <div dir="ltr" className="text-amber-500 truncate ltr-data">
                    {encryptedEnvelope.salt}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-canvas border border-stroke">
                  <div className="text-[10px] font-sans text-ink-muted mb-1">
                    {t.vault.ivLabel}
                  </div>
                  <div dir="ltr" className="text-violet-400 truncate ltr-data">
                    {encryptedEnvelope.iv}
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-canvas border border-stroke">
                <div className="text-[10px] font-sans text-ink-muted mb-1">
                  {t.vault.ciphertextPreview}
                </div>
                <div
                  dir="ltr"
                  className="text-[11px] font-mono text-ink-secondary break-all line-clamp-2 ltr-data"
                >
                  {encryptedEnvelope.ciphertext}
                </div>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
