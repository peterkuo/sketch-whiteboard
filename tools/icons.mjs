// Minimalist anti-aliased drafting icon for Sketch Board (pure Node zlib PNG generator).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToRoundRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dx = Math.abs(px - cx) - (w / 2 - r);
  const dy = Math.abs(py - cy) - (h / 2 - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k)
  ];
}

// Palette: deep forest drafting board (#2f5646), warm paper ink (#f5f3ec), soft sage dot accent (#7ea594)
const BG = [0x2f, 0x56, 0x46];
const INK = [0xf5, 0xf3, 0xec];
const SOFT = [0x7e, 0xa5, 0x94];

function sample(u, v) {
  // Subtle rounded inner frame stroke + minimal rectangle node + arrow to circle node
  const aa = 0.012;
  let color = BG;

  // Soft corner dots hinting an infinite dot grid
  for (const gx of [0.16, 0.5, 0.84]) {
    for (const gy of [0.16, 0.5, 0.84]) {
      const d = Math.hypot(u - gx, v - gy) - 0.014;
      if (d < aa) color = mix(color, SOFT, (1 - Math.max(0, d + aa) / (2 * aa)) * 0.45);
    }
  }

  // Sketchy rounded rectangle node (top-left)
  const rDist = Math.abs(distToRoundRect(u, v, 0.19, 0.24, 0.34, 0.26, 0.045)) - 0.028;
  if (rDist < aa) {
    color = mix(color, INK, 1 - Math.max(0, rDist + aa) / (2 * aa));
  }

  // Hand-drawn subtle inner highlight stroke line inside rectangle
  const lineIn = distToSeg(u, v, 0.27, 0.37, 0.44, 0.37) - 0.019;
  if (lineIn < aa) {
    color = mix(color, SOFT, (1 - Math.max(0, lineIn + aa) / (2 * aa)) * 0.85);
  }

  // Ellipse / circle node (bottom-right)
  const cDist = Math.abs(Math.hypot(u - 0.69, v - 0.66) - 0.135) - 0.028;
  if (cDist < aa) {
    color = mix(color, INK, 1 - Math.max(0, cDist + aa) / (2 * aa));
  }

  // Connector arrow curve (approximated cleanly by 2 segments + chevron head)
  const seg1 = distToSeg(u, v, 0.36, 0.52, 0.37, 0.65) - 0.024;
  const seg2 = distToSeg(u, v, 0.37, 0.65, 0.53, 0.66) - 0.024;
  const head1 = distToSeg(u, v, 0.53, 0.66, 0.46, 0.59) - 0.024;
  const head2 = distToSeg(u, v, 0.53, 0.66, 0.46, 0.73) - 0.024;
  const arrowD = Math.min(seg1, seg2, head1, head2);
  if (arrowD < aa) {
    color = mix(color, INK, 1 - Math.max(0, arrowD + aa) / (2 * aa));
  }

  return color;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    const v = (y + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const [r, g, b] = sample(u, v);
      const off = row + 1 + x * 3;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
