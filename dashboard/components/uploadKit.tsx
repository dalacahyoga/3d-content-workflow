'use client';
// Kit upload 4 platform (YouTube, TikTok, Instagram, Facebook): dipakai halaman Jadwal upload & tab Upload di halaman video.
// Data: GET/POST /api/jadwal (lib/jadwal.ts).
import { Download, ExternalLink, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import PlatformIcon from './PlatformIcon';
import { Badge, Button, CopyButton } from './ui';
import { parseWib } from '@/lib/time';

export type Platform = 'youtube' | 'tiktok' | 'instagram' | 'facebook';
export type Post = { url?: string; at: string; src?: 'link' | 'ig' | 'manual' | 'api'; videoId?: string; terjadwal?: boolean };
export type Video = {
  id: string;
  title: string;
  step: string;
  hasFinal: boolean;
  publish: { at?: string; posts?: Partial<Record<Platform, Post>> };
  captions: Record<Platform, { title?: string; text: string }>;
  job: { name: string; status: string; step?: string; error?: string } | null;
  /** Cover (lib/jadwal.ts · coverInfo): v = waktu ubah output/cover.jpg (null = belum ada) */
  cover: { v: number | null; shot: string; lines: string[]; shots: string[] };
};
/** Status upload otomatis YouTube (lib/youtube.ts · youtubeStatus). */
export type YoutubeStatus = { configured: boolean; connected: boolean; channel?: { title: string; handle?: string }; mismatch?: boolean; expected?: string };
export type Account = { platform: Platform; status: 'active' | 'pending'; handle: string; url: string };
export type Data = { settings: { slots: string[]; lewati?: string[] }; videos: Video[]; accounts: Account[]; youtube?: YoutubeStatus };

export const PLATFORMS: Platform[] = ['youtube', 'tiktok', 'instagram', 'facebook'];
export const PL: Record<Platform, { label: string; bg: string; upload: string; tips: string[] }> = {
  youtube: { label: 'YouTube Shorts', bg: '#ff0033', upload: 'https://studio.youtube.com', tips: [] },
  tiktok: { label: 'TikTok', bg: '#111111', upload: 'https://www.tiktok.com/tiktokstudio/upload', tips: [] },
  instagram: { label: 'Instagram Reels', bg: 'linear-gradient(45deg,#f58529,#dd2a7b 50%,#8134af)', upload: 'https://www.instagram.com', tips: ['Pastikan "Bagikan ke Facebook" menyala'] },
  facebook: { label: 'Facebook Reels', bg: '#1877f2', upload: 'https://www.facebook.com', tips: ['Cek Page ±30 menit setelah posting IG', 'Kalau Reels tidak muncul, upload manual lewat app Facebook'] },
};

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtDay = (d: Date) => d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtAt = (at: string) => {
  const d = parseWib(at);
  return `${d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })}, ${at.slice(11, 16)} WIB`;
};
export const shortId = (id: string) => id.slice(0, 2);
export const file = (id: string, p: string) => `/api/files/${id}/${p}`;
export const linkBtn = 'inline-flex items-center gap-2 rounded-[9px] border border-line bg-panel px-3 py-1.5 text-[13px] font-semibold hover:border-accent hover:text-accent';
export const input = 'rounded-lg border border-line bg-panel px-3 py-1.5 text-sm';

/** Platform yang dihitung untuk status "tayang semua" = akun aktif. */
export const activePlatforms = (d: Data) => {
  const a = d.accounts.filter((x) => x.status === 'active').map((x) => x.platform);
  return a.length ? a : PLATFORMS;
};
export const postedCount = (v: Video, pls: Platform[]) => pls.filter((p) => v.publish.posts?.[p]).length;

// ---- Cover upload (pipeline/scripts/cover.mjs) -------------------------------------------
/** Teks pertanyaan + frame still; dipasang manual sebagai cover di IG/TikTok/FB (YouTube Shorts: pilih frame). */
function CoverEditor({ v, busy, post }: { v: Video; busy: string | null; post: (body: object, key?: string) => void }) {
  const init = () => [v.cover.lines[0] ?? '', v.cover.lines[1] ?? ''];
  const [lines, setLines] = useState(init);
  const [shot, setShot] = useState(v.cover.shot);
  useEffect(() => {
    setLines(init());
    setShot(v.cover.shot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id, v.cover.v]);
  const changed = shot !== v.cover.shot || lines.join('|') !== init().join('|') || !v.cover.v;
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-muted">Cover</div>
      <div className="flex gap-2">
        {v.cover.v ? (
          <a href={file(v.id, `output/cover.jpg?v=${v.cover.v}`)} target="_blank" rel="noreferrer" className="shrink-0">
            <img src={file(v.id, `output/cover.jpg?v=${v.cover.v}`)} alt="Cover" className="aspect-[9/16] w-20 rounded-lg bg-black object-cover" />
          </a>
        ) : (
          <div className="grid aspect-[9/16] w-20 shrink-0 place-items-center rounded-lg bg-panel-2 text-center text-[11px] text-muted">Belum ada</div>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          {lines.map((l, i) => (
            <input key={i} className={`${input} w-full uppercase`} placeholder={`Baris ${i + 1}`} value={l} onChange={(e) => setLines(lines.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          {v.cover.shots.length > 0 && (
            <select className={`${input} w-full`} value={shot} onChange={(e) => setShot(e.target.value)} title="Frame dari still shot">
              {v.cover.shots.map((s) => <option key={s} value={s}>Shot {s}</option>)}
            </select>
          )}
        </div>
      </div>
      <Button variant="primary" disabled={!changed || !lines.some((l) => l.trim()) || !v.cover.shots.length} busy={busy === 'cover'} onClick={() => post({ action: 'cover', id: v.id, shot, lines }, 'cover')}>
        {v.cover.v ? 'Buat ulang cover' : 'Buat cover'}
      </Button>
    </div>
  );
}

// ---- Kit upload per video ---------------------------------------------------------------
export function Kit({ v, data, pls, busy, onClose, post }: { v: Video; data: Data; pls: Platform[]; busy: string | null; onClose?: () => void; post: (body: object, key?: string) => void }) {
  const [at, setAt] = useState(v.publish.at ?? '');
  useEffect(() => setAt(v.publish.at ?? ''), [v.id, v.publish.at]);
  const n = postedCount(v, pls);
  // pantau progres upload otomatis (job background di server)
  const uploading = v.job?.status === 'running' && v.job.name === 'upload-youtube';
  useEffect(() => {
    if (!uploading) return;
    const t = setInterval(() => post({ action: 'refresh' }, 'poll'), 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploading, v.id]);

  return (
    <section className="rounded-xl border border-line bg-panel shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold"><span className="font-mono text-muted">{shortId(v.id)}</span> {v.title}</h2>
        <Badge tone={n === pls.length ? 'ok' : n ? 'accent' : 'muted'}>{n}/{pls.length} platform tayang</Badge>
        {onClose && <Link href={`/videos/${v.id}`} className="text-xs text-accent hover:underline">Buka video</Link>}
        {onClose && <button title="Tutup" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-panel-2"><X className="size-4" /></button>}
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          {v.hasFinal ? <video src={file(v.id, 'output/final.mp4')} controls playsInline className="aspect-[9/16] w-full rounded-xl bg-black" /> : <div className="grid aspect-[9/16] place-items-center rounded-xl bg-panel-2 text-sm text-muted">Video final belum ada</div>}
          <div className="flex flex-wrap gap-2">
            {v.hasFinal && <a className={linkBtn} href={file(v.id, 'output/final.mp4')} download={`${v.id}.mp4`}><Download className="size-3.5" /> Video</a>}
            {v.cover.v && <a className={linkBtn} href={file(v.id, `output/cover.jpg?v=${v.cover.v}`)} download={`${v.id}-cover.jpg`}><Download className="size-3.5" /> Cover</a>}
          </div>
          <CoverEditor v={v} busy={busy} post={post} />
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted">Jam tayang</div>
            <input type="datetime-local" className={`${input} w-full`} value={at} onChange={(e) => setAt(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!at || at === v.publish.at} busy={busy === 'at'} onClick={() => post({ action: 'schedule', id: v.id, at }, 'at')}>Simpan</Button>
              {v.publish.at && <Button variant="ghost" busy={busy === 'unat'} onClick={() => post({ action: 'schedule', id: v.id, at: null }, 'unat')}>Hapus jadwal</Button>}
            </div>
            {v.publish.at && <p className="text-xs text-muted">{fmtAt(v.publish.at)}</p>}
          </div>
        </div>
        <div className="grid min-w-0 gap-3 xl:grid-cols-2">
          {PLATFORMS.map((p) => (
            <PlatformCard key={p} v={v} p={p} acc={data.accounts.find((a) => a.platform === p)} yt={data.youtube} busy={busy} post={post} />
          ))}
        </div>
      </div>
    </section>
  );
}

function PlatformCard({ v, p, acc, yt, busy, post }: { v: Video; p: Platform; acc?: Account; yt?: YoutubeStatus; busy: string | null; post: (body: object, key?: string) => void }) {
  const info = PL[p];
  const done = v.publish.posts?.[p];
  const cap = v.captions[p];
  const [url, setUrl] = useState('');
  const k = `${p}-${v.id}`;
  return (
    <div className={`flex h-full min-w-0 flex-col gap-2 rounded-xl border p-3 ${done ? 'border-ok/50 bg-ok/5' : 'border-line'}`}>
      <div className="flex items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg text-white" style={{ background: info.bg }}><PlatformIcon platform={p} className="size-3.5" /></span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{info.label}</span>
        {acc?.status === 'pending' && <Badge tone="warn">Akun belum aktif</Badge>}
        {done && <Badge tone="ok">✓ Tayang</Badge>}
      </div>
      {cap.title && (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 break-words rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-xs"><span className="text-muted">Judul: </span>{cap.title}</div>
          <CopyButton text={cap.title} label="Copy" />
        </div>
      )}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 whitespace-pre-wrap break-words rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-xs">{cap.text}</div>
        <CopyButton text={cap.text} label="Copy" />
      </div>
      {info.tips.length > 0 && <ul className="space-y-0.5 text-xs text-muted">{info.tips.map((t) => <li key={t}>• {t}</li>)}</ul>}
      {p === 'youtube' && <YoutubeAuto v={v} yt={yt} busy={busy} post={post} />}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {done ? (
          <>
            {done.url ? <a href={done.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">Lihat postingan <ExternalLink className="size-3" /></a> : <span className="text-xs text-muted">Link belum dicatat</span>}
            <span className="text-xs text-muted" title={done.src === 'api' ? 'Diupload otomatis dari dashboard' : done.src === 'link' ? 'Jam dibaca dari link postingan' : done.src === 'ig' ? 'Facebook tidak bisa dibaca tanpa login, jadi pakai jam Instagram' : 'Jam saat ditandai (link tidak bisa dibaca)'}>
              {done.at.slice(0, 16).replace('T', ' ')} WIB{done.src === 'ig' ? ' (≈ jam IG)' : done.src === 'api' ? (done.terjadwal && parseWib(done.at) > new Date() ? ' (terjadwal)' : '') : done.src !== 'link' ? ' (perkiraan)' : ''}
            </span>
            <Button variant="ghost" busy={busy === `un-${k}`} onClick={() => post({ action: 'post', id: v.id, platform: p, done: false }, `un-${k}`)}>Batalkan</Button>
          </>
        ) : (
          <>
            <a className={linkBtn} href={info.upload} target="_blank" rel="noreferrer">Upload <ExternalLink className="size-3" /></a>
            <input className={`${input} min-w-0 flex-1 text-xs`} placeholder="Tempel link postingan" value={url} onChange={(e) => setUrl(e.target.value)} />
            <Button variant="primary" busy={busy === k} onClick={() => post({ action: 'post', id: v.id, platform: p, done: true, url }, k)}>✓ Sudah tayang</Button>
          </>
        )}
      </div>
    </div>
  );
}


// ---- Upload otomatis YouTube (lib/youtube.ts) ---------------------------------------------
function YoutubeAuto({ v, yt, busy, post }: { v: Video; yt?: YoutubeStatus; busy: string | null; post: (body: object, key?: string) => void }) {
  const done = v.publish.posts?.youtube;
  const job = v.job?.name === 'upload-youtube' ? v.job : null;
  const box = 'rounded-lg border border-dashed border-line px-2.5 py-2 text-xs';
  if (!yt?.configured) return <div className={`${box} text-muted`}>Upload otomatis: isi <code>YOUTUBE_CLIENT_ID</code> &amp; <code>YOUTUBE_CLIENT_SECRET</code> di <code>pipeline/.env</code> (panduan: docs/produksi/upload-youtube.md).</div>;
  const back = typeof window === 'undefined' ? '/jadwal' : window.location.pathname + window.location.search;
  if (!yt.connected)
    return (
      <div className={`${box} flex flex-wrap items-center gap-2`}>
        <span className="min-w-0 flex-1 text-muted">Upload otomatis belum terhubung.</span>
        <a className={linkBtn} href={`/api/youtube/auth?back=${encodeURIComponent(back)}`}>Hubungkan YouTube</a>
      </div>
    );
  if (yt.mismatch) return <div className={`${box} border-warn/60 text-warn`}>Channel terhubung <b>{yt.channel?.handle ?? yt.channel?.title}</b> bukan {yt.expected}. Upload otomatis dikunci; putuskan di halaman Akun &amp; channel lalu hubungkan ulang dengan channel yang benar.</div>;
  if (job?.status === 'running') return <div className={`${box} border-accent/60 text-accent`}>⏳ {job.step ?? 'Mengunggah…'}</div>;
  // jadwal di dashboard diubah setelah upload terjadwal → YouTube tidak ikut berubah
  if (done?.src === 'api' && done.terjadwal && v.publish.at && done.at.slice(0, 16) !== v.publish.at)
    return <div className={`${box} border-warn/60 text-warn`}>Jadwal di YouTube tetap {done.at.slice(0, 16).replace('T', ' ')} WIB. Ubah jam tayangnya di YouTube Studio kalau perlu.</div>;
  if (done) return null;
  const at = v.publish.at;
  const scheduled = !!at && parseWib(at).getTime() - Date.now() > 10 * 60_000;
  const when = scheduled ? `terjadwal ${fmtAt(at!)}` : 'langsung publik sekarang';
  const start = () => {
    if (!window.confirm(`Upload "${v.captions.youtube.title ?? v.title}" ke channel ${yt.channel?.title} (${yt.channel?.handle ?? ''}), ${when}?`)) return;
    post({ action: 'upload-youtube', id: v.id }, `yt-${v.id}`);
  };
  return (
    <div className={`${box} flex flex-wrap items-center gap-2`}>
      <span className="min-w-0 flex-1 text-muted">
        Ke <b className="text-text">{yt.channel?.title}</b>, {when}.
        {job?.status === 'error' && <span className="block text-err">Upload terakhir gagal: {job.error}</span>}
      </span>
      <Button variant="primary" disabled={!v.hasFinal} busy={busy === `yt-${v.id}`} onClick={start}>Upload otomatis</Button>
    </div>
  );
}
