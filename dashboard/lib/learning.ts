// Bahan belajar agent: contoh dari SEMUA video yang sudah lolos gate terkait + catatan revisi owner.
// Tidak ada video yang "dikunci" sebagai contoh; makin banyak video disetujui, makin kaya contohnya.
//   Script  : video yang sudah lewat Gate 2 (step > script)   → teks narasi final (storyboard.segments)
//   Storyboard/adegan: video yang sudah lewat Gate 3 (step > storyboard) → shot & komposisi Remotion
//   Ide     : ide yang sudah jadi video (contoh baik) + ide yang ditolak (hindari)
//   Feedback: catatan revisi owner per tahap, disimpan di videos/<id>/feedback.jsonl
// Gaya video (lib/gaya.ts) — WAJIB DIBEDAKAN:
//   - storyboard, adegan, dan katalog adegan: HANYA dari video bergaya SAMA (tokoh kartun vs realistis beda total).
//   - catatan revisi storyboard/adegan: gaya sama = bagian utama; gaya lain = bagian terpisah (feedbackLessonsLain),
//     agent menerapkan yang umum (gerak natural, glitch, kamera, latar) dan mengabaikan yang khusus tokoh.
//     Prinsip owner: jangan digabung penuh, jangan dipisah total.
//   - narasi (Script Writer): contoh gaya sama ditaruh di bagian sendiri; contoh gaya lain di bagian terpisah dan
//     hanya untuk pola bahasa/ritme (cara menghadirkan tokoh tidak boleh ditiru). Catatan revisi script diberi label gaya.
//   - katalog adegan: entri catalog.json punya `gaya` (kosong = kartun), disaring lewat catalogFor().
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, STEPS, getScript, getStoryboard, listIdeas, listVideos, videoPath, type Step, type VideoState } from './store';
import { gayaOf, type Gaya } from './gaya';
import { wib } from './time';

type Seg = { id: string; label: string; text: string };
type Shot = { id: string; segment: string; weight?: number; visual?: string; overlay?: string; remotion?: { composition: string; props?: unknown } };
type SB = { segments?: Seg[]; shots?: Shot[] };
export type FeedbackStage = 'script' | 'storyboard' | 'scene';

const after = (s: VideoState, gate: Step) => STEPS.indexOf(s.step) > STEPS.indexOf(gate);
/** Video yang sudah lolos gate, terbaru dulu (id video bernomor urut). `gaya` diisi = hanya video bergaya itu. */
const approved = (gate: Step, excludeId?: string, gaya?: Gaya) =>
  listVideos()
    .filter((v) => v.id !== excludeId && after(v, gate) && (!gaya || gayaOf(v) === gaya))
    .sort((a, b) => b.id.localeCompare(a.id));

// ---- Script ---------------------------------------------------------------------------------
/** Narasi final video yang lolos Gate 2, dipisah: gaya sama (contoh utama) vs gaya lain (pola bahasa saja). */
export function scriptExamples(gaya: Gaya, excludeId?: string, maxSame = 5, maxOther = 3) {
  const fmt = (v: VideoState) => {
    const sb = getStoryboard(v.id) as SB | null;
    if (!sb?.segments?.length) return '';
    // format dari script.json; video lama tanpa field: tebak dari jumlah kata (≤ 150 = singkat)
    const kata = sb.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0);
    const format = getScript(v.id)?.format ?? (kata <= 150 ? 'singkat' : 'panjang');
    return `### ${v.title} (gaya ${gayaOf(v)}, format ${format}, ±${kata} kata)\n${sb.segments.map((s) => `[${s.label}] ${s.text}`).join('\n')}`;
  };
  const all = approved('script', excludeId);
  const same = all.filter((v) => gayaOf(v) === gaya).map(fmt).filter(Boolean).slice(0, maxSame);
  const other = all.filter((v) => gayaOf(v) !== gaya).map(fmt).filter(Boolean).slice(0, maxOther);
  return {
    same: same.join('\n\n') || `(belum ada script gaya ${gaya} yang disetujui)`,
    other: other.join('\n\n') || '(belum ada)',
  };
}

// ---- Storyboard -----------------------------------------------------------------------------
export function storyboardExamples(gaya: Gaya, excludeId?: string, max = 4) {
  const out: string[] = [];
  for (const v of approved('storyboard', excludeId, gaya).slice(0, max)) {
    const sb = getStoryboard(v.id) as SB | null;
    if (!sb?.shots?.length) continue;
    const seg = Object.fromEntries((sb.segments ?? []).map((s) => [s.id, `[${s.label}] ${s.text}`]));
    const shots = sb.shots.map((s) => ({ segment: s.segment, narasi: seg[s.segment], weight: s.weight ?? 1, visual: s.visual, overlay: s.overlay, remotion: s.remotion }));
    out.push(`### ${v.id} — ${v.title}\n${JSON.stringify(shots, null, 1)}`);
  }
  return out.length ? out.join('\n\n') : `(belum ada storyboard gaya ${gaya} yang disetujui)`;
}

// ---- Adegan 3D ------------------------------------------------------------------------------
/** Adegan Remotion yang dipakai video yang sudah lolos Gate 3, beserta file-nya (untuk dibaca Scene Builder). */
export function sceneReferences(gaya: Gaya, excludeId?: string) {
  const map = new Map<string, string[]>();
  for (const v of approved('storyboard', excludeId, gaya)) {
    for (const s of (getStoryboard(v.id) as SB | null)?.shots ?? []) {
      const c = s.remotion?.composition;
      if (c) map.set(c, [...new Set([...(map.get(c) ?? []), v.id])]);
    }
  }
  const lines = [...map].map(([c, vids]) => {
    const f = `remotion/src/scenes/${c}.tsx`;
    return fs.existsSync(path.join(ROOT, f)) ? `- ${f} (dipakai: ${vids.join(', ')})` : '';
  });
  return lines.filter(Boolean).join('\n') || `(belum ada adegan gaya ${gaya} yang disetujui)`;
}

// ---- Ide ------------------------------------------------------------------------------------
export function ideaExamples() {
  const ideas = listIdeas();
  const gayaVideo = Object.fromEntries(listVideos().map((v) => [v.id, gayaOf(v)]));
  const made = ideas.filter((i) => i.videoId).map((i) => `- ${i.topic} · hook: "${i.hook}" · wow: ${i.wow} · gaya: ${gayaVideo[i.videoId!] ?? 'kartun'}`);
  const rejected = ideas.filter((i) => i.status === 'rejected').map((i) => `- ${i.topic}`);
  return {
    made: made.join('\n') || '(belum ada)',
    rejected: rejected.join('\n') || '(belum ada)',
  };
}

// ---- Feedback owner -------------------------------------------------------------------------
export function addFeedback(id: string, stage: FeedbackStage, note: string) {
  if (!note.trim()) return;
  fs.appendFileSync(videoPath(id, 'feedback.jsonl'), JSON.stringify({ at: wib(), stage, note: note.trim() }) + '\n');
}

/** Catatan revisi owner dari video lain (terbaru dulu) yang lolos `pilih`; `label` = tampilkan gaya video di tiap baris. */
function collectLessons(stage: FeedbackStage, excludeId: string | undefined, pilih: (g: Gaya) => boolean, label: boolean, max: number) {
  const all: { at: string; id: string; g: Gaya; note: string }[] = [];
  for (const v of listVideos()) {
    if (v.id === excludeId || !pilih(gayaOf(v))) continue;
    const f = videoPath(v.id, 'feedback.jsonl');
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      try {
        const e = JSON.parse(line) as { at: string; stage: FeedbackStage; note: string };
        if (e.stage === stage) all.push({ at: e.at, id: v.id, g: gayaOf(v), note: e.note });
      } catch {}
    }
  }
  return all
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, max)
    .map((e) => `- (${e.id}${label ? `, gaya ${e.g}` : ''}) ${e.note}`)
    .join('\n');
}

/** Pelajaran dari revisi owner di video lain: kesalahan yang sama jangan terulang.
 *  `gaya` diisi (storyboard/adegan) = hanya video bergaya sama; tanpa `gaya` (script) = semua video, berlabel gaya. */
export const feedbackLessons = (stage: FeedbackStage, excludeId?: string, gaya?: Gaya, max = 12) =>
  collectLessons(stage, excludeId, (g) => !gaya || g === gaya, !gaya, max);

/** Revisi storyboard/adegan dari video bergaya LAIN: dikirim di bagian terpisah supaya pelajaran umum (gerak natural,
 *  glitch, kamera, latar, SFX) tetap sampai, sementara catatan khusus tokoh gaya itu diabaikan agent. */
export const feedbackLessonsLain = (stage: FeedbackStage, excludeId: string | undefined, gaya: Gaya, max = 8) =>
  collectLessons(stage, excludeId, (g) => g !== gaya, true, max);

/** Judul bagian pelajaran gaya lain untuk prompt. */
export const JUDUL_LESSONS_LAIN = (gaya: Gaya) =>
  `PELAJARAN DARI REVISI OWNER DI VIDEO GAYA LAIN (${gaya === 'kartun' ? 'realistis' : 'kartun'}): TERAPKAN yang berlaku umum (gerak natural/tidak kaku, glitch/kedip/benda bergerak tanpa alasan, kamera menembus/terlalu dekat, latar, kejelasan visual, SFX). ABAIKAN yang khusus tokoh gaya itu (${gaya === 'kartun' ? 'wajah/lensa tele/rambut manusia realistis' : 'warna kulit/busana/proporsi tokoh kartun'}).`;

// ---- Katalog adegan -------------------------------------------------------------------------
type CatalogEntry = { id: string; gaya?: string; [k: string]: unknown };
/** remotion/catalog.json disaring per gaya (entri tanpa `gaya` = kartun).
 *  Realistis: entri realistis + entri kartun di bagian terpisah (hanya untuk shot TANPA orang). */
export function catalogFor(gaya: Gaya) {
  const cat = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'remotion', 'catalog.json'), 'utf8')) as { compositions?: CatalogEntry[]; reusableParts?: unknown }; } catch { return {}; } })();
  const comps = cat.compositions ?? [];
  const of = (g: Gaya) => comps.filter((c) => (c.gaya ?? 'kartun') === g);
  const same = JSON.stringify({ compositions: of(gaya), reusableParts: cat.reusableParts }, null, 1);
  if (gaya === 'kartun') return same;
  return `${same}\n\nADEGAN GAYA KARTUN (tokohnya kartun: HANYA boleh untuk shot TANPA orang dan bila latar tempatnya sama):\n${JSON.stringify(of('kartun').map(({ id, topic, description }) => ({ id, topic, description })), null, 1)}`;
}
