// Cover video (1080×1920): frame adegan + teks pertanyaan kapital di sepertiga bawah, baris awal putih,
// baris terakhir memakai warna label overlay video (ASSEMBLY.overlay.color). Untuk diupload manual sebagai cover di IG/TikTok/FB.
// Contoh: npm run cover -- --video 01-contoh   |   npm run cover -- --all
// Pengaturan per video (opsional): videos/<id>/cover.json
//   { "shot": "09", "lines": ["KENAPA LANGIT", "BIRU?"], "at": 2.5 }
//   shot  = still output/stills/<shot>.png (default: shot pertama)
//   lines = teks per baris (default: judul script tanpa emoji, dipecah 2 baris)
//   at    = (opsional) ambil frame dari klip shot di detik ini, bukan dari still
// Hasil: videos/<id>/output/cover.jpg
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { ASSEMBLY } from '../config.mjs';
import { ROOT, clipPath, outDir, readJson, run, videoDir } from '../lib/util.mjs';

// --soft = gagal tidak menggagalkan proses (dipakai di akhir job render)
const { values: o } = parseArgs({ options: { video: { type: 'string' }, all: { type: 'boolean' }, soft: { type: 'boolean' } } });
if (!o.video && !o.all) throw new Error('Isi --video <id> atau --all');

const W = 1080;
const H = 1920;
const STYLE = {
  color: '#ffffff', // baris awal putih
  accent: ASSEMBLY.overlay?.color ?? '#FFFFFF', // warna baris terakhir
  stroke: '#1a1a1a',
  strokeWidth: 18,
  // ukuran huruf TETAP supaya semua cover seragam. Baris sedikit kepanjangan boleh mengecil sampai minSize; lebih panjang lagi
  // dipecah jadi baris baru (bukan dikecilkan). Patokan: teks 2 baris ±12–15 huruf.
  size: 108,
  minSize: 96,
  maxWidth: 960,
  // tengah baris TERAKHIR: sepertiga bawah, tetap di dalam potongan grid IG 3:4 (y 240–1680)
  // dan di atas angka tayangan grid TikTok (pojok bawah)
  bottom: 1540,
  lineHeight: 1.1,
};

GlobalFonts.registerFromPath(path.join(ROOT, 'assets/fonts/Poppins-Bold.ttf'), 'CoverBold');

/** Judul script → 2 baris seimbang, kapital, tanpa emoji. */
function autoLines(title) {
  const clean = title.replace(/[\p{Extended_Pictographic}️]/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const words = clean.split(' ');
  if (words.length < 3) return [clean];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const d = Math.abs(a.length - b.length);
    if (!best || d < best.d) best = { d, lines: [a, b] };
  }
  return best.lines;
}

async function sourceImage(id, cfg) {
  if (cfg.at != null) {
    const clip = clipPath(id, cfg.shot);
    if (!fs.existsSync(clip)) throw new Error(`Klip shot ${cfg.shot} belum ada: ${path.relative(ROOT, clip)}`);
    const tmp = path.join(outDir(id, 'work'), `cover-frame-${cfg.shot}.png`);
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(cfg.at), '-i', clip, '-frames:v', '1', tmp]);
    return tmp;
  }
  const still = path.join(videoDir(id), 'output', 'stills', `${cfg.shot}.png`);
  if (!fs.existsSync(still)) throw new Error(`Still shot ${cfg.shot} belum ada: ${path.relative(ROOT, still)} (jalankan npm run still)`);
  return still;
}

async function makeCover(id) {
  const dir = videoDir(id);
  const cfgFile = path.join(dir, 'cover.json');
  const cfg = fs.existsSync(cfgFile) ? readJson(cfgFile) : {};
  const sb = readJson(path.join(dir, 'storyboard.json'));
  cfg.shot = String(cfg.shot ?? sb.shots.find((s) => s.remotion)?.id ?? '01').padStart(2, '0');
  if (!cfg.lines?.length) {
    const script = readJson(path.join(dir, 'script.json'));
    cfg.lines = autoLines(script.youtube?.title || script.title || id);
  }

  const c = createCanvas(W, H);
  const x = c.getContext('2d');
  const img = await loadImage(await sourceImage(id, cfg));
  // cover-fit kalau rasio sumber bukan 9:16
  const s = Math.max(W / img.width, H / img.height);
  x.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);

  // bayangan bawah supaya teks terbaca di latar terang
  const g = x.createLinearGradient(0, 1000, 0, 1750);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.6)');
  x.fillStyle = g;
  x.fillRect(0, 1000, W, H - 1000);

  // satu ukuran font untuk semua baris; baris yang tidak muat di minSize dipecah per kata (warna ikut baris asalnya)
  x.font = `${STYLE.size}px CoverBold`;
  const lebar = (t) => x.measureText(t).width;
  const batas = (STYLE.maxWidth * STYLE.size) / STYLE.minSize; // lebar maksimum (diukur di ukuran normal)
  const baris = []; // { text, accent }
  cfg.lines.forEach((line, i) => {
    const accent = i === cfg.lines.length - 1;
    if (lebar(line) <= batas) return baris.push({ text: line, accent });
    let cur = '';
    for (const w of line.split(' ')) {
      const coba = cur ? `${cur} ${w}` : w;
      if (cur && lebar(coba) > STYLE.maxWidth) {
        baris.push({ text: cur, accent });
        cur = w;
      } else cur = coba;
    }
    if (cur) baris.push({ text: cur, accent });
  });
  const widest = Math.max(...baris.map((l) => lebar(l.text)));
  const size = Math.min(STYLE.size, Math.floor((STYLE.size * STYLE.maxWidth) / widest));
  if (size < STYLE.minSize) console.warn(`⚠ ${id}: satu kata terlalu panjang (font ${size}px), pendekkan lines di cover.json`);
  if (baris.length > 3) console.warn(`⚠ ${id}: teks cover jadi ${baris.length} baris, sebaiknya 2 baris pendek (±15 huruf) di cover.json`);
  x.font = `${size}px CoverBold`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  const last = baris.length - 1;
  baris.forEach((line, i) => {
    const y = STYLE.bottom - (last - i) * size * STYLE.lineHeight;
    x.strokeStyle = STYLE.stroke;
    x.lineWidth = STYLE.strokeWidth * (size / 135);
    x.strokeText(line.text, W / 2, y);
    x.fillStyle = line.accent ? STYLE.accent : STYLE.color;
    x.fillText(line.text, W / 2, y);
  });

  const dest = path.join(outDir(id), 'cover.jpg');
  fs.writeFileSync(dest, c.toBuffer('image/jpeg', 92));
  console.log(`✓ ${id} → ${path.relative(ROOT, dest)} (shot ${cfg.shot}: ${cfg.lines.join(' / ')})`);
}

const ids = o.all
  ? fs.readdirSync(path.join(ROOT, 'videos')).filter((d) => /^\d/.test(d) && fs.existsSync(path.join(ROOT, 'videos', d, 'storyboard.json')))
  : [o.video];
let failed = 0;
for (const id of ids) {
  try {
    await makeCover(id);
  } catch (e) {
    failed++;
    console.error(`✗ ${id}: ${e.message}`);
  }
}
if (failed && !o.soft) process.exitCode = 1;
