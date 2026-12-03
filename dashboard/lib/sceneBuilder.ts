// Agent Scene Builder: membuat adegan Remotion baru untuk shot yang masih berupa brief ("newScene").
// Dijalankan sebagai Claude Code headless dengan izin terbatas (lihat allowedTools), aturan di remotion/SCENE_GUIDE.md.
import fs from 'node:fs';
import { AGENT_MODEL } from './agentSpecs';
import { adeganManual, gayaOf, type Gaya } from './gaya';
import { CONTINUE_PROMPT, startClaudeJob } from './jobs';
import { JUDUL_LESSONS_LAIN, feedbackLessons, feedbackLessonsLain, sceneReferences } from './learning';
import { SCENE_JOBS } from './steps';
import { getState, getStoryboard, updateState, videoPath } from './store';

type Shot = { id: string; segment: string; visual?: string; overlay?: string; newScene?: string; remotion?: unknown };
type SB = { shots?: Shot[]; segments?: { id: string; text: string }[] };

/**
 * Hapus klip render lama shot yang adegannya baru diubah. `motion` melewati shot yang props-nya sama, padahal
 * revisi mengubah KODE adegan (props tetap) → tanpa ini render ulang memakai klip lama, dan kartu shot di
 * Storyboard menampilkan klip lama, bukan still baru. `shotIds` kosong = semua shot.
 */
function invalidateClips(id: string, shotIds: string[] = []) {
  const all = ((getStoryboard(id) as SB | null)?.shots ?? []).map((s) => s.id);
  const removed = (shotIds.length ? shotIds : all).filter((sid) => {
    const dir = videoPath(id, 'output', 'clips', sid);
    if (!fs.existsSync(dir)) return false;
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  });
  return removed.length ? `🗑 Klip lama shot ${removed.join(', ')} dihapus: render berikutnya merender ulang shot ini` : undefined;
}

/** Izin agent: baca bebas; tulis hanya di folder adegan, Root.tsx, catalog.json, storyboard video ini; perintah hanya typecheck, render still, dan cari/unduh model CC0. */
function allowedTools(id: string) {
  return [
    'Read', 'Glob', 'Grep',
    // Claude Code ≥2.1.3xx: aturan Write(path) diabaikan; Edit(path) berlaku untuk SEMUA tool tulis file (Write/Edit/MultiEdit).
    // Path WAJIB diawali "/" (= relatif ke root proyek). Tanpa "/" path relatif ke direktori shell saat itu,
    // jadi setelah agent menjalankan `cd remotion/...` di Bash, aturannya tidak cocok lagi dan Write ditolak (sudah diuji).
    'Edit(/remotion/src/scenes/**)',
    'Edit(/remotion/src/Root.tsx)', 'Edit(/remotion/catalog.json)', `Edit(/videos/${id}/storyboard.json)`,
    'Bash(npm --prefix remotion run typecheck)', 'Bash(npm --prefix remotion run typecheck *)',
    `Bash(npm --prefix pipeline run still *)`,
    // Cari & unduh model CC0 (Poly Haven + Kenney) → assets/models/, lisensi tercatat di CREDITS.json
    'Bash(npm --prefix pipeline run find-asset *)',
  ];
}

/** Setelah adegan dibuat/direvisi: perbarui thumbnail adegan di halaman Aset (hanya yang baru/berubah). */
const PREVIEW = { label: 'Perbarui preview adegan', args: ['previews', '--', '--only', 'scenes'] };

/** Aturan tokoh per gaya video (detail di remotion/SCENE_GUIDE.md bagian "Gaya video"). */
function gayaRules(g: Gaya) {
  return g === 'realistis'
    ? `GAYA VIDEO INI: REALISTIS. Pemeran cerita = tokoh manusia realistis (pose, ekspresi, tatap, kedip, gestur bicara). Wajib baca dulu bagian "Gaya video" di remotion/SCENE_GUIDE.md dan remotion/src/library/README.md: pakai komponen tokoh realistis yang sudah ada di library; kalau belum ada, JANGAN membuat tokoh manusia sendiri, buat shot tanpa orang (benda, mekanisme, latar) dan catat di log bahwa tokoh belum tersedia. Lensa tele untuk wajah, maks 2 tokoh per shot. Acuan HANYA adegan realistis di daftar bawah. Entri catalog.json untuk adegan ini WAJIB berisi "gaya": "realistis".`
    : `GAYA VIDEO INI: KARTUN. Pemeran cerita = tokoh kartun sederhana. Wajib baca dulu bagian "Gaya video" di remotion/SCENE_GUIDE.md dan remotion/src/library/README.md: pakai komponen tokoh kartun yang sudah ada di library; kalau belum ada, buat shot tanpa orang (benda, mekanisme, latar) dan catat di log bahwa tokoh belum tersedia. Entri catalog.json yang berisi "gaya": "realistis" JANGAN dijadikan acuan atau dipakai ulang.`;
}

/** Video yang storyboard & adegannya ditulis manual lewat sesi Claude Code: agent tidak boleh menimpa. */
export function assertAgentAllowed(id: string) {
  if (adeganManual(getState(id))) throw new Error('Storyboard & adegan video ini ditulis manual lewat sesi Claude Code; agent dikunci supaya hasilnya tidak tertimpa.');
}

const pascal = (s: string) => s.split(/[^a-zA-Z0-9]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

export function startSceneBuilder(id: string, note = '') {
  const state = getState(id);
  const sb = getStoryboard(id) as SB | null;
  const pending = (sb?.shots ?? []).filter((s) => !s.remotion);
  if (!state || !sb) throw new Error('Video/storyboard tidak ditemukan');
  if (!pending.length) throw new Error('Semua shot sudah punya adegan.');
  assertAgentAllowed(id);
  const gaya = gayaOf(state);
  const seg = Object.fromEntries((sb.segments ?? []).map((s) => [s.id, s.text]));
  const name = pascal(state.topic) || 'Scene';
  const prompt = `Kamu adalah Scene Builder untuk channel YouTube Shorts "how things work" (animasi 3D Remotion + Three.js).

TUGAS: buat adegan Remotion untuk video "${id}" (topik: ${state.topic}).

${gayaRules(gaya)}

PENTING, SIMPAN BERTAHAP: proses ini bisa terhenti di tengah jalan (koneksi putus). Jangan menahan pekerjaan di kepala: begitu riset cukup, langsung tulis ke file, lalu sempurnakan file itu. Setiap perbaikan langsung disimpan.

1. Riset seperlunya (usahakan ≤ 20 langkah baca/cari): baca remotion/SCENE_GUIDE.md dan ikuti SEMUA aturannya, file yang disebut di panduan (catalog, README library, parts.tsx), dan (kalau ada) minimal 2 adegan yang sudah disetujui owner dari daftar di bawah (terutama yang paling mirip topiknya; kalau belum ada, pakai demo di remotion/src/library/demo) sebagai acuan pola preset, skala objek, posisi kamera, dan pencahayaan.
2. SEGERA tulis versi pertama yang sudah bisa jalan: SATU adegan baru, nama komponen/komposisi yang disarankan: "${name}" (file remotion/src/scenes/${name}.tsx), dengan preset \`shot\` untuk shot-shot di bawah (satu preset boleh dipakai beberapa shot yang mirip). Pakai ulang komponen & bank aset sebanyak mungkin. Detail boleh menyusul, kerangka semua preset harus sudah ada.
3. Langsung daftarkan di remotion/src/Root.tsx dan remotion/catalog.json.
4. Langsung perbarui videos/${id}/storyboard.json: untuk setiap shot di bawah, ganti "newScene" dengan "remotion": {"composition": "${name}", "props": {"shot": "<preset>"}} (tambahkan prop momen sinkron pakai {"$word": …} bila ada momen kunci di narasi).
5. Baru setelah langkah 2–4 tersimpan: sempurnakan adegan, jalankan typecheck, lalu render still semua shot (npm --prefix pipeline run still -- --video ${id}). BUKA dan LIHAT setiap PNG di videos/${id}/output/stills/ DAN setiap lembar kontak di videos/${id}/output/stills/kontak/<shot>.jpg (6 frame merata dari awal s.d. akhir shot, berlabel detik). Still = komposisi; lembar kontak = GERAK: cek di SEMUA frame tidak ada tangan/lengan/kaki menembus meja/baju/badan/tokoh lain, kamera tidak menembus benda, benda tidak meloncat/hilang, tokoh tidak berputar aneh. Perbaiki adegan sampai setiap still jelas, sesuai brief, tidak gelap/kosong/terpotong, dan semua frame lembar kontak bersih. Kalau ragu di antara dua frame, render frame itu sendiri (--at 0.35). Maksimal 3 putaran perbaikan.
6. Akhiri dengan ringkasan singkat dalam bahasa Indonesia: daftar preset dan shot yang memakainya, plus catatan bagian yang mungkin masih perlu direvisi owner.

ADEGAN GAYA ${gaya.toUpperCase()} YANG SUDAH DISETUJUI OWNER (video yang lolos Gate 3):
${sceneReferences(gaya, id)}
${(() => { const l = feedbackLessons('scene', id, gaya); return l ? `\nPELAJARAN DARI REVISI OWNER DI VIDEO LAIN GAYA SAMA (cek still-mu terhadap daftar ini):\n${l}\n` : ''; })()}${(() => { const l = feedbackLessonsLain('scene', id, gaya); return l ? `\n${JUDUL_LESSONS_LAIN(gaya)}\n${l}\n` : ''; })()}
SHOT YANG PERLU ADEGAN:
${pending.map((s) => `- Shot ${s.id} (${s.segment}${s.overlay ? `, label "${s.overlay}"` : ''}): ${s.newScene || s.visual}\n  Narasi: ${seg[s.segment] ?? ''}`).join('\n')}
${note ? `\nCATATAN OWNER: ${note}\n` : ''}`;
  startClaudeJob(id, 'scene-builder', prompt, {
    allowedTools: allowedTools(id),
    model: AGENT_MODEL['scene-builder'].model,
    effort: AGENT_MODEL['scene-builder'].effort,
    maxBudgetUsd: 16,
    after: PREVIEW,
    onSuccess: () => invalidateClips(id),
    agent: 'scene-builder',
    onSession: (sid) => updateState(id, { sceneSession: sid }),
  });
}

/** Lanjutkan job Scene Builder yang terhenti (gagal karena koneksi, dashboard restart, dll.) dari langkah terakhir. Tidak dicatat sebagai feedback owner. */
export function continueScenes(id: string) {
  const state = getState(id);
  if (!state?.sceneSession) throw new Error('Belum ada sesi Scene Builder untuk dilanjutkan.');
  assertAgentAllowed(id);
  if (state.job?.status !== 'error' || !SCENE_JOBS.includes(state.job.name)) throw new Error('Tidak ada job adegan yang terhenti.');
  // Budget mengikuti job yang terhenti: buat adegan $16, revisi $8.
  const budget = state.job.name === 'scene-builder' ? 16 : 8;
  startClaudeJob(id, 'scene-lanjut', CONTINUE_PROMPT, {
    allowedTools: allowedTools(id),
    model: AGENT_MODEL['scene-builder'].model,
    effort: AGENT_MODEL['scene-builder'].effort,
    maxBudgetUsd: budget,
    after: PREVIEW,
    // Tidak diketahui shot mana yang sempat diubah sebelum terhenti → anggap semua.
    onSuccess: () => invalidateClips(id),
    resume: state.sceneSession,
    agent: 'scene-builder',
    onSession: (sid) => updateState(id, { sceneSession: sid }),
  });
}

/** Catatan revisi: umum (semua shot) + per shot. Teks gabungan dipakai juga untuk feedback.jsonl. */
export function revisionText(note: string, shotNotes: Record<string, string> = {}) {
  const per = Object.entries(shotNotes).filter(([, n]) => n.trim()).sort(([a], [b]) => a.localeCompare(b));
  return [...per.map(([sid, n]) => `[shot ${sid}] ${n.trim()}`), ...(note.trim() ? [`[umum] ${note.trim()}`] : [])].join('\n');
}

export function reviseScenes(id: string, note: string, shotNotes: Record<string, string> = {}) {
  const state = getState(id);
  if (!state?.sceneSession) throw new Error('Belum ada sesi Scene Builder untuk direvisi. Buat adegan dulu.');
  assertAgentAllowed(id);
  const sb = getStoryboard(id) as SB | null;
  const shots = Object.fromEntries((sb?.shots ?? []).map((s) => [s.id, s]));
  const per = Object.entries(shotNotes).filter(([sid, n]) => n.trim() && shots[sid]).sort(([a], [b]) => a.localeCompare(b));
  if (!note.trim() && !per.length) throw new Error('Tulis catatan revisi dulu.');
  const preset = (sid: string) => {
    const r = shots[sid].remotion as { composition?: string; props?: { shot?: string } } | undefined;
    return r ? ` (${r.composition}${r.props?.shot ? `, preset "${r.props.shot}"` : ''})` : '';
  };
  const ids = per.map(([sid]) => sid);
  // Catatan umum bisa mengenai bagian bersama (latar, material, karakter) → still semua shot dirender ulang.
  const stillCmd = note.trim() ? `npm --prefix pipeline run still -- --video ${id}` : `npm --prefix pipeline run still -- --video ${id} --shots ${ids.join(',')}`;
  const prompt = `REVISI DARI OWNER untuk adegan video "${id}":
${per.length ? `\nPER SHOT (ubah HANYA shot yang disebut; jangan mengubah tampilan shot lain. Kalau perubahan harus menyentuh kode bersama yang dipakai shot lain, buat bersyarat per preset):\n${per.map(([sid, n]) => `- Shot ${sid}${preset(sid)}: ${n.trim()}`).join('\n')}\n` : ''}${note.trim() ? `\nUMUM (berlaku untuk seluruh adegan):\n${note.trim()}\n` : ''}
Perbaiki adegan sesuai catatan (tetap ikuti remotion/SCENE_GUIDE.md; ${gayaOf(state) === 'realistis' ? 'gaya REALISTIS: tokoh tetap komponen realistis dari library' : 'gaya KARTUN: tokoh tetap komponen kartun dari library'}), jalankan typecheck, render ulang still (${stillCmd}), lihat still DAN lembar kontak gerak (videos/${id}/output/stills/kontak/<shot>.jpg, cek tidak ada yang menembus/meloncat di semua frame), lalu ringkas perubahan per shot dalam bahasa Indonesia.`;
  startClaudeJob(id, 'scene-revisi', prompt, {
    allowedTools: allowedTools(id),
    model: AGENT_MODEL['scene-builder'].model,
    effort: AGENT_MODEL['scene-builder'].effort,
    maxBudgetUsd: 8,
    after: PREVIEW,
    // Catatan umum → semua shot bisa berubah; hanya per shot → klip shot itu saja.
    onSuccess: () => invalidateClips(id, note.trim() ? [] : ids),
    resume: state.sceneSession,
    agent: 'scene-builder',
    onSession: (sid) => updateState(id, { sceneSession: sid }),
  });
}
