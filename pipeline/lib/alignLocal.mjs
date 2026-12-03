// Timing kata LOKAL (offline, tanpa kuota): whisper.cpp mentranskrip narasi dengan waktu per kata, lalu hasilnya
// dicocokkan ke token naskah (Needleman–Wunsch dengan kemiripan huruf). Token yang tidak cocok (mis. naskah "dua
// puluh empat" vs transkrip "24") diberi waktu dengan membagi celah di antara tetangga yang cocok sesuai panjang kata.
// Dipakai import-vo sebagai cadangan saat Forced Alignment ElevenLabs gagal (kuota habis), atau dengan --lokal.
//
// Butuh: `brew install whisper-cpp` (perintah whisper-cli) + model ggml di pipeline/models/ggml-small.bin
// (atau env WHISPER_MODEL). Model: https://huggingface.co/ggerganov/whisper.cpp (ggml-small.bin, multibahasa).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normWord } from './text.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WHISPER_MODEL = process.env.WHISPER_MODEL || path.join(HERE, '..', 'models', 'ggml-small.bin');

function bin() {
  for (const b of ['whisper-cli', 'whisper-cpp']) {
    if (spawnSync('which', [b]).status === 0) return b;
  }
  throw new Error('whisper.cpp belum terpasang: jalankan `brew install whisper-cpp`.');
}

/** jarak Levenshtein */
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}
const mirip = (a, b) => (a === b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length, 1));

/** angka → kata Indonesia (0–9999), supaya "24" dari whisper cocok dengan naskah "dua puluh empat" */
const SATUAN = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];
export function terbilang(n) {
  if (n < 10) return SATUAN[n];
  if (n === 10) return 'sepuluh';
  if (n === 11) return 'sebelas';
  if (n < 20) return `${SATUAN[n - 10]} belas`;
  if (n < 100) return `${SATUAN[Math.floor(n / 10)]} puluh${n % 10 ? ` ${SATUAN[n % 10]}` : ''}`;
  if (n < 1000) return `${n < 200 ? 'seratus' : `${SATUAN[Math.floor(n / 100)]} ratus`}${n % 100 ? ` ${terbilang(n % 100)}` : ''}`;
  if (n < 10000) return `${n < 2000 ? 'seribu' : `${SATUAN[Math.floor(n / 1000)]} ribu`}${n % 1000 ? ` ${terbilang(n % 1000)}` : ''}`;
  return String(n);
}

/** transkrip whisper.cpp → [{w, start, end}] (detik), satu entri per kata */
export function transkrip(file, prompt) {
  if (!fs.existsSync(WHISPER_MODEL)) throw new Error(`Model whisper tidak ada: ${WHISPER_MODEL} (unduh ggml-small.bin, lihat lib/alignLocal.mjs).`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'align-'));
  const wav = path.join(tmp, 'a.wav');
  let r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-ar', '16000', '-ac', '1', wav]);
  if (r.status !== 0) throw new Error(`ffmpeg gagal: ${r.stderr}`);
  const out = path.join(tmp, 'hasil');
  // JANGAN beri --prompt naskah: whisper jadi melewatkan kata di awal audio;
  // ejaan yang beda ditangani pencocokan kemiripan di bawah. Waktu kata dari DTW token (--dtw <ukuran model>, butuh
  // flash attention mati -nfa): jauh lebih presisi daripada offset segmen biasa.
  void prompt;
  const preset = (path.basename(WHISPER_MODEL).match(/ggml-([a-z0-9.-]+?)(?:-q\d.*)?\.bin$/) ?? [])[1];
  const args = ['-m', WHISPER_MODEL, '-l', 'id', '-f', wav, '-ojf', '-of', out, '-np'];
  if (preset) args.push('-nfa', '--dtw', preset);
  r = spawnSync(bin(), args, { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`whisper.cpp gagal: ${r.stderr}`);
  const j = JSON.parse(fs.readFileSync(`${out}.json`, 'utf8'));
  fs.rmSync(tmp, { recursive: true, force: true });
  // token → kata: token yang diawali spasi memulai kata baru; token khusus [_..._] dilewati
  const kata = [];
  for (const s of j.transcription ?? []) {
    for (const tk of s.tokens ?? []) {
      if (/^\[_/.test(tk.text.trim()) || !tk.text) continue; // token khusus: [_BEG_], [_TT_150] (penanda waktu), …
      const t = tk.t_dtw >= 0 ? tk.t_dtw / 100 : tk.offsets.from / 1000;
      if (/^\s/.test(tk.text) || !kata.length) kata.push({ raw: tk.text.trim(), start: t, end: t });
      else kata[kata.length - 1].raw += tk.text;
      kata[kata.length - 1].end = Math.max(kata[kata.length - 1].end, tk.t_dtw >= 0 ? tk.t_dtw / 100 : tk.offsets.to / 1000);
    }
  }
  // akhir kata = awal kata berikutnya (dibatasi 0,8 dtk supaya jeda panjang tidak ikut jadi bagian kata)
  for (let i = 0; i < kata.length; i++) {
    const next = kata[i + 1]?.start;
    kata[i].end = next !== undefined ? Math.min(next, Math.max(kata[i].end + 0.12, kata[i].start + 0.15), kata[i].start + 0.8) : kata[i].start + 0.5;
  }
  // angka dipecah jadi kata terbilang; waktunya dibagi menurut panjang kata
  const hasil = [];
  for (const k of kata) {
    const angka = k.raw.replace(/[^\d]/g, '');
    if (angka && /^\D*\d+\D*$/.test(k.raw) && +angka < 10000) {
      const ws = terbilang(+angka).split(' ');
      const L = ws.reduce((a, w) => a + w.length, 0);
      let t = k.start;
      for (const w of ws) {
        const d = ((k.end - k.start) * w.length) / L;
        hasil.push({ w, start: t, end: t + d });
        t += d;
      }
    } else hasil.push({ w: normWord(k.raw), start: k.start, end: k.end });
  }
  return hasil.filter((k) => k.w);
}

/** interval hening di audio [{start, end}] (detik) */
function cariHening(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.07', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = [];
  let mulai = null;
  for (const l of (r.stderr ?? '').split('\n')) {
    const a = l.match(/silence_start: ([\d.]+)/);
    const b = l.match(/silence_end: ([\d.]+)/);
    if (a) mulai = parseFloat(a[1]);
    if (b && mulai !== null) out.push({ start: mulai, end: parseFloat(b[1]) }), (mulai = null);
  }
  return out;
}

/**
 * Timing tiap token naskah: [{raw, start, end}] dengan panjang = toks (format sama dengan forcedAlignment ElevenLabs).
 * @param file audio narasi; @param toks token naskah (mentah); @param fullText naskah utuh (prompt whisper)
 */
export function alignLocal(file, toks, fullText, total) {
  const W = transkrip(file, fullText);
  if (!W.length) throw new Error('Whisper tidak mendengar kata apa pun di audio.');
  const T = toks.map(normWord);
  const n = T.length;
  const m = W.length;
  // Needleman–Wunsch: cocok = kemiripan (−0.6 kalau sangat beda), celah = −0.4
  const GAP = -0.4;
  const S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const P = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 0 diag, 1 atas (token tanpa pasangan), 2 kiri
  for (let i = 1; i <= n; i++) (S[i][0] = i * GAP), (P[i][0] = 1);
  for (let j = 1; j <= m; j++) (S[0][j] = j * GAP), (P[0][j] = 2);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const k = mirip(T[i - 1], W[j - 1].w);
      const d = S[i - 1][j - 1] + (k >= 0.5 ? k : -0.6);
      const u = S[i - 1][j] + GAP;
      const l = S[i][j - 1] + GAP;
      if (d >= u && d >= l) (S[i][j] = d), (P[i][j] = 0);
      else if (u >= l) (S[i][j] = u), (P[i][j] = 1);
      else (S[i][j] = l), (P[i][j] = 2);
    }
  }
  const pas = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 || j > 0; ) {
    if (i > 0 && j > 0 && P[i][j] === 0) {
      if (mirip(T[i - 1], W[j - 1].w) >= 0.5) pas[i - 1] = W[j - 1];
      i--, j--;
    } else if (i > 0 && (j === 0 || P[i][j] === 1)) i--;
    else j--;
  }
  const cocok = pas.filter(Boolean).length;
  if (cocok < n * 0.6) throw new Error(`Alignment lokal: hanya ${cocok}/${n} kata naskah terdengar di audio. Pastikan audio membacakan naskah yang sama.`);
  // isi token tanpa pasangan: bagi celah antar tetangga yang cocok sesuai panjang kata
  const out = toks.map((raw, i) => ({ raw, start: pas[i]?.start ?? null, end: pas[i]?.end ?? null }));
  for (let i = 0; i < n; ) {
    if (out[i].start !== null) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && out[j].start === null) j++;
    const a = i > 0 ? out[i - 1].end : 0;
    const b = j < n ? out[j].start : (total ?? W[m - 1].end);
    const L = T.slice(i, j).reduce((s, w) => s + w.length, 0) || 1;
    let t = a;
    for (let k = i; k < j; k++) {
      const d = (Math.max(0.05, b - a) * T[k].length) / L;
      out[k].start = t;
      out[k].end = t + d;
      t += d;
    }
    i = j;
  }
  // batas kata ditempel ke jeda hening sebenarnya (ffmpeg silencedetect): titik potong segmen & pemangkasan jeda di
  // import-vo memakai celah antarkata, jadi celah harus tepat di hening (waktu whisper bisa meleset ±0,2–0,5 dtk).
  // Celah tanpa hening di dekatnya dirapatkan (tanpa jeda semu) supaya pemangkasan tidak memotong suara.
  const hening = cariHening(file);
  // Awal kata dari whisper lebih andal daripada akhirnya (akhir DTW sering memanjang menutupi jeda), jadi jeda dipilih
  // menurut AWAL kedua kata: dimulai setelah awal kata ke-i dan berakhir dekat awal kata ke-i+1. Tanpa syarat ini jeda
  // "malam | Makanya" pernah tertempel ke "jam | malam" → potongan segmen memenggal kata.
  for (let i = 0; i < n - 1; i++) {
    const a0 = out[i].start;
    const b0 = out[i + 1].start;
    const h = hening
      .filter((x) => x.start > a0 + 0.12 && x.end < b0 + 0.2 && x.end > b0 - 0.45)
      .sort((p, q) => Math.abs(p.end - b0) - Math.abs(q.end - b0))[0];
    if (h) {
      // sisakan ekor & awal kata yang lembut (di bawah ambang hening) supaya tidak terpotong
      out[i].end = Math.max(out[i].start + 0.05, Math.min(h.start + 0.05, h.end));
      out[i + 1].start = Math.max(out[i].end, Math.min(out[i + 1].end - 0.03, h.end - 0.1));
    } else if (out[i + 1].start - out[i].end > 0.08) {
      out[i].end = out[i + 1].start = (out[i].end + out[i + 1].start) / 2;
    }
  }
  if (hening.length && hening[0].start <= 0.02 && out[0].start < hening[0].end) out[0].start = Math.min(hening[0].end, out[0].end - 0.05);
  // monoton & tidak tumpang tindih
  for (let i = 1; i < n; i++) {
    if (out[i].start < out[i - 1].end) out[i].start = out[i - 1].end;
    if (out[i].end < out[i].start + 0.03) out[i].end = out[i].start + 0.03;
  }
  console.log(`Alignment lokal (whisper.cpp): ${cocok}/${n} kata cocok langsung, ${n - cocok} diinterpolasi.`);
  return out;
}
