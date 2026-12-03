// Render still per shot Remotion untuk review storyboard (Gate 3). Bisa dipakai sebelum narasi ada.
// Contoh: npm run still -- --video 01-contoh [--shots 03,05] [--at 0.6] [--frames 6]
// Hasil:
//   videos/<id>/output/stills/<shot>.png         1 frame (posisi --at, default 60% durasi)
//   videos/<id>/output/stills/kontak/<shot>.jpg  lembar kontak: --frames frame merata dari awal s.d. akhir shot
//                                                (untuk menangkap tembus/kamera menabrak SAAT bergerak; 0 = tanpa lembar kontak)
// Bundle Remotion dibuat sekali untuk semua shot (lebih cepat daripada `npx remotion still` per shot).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { buildTimeline, wordTime } from '../lib/timeline.mjs';
import { ASSETS, ROOT, loadStoryboard, outDir, writeJson } from '../lib/util.mjs';

const { values: o } = parseArgs({
  options: {
    video: { type: 'string' },
    shots: { type: 'string' },
    at: { type: 'string', default: '0.6' },
    frames: { type: 'string', default: '6' },
  },
});
if (!o.video) throw new Error('Isi --video <id>');
const id = o.video;
const sb = loadStoryboard(id);
const FPS = 30;
const N = Math.max(0, Math.min(12, parseInt(o.frames, 10) || 0));

// Durasi & momen sinkron dari narasi kalau sudah ada; kalau belum, pakai perkiraan.
let tl = null;
try {
  tl = await buildTimeline(id, sb);
} catch {
  tl = null;
}
const want = o.shots ? new Set(o.shots.split(',').map((s) => s.trim().padStart(2, '0'))) : null;
const shots = sb.shots.filter((s) => s.remotion && (!want || want.has(s.id)));
const skipped = sb.shots.filter((s) => !s.remotion && (!want || want.has(s.id))).map((s) => s.id);
if (!shots.length) throw new Error(`Tidak ada shot dengan field "remotion"${skipped.length ? ` (belum ada adegan: ${skipped.join(', ')})` : ''}.`);

// Paket Remotion diambil dari remotion/node_modules (pipeline tidak memasangnya sendiri).
const REMOTION_DIR = path.join(ROOT, 'remotion');
const req = createRequire(path.join(REMOTION_DIR, 'package.json'));
// Chrome headless Remotion di-cache di <cwd>/node_modules/.remotion: jalankan dari remotion/ supaya memakai cache yang sama dengan CLI.
process.chdir(REMOTION_DIR);
const { bundle } = req('@remotion/bundler');
const { renderStill, renderFrames, selectComposition, openBrowser } = req('@remotion/renderer');
const chromiumOptions = { gl: 'angle' }; // sama dengan remotion.config.ts (Three butuh WebGL)
const timeoutInMilliseconds = 120000; // adegan berat lama dimuat (remotion.config.ts)

const dir = outDir(id, 'stills');
const kontakDir = N ? outDir(id, 'stills', 'kontak') : null;
const work = outDir(id, 'work');

console.log(`Bundling Remotion… (${shots.length} shot)`);
const serveUrl = await bundle({ entryPoint: path.join(REMOTION_DIR, 'src/index.ts'), publicDir: ASSETS });
const browser = await openBrowser('chrome', { chromiumOptions });

/** Lembar kontak: grid 3 kolom, tiap frame diberi label waktu (detik dalam shot) di pojok kiri atas. */
async function kontak(frames, dest) {
  const imgs = await Promise.all(frames.map((f) => loadImage(f.buf)));
  const cols = Math.min(3, imgs.length);
  const rows = Math.ceil(imgs.length / cols);
  const w = 360;
  const h = Math.round((w * imgs[0].height) / imgs[0].width);
  const gap = 6;
  const c = createCanvas(cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap);
  const g = c.getContext('2d');
  g.fillStyle = '#111';
  g.fillRect(0, 0, c.width, c.height);
  imgs.forEach((img, i) => {
    const x = (i % cols) * (w + gap);
    const y = Math.floor(i / cols) * (h + gap);
    g.drawImage(img, x, y, w, h);
    const label = `${i + 1} · ${(frames[i].frame / FPS).toFixed(1).replace('.', ',')} dtk`;
    g.font = 'bold 20px sans-serif';
    const tw = g.measureText(label).width;
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillRect(x + 6, y + 6, tw + 14, 30);
    g.fillStyle = '#ffffff';
    g.fillText(label, x + 13, y + 28);
  });
  fs.writeFileSync(dest, await c.encode('jpeg', 85));
}

let gagal = 0;
try {
  for (const shot of shots) {
    try {
      const t = tl?.shots.find((x) => x.id === shot.id);
      const durationSec = t ? Math.round(t.dur * 1000) / 1000 : 4;
      const props = { durationSec };
      for (const [k, v] of Object.entries(shot.remotion.props ?? {})) {
        if (v && typeof v === 'object' && v.$word) {
          const at = tl ? wordTime(tl, v.$word.segment, v.$word.word, v.$word.offset ?? 0) : null;
          props[k] = at !== null && t ? Math.round((at - t.start) * 1000) / 1000 : Math.min(1, durationSec / 3);
        } else props[k] = v;
      }
      writeJson(path.join(work, `still-${shot.id}.json`), props); // jejak props yang dipakai, untuk debug

      const common = { serveUrl, inputProps: props, chromiumOptions, timeoutInMilliseconds, puppeteerInstance: browser };
      const composition = await selectComposition({ ...common, id: shot.remotion.composition });
      const total = composition.durationInFrames;

      const frame = Math.max(0, Math.min(total - 1, Math.round(total * parseFloat(o.at))));
      const dest = path.join(dir, `${shot.id}.png`);
      await renderStill({ ...common, composition, frame, output: dest, imageFormat: 'png', overwrite: true });
      console.log(`✓ shot ${shot.id} → ${path.relative(ROOT, dest)}`);

      if (N > 1) {
        // Frame merata dari awal s.d. akhir (satu halaman browser, adegan dimuat sekali).
        const step = Math.max(1, Math.floor((total - 1) / (N - 1)));
        const got = [];
        await renderFrames({
          ...common,
          composition,
          outputDir: null,
          imageFormat: 'jpeg',
          jpegQuality: 85,
          scale: 0.5,
          concurrency: 1,
          everyNthFrame: step,
          frameRange: [0, total - 1],
          onStart: () => {},
          onFrameUpdate: () => {},
          onFrameBuffer: (buf, f) => {
            got.push({ buf, frame: f });
          },
        });
        got.sort((a, b) => a.frame - b.frame);
        // Ambil N frame tersebar dari yang dirender (pertama & terakhir selalu ikut).
        const pick = got.length <= N ? got : Array.from({ length: N }, (_, i) => got[Math.round((i * (got.length - 1)) / (N - 1))]);
        const kdest = path.join(kontakDir, `${shot.id}.jpg`);
        await kontak(pick, kdest);
        console.log(`  ↳ lembar kontak ${pick.length} frame → ${path.relative(ROOT, kdest)}`);
      }
    } catch (e) {
      gagal++;
      console.error(`✗ shot ${shot.id}: ${e.message}`);
    }
  }
} finally {
  await browser.close({ silent: true }).catch(() => {});
}
if (skipped.length) console.log(`(dilewati, belum ada adegan: ${skipped.join(', ')})`);
if (gagal) process.exitCode = 1;
