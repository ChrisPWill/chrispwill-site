import { deflateSync } from "node:zlib";

// Default app icons: the app's first letter in chunky pixels on a colour picked
// from its id. Drawn here so a new app gets an icon without anyone making one.

/** 5x7 glyphs, one string per row. */
const GLYPHS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01111 10000 10000 10000 10000 10000 01111",
  D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01111 10000 10000 10011 10001 10001 01111",
  H: "10001 10001 10001 11111 10001 10001 10001",
  I: "11111 00100 00100 00100 00100 00100 11111",
  J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001",
  L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 11001 10101 10011 10001 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 11011 10001",
  X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100",
  Z: "11111 00001 00010 00100 01000 10000 11111",
};

type Rgb = [number, number, number];
const INK: Rgb = [0x0d, 0x11, 0x1b];
const COLOURS: Rgb[] = [
  [0xb2, 0x77, 0xff], // purple
  [0x67, 0xe8, 0xa5], // green
  [0x6c, 0xb6, 0xff], // blue
  [0xff, 0xb8, 0x6b], // orange
  [0xff, 0x8f, 0xa3], // pink
  [0xf2, 0xd9, 0x5c], // yellow
];

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  let crc = 0xffffffff;
  for (const b of body) crc = CRC_TABLE[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

/** A square PNG. The letter stays inside the middle 60%, so Android can crop it to any shape. */
export function defaultIcon(appId: string, name: string, size: number): Buffer {
  const letter = /[a-z]/i.exec(name)?.[0] ?? appId[0]!;
  const rows = GLYPHS[letter.toUpperCase()]!.split(" ");
  let hash = 0;
  for (const c of appId) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const background = COLOURS[hash % COLOURS.length]!;

  const cell = Math.floor((size * 0.56) / 7);
  const left = Math.floor((size - cell * 5) / 2);
  const top = Math.floor((size - cell * 7) / 2);

  // Two-colour palette PNG, one byte per pixel; each row starts with a "no filter" byte.
  const pixels = Buffer.alloc((size + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = rows[Math.floor((y - top) / cell)];
    if (!row) continue;
    for (let x = left; x < left + cell * 5; x++) {
      if (row[Math.floor((x - left) / cell)] === "1") pixels[y * (size + 1) + 1 + x] = 1;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from([...background, ...INK])),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
