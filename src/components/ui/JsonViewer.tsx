"use client";

import React, { useMemo } from "react";

interface JsonViewerProps {
  rawText: string;
  isJson: boolean;
  searchQuery: string;
  onMatchCountChange?: (count: number) => void;
}

const JSON_TOKEN_REGEX =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

function highlightSearchInText(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  if (!lowerText.includes(lowerQuery)) return text;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQuery, cursor);
  let keyIdx = 0;

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(text.slice(cursor, idx));
    }
    parts.push(
      <mark
        key={`m-${keyIdx++}`}
        className="bg-amber-400/35 text-amber-200 dark:text-amber-200 rounded px-0.5"
      >
        {text.slice(idx, idx + query.length)}
      </mark>
    );
    cursor = idx + query.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

function renderJsonLine(line: string, query: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  JSON_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = JSON_TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <span key={`p-${idx++}`} className="text-ink-muted">
          {line.slice(lastIndex, match.index)}
        </span>
      );
    }

    const token = match[0];
    let cls = "text-amber-500 dark:text-amber-300"; // numbers
    if (token.startsWith('"')) {
      if (token.endsWith(":")) {
        cls = "text-indigo-600 dark:text-violet-300 font-semibold"; // keys
      } else {
        cls = "text-emerald-600 dark:text-emerald-300"; // strings
      }
    } else if (token === "true" || token === "false") {
      cls = "text-sky-600 dark:text-sky-300 font-semibold";
    } else if (token === "null") {
      cls = "text-rose-500 dark:text-rose-400 italic";
    }

    nodes.push(
      <span key={`t-${idx++}`} className={cls}>
        {highlightSearchInText(token, query)}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(
      <span key={`e-${idx++}`} className="text-ink-muted">
        {line.slice(lastIndex)}
      </span>
    );
  }

  return nodes;
}

export function JsonViewer({ rawText, isJson, searchQuery }: JsonViewerProps) {
  const formattedLines = useMemo(() => {
    let pretty = rawText;
    if (isJson) {
      try {
        pretty = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        pretty = rawText;
      }
    }
    return pretty.split("\n");
  }, [rawText, isJson]);

  const query = searchQuery.trim();
  const displayLines = useMemo(() => {
    const mapped = formattedLines.map((line, i) => ({
      lineNumber: i + 1,
      content: line,
      matches: query ? line.toLowerCase().includes(query.toLowerCase()) : false,
    }));
    // Cap rendered lines safely for huge payloads while preserving search matches
    if (mapped.length > 1200) {
      return mapped.slice(0, 1200);
    }
    return mapped;
  }, [formattedLines, query]);

  return (
    <div
      dir="ltr"
      className="font-mono text-xs leading-5 ltr-data overflow-auto max-h-[430px] rounded-lg bg-canvas border border-stroke p-3"
    >
      {displayLines.map((row) => (
        <div
          key={row.lineNumber}
          className={`flex gap-3 px-1.5 rounded ${
            row.matches ? "bg-amber-500/10" : "hover:bg-canvas-subtle/60"
          }`}
        >
          <span className="w-9 text-end text-[10px] text-ink-muted select-none shrink-0 pt-0.5">
            {row.lineNumber}
          </span>
          <span className="whitespace-pre-wrap break-all flex-1">
            {isJson
              ? renderJsonLine(row.content, query)
              : highlightSearchInText(row.content, query)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function countSearchMatches(rawText: string, isJson: boolean, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  let target = rawText;
  if (isJson) {
    try {
      target = JSON.stringify(JSON.parse(rawText), null, 2);
    } catch {
      target = rawText;
    }
  }
  const lower = target.toLowerCase();
  let count = 0;
  let idx = lower.indexOf(q);
  while (idx !== -1) {
    count++;
    idx = lower.indexOf(q, idx + q.length);
  }
  return count;
}
