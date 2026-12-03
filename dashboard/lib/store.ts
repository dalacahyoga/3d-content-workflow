// Penyimpanan berbasis file: semua data ada di folder project (tanpa database).
//   data/ideas.json          bank ide
//   videos/<id>/state.json   status video di dashboard
//   videos/<id>/script.json  hasil agent script (draft + pilihan hook)
//   videos/<id>/storyboard.json  dipakai pipeline
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(process.cwd(), '..');
export const VIDEOS = path.join(ROOT, 'videos');
const IDEAS = path.join(ROOT, 'data', 'ideas.json');

// ---- Tipe -------------------------------------------------------------------------------
import { STEPS, type Step } from './steps';
import { wib } from './time';
import type { Gaya } from './gaya';
export { STEPS, STEP_LABEL, type Step } from './steps';

export type Idea = { id: string; topic: string; hook: string; wow: string; reuse: string; why: string; status: 'new' | 'approved' | 'rejected'; source: string; createdAt: string; videoId?: string;
  /** gaya yang disarankan Idea Scout (lib/gaya.ts); owner tetap memilih saat Produksi */
  gaya?: Gaya;
  /** alasan saran gaya, singkat */
  gayaWhy?: string;
};
export type Job = {
  name: string;
  status: 'running' | 'done' | 'error';
  startedAt: string;
  endedAt?: string;
  log: string;
  error?: string;
  /** langkah yang sedang dikerjakan (mis. "Render animasi (motion)" atau "Menulis remotion/src/scenes/X.tsx") */
  step?: string;
  stepNo?: number;
  steps?: number;
};
export type VideoState = { id: string; title: string; topic: string; step: Step; createdAt: string; updatedAt: string; job: Job | null; notes?: string; ideaId?: string; sceneSession?: string;
  /** gaya visual (lib/gaya.ts · gayaOf): kosong = kartun. Agent belajar hanya dari video bergaya sama (lib/learning.ts). */
  gaya?: Gaya;
  /** storyboard & adegan ditulis manual lewat sesi Claude Code: tombol & aksi agent storyboard/adegan dikunci (lib/gaya.ts · adeganManual) */
  adeganManual?: boolean;
  /** LAMA (sebelum ada `gaya`): dibaca sebagai gaya realistis + adegan manual */
  eksperimen?: boolean;
  /** jadwal & catatan tayang per platform (lib/jadwal.ts) */
  publish?: { at?: string; posts?: Partial<Record<Platform, { url?: string; at: string }>> };
};
export type Segment = { id: string; label: string; text: string };
export type Script = {
  title: string;
  /** format pilihan Script Writer (docs/konten/panduan.md bagian 2): singkat ≤60 dtk / panjang 60–90 dtk */
  format?: 'singkat' | 'panjang';
  formatWhy?: string;
  hooks: { type: string; text: string }[];
  chosenHook: number;
  segments: Segment[]; // s1 = hook terpilih
  facts: { claim: string; source: string }[];
  youtube: { title: string; description: string; hashtags: string[] };
};

const readJson = <T,>(p: string, fallback: T): T => (fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')) as T) : fallback);
const writeJson = (p: string, data: unknown) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
};
const now = () => wib();

export function safeVideoId(id: string) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('ID video tidak valid');
  return id;
}
export const videoPath = (id: string, ...p: string[]) => path.join(VIDEOS, safeVideoId(id), ...p);

// ---- Ide ----------------------------------------------------------------------------------
export const listIdeas = () => readJson<Idea[]>(IDEAS, []);
export const saveIdeas = (ideas: Idea[]) => writeJson(IDEAS, ideas);
export function addIdeas(items: Omit<Idea, 'id' | 'status' | 'createdAt'>[]) {
  const ideas = listIdeas();
  let n = ideas.reduce((m, i) => Math.max(m, parseInt(i.id.slice(1), 10) || 0), 0);
  for (const it of items) ideas.push({ ...it, id: `i${String(++n).padStart(3, '0')}`, status: 'new', createdAt: now() });
  saveIdeas(ideas);
  return ideas;
}

// ---- Video --------------------------------------------------------------------------------
export function listVideos(): VideoState[] {
  if (!fs.existsSync(VIDEOS)) return [];
  return fs
    .readdirSync(VIDEOS)
    .filter((d) => fs.existsSync(path.join(VIDEOS, d, 'state.json')))
    .map((d) => readJson<VideoState>(path.join(VIDEOS, d, 'state.json'), null as unknown as VideoState))
    .sort((a, b) => a.id.localeCompare(b.id));
}
export const getState = (id: string) => readJson<VideoState | null>(videoPath(id, 'state.json'), null);
export function updateState(id: string, patch: Partial<VideoState>) {
  const s = getState(id);
  if (!s) throw new Error(`Video ${id} tidak ditemukan`);
  const next = { ...s, ...patch, updatedAt: now() };
  writeJson(videoPath(id, 'state.json'), next);
  return next;
}

const slug = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 4).join('-');

export function createVideoFromIdea(ideaId: string, gaya: Gaya = 'kartun') {
  const ideas = listIdeas();
  const idea = ideas.find((i) => i.id === ideaId);
  if (!idea) throw new Error('Ide tidak ditemukan');
  const next = listVideos().reduce((m, v) => Math.max(m, parseInt(v.id, 10) || 0), 0) + 1;
  const id = `${String(next).padStart(2, '0')}-${slug(idea.topic)}`;
  const state: VideoState = { id, title: idea.topic, topic: idea.topic, step: 'script', createdAt: now(), updatedAt: now(), job: null, ideaId, gaya };
  writeJson(videoPath(id, 'state.json'), state);
  idea.status = 'approved';
  idea.videoId = id;
  saveIdeas(ideas);
  return state;
}

export const getScript = (id: string) => readJson<Script | null>(videoPath(id, 'script.json'), null);
export const saveScript = (id: string, s: Script) => writeJson(videoPath(id, 'script.json'), s);
export const getStoryboard = (id: string) => readJson<Record<string, unknown> | null>(videoPath(id, 'storyboard.json'), null);
export const saveStoryboard = (id: string, sb: unknown) => writeJson(videoPath(id, 'storyboard.json'), sb);

/** Script disetujui → tulis segmen ke storyboard + naskah.txt untuk ElevenLabs. */
export function applyScript(id: string, script: Script) {
  const prev = getStoryboard(id) ?? {};
  const sb = { ...prev, id, title: script.youtube.title || script.title, segments: script.segments.map(({ id: sid, label, text }) => ({ id: sid, label, text })) };
  saveStoryboard(id, sb);
  const naskah = script.segments.map((s) => s.text).join(' ');
  fs.mkdirSync(videoPath(id, 'vo'), { recursive: true });
  fs.writeFileSync(videoPath(id, 'vo', 'naskah.txt'), naskah);
  return naskah;
}

export function fileExists(id: string, ...p: string[]) {
  return fs.existsSync(videoPath(id, ...p));
}
export function listFiles(id: string, ...p: string[]) {
  const d = videoPath(id, ...p);
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => !f.startsWith('.')) : [];
}
export const readText = (p: string) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
export { readJson, writeJson };

// ---- Akun & channel (data/channel.json) ---------------------------------------------------
export type Platform = 'youtube' | 'tiktok' | 'instagram' | 'facebook';
export type Account = {
  platform: Platform;
  status: 'active' | 'pending';
  name: string;
  handle: string;
  url: string;
  type: string;
  login: string;
  email?: string;
  phone?: string;
  notes: string;
  todo: { text: string; done: boolean }[];
};
export type Channel = { brand: { name: string; email: string; phone?: string; bio: string; avatar: string }; accounts: Account[] };
const CHANNEL = path.join(ROOT, 'data', 'channel.json');
export const getChannel = () => readJson<Channel>(CHANNEL, { brand: { name: '', email: '', bio: '', avatar: '' }, accounts: [] });
/** Ubah satu akun (field teks / status / centang todo). Platform tidak bisa diganti. */
export function updateAccount(platform: Platform, patch: Partial<Omit<Account, 'platform'>>) {
  const ch = getChannel();
  const acc = ch.accounts.find((a) => a.platform === platform);
  if (!acc) throw new Error(`Akun ${platform} tidak ditemukan`);
  for (const k of ['name', 'handle', 'url', 'type', 'login', 'email', 'phone', 'notes'] as const) if (typeof patch[k] === 'string') acc[k] = patch[k]!.trim();
  if (patch.status === 'active' || patch.status === 'pending') acc.status = patch.status;
  if (Array.isArray(patch.todo)) acc.todo = patch.todo.filter((t) => t && typeof t.text === 'string' && t.text.trim()).map((t) => ({ text: t.text.trim(), done: Boolean(t.done) }));
  acc.handle = acc.handle.replace(/^@/, '');
  writeJson(CHANNEL, ch);
  return ch;
}
