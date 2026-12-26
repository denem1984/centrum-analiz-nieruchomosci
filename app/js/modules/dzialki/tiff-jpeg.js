// Podstawowy JPEG z wnętrza pliku TIFF. Przeglądarka nie odczyta go sama, bo czwarty kanał (przezroczystość) bierze za kolor drukarski.
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const COS = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * (i >> 3) + 1) * (i & 7) * Math.PI / 16) * ((i & 7) ? 0.5 : Math.SQRT1_2 / 2));
const failed = () => { throw new Error("Uszkodzony rysunek."); };

function huffman(bytes, at) {
  const table = new Uint16Array(65536);
  let code = 0, symbol = at + 16;
  for (let length = 1; length <= 16; length += 1) {
    for (let i = bytes[at + length - 1]; i > 0; i -= 1, code += 1) table.fill(length << 8 | bytes[symbol++], code << 16 - length, code + 1 << 16 - length);
    code <<= 1;
  }
  return { table, end: symbol };
}

// Zwraca pozycję danych obrazu albo koniec pliku. Tablice wspólne dla całego pliku TIFF są wczytywane tak samo.
function readHeaders(bytes, state) {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) failed();
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0xd9) return at;
    const end = at + 2 + (bytes[at + 2] << 8 | bytes[at + 3]);
    let i = at + 4;
    if (marker === 0xdb) while (i < end) {
      const wide = bytes[i] >> 4, id = bytes[i++] & 15, table = new Uint16Array(64);
      for (let k = 0; k < 64; k += 1) { table[ZIGZAG[k]] = wide ? bytes[i] << 8 | bytes[i + 1] : bytes[i]; i += wide ? 2 : 1; }
      state.quant[id] = table;
    } else if (marker === 0xc4) while (i < end) {
      const id = bytes[i], { table, end: after } = huffman(bytes, i + 1);
      state.huff[id] = table;
      i = after;
    } else if (marker === 0xc0 || marker === 0xc1) {
      if (bytes[i] !== 8) failed();
      state.height = bytes[i + 1] << 8 | bytes[i + 2]; state.width = bytes[i + 3] << 8 | bytes[i + 4];
      state.components = Array.from({ length: bytes[i + 5] }, (_, k) => ({ id: bytes[i + 6 + k * 3], h: bytes[i + 7 + k * 3] >> 4, v: bytes[i + 7 + k * 3] & 15, quant: bytes[i + 8 + k * 3], last: 0 }));
    } else if (marker > 0xc1 && marker < 0xd0 && marker !== 0xc8 && marker !== 0xcc) failed();
    else if (marker === 0xdd) state.restart = bytes[i] << 8 | bytes[i + 1];
    else if (marker === 0xee && bytes[i] === 65 && bytes[i + 1] === 100) state.adobe = bytes[i + 11];
    else if (marker === 0xda) {
      for (let k = 0; k < bytes[i]; k += 1) {
        const component = state.components?.find(item => item.id === bytes[i + 1 + k * 2]) ?? failed();
        component.dc = bytes[i + 2 + k * 2] >> 4; component.ac = 16 | bytes[i + 2 + k * 2] & 15;
      }
      if (bytes[i] !== state.components.length) failed();
      return end;
    }
    at = end;
  }
  return at;
}

const temp = new Float32Array(64);
function inverse(block, out, at, stride) {
  for (let v = 0; v < 8; v += 1) for (let x = 0; x < 8; x += 1) {
    let sum = 0;
    for (let u = 0; u < 8; u += 1) { const value = block[v * 8 + u]; if (value) sum += value * COS[x * 8 + u]; }
    temp[v * 8 + x] = sum;
  }
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) {
    let sum = 128.5;
    for (let v = 0; v < 8; v += 1) sum += temp[v * 8 + x] * COS[y * 8 + v];
    out[at + y * stride + x] = sum < 0 ? 0 : sum > 255 ? 255 : sum;
  }
}

// Wynik ma układ całego bloku TIFF, ale wypełniona jest tylko część „area”, bo reszta nie trafi do rysunku.
export function decodeJpeg(bytes, tables, area, { width, rows, components: spp, ycc }) {
  const state = { quant: [], huff: [], restart: 0 };
  if (tables?.length > 4) readHeaders(tables, state);
  let at = readHeaders(bytes, state);
  const { components } = state;
  if (components?.length !== spp) failed();
  const hMax = Math.max(...components.map(({ h }) => h)), vMax = Math.max(...components.map(({ v }) => v));
  const across = Math.ceil(state.width / (8 * hMax)), down = Math.ceil(state.height / (8 * vMax));
  // Pamięć obejmuje tylko kolumny potrzebne w wycinku.
  const firstMcu = Math.floor(area.left / (8 * hMax)), lastMcu = Math.min(across, Math.ceil(area.right / (8 * hMax)));
  for (const component of components) {
    component.stride = Math.max(0, lastMcu - firstMcu) * component.h * 8;
    component.data = new Uint8Array(component.stride * down * component.v * 8);
    if (!state.quant[component.quant] || !state.huff[component.dc] || !state.huff[component.ac]) failed();
  }
  let buffer = 0, held = 0;
  const fill = () => {
    while (held <= 16) {
      let byte = at < bytes.length ? bytes[at] : 0;
      if (byte === 0xff) { if (bytes[at + 1] === 0) at += 2; else byte = 0; } else at += 1;
      buffer = buffer << 8 | byte;
      held += 8;
    }
  };
  const symbol = table => { fill(); const found = table[buffer >> held - 16 & 65535]; if (!found) failed(); held -= found >> 8; return found & 255; };
  const number = size => { if (!size) return 0; fill(); held -= size; const value = buffer >> held & (1 << size) - 1; return value < 1 << size - 1 ? value - (1 << size) + 1 : value; };
  const block = new Int32Array(64);
  for (let my = 0, count = 0; my < down && my * 8 * vMax < area.bottom; my += 1) for (let mx = 0; mx < across; mx += 1, count += 1) {
    if (state.restart && count && count % state.restart === 0) {
      held = 0;
      while (at < bytes.length - 1 && !(bytes[at] === 0xff && bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7)) at += 1;
      at += 2;
      for (const component of components) component.last = 0;
    }
    const needed = mx >= firstMcu && mx < lastMcu && (my + 1) * 8 * vMax > area.top;
    for (const component of components) {
      const quant = state.quant[component.quant], dc = state.huff[component.dc], ac = state.huff[component.ac];
      for (let by = 0; by < component.v; by += 1) for (let bx = 0; bx < component.h; bx += 1) {
        component.last += number(symbol(dc));
        let plain = true;
        if (needed) { block.fill(0); block[0] = component.last * quant[0]; }
        for (let k = 1; k < 64; k += 1) {
          const code = symbol(ac), size = code & 15;
          if (!size) { if (code >> 4 < 15) break; k += 15; continue; }
          k += code >> 4;
          if (k > 63) failed();
          const value = number(size);
          if (needed) { block[ZIGZAG[k]] = value * quant[ZIGZAG[k]]; plain = false; }
        }
        if (!needed) continue;
        const start = (my * component.v + by) * 8 * component.stride + ((mx - firstMcu) * component.h + bx) * 8;
        if (plain) { const value = Math.max(0, Math.min(255, block[0] / 8 + 128.5)); for (let y = 0; y < 8; y += 1) component.data.fill(value, start + y * component.stride, start + y * component.stride + 8); }
        else inverse(block, component.data, start, component.stride);
      }
    }
  }
  const out = new Uint8Array(width * rows * spp), shift = firstMcu * 8 * hMax, limit = value => value < 0 ? 0 : value > 255 ? 255 : value;
  const right = Math.min(area.right, state.width), bottom = Math.min(area.bottom, state.height, rows);
  const convert = ycc || spp === 3 && state.adobe === 1;
  for (let y = area.top; y < bottom; y += 1) for (let x = area.left; x < right; x += 1) {
    const to = (y * width + x) * spp;
    for (let c = 0; c < spp; c += 1) { const { data, stride, h, v } = components[c]; out[to + c] = data[Math.floor(y * v / vMax) * stride + Math.floor((x - shift) * h / hMax)]; }
    if (!convert) continue;
    const luma = out[to], cb = out[to + 1] - 128, cr = out[to + 2] - 128;
    out[to] = limit(luma + 1.402 * cr); out[to + 1] = limit(luma - 0.344136 * cb - 0.714136 * cr); out[to + 2] = limit(luma + 1.772 * cb);
  }
  return out;
}
