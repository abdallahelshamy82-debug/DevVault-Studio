import type { DecodedJwtResult, JwtAlgorithm } from "@/types/studio";

export type HashEncoding = "hex-lower" | "hex-upper" | "base64" | "base64url";

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + "=".repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeStringBase64Url(str: string): string {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function decodeBase64UrlString(b64url: string): string {
  return new TextDecoder().decode(base64UrlToBytes(b64url));
}

export function formatBytesEncoding(bytes: Uint8Array, encoding: HashEncoding): string {
  if (encoding === "hex-lower" || encoding === "hex-upper") {
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return encoding === "hex-upper" ? hex.toUpperCase() : hex;
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  if (encoding === "base64") return b64;
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jwtAlgToWebCryptoHash(alg: string): "SHA-256" | "SHA-384" | "SHA-512" | null {
  if (alg === "HS256") return "SHA-256";
  if (alg === "HS384") return "SHA-384";
  if (alg === "HS512") return "SHA-512";
  return null;
}

export function decodeJwt(token: string): DecodedJwtResult {
  const cleaned = token.trim().replace(/^Bearer\s+/i, "");
  const parts = cleaned.split(".");

  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return {
      validFormat: false,
      rawHeader: parts[0] ?? "",
      rawPayload: parts[1] ?? "",
      rawSignature: parts[2] ?? "",
      header: null,
      payload: null,
      alg: "UNKNOWN",
      exp: null,
      iat: null,
      nbf: null,
      error: "JWT must contain 3 dot-separated Base64URL segments (header.payload.signature).",
    };
  }

  try {
    const headerObj = JSON.parse(decodeBase64UrlString(parts[0])) as Record<string, unknown>;
    const payloadObj = JSON.parse(decodeBase64UrlString(parts[1])) as Record<string, unknown>;

    const exp = typeof payloadObj.exp === "number" ? payloadObj.exp : null;
    const iat = typeof payloadObj.iat === "number" ? payloadObj.iat : null;
    const nbf = typeof payloadObj.nbf === "number" ? payloadObj.nbf : null;
    const alg = typeof headerObj.alg === "string" ? headerObj.alg : "NONE";

    return {
      validFormat: true,
      rawHeader: parts[0],
      rawPayload: parts[1],
      rawSignature: parts[2],
      header: headerObj,
      payload: payloadObj,
      alg,
      exp,
      iat,
      nbf,
    };
  } catch {
    return {
      validFormat: false,
      rawHeader: parts[0],
      rawPayload: parts[1],
      rawSignature: parts[2],
      header: null,
      payload: null,
      alg: "UNKNOWN",
      exp: null,
      iat: null,
      nbf: null,
      error: "Unable to Base64URL-decode or parse JWT Header/Payload as JSON.",
    };
  }
}

export async function signJwt(
  payload: Record<string, unknown>,
  secret: string,
  alg: JwtAlgorithm = "HS256"
): Promise<string> {
  const hash = jwtAlgToWebCryptoHash(alg);
  if (!hash) {
    throw new Error(`Unsupported HMAC algorithm: ${alg}`);
  }

  const headerPart = encodeStringBase64Url(JSON.stringify({ alg, typ: "JWT" }));
  const payloadPart = encodeStringBase64Url(JSON.stringify(payload));
  const signingInput = `${headerPart}.${payloadPart}`;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(signingInput)
  );
  const signaturePart = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${signingInput}.${signaturePart}`;
}

export async function verifyJwtHmac(
  token: string,
  secret: string
): Promise<{
  verified: boolean;
  supported: boolean;
  alg: string;
  computedSignature?: string;
}> {
  const decoded = decodeJwt(token);
  if (!decoded.validFormat) {
    return { verified: false, supported: false, alg: decoded.alg };
  }

  const hash = jwtAlgToWebCryptoHash(decoded.alg);
  if (!hash) {
    return { verified: false, supported: false, alg: decoded.alg };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash },
    false,
    ["sign"]
  );

  const signingInput = `${decoded.rawHeader}.${decoded.rawPayload}`;
  const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  const expectedSig = bytesToBase64Url(new Uint8Array(sigBuf));

  return {
    verified: constantTimeEqual(expectedSig, decoded.rawSignature),
    supported: true,
    alg: decoded.alg,
    computedSignature: expectedSig,
  };
}

export async function computeDigest(
  algorithm: "SHA-256" | "SHA-512",
  message: string,
  encoding: HashEncoding
): Promise<string> {
  const data = new TextEncoder().encode(message);
  const buf = await crypto.subtle.digest(algorithm, data);
  return formatBytesEncoding(new Uint8Array(buf), encoding);
}

export async function computeHmac(
  algorithm: "SHA-256" | "SHA-512",
  message: string,
  secret: string,
  encoding: HashEncoding
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"]
  );
  const buf = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return formatBytesEncoding(new Uint8Array(buf), encoding);
}

function spkiPemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Invalid PEM public key (expected -----BEGIN PUBLIC KEY-----).");
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function arrayBufferToSpkiPem(spki: ArrayBuffer): string {
  const bytes = new Uint8Array(spki);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g) ?? [b64];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

function asymmetricAlgParams(alg: string):
  | {
      importAlg: RsaHashedImportParams | EcKeyImportParams;
      verifyAlg: AlgorithmIdentifier | EcdsaParams;
    }
  | null {
  if (alg === "RS256" || alg === "RS384" || alg === "RS512") {
    const hash = alg === "RS256" ? "SHA-256" : alg === "RS384" ? "SHA-384" : "SHA-512";
    return {
      importAlg: { name: "RSASSA-PKCS1-v1_5", hash },
      verifyAlg: { name: "RSASSA-PKCS1-v1_5" },
    };
  }
  if (alg === "ES256" || alg === "ES384" || alg === "ES512") {
    const hash = alg === "ES256" ? "SHA-256" : alg === "ES384" ? "SHA-384" : "SHA-512";
    const namedCurve = alg === "ES256" ? "P-256" : alg === "ES384" ? "P-384" : "P-521";
    return {
      importAlg: { name: "ECDSA", namedCurve },
      verifyAlg: { name: "ECDSA", hash },
    };
  }
  return null;
}

export async function verifyJwtAsymmetric(
  token: string,
  publicKeyPem: string
): Promise<{
  verified: boolean;
  supported: boolean;
  alg: string;
  error?: string;
}> {
  const decoded = decodeJwt(token);
  if (!decoded.validFormat) {
    return { verified: false, supported: false, alg: decoded.alg };
  }

  const params = asymmetricAlgParams(decoded.alg);
  if (!params) {
    return { verified: false, supported: false, alg: decoded.alg };
  }

  try {
    const keyBuf = spkiPemToArrayBuffer(publicKeyPem);
    const publicKey = await crypto.subtle.importKey("spki", keyBuf, params.importAlg, false, [
      "verify",
    ]);
    const sigBytes = base64UrlToBytes(decoded.rawSignature);
    const signingData = new TextEncoder().encode(`${decoded.rawHeader}.${decoded.rawPayload}`);
    const verified = await crypto.subtle.verify(
      params.verifyAlg,
      publicKey,
      sigBytes as BufferSource,
      signingData
    );
    return { verified, supported: true, alg: decoded.alg };
  } catch (err) {
    return {
      verified: false,
      supported: true,
      alg: decoded.alg,
      error: err instanceof Error ? err.message : "Invalid PEM public key.",
    };
  }
}

export async function generateDemoAsymmetricJwt(
  alg: "RS256" | "ES256" = "RS256"
): Promise<{ token: string; publicKeyPem: string }> {
  const now = Math.floor(Date.now() / 1000);
  const headerPart = encodeStringBase64Url(JSON.stringify({ alg, typ: "JWT" }));
  const payloadPart = encodeStringBase64Url(
    JSON.stringify({
      sub: "svc_devvault_signer",
      role: "admin",
      iss: "devvault.magixa.tech",
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${headerPart}.${payloadPart}`;
  const signingData = new TextEncoder().encode(signingInput);

  if (alg === "ES256") {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const sigBuf = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keyPair.privateKey,
      signingData
    );
    const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
    return {
      token: `${signingInput}.${bytesToBase64Url(new Uint8Array(sigBuf))}`,
      publicKeyPem: arrayBufferToSpkiPem(spki),
    };
  }

  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  );
  const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, signingData);
  const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  return {
    token: `${signingInput}.${bytesToBase64Url(new Uint8Array(sigBuf))}`,
    publicKeyPem: arrayBufferToSpkiPem(spki),
  };
}
