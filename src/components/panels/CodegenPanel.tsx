"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Code2,
  Copy,
  Check,
  Download,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import type { ApiRequestConfig, CodegenLanguage } from "@/types/studio";
import type { Dictionary } from "@/lib/i18n";
import { generateCodeSnippet } from "@/lib/codegen";
import { downloadTextFile } from "@/lib/formatters";

interface CodegenPanelProps {
  t: Dictionary;
  request: ApiRequestConfig;
  activeSecretsMap: Record<string, string>;
  onJumpToRunner: () => void;
}

const LANGUAGES: {
  id: CodegenLanguage;
  label: string;
  tag: string;
  ext: string;
}[] = [
  { id: "nextjs-fetch", label: "Next.js Fetch", tag: "TS", ext: "ts" },
  { id: "ts-axios", label: "TypeScript Axios", tag: "TS", ext: "ts" },
  { id: "react-native", label: "React Native", tag: "RN", ext: "ts" },
  { id: "curl", label: "cURL", tag: "SH", ext: "sh" },
  { id: "python-requests", label: "Python (requests)", tag: "PY", ext: "py" },
  { id: "rust-reqwest", label: "Rust (reqwest)", tag: "RS", ext: "rs" },
];

export function CodegenPanel({
  t,
  request,
  activeSecretsMap,
  onJumpToRunner,
}: CodegenPanelProps) {
  const [selectedLang, setSelectedLang] = useState<CodegenLanguage>("nextjs-fetch");
  const [maskSecrets, setMaskSecrets] = useState(true);
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () => generateCodeSnippet(selectedLang, request, activeSecretsMap, maskSecrets),
    [selectedLang, request, activeSecretsMap, maskSecrets]
  );

  const lines = useMemo(() => generated.code.split("\n"), [generated.code]);
  const activeMeta = LANGUAGES.find((l) => l.id === selectedLang) ?? LANGUAGES[0];

  const handleCopy = () => {
    navigator.clipboard?.writeText(generated.code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = async () => {
    await downloadTextFile(
      generated.code,
      generated.filename,
      activeMeta.label,
      activeMeta.ext
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-400">
            <Code2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">{t.codegen.title}</h1>
            <p className="text-xs text-ink-secondary mt-0.5">{t.codegen.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onJumpToRunner}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-canvas-subtle hover:bg-stroke text-ink border border-stroke transition-colors"
        >
          <span>{t.codegen.editInRunner}</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400" />
        </button>
      </div>

      {/* Synced Request Summary Strip */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 flex-1">
          <span className="text-[11px] font-semibold text-ink-muted shrink-0">
            {t.codegen.activeRequestLabel}:
          </span>
          <div
            dir="ltr"
            className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-1 ltr-data"
          >
            <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 shrink-0">
              {request.method}
            </span>
            <span className="font-mono text-xs text-ink truncate">
              {request.url || "https://api.example.com"}
            </span>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={maskSecrets}
            onChange={(e) => setMaskSecrets(e.target.checked)}
            className="w-4 h-4 accent-violet-500 cursor-pointer shrink-0"
          />
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>{t.codegen.maskSecretsLabel}</span>
        </label>
      </div>

      {/* 6-Language Pill Selector + Code Output Canvas */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stroke">
          <div dir="ltr" className="flex flex-wrap gap-1.5 ltr-data">
            {LANGUAGES.map((lang) => {
              const active = selectedLang === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setSelectedLang(lang.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-all ${
                    active
                      ? "bg-indigo-500 text-white border-indigo-400 shadow-glowIndigo"
                      : "bg-canvas-subtle text-ink-secondary border-stroke hover:border-stroke-strong hover:text-ink"
                  }`}
                >
                  <span
                    className={`px-1 py-0.5 rounded text-[9px] font-mono font-bold ltr-data ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-canvas text-amber-500 border border-stroke"
                    }`}
                  >
                    {lang.tag}
                  </span>
                  <span className="ltr-data">{lang.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="h-8 px-3 rounded-lg text-xs font-medium bg-canvas-subtle hover:bg-stroke text-ink border border-stroke inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-amber-500" />
              {t.codegen.downloadCode}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3.5 rounded-lg text-xs font-semibold bg-violet-500 hover:bg-violet-400 text-white inline-flex items-center gap-1.5 shadow-glowViolet transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {t.common.copied}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  {t.codegen.copyCode}
                </>
              )}
            </button>
          </div>
        </div>

        <motion.div
          key={`${selectedLang}-${maskSecrets}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="rounded-xl bg-canvas border border-stroke overflow-hidden"
        >
          <div
            dir="ltr"
            className="px-4 py-2 bg-canvas-subtle border-b border-stroke flex items-center justify-between text-[11px] font-mono text-ink-muted ltr-data"
          >
            <span>{generated.filename}</span>
            <span>
              {lines.length} {t.codegen.linesCount}
            </span>
          </div>

          <div dir="ltr" className="p-4 overflow-x-auto font-mono text-xs leading-6 ltr-data">
            {lines.map((line, i) => (
              <div key={i} className="flex gap-4 hover:bg-canvas-subtle/50 rounded px-1">
                <span className="w-7 text-end text-[10px] text-ink-muted select-none shrink-0 pt-0.5">
                  {i + 1}
                </span>
                <pre className="whitespace-pre text-ink flex-1">{line || " "}</pre>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
