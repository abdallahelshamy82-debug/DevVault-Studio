import type { ApiRequestConfig, CodegenLanguage } from "@/types/studio";
import { resolveTemplateString } from "@/lib/vaultCrypto";

interface PreparedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  isJsonBody: boolean;
}

export function buildEffectiveRequest(
  req: ApiRequestConfig,
  secretsMap: Record<string, string>,
  resolveSecrets: boolean
): PreparedRequest {
  const transform = (val: string) =>
    resolveSecrets ? resolveTemplateString(val, secretsMap) : val;

  let finalUrl = transform(req.url.trim());

  // Append active query params & API key in query if configured
  const queryPairs: [string, string][] = [];
  for (const row of req.params) {
    if (row.enabled && row.key.trim()) {
      queryPairs.push([transform(row.key.trim()), transform(row.value)]);
    }
  }
  if (
    req.auth.mode === "apikey" &&
    req.auth.apiKeyIn === "query" &&
    req.auth.apiKeyName.trim()
  ) {
    queryPairs.push([
      transform(req.auth.apiKeyName.trim()),
      transform(req.auth.apiKeyValue),
    ]);
  }

  if (queryPairs.length > 0 && finalUrl) {
    try {
      const parsed = new URL(finalUrl);
      for (const [k, v] of queryPairs) {
        parsed.searchParams.set(k, v);
      }
      finalUrl = parsed.toString();
    } catch {
      const qs = queryPairs
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join("&");
      finalUrl = `${finalUrl}${finalUrl.includes("?") ? "&" : "?"}${qs}`;
    }
  }

  const headers: Record<string, string> = {};
  for (const row of req.headers) {
    if (row.enabled && row.key.trim()) {
      headers[row.key.trim()] = transform(row.value);
    }
  }

  // Apply Auth headers
  if (req.auth.mode === "bearer" && req.auth.bearerToken.trim()) {
    headers["Authorization"] = `Bearer ${transform(req.auth.bearerToken.trim())}`;
  } else if (
    req.auth.mode === "basic" &&
    (req.auth.basicUsername.trim() || req.auth.basicPassword)
  ) {
    const u = transform(req.auth.basicUsername);
    const p = transform(req.auth.basicPassword);
    const encoded = typeof btoa === "function" ? btoa(`${u}:${p}`) : `${u}:${p}`;
    headers["Authorization"] = `Basic ${encoded}`;
  } else if (
    req.auth.mode === "apikey" &&
    req.auth.apiKeyIn === "header" &&
    req.auth.apiKeyName.trim()
  ) {
    headers[req.auth.apiKeyName.trim()] = transform(req.auth.apiKeyValue);
  }

  const hasBody =
    req.method !== "GET" && req.body.trim().length > 0;
  const resolvedBody = hasBody ? transform(req.body) : null;

  let isJsonBody = false;
  if (resolvedBody) {
    try {
      JSON.parse(resolvedBody);
      isJsonBody = true;
    } catch {
      isJsonBody = false;
    }
  }

  if (
    isJsonBody &&
    !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")
  ) {
    headers["Content-Type"] = "application/json";
  }

  return {
    method: req.method,
    url: finalUrl || "https://api.example.com/v1/resource",
    headers,
    body: resolvedBody,
    isJsonBody,
  };
}

function jsStringOrTemplate(value: string, useEnvExpr: boolean): string {
  if (!useEnvExpr || !/\{\{\s*[A-Za-z0-9_.-]+\s*\}\}/.test(value)) {
    return JSON.stringify(value);
  }
  const escaped = value.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
  const replaced = escaped.replace(
    /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,
    (_m, name: string) => `\${process.env.${name} ?? ""}`
  );
  return `\`${replaced}\``;
}

function pyStringOrEnv(value: string, useEnvExpr: boolean): string {
  if (!useEnvExpr || !/\{\{\s*[A-Za-z0-9_.-]+\s*\}\}/.test(value)) {
    return JSON.stringify(value);
  }
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const replaced = escaped.replace(
    /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,
    (_m, name: string) => `{os.environ.get('${name}', '')}`
  );
  return `f"${replaced}"`;
}

function curlShellEscape(value: string, useEnvExpr: boolean): string {
  if (useEnvExpr && /\{\{\s*[A-Za-z0-9_.-]+\s*\}\}/.test(value)) {
    const replaced = value
      .replace(/"/g, '\\"')
      .replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_m, name: string) => `\${${name}}`);
    return `"${replaced}"`;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function generateCodeSnippet(
  language: CodegenLanguage,
  req: ApiRequestConfig,
  secretsMap: Record<string, string>,
  maskSecretsAsEnv = true
): { code: string; filename: string } {
  const prepared = buildEffectiveRequest(req, secretsMap, !maskSecretsAsEnv);
  const headerEntries = Object.entries(prepared.headers);

  if (language === "nextjs-fetch") {
    const headerLines = headerEntries.map(
      ([k, v]) => `      ${JSON.stringify(k)}: ${jsStringOrTemplate(v, maskSecretsAsEnv)},`
    );

    const bodyLine = prepared.body
      ? prepared.isJsonBody
        ? `    body: JSON.stringify(${JSON.stringify(JSON.parse(prepared.body), null, 2).replace(/\n/g, "\n    ")}),`
        : `    body: ${jsStringOrTemplate(prepared.body, maskSecretsAsEnv)},`
      : null;

    const code = [
      `// Next.js 15 App Router — Server Action / Route Handler Fetch`,
      `export async function executeRequest() {`,
      `  const response = await fetch(${jsStringOrTemplate(prepared.url, maskSecretsAsEnv)}, {`,
      `    method: ${JSON.stringify(prepared.method)},`,
      ...(headerLines.length > 0
        ? [`    headers: {`, ...headerLines, `    },`]
        : []),
      ...(bodyLine ? [bodyLine] : []),
      `    cache: "no-store",`,
      `  });`,
      ``,
      `  if (!response.ok) {`,
      `    throw new Error(\`Request failed with status \${response.status}\`);`,
      `  }`,
      ``,
      `  return response.json();`,
      `}`,
    ].join("\n");

    return { code, filename: "request.nextjs.ts" };
  }

  if (language === "ts-axios") {
    const headerLines = headerEntries.map(
      ([k, v]) => `      ${JSON.stringify(k)}: ${jsStringOrTemplate(v, maskSecretsAsEnv)},`
    );

    const dataLine = prepared.body
      ? prepared.isJsonBody
        ? `    data: ${JSON.stringify(JSON.parse(prepared.body), null, 2).replace(/\n/g, "\n    ")},`
        : `    data: ${jsStringOrTemplate(prepared.body, maskSecretsAsEnv)},`
      : null;

    const code = [
      `import axios, { type AxiosRequestConfig } from "axios";`,
      ``,
      `export async function executeRequest<T = unknown>(): Promise<T> {`,
      `  const config: AxiosRequestConfig = {`,
      `    method: ${JSON.stringify(prepared.method)},`,
      `    url: ${jsStringOrTemplate(prepared.url, maskSecretsAsEnv)},`,
      ...(headerLines.length > 0
        ? [`    headers: {`, ...headerLines, `    },`]
        : []),
      ...(dataLine ? [dataLine] : []),
      `    timeout: 15_000,`,
      `  };`,
      ``,
      `  const { data } = await axios.request<T>(config);`,
      `  return data;`,
      `}`,
    ].join("\n");

    return { code, filename: "request.axios.ts" };
  }

  if (language === "react-native") {
    const headerLines = headerEntries.map(
      ([k, v]) => `        ${JSON.stringify(k)}: ${jsStringOrTemplate(v, maskSecretsAsEnv)},`
    );
    const bodyLine = prepared.body
      ? prepared.isJsonBody
        ? `      body: JSON.stringify(${JSON.stringify(JSON.parse(prepared.body), null, 2).replace(/\n/g, "\n      ")}),`
        : `      body: ${jsStringOrTemplate(prepared.body, maskSecretsAsEnv)},`
      : null;

    const code = [
      `// React Native — AbortController-safe Fetch Helper`,
      `export async function executeMobileRequest(timeoutMs = 15_000) {`,
      `  const controller = new AbortController();`,
      `  const timer = setTimeout(() => controller.abort(), timeoutMs);`,
      ``,
      `  try {`,
      `    const res = await fetch(${jsStringOrTemplate(prepared.url, maskSecretsAsEnv)}, {`,
      `      method: ${JSON.stringify(prepared.method)},`,
      ...(headerLines.length > 0
        ? [`      headers: {`, ...headerLines, `      },`]
        : []),
      ...(bodyLine ? [bodyLine] : []),
      `      signal: controller.signal,`,
      `    });`,
      ``,
      `    const text = await res.text();`,
      `    if (!res.ok) throw new Error(\`HTTP \${res.status}: \${text}\`);`,
      `    return text ? JSON.parse(text) : null;`,
      `  } finally {`,
      `    clearTimeout(timer);`,
      `  }`,
      `}`,
    ].join("\n");

    return { code, filename: "request.rn.ts" };
  }

  if (language === "curl") {
    const lines: string[] = [
      `curl -X ${prepared.method} ${curlShellEscape(prepared.url, maskSecretsAsEnv)}`,
    ];
    for (const [k, v] of headerEntries) {
      lines.push(`  -H ${curlShellEscape(`${k}: ${v}`, maskSecretsAsEnv)}`);
    }
    if (prepared.body) {
      const compactBody = prepared.isJsonBody
        ? JSON.stringify(JSON.parse(prepared.body))
        : prepared.body;
      lines.push(`  -d ${curlShellEscape(compactBody, maskSecretsAsEnv)}`);
    }

    return { code: lines.join(" \\\n"), filename: "request.sh" };
  }

  if (language === "python-requests") {
    const needsOs =
      maskSecretsAsEnv &&
      [prepared.url, ...headerEntries.map(([, v]) => v), prepared.body ?? ""].some((s) =>
        /\{\{\s*[A-Za-z0-9_.-]+\s*\}\}/.test(s)
      );

    const headerLines = headerEntries.map(
      ([k, v]) => `    ${JSON.stringify(k)}: ${pyStringOrEnv(v, maskSecretsAsEnv)},`
    );

    const lines: string[] = [
      ...(needsOs ? [`import os`] : []),
      `import requests`,
      ``,
      `url = ${pyStringOrEnv(prepared.url, maskSecretsAsEnv)}`,
    ];

    if (headerLines.length > 0) {
      lines.push(`headers = {`, ...headerLines, `}`);
    }

    if (prepared.body) {
      if (prepared.isJsonBody) {
        lines.push(`payload = ${JSON.stringify(JSON.parse(prepared.body), null, 4)}`);
      } else {
        lines.push(`payload = ${pyStringOrEnv(prepared.body, maskSecretsAsEnv)}`);
      }
    }

    lines.push(``);
    lines.push(`response = requests.request(`);
    lines.push(`    ${JSON.stringify(prepared.method)},`);
    lines.push(`    url,`);
    if (headerLines.length > 0) lines.push(`    headers=headers,`);
    if (prepared.body) {
      lines.push(prepared.isJsonBody ? `    json=payload,` : `    data=payload,`);
    }
    lines.push(`    timeout=15,`);
    lines.push(`)`);
    lines.push(`response.raise_for_status()`);
    lines.push(`print(response.json())`);

    return { code: lines.join("\n"), filename: "request.py" };
  }

  // Rust (reqwest)
  const rustEscape = (val: string) => {
    if (maskSecretsAsEnv && /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/.test(val)) {
      const exactMatch = /^\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}$/.exec(val.trim());
      if (exactMatch) {
        return `std::env::var(${JSON.stringify(exactMatch[1])}).unwrap_or_default()`;
      }
      const vars: string[] = [];
      const templateStr = val
        .replace(/\{/g, "{{")
        .replace(/\}/g, "}}")
        .replace(/\{\{\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}\}\}/g, (_m, name: string) => {
          vars.push(`std::env::var(${JSON.stringify(name)}).unwrap_or_default()`);
          return "{}";
        });
      return `format!(${JSON.stringify(templateStr)}, ${vars.join(", ")})`;
    }
    return JSON.stringify(val);
  };

  const methodLower = prepared.method.toLowerCase();
  const lines: string[] = [
    `use reqwest::Client;`,
    `use serde_json::Value;`,
    ``,
    `#[tokio::main]`,
    `async fn main() -> Result<(), Box<dyn std::error::Error>> {`,
    `    let client = Client::builder().timeout(std::time::Duration::from_secs(15)).build()?;`,
    ``,
    `    let res = client`,
    `        .${methodLower}(${rustEscape(prepared.url)})`,
  ];

  for (const [k, v] of headerEntries) {
    lines.push(`        .header(${JSON.stringify(k)}, ${rustEscape(v)})`);
  }

  if (prepared.body) {
    if (prepared.isJsonBody) {
      lines.push(
        `        .json(&serde_json::json!(${JSON.stringify(JSON.parse(prepared.body), null, 2).replace(/\n/g, "\n        ")}))`
      );
    } else {
      lines.push(`        .body(${rustEscape(prepared.body)})`);
    }
  }

  lines.push(`        .send()`);
  lines.push(`        .await?;`);
  lines.push(``);
  lines.push(`    let status = res.status();`);
  lines.push(`    let body: Value = res.json().await?;`);
  lines.push(`    println!("[{}] {:#?}", status, body);`);
  lines.push(`    Ok(())`);
  lines.push(`}`);

  return { code: lines.join("\n"), filename: "main.rs" };
}
