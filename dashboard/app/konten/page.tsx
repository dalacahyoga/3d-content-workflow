'use client';
// Konten: semua video, tampilan papan (per tahap) atau daftar.
import { Clapperboard, Kanban, List, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, EmptyState, GayaBadge, JobIcon, PageHeader, Skeleton, api } from '@/components/ui';
import { GAYA, GAYA_LABEL, gayaOf, type Gaya } from '@/lib/gaya';
import { STEPS, STEP_LABEL, type Step } from '@/lib/steps';

type Video = { id: string; title: string; topic: string; step: Step; updatedAt: string; gaya?: string; eksperimen?: boolean; job: { name: string; status: string; step?: string; stepNo?: number; steps?: number } | null };

function Progress({ step }: { step: Step }) {
  const i = STEPS.indexOf(step);
  const pct = Math.round((i / (STEPS.length - 1)) * 100);
  return (
    <div className="flex items-center gap-2">
      <span className="h-1.5 flex-1 rounded-full bg-panel-2"><span className={`block h-1.5 rounded-full ${step === 'done' ? 'bg-ok' : 'bg-accent'}`} style={{ width: `${pct}%` }} /></span>
      <span className="w-9 text-right text-xs tabular-nums text-muted">{pct}%</span>
    </div>
  );
}

const fmtDate = (s: string) => s.replace('T', ' ').slice(0, 16);

export default function Konten() {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [view, setView] = useState<'board' | 'list'>('board');
  const [filter, setFilter] = useState<Gaya | 'semua'>('semua');
  useEffect(() => {
    try {
      const v = localStorage.getItem('konten-view');
      if (v === 'list' || v === 'board') setView(v);
      const g = localStorage.getItem('konten-gaya');
      if (g === 'semua' || (GAYA as readonly string[]).includes(g ?? '')) setFilter(g as Gaya | 'semua');
    } catch {}
    const load = () => api<Video[]>('/api/videos').then(setVideos).catch(() => setVideos([]));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  const chooseFilter = (g: Gaya | 'semua') => {
    setFilter(g);
    try {
      localStorage.setItem('konten-gaya', g);
    } catch {}
  };
  const shown = videos?.filter((v) => filter === 'semua' || gayaOf(v) === filter) ?? null;
  const choose = (v: 'board' | 'list') => {
    setView(v);
    try {
      localStorage.setItem('konten-view', v);
    } catch {}
  };

  return (
    <div>
      <PageHeader
        icon={Clapperboard}
        title="Konten"
        actions={
          <>
            <div className="flex rounded-lg border border-line bg-panel-2 p-0.5" aria-label="Filter gaya">
              {(['semua', ...GAYA] as const).map((g) => (
                <button key={g} onClick={() => chooseFilter(g)} className={`rounded-md px-2.5 py-1 text-sm ${filter === g ? 'bg-panel text-text shadow-card' : 'text-muted'}`}>
                  {g === 'semua' ? 'Semua' : GAYA_LABEL[g]}
                  {videos && <span className="ml-1 text-[11px] text-muted">{g === 'semua' ? videos.length : videos.filter((v) => gayaOf(v) === g).length}</span>}
                </button>
              ))}
            </div>
            <div className="flex rounded-lg border border-line bg-panel-2 p-0.5">
              <button onClick={() => choose('board')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm ${view === 'board' ? 'bg-panel text-text shadow-card' : 'text-muted'}`}><Kanban className="size-4" /> Papan</button>
              <button onClick={() => choose('list')} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm ${view === 'list' ? 'bg-panel text-text shadow-card' : 'text-muted'}`}><List className="size-4" /> Daftar</button>
            </div>
            <Link href="/ideas" className="inline-flex items-center gap-1.5 rounded-[9px] bg-primary px-3.5 py-2 text-[13px] font-semibold text-primary-fg hover:bg-primary-hover"><Plus className="size-4" /> Video baru</Link>
          </>
        }
      />

      {shown === null ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Clapperboard} title={videos?.length ? 'Tidak ada video dengan gaya ini' : 'Belum ada video'}>Pilih ide di <Link className="text-accent underline" href="/ideas">bank ide</Link> untuk memulai.</EmptyState>
      ) : view === 'board' ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <div className="grid min-w-[1100px] grid-cols-7 gap-3">
            {STEPS.map((step) => {
              const items = shown.filter((v) => v.step === step);
              return (
                <div key={step} className="min-h-40 rounded-xl border border-line/60 bg-panel/40 p-2">
                  <div className="mb-2 flex items-center justify-between px-1 text-xs font-medium uppercase tracking-wide text-muted">
                    <span>{STEP_LABEL[step]}</span>
                    <span className="rounded-full bg-panel-2 px-1.5">{items.length}</span>
                  </div>
                  <div className="space-y-2">
                    {items.map((v) => (
                      <Link key={v.id} href={`/videos/${v.id}`} className="flex h-[104px] flex-col rounded-lg border border-line bg-panel p-3 shadow-card transition hover:border-accent">
                        <div className="flex h-5 items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-muted">#{v.id.slice(0, 2)}</span>
                          <span className="flex items-center gap-1">
                            <GayaBadge gaya={gayaOf(v)} />
                            <JobIcon job={v.job} />
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-sm font-medium leading-snug" title={v.title}>{v.title}</div>
                        <div className="mt-auto truncate text-[11px] text-muted">{fmtDate(v.updatedAt)}</div>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line shadow-card">
          <div className="hidden grid-cols-[60px_minmax(0,1fr)_100px_140px_180px_140px] gap-3 border-b border-line bg-panel-2 px-4 py-2 text-xs uppercase tracking-wide text-muted md:grid">
            <span>#</span><span>Judul</span><span>Gaya</span><span>Tahap</span><span>Progres</span><span>Diperbarui</span>
          </div>
          {shown.map((v) => (
            <Link key={v.id} href={`/videos/${v.id}`} className="grid gap-2 border-b border-line bg-panel px-4 py-3 last:border-0 hover:bg-panel-2/60 md:grid-cols-[60px_minmax(0,1fr)_100px_140px_180px_140px] md:items-center md:gap-3">
              <span className="text-sm text-muted">{v.id.slice(0, 2)}</span>
              <span className="flex min-w-0 items-center justify-between gap-2"><span className="truncate text-sm font-medium">{v.title}</span><JobIcon job={v.job} /></span>
              <span><GayaBadge gaya={gayaOf(v)} /></span>
              <span><Badge tone={v.step === 'done' ? 'ok' : 'accent'}>{STEP_LABEL[v.step]}</Badge></span>
              <Progress step={v.step} />
              <span className="text-xs text-muted">{fmtDate(v.updatedAt)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
