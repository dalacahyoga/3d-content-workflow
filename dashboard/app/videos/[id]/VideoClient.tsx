'use client';
// Halaman kerja satu video: stepper tahap + panel tahap yang dipilih.
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Detail, PublishPanel, UsageCard, RenderPanel, ReviewPanel, ScriptPanel, StoryboardPanel, VoicePanel, Warnings } from '@/components/panels';
import { Badge, Card, GayaBadge, GayaPicker, api } from '@/components/ui';
import { adeganManual, gayaOf, type Gaya } from '@/lib/gaya';
import { STEPS, STEP_LABEL, jobLabel, jobText, type Step } from '@/lib/steps';

export default function VideoClient() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // ?tab=storyboard membuka tab tertentu (link langsung dari Home / dokumentasi).
  const tab = useSearchParams().get('tab');
  const [view, setView] = useState<Step | null>(STEPS.includes(tab as Step) ? (tab as Step) : null);

  const reload = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/videos/${id}`));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Saat ada job berjalan, refresh tiap 2 detik.
  const running = d?.state.job?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 2000);
    return () => clearInterval(t);
  }, [running, reload]);

  // Tahap berubah (approve, "Revisi script", dll.) → tampilkan tab tahap yang baru.
  const step = d?.state.step;
  const [lastStep, setLastStep] = useState(step);
  if (step !== lastStep) {
    if (lastStep !== undefined) setView(null);
    setLastStep(step);
  }

  if (err) return <Card className="text-err">{err}</Card>;
  if (!d) return <p className="text-muted">Memuat…</p>;

  const current = d.state.step;
  const shown = view ?? (current === 'done' ? 'publish' : current);
  const idx = STEPS.indexOf(current);
  const job = d.state.job;
  const gaya = gayaOf(d.state);
  // Gaya bisa diganti selama storyboard belum disetujui (aksi set-gaya)
  const gayaEditable = (current === 'script' || current === 'storyboard') && job?.status !== 'running';
  const setGaya = async (g: Gaya) => {
    if (g === gaya) return;
    try {
      await api(`/api/videos/${id}/action`, { action: 'set-gaya', gaya: g });
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Link href="/konten" className="text-sm text-muted hover:text-text">← Konten</Link>
        <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{d.state.title}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>{d.state.id} · topik: {d.state.topic}</span>
          {gayaEditable ? <GayaPicker value={gaya} onChange={setGaya} /> : <GayaBadge gaya={gaya} />}
          {adeganManual(d.state) && <Badge tone="warn">Adegan manual</Badge>}
        </div>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {STEPS.filter((s) => s !== 'done').map((s, i) => {
          const done = i < idx;
          const active = s === shown;
          return (
            <button key={s} onClick={() => setView(s)} className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-sm ${active ? 'border-accent text-accent' : done ? 'border-ok/40 text-ok' : 'border-line text-muted'}`}>
              {done ? '✓ ' : s === current ? '● ' : ''}{STEP_LABEL[s]}
            </button>
          );
        })}
        {current === 'done' && <Badge tone="ok">✓ Tayang</Badge>}
      </div>

      {job && (
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            {job.status === 'running' ? (
              <span className="flex min-w-0 items-center gap-2 font-semibold text-warn">
                <LoaderCircle className="size-4 shrink-0 animate-spin" />
                <span className="truncate">{jobText(job)}</span>
              </span>
            ) : (
              <>
                <b>{jobLabel(job.name)}</b>
                {job.status === 'done' && <Badge tone="ok">selesai</Badge>}
                {job.status === 'error' && <Badge tone="err">gagal</Badge>}
              </>
            )}
            <span className="ml-auto shrink-0 text-xs text-muted">{job.startedAt.replace('T', ' ')}</span>
          </div>
          {d.log && <pre className="max-h-48 overflow-auto rounded-lg bg-code p-3 font-mono text-xs text-slate-300 whitespace-pre-wrap">{d.log}</pre>}
        </Card>
      )}

      <Warnings d={d} reload={reload} go={setView} />

      <UsageCard u={d.usage} />

      {shown === 'script' && <ScriptPanel key={JSON.stringify(d.script)} d={d} reload={reload} />}
      {shown === 'storyboard' && <StoryboardPanel d={d} reload={reload} />}
      {shown === 'voice' && <VoicePanel d={d} reload={reload} />}
      {shown === 'render' && <RenderPanel d={d} reload={reload} />}
      {shown === 'review' && <ReviewPanel d={d} reload={reload} />}
      {shown === 'publish' && <PublishPanel d={d} reload={reload} />}
    </div>
  );
}
