"use client";

import React, { useEffect, useState } from "react";
import {
  Minus,
  Square,
  Copy,
  X,
  Sun,
  Moon,
  Languages,
  Lock,
  Unlock,
  Menu,
  Download,
  ArrowUpCircle,
} from "lucide-react";
import type { Dictionary, Locale } from "@/lib/i18n";
import type { AppUpdateInfo } from "@/types/electron";

export const DESKTOP_RELEASE_URL = "/download/windows";

interface DesktopTitleBarProps {
  t: Dictionary;
  lang: Locale;
  theme: "dark" | "light";
  isElectron: boolean;
  cloudMode?: boolean;
  vaultUnlocked: boolean;
  activeEnvName: string;
  activeSecretsCount: number;
  updateInfo?: AppUpdateInfo | null;
  updatingApp?: boolean;
  onInstallUpdate?: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onClickVaultBadge: () => void;
  onToggleMobileMenu: () => void;
}

export function DesktopTitleBar({
  t,
  lang,
  theme,
  isElectron,
  cloudMode = false,
  vaultUnlocked,
  activeEnvName,
  activeSecretsCount,
  updateInfo = null,
  updatingApp = false,
  onInstallUpdate,
  onToggleTheme,
  onToggleLang,
  onClickVaultBadge,
  onToggleMobileMenu,
}: DesktopTitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const proseDir = lang === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    const api = typeof window !== "undefined" ? window.devvaultElectron : undefined;
    if (!api) return;
    api.isMaximized().then(setIsMaximized).catch(() => undefined);
    return api.onMaximizedChange((state) => setIsMaximized(state));
  }, []);

  const handleMinimize = () => {
    window.devvaultElectron?.minimize();
  };

  const handleMaximize = () => {
    if (window.devvaultElectron) {
      window.devvaultElectron.toggleMaximize().then(setIsMaximized).catch(() => undefined);
      return;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
      setIsMaximized(true);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
      setIsMaximized(false);
    }
  };

  const handleClose = () => {
    window.devvaultElectron?.close();
  };

  const modeLabel = isElectron ? t.modeDesktop : cloudMode ? t.modeCloud : t.modeWeb;

  return (
    <header
      dir="ltr"
      className="h-11 shrink-0 bg-canvas-elevated border-b border-stroke flex items-center justify-between px-3 electron-drag select-none z-30"
    >
      {/* Start: Brand & Runtime Mode */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="lg:hidden electron-no-drag p-1.5 rounded-md hover:bg-canvas-subtle text-ink-secondary"
          aria-label="Toggle navigation"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-indigo-500/25 via-violet-500/20 to-amber-500/25 border border-indigo-500/45 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
              <path
                d="M12 2.5L19.5 6.2V12.5C19.5 17.2 16.2 20.4 12 21.6C7.8 20.4 4.5 17.2 4.5 12.5V6.2L12 2.5Z"
                stroke="#818CF8"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="10.5" r="2.2" stroke="#F59E0B" strokeWidth="1.6" />
              <path
                d="M12 12.7V16.8M12 15H14"
                stroke="#F59E0B"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="font-bold text-xs sm:text-sm tracking-tight text-ink truncate">
            {t.appName}
          </span>
        </div>

        <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30">
          <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
          <span dir={proseDir}>{modeLabel}</span>
        </span>

        <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-canvas-subtle text-ink-muted border border-stroke">
          <span dir={proseDir}>{t.offlineFirstBadge}</span>
        </span>
      </div>

      {/* End: Vault Pill + Lang + Theme + Download/Update + Window Controls */}
      <div className="flex items-center gap-1.5 electron-no-drag">
        <button
          type="button"
          onClick={onClickVaultBadge}
          className={`hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors ${
            vaultUnlocked
              ? "bg-emerald-500/15 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
              : "bg-amber-500/15 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/30"
          }`}
        >
          {vaultUnlocked ? (
            <>
              <Unlock className="w-3 h-3" />
              <span className="font-mono ltr-data">
                {activeEnvName} ({activeSecretsCount})
              </span>
            </>
          ) : (
            <>
              <Lock className="w-3 h-3" />
              <span dir={proseDir}>{t.controls.vaultLocked}</span>
            </>
          )}
        </button>

        <div className="h-4 w-px bg-stroke mx-1 hidden sm:block" />

        <button
          type="button"
          onClick={onToggleLang}
          className="h-7 px-2.5 rounded-md bg-canvas-subtle hover:bg-stroke text-ink-secondary hover:text-ink border border-stroke text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
          title={lang === "en" ? "التبديل إلى العربية" : "Switch to English"}
        >
          <Languages className="w-3.5 h-3.5 text-violet-400" />
          <span>{t.controls.switchLang}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="h-7 w-7 rounded-md bg-canvas-subtle hover:bg-stroke text-ink-secondary hover:text-ink border border-stroke inline-flex items-center justify-center transition-colors"
          title={t.controls.switchTheme}
          aria-label={t.controls.switchTheme}
        >
          {theme === "dark" ? (
            <Sun className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-indigo-600" />
          )}
        </button>

        {isElectron ? (
          <>
            {updateInfo?.updateAvailable && updateInfo.downloadUrl && onInstallUpdate && (
              <button
                type="button"
                onClick={onInstallUpdate}
                disabled={updatingApp}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 border border-emerald-500/35 disabled:opacity-60 transition-colors"
                title={`v${updateInfo.latestVersion}`}
              >
                <ArrowUpCircle className={`w-3.5 h-3.5 ${updatingApp ? "animate-spin" : ""}`} />
                <span dir={proseDir}>
                  {updatingApp
                    ? t.controls.updating
                    : `${t.controls.updateReady} v${updateInfo.latestVersion}`}
                </span>
              </button>
            )}
            <div className="h-4 w-px bg-stroke mx-1" />
            <div className="flex items-center gap-0.5 ltr-data">
              <button
                type="button"
                onClick={handleMinimize}
                className="h-7 w-8 rounded-md hover:bg-canvas-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors"
                title={t.controls.minimize}
                aria-label={t.controls.minimize}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleMaximize}
                className="h-7 w-8 rounded-md hover:bg-canvas-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors"
                title={isMaximized ? t.controls.restore : t.controls.maximize}
                aria-label={t.controls.maximize}
              >
                {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="h-7 w-8 rounded-md hover:bg-rose-500 hover:text-white text-ink-secondary inline-flex items-center justify-center transition-colors"
                title={t.controls.close}
                aria-label={t.controls.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <a
            href={DESKTOP_RELEASE_URL}
            className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold bg-indigo-500 hover:bg-indigo-400 text-white transition-colors"
          >
            <Download className="w-3 h-3" />
            <span dir={proseDir}>{t.controls.desktopAppCta}</span>
          </a>
        )}
      </div>
    </header>
  );
}
