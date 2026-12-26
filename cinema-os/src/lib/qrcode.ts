// Minimal ISO/IEC 18004 QR Code generator (Byte mode, ECC Level L, Versions 1..6, up to 134 UTF-8 bytes).
// Zero external dependencies; designed for crisp offline SVG rendering of local LAN companion URLs.

type VersionSpec = { version: number; size: number; dataCodewords: number; ecCodewordsPerBlock: number; numBlocks: number; alignments: number[] };

const SPECS: readonly VersionSpec[] = [
 { version: 1, size: 21, dataCodewords: 19, ecCodewordsPerBlock: 7, numBlocks: 1, alignments: [] },
 { version: 2, size: 25, dataCodewords: 34, ecCodewordsPerBlock: 10, numBlocks: 1, alignments: [6, 18] },
 { version: 3, size: 29, dataCodewords: 55, ecCodewordsPerBlock: 15, numBlocks: 1, alignments: [6, 22] },
 { version: 4, size: 33, dataCodewords: 80, ecCodewordsPerBlock: 20, numBlocks: 1, alignments: [6, 26] },
 { version: 5, size: 37, dataCodewords: 108, ecCodewordsPerBlock: 26, numBlocks: 1, alignments: [6, 30] },
 { version: 6, size: 41, dataCodewords: 136, ecCodewordsPerBlock: 18, numBlocks: 2, alignments: [6, 34] },
];

function gfMul(a: number, b: number): number {
 let r = 0;
 for (let i = 7; i >= 0; i--) {
  r = (r << 1) ^ ((r >>> 7) * 0x11d);
  if ((b >>> i) & 1) r ^= a;
 }
 return r;
}

function rsGenerator(degree: number): number[] {
 let poly = [1];
 let root = 1;
 for (let i = 0; i < degree; i++) {
  const next = new Array<number>(poly.length + 1).fill(0);
  for (let j = 0; j < poly.length; j++) {
   next[j] ^= poly[j];
   next[j + 1] ^= gfMul(poly[j], root);
  }
  poly = next;
  root = gfMul(root, 2);
 }
 return poly.slice(1);
}

function rsRemainder(data: number[], gen: number[]): number[] {
 const rem = new Array<number>(gen.length).fill(0);
 for (const b of data) {
  const factor = b ^ rem.shift()!;
  rem.push(0);
  for (let i = 0; i < gen.length; i++) rem[i] ^= gfMul(gen[i], factor);
 }
 return rem;
}

function encodeBits(bytes: Uint8Array, spec: VersionSpec): number[] {
 const bits: number[] = [];
 const push = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
 push(0b0100, 4); // Byte mode
 push(bytes.length, 8); // Character count indicator (8 bits for versions 1..9)
 for (const b of bytes) push(b, 8);
 const maxBits = spec.dataCodewords * 8;
 const term = Math.min(4, maxBits - bits.length);
 push(0, term);
 while (bits.length % 8 !== 0) bits.push(0);
 const padBytes = [0xec, 0x11];
 let padIdx = 0;
 while (bits.length < maxBits) {
  push(padBytes[padIdx % 2], 8);
  padIdx++;
 }
 const codewords: number[] = [];
 for (let i = 0; i < bits.length; i += 8) {
  let v = 0;
  for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
  codewords.push(v);
 }
 const gen = rsGenerator(spec.ecCodewordsPerBlock);
 const blockDataLen = Math.floor(spec.dataCodewords / spec.numBlocks);
 const dataBlocks: number[][] = [];
 const ecBlocks: number[][] = [];
 for (let b = 0; b < spec.numBlocks; b++) {
  const slice = codewords.slice(b * blockDataLen, (b + 1) * blockDataLen);
  dataBlocks.push(slice);
  ecBlocks.push(rsRemainder(slice, gen));
 }
 const out: number[] = [];
 for (let i = 0; i < blockDataLen; i++) for (const blk of dataBlocks) out.push(blk[i]);
 for (let i = 0; i < spec.ecCodewordsPerBlock; i++) for (const blk of ecBlocks) out.push(blk[i]);
 return out;
}

function formatBits(mask: number): number {
 // ECC Level L = 01
 const data = (0b01 << 3) | mask;
 let rem = data;
 for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
 return ((data << 10) | rem) ^ 0x5412;
}

function maskCond(mask: number, r: number, c: number): boolean {
 switch (mask) {
  case 0: return (r + c) % 2 === 0;
  case 1: return r % 2 === 0;
  case 2: return c % 3 === 0;
  case 3: return (r + c) % 3 === 0;
  case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
  case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
  case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
  default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
 }
}

function penalty(grid: boolean[][]): number {
 const n = grid.length;
 let score = 0;
 for (let r = 0; r < n; r++) {
  let run = 1;
  for (let c = 1; c < n; c++) {
   if (grid[r][c] === grid[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
   else run = 1;
  }
 }
 for (let c = 0; c < n; c++) {
  let run = 1;
  for (let r = 1; r < n; r++) {
   if (grid[r][c] === grid[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
   else run = 1;
  }
 }
 for (let r = 0; r < n - 1; r++) {
  for (let c = 0; c < n - 1; c++) {
   const v = grid[r][c];
   if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
  }
 }
 return score;
}

export function generateQrMatrix(text: string): boolean[][] | null {
 const bytes = new TextEncoder().encode(text);
 const spec = SPECS.find(s => bytes.length + 2 <= s.dataCodewords);
 if (!spec) return null;
 const n = spec.size;
 const modules: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
 const isFunc: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

 const setFunc = (r: number, c: number, dark: boolean) => {
  if (r < 0 || r >= n || c < 0 || c >= n) return;
  modules[r][c] = dark;
  isFunc[r][c] = true;
 };

 const drawFinder = (cr: number, cc: number) => {
  for (let dr = -4; dr <= 4; dr++) {
   for (let dc = -4; dc <= 4; dc++) {
    const dist = Math.max(Math.abs(dr), Math.abs(dc));
    setFunc(cr + dr, cc + dc, dist !== 2 && dist !== 4);
   }
  }
 };

 drawFinder(3, 3);
 drawFinder(3, n - 4);
 drawFinder(n - 4, 3);

 for (let i = 0; i < n; i++) {
  if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
  if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
 }

 for (const r of spec.alignments) {
  for (const c of spec.alignments) {
   if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
   for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
     setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
   }
  }
 }

 // Reserve format info areas & dark module
 for (let i = 0; i <= 8; i++) {
  if (!isFunc[8][i]) setFunc(8, i, false);
  if (!isFunc[i][8]) setFunc(i, 8, false);
 }
 for (let i = n - 8; i < n; i++) {
  if (!isFunc[8][i]) setFunc(8, i, false);
  if (!isFunc[i][8]) setFunc(i, 8, false);
 }
 setFunc(n - 8, 8, true);

 const codewords = encodeBits(bytes, spec);
 let bitIdx = 0;
 const totalBits = codewords.length * 8;
 for (let right = n - 1; right >= 1; right -= 2) {
  if (right === 6) right = 5;
  for (let vert = 0; vert < n; vert++) {
   for (let j = 0; j < 2; j++) {
    const c = right - j;
    const upward = ((right + 1) & 2) === 0;
    const r = upward ? n - 1 - vert : vert;
    if (!isFunc[r][c]) {
     const dark = bitIdx < totalBits ? Boolean((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) : false;
     modules[r][c] = dark;
     bitIdx++;
    }
   }
  }
 }

 let bestMask = 0;
 let bestScore = Infinity;
 let bestGrid: boolean[][] = modules;

 for (let mask = 0; mask < 8; mask++) {
  const candidate = modules.map((row, r) => row.map((v, c) => (isFunc[r][c] ? v : v !== maskCond(mask, r, c))));
  const fb = formatBits(mask);
  for (let i = 0; i <= 5; i++) candidate[8][i] = Boolean((fb >>> i) & 1);
  candidate[8][7] = Boolean((fb >>> 6) & 1);
  candidate[8][8] = Boolean((fb >>> 7) & 1);
  candidate[7][8] = Boolean((fb >>> 8) & 1);
  for (let i = 9; i < 15; i++) candidate[14 - i][8] = Boolean((fb >>> i) & 1);
  for (let i = 0; i < 8; i++) candidate[8][n - 1 - i] = Boolean((fb >>> i) & 1);
  for (let i = 8; i < 15; i++) candidate[n - 15 + i][8] = Boolean((fb >>> i) & 1);
  candidate[n - 8][8] = true;

  const sc = penalty(candidate);
  if (sc < bestScore) {
   bestScore = sc;
   bestMask = mask;
   bestGrid = candidate;
  }
 }
 void bestMask;
 return bestGrid;
}

export function qrMatrixToSvgPath(matrix: boolean[][]): string {
 const parts: string[] = [];
 for (let r = 0; r < matrix.length; r++) {
  for (let c = 0; c < matrix[r].length; c++) {
   if (matrix[r][c]) parts.push(`M${c},${r}h1v1h-1z`);
  }
 }
 return parts.join('');
}
