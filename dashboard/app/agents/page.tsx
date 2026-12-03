'use client';
// Agent AI: kartu ringkas per agent; klik kartu → preview detail spesifikasi (lib/agentSpecs.ts).
import { ArrowRight, Bot, ChartColumn, Clapperboard, Factory, FileText, Gauge, Hammer, Lightbulb, LogIn, LogOut, Send, ShieldCheck, Sparkles, TrendingUp, Workflow, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, PageHeader } from '@/components/ui';
import { AGENTS, AGENT_MODEL, type AgentSpec } from '@/lib/agentSpecs';

const ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  'idea-scout': Lightbulb,
  'script-writer': FileText,
  'visual-director': Clapperboard,
  'scene-builder': Hammer,
  producer: Factory,
  'trend-scout': TrendingUp,
  publisher: Send,
  analyst: ChartColumn,
};

function ModelBadges({ a }: { a: AgentSpec }) {
  if (!a.modelKey) return <Badge>Rencana</Badge>;
  const m = AGENT_MODEL[a.modelKey];
  return (
    <>
      <Badge tone="accent">{m.label}</Badge>
      <Badge>effort {m.effort}</Badge>
    </>
  );
}

function Spec({ icon: Icon, label, items }: { icon: React.ComponentType<{ className?: string }>; label: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
        <Icon className="size-3.5" /> {label}
      </div>
      <ul className="space-y-0.5 text-sm">
        {items.map((t) => (
          <li key={t} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-muted/60" /><span className="min-w-0 break-words">{t}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Kartu ringkas: ikon, nama, peran, model. */
function AgentCard({ a, onOpen }: { a: AgentSpec; onOpen: () => void }) {
  const Icon = ICON[a.id] ?? Bot;
  const planned = a.status === 'rencana';
  return (
    <button
      onClick={onOpen}
      className={`group flex h-full flex-col gap-3 rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/60 ${planned ? 'border-dashed border-line bg-panel/60' : 'border-line bg-panel shadow-card'}`}
    >
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${planned ? 'bg-panel-2 text-muted' : 'bg-accent/12 text-accent'}`}><Icon className="size-5" /></span>
        <h2 className="min-w-0 flex-1 truncate font-semibold">{a.name}</h2>
      </div>
      <p className="line-clamp-2 flex-1 text-sm text-muted">{a.role}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <ModelBadges a={a} />
        <ArrowRight className="ml-auto size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
      </div>
    </button>
  );
}

/** Preview detail: panel di atas halaman, tutup lewat X, klik latar, atau Esc. */
function AgentPreview({ a, onClose }: { a: AgentSpec; onClose: () => void }) {
  const Icon = ICON[a.id] ?? Bot;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={a.name}>
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel shadow-card sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b border-line p-4 sm:p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{a.name}</h2>
            <p className="text-sm text-muted">{a.role}</p>
            <div className="mt-2 flex flex-wrap gap-1.5"><ModelBadges a={a} /></div>
          </div>
          <button aria-label="Tutup" onClick={onClose} className="rounded-lg p-2 text-muted hover:bg-panel-2 hover:text-text"><X className="size-5" /></button>
        </div>

        <div className="space-y-5 overflow-y-auto p-4 sm:p-5">
          <div className="rounded-lg bg-panel-2 px-3 py-2 text-sm">
            <span className="font-medium">Dipicu dari:</span> {a.trigger}
            {a.mode && <div className="mt-0.5 text-xs text-muted">{a.mode}</div>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Spec icon={LogIn} label="Input" items={a.input} />
            <Spec icon={LogOut} label="Output" items={a.output} />
          </div>
          <Spec icon={ShieldCheck} label="Alat & izin" items={a.tools} />
          <div className="grid gap-5 sm:grid-cols-2">
            {a.rules.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"><FileText className="size-3.5" /> Aturan dari</div>
                <div className="flex flex-wrap gap-1">
                  {a.rules.map((r) => <code key={r} className="rounded-md bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] text-accent">{r}</code>)}
                </div>
              </div>
            )}
            <Spec icon={Gauge} label="Batas" items={a.limits} />
          </div>
          {(a.gate || a.code) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
              {a.gate && <span className="flex items-center gap-1.5"><Workflow className="size-3.5" />{a.gate}</span>}
              {a.code && <code className="font-mono text-[11px]">{a.code}</code>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AgentsPage() {
  const [open, setOpen] = useState<AgentSpec | null>(null);
  const active = AGENTS.filter((a) => a.status === 'aktif');
  const planned = AGENTS.filter((a) => a.status === 'rencana');

  return (
    <div className="space-y-6">
      <PageHeader icon={Bot} title="Agent AI" actions={<Badge tone="ok">{active.length} aktif · {planned.length} rencana</Badge>} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {active.map((a) => <AgentCard key={a.id} a={a} onOpen={() => setOpen(a)} />)}
      </div>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-muted" /> Rencana</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {planned.map((a) => <AgentCard key={a.id} a={a} onOpen={() => setOpen(a)} />)}
        </div>
      </section>

      <p className="text-xs text-muted">
        Semua agent berjalan lewat <code className="rounded bg-panel-2 px-1">claude</code> dengan login Claude Code di laptop ini. Model & effort diatur di <code className="rounded bg-panel-2 px-1">lib/agentSpecs.ts</code>; aturan konten di file panduan.
      </p>

      {open && <AgentPreview a={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
