'use client';
// Jadwal upload (MVP, manual): kalender slot tayang + kit upload per video + catatan tayang per platform.
// Data: GET/POST /api/jadwal (lib/jadwal.ts).
import { CalendarCheck, CalendarDays, CalendarX, Check, Clock, Package, Settings2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import PlatformIcon from '@/components/PlatformIcon';
import { Button, Card, EmptyState, ErrorBox, PageHeader, Skeleton, StatCard, api, useAction } from '@/components/ui';
import { Kit, PL, PLATFORMS, activePlatforms, fmtAt, fmtDay, input, postedCount, shortId, ymd, type Data, type Platform, type Video } from '@/components/uploadKit';
import { parseWib } from '@/lib/time';

export default function Jadwal() {
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const { busy, error, run } = useAction();

  useEffect(() => {
    setSel(new URLSearchParams(window.location.search).get('v'));
    api<Data>('/api/jadwal').then(setData).catch(() => setData({ settings: { slots: [] }, videos: [], accounts: [] }));
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const post = (body: object, key = 'x') => run(key, async () => setData(await api<Data>('/api/jadwal', body)));

  if (!data)
    return (
      <div>
        <PageHeader icon={CalendarDays} title="Jadwal upload" />
        <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        <Skeleton className="mt-4 h-64" />
      </div>
    );

  const pls = activePlatforms(data);
  const ready = data.videos.filter((v) => v.step === 'publish');
  const unscheduled = ready.filter((v) => !v.publish.at);
  const upcoming = ready.filter((v) => v.publish.at);
  const weekAgo = Date.now() - 7 * 864e5;
  const aired7 = data.videos.filter((v) => Object.values(v.publish.posts ?? {}).some((p) => p && parseWib(p.at).getTime() >= weekAgo)).length;
  const selected = data.videos.find((v) => v.id === sel) ?? null;

  return (
    <div className="space-y-4">
      <PageHeader icon={CalendarDays} title="Jadwal upload" actions={<SlotEditor slots={data.settings.slots} busy={busy === 'slots'} onSave={(slots) => post({ action: 'slots', slots }, 'slots')} />} />
      <ErrorBox error={error} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label="Siap tayang" value={ready.length} hint={`Stok ≈ ${Math.ceil(ready.length / Math.max(1, data.settings.slots.length))} hari (${data.settings.slots.length} video/hari)`} icon={Package} tone={ready.length >= 2 ? 'ok' : 'warn'} />
        <StatCard label="Terjadwal" value={upcoming.length} icon={CalendarCheck} tone="accent" />
        <StatCard label="Belum dijadwal" value={unscheduled.length} icon={CalendarX} tone={unscheduled.length ? 'warn' : 'muted'} />
        <StatCard label="Tayang 7 hari" value={aired7} icon={Check} tone="ok" />
      </div>


      <Week data={data} now={now} pls={pls} sel={sel} onSelect={setSel} unscheduled={unscheduled} onSchedule={(id, at) => post({ action: 'schedule', id, at }, `s-${at}`)} />

      {unscheduled.length > 0 && (
        <Card>
          <div className="mb-2 text-sm font-semibold">Belum dijadwal</div>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((v) => (
              <button key={v.id} onClick={() => setSel(v.id)} className={`max-w-full truncate rounded-lg border px-3 py-1.5 text-left text-sm ${sel === v.id ? 'border-accent text-accent' : 'border-line hover:border-accent'}`}>
                <span className="font-mono text-xs text-muted">{shortId(v.id)}</span> {v.title}
              </button>
            ))}
          </div>
        </Card>
      )}

      {selected && <Kit v={selected} data={data} pls={pls} busy={busy} onClose={() => setSel(null)} post={post} />}

      <History videos={data.videos.filter((v) => v.step === 'done')} onSelect={setSel} />

      {!data.videos.length && (
        <EmptyState icon={CalendarDays} title="Belum ada video siap tayang">
          Video muncul di sini setelah lolos <b>Review (Gate 4)</b>.
        </EmptyState>
      )}
    </div>
  );
}

// ---- Kalender 7 hari ---------------------------------------------------------------------
function Week({ data, now, pls, sel, onSelect, unscheduled, onSchedule }: { data: Data; now: Date; pls: Platform[]; sel: string | null; onSelect: (id: string) => void; unscheduled: Video[]; onSchedule: (id: string, at: string) => void }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)), [now]);
  const byAt = new Map<string, Video[]>();
  for (const v of data.videos) if (v.publish.at) byAt.set(v.publish.at, [...(byAt.get(v.publish.at) ?? []), v]);

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel shadow-card">
      <div className="grid min-w-[840px] grid-cols-7 divide-x divide-line">
        {days.map((d, i) => {
          const key = ymd(d);
          const extra = [...byAt.keys()].filter((at) => at.startsWith(key)).map((at) => at.slice(11, 16));
          const lewati = new Set(data.settings.lewati ?? []);
          const times = [...new Set([...data.settings.slots.filter((t) => !lewati.has(`${key}T${t}`)), ...extra])].sort();
          return (
            <div key={key} className="min-w-0">
              <div className={`border-b border-line px-3 py-2 text-sm font-semibold ${i === 0 ? 'text-accent' : ''}`}>{i === 0 ? 'Hari ini' : fmtDay(d)}</div>
              <div className="space-y-2 p-2">
                {times.map((t) => {
                  const at = `${key}T${t}`;
                  const vids = byAt.get(at) ?? [];
                  const diff = (parseWib(at).getTime() - now.getTime()) / 6e4;
                  const past = diff < -60;
                  const soon = diff <= 30 && diff >= -60;
                  return (
                    <div key={t} className={`rounded-lg border p-2 ${soon ? 'border-warn bg-warn/8' : 'border-line'} ${past && !vids.length ? 'opacity-40' : ''}`}>
                      <div className="mb-1 flex items-center gap-1 text-xs text-muted">
                        <Clock className="size-3" /> {t}
                        {soon && vids.some((v) => postedCount(v, pls) < pls.length) && <span className="ml-auto font-semibold text-warn">Waktunya!</span>}
                      </div>
                      {vids.map((v) => {
                        const n = postedCount(v, pls);
                        return (
                          <button key={v.id} onClick={() => onSelect(v.id)} title={v.title} className={`mb-1 block w-full rounded-md px-2 py-1 text-left text-xs ${sel === v.id ? 'bg-accent text-white' : n === pls.length ? 'bg-ok/12 text-ok' : 'bg-accent/12 text-accent'}`}>
                            <div className="line-clamp-2 font-semibold"><span className="font-mono">{shortId(v.id)}</span> {v.title}</div>
                            <div className="mt-0.5 opacity-80">{n === pls.length ? '✓ tayang semua' : `${n}/${pls.length} platform`}</div>
                          </button>
                        );
                      })}
                      {!vids.length && !past && unscheduled.length > 0 && (
                        <select className="w-full rounded-md border border-dashed border-line bg-transparent px-1 py-1 text-xs text-muted" value="" onChange={(e) => e.target.value && onSchedule(e.target.value, at)}>
                          <option value="">+ Pilih video</option>
                          {unscheduled.map((v) => <option key={v.id} value={v.id}>{shortId(v.id)} · {v.title}</option>)}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Riwayat tayang ----------------------------------------------------------------------
function History({ videos, onSelect }: { videos: Video[]; onSelect: (id: string) => void }) {
  if (!videos.length) return null;
  const sorted = [...videos].sort((a, b) => (b.publish.at ?? b.id).localeCompare(a.publish.at ?? a.id));
  return (
    <Card>
      <div className="mb-2 text-sm font-semibold">Sudah tayang</div>
      <div className="divide-y divide-line">
        {sorted.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <button onClick={() => onSelect(v.id)} className="min-w-0 flex-1 truncate text-left hover:text-accent"><span className="font-mono text-xs text-muted">{shortId(v.id)}</span> {v.title}</button>
            {v.publish.at && <span className="text-xs text-muted">{fmtAt(v.publish.at)}</span>}
            <div className="flex gap-1.5">
              {PLATFORMS.map((p) => {
                const ps = v.publish.posts?.[p];
                const icon = <PlatformIcon platform={p} className="size-3.5" />;
                return ps?.url ? (
                  <a key={p} href={ps.url} target="_blank" rel="noreferrer" title={PL[p].label} className="grid size-6 place-items-center rounded-md bg-ok/12 text-ok hover:bg-ok/20">{icon}</a>
                ) : (
                  <span key={p} title={ps ? `${PL[p].label}: tayang (link belum dicatat)` : `${PL[p].label}: belum dicatat`} className={`grid size-6 place-items-center rounded-md ${ps ? 'bg-ok/12 text-ok' : 'bg-panel-2 text-muted/60'}`}>{icon}</span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---- Pengaturan slot jam -----------------------------------------------------------------
function SlotEditor({ slots, busy, onSave }: { slots: string[]; busy: boolean; onSave: (s: string[]) => void }) {
  const [edit, setEdit] = useState<string[] | null>(null);
  if (!edit)
    return (
      <Button onClick={() => setEdit(slots)} title="Ubah jam slot default">
        <Settings2 className="size-4" /> Slot: {slots.join(' · ')}
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {edit.map((s, i) => (
        <span key={i} className="flex items-center gap-1">
          <input type="time" className={input} value={s} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? e.target.value : x)))} />
          {edit.length > 1 && <button title="Hapus slot" onClick={() => setEdit(edit.filter((_, j) => j !== i))} className="text-muted hover:text-err"><X className="size-4" /></button>}
        </span>
      ))}
      <Button variant="ghost" onClick={() => setEdit([...edit, '12:00'])}>+ Slot</Button>
      <Button variant="primary" busy={busy} onClick={() => { onSave(edit); setEdit(null); }}>Simpan</Button>
      <Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button>
    </div>
  );
}
