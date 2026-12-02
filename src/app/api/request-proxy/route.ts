import { NextRequest, NextResponse } from "next/server";
import http from "http";
import https from "https";
import { performance } from "perf_hooks";
import type { ProxyResponseData } from "@/types/studio";
import { enforceCloudRateLimit } from "@/lib/server/rate-limit";
import {
  SsrfGuardError,
  createPinnedLookup,
  isPrivateTargetsAllowed,
  validateAndResolveTarget,
  type ValidatedTargetEndpoint,
} from "@/lib/server/ssrf-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const MAX_TIMEOUT_MS = 15_000;
const MAX_REDIRECT_HOPS = 5;

const HOP_BY_HOP_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "content-length",
]);

const SENSITIVE_CROSS_ORIGIN_HEADERS = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
]);

interface RawHttpResult {
  status: number;
  statusText: string;
  httpVersion: string;
  headers: Record<string, string>;
  bodyText: string;
  sizeBytes: number;
  truncated: boolean;
  ttfbMs: number;
  totalMs: number;
  location: string | null;
}

function dispatchHttp(
  endpoint: ValidatedTargetEndpoint,
  method: string,
  headers: Record<string, string>,
  body: string | null,
  timeoutMs: number
): Promise<RawHttpResult> {
  return new Promise((resolve, reject) => {
    const { url, pinnedIp, family } = endpoint;
    const isHttps = url.protocol === "https:";
    const mod = isHttps ? https : http;

    const cleanHeaders: Record<string, string> = {
      "User-Agent": "DevVault-Studio/2.0 (Offline-First API Workbench)",
      Accept: "*/*",
      "Accept-Encoding": "identity",
      Connection: "close",
    };

    for (const [k, v] of Object.entries(headers)) {
      const lower = k.trim().toLowerCase();
      if (!lower || HOP_BY_HOP_HEADERS.has(lower)) continue;
      cleanHeaders[k.trim()] = v;
    }

    const bodyBuffer =
      body !== null && method !== "GET" && method !== "HEAD" ? Buffer.from(body, "utf8") : null;

    if (bodyBuffer) {
      cleanHeaders["Content-Length"] = String(bodyBuffer.byteLength);
    }

    const start = performance.now();
    let ttfbMs = 0;

    // Zero-Logging: never log cleanHeaders, Authorization, Cookie, or bodyBuffer.
    const req = mod.request(
      {
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: `${url.pathname || "/"}${url.search || ""}`,
        method,
        headers: cleanHeaders,
        timeout: timeoutMs,
        agent: false,
        lookup: createPinnedLookup(pinnedIp, family) as unknown as typeof http.request extends (
          o: infer O
        ) => unknown
          ? O extends { lookup?: infer L }
            ? L
            : never
          : never,
      },
      (res) => {
        ttfbMs = Number((performance.now() - start).toFixed(1));
        const chunks: Buffer[] = [];
        let receivedBytes = 0;
        let truncated = false;

        res.on("data", (chunk: Buffer) => {
          if (receivedBytes + chunk.byteLength <= MAX_RESPONSE_BYTES) {
            chunks.push(chunk);
            receivedBytes += chunk.byteLength;
          } else {
            const remaining = MAX_RESPONSE_BYTES - receivedBytes;
            if (remaining > 0) {
              chunks.push(chunk.subarray(0, remaining));
              receivedBytes += remaining;
            }
            truncated = true;
            res.destroy();
          }
        });

        const finalize = () => {
          const totalMs = Number((performance.now() - start).toFixed(1));
          const normalizedHeaders: Record<string, string> = {};
          for (const [key, val] of Object.entries(res.headers)) {
            if (typeof val === "string") {
              normalizedHeaders[key] = val;
            } else if (Array.isArray(val)) {
              normalizedHeaders[key] = val.join(", ");
            }
          }

          const rawBuf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode ?? 0,
            statusText: res.statusMessage ?? "",
            httpVersion: res.httpVersion ?? "1.1",
            headers: normalizedHeaders,
            bodyText: rawBuf.toString("utf8"),
            sizeBytes: rawBuf.byteLength,
            truncated,
            ttfbMs,
            totalMs,
            location: normalizedHeaders["location"] ?? null,
          });
        };

        res.once("end", finalize);
        res.once("close", () => {
          if (truncated) finalize();
        });
      }
    );

    req.once("timeout", () => {
      req.destroy(new SsrfGuardError(`Request timed out after ${timeoutMs}ms.`, 504, "DNS_TIMEOUT"));
    });

    req.once("error", (err) => {
      reject(err);
    });

    if (bodyBuffer) {
      req.write(bodyBuffer);
    }
    req.end();
  });
}

function stripCrossOriginSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!SENSITIVE_CROSS_ORIGIN_HEADERS.has(k.trim().toLowerCase())) {
      next[k] = v;
    }
  }
  return next;
}

export async function POST(req: NextRequest) {
  const rateLimited = enforceCloudRateLimit(req, "proxy", 45);
  if (rateLimited) return rateLimited;

  try {
    const payload = (await req.json()) as {
      method?: unknown;
      url?: unknown;
      headers?: unknown;
      body?: unknown;
      timeoutMs?: unknown;
    };

    const method = typeof payload.method === "string" ? payload.method.trim().toUpperCase() : "GET";
    if (!ALLOWED_METHODS.has(method)) {
      return NextResponse.json({ error: `Unsupported HTTP method: ${method}` }, { status: 400 });
    }

    if (typeof payload.url !== "string" || !payload.url.trim()) {
      return NextResponse.json({ error: "Request URL is required." }, { status: 400 });
    }

    let activeHeaders: Record<string, string> = {};
    if (payload.headers && typeof payload.headers === "object" && !Array.isArray(payload.headers)) {
      for (const [k, v] of Object.entries(payload.headers as Record<string, unknown>)) {
        if (typeof v === "string") {
          activeHeaders[k] = v;
        }
      }
    }

    const body = typeof payload.body === "string" ? payload.body : null;
    const timeoutMs =
      typeof payload.timeoutMs === "number" &&
      Number.isFinite(payload.timeoutMs) &&
      payload.timeoutMs >= 1000 &&
      payload.timeoutMs <= MAX_TIMEOUT_MS
        ? Math.round(payload.timeoutMs)
        : MAX_TIMEOUT_MS;

    const allowPrivate = isPrivateTargetsAllowed();
    let endpoint = await validateAndResolveTarget(payload.url.trim(), allowPrivate);
    let activeMethod = method;
    let activeBody = body;
    const redirects: string[] = [];
    let finalRes: RawHttpResult | null = null;
    let firstTtfb = 0;
    const overallStart = performance.now();

    for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
      const remainingBudget = Math.max(1500, timeoutMs - Math.round(performance.now() - overallStart));
      const res = await dispatchHttp(
        endpoint,
        activeMethod,
        activeHeaders,
        activeBody,
        remainingBudget
      );
      if (hop === 0) firstTtfb = res.ttfbMs;
      finalRes = res;

      if (res.location && res.status >= 300 && res.status < 400) {
        const nextUrlStr = new URL(res.location, endpoint.url).toString();
        const prevOrigin = endpoint.url.origin;
        endpoint = await validateAndResolveTarget(nextUrlStr, allowPrivate);
        redirects.push(endpoint.url.toString());

        if (endpoint.url.origin !== prevOrigin) {
          activeHeaders = stripCrossOriginSensitiveHeaders(activeHeaders);
        }
        if (res.status === 301 || res.status === 302 || res.status === 303) {
          activeMethod = "GET";
          activeBody = null;
        }
        continue;
      }
      break;
    }

    if (!finalRes) {
      return NextResponse.json({ error: "No HTTP response received." }, { status: 502 });
    }

    const contentType = finalRes.headers["content-type"] ?? "";
    const trimmedBody = finalRes.bodyText.trim();
    let isJson = contentType.toLowerCase().includes("json");
    if (!isJson && (trimmedBody.startsWith("{") || trimmedBody.startsWith("["))) {
      try {
        JSON.parse(finalRes.bodyText);
        isJson = true;
      } catch {
        isJson = false;
      }
    }

    const totalMs = Number((performance.now() - overallStart).toFixed(1));

    const responseData: ProxyResponseData = {
      ok: finalRes.status >= 200 && finalRes.status < 300,
      status: finalRes.status,
      statusText: finalRes.statusText,
      httpVersion: finalRes.httpVersion,
      finalUrl: endpoint.url.toString(),
      redirects,
      ttfbMs: firstTtfb,
      totalMs,
      sizeBytes: finalRes.sizeBytes,
      contentType,
      isJson,
      headers: finalRes.headers,
      bodyText: finalRes.bodyText,
      truncated: finalRes.truncated,
      executedAt: new Date().toISOString(),
    };

    return NextResponse.json(responseData);
  } catch (err) {
    if (err instanceof SsrfGuardError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : "Unexpected proxy execution failure.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
