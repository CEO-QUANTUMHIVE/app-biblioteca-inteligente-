import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function mixColor(bg, fg, t) {
  return [
    Math.round(bg[0] + (fg[0] - bg[0]) * t),
    Math.round(bg[1] + (fg[1] - bg[1]) * t),
    Math.round(bg[2] + (fg[2] - bg[2]) * t),
    Math.round(bg[3] + (fg[3] - bg[3]) * t),
  ];
}

function signedDistRoundedBox(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function drawIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cobalt = [29, 78, 216, 255]; // #1D4ED8
  const ivory = [250, 248, 244, 255]; // #FAF8F4
  const transparent = [29, 78, 216, 0];

  const scale = maskable ? 0.68 : 0.88;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let color = maskable ? [...cobalt] : [...transparent];

      if (!maskable) {
        const dBg = signedDistRoundedBox(x + 0.5, y + 0.5, cx, cy, size * 0.48, size * 0.48, size * 0.22);
        const alphaBg = Math.max(0, Math.min(1, 0.5 - dBg));
        if (alphaBg > 0) {
          color = mixColor(transparent, cobalt, alphaBg);
        }
      }

      // Bookmark ribbon inside safe zone
      const bmW = size * 0.18 * scale;
      const bmH = size * 0.29 * scale;
      const bmR = size * 0.03 * scale;
      const dBm = signedDistRoundedBox(x + 0.5, y + 0.5, cx, cy, bmW, bmH, bmR);
      let inBookmark = dBm < 0;

      // Notch at bottom of bookmark
      const notchTopY = cy + bmH * 0.55;
      const notchBottomY = cy + bmH + 2;
      if (
        inBookmark &&
        pointInTriangle(
          x + 0.5,
          y + 0.5,
          cx - bmW,
          notchBottomY,
          cx + bmW,
          notchBottomY,
          cx,
          notchTopY
        )
      ) {
        inBookmark = false;
      }

      if (inBookmark) {
        color = [...ivory];
        // Four-point spark inside bookmark
        const nx = (x + 0.5 - cx) / (size * 0.105 * scale);
        const ny = (y + 0.5 - (cy - size * 0.03 * scale)) / (size * 0.105 * scale);
        const spark = Math.pow(Math.abs(nx), 0.58) + Math.pow(Math.abs(ny), 0.58);
        if (spark <= 1.0) {
          color = [...cobalt];
        }
      }

      const idx = (y * size + x) * 4;
      buf[idx] = color[0];
      buf[idx + 1] = color[1];
      buf[idx + 2] = color[2];
      buf[idx + 3] = color[3];
    }
  }

  return encodePNG(size, size, buf);
}

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), drawIcon(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), drawIcon(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), drawIcon(512, true));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), drawIcon(180, true));
console.log('Generated PWA PNG icons in public/');
