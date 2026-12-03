import fs from 'node:fs';
import path from 'node:path';
import { ASSEMBLY } from '../config.mjs';
import { matchWord, wordsFromAlignment } from './text.mjs';
import { outDir, probeDuration, readJson } from './util.mjs';

/** Hitung timeline dari durasi voice over: kapan tiap segmen & shot mulai, berapa lama. */
export async function buildTimeline(id, sb) {
  const out = outDir(id);
  const segs = [];
  // storyboard.intro (detik) = adegan pembuka tanpa narasi sebelum segmen pertama.
  // Narasi & kata sinkron digeser sebesar intro; waktunya masuk ke shot pertama.
  const intro = Math.max(0, Number(sb.intro) || 0);
  let t = intro;
  for (const [i, seg] of sb.segments.entries()) {
    const file = path.join(out, 'audio', `${seg.id}.mp3`);
    const meta = path.join(out, 'audio', `${seg.id}.json`);
    if (!fs.existsSync(file) || !fs.existsSync(meta)) throw new Error(`Audio ${seg.id} belum ada. Jalankan npm run tts dulu.`);
    const voice = await probeDuration(file);
    // segments[].jeda (detik) = hening tambahan setelah segmen itu (mis. supaya animasi transisi sempat selesai)
    const pad = ASSEMBLY.segmentGap + (Number(seg.jeda) || 0) + (i === sb.segments.length - 1 ? ASSEMBLY.tailHold : 0);
    segs.push({ ...seg, file, start: t, voice, pad, dur: voice + pad, words: wordsFromAlignment(readJson(meta).alignment) });
    t += voice + pad;
  }
  const segById = Object.fromEntries(segs.map((s) => [s.id, s]));

  const shots = [];
  for (const s of sb.shots) if (!segById[s.segment]) throw new Error(`Shot ${s.id} merujuk segmen tak dikenal: ${s.segment}`);
  for (const seg of segs) {
    const list = sb.shots.filter((s) => s.segment === seg.id);
    if (!list.length) throw new Error(`Segmen ${seg.id} tidak punya shot`);
    const wsum = list.reduce((a, s) => a + (s.weight ?? 1), 0);
    let st = seg.start;
    for (const [j, s] of list.entries()) {
      let dur = (seg.dur * (s.weight ?? 1)) / wsum;
      if (seg === segs[0] && j === 0 && intro) {
        st -= intro;
        dur += intro;
      }
      shots.push({ ...s, start: st, dur });
      st += dur;
    }
  }
  return { total: t, intro, segs, segById, shots };
}

/** Waktu absolut (detik) sebuah kata di voice over, atau null kalau tidak ketemu. */
export function wordTime(tl, segment, word, offset = 0) {
  const seg = tl.segById[segment];
  const w = seg?.words.find((x) => matchWord(x.raw, word));
  return w ? Math.max(0, seg.start + w.start + offset) : null;
}
