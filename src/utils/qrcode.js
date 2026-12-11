/**
 * qrcode.js
 * Generator QR Code murni JavaScript (Byte Mode, Error Correction L, Version 1-5)
 * Menghasilkan SVG vektor tajam untuk cetak kartu ujian tanpa bergantung pada API/CDN eksternal.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGaloisTables() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, eccCount) {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Array(eccCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < eccCount; i++) {
        res[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return res;
}

// Capacity for Level L (Byte Mode): [version, size, totalDataCodewords, eccPerBlock, alignmentCenter]
const QR_VERSIONS = [
  { version: 1, size: 21, dataBytes: 19, eccBytes: 7, align: [] },
  { version: 2, size: 25, dataBytes: 34, eccBytes: 10, align: [18] },
  { version: 3, size: 29, dataBytes: 55, eccBytes: 15, align: [22] },
  { version: 4, size: 33, dataBytes: 80, eccBytes: 20, align: [26] },
  { version: 5, size: 37, dataBytes: 108, eccBytes: 26, align: [30] }
];

// Precomputed BCH format strings for Error Correction L (01) and Mask 0..7
const FORMAT_INFO_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
];

function encodeUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str || '')));
  }
  const utf8 = unescape(encodeURIComponent(String(str || '')));
  return Array.from(utf8, ch => ch.charCodeAt(0));
}

export function generateQrMatrix(text) {
  let bytes = encodeUtf8Bytes(text);
  // Truncate politely if very long to stay within Version 5 Byte L (106 bytes payload)
  if (bytes.length > 104) {
    bytes = bytes.slice(0, 104);
  }

  const spec = QR_VERSIONS.find(v => bytes.length + 2 <= v.dataBytes) || QR_VERSIONS[QR_VERSIONS.length - 1];
  const { size, dataBytes, eccBytes, align } = spec;

  // Build bitstream: Mode 0100 (Byte), 8-bit length, payload, terminator, pad bytes
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  bytes.forEach(b => pushBits(b, 8));

  const maxDataBits = dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxDataBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCodewords.push(val);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < dataBytes) {
    dataCodewords.push(pads[padIdx % 2]);
    padIdx++;
  }

  const eccCodewords = rsComputeEcc(dataCodewords, eccBytes);
  const fullCodewords = [...dataCodewords, ...eccCodewords];

  // Matrix init: -1 = empty, 0 = white, 1 = black; reserved boolean grid
  const matrix = Array.from({ length: size }, () => new Array(size).fill(0));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = val ? 1 : 0;
      reserved[r][c] = true;
    }
  };

  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFixed(rr, cc, inOuter && (onBorder || inInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern for v >= 2
  align.forEach(center => {
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const dark = Math.max(Math.abs(r), Math.abs(c)) === 2 || (r === 0 && c === 0);
        setFixed(center + r, center + c, dark);
      }
    }
  });

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Dark module
  setFixed(size - 8, 8, true);

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits in zig-zag with Mask 0 ((r + c) % 2 === 0)
  const maskId = 0;
  let bitIndex = 0;
  const totalBits = fullCodewords.length * 8;
  let upward = true;

  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = col - offset;
        if (!reserved[r][c]) {
          let bit = 0;
          if (bitIndex < totalBits) {
            const byteVal = fullCodewords[bitIndex >> 3];
            bit = (byteVal >> (7 - (bitIndex & 7))) & 1;
            bitIndex++;
          }
          const masked = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
          matrix[r][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // Write Format Information for Error Level L + Mask 0
  const fmt = FORMAT_INFO_L[maskId];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    // Vertical
    if (i < 6) matrix[i][8] = bit;
    else if (i < 8) matrix[i + 1][8] = bit;
    else matrix[size - 15 + i][8] = bit;

    // Horizontal
    if (i < 8) matrix[8][size - 1 - i] = bit;
    else if (i < 9) matrix[8][15 - i] = bit;
    else matrix[8][14 - i] = bit;
  }

  return matrix;
}

export function renderQrSvg(text, darkColor = '#0f172a') {
  const matrix = generateQrMatrix(text);
  const size = matrix.length;
  const paths = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        paths.push(`M${c},${r}h1v1h-1z`);
      }
    }
  }

  return `<svg viewBox="-1 -1 ${size + 2} ${size + 2}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="QR Code Verifikasi"><rect x="-1" y="-1" width="${size + 2}" height="${size + 2}" fill="#ffffff"/><path d="${paths.join('')}" fill="${darkColor}"/></svg>`;
}
