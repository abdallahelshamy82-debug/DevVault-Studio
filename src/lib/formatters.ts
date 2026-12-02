export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatUnixDate(epochSeconds: number | null, lang: "en" | "ar"): string {
  if (epochSeconds === null || !Number.isFinite(epochSeconds)) return "—";
  const d = new Date(epochSeconds * 1000);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-US", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

export function formatCountdown(diffSeconds: number, lang: "en" | "ar"): string {
  const abs = Math.abs(Math.floor(diffSeconds));
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;

  if (lang === "ar") {
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}ي`);
    if (hours > 0 || days > 0) parts.push(`${hours}س`);
    parts.push(`${mins}د`);
    parts.push(`${secs}ث`);
    return parts.join(" ");
  }

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(" ");
}

export function makeId(prefix = "id"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function downloadTextFile(
  content: string,
  filename: string,
  extensionLabel: string,
  extension: string
): Promise<boolean> {
  if (typeof window !== "undefined" && window.devvaultElectron?.saveFile) {
    const res = await window.devvaultElectron.saveFile({
      content,
      defaultName: filename,
      extensionLabel,
      extension,
    });
    return Boolean(res.saved);
  }

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}
