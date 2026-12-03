// Render shot animasi 3D (Remotion) sesuai field "remotion" tiap shot di storyboard. Gratis, render lokal.
// Contoh: npm run motion -- --video 01-contoh [--shots 08,09] [--force]
// Durasi klip otomatis = durasi shot di timeline (dari voice over), jadi tidak perlu diperlambat/dipotong.
// Nilai prop {"$word": {"segment","word","offset"}} diganti detik relatif awal shot (misalnya momen "klik").
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { writeReview } from '../lib/review.mjs';
import { buildTimeline, wordTime } from '../lib/timeline.mjs';
import { ROOT, clipPath, loadStoryboard, outDir, readJson, run, writeJson } from '../lib/util.mjs';

const { values: o } = parseArgs({
  options: {
    video: { type: 'string', default: '01-contoh' },
    shots: { type: 'string' },
    force: { type: 'boolean', default: false },
  },
});

const id = o.video;
const sb = loadStoryboard(id);
const tl = await buildTimeline(id, sb);
const REMOTION_DIR = path.join(ROOT, 'remotion');
if (!fs.existsSync(path.join(REMOTION_DIR, 'node_modules'))) throw new Error('Jalankan npm install di folder remotion/ dulu.');

const want = o.shots ? new Set(o.shots.split(',').map((s) => s.trim().padStart(2, '0'))) : null;
const targets = tl.shots.filter((s) => s.remotion && (!want || want.has(s.id)));
if (!targets.length) throw new Error('Tidak ada shot dengan field "remotion" di storyboard.');

const resolveProps = (props, shot) =>
  Object.fromEntries(
    Object.entries(props).map(([k, v]) => {
      if (v && typeof v === 'object' && v.$word) {
        const at = wordTime(tl, v.$word.segment, v.$word.word, v.$word.offset ?? 0);
        if (at === null) throw new Error(`Shot ${shot.id}: kata "${v.$word.word}" tidak ada di ${v.$word.segment}`);
        const rel = Math.round((at - shot.start) * 1000) / 1000;
        // kata sinkron di luar durasi shot = animasinya tidak pernah tampil
        if (rel < 0 || rel > shot.dur - 0.3)
          console.warn(`⚠ Shot ${shot.id}: kata sinkron "${v.$word.word}" (${k}) jatuh di ${rel} dtk, durasi shot ${shot.dur.toFixed(2)} dtk → animasinya tidak/kurang terlihat. Atur "weight" shot di segmen ${shot.segment}.`);
        return [k, rel];
      }
      return [k, v];
    }),
  );

for (const shot of targets) {
  const props = { ...resolveProps(shot.remotion.props ?? {}, shot), durationSec: Math.round(shot.dur * 1000) / 1000 };
  const dest = clipPath(id, shot.id);
  const propsFile = path.join(outDir(id, 'work'), `remotion-${shot.id}.json`);
  const same = fs.existsSync(dest) && fs.existsSync(propsFile) && JSON.stringify(readJson(propsFile)) === JSON.stringify(props);
  if (!o.force && same) {
    console.log(`= shot ${shot.id} tidak berubah, dilewati`);
  } else {
    writeJson(propsFile, props);
    console.log(`… shot ${shot.id} ${shot.remotion.composition} ${JSON.stringify(props)}`);
    const args = ['remotion', 'render', 'src/index.ts', shot.remotion.composition, dest, `--props=${propsFile}`, '--log=error'];
    // storyboard.concurrency = jumlah tab Chrome render (adegan berat: 1). Kosong = default Remotion (separuh core).
    const conc = shot.remotion.concurrency ?? sb.concurrency;
    try {
      await run('npx', conc ? [...args, `--concurrency=${conc}`] : args, { cwd: REMOTION_DIR });
    } catch (e) {
      // Banyak tab memuat tekstur bersamaan di RAM 8 GB → frame pertama >120 dtk (timeout). Satu tab jauh lebih ringan.
      if (conc === 1 || !/TimeoutError|delayRender|timeout/i.test(String(e.message))) throw e;
      console.warn(`⚠ shot ${shot.id} timeout dengan beberapa tab render, dicoba ulang dengan 1 tab (--concurrency=1)…`);
      await run('npx', [...args, '--concurrency=1'], { cwd: REMOTION_DIR });
    }
    console.log(`✓ shot ${shot.id}`);
  }
}
console.log(`Review: ${writeReview(id)}`);
