export function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64Utf8(b64: string): string {
  const cleaned = b64.trim();
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeBase64UrlUtf8(input: string): string {
  return encodeBase64Utf8(input).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeBase64UrlUtf8(b64url: string): string {
  const padded = b64url.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return decodeBase64Utf8(padded + "=".repeat(padLen));
}

export function encodeUrlComponentSafe(input: string): string {
  return encodeURIComponent(input);
}

export function decodeUrlComponentSafe(input: string): string {
  return decodeURIComponent(input);
}

export function generateUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type SecretGenFormat = "hex" | "base64url" | "alphanumeric" | "api-key";

const ALNUM_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function generateSecureSecret(
  byteLength = 32,
  format: SecretGenFormat = "hex"
): string {
  const len = Math.max(8, Math.min(128, Math.round(byteLength)));
  const bytes = crypto.getRandomValues(new Uint8Array(len));

  if (format === "hex") {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

  if (format === "base64url") {
    return b64url;
  }

  if (format === "api-key") {
    return `dv_live_${b64url}`;
  }

  // Unbiased alphanumeric sampling via CSPRNG
  let out = "";
  const maxValid = 256 - (256 % ALNUM_CHARSET.length);
  while (out.length < len) {
    const chunk = crypto.getRandomValues(new Uint8Array(len));
    for (let i = 0; i < chunk.length && out.length < len; i++) {
      if (chunk[i] < maxValid) {
        out += ALNUM_CHARSET[chunk[i] % ALNUM_CHARSET.length];
      }
    }
  }
  return out;
}
