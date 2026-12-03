'use client';
// Home: ringkasan kondisi produksi + apa yang perlu dikerjakan sekarang.
import { Activity, ArrowRight, Bot, CircleCheck, Clapperboard, Clock, Cog, House, Lightbulb, LoaderCircle, Sparkles, TriangleAlert, User, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Card, EmptyState, JobIcon, PageHeader, Skeleton, StatCard, api } from '@/components/ui';
import { STEPS, STEP_LABEL, jobLabel, jobText, type Step } from '@/lib/steps';
import { parseWib } from '@/lib/time';

type Job = { name: string; status: string; startedAt: string; step?: string; stepNo?: number; steps?: number };
type Overview = {
  stats: { active: number; waiting: number; published: number; ideas: number };
  byStep: Record<Step, number>;
  actions: { videoId: string; title: string; step: Step; text: string; who: 'kamu' | 'claude' | 'sistem'; urgent: boolean; job: Job | null }[];
  jobs: { id: string; title: string; job: Job }[];
  recentIdeas: { id: string; topic: string; hook: string; wow?: string }[];
};

const WHO = {
  kamu: { icon: User, label: 'Kamu', tone: 'accent' as const },
  claude: { icon: Bot, label: 'Claude', tone: 'muted' as const },
  sistem: { icon: Cog, label: 'Sistem', tone: 'warn' as const },
};

/** Judul kartu seragam: ikon + judul di kiri, aksi/badge di kanan. */
function CardTitle({ icon: Icon, title, right }: { icon: React.ComponentType<{ className?: string }>; title: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-muted" />{title}</h2>
      {right}
    </div>
  );
}

const mins = (since: string) => {
  const m = Math.max(0, Math.round((Date.now() - parseWib(since).getTime()) / 60000));
  return m < 1 ? 'baru mulai' : m < 60 ? `${m} menit` : `${Math.floor(m / 60)} j ${m % 60} m`;
};

export default function Home() {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => {
    const load = () => api<Overview>('/api/overview').then(setO).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const maxStep = o ? Math.max(1, ...STEPS.map((s) => o.byStep[s] ?? 0)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={House}
        title="Lakukan saja."
        actions={
          <>
            <Link href="/ideas" className="inline-flex items-center gap-2 rounded-[9px] bg-primary px-3.5 py-2 text-[13px] font-semibold text-primary-fg hover:bg-primary-hover"><Sparkles className="size-4" /> Cari ide</Link>
            <Link href="/konten" className="inline-flex items-center gap-2 rounded-[9px] border border-line bg-panel px-3.5 py-2 text-[13px] font-semibold hover:border-accent hover:text-accent">Papan konten <ArrowRight className="size-4" /></Link>
          </>
        }
      />

      {/* Statistik: tiap kartu membuka halaman terkait */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { href: '/konten', el: <StatCard label="Video dalam proses" value={o?.stats.active ?? '–'} icon={Clapperboard} tone="accent" hint="belum tayang" /> },
          { href: '/konten', el: <StatCard label="Menunggu tindakanmu" value={o?.stats.waiting ?? '–'} icon={TriangleAlert} tone="warn" hint="approval / upload narasi" /> },
          { href: '/konten', el: <StatCard label="Sudah tayang" value={o?.stats.published ?? '–'} icon={CircleCheck} tone="ok" hint="total video" /> },
          { href: '/ideas', el: <StatCard label="Ide siap diproduksi" value={o?.stats.ideas ?? '–'} icon={Lightbulb} hint="belum dipilih" /> },
        ].map((s, i) => (
          <Link key={i} href={s.href} className="block h-full rounded-xl transition hover:-translate-y-0.5 [&>div]:h-full [&>div]:transition [&:hover>div]:border-accent/60">{s.el}</Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Perlu dikerjakan */}
        <Card className="min-w-0 space-y-3">
          <CardTitle icon={Zap} title="Perlu dikerjakan" right={<Badge>{o?.actions.length ?? 0} video</Badge>} />
          {!o ? (
            <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : o.actions.length === 0 ? (
            <EmptyState icon={CircleCheck} title="Semua beres">Ambil ide baru dari bank ide untuk mulai video berikutnya.</EmptyState>
          ) : (
            <ul className="-mx-2 space-y-1">
              {o.actions.map((a) => {
                const w = WHO[a.who];
                const Icon = w.icon;
                const mine = a.urgent && a.who === 'kamu';
                return (
                  <li key={a.videoId}>
                    <Link href={`/videos/${a.videoId}`} className="group flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-panel-2/70">
                      <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${mine ? 'bg-accent/12 text-accent' : a.job?.status === 'error' ? 'bg-err/12 text-err' : 'bg-panel-2 text-muted'}`}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="min-w-0 truncate text-sm font-semibold">{a.title}</span>
                          <JobIcon job={a.job} />
                        </span>
                        <span className="block truncate text-xs text-muted">
                          <span className="font-medium">{STEP_LABEL[a.step]}</span> · {a.text}
                        </span>
                      </span>
                      <span className="hidden sm:block"><Badge tone={w.tone}>{w.label}</Badge></span>
                      <ArrowRight className="hidden size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent sm:block" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="min-w-0 space-y-4">
          {/* Pipeline */}
          <Card className="space-y-3">
            <CardTitle icon={Activity} title="Pipeline" right={<span className="text-xs text-muted">video per tahap</span>} />
            <div className="space-y-2.5">
              {STEPS.map((s) => {
                const n = o?.byStep[s] ?? 0;
                return (
                  <Link key={s} href="/konten" className="grid grid-cols-[96px_1fr_24px] items-center gap-2 text-sm hover:text-accent">
                    <span className={n ? 'text-text' : 'text-muted'}>{STEP_LABEL[s]}</span>
                    <span className="h-1.5 rounded-full bg-panel-2"><span className={`block h-1.5 rounded-full ${s === 'done' ? 'bg-ok' : 'bg-accent'}`} style={{ width: `${(n / maxStep) * 100}%` }} /></span>
                    <span className={`text-right text-xs tabular-nums ${n ? 'font-semibold' : 'text-muted'}`}>{n}</span>
                  </Link>
                );
              })}
            </div>
          </Card>

          {/* Job berjalan */}
          <Card className="space-y-3">
            <CardTitle icon={Clock} title="Job berjalan" right={o?.jobs.length ? <Badge tone="warn">{o.jobs.length}</Badge> : undefined} />
            {o?.jobs.length ? (
              <ul className="-mx-2 space-y-1">
                {o.jobs.map((j) => (
                  <li key={j.id}>
                    <Link href={`/videos/${j.id}`} className="flex items-start gap-3 rounded-lg px-2 py-2 transition hover:bg-panel-2/70">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-warn/12 text-warn"><LoaderCircle className="size-3.5 animate-spin" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{j.title}</span>
                        <span className="block truncate text-xs text-muted" title={jobText(j.job)}>{j.job.step ? `${jobLabel(j.job.name)} · ${j.job.step}` : jobLabel(j.job.name)}</span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">{mins(j.job.startedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-muted">Tidak ada render atau import yang berjalan.</p>
            )}
          </Card>
        </div>
      </div>

      {/* Ide terbaru: kartu sama tinggi, gaya sama dengan Bank ide */}
      <Card className="space-y-3">
        <CardTitle icon={Lightbulb} title="Ide terbaru di bank" right={<Link href="/ideas" className="text-sm font-medium text-accent hover:underline">Semua ide →</Link>} />
        {!o ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36" />)}</div>
        ) : o.recentIdeas.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted">Belum ada ide baru. <Link href="/ideas" className="text-accent underline">Generate ide</Link></p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {o.recentIdeas.map((i) => (
              <Link key={i.id} href="/ideas" className="flex h-full flex-col gap-2 rounded-xl border border-line bg-panel p-3 transition hover:border-accent/60">
                <div className="line-clamp-2 h-10 text-sm font-semibold leading-5" title={i.topic}>{i.topic}</div>
                <blockquote className="flex-1 rounded-md border-l-[3px] border-accent bg-accent/8 px-2.5 py-2 text-[13px] font-medium italic leading-snug">“{i.hook}”</blockquote>
                {i.wow && <p className="line-clamp-2 text-xs leading-5 text-muted" title={i.wow}><Zap className="mr-1 inline size-3" />{i.wow}</p>}
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
