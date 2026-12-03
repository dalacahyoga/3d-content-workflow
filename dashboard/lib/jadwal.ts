// Jadwal upload (MVP, manual): jam tayang + catatan posting per platform.
//   data/jadwal.json          pengaturan slot jam default (mis. ["18:00"])
//   videos/<id>/state.json    field `publish`: { at?: "YYYY-MM-DDTHH:mm" (WIB), posts: { youtube: { url, at }, … } }
// Upload tetap manual; halaman ini menyiapkan bahan (file + caption) dan mencatat yang sudah tayang.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fileExists, getChannel, getScript, getState, listVideos, readJson, updateState, writeJson, type Platform, type VideoState } from './store';
import { wib } from './time';
import { startYoutubeUpload, youtubeStatus } from './youtube';

export const PLATFORMS: Platform[] = ['youtube', 'tiktok', 'instagram', 'facebook'];
/** `src`: dari mana `at` didapat. link = dibaca dari link postingan (akurat), ig = perkiraan dari jam IG (FB tidak bisa dibaca tanpa login),
 *  manual = jam saat ditandai, api = diupload otomatis dari dashboard (lib/youtube.ts; `at` = jam tayang/jadwal, `terjadwal` = publishAt di YouTube). */
export type Post = { url?: string; at: string; src?: 'link' | 'ig' | 'manual' | 'api'; videoId?: string; terjadwal?: boolean };
export type Publish = { at?: string; posts?: Partial<Record<Platform, Post>> };
/** slots = jam default tiap hari; lewati = slot tanggal tertentu yang disembunyikan ("YYYY-MM-DDTHH:mm", mis. owner
 *  tidak mau tayang jam itu khusus hari itu); slot yang sudah berisi video tetap tampil. */
export type JadwalSettings = { slots: string[]; lewati?: string[] };

const SETTINGS = path.join(ROOT, 'data', 'jadwal.json');
const DEFAULT: JadwalSettings = { slots: ['18:00'] };
const now = () => wib();

export const getSettings = (): JadwalSettings => ({ ...DEFAULT, ...readJson<Partial<JadwalSettings>>(SETTINGS, {}) });
export function saveSlots(slots: string[]) {
  const clean = [...new Set(slots.map((s) => s.trim()).filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)))].sort();
  if (!clean.length) throw new Error('Minimal satu jam slot (format HH:MM)');
  const next = { ...getSettings(), slots: clean };
  writeJson(SETTINGS, next);
  return next;
}

/** Semua platform maksimal 5 hashtag, sama persis: #namachannel, lalu hashtag topik. */
const MAX_TAGS = 5;
const DROP_TAGS = ['#howthingswork'];
const GENERIC_TAGS = ['#namachannel'];
function tags5(tags: string[]): string[] {
  const all = [...new Set(tags.map((t) => '#' + t.replace(/^#+/, '').toLowerCase()).filter((t) => t !== '#' && !DROP_TAGS.includes(t)))];
  const topik = all.filter((t) => !GENERIC_TAGS.includes(t));
  const umum = all.filter((t) => GENERIC_TAGS.includes(t) && t !== '#namachannel');
  return ['#namachannel', ...topik, ...umum].slice(0, MAX_TAGS);
}

/** Caption per platform dari script.youtube (judul + deskripsi + hashtag). */
function captions(id: string, title: string) {
  const yt = getScript(id)?.youtube;
  const t = yt?.title || title;
  const tags = tags5(yt?.hashtags ?? ['#namachannel']).join(' ');
  const desc = yt?.description ?? '';
  // format docs/konten/panduan.md §7.
  const body = [desc, tags].filter(Boolean).join('\n\n');
  const social = [t, tags].filter(Boolean).join('\n\n');
    return {
    youtube: { title: t, text: body },
    tiktok: { text: social },
    instagram: { text: social },
    facebook: { text: social },
  } satisfies Record<Platform, { title?: string; text: string }>;
}

export type JadwalVideo = {
  id: string;
  title: string;
  step: VideoState['step'];
  hasFinal: boolean;
  publish: Publish;
  captions: ReturnType<typeof captions>;
  /** job yang sedang/terakhir berjalan (untuk progres upload otomatis) */
  job: { name: string; status: string; step?: string; error?: string } | null;
  cover: CoverInfo;
};

/** Cover upload (pipeline/scripts/cover.mjs): output/cover.jpg + pengaturan videos/<id>/cover.json.
 *  `v` = waktu ubah file (cache-bust gambar), null = belum dibuat; `shots` = still yang bisa dipilih. */
export type CoverInfo = { v: number | null; shot: string; lines: string[]; shots: string[] };

function coverInfo(id: string): CoverInfo {
  const dir = path.join(ROOT, 'videos', id);
  const cfg = readJson<{ shot?: string; lines?: string[] }>(path.join(dir, 'cover.json'), {});
  let shots: string[] = [];
  try {
    shots = fs.readdirSync(path.join(dir, 'output', 'stills')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
  } catch {}
  let v: number | null = null;
  try {
    v = Math.round(fs.statSync(path.join(dir, 'output', 'cover.jpg')).mtimeMs);
  } catch {}
  return { v, shot: cfg.shot ?? shots[0] ?? '01', lines: cfg.lines ?? [], shots };
}

/** Simpan teks/shot cover lalu buat ulang output/cover.jpg (cepat, ±1 dtk, tanpa job). */
export function saveCover(id: string, shot: string, lines: string[]) {
  if (!getState(id)) throw new Error('Video tidak ditemukan');
  const clean = lines.map((l) => l.trim().toUpperCase()).filter(Boolean).slice(0, 3);
  if (!clean.length) throw new Error('Teks cover kosong');
  if (!/^\d{2}$/.test(shot)) throw new Error('Shot tidak valid');
  writeJson(path.join(ROOT, 'videos', id, 'cover.json'), { shot, lines: clean });
  try {
    execFileSync('node', ['scripts/cover.mjs', '--video', id], { cwd: path.join(ROOT, 'pipeline'), stdio: 'pipe' });
  } catch (e) {
    const err = e as { stderr?: Buffer; message: string };
    throw new Error(err.stderr?.toString().trim() || err.message);
  }
}

/** Video yang relevan untuk jadwal: siap tayang (publish), sudah tayang (done), atau sudah dijadwalkan. */
export function listJadwal() {
  const videos: JadwalVideo[] = listVideos()
    .map((v) => ({ v, p: v.publish ?? {} }))
    .filter(({ v, p }) => v.step === 'publish' || v.step === 'done' || p.at)
    .map(({ v, p }) => ({
      id: v.id,
      title: v.title,
      step: v.step,
      hasFinal: fileExists(v.id, 'output', 'final.mp4'),
      publish: p,
      captions: captions(v.id, v.title),
      job: v.job ? { name: v.job.name, status: v.job.status, step: v.job.step, error: v.job.error } : null,
      cover: coverInfo(v.id),
    }));
  const accounts = getChannel().accounts.map(({ platform, status, handle, url }) => ({ platform, status, handle, url }));
  return { settings: getSettings(), videos, accounts, youtube: youtubeStatus() };
}

/** Upload otomatis ke YouTube (lib/youtube.ts) memakai caption yang sama dengan kit upload. */
export function uploadYoutube(id: string) {
  const v = getState(id);
  if (!v) throw new Error('Video tidak ditemukan');
  startYoutubeUpload(id, captions(id, v.title).youtube);
}

const getPublish = (id: string): Publish => structuredClone(getState(id)?.publish ?? {});
const save = (id: string, p: Publish) => updateState(id, { publish: p });

export function schedule(id: string, at: string | null) {
  if (at !== null && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) throw new Error('Format waktu tidak valid');
  const p = getPublish(id);
  if (at) p.at = at;
  else delete p.at;
  return save(id, p);
}

// ---- Jam posting dari link --------------------------------------------------------------
const IG_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const IG_EPOCH_MS = BigInt(1314220021721);

/** Baca jam posting (WIB) dari link: TikTok & IG dari ID-nya (ID memuat waktu), YouTube dari halaman publik. FB → null. */
export async function postTimeFromUrl(platform: Platform, url: string): Promise<string | null> {
  try {
    if (platform === 'tiktok') {
      const m = url.match(/\/video\/(\d{15,})/);
      return m ? wib(Number(BigInt(m[1]) >> BigInt(32)) * 1000) : null;
    }
    if (platform === 'instagram') {
      const m = url.match(/\/(?:reels?|p|tv)\/([A-Za-z0-9_-]{8,})/);
      if (!m) return null;
      let n = BigInt(0);
      for (const ch of m[1].slice(0, 11)) n = n * BigInt(64) + BigInt(IG_ALPHABET.indexOf(ch));
      return wib(Number((n >> BigInt(23)) + IG_EPOCH_MS));
    }
    if (platform === 'youtube') {
      const m = url.match(/(?:shorts\/|[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      if (!m) return null;
      const res = await fetch(`https://www.youtube.com/shorts/${m[1]}`, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(15000) });
      const d = (await res.text()).match(/"(?:publishDate|uploadDate)":"([^"]+)"/);
      return d ? wib(new Date(d[1])) : null;
    }
  } catch {
    /* jaringan/format tidak dikenal → pakai jam manual */
  }
  return null;
}

/** Tandai/ batalkan tayang di satu platform. Jam posting dibaca dari link kalau bisa. Kalau semua platform akun aktif sudah tayang → step `done`. */
export async function markPost(id: string, platform: Platform, done: boolean, url?: string, known?: Post) {
  if (!PLATFORMS.includes(platform)) throw new Error('Platform tidak valid');
  const p = getPublish(id);
  const active = getChannel().accounts.filter((a) => a.status === 'active').map((a) => a.platform);
  const allPosted = (ps: Publish['posts'] = {}) => active.length > 0 && active.every((pl) => ps[pl]);
  const wasAll = allPosted(p.posts);
  const posts = { ...(p.posts ?? {}) };
  if (done && known) posts[platform] = known;
  else if (done) {
    const u = url?.trim() || posts[platform]?.url || undefined;
    const fromLink = u ? await postTimeFromUrl(platform, u) : null;
    posts[platform] = fromLink ? { url: u, at: fromLink, src: 'link' } : { url: u, at: posts[platform]?.at ?? now(), src: posts[platform]?.src ?? 'manual' };
  } else delete posts[platform];
  // FB tidak bisa dibaca tanpa login: kalau jamnya bukan dari link, ikuti jam IG (Reels dibagikan dari IG)
  if (posts.facebook && posts.facebook.src !== 'link' && posts.instagram?.src === 'link') posts.facebook = { ...posts.facebook, at: posts.instagram.at, src: 'ig' };
  // jam tayang video = posting paling awal yang jamnya akurat (dari link atau upload otomatis)
  const real = Object.values(posts).filter((x): x is Post => !!x && (x.src === 'link' || x.src === 'api')).map((x) => x.at).sort();
  if (real.length) p.at = real[0].slice(0, 16);
  p.posts = posts;
  const st = save(id, p);
  const all = allPosted(posts);
  if (all && st.step === 'publish') return updateState(id, { step: 'done' });
  // batal tayang di video yang tadinya selesai karena semua platform tercatat → kembali siap tayang
  if (wasAll && !all && st.step === 'done') return updateState(id, { step: 'publish' });
  return st;
}
