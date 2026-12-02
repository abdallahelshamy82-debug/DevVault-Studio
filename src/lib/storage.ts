import type {
  ApiRequestConfig,
  EncryptedVaultEnvelope,
  RequestHistoryItem,
} from "@/types/studio";

const VAULT_STORAGE_KEY = "devvault_encrypted_vault_v1";
const COLLECTIONS_STORAGE_KEY = "devvault_collections_v1";
const HISTORY_STORAGE_KEY = "devvault_req_history_v1";

export function loadEncryptedVault(): EncryptedVaultEnvelope | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedVaultEnvelope;
    if (parsed?.format !== "devvault-aes-256-gcm") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveEncryptedVault(envelope: EncryptedVaultEnvelope): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota failure
  }
}

export function clearEncryptedVault(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(VAULT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadSavedCollections(): ApiRequestConfig[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(COLLECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ApiRequestConfig[]) : [];
  } catch {
    return [];
  }
}

export function saveCollectionRequest(req: ApiRequestConfig): ApiRequestConfig[] {
  const existing = loadSavedCollections();
  const next = [req, ...existing.filter((item) => item.id !== req.id)].slice(0, 60);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function saveCollectionRequestsBulk(reqs: ApiRequestConfig[]): ApiRequestConfig[] {
  const existing = loadSavedCollections();
  const incomingIds = new Set(reqs.map((r) => r.id));
  const next = [...reqs, ...existing.filter((item) => !incomingIds.has(item.id))].slice(0, 80);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function deleteCollectionRequest(id: string): ApiRequestConfig[] {
  const next = loadSavedCollections().filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function loadRequestHistory(): RequestHistoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RequestHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export function appendRequestHistory(item: RequestHistoryItem): RequestHistoryItem[] {
  const existing = loadRequestHistory();
  const next = [item, ...existing].slice(0, 40);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function clearRequestHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
