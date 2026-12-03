'use client';
// Dokumentasi: membaca folder docs/ langsung dari project.
import { BookOpen, FileText, Folder } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PageHeader, api } from '@/components/ui';
import './doc.css';

type Doc = { files: string[]; path: string; title: string; html: string };

const NAMES: Record<string, string> = { 'README.md': 'Ringkasan & peta dokumen' };
const GROUP_ORDER = ['konten', 'produksi', 'dashboard'];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Nama tampilan: file tanpa folder & ekstensi, tanda hubung jadi spasi. */
const label = (f: string) => NAMES[f] ?? cap(f.split('/').pop()!.replace(/\.md$/, '').replace(/-/g, ' '));

type Group = { name: string; files: string[]; subs: [string, string[]][] };

/** Kelompokkan per folder (2 tingkat): dokumen di root dulu, lalu folder, lalu subfolder di dalamnya. */
function groupFiles(files: string[]) {
  const root = files.filter((f) => !f.includes('/'));
  const map: Record<string, { files: string[]; subs: Record<string, string[]> }> = {};
  for (const f of files.filter((x) => x.includes('/'))) {
    const [g, ...rest] = f.split('/');
    const grp = (map[g] ??= { files: [], subs: {} });
    if (rest.length === 1) grp.files.push(f);
    else (grp.subs[rest[0]] ??= []).push(f);
  }
  const order = (g: string) => GROUP_ORDER.indexOf(g) + 1 || 99;
  const groups: Group[] = Object.entries(map)
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([name, v]) => ({ name, files: v.files, subs: Object.entries(v.subs).sort(([a], [b]) => a.localeCompare(b)) }));
  return { root, groups };
}

function FolderTitle({ name, small }: { name: string; small?: boolean }) {
  return (
    <div className={`flex items-center gap-1.5 px-3 pb-1 font-semibold uppercase tracking-wider text-muted ${small ? 'pt-1 text-[10px]' : 'text-[11px]'}`}>
      <Folder className={small ? 'size-3' : 'size-3.5'} /> {name}
    </div>
  );
}

function DocLink({ f, active }: { f: string; active: boolean }) {
  return (
    <Link href={`/docs?path=${encodeURIComponent(f)}`} className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm ${active ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:text-text'}`}>
      <FileText className="size-3.5 shrink-0" /> {label(f)}
    </Link>
  );
}

function Docs() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = sp.get('path') || 'README.md';
  const [doc, setDoc] = useState<Doc | null>(null);
  const tree = groupFiles(doc?.files ?? []);
  useEffect(() => {
    api<Doc>(`/api/docs?path=${encodeURIComponent(path)}`).then(setDoc).catch(() => setDoc(null));
  }, [path]);

  return (
    <div>
      <PageHeader icon={BookOpen} title="Dokumentasi" />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <div>
          <select className="lg:hidden" value={path} onChange={(e) => router.push(`/docs?path=${encodeURIComponent(e.target.value)}`)}>
            {tree.root.map((f) => <option key={f} value={f}>{label(f)}</option>)}
            {tree.groups.map((g) => (
              <optgroup key={g.name} label={cap(g.name)}>
                {g.files.map((f) => <option key={f} value={f}>{label(f)}</option>)}
                {g.subs.flatMap(([sub, items]) => items.map((f) => <option key={f} value={f}>{cap(sub)} / {label(f)}</option>))}
              </optgroup>
            ))}
          </select>
          <nav className="hidden space-y-4 lg:block lg:sticky lg:top-8">
            <div className="space-y-0.5">
              {tree.root.map((f) => <DocLink key={f} f={f} active={f === path} />)}
            </div>
            {tree.groups.map((g) => (
              <div key={g.name} className="space-y-0.5">
                <FolderTitle name={g.name} />
                <div className="ml-4 space-y-0.5 border-l border-line pl-2">
                  {g.files.map((f) => <DocLink key={f} f={f} active={f === path} />)}
                  {g.subs.map(([sub, items]) => (
                    <div key={sub} className="space-y-0.5">
                      <FolderTitle name={sub} small />
                      <div className="ml-3 space-y-0.5 border-l border-line pl-2">
                        {items.map((f) => <DocLink key={f} f={f} active={f === path} />)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>
        <article className="doc min-w-0 rounded-xl border border-line bg-panel p-5 sm:p-8" dangerouslySetInnerHTML={{ __html: doc?.html ?? '<p>Memuat…</p>' }} />
      </div>
    </div>
  );
}

export default function DocsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Memuat…</p>}>
      <Docs />
    </Suspense>
  );
}
