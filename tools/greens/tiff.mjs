// Minimal GeoTIFF reader: one band of float32 (or int16/int32/float64), strips or tiles,
// uncompressed / Deflate / LZW, predictors 1–3. Enough for the WCS / ImageServer crops we request.
import { inflateSync } from 'node:zlib';

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };

function lzw(src, expected) {
  const out = new Uint8Array(expected); let op = 0, bit = 0, width = 9;
  let dict = [];
  const reset = () => { dict = []; for (let i = 0; i < 256; i++) dict[i] = [i]; dict[256] = null; dict[257] = null; width = 9; };
  const read = () => { let v = 0; for (let i = 0; i < width; i++) { const b = bit >> 3, s = 7 - (bit & 7); v = (v << 1) | ((src[b] >> s) & 1); bit++; } return v; };
  reset(); let prev = null;
  while (bit + width <= src.length * 8) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = prev.concat(prev[0]);
    else break;
    for (const b of entry) if (op < expected) out[op++] = b;
    if (prev) dict.push(prev.concat(entry[0]));
    prev = entry;
    if (dict.length + 1 >= (1 << width) && width < 12) width++;
  }
  return out;
}

export function readTiff(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), le = dv.getUint16(0) === 0x4949;
  const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
  const ifd = u32(4), n = u16(ifd), tags = {};
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), size = TYPE_SIZE[type] * cnt;
    const off = size <= 4 ? e + 8 : u32(e + 8), vals = [];
    for (let k = 0; k < cnt; k++) {
      const o = off + k * TYPE_SIZE[type];
      vals.push(type === 3 ? u16(o) : type === 4 ? u32(o) : type === 12 ? dv.getFloat64(o, le) : type === 11 ? dv.getFloat32(o, le) : type === 16 ? Number(dv.getBigUint64(o, le)) : dv.getUint8(o));
    }
    tags[tag] = type === 2 ? String.fromCharCode(...vals).replace(/\0+$/, '') : vals;
  }
  const W = tags[256][0], H = tags[257][0], bps = tags[258]?.[0] ?? 8, comp = tags[259]?.[0] ?? 1, pred = tags[317]?.[0] ?? 1;
  const fmt = tags[339]?.[0] ?? 1, spp = tags[277]?.[0] ?? 1, bpp = bps / 8 * spp;
  const tiled = !!tags[322], tw = tiled ? tags[322][0] : W, th = tiled ? tags[323][0] : (tags[278]?.[0] ?? H);
  const offs = tiled ? tags[324] : tags[273], lens = tiled ? tags[325] : tags[279];
  const across = Math.ceil(W / tw), out = new Float64Array(W * H);
  const get = (b, o) => fmt === 3 ? (bps === 32 ? b.getFloat32(o, true) : b.getFloat64(o, true)) : fmt === 2 ? (bps === 16 ? b.getInt16(o, true) : b.getInt32(o, true)) : (bps === 16 ? b.getUint16(o, true) : bps === 8 ? b.getUint8(o) : b.getUint32(o, true));
  offs.forEach((off, idx) => {
    let raw = buf.subarray(off, off + lens[idx]);
    const rowsIn = tiled ? th : Math.min(th, H - idx * th), expected = tw * rowsIn * bpp;
    let data = comp === 1 ? new Uint8Array(raw) : comp === 8 || comp === 32946 ? new Uint8Array(inflateSync(raw)) : comp === 5 ? lzw(raw, expected) : null;
    if (!data) throw new Error('Unsupported TIFF compression ' + comp);
    if (!le && bps > 8) { for (let i = 0; i < data.length; i += bps / 8) data.subarray(i, i + bps / 8).reverse(); }
    if (pred === 2) { const bw = bps / 8; for (let r = 0; r < rowsIn; r++) for (let c = 1; c < tw; c++) for (let k = 0; k < bw; k++) { const i = (r * tw + c) * bw + k; } /* rarely used for floats */ }
    if (pred === 3) { // floating-point predictor: byte-wise delta then byte de-interleave
      const bw = bps / 8, row = tw * bw, tmp = new Uint8Array(row);
      for (let r = 0; r < rowsIn; r++) {
        const s = data.subarray(r * row, (r + 1) * row);
        for (let i = 1; i < row; i++) s[i] = (s[i] + s[i - 1]) & 255;
        for (let c = 0; c < tw; c++) for (let k = 0; k < bw; k++) tmp[c * bw + k] = s[(bw - 1 - k) * tw + c];
        s.set(tmp);
      }
    }
    const b = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tx = tiled ? (idx % across) * tw : 0, ty = tiled ? Math.floor(idx / across) * th : idx * th;
    for (let r = 0; r < rowsIn; r++) for (let c = 0; c < tw; c++) {
      const X = tx + c, Y = ty + r; if (X >= W || Y >= H) continue;
      out[Y * W + X] = get(b, (r * tw + c) * bpp);
    }
  });
  const scale = tags[33550], tie = tags[33922], nodata = tags[42113] != null ? parseFloat(tags[42113]) : null;
  return { W, H, data: out, nodata, pixel: scale ? [scale[0], scale[1]] : null, origin: tie ? [tie[3] - tie[0] * scale[0], tie[4] + tie[1] * scale[1]] : null, comp, pred };
}
