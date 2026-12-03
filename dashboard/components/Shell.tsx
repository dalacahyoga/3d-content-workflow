'use client';
// Kerangka aplikasi: sidebar di desktop, drawer di mobile.
import { AtSign, BookOpen, Bot, Boxes, CalendarDays, ChartColumn, Clapperboard, House, Lightbulb, Menu, Settings, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Assistant from './Assistant';
import ThemeToggle from './ThemeToggle';

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; soon?: boolean; match?: string[] };
const GROUPS: { title?: string; items: Item[] }[] = [
  {
    items: [
      { href: '/', label: 'Home', icon: House },
      { href: '/jadwal', label: 'Jadwal upload', icon: CalendarDays },
      { href: '/konten', label: 'Konten', icon: Clapperboard, match: ['/videos'] },
      { href: '/ideas', label: 'Bank ide', icon: Lightbulb },
      { href: '/aset', label: 'Aset', icon: Boxes },
      { href: '/channel', label: 'Akun & channel', icon: AtSign },
      { href: '/agents', label: 'Agent AI', icon: Bot },
    ],
  },
  {
    title: 'Segera',
    items: [
      { href: '/analitik', label: 'Analitik', icon: ChartColumn, soon: true },
    ],
  },
  {
    title: 'Lainnya',
    items: [
      { href: '/docs', label: 'Dokumentasi', icon: BookOpen },
      { href: '/pengaturan', label: 'Pengaturan', icon: Settings },
    ],
  },
];

function isActive(path: string, it: Item) {
  if (it.href === '/') return path === '/';
  return path === it.href || path.startsWith(it.href + '/') || (it.match ?? []).some((m) => path.startsWith(m));
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-8 place-items-center rounded-lg bg-white/15 text-xs font-bold text-white">MW</span>
      <span className="leading-tight">
        <span className="block text-white">Studio</span>
        <span className="block text-[10px] font-medium uppercase tracking-[0.06em] text-white/50">Media Workflow</span>
      </span>
    </Link>
  );
}

function Nav({ path, onNavigate }: { path: string; onNavigate?: () => void }) {
  return (
    <nav className="space-y-6">
      {GROUPS.map((g, i) => (
        <div key={i} className="space-y-1">
          {g.title && <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-white/40">{g.title}</div>}
          {g.items.map((it) => {
            const active = isActive(path, it);
            const Icon = it.icon;
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={onNavigate}
                className={`group flex items-center gap-3 rounded-[9px] px-3 py-2.5 text-sm font-medium transition ${active ? 'bg-[#22b8d4]/16 text-white shadow-[inset_2px_0_0_#22b8d4]' : 'text-white/60 hover:bg-white/7 hover:text-white'}`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="flex-1">{it.label}</span>
                {it.soon && <span className="rounded-full bg-white/10 px-1.5 text-[10px] text-white/60">segera</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex sticky top-0 h-screen flex-col gap-8 border-r border-white/10 bg-sidebar px-4 py-6">
        <div className="px-1"><Brand /></div>
        <Nav path={path} />
        <div className="mt-auto border-t border-white/10 pt-4"><ThemeToggle /></div>
      </aside>

      {/* Top bar mobile */}
      <header className="lg:hidden sticky top-0 z-20 flex h-14 items-center justify-between bg-sidebar px-4">
        <Brand />
        <button aria-label="Buka menu" onClick={() => setOpen(true)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white">
          <Menu className="size-5" />
        </button>
      </header>

      {/* Drawer mobile */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-30">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col gap-8 overflow-y-auto bg-sidebar px-4 py-5">
            <div className="flex items-center justify-between px-1">
              <Brand />
              <button aria-label="Tutup menu" onClick={() => setOpen(false)} className="rounded-lg p-2 text-white/70 hover:text-white"><X className="size-5" /></button>
            </div>
            <Nav path={path} onNavigate={() => setOpen(false)} />
            <div className="mt-auto border-t border-white/10 pt-4"><ThemeToggle /></div>
          </div>
        </div>
      )}

      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-9 lg:py-7">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
      <Assistant />
    </div>
  );
}
