import type {
  AssertionEvaluationResult,
  ProxyResponseData,
  ResponseAssertionRule,
} from "@/types/studio";

export function extractJsonPath(data: unknown, pathExpr: string): { exists: boolean; value: unknown } {
  const clean = pathExpr.trim().replace(/^\$\.?/, "");
  if (!clean) {
    return { exists: true, value: data };
  }

  const segments: string[] = [];
  const tokenRegex = /([^.[\]]+)|\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(clean)) !== null) {
    segments.push(match[1] ?? match[2]);
  }

  let current: unknown = data;
  for (const seg of segments) {
    if (current === null || current === undefined) {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { exists: false, value: undefined };
      }
      current = current[idx];
    } else if (typeof current === "object") {
      const rec = current as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
        return { exists: false, value: undefined };
      }
      current = rec[seg];
    } else {
      return { exists: false, value: undefined };
    }
  }

  return { exists: true, value: current };
}

export function evaluateAssertions(
  response: ProxyResponseData,
  rules: ResponseAssertionRule[]
): AssertionEvaluationResult[] {
  let parsedJson: unknown = null;
  let hasJson = false;
  if (response.isJson) {
    try {
      parsedJson = JSON.parse(response.bodyText);
      hasJson = true;
    } catch {
      hasJson = false;
    }
  }

  return rules
    .filter((r) => r.enabled)
    .map((rule) => {
      if (rule.kind === "status_eq") {
        const expectedNum = Number(rule.expected.trim());
        const passed = Number.isFinite(expectedNum) && response.status === expectedNum;
        return { rule, passed, actual: String(response.status) };
      }

      if (rule.kind === "latency_lt") {
        const limitMs = Number(rule.expected.trim());
        const passed = Number.isFinite(limitMs) && response.totalMs < limitMs;
        return { rule, passed, actual: `${response.totalMs} ms` };
      }

      if (rule.kind === "header_contains") {
        const keyLower = rule.target.trim().toLowerCase();
        const foundEntry = Object.entries(response.headers).find(
          ([k]) => k.toLowerCase() === keyLower
        );
        const actualVal = foundEntry?.[1] ?? "";
        const passed =
          Boolean(actualVal) &&
          actualVal.toLowerCase().includes(rule.expected.trim().toLowerCase());
        return { rule, passed, actual: actualVal || "header missing" };
      }

      if (rule.kind === "body_contains") {
        const needle = rule.expected;
        const passed = Boolean(needle) && response.bodyText.includes(needle);
        return {
          rule,
          passed,
          actual: passed ? `matched "${needle}"` : "not found in body",
        };
      }

      if (rule.kind === "json_path_exists") {
        if (!hasJson) {
          return { rule, passed: false, actual: "response is not valid JSON" };
        }
        const hit = extractJsonPath(parsedJson, rule.target);
        return {
          rule,
          passed: hit.exists,
          actual: hit.exists ? String(hit.value) : "missing",
        };
      }

      // json_path_eq
      if (!hasJson) {
        return { rule, passed: false, actual: "response is not valid JSON" };
      }
      const hit = extractJsonPath(parsedJson, rule.target);
      if (!hit.exists) {
        return { rule, passed: false, actual: "missing" };
      }
      const actualStr =
        typeof hit.value === "string" || typeof hit.value === "number" || typeof hit.value === "boolean"
          ? String(hit.value)
          : JSON.stringify(hit.value);
      return {
        rule,
        passed: actualStr === rule.expected,
        actual: actualStr,
      };
    });
}
