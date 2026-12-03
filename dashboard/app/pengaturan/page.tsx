'use client';
// Pengaturan & status sistem.
import { Bot, CircleCheck, Cpu, HardDrive, Settings, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Card, PageHeader, api, fmtSize } from '@/components/ui';

type Sys = {
  checks: { name: string; ok: boolean; detail: string; hint: string }[];
  agents: { name: string; model: string; source: string }[];
  storage: { id: string; size: number }[];
  root: string;
};

export default function Pengaturan() {
  const [s, setS] = useState<Sys | null>(null);
  useEffect(() => {
    api<Sys>('/api/system').then(setS);
  }, []);
  const okCount = s?.checks.filter((c) => c.ok).length ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader icon={Settings} title="Pengaturan" />
      {!s ? (
        <p className="text-muted">Memeriksa sistem…</p>
      ) : (
        <>
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-medium"><Cpu className="size-4 text-muted" /> Kesiapan sistem</h2>
              <Badge tone={okCount === s.checks.length ? 'ok' : 'warn'}>{okCount}/{s.checks.length} siap</Badge>
            </div>
            <ul className="divide-y divide-line">
              {s.checks.map((c) => (
                <li key={c.name} className="flex gap-3 py-2.5">
                  {c.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-ok" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />}
                  <div className="min-w-0 text-sm">
                    <div className="font-medium">{c.name}</div>
                    <div className="break-words text-muted">{c.detail}</div>
                    {c.hint && <div className="text-xs text-muted/70">{c.hint}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3">
              <h2 className="flex items-center gap-2 font-medium"><Bot className="size-4 text-muted" /> Agent AI</h2>
              <ul className="space-y-2 text-sm">
                {s.agents.map((a) => (
                  <li key={a.name} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{a.name}</span><Badge tone="accent">{a.model}</Badge>
                    <span className="w-full text-xs text-muted">Aturan dari: {a.source}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">Agent dijalankan dengan <code className="rounded bg-panel-2 px-1">claude -p</code> memakai login Claude Code di laptop ini. Ubah aturannya lewat <code className="rounded bg-panel-2 px-1">docs/konten/panduan.md</code>.</p>
            </Card>
            <Card className="space-y-3">
              <h2 className="flex items-center gap-2 font-medium"><HardDrive className="size-4 text-muted" /> Penyimpanan hasil render</h2>
              {s.storage.length ? s.storage.map((x) => <div key={x.id} className="flex justify-between border-b border-line py-1.5 text-sm last:border-0"><span>{x.id}</span><span className="text-muted">{fmtSize(x.size)}</span></div>) : <p className="text-sm text-muted">Belum ada.</p>}
              <p className="text-xs text-muted">Folder <code className="rounded bg-panel-2 px-1">videos/&lt;id&gt;/output</code> aman dihapus setelah video tayang (bisa dibuat ulang).</p>
              <p className="break-all text-xs text-muted/70">Project: {s.root}</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
