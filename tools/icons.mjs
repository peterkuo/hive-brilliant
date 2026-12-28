// Warm hexagonal Hive emblem icon (original artwork for Hive).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function insideHex(dx, dy, r) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  // Pointy-top hexagon with circumradius r:
  // ax <= r * sqrt(3)/2 and ay + ax / sqrt(3) <= r
  return ax <= r * 0.8660254 && (ay + ax * 0.5773503) <= r;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2, cy = n / 2;
  const rOuter = n * 0.40;
  const rInner = n * 0.34;
  const rCore = n * 0.14;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      let color = 0x38574a; // deep pine green backdrop
      if (insideHex(dx, dy, rOuter)) {
        color = 0xd6a647; // warm honey gold rim
        if (insideHex(dx, dy, rInner)) {
          color = 0xf4f1e8; // warm ivory tile
          if (insideHex(dx, dy, rCore)) {
            color = 0x2c2a26; // deep ink queen core
          } else {
            // Subtle inner hex ring
            if (insideHex(dx, dy, rInner * 0.72) && !insideHex(dx, dy, rInner * 0.62)) {
              color = 0xd6a647;
            }
          }
        }
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
