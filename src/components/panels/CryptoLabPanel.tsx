"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Fingerprint,
  ShieldCheck,
  ShieldX,
  Clock,
  KeyRound,
  Copy,
  Check,
  Sparkles,
  Hash,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Binary,
  RefreshCw,
} from "lucide-react";
import type { JwtAlgorithm } from "@/types/studio";
import type { Dictionary, Locale } from "@/lib/i18n";
import {
  computeDigest,
  computeHmac,
  constantTimeEqual,
  decodeJwt,
  generateDemoAsymmetricJwt,
  signJwt,
  verifyJwtAsymmetric,
  verifyJwtHmac,
  type HashEncoding,
} from "@/lib/jwtCrypto";
import {
  decodeBase64UrlUtf8,
  decodeBase64Utf8,
  decodeUrlComponentSafe,
  encodeBase64UrlUtf8,
  encodeBase64Utf8,
  encodeUrlComponentSafe,
  generateSecureSecret,
  generateUuidV4,
  type SecretGenFormat,
} from "@/lib/encodingLab";
import { formatCountdown, formatUnixDate } from "@/lib/formatters";

interface CryptoLabPanelProps {
  t: Dictionary;
  lang: Locale;
}

const EXPIRY_PRESETS = [
  { label: "15m", seconds: 900 },
  { label: "1h", seconds: 3600 },
  { label: "24h", seconds: 86400 },
  { label: "7d", seconds: 604800 },
  { label: "Expired (-1h)", seconds: -3600 },
];

export function CryptoLabPanel({ t, lang }: CryptoLabPanelProps) {
  const [subTab, setSubTab] = useState<"jwt" | "hash" | "encode">("jwt");

  // JWT Inspector State
  const [jwtToken, setJwtToken] = useState("");
  const [verifySecret, setVerifySecret] = useState("devvault-super-secret-key-256");
  const [verifyPublicKeyPem, setVerifyPublicKeyPem] = useState("");
  const [verifyState, setVerifyState] = useState<{
    checked: boolean;
    verified: boolean;
    supported: boolean;
    alg: string;
    error?: string;
  }>({ checked: false, verified: false, supported: true, alg: "HS256" });

  // Encoders & CSPRNG Keygen State
  const [encodeInput, setEncodeInput] = useState('{"service":"devvault","mode":"zero-knowledge"}');
  const [encodeOutput, setEncodeOutput] = useState("");
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [uuidValue, setUuidValue] = useState("");
  const [secretFormat, setSecretFormat] = useState<SecretGenFormat>("api-key");
  const [secretBytes, setSecretBytes] = useState(32);
  const [generatedSecret, setGeneratedSecret] = useState("");

  // Live 1-second clock ONLY initialized on client mount (prevents SSR hydration mismatch!)
  const [nowSec, setNowSec] = useState<number | null>(null);

  // JWT Signer Builder State
  const [builderAlg, setBuilderAlg] = useState<JwtAlgorithm>("HS256");
  const [builderExpirySec, setBuilderExpirySec] = useState(3600);
  const [builderSecret, setBuilderSecret] = useState("devvault-super-secret-key-256");
  const [builderPayload, setBuilderPayload] = useState(
    JSON.stringify(
      {
        sub: "usr_devvault_01",
        name: "DevVault Engineer",
        role: "admin",
        iss: "devvault.studio",
      },
      null,
      2
    )
  );
  const [builderError, setBuilderError] = useState<string | null>(null);

  // SHA & HMAC Workbench State
  const [hashInput, setHashInput] = useState('{"event":"vault.rotated","env":"Production"}');
  const [hmacSecret, setHmacSecret] = useState("whsec_devvault_signing_key");
  const [encoding, setEncoding] = useState<HashEncoding>("hex-lower");
  const [digests, setDigests] = useState({
    sha256: "",
    sha512: "",
    hmac256: "",
    hmac512: "",
  });
  const [compareInput, setCompareInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Initialize live ticking clock + generate an initial real HS256 JWT on client mount
  useEffect(() => {
    const current = Math.floor(Date.now() / 1000);
    setNowSec(current);
    const interval = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);

    // Sign a genuine initial HS256 token via Web Crypto API
    signJwt(
      {
        sub: "usr_devvault_01",
        name: "DevVault Engineer",
        role: "admin",
        iss: "devvault.studio",
        iat: current,
        exp: current + 3600,
      },
      "devvault-super-secret-key-256",
      "HS256"
    )
      .then((token) => setJwtToken((prev) => prev || token))
      .catch(() => undefined);

    return () => clearInterval(interval);
  }, []);

  const decoded = useMemo(() => decodeJwt(jwtToken), [jwtToken]);

  // Verify HMAC or Asymmetric RS*/ES* signature live
  const isAsymmetricJwt = /^(RS|ES)(256|384|512)$/i.test(decoded.alg);

  useEffect(() => {
    let active = true;
    if (!jwtToken.trim() || !decoded.validFormat) {
      setVerifyState({
        checked: false,
        verified: false,
        supported: true,
        alg: decoded.alg,
      });
      return;
    }

    if (isAsymmetricJwt) {
      if (!verifyPublicKeyPem.trim()) {
        setVerifyState({
          checked: false,
          verified: false,
          supported: true,
          alg: decoded.alg,
        });
        return;
      }
      verifyJwtAsymmetric(jwtToken, verifyPublicKeyPem)
        .then((res) => {
          if (!active) return;
          setVerifyState({
            checked: true,
            verified: res.verified,
            supported: res.supported,
            alg: res.alg,
            error: res.error,
          });
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }

    if (!verifySecret) {
      setVerifyState({
        checked: false,
        verified: false,
        supported: true,
        alg: decoded.alg,
      });
      return;
    }

    verifyJwtHmac(jwtToken, verifySecret)
      .then((res) => {
        if (!active) return;
        setVerifyState({
          checked: true,
          verified: res.verified,
          supported: res.supported,
          alg: res.alg,
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [jwtToken, verifySecret, verifyPublicKeyPem, decoded.validFormat, decoded.alg, isAsymmetricJwt]);

  const handleLoadDemoRsa = async () => {
    const demo = await generateDemoAsymmetricJwt("RS256");
    setJwtToken(demo.token);
    setVerifyPublicKeyPem(demo.publicKeyPem);
  };

  const runEncoderAction = (fn: (val: string) => string) => {
    setEncodeError(null);
    try {
      setEncodeOutput(fn(encodeInput));
    } catch (err) {
      setEncodeError(err instanceof Error ? err.message : "Conversion failed.");
    }
  };

  // Compute SHA-256, SHA-512, HMAC-SHA256, HMAC-SHA512 live via Web Crypto API
  useEffect(() => {
    let active = true;
    const run = async () => {
      const [sha256, sha512, hmac256, hmac512] = await Promise.all([
        computeDigest("SHA-256", hashInput, encoding),
        computeDigest("SHA-512", hashInput, encoding),
        hmacSecret
          ? computeHmac("SHA-256", hashInput, hmacSecret, encoding)
          : Promise.resolve(""),
        hmacSecret
          ? computeHmac("SHA-512", hashInput, hmacSecret, encoding)
          : Promise.resolve(""),
      ]);
      if (!active) return;
      setDigests({ sha256, sha512, hmac256, hmac512 });
    };
    run().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hashInput, hmacSecret, encoding]);

  const handleGenerateJwt = async () => {
    setBuilderError(null);
    try {
      const parsed = JSON.parse(builderPayload) as Record<string, unknown>;
      const now = Math.floor(Date.now() / 1000);
      const claims = {
        ...parsed,
        iat: now,
        exp: now + builderExpirySec,
      };
      const signed = await signJwt(claims, builderSecret, builderAlg);
      setJwtToken(signed);
      setVerifySecret(builderSecret);
    } catch (err) {
      setBuilderError(
        err instanceof Error ? err.message : "Invalid JSON payload for JWT signing."
      );
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  // Expiry status calculation
  const expiryInfo = useMemo(() => {
    if (!decoded.validFormat || nowSec === null) return null;
    if (decoded.exp === null) {
      return { state: "no-exp" as const, diff: 0 };
    }
    if (decoded.nbf !== null && nowSec < decoded.nbf) {
      return { state: "nbf" as const, diff: decoded.nbf - nowSec };
    }
    const diff = decoded.exp - nowSec;
    if (diff > 0) {
      return { state: "valid" as const, diff };
    }
    return { state: "expired" as const, diff };
  }, [decoded, nowSec]);

  // Constant-time digest comparison against all 4 computed outputs
  const compareResult = useMemo(() => {
    const clean = compareInput.trim().replace(/^sha256=/i, "").replace(/^sha512=/i, "");
    if (!clean) return null;
    const candidates: [string, string][] = [
      ["SHA-256", digests.sha256],
      ["SHA-512", digests.sha512],
      ["HMAC-SHA256", digests.hmac256],
      ["HMAC-SHA512", digests.hmac512],
    ];
    for (const [label, val] of candidates) {
      if (val && constantTimeEqual(clean.toLowerCase(), val.toLowerCase())) {
        return { matched: true, matchedAlgorithm: label };
      }
    }
    return { matched: false, matchedAlgorithm: null };
  }, [compareInput, digests]);

  return (
    <div className="space-y-5">
      {/* Header + Sub-Tab Switcher */}
      <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">{t.crypto.title}</h1>
            <p className="text-xs text-ink-secondary mt-0.5">{t.crypto.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-canvas-subtle p-1 rounded-xl border border-stroke">
          <button
            type="button"
            onClick={() => setSubTab("jwt")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === "jwt"
                ? "bg-indigo-500 text-white shadow-glowIndigo"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {t.crypto.tabJwt}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("hash")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === "hash"
                ? "bg-amber-500 text-slate-950 shadow-glowAmber"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            {t.crypto.tabHash}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("encode")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === "encode"
                ? "bg-violet-500 text-white"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Binary className="w-3.5 h-3.5" />
            {t.crypto.tabEncoders}
          </button>
        </div>
      </div>

      {/* TAB 1: JWT DECODER, VERIFIER & SIGNER */}
      {subTab === "jwt" && (
        <motion.div
          key="jwt-tab"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          {/* Encoded JWT Input + Colorized Segment Strip */}
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-ink">{t.crypto.jwtInputTitle}</h2>
                {decoded.validFormat && (
                  <span
                    dir="ltr"
                    className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-violet-500/15 text-violet-400 border border-violet-500/30 ltr-data"
                  >
                    {decoded.alg}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {expiryInfo && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 border whitespace-nowrap ${
                      expiryInfo.state === "valid"
                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                        : expiryInfo.state === "expired"
                          ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
                          : "bg-amber-500/15 text-amber-500 border-amber-500/30"
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {expiryInfo.state === "valid" && (
                      <>
                        <span>{t.crypto.statusValid}</span>
                        <span>•</span>
                        <span>{t.crypto.expiresIn}</span>
                        <span dir="ltr" className="font-mono ltr-data">
                          {formatCountdown(expiryInfo.diff, lang)}
                        </span>
                      </>
                    )}
                    {expiryInfo.state === "expired" && (
                      <>
                        <span>{t.crypto.statusExpired}</span>
                        <span>•</span>
                        <span dir="ltr" className="font-mono ltr-data">
                          {formatCountdown(expiryInfo.diff, lang)}
                        </span>
                      </>
                    )}
                    {expiryInfo.state === "nbf" && t.crypto.statusNotYetValid}
                    {expiryInfo.state === "no-exp" && t.crypto.statusNoExp}
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleGenerateJwt}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border border-indigo-500/30 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  {t.crypto.loadDemoJwt}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadDemoRsa()}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-violet-500/15 hover:bg-violet-500/25 text-violet-400 border border-violet-500/30 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  {t.crypto.loadDemoRsJwt}
                </button>
              </div>
            </div>

            <textarea
              dir="ltr"
              value={jwtToken}
              onChange={(e) => setJwtToken(e.target.value)}
              rows={3}
              placeholder={t.crypto.jwtPlaceholder}
              className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none font-mono text-xs text-ink break-all ltr-data"
            />

            {/* Color-coded 3-Part JWT Breakdown Bar */}
            {decoded.validFormat && (
              <div
                dir="ltr"
                className="p-2.5 rounded-lg bg-canvas border border-stroke font-mono text-[11px] break-all ltr-data leading-5"
              >
                <span className="text-rose-400 font-semibold">{decoded.rawHeader}</span>
                <span className="text-ink-muted">.</span>
                <span className="text-violet-400 font-semibold">{decoded.rawPayload}</span>
                <span className="text-ink-muted">.</span>
                <span className="text-amber-400 font-semibold">{decoded.rawSignature}</span>
              </div>
            )}

            {jwtToken.trim() && !decoded.validFormat && decoded.error && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{decoded.error}</span>
              </div>
            )}
          </div>

          {/* Decoded Header + Payload + Signature Verifier Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Header & Signature Verification (5 cols) */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-rose-400">{t.crypto.headerTitle}</span>
                  {decoded.header && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy("hdr", JSON.stringify(decoded.header, null, 2))
                      }
                      className="text-[11px] text-ink-muted hover:text-ink inline-flex items-center gap-1"
                    >
                      {copiedId === "hdr" ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {t.common.copy}
                    </button>
                  )}
                </div>
                <pre
                  dir="ltr"
                  className="p-3 rounded-lg bg-canvas border border-stroke font-mono text-xs text-rose-300 overflow-x-auto ltr-data"
                >
                  {decoded.header ? JSON.stringify(decoded.header, null, 2) : "—"}
                </pre>
              </div>

              {/* Dynamic HMAC / Asymmetric Signature Verifier */}
              <div className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-500">
                      {t.crypto.signatureTitle}
                    </span>
                    <span
                      dir="ltr"
                      className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 font-mono text-[10px] font-bold text-amber-500 ltr-data"
                    >
                      {decoded.validFormat && decoded.alg ? decoded.alg : "HS256/384/512"}
                    </span>
                  </div>
                  {verifyState.checked && verifyState.supported && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 border ${
                        verifyState.verified
                          ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                          : "bg-rose-500/15 text-rose-500 border-rose-500/30"
                      }`}
                    >
                      {verifyState.verified ? (
                        <>
                          <ShieldCheck className="w-3 h-3" />
                          <span>{t.crypto.sigVerified}</span>
                          <span dir="ltr" className="font-mono ltr-data">
                            ({verifyState.alg})
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldX className="w-3 h-3" />
                          <span>{t.crypto.sigInvalid}</span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                {isAsymmetricJwt ? (
                  <>
                    <div>
                      <label className="block text-[11px] text-ink-muted mb-1">
                        {t.crypto.verifyPemLabel}
                      </label>
                      <textarea
                        dir="ltr"
                        value={verifyPublicKeyPem}
                        onChange={(e) => setVerifyPublicKeyPem(e.target.value)}
                        rows={4}
                        placeholder={t.crypto.verifyPemPlaceholder}
                        className="w-full p-2.5 rounded-lg bg-canvas border border-stroke focus:border-amber-500 outline-none font-mono text-[11px] text-ink ltr-data"
                      />
                    </div>
                    {!verifyPublicKeyPem.trim() && (
                      <p className="text-[11px] text-ink-muted">{t.crypto.sigEnterPem}</p>
                    )}
                    {verifyState.error && (
                      <p className="text-[11px] text-rose-500">{verifyState.error}</p>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] text-ink-muted mb-1">
                        {t.crypto.verifySecretLabel}
                      </label>
                      <input
                        dir="ltr"
                        type="text"
                        value={verifySecret}
                        onChange={(e) => setVerifySecret(e.target.value)}
                        placeholder={t.crypto.verifySecretPlaceholder}
                        className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-amber-500 outline-none font-mono text-xs text-ink ltr-data"
                      />
                    </div>
                    {!verifySecret && (
                      <p className="text-[11px] text-ink-muted">{t.crypto.sigEnterSecret}</p>
                    )}
                    {verifyState.checked && !verifyState.supported && (
                      <p className="text-[11px] text-amber-500">{t.crypto.sigUnsupported}</p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Decoded Payload + Human-Readable Claims (7 cols) */}
            <div className="lg:col-span-7 rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-violet-400">
                    {t.crypto.payloadTitle}
                  </span>
                  {decoded.payload && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy("pay", JSON.stringify(decoded.payload, null, 2))
                      }
                      className="text-[11px] text-ink-muted hover:text-ink inline-flex items-center gap-1"
                    >
                      {copiedId === "pay" ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {t.common.copy}
                    </button>
                  )}
                </div>
                <pre
                  dir="ltr"
                  className="p-3.5 rounded-lg bg-canvas border border-stroke font-mono text-xs text-violet-300 overflow-auto max-h-[240px] ltr-data"
                >
                  {decoded.payload ? JSON.stringify(decoded.payload, null, 2) : "—"}
                </pre>
              </div>

              {decoded.validFormat && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-stroke text-xs">
                  <div className="p-2.5 rounded-lg bg-canvas-subtle border border-stroke">
                    <div className="text-[10px] text-ink-muted">{t.crypto.issuedAt}</div>
                    <div className="font-mono text-ink mt-0.5">
                      {formatUnixDate(decoded.iat, lang)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-canvas-subtle border border-stroke">
                    <div className="text-[10px] text-ink-muted">{t.crypto.expiresAt}</div>
                    <div className="font-mono text-ink mt-0.5">
                      {formatUnixDate(decoded.exp, lang)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive JWT Generator / Signer */}
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stroke">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-bold text-ink">{t.crypto.builderTitle}</h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateJwt}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-500 hover:bg-indigo-400 text-white shadow-glowIndigo inline-flex items-center gap-1.5 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t.crypto.signJwtBtn}
              </button>
            </div>

            {builderError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs">
                {builderError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-muted mb-1">
                      {t.crypto.algLabel}
                    </label>
                    <select
                      dir="ltr"
                      value={builderAlg}
                      onChange={(e) => setBuilderAlg(e.target.value as JwtAlgorithm)}
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke font-mono text-xs text-ink outline-none ltr-data"
                    >
                      <option value="HS256">HS256</option>
                      <option value="HS384">HS384</option>
                      <option value="HS512">HS512</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-muted mb-1">
                      {t.crypto.expiryPresetLabel}
                    </label>
                    <select
                      dir="ltr"
                      value={builderExpirySec}
                      onChange={(e) => setBuilderExpirySec(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke font-mono text-xs text-ink outline-none ltr-data"
                    >
                      {EXPIRY_PRESETS.map((p) => (
                        <option key={p.label} value={p.seconds}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-ink-muted mb-1">
                    {t.crypto.builderSecretLabel}
                  </label>
                  <input
                    dir="ltr"
                    type="text"
                    value={builderSecret}
                    onChange={(e) => setBuilderSecret(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 font-mono text-xs text-ink outline-none ltr-data"
                  />
                </div>
              </div>

              <div className="lg:col-span-7">
                <label className="block text-[11px] text-ink-muted mb-1">
                  {t.crypto.builderPayloadLabel}
                </label>
                <textarea
                  dir="ltr"
                  value={builderPayload}
                  onChange={(e) => setBuilderPayload(e.target.value)}
                  rows={5}
                  className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 font-mono text-xs text-ink outline-none ltr-data"
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 2: SHA-256 / SHA-512 / HMAC-SHA256 / HMAC-SHA512 WORKBENCH */}
      {subTab === "hash" && (
        <motion.div
          key="hash-tab"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-4">
            <div>
              <label className="block text-xs font-bold text-ink mb-1.5">
                {t.crypto.hashInputLabel}
              </label>
              <textarea
                dir="ltr"
                value={hashInput}
                onChange={(e) => setHashInput(e.target.value)}
                rows={4}
                placeholder={t.crypto.hashInputPlaceholder}
                className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none font-mono text-xs text-ink ltr-data"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-8">
                <label className="block text-[11px] font-medium text-ink-muted mb-1">
                  {t.crypto.hmacSecretLabel}
                </label>
                <input
                  dir="ltr"
                  type="text"
                  value={hmacSecret}
                  onChange={(e) => setHmacSecret(e.target.value)}
                  placeholder={t.crypto.hmacSecretPlaceholder}
                  className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke focus:border-amber-500 outline-none font-mono text-xs text-amber-500 ltr-data"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-medium text-ink-muted mb-1">
                  {t.crypto.encodingLabel}
                </label>
                <select
                  dir="ltr"
                  value={encoding}
                  onChange={(e) => setEncoding(e.target.value as HashEncoding)}
                  className="w-full h-10 px-3 rounded-lg bg-canvas border border-stroke outline-none font-mono text-xs text-ink ltr-data"
                >
                  <option value="hex-lower">hex (lowercase)</option>
                  <option value="hex-upper">HEX (UPPERCASE)</option>
                  <option value="base64">Base64</option>
                  <option value="base64url">Base64URL</option>
                </select>
              </div>
            </div>
          </div>

          {/* Computed Digest Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { id: "sha256", label: "SHA-256", value: digests.sha256, accent: "text-indigo-400" },
              { id: "sha512", label: "SHA-512", value: digests.sha512, accent: "text-violet-400" },
              {
                id: "hmac256",
                label: "HMAC-SHA256",
                value: digests.hmac256,
                accent: "text-amber-500",
                needsSecret: true,
              },
              {
                id: "hmac512",
                label: "HMAC-SHA512",
                value: digests.hmac512,
                accent: "text-emerald-500",
                needsSecret: true,
              },
            ].map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-canvas-elevated border border-stroke p-4 shadow-panel space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className={`font-mono text-xs font-bold ltr-data ${item.accent}`}>
                    {item.label}
                  </span>
                  {item.value && (
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, item.value)}
                      className="px-2 py-0.5 rounded bg-canvas-subtle hover:bg-stroke border border-stroke text-[11px] text-ink-secondary inline-flex items-center gap-1"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          {t.common.copied}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          {t.common.copy}
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div
                  dir={item.value ? "ltr" : undefined}
                  className={`p-2.5 rounded-lg bg-canvas border border-stroke font-mono text-[11px] break-all text-ink-secondary min-h-[42px] ${
                    item.value ? "ltr-data" : "font-sans"
                  }`}
                >
                  {item.value ||
                    (item.needsSecret ? t.crypto.enterSecretForHmac : "—")}
                </div>
              </div>
            ))}
          </div>

          {/* Constant-Time Signature Comparator */}
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">{t.crypto.compareTitle}</h2>
              {compareResult && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border ${
                    compareResult.matched
                      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                      : "bg-rose-500/15 text-rose-500 border-rose-500/30"
                  }`}
                >
                  {compareResult.matched ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.crypto.matchBadge} ({compareResult.matchedAlgorithm})
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5" />
                      {t.crypto.mismatchBadge}
                    </>
                  )}
                </span>
              )}
            </div>

            <input
              dir="ltr"
              type="text"
              value={compareInput}
              onChange={(e) => setCompareInput(e.target.value)}
              placeholder={t.crypto.comparePlaceholder}
              className="w-full h-11 px-3.5 rounded-lg bg-canvas border border-stroke focus:border-indigo-500 outline-none font-mono text-xs text-ink ltr-data"
            />
          </div>
        </motion.div>
      )}

      {/* TAB 3: BASE64 / URL ENCODERS & CSPRNG KEYGEN */}
      {subTab === "encode" && (
        <motion.div
          key="encode-tab"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-4">
            <div>
              <label className="block text-xs font-bold text-ink mb-1.5">
                {t.crypto.encodeInputLabel}
              </label>
              <textarea
                dir="ltr"
                value={encodeInput}
                onChange={(e) => setEncodeInput(e.target.value)}
                rows={4}
                className="w-full p-3 rounded-lg bg-canvas border border-stroke focus:border-violet-500 outline-none font-mono text-xs text-ink ltr-data"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => runEncoderAction(encodeBase64Utf8)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border border-indigo-500/30"
              >
                {t.crypto.encodeBase64Btn}
              </button>
              <button
                type="button"
                onClick={() => runEncoderAction(decodeBase64Utf8)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-canvas-subtle hover:bg-stroke text-ink border border-stroke"
              >
                {t.crypto.decodeBase64Btn}
              </button>
              <button
                type="button"
                onClick={() => runEncoderAction(encodeBase64UrlUtf8)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-500/15 hover:bg-violet-500/25 text-violet-400 border border-violet-500/30"
              >
                {t.crypto.encodeB64UrlBtn}
              </button>
              <button
                type="button"
                onClick={() => runEncoderAction(decodeBase64UrlUtf8)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-canvas-subtle hover:bg-stroke text-ink border border-stroke"
              >
                {t.crypto.decodeB64UrlBtn}
              </button>
              <button
                type="button"
                onClick={() => runEncoderAction(encodeUrlComponentSafe)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/30"
              >
                {t.crypto.encodeUrlBtn}
              </button>
              <button
                type="button"
                onClick={() => runEncoderAction(decodeUrlComponentSafe)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-canvas-subtle hover:bg-stroke text-ink border border-stroke"
              >
                {t.crypto.decodeUrlBtn}
              </button>
            </div>

            {encodeError && <p className="text-xs text-rose-500">{encodeError}</p>}

            {encodeOutput && (
              <div className="p-3 rounded-lg bg-canvas border border-stroke flex items-start justify-between gap-2">
                <pre
                  dir="ltr"
                  className="font-mono text-xs text-emerald-400 break-all whitespace-pre-wrap ltr-data flex-1"
                >
                  {encodeOutput}
                </pre>
                <button
                  type="button"
                  onClick={() => handleCopy("enc-out", encodeOutput)}
                  className="px-2 py-1 rounded bg-canvas-subtle border border-stroke text-[11px] text-ink-secondary shrink-0"
                >
                  {copiedId === "enc-out" ? t.common.copied : t.common.copy}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-canvas-elevated border border-stroke p-5 shadow-panel space-y-4">
            <h2 className="text-sm font-bold text-ink">{t.crypto.keygenTitle}</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-canvas-subtle border border-stroke space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono text-xs font-bold text-indigo-400 ltr-data">
                    UUID v4 (CSPRNG)
                  </span>
                  <button
                    type="button"
                    onClick={() => setUuidValue(generateUuidV4())}
                    className="px-2.5 py-1 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t.crypto.genUuidBtn}
                  </button>
                </div>
                <div
                  dir="ltr"
                  className="p-2.5 rounded bg-canvas border border-stroke font-mono text-xs text-ink ltr-data flex items-center justify-between gap-2 min-h-[38px]"
                >
                  <span className="truncate">{uuidValue || "—"}</span>
                  {uuidValue && (
                    <button
                      type="button"
                      onClick={() => handleCopy("uuid", uuidValue)}
                      className="text-[11px] text-indigo-400 hover:underline shrink-0"
                    >
                      {copiedId === "uuid" ? t.common.copied : t.common.copy}
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-lg bg-canvas-subtle border border-stroke space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div dir="ltr" className="flex items-center gap-2 ltr-data">
                    <select
                      value={secretFormat}
                      onChange={(e) => setSecretFormat(e.target.value as SecretGenFormat)}
                      className="h-7 px-2 rounded bg-canvas border border-stroke text-[11px] font-mono text-ink"
                    >
                      <option value="api-key">API Key (dv_live_)</option>
                      <option value="hex">Hex</option>
                      <option value="base64url">Base64URL</option>
                      <option value="alphanumeric">Alphanumeric</option>
                    </select>
                    <select
                      value={secretBytes}
                      onChange={(e) => setSecretBytes(Number(e.target.value))}
                      className="h-7 px-2 rounded bg-canvas border border-stroke text-[11px] font-mono text-ink"
                    >
                      <option value={16}>128-bit</option>
                      <option value={32}>256-bit</option>
                      <option value={64}>512-bit</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGeneratedSecret(generateSecureSecret(secretBytes, secretFormat))}
                    className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3 h-3" />
                    {t.crypto.genSecretBtn}
                  </button>
                </div>
                <div
                  dir="ltr"
                  className="p-2.5 rounded bg-canvas border border-stroke font-mono text-xs text-emerald-400 ltr-data flex items-center justify-between gap-2 min-h-[38px]"
                >
                  <span className="break-all flex-1">{generatedSecret || "—"}</span>
                  {generatedSecret && (
                    <button
                      type="button"
                      onClick={() => handleCopy("sec-gen", generatedSecret)}
                      className="text-[11px] text-amber-500 hover:underline shrink-0"
                    >
                      {copiedId === "sec-gen" ? t.common.copied : t.common.copy}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
