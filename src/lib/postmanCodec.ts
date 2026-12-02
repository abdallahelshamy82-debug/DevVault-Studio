import type { ApiRequestConfig, HttpMethod, KeyValueRow, RequestAuthConfig } from "@/types/studio";

const VALID_METHODS = new Set<HttpMethod>(["GET", "POST", "PUT", "PATCH", "DELETE"]);

interface PostmanKv {
  key?: string;
  value?: string;
  disabled?: boolean;
}

interface PostmanUrlObject {
  raw?: string;
  protocol?: string;
  host?: string[] | string;
  path?: string[] | string;
  query?: PostmanKv[];
}

interface PostmanAuth {
  type?: string;
  bearer?: PostmanKv[];
  basic?: PostmanKv[];
  apikey?: PostmanKv[];
}

interface PostmanRequest {
  method?: string;
  header?: PostmanKv[];
  url?: string | PostmanUrlObject;
  body?: { mode?: string; raw?: string };
  auth?: PostmanAuth;
}

interface PostmanItem {
  name?: string;
  request?: PostmanRequest;
  item?: PostmanItem[];
}

interface PostmanCollectionDoc {
  info?: { name?: string; schema?: string };
  item?: PostmanItem[];
}

function kvLookup(list: PostmanKv[] | undefined, keyName: string): string {
  return list?.find((item) => item.key === keyName)?.value ?? "";
}

function parseUrlFromPostman(rawOrObj: string | PostmanUrlObject | undefined): {
  url: string;
  params: KeyValueRow[];
} {
  if (!rawOrObj) return { url: "", params: [] };

  if (typeof rawOrObj === "string") {
    const qIdx = rawOrObj.indexOf("?");
    if (qIdx < 0) return { url: rawOrObj, params: [] };
    const sp = new URLSearchParams(rawOrObj.slice(qIdx + 1));
    const params: KeyValueRow[] = [];
    let i = 0;
    sp.forEach((value, key) => {
      params.push({ id: `pm-p-${++i}`, key, value, enabled: true });
    });
    return { url: rawOrObj.slice(0, qIdx), params };
  }

  let baseUrl = rawOrObj.raw ?? "";
  if (!baseUrl) {
    const proto = rawOrObj.protocol || "https";
    const host = Array.isArray(rawOrObj.host) ? rawOrObj.host.join(".") : rawOrObj.host || "";
    const p = Array.isArray(rawOrObj.path) ? rawOrObj.path.join("/") : rawOrObj.path || "";
    baseUrl = host ? `${proto}://${host}${p ? `/${p}` : ""}` : "";
  }
  const qIdx = baseUrl.indexOf("?");
  if (qIdx > 0) baseUrl = baseUrl.slice(0, qIdx);

  const params: KeyValueRow[] = (rawOrObj.query ?? [])
    .filter((q) => Boolean(q.key))
    .map((q, idx) => ({
      id: `pm-p-${idx + 1}`,
      key: q.key || "",
      value: q.value || "",
      enabled: !q.disabled,
    }));

  return { url: baseUrl, params };
}

function flattenItems(
  items: PostmanItem[],
  folderName: string,
  out: ApiRequestConfig[]
): void {
  for (const item of items) {
    if (Array.isArray(item.item)) {
      flattenItems(item.item, item.name || folderName, out);
      continue;
    }
    if (!item.request) continue;

    const rawMethod = (item.request.method || "GET").trim().toUpperCase() as HttpMethod;
    const method: HttpMethod = VALID_METHODS.has(rawMethod) ? rawMethod : "GET";
    const { url, params } = parseUrlFromPostman(item.request.url);
    if (!url) continue;

    const headers: KeyValueRow[] = (item.request.header ?? [])
      .filter((h) => Boolean(h.key))
      .map((h, idx) => ({
        id: `pm-h-${idx + 1}`,
        key: h.key || "",
        value: h.value || "",
        enabled: !h.disabled,
      }));

    const auth: RequestAuthConfig = {
      mode: "none",
      bearerToken: "",
      basicUsername: "",
      basicPassword: "",
      apiKeyName: "X-API-Key",
      apiKeyValue: "",
      apiKeyIn: "header",
    };

    if (item.request.auth?.type === "bearer") {
      auth.mode = "bearer";
      auth.bearerToken = kvLookup(item.request.auth.bearer, "token");
    } else if (item.request.auth?.type === "basic") {
      auth.mode = "basic";
      auth.basicUsername = kvLookup(item.request.auth.basic, "username");
      auth.basicPassword = kvLookup(item.request.auth.basic, "password");
    } else if (item.request.auth?.type === "apikey") {
      auth.mode = "apikey";
      auth.apiKeyName = kvLookup(item.request.auth.apikey, "key") || "X-API-Key";
      auth.apiKeyValue = kvLookup(item.request.auth.apikey, "value");
      auth.apiKeyIn = kvLookup(item.request.auth.apikey, "in") === "query" ? "query" : "header";
    }

    out.push({
      id: `pm-${Date.now()}-${out.length + 1}`,
      name: item.name || `${method} Request`,
      collectionName: folderName,
      method,
      url,
      params,
      headers,
      auth,
      body: item.request.body?.raw ?? "",
    });
  }
}

export function importPostmanCollection(jsonText: string): ApiRequestConfig[] {
  const parsed = JSON.parse(jsonText) as PostmanCollectionDoc;
  if (!parsed || !Array.isArray(parsed.item)) {
    throw new Error("Invalid Postman Collection JSON (missing top-level item array).");
  }
  const rootFolder = parsed.info?.name?.trim() || "Postman Import";
  const collected: ApiRequestConfig[] = [];
  flattenItems(parsed.item, rootFolder, collected);
  if (collected.length === 0) {
    throw new Error("No valid HTTP requests found inside the Postman Collection.");
  }
  return collected;
}

export function exportPostmanCollection(
  requests: ApiRequestConfig[],
  collectionName = "DevVault Studio Collection"
): string {
  const items = requests.map((req) => {
    const queryRows = req.params
      .filter((p) => p.enabled && p.key.trim())
      .map((p) => ({ key: p.key.trim(), value: p.value }));

    const querySuffix =
      queryRows.length > 0
        ? `?${new URLSearchParams(queryRows.map((q) => [q.key, q.value])).toString()}`
        : "";

    const authBlock: PostmanAuth | undefined =
      req.auth.mode === "bearer"
        ? { type: "bearer", bearer: [{ key: "token", value: req.auth.bearerToken }] }
        : req.auth.mode === "basic"
          ? {
              type: "basic",
              basic: [
                { key: "username", value: req.auth.basicUsername },
                { key: "password", value: req.auth.basicPassword },
              ],
            }
          : req.auth.mode === "apikey"
            ? {
                type: "apikey",
                apikey: [
                  { key: "key", value: req.auth.apiKeyName },
                  { key: "value", value: req.auth.apiKeyValue },
                  { key: "in", value: req.auth.apiKeyIn },
                ],
              }
            : undefined;

    return {
      name: req.name || `${req.method} ${req.url}`,
      request: {
        method: req.method,
        header: req.headers
          .filter((h) => h.enabled && h.key.trim())
          .map((h) => ({ key: h.key.trim(), value: h.value })),
        ...(authBlock ? { auth: authBlock } : {}),
        ...(req.body && req.method !== "GET"
          ? {
              body: {
                mode: "raw",
                raw: req.body,
              },
            }
          : {}),
        url: {
          raw: `${req.url}${querySuffix}`,
          ...(queryRows.length > 0 ? { query: queryRows } : {}),
        },
      },
    };
  });

  return JSON.stringify(
    {
      info: {
        name: collectionName,
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      item: items,
    },
    null,
    2
  );
}
