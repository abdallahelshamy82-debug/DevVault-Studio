export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type AuthMode = "none" | "bearer" | "basic" | "apikey";

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface RequestAuthConfig {
  mode: AuthMode;
  bearerToken: string;
  basicUsername: string;
  basicPassword: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: "header" | "query";
}

export interface ApiRequestConfig {
  id: string;
  name: string;
  collectionName: string;
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  auth: RequestAuthConfig;
  body: string;
}

export interface ProxyResponseData {
  ok: boolean;
  status: number;
  statusText: string;
  httpVersion: string;
  finalUrl: string;
  redirects: string[];
  ttfbMs: number;
  totalMs: number;
  sizeBytes: number;
  contentType: string;
  isJson: boolean;
  headers: Record<string, string>;
  bodyText: string;
  truncated: boolean;
  executedAt: string;
}

export interface RequestHistoryItem {
  id: string;
  executedAt: string;
  method: HttpMethod;
  url: string;
  status: number | null;
  totalMs: number | null;
  sizeBytes: number | null;
  request: ApiRequestConfig;
}

export type AssertionKind =
  | "status_eq"
  | "latency_lt"
  | "header_contains"
  | "body_contains"
  | "json_path_eq"
  | "json_path_exists";

export interface ResponseAssertionRule {
  id: string;
  kind: AssertionKind;
  target: string;
  expected: string;
  enabled: boolean;
}

export interface AssertionEvaluationResult {
  rule: ResponseAssertionRule;
  passed: boolean;
  actual: string;
}

export interface DiffLineItem {
  type: "same" | "added" | "removed";
  text: string;
}

export interface ResponseDiffSummary {
  lines: DiffLineItem[];
  addedCount: number;
  removedCount: number;
  sameCount: number;
  ttfbDeltaMs: number;
  totalDeltaMs: number;
  sizeDeltaBytes: number;
  statusChanged: boolean;
}

export type VaultEnvName = "Production" | "Staging" | "Local";

export interface VaultSecretItem {
  id: string;
  key: string;
  value: string;
  note?: string;
}

export interface VaultPlaintextData {
  version: 1;
  activeEnv: VaultEnvName;
  environments: Record<VaultEnvName, VaultSecretItem[]>;
  updatedAt: string;
}

export interface EncryptedVaultEnvelope {
  format: "devvault-aes-256-gcm";
  version: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  updatedAt: string;
}

export type CodegenLanguage =
  | "nextjs-fetch"
  | "ts-axios"
  | "react-native"
  | "curl"
  | "python-requests"
  | "rust-reqwest";

export type JwtAlgorithm = "HS256" | "HS384" | "HS512";

export interface DecodedJwtResult {
  validFormat: boolean;
  rawHeader: string;
  rawPayload: string;
  rawSignature: string;
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  alg: string;
  exp: number | null;
  iat: number | null;
  nbf: number | null;
  error?: string;
}
