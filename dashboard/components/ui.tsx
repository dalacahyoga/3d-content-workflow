'use client';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { jobLabel, jobText } from '@/lib/steps';
import { GAYA, GAYA_INFO, GAYA_LABEL, type Gaya } from '@/lib/gaya';

export async function api<T = unknown>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

export function Button({ children, onClick, variant = 'default', disabled, busy, title }: { children: React.ReactNode; onClick?: () => void; variant?: 'default' | 'primary' | 'ghost' | 'danger'; disabled?: boolean; busy?: boolean; title?: string }) {
  const styles = {
    default: 'bg-panel border border-line font-semibold hover:border-accent hover:text-accent',
    primary: 'bg-primary text-primary-fg font-semibold hover:bg-primary-hover',
    ghost: 'text-muted hover:text-text',
    danger: 'text-err border border-err/40 hover:bg-err/10',
  }[variant];
  return (
    <button title={title} onClick={onClick} disabled={disabled || busy} className={`inline-flex items-center gap-2 rounded-[9px] px-3.5 py-2 text-[13px] transition disabled:opacity-50 disabled:cursor-not-allowed ${styles}`}>
      {busy && <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-line bg-panel p-4 shadow-card ${className}`}>{children}</div>;
}

export function Badge({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'ok' | 'warn' | 'err' | 'accent' }) {
  const t = { muted: 'text-muted bg-panel-2', ok: 'text-ok bg-ok/12', warn: 'text-warn bg-warn/12', err: 'text-err bg-err/12', accent: 'text-accent bg-accent/12' }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-sm text-err whitespace-pre-wrap">{error}</div>;
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? '✓ Tersalin' : label}
    </Button>
  );
}

/** Jalankan aksi async dengan status busy + error. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run, setError };
}

export function PageHeader({ title, desc, actions, icon: Icon }: { title: string; desc?: React.ReactNode; actions?: React.ReactNode; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          {Icon && <Icon className="size-6 text-accent" />}
          {title}
        </h1>
        {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'muted' }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ComponentType<{ className?: string }>; tone?: 'muted' | 'accent' | 'ok' | 'warn' }) {
  const t = { muted: 'text-muted bg-panel-2', accent: 'text-accent bg-accent/12', ok: 'text-ok bg-ok/12', warn: 'text-warn bg-warn/12' }[tone];
  return (
    <div className="rounded-xl border border-line bg-panel p-4 shadow-card">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{label}</span>
        {Icon && <span className={`grid size-8 place-items-center rounded-lg ${t}`}><Icon className="size-4" /></span>}
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon?: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-panel/40 px-6 py-12 text-center">
      {Icon && <Icon className="mx-auto mb-3 size-8 text-muted" />}
      <div className="font-medium">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export const fmtSize = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/** Indikator proses kecil (dipakai di pojok kartu / ujung baris): spinner saat berjalan, ikon merah saat gagal. Detail di tooltip. */
export function JobIcon({ job }: { job?: { name: string; status: string; step?: string; stepNo?: number; steps?: number } | null }) {
  if (job?.status === 'running')
    return <span title={jobText(job)} className="grid size-5 shrink-0 place-items-center rounded-full bg-warn/12 text-warn"><LoaderCircle className="size-3 animate-spin" /></span>;
  if (job?.status === 'error')
    return <span title={`Gagal: ${jobLabel(job.name)}`} className="grid size-5 shrink-0 place-items-center rounded-full bg-err/12 text-err"><CircleAlert className="size-3" /></span>;
  return null;
}

/** Placeholder abu-abu berdenyut selama data dimuat. */
export const Skeleton = ({ className = '' }: { className?: string }) => <div className={`animate-pulse rounded-xl bg-panel-2 ${className}`} />;

/** Badge gaya video (lib/gaya.ts): kartun abu-abu, realistis teal. */
export function GayaBadge({ gaya }: { gaya: Gaya }) {
  return (
    <span title={GAYA_INFO[gaya]}>
      <Badge tone={gaya === 'realistis' ? 'accent' : 'muted'}>{GAYA_LABEL[gaya]}</Badge>
    </span>
  );
}

/** Pilihan gaya video (segmented). `saran` = gaya yang disarankan Idea Scout, diberi tanda. */
export function GayaPicker({ value, onChange, saran, disabled }: { value: Gaya; onChange: (g: Gaya) => void; saran?: Gaya; disabled?: boolean }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-panel-2 p-0.5 text-xs" role="radiogroup" aria-label="Gaya video">
      {GAYA.map((g) => (
        <button
          key={g}
          type="button"
          role="radio"
          aria-checked={value === g}
          disabled={disabled}
          title={GAYA_INFO[g]}
          onClick={() => onChange(g)}
          className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium disabled:opacity-50 ${value === g ? 'bg-panel text-text shadow-card' : 'text-muted hover:text-text'}`}
        >
          {GAYA_LABEL[g]}{saran === g ? ' ★' : ''}
        </button>
      ))}
    </div>
  );
}
