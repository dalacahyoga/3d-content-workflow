import fs from 'node:fs';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import path from 'node:path';
import { ASSEMBLY } from '../config.mjs';
import { ROOT } from './util.mjs';

let fontReady = false;
function ensureFont() {
  if (fontReady) return;
  for (const [family, rel] of Object.entries(ASSEMBLY.fonts)) {
    const file = path.isAbsolute(rel) ? rel : path.join(ROOT, rel);
    if (!fs.existsSync(file)) throw new Error(`Font tidak ditemukan: ${file} (atur ASSEMBLY.fonts di config.mjs)`);
    GlobalFonts.registerFromPath(file, family);
  }
  fontReady = true;
}

const applyCase = (t, c) => (c === 'upper' ? t.toUpperCase() : c === 'lower' ? t.toLowerCase() : t);

/** Alignment karakter ElevenLabs → daftar kata {raw, start, end}. */
export function wordsFromAlignment(al) {
  const words = [];
  let cur = null;
  al.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push(cur);
      cur = null;
      return;
    }
    if (!cur) cur = { raw: '', start: al.character_start_times_seconds[i], end: 0 };
    cur.raw += ch;
    cur.end = al.character_end_times_seconds[i];
  });
  if (cur) words.push(cur);
  return words;
}

export const normWord = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Cocokkan kata secara toleran: abaikan tanda baca, huruf berulang ("grrok" = "grok"), dan akhiran ("flush" ≈ "flushnya"). */
export function matchWord(token, wanted) {
  const squash = (w) => normWord(w).replace(/(.)\1+/g, '$1');
  const a = squash(token);
  const b = squash(wanted);
  if (!a || !b) return false;
  if (a === b) return true;
  return b.length >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3;
}

function displayWord(raw) {
  return raw.replace(/["“”]/g, '').replace(/[.,…]+$/u, '').replace(/^…+/u, '');
}

/** Kelompokkan kata jadi potongan subtitle pendek (gaya Shorts). Waktu relatif ke segmen. */
export function chunkWords(words, segEnd) {
  const { maxWords, maxChars } = ASSEMBLY.subtitle;
  const chunks = [];
  let cur = [];
  const flush = () => {
    if (cur.length) chunks.push(cur);
    cur = [];
  };
  for (const w of words) {
    const text = displayWord(w.raw);
    if (!text) continue;
    const len = cur.reduce((a, x) => a + x.text.length + 1, 0) + text.length;
    if (cur.length && (cur.length >= maxWords || len > maxChars)) flush();
    cur.push({ ...w, text });
    if (/[.,!?…]["”]?$/u.test(w.raw)) flush();
  }
  flush();
  return chunks.map((c, i) => ({
    text: applyCase(c.map((w) => w.text).join(' '), ASSEMBLY.subtitle.case),
    start: c[0].start,
    end: Math.min(i + 1 < chunks.length ? chunks[i + 1][0].start : c.at(-1).end + 0.4, segEnd),
  }));
}

/** Stiker: kotak membulat berwarna + teks, sedikit miring, `scale` untuk animasi pop (pusat stiker). */
function drawBox(ctx, text, style, scale) {
  const { width: W, height: H } = ASSEMBLY;
  const b = style.box;
  let size = style.fontSize;
  do {
    ctx.font = `${size}px ${style.font}`;
    if (ctx.measureText(text).width + 2 * b.padX <= W * 0.86) break;
    size -= 2;
  } while (size > 28);
  const pw = ctx.measureText(text).width + 2 * b.padX;
  const ph = b.height * (size / style.fontSize);
  ctx.save();
  ctx.translate(W / 2, H * style.y);
  ctx.rotate(b.rotate ?? 0);
  ctx.scale(scale, scale);
  if (style.shadow) {
    ctx.shadowColor = style.shadow.color;
    ctx.shadowBlur = style.shadow.blur;
    ctx.shadowOffsetY = style.shadow.offsetY ?? 0;
  }
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.roundRect(-pw / 2, -ph / 2, pw, ph, b.radius * (size / style.fontSize));
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = style.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, size * 0.06); // Poppins: pusat optik sedikit di atas garis tengah
  ctx.restore();
}

/** Render teks ke PNG transparan seukuran frame. `scale` hanya untuk gaya kotak (animasi pop). */
export async function renderTextPng(dest, rawText, style, scale = 1) {
  ensureFont();
  const text = applyCase(rawText, style.case);
  const { width: W, height: H } = ASSEMBLY;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (style.box) {
    drawBox(ctx, text, style, scale);
    fs.writeFileSync(dest, await canvas.encode('png'));
    return;
  }
  let size = style.fontSize;
  const maxW = W * 0.88;
  do {
    ctx.font = `${size}px ${style.font}`;
    if (ctx.measureText(text).width <= maxW) break;
    size -= 4;
  } while (size > 28);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // animasi pop: skala di sekitar titik tengah teks
  if (scale !== 1) {
    ctx.translate(W / 2, H * style.y);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -H * style.y);
  }
  if (style.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.round(size * (style.strokeWidth ?? 0.18));
    ctx.strokeStyle = style.stroke;
    ctx.strokeText(text, W / 2, H * style.y);
  }
  if (style.shadow) {
    ctx.shadowColor = style.shadow.color;
    ctx.shadowBlur = style.shadow.blur;
    ctx.shadowOffsetY = style.shadow.offsetY ?? 0;
  }
  ctx.fillStyle = style.color;
  ctx.fillText(text, W / 2, H * style.y);
  fs.writeFileSync(dest, await canvas.encode('png'));
}

const srtTime = (t) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

export function toSrt(items) {
  return items.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n');
}
