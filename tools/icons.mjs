import fs from "node:fs";
import zlib from "node:zlib";

const T = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t; })();
function crc32(b) { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(tipo, dados) {
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
  const t = Buffer.from(tipo, "ascii");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([len, t, dados, crc]);
}
function png(w, h, px) {
  const passo = w * 4 + 1, raw = Buffer.alloc(passo * h);
  for (let y = 0; y < h; y++) { raw[y * passo] = 0; px.copy(raw, y * passo + 1, y * w * 4, (y + 1) * w * 4); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", ih),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
function dentro(x, y, X, Y, W, H, r) {
  if (x < X || x >= X + W || y < Y || y >= Y + H) return false;
  const cx = x < X + r ? X + r : x > X + W - r ? X + W - r : x;
  const cy = y < Y + r ? Y + r : y > Y + H - r ? Y + H - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
const hex = (h) => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];

function desenha(size, escala = 1) {
  const px = Buffer.alloc(size * size * 4);
  const A = hex("#0B2A1F"), B = hex("#06100C");
  const u = (size / 40) * escala, off = (size - 40 * u) / 2;
  const blocos = [[4,27,32,7,"#12805C"],[8,19,24,7,"#3FBF8F"],[12,11,16,7,"#FFB020"],[17,4,6,6,"#FF3D7F"]]
    .map(([x,y,w,h,c]) => ({ X: off+x*u, Y: off+y*u, W: w*u, H: h*u, r: 1.6*u, cor: hex(c) }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const t = (x + y) / (2 * size);
    let R = A[0]+(B[0]-A[0])*t, G = A[1]+(B[1]-A[1])*t, Bl = A[2]+(B[2]-A[2])*t;
    for (const b of blocos) if (dentro(x+0.5, y+0.5, b.X, b.Y, b.W, b.H, b.r)) { R=b.cor[0]; G=b.cor[1]; Bl=b.cor[2]; break; }
    const i = (y * size + x) * 4;
    px[i]=Math.round(R); px[i+1]=Math.round(G); px[i+2]=Math.round(Bl); px[i+3]=255;
  }
  return png(size, size, px);
}

fs.mkdirSync("icons", { recursive: true });
for (const [nome, tam, esc] of [["icon-192.png",192,1],["icon-512.png",512,1],
  ["icon-512-maskable.png",512,0.78],["apple-touch-icon.png",180,0.9]]) {
  fs.writeFileSync("icons/" + nome, desenha(tam, esc));
  console.log("ok icons/" + nome);
}
