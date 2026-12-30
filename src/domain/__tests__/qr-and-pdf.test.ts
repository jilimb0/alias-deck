import { describe, expect, it } from "vitest";
import { extractTextFromPdfBytes } from "../pdf-extract.js";
import { generateQrMatrix, generateQrSvg } from "../qr-svg.js";

describe("QR SVG generator", () => {
  it("generates a valid QR matrix and SVG for a share URL", () => {
    const matrix = generateQrMatrix("https://alias.ofmaos.com/#deck=abc123");
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix.length).toBe(matrix[0]?.length);

    const svg = generateQrSvg("https://alias.ofmaos.com/#deck=abc123");
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('role="img"');
    expect(svg).toContain("<rect");
  });
});

describe("PDF text extractor", () => {
  it("extracts text from uncompressed PDF BT/ET streams", async () => {
    const samplePdf = `%PDF-1.4
1 0 obj
<< /Length 64 >>
stream
BT
/F1 12 Tf
72 712 Td
(Bohdan Khmelnytsky: 1648) Tj
ET
endstream
endobj
%%EOF`;

    const bytes = new TextEncoder().encode(samplePdf);
    const text = await extractTextFromPdfBytes(bytes);
    expect(text).toContain("Bohdan Khmelnytsky: 1648");
  });

  it("throws a helpful error for non-PDF payloads", async () => {
    const bytes = new TextEncoder().encode("Not a PDF");
    await expect(extractTextFromPdfBytes(bytes)).rejects.toThrow(/valid PDF/i);
  });
});
