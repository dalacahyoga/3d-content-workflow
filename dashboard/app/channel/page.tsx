'use client';
// Akun & channel: identitas brand + status akun di tiap platform (data/channel.json).
import { AtSign, Check, ExternalLink, Mail, Pencil, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import PlatformIcon from '@/components/PlatformIcon';
import type { YoutubeStatus } from '@/components/uploadKit';
import { Badge, Button, Card, CopyButton, ErrorBox, PageHeader, Skeleton, api, useAction } from '@/components/ui';

type Platform = 'youtube' | 'tiktok' | 'instagram' | 'facebook';
type Todo = { text: string; done: boolean };
type Account = { platform: Platform; status: 'active' | 'pending'; name: string; handle: string; url: string; type: string; login: string; email?: string; phone?: string; notes: string; todo: Todo[] };
type Channel = { brand: { name: string; email: string; phone?: string; bio: string; avatar: string }; accounts: Account[] };

const PLATFORM: Record<Platform, { label: string; bg: string }> = {
  youtube: { label: 'YouTube', bg: '#ff0033' },
  tiktok: { label: 'TikTok', bg: '#111111' },
  instagram: { label: 'Instagram', bg: 'linear-gradient(45deg,#f58529,#dd2a7b 50%,#8134af)' },
  facebook: { label: 'Facebook', bg: '#1877f2' },
};

const input = 'w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="break-words">{value}</span>
    </div>
  );
}

function AccountCard({ acc, onSave }: { acc: Account; onSave: (patch: Partial<Account>) => Promise<void> }) {
  const p = PLATFORM[acc.platform];
  const [edit, setEdit] = useState<Account | null>(null);
  const { busy, error, run } = useAction();
  const done = acc.todo.filter((t) => t.done).length;

  const toggle = (i: number) => run('todo', () => onSave({ todo: acc.todo.map((t, j) => (j === i ? { ...t, done: !t.done } : t)) }));
  const save = () =>
    edit &&
    run('save', async () => {
      const { name, handle, url, status, type, login, email, phone, notes } = edit;
      await onSave({ name, handle, url, status, type, login, email, phone, notes });
      setEdit(null);
    });

  return (
    <Card className="flex h-full flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: p.bg }}><PlatformIcon platform={acc.platform} className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">{p.label}</h2>
            <Badge tone={acc.status === 'active' ? 'ok' : 'warn'}>{acc.status === 'active' ? 'Aktif' : 'Belum dibuat'}</Badge>
          </div>
          <div className="truncate text-sm font-semibold">{acc.name || <span className="font-normal text-muted">Nama belum ada</span>}</div>
          {acc.handle ? (
            acc.url ? (
              <a href={acc.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-sm font-medium text-accent hover:underline">
                @{acc.handle} <ExternalLink className="size-3.5 shrink-0" />
              </a>
            ) : (
              <span className="block truncate text-sm font-medium">@{acc.handle}</span>
            )
          ) : (
            <span className="text-sm text-muted">Handle belum ada</span>
          )}
        </div>
        {!edit && (
          <button title="Ubah" onClick={() => setEdit(acc)} className="rounded-lg p-2 text-muted hover:bg-panel-2 hover:text-accent">
            <Pencil className="size-4" />
          </button>
        )}
      </div>

      {edit ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nama tampilan"><input className={input} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Handle (tanpa @)"><input className={input} value={edit.handle} onChange={(e) => setEdit({ ...edit, handle: e.target.value })} /></Field>
            <Field label="URL profil"><input className={input} value={edit.url} onChange={(e) => setEdit({ ...edit, url: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Status">
              <select className={input} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Account['status'] })}>
                <option value="active">Aktif</option>
                <option value="pending">Belum dibuat</option>
              </select>
            </Field>
          </div>
          <Field label="Jenis akun"><input className={input} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })} /></Field>
          <Field label="Login"><input className={input} value={edit.login} onChange={(e) => setEdit({ ...edit, login: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email akun"><input className={input} type="email" value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="No. HP akun"><input className={input} type="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} placeholder="+62…" /></Field>
          </div>
          <Field label="Catatan"><textarea className={`${input} min-h-20`} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          <p className="text-xs text-muted">Jangan simpan password di sini.</p>
          <ErrorBox error={error} />
          <div className="flex gap-2">
            <Button variant="primary" onClick={save} busy={busy === 'save'}>Simpan</Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Info label="Jenis" value={acc.type} />
            <Info label="Login" value={acc.login} />
            <Info label="Email" value={acc.email ?? ''} />
            <Info label="No. HP" value={acc.phone ?? ''} />
          </div>
          {acc.notes && <p className="rounded-lg bg-panel-2 px-3 py-2 text-sm leading-relaxed text-muted">{acc.notes}</p>}

          <div className="mt-auto space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted">Checklist</span>
              <span className="tabular-nums text-muted">{done}/{acc.todo.length}</span>
            </div>
            <span className="block h-1.5 rounded-full bg-panel-2">
              <span className="block h-1.5 rounded-full bg-ok transition-all" style={{ width: `${acc.todo.length ? (done / acc.todo.length) * 100 : 0}%` }} />
            </span>
            <ul className="space-y-0.5">
              {acc.todo.map((t, i) => (
                <li key={i}>
                  <button disabled={busy === 'todo'} onClick={() => toggle(i)} className="flex w-full items-start gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-panel-2/70 disabled:opacity-60">
                    <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border ${t.done ? 'border-ok bg-ok text-white' : 'border-line'}`}>{t.done && <Check className="size-3" />}</span>
                    <span className={t.done ? 'text-muted line-through' : ''}>{t.text}</span>
                  </button>
                </li>
              ))}
            </ul>
            <ErrorBox error={error} />
          </div>
        </>
      )}
    </Card>
  );
}

export default function ChannelPage() {
  const [ch, setCh] = useState<Channel | null>(null);
  useEffect(() => {
    api<Channel>('/api/channel').then(setCh);
  }, []);
  const save = (platform: Platform) => async (patch: Partial<Account>) => setCh(await api<Channel>('/api/channel', { platform, patch }));
  const active = ch?.accounts.filter((a) => a.status === 'active').length ?? 0;
  const [tab, setTab] = useState<Platform>('youtube');
  const current = ch?.accounts.find((a) => a.platform === tab) ?? ch?.accounts[0];

  return (
    <div className="space-y-4">
      <PageHeader icon={AtSign} title="Akun & channel" actions={ch && <Badge tone={active === ch.accounts.length ? 'ok' : 'warn'}>{active}/{ch.accounts.length} akun aktif</Badge>} />
      {!ch ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-14" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <>
          <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {ch.brand.avatar && <img src={`/api/assets-file/${ch.brand.avatar}`} alt={ch.brand.name} className="size-20 shrink-0 rounded-2xl" />}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xl font-semibold tracking-tight">{ch.brand.name}</div>
              <div className="space-y-1 text-sm text-muted">
                <span className="flex items-center gap-1.5"><Mail className="size-3.5" />{ch.brand.email}</span>
                {ch.brand.phone && <span className="flex items-center gap-1.5"><Phone className="size-3.5" />{ch.brand.phone}</span>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={ch.brand.bio} label="Salin bio" />
              <CopyButton text={ch.brand.email} label="Salin email" />
              {ch.brand.phone && <CopyButton text={ch.brand.phone} label="Salin no. HP" />}
            </div>
          </Card>
          <div role="tablist" className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-panel p-1 shadow-card">
            {ch.accounts.map((a) => {
              const p = PLATFORM[a.platform];
              const on = a.platform === current?.platform;
              const done = a.todo.filter((t) => t.done).length;
              return (
                <button
                  key={a.platform}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(a.platform)}
                  className={`flex min-w-36 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition ${on ? 'bg-accent/12 text-text' : 'text-muted hover:bg-panel-2/70 hover:text-text'}`}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg text-[11px] font-bold text-white" style={{ background: p.bg }}><PlatformIcon platform={a.platform} className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      {p.label}
                      <span className={`size-1.5 rounded-full ${a.status === 'active' ? 'bg-ok' : 'bg-warn'}`} title={a.status === 'active' ? 'Aktif' : 'Belum dibuat'} />
                    </span>
                    <span className="block truncate text-xs font-medium text-text">{a.name || 'Nama belum ada'}</span>
                    <span className="block truncate text-xs">{a.handle ? `@${a.handle}` : 'Handle belum ada'}</span>
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted" title="Checklist">{done}/{a.todo.length}</span>
                </button>
              );
            })}
          </div>
          {current && <AccountCard key={current.platform} acc={current} onSave={save(current.platform)} />}
          {current?.platform === 'youtube' && <YoutubeConnect />}
        </>
      )}
    </div>
  );
}

/** Koneksi upload otomatis YouTube (lib/youtube.ts): status channel yang terhubung + hubungkan/putuskan. */
function YoutubeConnect() {
  const [st, setSt] = useState<YoutubeStatus | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => {
    api<YoutubeStatus>('/api/youtube').then(setSt).catch(() => setSt(null));
  }, []);
  if (!st) return null;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Upload otomatis (YouTube Data API)</div>
          <div className="text-xs text-muted">
            {!st.configured
              ? 'Kredensial OAuth belum diisi di pipeline/.env (panduan: docs/produksi/upload-youtube.md).'
              : !st.connected
                ? 'Belum terhubung.'
                : <>Terhubung ke <b className="text-text">{st.channel?.title}</b> {st.channel?.handle}{st.mismatch ? ` (bukan ${st.expected}, upload dikunci)` : ''}</>}
          </div>
        </div>
        {st.configured && !st.connected && <a href="/api/youtube/auth?back=/channel" className="inline-flex items-center gap-2 rounded-[9px] border border-line bg-panel px-3 py-1.5 text-[13px] font-semibold hover:border-accent hover:text-accent">Hubungkan YouTube</a>}
        {st.connected && (
          <Button variant="danger" busy={busy === 'yt'} onClick={() => window.confirm('Putuskan akun YouTube dari dashboard?') && run('yt', async () => setSt(await api<YoutubeStatus>('/api/youtube', { action: 'disconnect' })))}>
            Putuskan
          </Button>
        )}
      </div>
      <ErrorBox error={error} />
    </Card>
  );
}
