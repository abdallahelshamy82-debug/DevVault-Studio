import type { ApiRequestConfig, HttpMethod, KeyValueRow, RequestAuthConfig } from "@/types/studio";

const VALID_METHODS = new Set<HttpMethod>(["GET", "POST", "PUT", "PATCH", "DELETE"]);

/**
 * Tokenizes shell-style cURL input, honoring single quotes, double quotes,
 * backslash line continuations, and $'...' ANSI-C quoting.
 */
function tokenizeShellCommand(input: string): string[] {
  const normalized = input.replace(/\\\r?\n/g, " ").trim();
  const tokens: string[] = [];
  let current = "";
  let inToken = false;
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      } else {
        current += ch;
      }
      inToken = true;
      continue;
    }

    if (quote === '"') {
      if (ch === "\\" && i + 1 < normalized.length) {
        const next = normalized[i + 1];
        if (next === '"' || next === "\\" || next === "$" || next === "`") {
          current += next;
          i++;
          inToken = true;
          continue;
        }
      }
      if (ch === '"') {
        quote = null;
      } else {
        current += ch;
      }
      inToken = true;
      continue;
    }

    if (ch === "$" && normalized[i + 1] === "'" && !inToken) {
      quote = "'";
      i++;
      inToken = true;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }

    if (ch === "\\" && i + 1 < normalized.length) {
      current += normalized[++i];
      inToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current);
        current = "";
        inToken = false;
      }
      continue;
    }

    current += ch;
    inToken = true;
  }

  if (inToken) {
    tokens.push(current);
  }
  return tokens;
}

export function parseCurlCommand(rawCurl: string): ApiRequestConfig {
  const tokens = tokenizeShellCommand(rawCurl);
  if (tokens.length === 0) {
    throw new Error("Empty cURL command.");
  }

  let idx = 0;
  if (tokens[0].toLowerCase() === "curl") {
    idx = 1;
  }

  let method: HttpMethod | null = null;
  let rawUrl = "";
  const headers: KeyValueRow[] = [];
  const dataParts: string[] = [];
  const auth: RequestAuthConfig = {
    mode: "none",
    bearerToken: "",
    basicUsername: "",
    basicPassword: "",
    apiKeyName: "X-API-Key",
    apiKeyValue: "",
    apiKeyIn: "header",
  };

  for (; idx < tokens.length; idx++) {
    const tok = tokens[idx];

    if (tok === "-X" || tok === "--request") {
      const m = (tokens[++idx] || "").trim().toUpperCase() as HttpMethod;
      if (VALID_METHODS.has(m)) method = m;
      continue;
    }
    if (tok.startsWith("--request=")) {
      const m = tok.slice("--request=".length).trim().toUpperCase() as HttpMethod;
      if (VALID_METHODS.has(m)) method = m;
      continue;
    }

    if (tok === "-H" || tok === "--header") {
      const hdrLine = tokens[++idx] || "";
      const colon = hdrLine.indexOf(":");
      if (colon > 0) {
        const key = hdrLine.slice(0, colon).trim();
        const value = hdrLine.slice(colon + 1).trim();
        if (key.toLowerCase() === "authorization" && /^Bearer\s+/i.test(value)) {
          auth.mode = "bearer";
          auth.bearerToken = value.replace(/^Bearer\s+/i, "").trim();
        } else {
          headers.push({
            id: `curl-h-${headers.length + 1}`,
            key,
            value,
            enabled: true,
          });
        }
      }
      continue;
    }

    if (
      tok === "-d" ||
      tok === "--data" ||
      tok === "--data-raw" ||
      tok === "--data-binary" ||
      tok === "--data-urlencode"
    ) {
      dataParts.push(tokens[++idx] ?? "");
      continue;
    }
    if (tok.startsWith("--data=")) {
      dataParts.push(tok.slice("--data=".length));
      continue;
    }
    if (tok.startsWith("--data-raw=")) {
      dataParts.push(tok.slice("--data-raw=".length));
      continue;
    }

    if (tok === "-u" || tok === "--user") {
      const cred = tokens[++idx] ?? "";
      const colon = cred.indexOf(":");
      auth.mode = "basic";
      if (colon >= 0) {
        auth.basicUsername = cred.slice(0, colon);
        auth.basicPassword = cred.slice(colon + 1);
      } else {
        auth.basicUsername = cred;
      }
      continue;
    }

    if (tok === "--url") {
      rawUrl = tokens[++idx] ?? rawUrl;
      continue;
    }

    if (
      tok === "-i" ||
      tok === "-s" ||
      tok === "-S" ||
      tok === "-L" ||
      tok === "-k" ||
      tok === "-v" ||
      tok === "--silent" ||
      tok === "--location" ||
      tok === "--compressed" ||
      tok === "--insecure"
    ) {
      continue;
    }

    if (tok.startsWith("-")) {
      // Skip value for common flag+arg pairs we don't map explicitly
      if ((tok === "-A" || tok === "--user-agent" || tok === "--connect-timeout" || tok === "-m") && idx + 1 < tokens.length) {
        if (tok === "-A" || tok === "--user-agent") {
          headers.push({
            id: `curl-h-${headers.length + 1}`,
            key: "User-Agent",
            value: tokens[++idx],
            enabled: true,
          });
        } else {
          idx++;
        }
      }
      continue;
    }

    if (!rawUrl && (/^https?:\/\//i.test(tok) || tok.includes("{{") || tok.includes("."))) {
      rawUrl = tok;
    }
  }

  if (!rawUrl) {
    throw new Error("Could not find a target URL in the pasted cURL command.");
  }

  const finalBody = dataParts.join("&");
  const finalMethod: HttpMethod = method ?? (finalBody ? "POST" : "GET");

  const params: KeyValueRow[] = [];
  let baseUrl = rawUrl;
  const qIndex = rawUrl.indexOf("?");
  if (qIndex > 0) {
    baseUrl = rawUrl.slice(0, qIndex);
    const qs = rawUrl.slice(qIndex + 1);
    const search = new URLSearchParams(qs);
    let pCount = 0;
    search.forEach((value, key) => {
      params.push({
        id: `curl-p-${++pCount}`,
        key,
        value,
        enabled: true,
      });
    });
  }

  return {
    id: `curl-${Date.now()}`,
    name: `Imported ${finalMethod}`,
    collectionName: "Imported cURL",
    method: finalMethod,
    url: baseUrl,
    params,
    headers,
    auth,
    body: finalBody,
  };
}
