// Rakit video final = klip Remotion + voice over + subtitle + label + SFX + musik.
// Contoh: npm run assemble -- --video 01-contoh
// Hasil: videos/<id>/output/final.mp4 (+ subtitles.srt: salinan teks subtitle, tidak diupload)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ASSEMBLY } from '../config.mjs';
import { chunkWords, renderTextPng, toSrt } from '../lib/text.mjs';
import { buildTimeline, wordTime } from '../lib/timeline.mjs';
import { writeReview } from '../lib/review.mjs';
import { ROOT, clipPath, loadStoryboard, outDir, probeDuration, run, writeJson } from '../lib/util.mjs';

const { values: o } = parseArgs({ options: { video: { type: 'string', default: '01-contoh' } } });
const id = o.video;
const sb = loadStoryboard(id);
const out = outDir(id);
const work = outDir(id, 'work');
fs.rmSync(path.join(work, 'text'), { recursive: true, force: true });
const textDir = outDir(id, 'work', 'text');
const { width: W, height: H, fps, maxStretch } = ASSEMBLY;
const r3 = (n) => Math.round(n * 1000) / 1000;

// ---- 1. Validasi input -------------------------------------------------------------
const missing = [];
for (const shot of sb.shots) {
  if (!fs.existsSync(clipPath(id, shot.id))) missing.push(`klip shot ${shot.id} (jalankan npm run motion)`);
}
for (const seg of sb.segments) {
  if (!fs.existsSync(path.join(out, 'audio', `${seg.id}.mp3`))) missing.push(`audio ${seg.id}`);
}
if (missing.length) throw new Error(`Belum lengkap: ${missing.join(', ')}`);

// ---- 2. Timeline dari durasi voice over ------------------------------------------
const tl = await buildTimeline(id, sb);
const { total, segs } = tl;
const shots = tl.shots.map((s) => ({ ...s, clip: clipPath(id, s.id) }));

// ---- 2b. Kata narasi yang dibisukan (panel Review suara) --------------------------------
// storyboard.voMute: [{ segment, from, to }] = indeks kata (inklusif) di segmen itu. Narasi diredam di rentang itu
// (biasanya diisi SFX/klip lain) dan katanya tidak tampil di subtitle.
const muted = new Map(); // segment → Set indeks kata
const muteRanges = [];
for (const m of sb.voMute ?? []) {
  const seg = tl.segById[m.segment];
  const ws = seg?.words ?? [];
  if (!ws[m.from] || !ws[m.to] || m.to < m.from) {
    console.warn(`! Bisukan dilewati: kata ${m.from}–${m.to} tidak ada di ${m.segment}`);
    continue;
  }
  const set = muted.get(m.segment) ?? new Set();
  for (let k = m.from; k <= m.to; k++) set.add(k);
  muted.set(m.segment, set);
  const prevEnd = m.from > 0 ? ws[m.from - 1].end : 0;
  const nextStart = ws[m.to + 1]?.start ?? seg.voice;
  // sedikit melebar (napas/akhiran) tapi tidak sampai memakan kata tetangga
  const a = seg.start + Math.max(prevEnd + 0.01, ws[m.from].start - 0.04);
  const b = seg.start + Math.min(nextStart - 0.01, ws[m.to].end + 0.15);
  muteRanges.push([a, b]);
  console.log(`🔇 ${m.segment}: "${ws.slice(m.from, m.to + 1).map((w) => w.raw).join(' ')}" ${a.toFixed(2)}–${b.toFixed(2)}s`);
}

// ---- 3. Voice over gabungan --------------------------------------------------------
console.log(`Durasi total: ${total.toFixed(1)} detik, ${shots.length} shot`);
const vo = path.join(work, 'vo.wav');
await run('ffmpeg', [
  '-y', ...segs.flatMap((s) => ['-i', s.file]),
  '-filter_complex',
  segs.map((s, i) => {
    const lead = i === 0 && tl.intro ? `,adelay=${Math.round(tl.intro * 1000)}:all=1` : ''; // storyboard.intro: hening di awal
    return `[${i}:a]aresample=44100,aformat=channel_layouts=stereo${lead},apad=pad_dur=${r3(s.pad)},atrim=0:${r3(s.dur + (i === 0 ? tl.intro : 0))}[a${i}]`;
  }).join(';') +
    ';' + segs.map((_, i) => `[a${i}]`).join('') + `concat=n=${segs.length}:v=0:a=1[vo]`,
  '-map', '[vo]', vo,
]);

// ---- 4. Normalisasi klip ke 1080x1920, durasi pas ---------------------------------
const listFile = path.join(work, 'concat.txt');
const parts = [];
for (const s of shots) {
  const clipDur = await probeDuration(s.clip);
  const stretch = s.dur > clipDur ? Math.min(s.dur / clipDur, maxStretch) : 1;
  const hold = Math.max(0, s.dur - clipDur * stretch) + 0.2;
  const dest = path.join(work, `shot-${s.id}.mp4`);
  await run('ffmpeg', [
    '-y', '-i', s.clip, '-an',
    '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,setpts=${r3(stretch)}*PTS,fps=${fps},tpad=stop_mode=clone:stop_duration=${r3(hold)},trim=duration=${r3(s.dur)},setpts=PTS-STARTPTS,scale=out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', dest,
  ]);
  parts.push(`file '${dest.replace(/'/g, "'\\''")}'`);
  console.log(`✓ shot ${s.id} ${s.dur.toFixed(2)}s${stretch > 1.01 ? ` (diperlambat ${stretch.toFixed(2)}x)` : ''}`);
}
fs.writeFileSync(listFile, parts.join('\n') + '\n');
const joined = path.join(work, 'video.mp4');
await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', joined]);

// ---- 5. Subtitle & label -> PNG ---------------------------------------------------
const subs = segs.flatMap((seg) =>
  chunkWords(seg.words.filter((_, k) => !muted.get(seg.id)?.has(k)), seg.voice + 0.1).map((c) => ({ ...c, start: seg.start + c.start, end: seg.start + c.end })),
);
fs.writeFileSync(path.join(out, 'subtitles.srt'), toSrt(subs));
const overlays = [];
for (const [i, c] of subs.entries()) {
  const png = path.join(textDir, `sub-${String(i).padStart(3, '0')}.png`);
  await renderTextPng(png, c.text, ASSEMBLY.subtitle);
  overlays.push({ png, start: c.start, end: c.end });
}
for (const s of shots.filter((x) => x.overlay)) {
  const start = s.start + 0.15;
  const end = s.start + s.dur;
  // animasi pop: beberapa PNG berskala berbeda, masing-masing tampil satu frame, lalu PNG akhir sampai shot selesai
  const pop = ASSEMBLY.overlay.pop ?? [];
  const f = 1 / ASSEMBLY.fps;
  for (const [k, sc] of pop.slice(0, -1).entries()) {
    const png = path.join(textDir, `label-${s.id}-pop${k}.png`);
    await renderTextPng(png, s.overlay, ASSEMBLY.overlay, sc);
    overlays.push({ png, start: start + k * f, end: start + (k + 1) * f - 0.001 });
  }
  const png = path.join(textDir, `label-${s.id}.png`);
  await renderTextPng(png, s.overlay, ASSEMBLY.overlay, pop.at(-1) ?? 1);
  overlays.push({ png, start: start + Math.max(0, pop.length - 1) * f, end });
}

// ---- 6. SFX & musik ---------------------------------------------------------------
/**
 * Faktor volume supaya file SFX terdengar natural: loudness disetel ke ASSEMBLY.sfxMix.target (LUFS), puncak maks maxPeak.
 * Klip sangat pendek (<0.4 dtk) tidak punya loudness terintegrasi (-70), jadi diperkirakan dari rata-rata volumedetect.
 */
function naturalGain(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'volumedetect,ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const err = r.stderr ?? '';
  const num = (re) => { const m = err.match(re); return m ? parseFloat(m[1]) : null; };
  const mean = num(/mean_volume:\s*(-?[\d.]+) dB/);
  const peak = num(/max_volume:\s*(-?[\d.]+) dB/);
  const all = [...err.matchAll(/\bI:\s*(-?[\d.]+) LUFS/g)];
  let lufs = all.length ? parseFloat(all.at(-1)[1]) : null;
  if (lufs === null || lufs < -60) lufs = mean !== null ? mean + 4 : null;
  if (lufs === null) return 0.3; // gagal mengukur: tetap pelan
  const { target, maxPeak } = ASSEMBLY.sfxMix;
  let db = target - lufs;
  if (peak !== null) db = Math.min(db, maxPeak - peak);
  return Math.pow(10, Math.max(-40, Math.min(12, db)) / 20);
}

const sfx = [];
for (const fx of sb.sfx ?? []) {
  if (fx.off) continue; // dimatikan owner di panel Review suara (entri tetap disimpan)
  const file = path.join(ROOT, fx.file);
  if (!fs.existsSync(file)) {
    console.warn(`! SFX dilewati, file belum ada: ${fx.file} (jalankan npm run sfx)`);
    continue;
  }
  const at = wordTime(tl, fx.segment, fx.word, fx.offset ?? 0);
  if (at === null) {
    console.warn(`! SFX dilewati, kata "${fx.word}" tidak ditemukan di ${fx.segment}`);
    continue;
  }
  // fadeIn kecil supaya efek tidak "nyeplak" (detik; default 0.06)
  const volume = sb.sfxMix === 'natural' ? r3(naturalGain(file) * (fx.volume ?? 1)) : (fx.volume ?? 1);
  sfx.push({ file, at, volume, fadeIn: fx.fadeIn ?? 0.06 });
}
if (sb.sfxMix === 'natural' && sfx.length) console.log(`• SFX natural (${ASSEMBLY.sfxMix.target} LUFS): ${sfx.map((s) => `${path.basename(s.file, '.mp3')}×${s.volume}`).join(', ')}`);
// Suara latar (hujan, kota, dll.): di-loop sepanjang video (atau dari/sampai detik tertentu), pelan, fade in/out.
// storyboard.ambience: { file, volume=0.15, fadeIn=1, fadeOut=1.5, from=0, to=akhir } atau array-nya.
// from/to boleh detik, atau id segmen narasi ("s4": from = awal segmen, to = akhir segmen; "s5+1.2" = digeser) supaya bisa diisi sebelum
// narasi ada dan tetap pas kalau narasi direkam ulang.
// Boleh diberi geseran detik: "s5+1.2" = 1,2 dtk setelah titik itu (mis. suasana memudar melewati potongan shot).
const detikSegmen = (v, akhir) => {
  if (typeof v !== 'string') return v;
  const m = v.match(/^([^+-]+)([+-][\d.]+)?$/);
  const seg = m && tl.segById[m[1]];
  if (!seg) throw new Error(`Ambience: segmen ${v} tidak ada`);
  return (akhir ? seg.start + seg.dur : seg.start) + (m[2] ? parseFloat(m[2]) : 0);
};
const ambience = [sb.ambience ?? []].flat().map((a) => {
  const file = path.join(ROOT, a.file);
  if (!fs.existsSync(file)) throw new Error(`File ambience tidak ada: ${a.file}`);
  const from = Math.max(0, detikSegmen(a.from, false) ?? 0);
  const to = Math.min(total, detikSegmen(a.to, true) ?? total);
  return { file, from, len: Math.max(0.1, to - from), volume: a.volume ?? 0.15, fadeIn: a.fadeIn ?? 1, fadeOut: a.fadeOut ?? 1.5 };
});
const music = sb.music?.file ? path.join(ROOT, sb.music.file) : null;
if (music && !fs.existsSync(music)) throw new Error(`File musik tidak ada: ${sb.music.file}`);

// ---- 7. Render final --------------------------------------------------------------
// -reinit_filter 0: jangan susun ulang filter kalau properti klip berubah (overlay PNG akan hilang).
const inputs = ['-reinit_filter', '0', '-i', joined, '-i', vo];
let idx = 2;
const sfxIdx = sfx.map((s) => (inputs.push('-i', s.file), idx++));
const ambIdx = ambience.map((a) => (inputs.push('-stream_loop', '-1', '-i', a.file), idx++));
const musicIdx = music ? (inputs.push('-stream_loop', '-1', '-i', music), idx++) : null;
const ovIdx = overlays.map((ov) => (inputs.push('-i', ov.png), idx++));

const vf = [];
let last = '0:v';
overlays.forEach((ov, i) => {
  const next = `v${i}`;
  vf.push(`[${last}][${ovIdx[i]}:v]overlay=0:0:enable='between(t,${r3(ov.start)},${r3(ov.end)})'[${next}]`);
  last = next;
});
// Bisukan kata: gain 0 di tiap rentang, ramp 30 ms di kedua sisi supaya tidak ada bunyi "klik".
const R = 0.03;
const gain = muteRanges.map(([a, b]) => `(1-clip((t-${r3(a - R)})/${R},0,1)*clip((${r3(b + R)}-t)/${R},0,1))`).join('*');
const af = [gain ? `[1:a]volume='${gain}':eval=frame[vo]` : '[1:a]volume=1.0[vo]'];
const mix = ['[vo]'];
sfx.forEach((s, i) => {
  const ms = Math.round(s.at * 1000);
  af.push(`[${sfxIdx[i]}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${s.volume},afade=t=in:d=${s.fadeIn},adelay=${ms}|${ms}[fx${i}]`);
  mix.push(`[fx${i}]`);
});
ambience.forEach((a, i) => {
  const ms = Math.round(a.from * 1000);
  af.push(`[${ambIdx[i]}:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:${r3(a.len)},asetpts=PTS-STARTPTS,volume=${a.volume},afade=t=in:d=${a.fadeIn},afade=t=out:st=${r3(Math.max(0, a.len - a.fadeOut))}:d=${a.fadeOut},adelay=${ms}|${ms}[amb${i}]`);
  mix.push(`[amb${i}]`);
});
if (music) {
  af.push(`[${musicIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${sb.music.volume ?? 0.12},atrim=0:${r3(total)},afade=t=out:st=${r3(Math.max(0, total - 1.5))}:d=1.5[mu]`);
  mix.push('[mu]');
}
af.push(`${mix.join('')}amix=inputs=${mix.length}:duration=first:normalize=0[aout]`);

const final = path.join(out, 'final.mp4');
await run('ffmpeg', [
  '-y', ...inputs,
  '-filter_complex', [...vf, ...af].join(';'),
  '-map', vf.length ? `[${last}]` : '0:v', '-map', '[aout]',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(fps),
  '-c:a', 'aac', '-b:a', '192k', '-t', String(r3(total)), '-movflags', '+faststart', final,
]);

writeJson(path.join(out, 'timeline.json'), {
  total,
  segments: segs.map(({ id: sid, start, dur }) => ({ id: sid, start, dur })),
  shots: shots.map(({ id: sid, start, dur, clip }) => ({ id: sid, start, dur, clip: path.relative(out, clip) })),
  sfx: sfx.map((s) => ({ file: path.relative(ROOT, s.file), at: s.at })),
});
writeReview(id);
console.log(`\n✅ ${final}\n   subtitle: ${path.join(out, 'subtitles.srt')}`);
