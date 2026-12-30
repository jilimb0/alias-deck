/**
 * Lightweight client-side PDF text extractor for lecture slides and notes.
 * Supports uncompressed and FlateDecode text streams without external binaries.
 */

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function extractTextOperators(streamText: string): string[] {
  const lines: string[] = [];
  const textBlocks = streamText.match(/BT[\s\S]*?ET/g) ?? [streamText];

  for (const block of textBlocks) {
    const parts: string[] = [];
    const singleRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    for (const match of block.matchAll(singleRegex)) {
      if (match[1]) parts.push(decodePdfLiteralString(match[1]));
    }

    const arrayRegex = /\[([^\]]+)\]\s*TJ/g;
    for (const match of block.matchAll(arrayRegex)) {
      const inner = match[1] ?? "";
      const strMatches = inner.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g);
      for (const s of strMatches) {
        if (s[1]) parts.push(decodePdfLiteralString(s[1]));
      }
    }

    const combined = parts.join(" ").replace(/\s+/g, " ").trim();
    if (combined) lines.push(combined);
  }

  return lines;
}

async function inflateFlateStream(bytes: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate"));
    const text = await new Response(stream).text();
    return text;
  } catch {
    return null;
  }
}

export async function extractTextFromPdfBytes(bytes: Uint8Array): Promise<string> {
  const latin = new TextDecoder("latin1").decode(bytes);
  if (!latin.includes("%PDF-")) {
    throw new Error("Selected file does not look like a valid PDF.");
  }

  const chunks: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;

  for (const match of latin.matchAll(streamRegex)) {
    const body = match[1];
    if (!body) continue;

    const startIdx = match.index ?? 0;
    const dictSlice = latin.slice(Math.max(0, startIdx - 250), startIdx);
    const isFlate = /\/FlateDecode/.test(dictSlice);

    let decoded = body;
    if (isFlate) {
      const rawBytes = new Uint8Array(body.length);
      for (let i = 0; i < body.length; i++) {
        rawBytes[i] = body.charCodeAt(i) & 0xff;
      }
      const inflated = await inflateFlateStream(rawBytes);
      if (inflated) decoded = inflated;
    }

    const extracted = extractTextOperators(decoded);
    chunks.push(...extracted);
  }

  // Fallback: also scan top-level BT..ET if no stream wrapper matched
  if (chunks.length === 0) {
    chunks.push(...extractTextOperators(latin));
  }

  const result = chunks.join("\n").trim();
  if (!result) {
    throw new Error(
      "No selectable text found in PDF (it may be scanned images or encrypted). Paste text instead.",
    );
  }
  return result;
}
