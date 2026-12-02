import type {
  EncryptedVaultEnvelope,
  VaultEnvName,
  VaultPlaintextData,
  VaultSecretItem,
} from "@/types/studio";

const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAes256Key(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256,
    },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptVaultData(
  data: VaultPlaintextData,
  passphrase: string
): Promise<EncryptedVaultEnvelope> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error("Master passphrase must be at least 4 characters.");
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAes256Key(passphrase, salt, PBKDF2_ITERATIONS);

  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(JSON.stringify(data));

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
    },
    key,
    plaintextBytes
  );

  return {
    format: "devvault-aes-256-gcm",
    version: 1,
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
    updatedAt: new Date().toISOString(),
  };
}

export async function decryptVaultData(
  envelope: EncryptedVaultEnvelope,
  passphrase: string
): Promise<VaultPlaintextData> {
  if (envelope.format !== "devvault-aes-256-gcm") {
    throw new Error("Unsupported vault format.");
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations = envelope.iterations || PBKDF2_ITERATIONS;

  const key = await deriveAes256Key(passphrase, salt, iterations);

  try {
    const plaintextBuffer = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv as BufferSource,
      },
      key,
      ciphertext as BufferSource
    );
    const decoded = new TextDecoder().decode(plaintextBuffer);
    const parsed = JSON.parse(decoded) as VaultPlaintextData;
    if (!parsed || !parsed.environments) {
      throw new Error("Corrupted vault payload.");
    }
    return parsed;
  } catch {
    throw new Error("Invalid Master Passphrase or corrupted AES-256-GCM ciphertext.");
  }
}

export function createEmptyVaultData(): VaultPlaintextData {
  return {
    version: 1,
    activeEnv: "Production",
    environments: {
      Production: [],
      Staging: [],
      Local: [],
    },
    updatedAt: new Date().toISOString(),
  };
}

export function parseDotEnv(content: string): VaultSecretItem[] {
  const items: VaultSecretItem[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const cleanLine = trimmed.replace(/^export\s+/, "");
    const eqIndex = cleanLine.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = cleanLine.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) continue;

    let value = cleanLine.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    items.push({
      id: `sec-${key}-${i}-${Date.now()}`,
      key,
      value,
    });
  }

  return items;
}

export function serializeDotEnv(envName: VaultEnvName, items: VaultSecretItem[]): string {
  const header = [
    `# DevVault Studio — ${envName} Environment`,
    `# Exported at ${new Date().toISOString()}`,
    "",
  ];

  const body = items
    .filter((item) => item.key.trim().length > 0)
    .map((item) => {
      const needsQuotes = /[\s#"']/.test(item.value);
      const escaped = needsQuotes
        ? `"${item.value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
        : item.value;
      return `${item.key.trim()}=${escaped}`;
    });

  return [...header, ...body, ""].join("\n");
}

const TEMPLATE_REGEX = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export function extractTemplateVars(texts: string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    let match: RegExpExecArray | null;
    TEMPLATE_REGEX.lastIndex = 0;
    while ((match = TEMPLATE_REGEX.exec(text)) !== null) {
      found.add(match[1]);
    }
  }
  return Array.from(found);
}

export function resolveTemplateString(
  text: string,
  secretsMap: Record<string, string>
): string {
  if (!text || !text.includes("{{")) return text;
  return text.replace(TEMPLATE_REGEX, (fullMatch, varName: string) => {
    if (Object.prototype.hasOwnProperty.call(secretsMap, varName)) {
      return secretsMap[varName];
    }
    return fullMatch;
  });
}

export function evaluatePassphraseStrength(pass: string): {
  score: 0 | 1 | 2 | 3 | 4;
  labelKey: "weak" | "fair" | "strong" | "fortress";
} {
  if (pass.length < 6) return { score: 1, labelKey: "weak" };
  let pts = 0;
  if (pass.length >= 8) pts++;
  if (pass.length >= 12) pts++;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) pts++;
  if (/[0-9]/.test(pass) && /[^A-Za-z0-9]/.test(pass)) pts++;

  if (pts <= 1) return { score: 1, labelKey: "weak" };
  if (pts === 2) return { score: 2, labelKey: "fair" };
  if (pts === 3) return { score: 3, labelKey: "strong" };
  return { score: 4, labelKey: "fortress" };
}
