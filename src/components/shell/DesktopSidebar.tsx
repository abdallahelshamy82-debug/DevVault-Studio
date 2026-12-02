"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Zap,
  KeyRound,
  Code2,
  Fingerprint,
  Lock,
  Unlock,
  Download,
} from "lucide-react";
import type { Dictionary, Locale } from "@/lib/i18n";
import { DESKTOP_RELEASE_URL } from "@/components/shell/DesktopTitleBar";

export type StudioModule = "runner" | "vault" | "codegen" | "crypto";

interface DesktopSidebarProps {
  t: Dictionary;
  lang: Locale;
  activeModule: StudioModule;
  onSelectModule: (key: StudioModule) => void;
  isElectron: boolean;
  vaultUnlocked: boolean;
  activeEnvName: string;
  activeSecretsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function DesktopSidebar({
  t,
  lang,
  activeModule,
  onSelectModule,
  isElectron,
  vaultUnlocked,
  activeEnvName,
  activeSecretsCount,
  mobileOpen,
  onCloseMobile,
}: DesktopSidebarProps) {
  const isAr = lang === "ar";
  const proseDir = isAr ? "rtl" : "ltr";

  const navItems: {
    key: StudioModule;
    label: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      key: "runner",
      label: t.nav.apiRunner,
      sub: t.nav.apiRunnerSub,
      icon: Zap,
    },
    {
      key: "vault",
      label: t.nav.vault,
      sub: t.nav.vaultSub,
      icon: KeyRound,
    },
    {
      key: "codegen",
      label: t.nav.codegen,
      sub: t.nav.codegenSub,
      icon: Code2,
    },
    {
      key: "crypto",
      label: t.nav.cryptoLab,
      sub: t.nav.cryptoLabSub,
      icon: Fingerprint,
    },
  ];

  const handleSelect = (key: StudioModule) => {
    onSelectModule(key);
    onCloseMobile();
  };

  const sidebarContent = (
    <aside
      dir="ltr"
      className="w-64 h-full bg-canvas-elevated border-e border-stroke flex flex-col justify-between select-none"
    >
      <div className="p-3 space-y-5 overflow-y-auto">
        <div>
          <div
            dir={proseDir}
            className={`px-2.5 mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted ${
              isAr ? "text-right" : "text-left"
            }`}
          >
            {t.nav.sectionWorkbench}
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelect(item.key)}
                  className={`relative w-full px-3 py-2.5 rounded-lg flex items-center gap-3 transition-colors ${
                    isActive
                      ? "text-ink"
                      : "text-ink-secondary hover:text-ink hover:bg-canvas-subtle/70"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="devvaultActiveNav"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-indigo-500/15 border border-indigo-500/35"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 ${
                      isActive ? "text-indigo-400" : "text-ink-muted"
                    }`}
                  />
                  <div
                    dir={proseDir}
                    className={`relative z-10 min-w-0 flex-1 ${
                      isAr ? "text-right" : "text-left"
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{item.label}</div>
                    <div className="text-[10px] text-ink-muted truncate mt-0.5">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer: Vault Widget + Web Desktop Download Promo */}
      <div className="p-3 border-t border-stroke bg-canvas-subtle/40 space-y-2.5">
        <button
          type="button"
          onClick={() => handleSelect("vault")}
          className="w-full text-left p-3 rounded-xl bg-canvas border border-stroke hover:border-indigo-500/40 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <span
              dir="ltr"
              className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-muted ltr-data"
            >
              {vaultUnlocked ? (
                <Unlock className="w-3 h-3 text-emerald-500" />
              ) : (
                <Lock className="w-3 h-3 text-amber-500" />
              )}
              AES-256-GCM
            </span>
            <span
              dir={proseDir}
              className={`text-[10px] font-mono font-bold ${
                vaultUnlocked ? "text-emerald-500" : "text-amber-500"
              }`}
            >
              {vaultUnlocked ? t.controls.vaultUnlocked : t.controls.vaultLocked}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono">
            <span dir="ltr" className="text-ink-secondary ltr-data">
              {activeEnvName}
            </span>
            <span dir={proseDir} className="text-indigo-400 font-semibold">
              <span dir="ltr" className="ltr-data">
                {activeSecretsCount}
              </span>{" "}
              {activeSecretsCount === 1 ? t.common.secretSingular : t.common.secretsCount}
            </span>
          </div>
        </button>

        {!isElectron && (
          <div className="p-3 rounded-xl bg-gradient-to-br from-indigo-500/10 to-violet-500/10 border border-indigo-500/25 space-y-2">
            <div
              dir={proseDir}
              className={`text-[11px] font-bold text-ink leading-snug ${
                isAr ? "text-right" : "text-left"
              }`}
            >
              {t.controls.desktopPromoTitle}
            </div>
            <p
              dir={proseDir}
              className={`text-[10px] text-ink-secondary leading-relaxed ${
                isAr ? "text-right" : "text-left"
              }`}
            >
              {t.controls.desktopPromoDesc}
            </p>
            <a
              href={DESKTOP_RELEASE_URL}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/35 text-[11px] font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span dir={proseDir}>{t.controls.desktopAppCta}</span>
            </a>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="relative z-10 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
        </div>
      )}
    </>
  );
}
