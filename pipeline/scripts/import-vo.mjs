// Import SATU file narasi utuh (misalnya download dari web ElevenLabs) → dipotong per segmen + timing kata.
// Karena narasi dibuat sekali jalan, suara & emosinya konsisten dari awal sampai akhir.
//
// Contoh: npm run import-vo -- --file ../videos/01-contoh/vo/narator.mp3 --name eleven-web:narator
//   --max-pause 0.6   jeda di dalam kalimat yang lebih panjang dari ini dipangkas jadi --keep-pause (default 0.35s)
//   --script          cetak teks narasi utuh untuk di-copy ke web TTS, lalu keluar
//   --segments s3,s5  TIMPA segmen tertentu saja: file berisi teks segmen itu saja (berurutan); segmen lain tidak disentuh
//
// Timing kata: ElevenLabs Forced Alignment (butuh ELEVENLABS_API_KEY, akun gratis cukup; memotong kuota kredit yang
// sama dengan TTS web). Kalau ditolak (kuota habis/401/4xx) atau koneksi gagal → otomatis alignment LOKAL whisper.cpp
// (lib/alignLocal.mjs, offline). --lokal = langsung lokal tanpa ElevenLabs.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { alignLocal } from '../lib/alignLocal.mjs';
import { elevenFetch, elevenKeys } from '../lib/eleven.mjs';
import { normWord } from '../lib/text.mjs';
import { loadEnv, loadStoryboard, logUsage, outDir, probeDuration, run, wib, writeJson } from '../lib/util.mjs';

loadEnv();
const { values: o } = parseArgs({
  options: {
    video: { type: 'string', default: '01-contoh' },
    file: { type: 'string' },
    name: { type: 'string', default: 'import' },
    'max-pause': { type: 'string', default: '0.6' },
    'keep-pause': { type: 'string', default: '0.35' },
    script: { type: 'boolean', default: false },
    segments: { type: 'string' },
    lokal: { type: 'boolean', default: false },
  },
});

const id = o.video;
const sb = loadStoryboard(id);
// --segments: hanya segmen terpilih (urutan storyboard) yang dialign & ditulis ulang
const sel = o.segments ? o.segments.split(',').map((s) => s.trim()).filter(Boolean) : null;
const unknown = (sel ?? []).filter((s) => !sb.segments.some((x) => x.id === s));
if (unknown.length) throw new Error(`Segmen tidak ada di storyboard: ${unknown.join(', ')}`);
const segs = sel ? sb.segments.filter((s) => sel.includes(s.id)) : sb.segments;
const fullText = segs.map((s) => s.text).join(' ');
if (o.script) {
  console.log(fullText);
  process.exit(0);
}
if (!o.file || !fs.existsSync(o.file)) throw new Error('Isi --file dengan path audio narasi utuh (mp3/wav).');

const r3 = (n) => Math.round(n * 1000) / 1000;
const maxPause = parseFloat(o['max-pause']);
const keepPause = parseFloat(o['keep-pause']);
const total = await probeDuration(o.file);

// ---- 1. Timing kata untuk narasi utuh ---------------------------------------------
// ElevenLabs Forced Alignment: akurat, bisa dengan akun gratis.
const tokens = fullText.split(/\s+/).filter((t) => normWord(t));
let words;
if (o.lokal || !elevenKeys().length) {
  console.log(`Alignment lokal whisper.cpp untuk ${total.toFixed(1)} detik audio…`);
  words = alignLocal(o.file, tokens, fullText, total);
} else {
  console.log(`Forced alignment ElevenLabs untuk ${total.toFixed(1)} detik audio…`);
  try {
    words = await forcedAlignment(o.file, fullText, tokens);
  } catch (e) {
    const kuota = /quota|401|402|403/.test(String(e.message));
    console.log(`⚠ ${kuota ? 'Kuota/akses ElevenLabs ditolak' : 'Forced alignment ElevenLabs gagal'} (${String(e.message).slice(0, 160)})`);
    console.log('→ pakai alignment lokal whisper.cpp (offline)…');
    words = alignLocal(o.file, tokens, fullText, total);
  }
}

async function forcedAlignment(file, text, toks) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  form.append('text', text);
  // Koneksi putus di tengah upload (EPIPE/ECONNRESET, "fetch failed") atau server sibuk (429/5xx): coba lagi, maks 5x.
  let res;
  for (let n = 1; ; n++) {
    let why;
    try {
      res = await elevenFetch('https://api.elevenlabs.io/v1/forced-alignment', { method: 'POST', body: form, signal: AbortSignal.timeout(240_000) });
      if (res.ok) break;
      if (res.status !== 429 && res.status < 500) throw new Error(`Forced alignment ${res.status}: ${await res.text()}`);
      why = `HTTP ${res.status}`;
    } catch (e) {
      if (String(e.message).startsWith('Forced alignment ')) throw e;
      why = `${e.message}${e.cause?.code ? ` (${e.cause.code})` : ''}`;
    }
    if (n >= 5) throw new Error(`Forced alignment gagal setelah ${n}x percobaan: ${why}. Cek koneksi internet lalu upload/import ulang.`);
    const wait = [5, 15, 30, 60][n - 1];
    console.log(`⚠ Forced alignment gagal (${why}), coba lagi dalam ${wait} dtk… (${n}/5)`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  const fa = (await res.json()).words.filter((w) => normWord(w.text));
  if (fa.length !== toks.length) throw new Error(`Forced alignment: ${fa.length} kata vs ${toks.length} token teks`);
  return toks.map((raw, n) => ({ raw, start: fa[n].start, end: fa[n].end }));
}

// Koreksi: kata pendek ("klik!") kadang diletakkan alignment seluruhnya DI DALAM jeda.
// Kalau sebagian besar kata jatuh di jeda, geser kata ke akhir jeda (saat bunyi benar-benar mulai).
const silLog = spawnSync('ffmpeg', ['-hide_banner', '-i', o.file, '-af', 'silencedetect=n=-35dB:d=0.15', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const silStarts = [...silLog.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
const silEnds = [...silLog.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
let snapped = 0;
words.forEach((w, i) => {
  for (let n = 0; n < silEnds.length; n++) {
    const ss = silStarts[n];
    const se = silEnds[n];
    const inside = Math.max(0, Math.min(w.end, se) - Math.max(w.start, ss));
    if (inside > 0.5 * (w.end - w.start) && se > w.start + 0.05) {
      const dur = Math.max(0.12, w.end - w.start);
      w.start = se;
      w.end = Math.min(se + dur, words[i + 1]?.start > se ? words[i + 1].start : se + dur);
      if (i && words[i - 1].end > ss) words[i - 1].end = Math.max(words[i - 1].start + 0.05, ss);
      snapped++;
      break;
    }
  }
});
if (snapped) console.log(`Koreksi ${snapped} kata yang tercatat di dalam jeda.`);

// ---- 2. Bagi kata ke segmen (urutan & jumlah token sama dengan teks storyboard) -------
const segWords = [];
let k = 0;
for (const seg of segs) {
  const n = seg.text.split(/\s+/).filter((t) => normWord(t)).length;
  segWords.push(words.slice(k, k + n));
  k += n;
}
if (k !== words.length || segWords.some((w) => !w.length)) {
  throw new Error(`Jumlah kata audio (${words.length}) tidak cocok dengan storyboard (${k}). Pastikan teks yang dibacakan sama persis (pakai --script).`);
}

// Titik potong: di tengah jeda antar segmen.
const cuts = [0];
for (let i = 1; i < segWords.length; i++) cuts.push((segWords[i - 1].at(-1).end + segWords[i][0].start) / 2);
cuts.push(total);

// ---- 3. Potong per segmen + pangkas jeda panjang di dalam kalimat ---------------------
const dir = outDir(id, 'audio');
const backup = outDir(id, `audio-backup-${wib().replace(/:/g, '-')}`);
for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(backup, f));

let trimmedTotal = 0;
for (const [i, seg] of segs.entries()) {
  const t0 = cuts[i];
  const t1 = cuts[i + 1];
  // kata relatif awal potongan
  const ws = segWords[i].map((w) => ({ ...w, start: w.start - t0, end: w.end - t0 }));
  // interval yang dipertahankan: buang bagian tengah jeda antar-kata yang > maxPause
  const keep = [];
  let cursor = 0;
  let removed = 0;
  for (let j = 1; j < ws.length; j++) {
    const gap = ws[j].start - ws[j - 1].end;
    if (gap > maxPause) {
      const cutFrom = ws[j - 1].end + keepPause / 2;
      const cutTo = ws[j].start - keepPause / 2;
      keep.push([cursor, cutFrom]);
      cursor = cutTo;
      const delta = cutTo - cutFrom;
      for (let m = j; m < ws.length; m++) {
        ws[m].start -= delta;
        ws[m].end -= delta;
      }
      removed += delta;
    }
  }
  keep.push([cursor, t1 - t0]);
  trimmedTotal += removed;

  const filter = keep.map(([a, b], n) => `[0:a]atrim=${r3(a)}:${r3(b)},asetpts=PTS-STARTPTS[p${n}]`).join(';') +
    ';' + keep.map((_, n) => `[p${n}]`).join('') + `concat=n=${keep.length}:v=0:a=1,asetnsamples=n=1152:p=0[out]`;
  // asetnsamples: kemas ulang frame hasil atrim/concat ke buffer baru. Tanpa ini ffmpeg ≥8 kadang gagal di libmp3lame
  // ("inadequate AVFrame plane padding", exit -22) pada segmen tertentu.
  await run('ffmpeg', ['-y', '-ss', String(r3(t0)), '-to', String(r3(t1)), '-i', o.file, '-filter_complex', filter, '-map', '[out]', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '160k', path.join(dir, `${seg.id}.mp3`)]);

  // alignment per karakter untuk teks segmen
  const out = { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
  ws.forEach((w, j) => {
    const chars = [...w.raw];
    const step = (w.end - w.start) / chars.length;
    chars.forEach((c, n) => {
      out.characters.push(c);
      out.character_start_times_seconds.push(r3(w.start + n * step));
      out.character_end_times_seconds.push(r3(w.start + (n + 1) * step));
    });
    if (j < ws.length - 1) {
      out.characters.push(' ');
      out.character_start_times_seconds.push(r3(w.end));
      out.character_end_times_seconds.push(r3(w.end));
    }
  });
  writeJson(path.join(dir, `${seg.id}.json`), { voiceId: o.name, text: seg.text, alignment: out, source: path.basename(o.file) });
  logUsage(id, { type: 'tts', provider: 'import', name: o.name, segment: seg.id, characters: seg.text.length });
  console.log(`✓ ${seg.id} ${(t1 - t0 - removed).toFixed(2)}s${removed > 0.01 ? ` (jeda dipangkas ${removed.toFixed(2)}s)` : ''}`);
}
console.log(`\nSelesai. Jeda dipangkas total ${trimmedTotal.toFixed(2)}s. Backup audio lama: ${backup}`);
console.log('Lanjut: npm run motion && npm run assemble');
