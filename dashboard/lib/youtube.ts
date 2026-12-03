// Upload otomatis ke YouTube lewat YouTube Data API v3 (resmi, OAuth akun channel sendiri).
//   Kredensial OAuth: pipeline/.env → YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET (Google Cloud, tipe "Web application",
//                     redirect URI http://localhost:3000/api/youtube/callback). Panduan: docs/produksi/upload-youtube.md
//   Token:            data/rahasia/youtube.json (refresh token + channel yang terhubung; jangan dibagikan, ditolak untuk Asisten)
// Kebijakan per 29 Nov 2026: sejak 2 Nov 2026 upload dari proyek API yang belum diaudit TIDAK lagi dikunci private;
// 1 upload ≈ 100 unit kuota (bucket sendiri). Selalu set privacyStatus & hasPaidProductPlacement eksplisit.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { markPost } from './jadwal';
import { startTask } from './jobs';
import { ROOT, getChannel, getScript, getState, readJson, videoPath } from './store';
import { parseWib, wib } from './time';

const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'];
const TOKEN_FILE = path.join(ROOT, 'data', 'rahasia', 'youtube.json');
const ENV_FILE = path.join(ROOT, 'pipeline', '.env');
/** Ukuran potongan resumable upload (kelipatan 256 KB). Video kita 20–45 MB → 3–6 potongan, progres terlihat. */
const CHUNK = 8 * 1024 * 1024;
/** Jadwal tayang minimal sekian menit dari sekarang; kalau lebih dekat/lewat → langsung publik. */
const MIN_SCHEDULE_MIN = 10;

type Token = {
  refresh_token: string;
  access_token?: string;
  /** epoch ms */
  expiry?: number;
  channel?: { id: string; title: string; handle?: string };
  connectedAt?: string;
};

function env(): Record<string, string> {
  try {
    return Object.fromEntries(
      fs
        .readFileSync(ENV_FILE, 'utf8')
        .split('\n')
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter((m): m is RegExpMatchArray => !!m)
        .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
    );
  } catch {
    return {};
  }
}
const creds = () => {
  const e = env();
  return { id: e.YOUTUBE_CLIENT_ID || '', secret: e.YOUTUBE_CLIENT_SECRET || '' };
};
const readToken = () => readJson<Token | null>(TOKEN_FILE, null);
function writeToken(t: Token) {
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2), { mode: 0o600 });
}

const norm = (h?: string) => (h ?? '').replace(/^@/, '').toLowerCase();
/** Handle channel YouTube di data/channel.json (halaman Akun & channel). */
const expectedHandle = () => norm(getChannel().accounts.find((a) => a.platform === 'youtube')?.handle);

export type YoutubeStatus = {
  configured: boolean;
  connected: boolean;
  channel?: { title: string; handle?: string };
  /** channel yang terhubung bukan channel di Akun & channel → upload ditolak */
  mismatch?: boolean;
  expected?: string;
};
export function youtubeStatus(): YoutubeStatus {
  const c = creds();
  const t = readToken();
  const expected = expectedHandle();
  const mismatch = !!t?.channel && !!expected && norm(t.channel.handle) !== expected;
  return { configured: !!(c.id && c.secret), connected: !!t?.refresh_token, channel: t?.channel, mismatch, expected: expected ? `@${expected}` : undefined };
}

// ---- OAuth ----------------------------------------------------------------------------------
export const redirectUri = (origin: string) => `${origin}/api/youtube/callback`;

export function authUrl(origin: string) {
  const c = creds();
  if (!c.id || !c.secret) throw new Error('YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET belum diisi di pipeline/.env');
  const state = crypto.randomBytes(16).toString('hex');
  const q = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // supaya refresh token selalu diberikan
    include_granted_scopes: 'true',
    state,
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
}

async function tokenRequest(body: Record<string, string>) {
  const c = creds();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }),
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === 'invalid_grant') throw new Error('Izin YouTube kedaluwarsa/dicabut. Hubungkan ulang akun YouTube.');
    throw new Error(`Token Google gagal: ${j.error_description || j.error || res.status}`);
  }
  return j as { access_token: string; refresh_token?: string; expires_in: number };
}

async function fetchChannel(accessToken: string) {
  const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(30_000) });
  const j = (await res.json()) as { items?: { id: string; snippet: { title: string; customUrl?: string } }[]; error?: { message: string } };
  if (!res.ok) throw new Error(`Gagal membaca channel: ${j.error?.message ?? res.status}`);
  const ch = j.items?.[0];
  if (!ch) throw new Error('Akun Google ini belum punya channel YouTube. Saat login, pilih akun/channel yang terdaftar di Akun & channel.');
  return { id: ch.id, title: ch.snippet.title, handle: ch.snippet.customUrl };
}

/** Tukar kode OAuth → refresh token, lalu simpan beserta channel yang terhubung. */
export async function handleCallback(origin: string, code: string) {
  const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(origin) });
  const old = readToken();
  const refresh = t.refresh_token || old?.refresh_token;
  if (!refresh) throw new Error('Google tidak memberi refresh token. Cabut akses aplikasi di myaccount.google.com/permissions lalu hubungkan ulang.');
  const channel = await fetchChannel(t.access_token);
  writeToken({ refresh_token: refresh, access_token: t.access_token, expiry: Date.now() + t.expires_in * 1000, channel, connectedAt: wib() });
  return youtubeStatus();
}

export function disconnect() {
  fs.rmSync(TOKEN_FILE, { force: true });
}

async function accessToken(force = false) {
  const t = readToken();
  if (!t?.refresh_token) throw new Error('Akun YouTube belum dihubungkan');
  if (!force && t.access_token && t.expiry && t.expiry - Date.now() > 60_000) return t.access_token;
  const n = await tokenRequest({ refresh_token: t.refresh_token, grant_type: 'refresh_token' });
  writeToken({ ...t, access_token: n.access_token, expiry: Date.now() + n.expires_in * 1000 });
  return n.access_token;
}

// ---- Metadata -----------------------------------------------------------------------------
/** Rencana upload: judul/deskripsi/tag dari script.youtube (sama dengan caption kit upload), jadwal dari publish.at. */
export function uploadPlan(id: string, captions: { title?: string; text: string }) {
  const st = getState(id);
  if (!st) throw new Error('Video tidak ditemukan');
  const title = (captions.title || st.title).replace(/[<>]/g, '').trim().slice(0, 100);
  const description = captions.text.replace(/[<>]/g, '').slice(0, 5000);
  const tags = (getScript(id)?.youtube?.hashtags ?? []).map((h) => h.replace(/^#+/, '')).filter((h) => h && h.toLowerCase() !== 'howthingswork');
  const at = st.publish?.at;
  const scheduled = !!at && parseWib(at).getTime() - Date.now() > MIN_SCHEDULE_MIN * 60_000;
  return { title, description, tags, publishAt: scheduled ? at! : null };
}

// ---- Upload (job background) ---------------------------------------------------------------
type Uploaded = { id: string; status?: { uploadStatus?: string; privacyStatus?: string; publishAt?: string; rejectionReason?: string; failureReason?: string } };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTransient = (e: unknown) => {
  const m = e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e);
  return /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|network|aborted|timeout|\b5\d\d\b/i.test(m);
};

/** Mulai job upload. Ditolak kalau YouTube sudah tercatat tayang, file final belum ada, atau channel tidak cocok. */
export function startYoutubeUpload(id: string, captions: { title?: string; text: string }) {
  const s = youtubeStatus();
  if (!s.configured) throw new Error('Kredensial OAuth YouTube belum diisi di pipeline/.env');
  if (!s.connected) throw new Error('Akun YouTube belum dihubungkan');
  if (s.mismatch) throw new Error(`Channel yang terhubung (${s.channel?.handle ?? s.channel?.title}) bukan ${s.expected}. Putuskan lalu hubungkan ulang dengan channel yang benar.`);
  const st = getState(id);
  if (!st) throw new Error('Video tidak ditemukan');
  if (st.step !== 'publish' && st.step !== 'done') throw new Error('Video belum lolos Review (Gate 4)');
  if (st.publish?.posts?.youtube) throw new Error('YouTube sudah tercatat tayang untuk video ini (batalkan catatannya dulu kalau memang mau upload ulang)');
  const file = videoPath(id, 'output', 'final.mp4');
  if (!fs.existsSync(file)) throw new Error('output/final.mp4 belum ada');
  const plan = uploadPlan(id, captions);

  startTask(id, 'upload-youtube', async ({ log, step }) => {
    const size = fs.statSync(file).size;
    log(`Channel: ${s.channel?.title} (${s.channel?.handle ?? '-'})`);
    log(`Judul: ${plan.title}`);
    log(`Tag: ${plan.tags.join(', ') || '-'}`);
    log(plan.publishAt ? `Jadwal tayang: ${plan.publishAt} WIB (private → publik otomatis oleh YouTube)` : 'Tanpa jadwal di masa depan → langsung publik');
    log(`File: output/final.mp4 (${(size / 1e6).toFixed(1)} MB)`);

    const meta = {
      snippet: { title: plan.title, description: plan.description, tags: plan.tags, categoryId: '27', defaultLanguage: 'id', defaultAudioLanguage: 'id' },
      status: {
        privacyStatus: plan.publishAt ? 'private' : 'public',
        ...(plan.publishAt ? { publishAt: parseWib(plan.publishAt).toISOString() } : {}),
        selfDeclaredMadeForKids: false,
        embeddable: true,
      },
      paidProductPlacementDetails: { hasPaidProductPlacement: false },
    };

    step('Menyiapkan upload');
    const init = async (tok: string) =>
      fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status,paidProductPlacementDetails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
        body: JSON.stringify(meta),
        signal: AbortSignal.timeout(60_000),
      });
    let res = await init(await accessToken());
    if (res.status === 401) res = await init(await accessToken(true));
    if (!res.ok) throw new Error(`YouTube menolak permintaan upload (${res.status}): ${await apiError(res)}`);
    const session = res.headers.get('location');
    if (!session) throw new Error('YouTube tidak memberi alamat sesi upload');

    const fd = fs.openSync(file, 'r');
    let offset = 0;
    let result: Uploaded | null = null;
    let fails = 0;
    try {
      while (!result) {
        try {
          const end = Math.min(offset + CHUNK, size);
          const buf = Buffer.alloc(end - offset);
          fs.readSync(fd, buf, 0, buf.length, offset);
          step(`Mengunggah ${Math.round((offset / size) * 100)}%`);
          const r = await fetch(session, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Length': String(buf.length), 'Content-Range': `bytes ${offset}-${end - 1}/${size}` },
            body: buf,
            signal: AbortSignal.timeout(5 * 60_000),
          });
          if (r.status === 308) {
            offset = nextOffset(r);
            fails = 0;
          } else if (r.ok) result = (await r.json()) as Uploaded;
          else if (r.status >= 500 || r.status === 401) throw new Error(`HTTP ${r.status}`);
          else throw new Error(`Upload ditolak (${r.status}): ${await apiError(r)}`);
        } catch (e) {
          if (!isTransient(e) || ++fails > 6) throw e;
          const wait = Math.min(60, 5 * 2 ** (fails - 1));
          log(`⚠ Koneksi bermasalah (${e instanceof Error ? e.message : e}); coba lagi dalam ${wait} dtk (${fails}/6)`);
          step(`Koneksi bermasalah, coba lagi (${fails}/6)`);
          await sleep(wait * 1000);
          // tanya YouTube sudah sampai byte ke berapa, lalu lanjut dari situ
          const q = await fetch(session, { method: 'PUT', headers: { Authorization: `Bearer ${await accessToken(true)}`, 'Content-Length': '0', 'Content-Range': `bytes */${size}` }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
          if (q?.status === 308) offset = nextOffset(q);
          else if (q?.ok) result = (await q.json()) as Uploaded;
        }
      }
    } finally {
      fs.closeSync(fd);
    }

    const url = `https://www.youtube.com/shorts/${result.id}`;
    log(`✓ Terunggah: ${url}`);
    log(`Status YouTube: upload=${result.status?.uploadStatus ?? '?'}, privasi=${result.status?.privacyStatus ?? '?'}${result.status?.publishAt ? `, jadwal=${result.status.publishAt}` : ''}`);
    if (result.status?.rejectionReason || result.status?.failureReason) log(`⚠ YouTube: ${result.status.rejectionReason ?? result.status.failureReason}`);
    if (!plan.publishAt && result.status?.privacyStatus && result.status.privacyStatus !== 'public') log('⚠ Video tidak publik walau diminta publik. Cek pengaturan channel di YouTube Studio.');
    step('Mencatat tayang');
    await markPost(id, 'youtube', true, url, { url, at: plan.publishAt ? `${plan.publishAt}:00` : wib(), src: 'api', videoId: result.id, terjadwal: !!plan.publishAt });
  });
}

function nextOffset(r: Response) {
  const range = r.headers.get('range'); // "bytes=0-8388607"
  const m = range?.match(/-(\d+)$/);
  return m ? Number(m[1]) + 1 : 0;
}

async function apiError(r: Response) {
  const t = await r.text().catch(() => '');
  try {
    const j = JSON.parse(t) as { error?: { message?: string; errors?: { reason?: string }[] } };
    const reason = j.error?.errors?.[0]?.reason;
    if (reason === 'quotaExceeded') return 'kuota harian YouTube API habis (reset tengah malam waktu Pasifik ≈ 14:00/15:00 WIB)';
    if (reason === 'uploadLimitExceeded') return 'batas upload harian channel tercapai';
    return `${j.error?.message ?? t}${reason ? ` [${reason}]` : ''}`;
  } catch {
    return t.slice(0, 300) || r.statusText;
  }
}

/** Halaman HTML sederhana untuk error OAuth (route /api/youtube/auth & callback). */
export function errorPage(msg: string, back: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>YouTube</title><body style="font-family:system-ui;max-width:560px;margin:60px auto;padding:0 16px"><h2>Gagal menghubungkan YouTube</h2><p>${esc(msg)}</p><p><a href="${esc(back)}">← Kembali ke dashboard</a></p></body>`,
    { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}
