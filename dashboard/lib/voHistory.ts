// Riwayat upload narasi per video: videos/<id>/vo/riwayat.json (terbaru dulu).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, videoPath } from './store';
import { wib } from './time';

/** Satu upload. `original` = nama file asli di laptop (browser tidak memberi folder aslinya), `saved` = lokasi relatif ke folder video. */
export type VoUpload = { at: string; original: string; size: number; modified?: string; saved: string; segments?: string[] };

export function readVoHistory(id: string): VoUpload[] {
  try {
    return JSON.parse(fs.readFileSync(videoPath(id, 'vo', 'riwayat.json'), 'utf8'));
  } catch {
    return [];
  }
}

export const writeVoHistory = (id: string, h: VoUpload[]) => fs.writeFileSync(videoPath(id, 'vo', 'riwayat.json'), JSON.stringify(h, null, 2) + '\n');

/** Narasi (aktif + arsip) beserta path lengkap di laptop. File lama yang diupload sebelum ada riwayat ikut ditampilkan. */
export function voHistory(id: string) {
  const h = readVoHistory(id).filter((x) => fs.existsSync(videoPath(id, x.saved)));
  const dir = videoPath(id, 'vo');
  const current = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(mp3|wav|m4a)$/i.test(f)) : [];
  for (const f of current) {
    if (h.some((x) => x.saved === `vo/${f}`)) continue;
    const st = fs.statSync(path.join(dir, f));
    h.push({ at: wib(st.mtime), original: f, size: st.size, saved: `vo/${f}` });
  }
  // active = narasi utuh yang sedang dipakai; file timpa segmen (vo/segmen/) ditandai lewat `segments`
  return h.map((x) => ({ ...x, active: !x.saved.startsWith('vo/riwayat/') && !x.segments, abs: path.join(ROOT, 'videos', id, x.saved) }));
}

/** Hapus satu file narasi (aktif atau arsip) + entrinya di riwayat. Audio yang sudah diimport (output/audio) tidak disentuh. */
export function deleteVo(id: string, saved: string) {
  const abs = voPath(id, saved);
  if (!/\.(mp3|wav|m4a)$/i.test(abs)) throw new Error('Hanya file narasi yang bisa dihapus');
  fs.unlinkSync(abs);
  writeVoHistory(id, readVoHistory(id).filter((x) => x.saved !== saved));
}

/** Path aman di dalam vo/ video ini (untuk "Tampilkan di Finder"). */
export function voPath(id: string, saved: string) {
  const abs = path.resolve(videoPath(id), saved);
  if (!abs.startsWith(videoPath(id, 'vo') + path.sep) || !fs.existsSync(abs)) throw new Error('File narasi tidak ditemukan');
  return abs;
}
