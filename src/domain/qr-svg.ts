/**
 * Zero-dependency QR Code (Byte mode, Error Correction Level L, Versions 1..10) SVG generator.
 * Produces a deterministic, scannable SVG matrix for share URLs without external packages.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsGeneratorPoly(ecCount: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < ecCount; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      next[j] = (next[j] ?? 0) ^ (poly[j] ?? 0);
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j] ?? 0, factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i] ?? 0;
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      res[i + j] = (res[i + j] ?? 0) ^ gfMul(gen[j] ?? 0, coef);
    }
  }
  return res.slice(data.length);
}

interface VersionSpec {
  version: number;
  size: number;
  totalCodewords: number;
  ecPerBlock: number;
  blocks: readonly [number, number][]; // [count, dataCodewords]
  align: readonly number[];
}

// Level L specs for versions 1..10 (up to ~271 UTF-8 bytes)
const VERSIONS: readonly VersionSpec[] = [
  { version: 1, size: 21, totalCodewords: 26, ecPerBlock: 7, blocks: [[1, 19]], align: [] },
  { version: 2, size: 25, totalCodewords: 44, ecPerBlock: 10, blocks: [[1, 34]], align: [6, 18] },
  { version: 3, size: 29, totalCodewords: 70, ecPerBlock: 15, blocks: [[1, 55]], align: [6, 22] },
  { version: 4, size: 33, totalCodewords: 100, ecPerBlock: 20, blocks: [[1, 80]], align: [6, 26] },
  { version: 5, size: 37, totalCodewords: 134, ecPerBlock: 26, blocks: [[1, 108]], align: [6, 30] },
  { version: 6, size: 41, totalCodewords: 172, ecPerBlock: 18, blocks: [[2, 68]], align: [6, 34] },
  {
    version: 7,
    size: 45,
    totalCodewords: 196,
    ecPerBlock: 20,
    blocks: [[2, 78]],
    align: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    totalCodewords: 242,
    ecPerBlock: 24,
    blocks: [[2, 97]],
    align: [6, 24, 42],
  },
  {
    version: 9,
    size: 53,
    totalCodewords: 292,
    ecPerBlock: 30,
    blocks: [[2, 116]],
    align: [6, 26, 46],
  },
  {
    version: 10,
    size: 57,
    totalCodewords: 346,
    ecPerBlock: 18,
    blocks: [
      [2, 68],
      [2, 69],
    ],
    align: [6, 28, 50],
  },
];

function chooseVersion(byteLen: number): VersionSpec {
  for (const spec of VERSIONS) {
    const capacity = spec.blocks.reduce((sum, [count, dataCw]) => sum + count * dataCw, 0);
    const headerBits = spec.version <= 9 ? 12 : 20; // 4-bit mode + 8/16-bit len
    if (byteLen * 8 + headerBits <= capacity * 8) return spec;
  }
  throw new Error("QR payload exceeds version 10 capacity.");
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataCapacity = spec.blocks.reduce((sum, [c, d]) => sum + c * d, 0);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const remaining = dataCapacity * 8 - bits.length;
  pushBits(0, Math.min(4, Math.max(0, remaining)));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(dataCapacity);
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | (bits[i + j] ?? 0);
    dataBytes[i >> 3] = val;
  }
  let padIdx = bits.length >> 3;
  const pads = [0xec, 0x11];
  let p = 0;
  while (padIdx < dataCapacity) {
    dataBytes[padIdx++] = pads[p % 2] ?? 0xec;
    p++;
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, len] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = dataBytes.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
    }
  }

  const result: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) result.push(block[i] ?? 0);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of ecBlocks) {
      if (i < block.length) result.push(block[i] ?? 0);
    }
  }
  return new Uint8Array(result);
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = chooseVersion(bytes.length);
  const codewords = buildCodewords(bytes, spec);
  const n = spec.size;

  const grid: (boolean | null)[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => null),
  );
  const isReserved: boolean[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => false),
  );

  const setModule = (r: number, c: number, dark: boolean, reserve = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    const row = grid[r];
    const resRow = isReserved[r];
    if (row) row[c] = dark;
    if (reserve && resRow) resRow[c] = true;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const inBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        setModule(r, c, !inBorder && (inOuter || inInner));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }

  for (const r of spec.align) {
    for (const c of spec.align) {
      if (isReserved[r]?.[c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(r + dr, c + dc, dark);
        }
      }
    }
  }

  setModule(n - 8, 8, true);

  // Reserve format info strips
  for (let i = 0; i < 9; i++) {
    if (!isReserved[8]?.[i]) setModule(8, i, false);
    if (!isReserved[i]?.[8]) setModule(i, 8, false);
  }
  for (let i = n - 8; i < n; i++) {
    setModule(8, i, false);
    setModule(i, 8, false);
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const r = upward ? n - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (isReserved[r]?.[c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          const cw = codewords[bitIdx >> 3] ?? 0;
          bit = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
        }
        bitIdx++;
        if ((r + c) % 2 === 0) bit = !bit;
        setModule(r, c, bit, false);
      }
    }
    upward = !upward;
  }

  // Format info for EC Level L (01) + Mask 0 (000) -> 111011111000100
  const fmt = 0b111011111000100;
  for (let i = 0; i <= 5; i++) setModule(8, i, ((fmt >>> (14 - i)) & 1) === 1);
  setModule(8, 7, ((fmt >>> 8) & 1) === 1);
  setModule(8, 8, ((fmt >>> 7) & 1) === 1);
  setModule(7, 8, ((fmt >>> 6) & 1) === 1);
  for (let i = 0; i <= 5; i++) setModule(5 - i, 8, ((fmt >>> i) & 1) === 1);
  for (let i = 0; i < 8; i++) setModule(n - 1 - i, 8, ((fmt >>> (14 - i)) & 1) === 1);
  for (let i = 0; i < 8; i++) setModule(8, n - 8 + i, ((fmt >>> (7 - i)) & 1) === 1);

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}

export function generateQrSvg(text: string): string {
  const matrix = generateQrMatrix(text);
  const size = matrix.length;
  const quiet = 2;
  const viewSize = size + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    const row = matrix[r];
    if (!row) continue;
    for (let c = 0; c < size; c++) {
      if (row[c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${viewSize}" height="${viewSize}" fill="#ffffff"/><g fill="#0f172a">${rects.join("")}</g></svg>`;
}
