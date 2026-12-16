// Génère les icônes PNG de la PWA sans dépendance (dessin procédural + encodage PNG via zlib).
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [11, 18, 32];
const RED = [225, 29, 72];
const WHITE = [248, 250, 252];
const ORANGE = [249, 115, 22];

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Couleur au point (u, v) dans [0,1]², scale = taille du contenu (maskable => plus petit)
function sample(u, v, { rounded, scale }) {
  const c = (t) => 0.5 + (t - 0.5) / scale;
  const x = c(u), y = c(v);
  // fond
  let color = null;
  if (rounded) {
    const r = 0.22, dx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0), dy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
    if (dx * dx + dy * dy <= r * r) color = BG;
  } else color = BG;
  if (!color) return null;
  // manche (rectangle tourné de 45°)
  const hx = x - 0.6, hy = y - 0.72;
  const a = Math.PI / 4, rx = hx * Math.cos(a) + hy * Math.sin(a), ry = -hx * Math.sin(a) + hy * Math.cos(a);
  if (Math.abs(rx) < 0.17 && Math.abs(ry) < 0.065) color = WHITE;
  // raquette
  if ((x - 0.42) ** 2 + (y - 0.42) ** 2 < 0.25 ** 2) color = RED;
  // balle
  if ((x - 0.76) ** 2 + (y - 0.24) ** 2 < 0.09 ** 2) color = ORANGE;
  return color;
}

function render(size, opts) {
  const ss = 3;
  return png(size, (x, y) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < ss; i++) for (let j = 0; j < ss; j++) {
      const col = sample((x + (i + 0.5) / ss) / size, (y + (j + 0.5) / ss) / size, opts);
      if (col) { r += col[0]; g += col[1]; b += col[2]; n++; }
    }
    if (!n) return [0, 0, 0, 0];
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n), Math.round((255 * n) / (ss * ss))];
  });
}

writeFileSync('public/pwa-192.png', render(192, { rounded: true, scale: 1 }));
writeFileSync('public/pwa-512.png', render(512, { rounded: true, scale: 1 }));
writeFileSync('public/pwa-maskable-512.png', render(512, { rounded: false, scale: 0.75 }));
writeFileSync('public/apple-touch-icon.png', render(180, { rounded: false, scale: 0.85 }));
console.log('Icônes générées dans public/');
