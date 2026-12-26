// Odczyt wycinka pliku TIFF z położeniem w terenie (GeoTIFF). Pobierane są tylko potrzebne fragmenty pliku.
import { decodeJpeg } from "./tiff-jpeg.js";

const HEAD = 65536, GAP = 262144, PART = 4 * 1024 * 1024, PARALLEL = 3, BUSY_MS = 40;
// Granice chronią przeglądarkę i serwer gminy przed bardzo dużym plikiem bez pomniejszonych kopii.
const MAX_BYTES = 40 * 1024 * 1024, MAX_WINDOW = 24e6, MAX_DECODED = 400e6;
const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };
const TAG = { subfile: 254, width: 256, height: 257, bits: 258, compression: 259, photometric: 262, stripOffsets: 273, samples: 277, rowsPerStrip: 278, stripCounts: 279, planar: 284, predictor: 317,
  palette: 320, tileWidth: 322, tileHeight: 323, tileOffsets: 324, tileCounts: 325, extra: 338, jpegTables: 347, scale: 33550, tiepoint: 33922, matrix: 34264, geoKeys: 34735, nodata: 42113 };

export class UnsupportedTiff extends Error {}
const unsupported = reason => { throw new UnsupportedTiff("Nieobsługiwany plik rysunku: " + reason); };

// „read(start, length)” zwraca bajty pliku. Krótsza odpowiedź oznacza koniec pliku.
export async function openTiff(read) {
  const head = await read(0, HEAD);
  const order = String.fromCharCode(head[0], head[1]), little = order === "II";
  const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (head.length < 8 || !little && order !== "MM" || view(head).getUint16(2, little) !== 42) unsupported("format");
  const bytes = async (start, length) => {
    const part = start + length <= head.length ? head.subarray(start, start + length) : await read(start, length);
    if (part.length < length) throw new Error("Niepełny plik rysunku.");
    return part;
  };
  async function values(entry) {
    if (!entry) return undefined;
    const { type, count } = entry, size = SIZES[type];
    if (!size || count * size > MAX_BYTES) unsupported("opis");
    const raw = count * size <= 4 ? entry.inline : await bytes(view(entry.inline).getUint32(0, little), count * size), data = view(raw);
    if (type === 2) return String.fromCharCode(...raw.subarray(0, 200)).replace(/\0.*$/s, "");
    if (type === 1 || type === 7) return raw;
    const get = { 3: "getUint16", 4: "getUint32", 13: "getUint32", 8: "getInt16", 9: "getInt32", 11: "getFloat32", 12: "getFloat64" }[type];
    if (!get) unsupported("opis");
    return Array.from({ length: count }, (_, i) => data[get](i * size, little));
  }
  const levels = [];
  let offset = view(head).getUint32(4, little), geo = null;
  for (let page = 0; offset && page < 16; page += 1) {
    const count = view(await bytes(offset, 2)).getUint16(0, little), directory = await bytes(offset + 2, count * 12 + 4), data = view(directory);
    const entries = new Map(Array.from({ length: count }, (_, i) => [data.getUint16(i * 12, little), { type: data.getUint16(i * 12 + 2, little), count: data.getUint32(i * 12 + 4, little), inline: directory.subarray(i * 12 + 8, i * 12 + 12) }]));
    offset = data.getUint32(count * 12, little);
    const one = async (tag, fallback) => (await values(entries.get(tag)))?.[0] ?? fallback;
    const subfile = await one(TAG.subfile, 0);
    if (!page) geo = await georeference(tag => values(entries.get(tag)));
    // Kolejne strony liczą się tylko jako pomniejszone kopie pierwszej, a nie maski ani inne arkusze.
    if (page && (!(subfile & 1) || subfile & 4)) continue;
    const width = await one(TAG.width), height = await one(TAG.height), tiled = entries.has(TAG.tileOffsets);
    const blockWidth = tiled ? await one(TAG.tileWidth) : width, blockHeight = tiled ? await one(TAG.tileHeight) : Math.min(height, await one(TAG.rowsPerStrip, height));
    if (![width, height, blockWidth, blockHeight].every(value => value > 0)) unsupported("wymiary");
    levels.push({ width, height, tiled, blockWidth, blockHeight, entries, one,
      offsets: entries.get(tiled ? TAG.tileOffsets : TAG.stripOffsets), counts: entries.get(tiled ? TAG.tileCounts : TAG.stripCounts) });
  }
  const [full] = levels;
  if (!full) unsupported("brak obrazu");
  levels.sort((a, b) => b.width - a.width);

  async function prepare(level) {
    const { one, entries } = level;
    const spp = await one(TAG.samples, 1), bits = await values(entries.get(TAG.bits)) ?? [1], photometric = await one(TAG.photometric, 0);
    if (bits.some(value => value !== bits[0]) || !(bits[0] === 8 || spp === 1 && [1, 2, 4].includes(bits[0]))) unsupported("głębia koloru");
    if (spp > 1 && await one(TAG.planar, 1) !== 1) unsupported("układ kanałów");
    if (![0, 1, 2, 3, 6].includes(photometric) || photometric === 2 && spp < 3 || photometric === 6 && spp !== 3) unsupported("kolory");
    const predictor = await one(TAG.predictor, 1);
    if (predictor > 2 || predictor === 2 && bits[0] !== 8) unsupported("zapis");
    const nodata = Number.parseFloat(await values(entries.get(TAG.nodata)));
    return { spp, bits: bits[0], photometric, predictor, compression: await one(TAG.compression, 1), palette: await values(entries.get(TAG.palette)), tables: await values(entries.get(TAG.jpegTables)),
      nodata: Number.isFinite(nodata) ? nodata : null, offsets: await values(level.offsets), counts: await values(level.counts) };
  }

  return { width: full.width, height: full.height, geo, levels,
    // Okno w pikselach pełnego obrazu. „shrink” mówi, ile razy wynik może być mniejszy bez straty na ekranie.
    async window([left, top, right, bottom], shrink = 1) {
      const level = levels.filter(({ width }) => full.width / width <= Math.max(1, shrink) * 1.05).at(-1) ?? full;
      const sx = full.width / level.width, sy = full.height / level.height;
      const x0 = Math.max(0, Math.floor(left / sx)), y0 = Math.max(0, Math.floor(top / sy)), x1 = Math.min(level.width, Math.ceil(right / sx)), y1 = Math.min(level.height, Math.ceil(bottom / sy));
      if (x1 <= x0 || y1 <= y0) return null;
      const width = x1 - x0, height = y1 - y0, { blockWidth, blockHeight, tiled } = level;
      if (width * height > MAX_WINDOW) unsupported("za duży wycinek");
      const info = level.info ??= await prepare(level), across = tiled ? Math.ceil(level.width / blockWidth) : 1, blocks = [];
      for (let row = Math.floor(y0 / blockHeight); row * blockHeight < y1; row += 1) for (let column = Math.floor(x0 / blockWidth); column * blockWidth < x1; column += 1) {
        const i = row * across + column, start = info.offsets?.[i], length = info.counts?.[i];
        // Pusty blok to miejsce bez rysunku.
        if (start && length) blocks.push({ start, length, x: column * blockWidth, y: row * blockHeight, rows: tiled ? blockHeight : Math.min(blockHeight, level.height - row * blockHeight) });
      }
      if (blocks.reduce((sum, { length }) => sum + length, 0) > MAX_BYTES || blocks.reduce((sum, { rows }) => sum + rows, 0) * blockWidth * info.spp > MAX_DECODED) unsupported("za duży wycinek");
      const data = new Uint8ClampedArray(width * height * 4);
      const parts = [];
      for (const block of blocks.sort((a, b) => a.start - b.start)) {
        const last = parts.at(-1), end = block.start + block.length;
        if (last && block.start - last.end <= GAP && end - last.start <= PART) { last.blocks.push(block); last.end = Math.max(last.end, end); } else parts.push({ start: block.start, end, blocks: [block] });
      }
      let rested = performance.now();
      const work = async () => {
        for (let part; (part = parts.shift());) {
          const loaded = await bytes(part.start, part.end - part.start);
          for (const block of part.blocks) {
            const area = { left: Math.max(0, x0 - block.x), right: Math.min(blockWidth, x1 - block.x), top: Math.max(0, y0 - block.y), bottom: Math.min(block.rows, y1 - block.y) };
            const samples = await decode(loaded.subarray(block.start - part.start, block.start - part.start + block.length), info, blockWidth, block.rows, area);
            paint(data, width, samples, info, blockWidth, block, area, x0, y0);
            // Długie dekodowanie nie może zatrzymać mapy. Przerwa po każdym bloku trwałaby jednak dłużej niż odczyt pliku z tysiącami pasków.
            if (performance.now() - rested > BUSY_MS) {
              await new Promise(resolve => setTimeout(resolve));
              rested = performance.now();
            }
          }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, work));
      clean(data);
      return { data, width, height, x: x0 * sx, y: y0 * sy, scaleX: sx, scaleY: sy };
    } };
}

async function georeference(get) {
  const scale = await get(TAG.scale), points = await get(TAG.tiepoint), matrix = await get(TAG.matrix), keys = await get(TAG.geoKeys);
  let transform = null;
  // Kolejność jak w układzie: x = a·kolumna + b·wiersz + c, y = d·kolumna + e·wiersz + f.
  if (scale && points?.length >= 6) transform = [scale[0], 0, points[3] - points[0] * scale[0], 0, -scale[1], points[4] + points[1] * scale[1]];
  else if (matrix?.length === 16) transform = [matrix[0], matrix[1], matrix[3], matrix[4], matrix[5], matrix[7]];
  if (!transform?.every(Number.isFinite) || !(transform[0] * transform[4] - transform[1] * transform[3])) return null;
  let epsg = null, area = true;
  for (let i = 4; i + 3 < (keys?.length ?? 0); i += 4) if (!keys[i + 1]) {
    if (keys[i] === 3072) epsg = keys[i + 3];
    if (keys[i] === 1025) area = keys[i + 3] !== 2;
  }
  // Punkt odniesienia w środku piksela zamiast w jego rogu.
  if (!area) { transform[2] -= (transform[0] + transform[1]) / 2; transform[5] -= (transform[3] + transform[4]) / 2; }
  return { transform, epsg };
}

async function decode(bytes, info, width, rows, area) {
  const size = Math.ceil(width * info.spp * info.bits / 8) * rows;
  if (info.compression === 7) return decodeJpeg(bytes, info.tables, area, { width, rows, components: info.spp, ycc: info.photometric === 6 });
  let samples;
  if (info.compression === 1) samples = bytes.slice(0, size);
  else if (info.compression === 5) samples = lzw(bytes, size);
  else if (info.compression === 8 || info.compression === 32946) samples = await inflate(bytes, size);
  else unsupported("kompresja " + info.compression);
  if (samples.length < size) { const whole = new Uint8Array(size); whole.set(samples); samples = whole; }
  if (info.predictor === 2) {
    const row = width * info.spp;
    for (let y = 0; y < rows; y += 1) for (let i = y * row + info.spp, end = (y + 1) * row; i < end; i += 1) samples[i] = samples[i] + samples[i - info.spp] & 255;
  }
  return samples;
}

export function lzw(bytes, size) {
  const out = new Uint8Array(size), prefix = new Uint16Array(4097), suffix = new Uint8Array(4097), lengths = new Uint16Array(4097);
  for (let i = 0; i < 256; i += 1) { suffix[i] = i; lengths[i] = 1; }
  let next = 258, bits = 9, buffer = 0, held = 0, previous = -1, at = 0;
  for (let i = 0; at < size;) {
    while (held < bits) { if (i >= bytes.length) return out; buffer = (buffer << 8 | bytes[i++]) & 0xffffff; held += 8; }
    const code = buffer >> held - bits & (1 << bits) - 1;
    held -= bits;
    if (code === 257) break;
    if (code === 256) { next = 258; bits = 9; previous = -1; continue; }
    if (code > next || code === next && previous < 0) throw new Error("Uszkodzony rysunek.");
    const known = code < next, source = known ? code : previous, length = lengths[source] + (known ? 0 : 1);
    let position = at + lengths[source] - 1;
    for (let c = source, left = lengths[source]; left; left -= 1, c = prefix[c], position -= 1) if (position < size) out[position] = suffix[c];
    const first = out[at];
    if (!known && at + length - 1 < size) out[at + length - 1] = first;
    if (previous >= 0 && next < 4096) { prefix[next] = previous; suffix[next] = first; lengths[next] = lengths[previous] + 1; next += 1; }
    at += length;
    previous = code;
    if (next >= 511 && bits < 12) bits = next >= 2047 ? 12 : next >= 1023 ? 11 : 10;
  }
  return out;
}

async function inflate(bytes, size) {
  const stream = new DecompressionStream("deflate"), writer = stream.writable.getWriter(), reader = stream.readable.getReader(), out = new Uint8Array(size);
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  let at = 0;
  try {
    for (let part; at < size && !(part = await reader.read()).done;) { out.set(part.value.subarray(0, size - at), at); at += part.value.length; }
  } catch (error) { if (at < size) throw error; }
  void reader.cancel().catch(() => {});
  return out;
}

function paint(data, width, samples, { spp, bits, photometric, palette, nodata, compression }, blockWidth, block, area, x0, y0) {
  const row = Math.ceil(blockWidth * spp * bits / 8), top = 2 ** bits - 1;
  const [red, green, blue] = palette ? [0, 1, 2].map(i => i * (palette.length / 3)) : [];
  const ycc = photometric === 6 && compression !== 7;
  if (ycc) unsupported("kolory");
  for (let y = area.top; y < area.bottom; y += 1) {
    let to = ((block.y + y - y0) * width + block.x + area.left - x0) * 4;
    for (let x = area.left; x < area.right; x += 1, to += 4) {
      let r, g, b, a = 255;
      if (bits === 8 && spp >= 3) {
        const from = y * row + x * spp;
        r = samples[from]; g = samples[from + 1]; b = samples[from + 2];
        if (spp >= 4) a = samples[from + 3];
        else if (nodata !== null && r === nodata && g === nodata && b === nodata) a = 0;
      } else {
        const bit = x * spp * bits, raw = samples[y * row + (bit >> 3)], value = bits === 8 ? raw : raw >> 8 - bits - (bit & 7) & top;
        if (spp === 2) a = samples[y * row + x * 2 + 1];
        else if (nodata !== null && value === nodata) a = 0;
        if (photometric === 3 && palette) { r = palette[red + value] >> 8; g = palette[green + value] >> 8; b = palette[blue + value] >> 8; }
        else r = g = b = Math.round((photometric === 0 ? top - value : value) * 255 / top);
      }
      data[to] = r; data[to + 1] = g; data[to + 2] = b; data[to + 3] = a;
    }
  }
}

// Część plików ma czwarty kanał wypełniony zerami, choć kolory są zapisane. To nie jest przezroczystość.
function clean(data) {
  let colored = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) return;
    colored ||= Boolean(data[i] || data[i + 1] || data[i + 2]) && !(data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255);
  }
  if (colored) for (let i = 3; i < data.length; i += 4) data[i] = 255;
}
