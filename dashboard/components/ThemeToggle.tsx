'use client';
// Pilihan tema: Terang / Gelap (default Terang). Disimpan di localStorage, diterapkan sebagai kelas .dark di <html>.
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
const KEY = 'theme';

function apply(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
}

/** Dipasang di <head> supaya tema terpasang sebelum halaman tampil (tanpa kedip). */
export const themeInitScript = `(function(){try{document.documentElement.classList.toggle('dark',localStorage.getItem('${KEY}')==='dark')}catch(e){}})()`;

const OPTIONS: { key: Theme; label: string; icon: typeof Sun }[] = [
  { key: 'light', label: 'Terang', icon: Sun },
  { key: 'dark', label: 'Gelap', icon: Moon },
];

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => {
    try {
      setTheme(localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light');
    } catch {}
  }, []);

  const choose = (t: Theme) => {
    setTheme(t);
    try {
      localStorage.setItem(KEY, t);
    } catch {}
    apply(t);
  };

  return (
    <div>
      <div className="mb-2 px-1 text-[11px] font-medium uppercase tracking-wider text-white/50">Tampilan</div>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1">
        {OPTIONS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => choose(key)}
            aria-pressed={theme === key}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition ${theme === key ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'}`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
