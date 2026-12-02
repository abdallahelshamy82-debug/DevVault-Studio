import type { DiffLineItem, ProxyResponseData, ResponseDiffSummary } from "@/types/studio";

function normalizeBodyForDiff(res: ProxyResponseData): string[] {
  if (res.isJson) {
    try {
      return JSON.stringify(JSON.parse(res.bodyText), null, 2).split(/\r?\n/);
    } catch {
      // Fallback to raw lines
    }
  }
  return res.bodyText.split(/\r?\n/);
}

/**
 * Computes an LCS line-by-line diff capped cleanly for large responses so UI rendering stays instant.
 */
export function computeResponseDiff(
  baseline: ProxyResponseData,
  current: ProxyResponseData
): ResponseDiffSummary {
  const a = normalizeBodyForDiff(baseline).slice(0, 400);
  const b = normalizeBodyForDiff(current).slice(0, 400);
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLineItem[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let sameCount = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: "same", text: a[i] });
      sameCount++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: "removed", text: a[i] });
      removedCount++;
      i++;
    } else {
      lines.push({ type: "added", text: b[j] });
      addedCount++;
      j++;
    }
  }
  while (i < m) {
    lines.push({ type: "removed", text: a[i++] });
    removedCount++;
  }
  while (j < n) {
    lines.push({ type: "added", text: b[j++] });
    addedCount++;
  }

  return {
    lines,
    addedCount,
    removedCount,
    sameCount,
    ttfbDeltaMs: Number((current.ttfbMs - baseline.ttfbMs).toFixed(1)),
    totalDeltaMs: Number((current.totalMs - baseline.totalMs).toFixed(1)),
    sizeDeltaBytes: current.sizeBytes - baseline.sizeBytes,
    statusChanged: baseline.status !== current.status,
  };
}
