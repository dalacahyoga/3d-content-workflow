'use client';
// Library aset per tab: Karakter (kartun/realistis), Latar & tempat, Objek 3D, Adegan, Audio, Lisensi.
// Thumbnail & klip dari `npm run previews`; filter gaya video (kartun/realistis) di header berlaku untuk Karakter & Adegan.
import { Box, Boxes, Clapperboard, CloudRain, ExternalLink, FileText, ImageOff, Mic, Music, PersonStanding, Play, RefreshCw, Sofa, Sun, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, CopyButton, EmptyState, PageHeader, Skeleton, api, fmtSize } from '@/components/ui';

type FileInfo = { name: string; path: string; size: number; preview?: string | null };
type Pakai = { id: string; gaya: string };
type Comp = { id: string; topic: string; description: string; props: Record<string, unknown>; preview: string | null; manual?: boolean; gaya?: string; dipakai: Pakai[] };
type Sfx = FileInfo & { dipakai: Pakai[]; suasana: boolean };
type LibAsset = { id: string; category: string; file: string; animations?: string[]; preview: string | null };
type Show = { id: string; group: string; title: string; subtitle?: string; comp: string; props: Record<string, unknown>; usage?: string; preview: string | null; video: string | null };
type Assets = { compositions: Comp[]; parts: string[]; sceneFiles: string[]; libraryFiles: string[]; models: FileInfo[]; library: LibAsset[]; showcase: Show[]; hdri: FileInfo[]; sfx: Sfx[]; voices: FileInfo[]; credits: Record<string, string>[] };

type Tab = 'karakter' | 'latar' | 'objek' | 'adegan' | 'audio' | 'lisensi';
type GayaF = 'semua' | 'kartun' | 'realistis';
type Ico = React.ComponentType<{ className?: string }>;

const COLS5 = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';
const COLS4 = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
const SHOW_GROUPS: { key: string; title: string; icon: Ico; cols: string }[] = [
  { key: 'karakter', title: 'Tokoh kartun', icon: PersonStanding, cols: COLS5 },
  { key: 'gerak', title: 'Gerak tokoh kartun', icon: Play, cols: COLS5 },
  { key: 'manusia', title: 'Tokoh realistis', icon: UserRound, cols: COLS4 },
  { key: 'latar', title: 'Latar luar', icon: Sun, cols: COLS4 },
  { key: 'ruangan', title: 'Ruangan', icon: Sofa, cols: COLS4 },
];

/** Sub-filter tiap tab: key → grup etalase yang ditampilkan. `gaya` = hanya tampil kalau filter gaya cocok. */
const KARAKTER_SUB: { key: string; label: string; groups: string[]; gaya?: GayaF; note?: string }[] = [
  { key: 'kartun', label: 'Kartun', groups: ['karakter', 'gerak'], gaya: 'kartun', note: 'tokoh kartun' },
  { key: 'realistis', label: 'Realistis', groups: ['manusia'], gaya: 'realistis', note: 'tokoh realistis' },
];
const LATAR_SUB: { key: string; label: string; groups: string[] }[] = [
  { key: 'luar', label: 'Luar', groups: ['latar'] },
  { key: 'ruangan', label: 'Ruangan', groups: ['ruangan'] },
  { key: 'hdri', label: 'HDRI', groups: [] },
];
/** Asal model di assets/models/<folder>. */
const modelSource = (name: string) => (name === 'kenney' ? 'kenney' : ['anatomi', 'baked', 'kit', 'eksperimen'].includes(name) ? 'sendiri' : 'polyhaven');
const SOURCE_LABEL: Record<string, string> = { kenney: 'Kenney', polyhaven: 'Poly Haven', sendiri: 'Buatan sendiri' };
const vidNo = (id: string) => id.slice(0, 2);
/** Gaya adegan: ikut gaya video pemakai; belum dipakai → field `gaya` catalog.json (kosong = kartun), adegan manual = realistis. */
const sceneGaya = (c: Comp) => new Set(c.dipakai.length ? c.dipakai.map((v) => v.gaya) : [c.gaya ?? (c.manual ? 'realistis' : 'kartun')]);

const CATEGORY: Record<string, string> = { people: 'Orang', buildings: 'Bangunan', road: 'Jalan', vehicles: 'Kendaraan', furniture: 'Perabot', nature: 'Alam', industry: 'Industri' };
const fileUrl = (p: string) => `/api/assets-file/${p}`;
type PreviewRun = { running: boolean; ok?: boolean; done?: number; total?: number };
let thumbVer = 0; // diset halaman setelah preview diperbarui
/** "city-kit-roads/road-straight" → "Road straight", "tableRound" → "Table round" */
const nice = (s: string) => {
  const t = (s.split('/').pop() ?? s).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ---------- Bagian umum ----------

function Thumb({ src, alt, aspect = 'aspect-square' }: { src?: string | null; alt: string; aspect?: string }) {
  return (
    <div className={`${aspect} relative w-full overflow-hidden bg-[#0b0e14]`}>
      {src ? (
        <img src={`${fileUrl(src)}?v=${thumbVer}`} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-[1.03]" />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-center text-xs text-white/40">
          <div><ImageOff className="mx-auto mb-1.5 size-6" />Belum ada preview</div>
        </div>
      )}
    </div>
  );
}

/** Klip etalase: video loop tanpa suara (poster = still tengah). Tanpa klip → jatuh ke Thumb. */
function Clip({ video, poster, alt, aspect }: { video: string | null; poster: string | null; alt: string; aspect: string }) {
  if (!video) return <Thumb src={poster} alt={alt} aspect={aspect} />;
  return (
    <div className={`${aspect} relative w-full overflow-hidden bg-[#0b0e14]`}>
      <video
        src={`${fileUrl(video)}?v=${thumbVer}`}
        poster={poster ? `${fileUrl(poster)}?v=${thumbVer}` : undefined}
        aria-label={alt}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 size-full object-cover"
      />
    </div>
  );
}

/** Kartu seragam: thumbnail di atas, judul + keterangan, baris meta di bawah. Tinggi rata dalam satu baris grid. */
function AssetCard({ thumb, title, subtitle, meta, onClick }: { thumb: React.ReactNode; title: string; subtitle?: React.ReactNode; meta?: React.ReactNode; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-line bg-panel text-left shadow-card transition hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-accent">
      {thumb}
      <div className="flex flex-1 flex-col gap-1 p-3">
        <div className="truncate text-sm font-semibold" title={title}>{title}</div>
        {subtitle && <div className="line-clamp-2 text-xs text-muted">{subtitle}</div>}
        {meta && <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">{meta}</div>}
      </div>
    </button>
  );
}

const Grid = ({ children, cols = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5' }: { children: React.ReactNode; cols?: string }) => <div className={`grid gap-3 ${cols}`}>{children}</div>;

function Section({ icon: Icon, title, count, children }: { icon: React.ComponentType<{ className?: string }>; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-muted" />{title}{count !== undefined && <Badge>{count}</Badge>}</h2>
      {children}
    </section>
  );
}

const Hint = ({ children }: { children: React.ReactNode }) => <p className="rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted">{children}</p>;
const Code = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-panel-2 px-1.5 py-0.5 text-[12px]">{children}</code>;

function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-line bg-panel shadow-card sm:rounded-2xl">
        <button onClick={onClose} aria-label="Tutup" className="absolute right-3 top-3 z-10 rounded-lg bg-black/40 p-1 text-white hover:bg-black/60"><X className="size-5" /></button>
        {children}
      </div>
    </div>
  );
}

// ---------- Detail (modal) ----------

function SceneDetail({ c }: { c: Comp }) {
  const presets = Object.entries(c.props).filter(([, v]) => typeof v === 'object' && v !== null) as [string, Record<string, string>][];
  const plain = Object.entries(c.props).filter(([, v]) => typeof v !== 'object' || v === null);
  return (
    <div className="grid sm:grid-cols-[240px_1fr]">
      <div className="bg-[#0b0e14] sm:rounded-l-2xl"><Thumb src={c.preview} alt={c.id} aspect="aspect-[9/16]" /></div>
      <div className="space-y-4 p-5">
        <div>
          <div className="text-xs font-medium text-muted">{c.topic}{c.dipakai.length > 0 && <> · video {c.dipakai.map((v) => vidNo(v.id)).join(', ')}</>}</div>
          <h2 className="pr-8 text-xl font-semibold">{c.id}</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted">{c.description}</p>
        {presets.map(([name, opts]) => (
          <div key={name} className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">{name}</div>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {Object.entries(opts).map(([k, v]) => (
                <li key={k} className="flex gap-3 px-3 py-2 text-sm"><code className="w-20 shrink-0 text-xs font-semibold text-accent">{k}</code><span className="text-muted">{v}</span></li>
              ))}
            </ul>
          </div>
        ))}
        {plain.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Props lain</div>
            <ul className="space-y-1 text-sm">{plain.map(([k, v]) => <li key={k}><code className="text-xs font-semibold text-accent">{k}</code> <span className="text-muted">— {String(v)}</span></li>)}</ul>
          </div>
        )}
        <Hint>Preview bergerak: <Code>npm run studio</Code> lalu pilih <b>{c.id}</b>.</Hint>
      </div>
    </div>
  );
}

function LibDetail({ x }: { x: LibAsset }) {
  const snippet = `<Asset id="${x.id}"${x.animations?.includes('idle') ? ' anim="idle"' : ''} />`;
  return (
    <div className="grid sm:grid-cols-[320px_1fr]">
      <div className="sm:rounded-l-2xl sm:overflow-hidden"><Thumb src={x.preview} alt={x.id} /></div>
      <div className="space-y-4 p-5">
        <div>
          <div className="text-xs font-medium text-muted">{CATEGORY[x.category] ?? x.category} · {x.id.split('/')[0]}</div>
          <h2 className="pr-8 text-xl font-semibold">{nice(x.id)}</h2>
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Pakai di adegan</div>
          <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-code px-3 py-2 text-xs text-white">{snippet}</code><CopyButton text={snippet} label="Salin" /></div>
        </div>
        {x.animations?.length ? (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">{x.animations.length} animasi</div>
            <div className="flex flex-wrap gap-1.5">{x.animations.map((n) => <span key={n} className="rounded-md bg-panel-2 px-2 py-0.5 text-xs text-muted">{n}</span>)}</div>
          </div>
        ) : null}
        <p className="text-xs text-muted">Warna otomatis disesuaikan ke palet rumah (<Code>styled</Code>), CC0 dari Kenney.</p>
      </div>
    </div>
  );
}

function ShowDetail({ x }: { x: Show }) {
  const studio = `${x.comp} · ${Object.entries(x.props).map(([k, v]) => `${k}: ${v}`).join(', ')}`;
  return (
    <div className="grid sm:grid-cols-[280px_1fr]">
      <div className="sm:rounded-l-2xl sm:overflow-hidden"><Clip video={x.video} poster={x.preview} alt={x.title} aspect="aspect-[9/16]" /></div>
      <div className="space-y-4 p-5">
        <div>
          <div className="text-xs font-medium text-muted">{SHOW_GROUPS.find((g) => g.key === x.group)?.title ?? x.group}</div>
          <h2 className="pr-8 text-xl font-semibold">{x.title}</h2>
          {x.subtitle && <p className="mt-1 text-sm text-muted">{x.subtitle}</p>}
        </div>
        {x.usage && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Pakai di adegan</div>
            <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-code px-3 py-2 text-xs text-white" title={x.usage}>{x.usage}</code><CopyButton text={x.usage} label="Salin" /></div>
          </div>
        )}
        <Hint>Lihat di Studio: <Code>npm run studio</Code> → <b>{studio}</b></Hint>
      </div>
    </div>
  );
}

// ---------- Halaman ----------

/** Deretan chip filter (satu pilihan). */
function Chips<K extends string>({ items, value, onChange }: { items: { key: K; label: string; count?: number; note?: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <button key={it.key} onClick={() => onChange(it.key)} title={it.note} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${value === it.key ? 'border-accent bg-accent/12 text-accent' : 'border-line bg-panel text-muted hover:text-text'}`}>
          {it.label}
          {it.count !== undefined && <span className="ml-1 opacity-60">{it.count}</span>}
          {it.note && <span className="ml-1.5 hidden font-normal opacity-60 sm:inline">· {it.note}</span>}
        </button>
      ))}
    </div>
  );
}

const store = {
  get: (k: string) => { try { return localStorage.getItem(`aset.${k}`); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(`aset.${k}`, v); } catch {} },
};
const TABS: Tab[] = ['karakter', 'latar', 'objek', 'adegan', 'audio', 'lisensi'];

export default function Aset() {
  const [a, setA] = useState<Assets | null>(null);
  const [tab, setTabRaw] = useState<Tab>('karakter');
  const [gaya, setGayaRaw] = useState<GayaF>('semua');
  const [sub, setSub] = useState<Record<string, string>>({ karakter: 'semua', latar: 'semua', objek: 'semua', audio: 'sfx' });
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState<{ kind: 'scene'; c: Comp } | { kind: 'lib'; x: LibAsset } | { kind: 'show'; x: Show } | null>(null);
  const [run, setRun] = useState<PreviewRun | null>(null);
  const [ver, setVer] = useState(0); // naik setiap preview diperbarui → URL gambar baru (lewati cache browser)
  useEffect(() => {
    api<Assets>('/api/assets').then(setA);
    api<PreviewRun>('/api/assets/previews').then(setRun).catch(() => {});
    const t = store.get('tab') as Tab | null;
    if (t && TABS.includes(t)) setTabRaw(t);
    const g = store.get('gaya') as GayaF | null;
    if (g === 'kartun' || g === 'realistis') setGayaRaw(g);
  }, []);
  const setTab = (t: Tab) => { setTabRaw(t); store.set('tab', t); };
  const setGaya = (g: GayaF) => { setGayaRaw(g); store.set('gaya', g); };
  const setSubOf = (t: string) => (k: string) => setSub((s) => ({ ...s, [t]: k }));
  // Selama render preview berjalan: cek status tiap 2 detik, muat ulang daftar aset setelah selesai.
  useEffect(() => {
    if (!run?.running) return;
    const t = setInterval(async () => {
      const r = await api<PreviewRun>('/api/assets/previews');
      setRun(r);
      if (!r.running) {
        setA(await api<Assets>('/api/assets'));
        setVer(Date.now());
      }
    }, 2000);
    return () => clearInterval(t);
  }, [run?.running]);
  const refreshPreviews = async () => setRun(await api<PreviewRun>('/api/assets/previews', {}));

  const objek = useMemo(() => {
    if (!a) return [];
    const lib = a.library.map((x) => ({ kind: 'lib' as const, x, src: 'kenney', cat: x.category }));
    const mod = a.models.map((m) => ({ kind: 'model' as const, m, src: modelSource(m.name), cat: '' }));
    return [...lib, ...mod];
  }, [a]);
  const objSrc = sub.objek;
  const objItems = objek.filter((o) => (objSrc === 'semua' || o.src === objSrc) && (cat === 'all' || o.cat === cat));
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    objek.filter((o) => o.cat && (objSrc === 'semua' || o.src === objSrc)).forEach((o) => m.set(o.cat, (m.get(o.cat) ?? 0) + 1));
    return [...m.entries()];
  }, [objek, objSrc]);

  const gayaOk = (g?: GayaF) => !g || gaya === 'semua' || g === gaya;
  const kSubs = KARAKTER_SUB.filter((x) => gayaOk(x.gaya));
  const showOf = (groups: string[]) => a?.showcase.filter((x) => groups.includes(x.group)) ?? [];
  const scenes = a?.compositions.filter((c) => gaya === 'semua' || sceneGaya(c).has(gaya)) ?? [];
  const sfxShort = a?.sfx.filter((f) => !f.suasana) ?? [];
  const sfxAmb = a?.sfx.filter((f) => f.suasana) ?? [];
  const kSel = kSubs.some((x) => x.key === sub.karakter) ? sub.karakter : 'semua'; // sub yang disembunyikan filter gaya → Semua
  const kGroups = (kSel === 'semua' ? kSubs.filter((x) => x.key !== 'arsip') : kSubs.filter((x) => x.key === kSel)).flatMap((x) => x.groups);
  const lSel = sub.latar;

  const tabs: { key: Tab; label: string; icon: Ico; count?: number }[] = [
    { key: 'karakter', label: 'Karakter', icon: PersonStanding, count: a ? showOf(kSubs.flatMap((x) => x.groups)).length : undefined },
    { key: 'latar', label: 'Latar & tempat', icon: Sun, count: a ? showOf(LATAR_SUB.flatMap((x) => x.groups)).length + a.hdri.length : undefined },
    { key: 'objek', label: 'Objek 3D', icon: Boxes, count: a ? objek.length : undefined },
    { key: 'adegan', label: 'Adegan', icon: Clapperboard, count: a ? scenes.length : undefined },
    { key: 'audio', label: 'Audio', icon: Music, count: a ? a.sfx.length + a.voices.length : undefined },
    { key: 'lisensi', label: 'Lisensi', icon: FileText, count: a?.credits.length },
  ];
  thumbVer = ver;
  const missing = a ? [...a.compositions, ...a.library, ...a.models, ...a.hdri].filter((x) => !x.preview).length + a.showcase.filter((x) => !x.video).length : 0;

  const showGrid = (groups: string[]) =>
    SHOW_GROUPS.filter((g) => groups.includes(g.key)).map((g) => {
      const items = a!.showcase.filter((x) => x.group === g.key);
      if (!items.length) return null;
      return (
        <Section key={g.key} icon={g.icon} title={g.title} count={items.length}>
          <Grid cols={g.cols}>
            {items.map((x) => (
              <AssetCard key={x.id} onClick={() => setOpen({ kind: 'show', x })} thumb={<Clip video={x.video} poster={x.preview} alt={x.title} aspect="aspect-[9/16]" />} title={x.title} subtitle={x.subtitle} />
            ))}
          </Grid>
        </Section>
      );
    });
  const vidBadges = (v: Pakai[]) => (v.length ? <Badge tone="accent">video {v.map((x) => vidNo(x.id)).join(', ')}</Badge> : <Badge>belum dipakai</Badge>);

  return (
    <div>
      <PageHeader
        icon={Boxes}
        title="Aset"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-line bg-panel p-0.5 text-xs font-medium" title="Gaya video: menyaring tab Karakter & Adegan">
              {(['semua', 'kartun', 'realistis'] as GayaF[]).map((g) => (
                <button key={g} onClick={() => setGaya(g)} className={`rounded-md px-2.5 py-1 capitalize transition ${gaya === g ? 'bg-accent text-white' : 'text-muted hover:text-text'}`}>{g}</button>
              ))}
            </div>
            <Button busy={run?.running} onClick={refreshPreviews} title="Render preview yang belum ada dan adegan yang baru diubah">
              {!run?.running && <RefreshCw className="size-4" />}
              {run?.running ? `Membuat preview${run.total ? ` ${run.done}/${run.total}` : '…'}` : 'Perbarui preview'}
            </Button>
          </div>
        }
      />
      {run && !run.running && run.ok === false && <div className="mb-4"><Hint>Pembuatan preview gagal. Lihat log di <Code>assets/previews/last-run.log</Code>.</Hint></div>}

      <div className="-mx-4 mb-6 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max gap-1">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition ${tab === t.key ? 'border-accent text-text' : 'border-transparent text-muted hover:text-text'}`}>
              <t.icon className="size-4" />
              {t.label}
              {t.count !== undefined && <span className={`rounded-full px-1.5 text-[11px] ${tab === t.key ? 'bg-accent/12 text-accent' : 'bg-panel-2 text-muted'}`}>{t.count}</span>}
            </button>
          ))}
        </div>
      </div>

      {missing > 0 && !run?.running && tab !== 'audio' && tab !== 'lisensi' && (
        <div className="mb-4"><Hint>{missing} aset belum punya preview. Klik <b>Perbarui preview</b> di kanan atas.</Hint></div>
      )}

      {!a ? (
        <Grid>{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] rounded-xl" />)}</Grid>
      ) : tab === 'karakter' ? (
        <div className="space-y-8">
          <Chips
            items={[{ key: 'semua', label: 'Semua' }, ...kSubs.map((x) => ({ key: x.key, label: x.label, count: showOf(x.groups).length, note: x.note }))]}
            value={kSel}
            onChange={setSubOf('karakter')}
          />
          {showGrid(kGroups)}
          <p className="text-xs text-muted">Template belum menyertakan tokoh. Buat komponen tokohmu di <Code>remotion/src/library/</Code>, buat demonya, lalu daftarkan di etalase (grup <Code>karakter</Code>, <Code>gerak</Code>, atau <Code>manusia</Code>). Daftar etalase: <Code>remotion/showcase.json</Code>. Klik kartu untuk kode siap salin.</p>
        </div>
      ) : tab === 'latar' ? (
        <div className="space-y-8">
          <Chips
            items={[{ key: 'semua', label: 'Semua' }, ...LATAR_SUB.map((x) => ({ key: x.key, label: x.label, count: x.key === 'hdri' ? a.hdri.length : showOf(x.groups).length }))]}
            value={lSel}
            onChange={setSubOf('latar')}
          />
          {showGrid((lSel === 'semua' ? LATAR_SUB : LATAR_SUB.filter((x) => x.key === lSel)).flatMap((x) => x.groups))}
          {(lSel === 'semua' || lSel === 'hdri') && (
            <Section icon={CloudRain} title="HDRI · pencahayaan per tempat" count={a.hdri.length}>
              <Grid cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {a.hdri.map((h) => (
                  <AssetCard key={h.path} thumb={<Thumb src={h.preview} alt={h.name} aspect="aspect-[2/1]" />} title={nice(h.name.replace(/_\dk\.hdr$|\.hdr$/i, ''))} subtitle={h.name} meta={<Badge>{fmtSize(h.size)}</Badge>} />
                ))}
              </Grid>
              <p className="text-xs text-muted">Dipetakan ke nama tempat di <Code>remotion/src/library/hdri.ts</Code> (<Code>HDRI['dapur']</Code>, <Code>hdriUntuk(latar)</Code>).</p>
            </Section>
          )}
          <p className="text-xs text-muted">Langit: <Code>components/Sky.tsx</Code>, ruangan: <Code>components/Ruangan.tsx</Code>.</p>
        </div>
      ) : tab === 'objek' ? (
        objek.length ? (
          <div className="space-y-4">
            <Chips
              items={[{ key: 'semua', label: 'Semua sumber', count: objek.length }, ...(['kenney', 'polyhaven', 'sendiri'] as const).map((k) => ({ key: k, label: SOURCE_LABEL[k], count: objek.filter((o) => o.src === k).length }))]}
              value={objSrc}
              onChange={(k) => { setSubOf('objek')(k); setCat('all'); }}
            />
            {cats.length > 1 && (
              <Chips items={[{ key: 'all', label: 'Semua kategori' }, ...cats.map(([k, n]) => ({ key: k, label: CATEGORY[k] ?? k, count: n }))]} value={cat} onChange={setCat} />
            )}
            <Grid>
              {objItems.map((o) =>
                o.kind === 'lib' ? (
                  <AssetCard key={o.x.id} onClick={() => setOpen({ kind: 'lib', x: o.x })} thumb={<Thumb src={o.x.preview} alt={o.x.id} />} title={nice(o.x.id)} subtitle={CATEGORY[o.x.category] ?? o.x.category} meta={<><Badge tone="ok">Kenney</Badge>{o.x.animations?.length ? <Badge tone="accent">{o.x.animations.length} animasi</Badge> : null}</>} />
                ) : (
                  <AssetCard key={o.m.path} thumb={<Thumb src={o.m.preview} alt={o.m.name} />} title={nice(o.m.name)} subtitle={o.m.path} meta={<><Badge>{fmtSize(o.m.size)}</Badge><Badge tone="ok">{SOURCE_LABEL[o.src]}</Badge></>} />
                ),
              )}
            </Grid>
            <p className="text-xs text-muted">Kenney dipakai lewat <Code>&lt;Asset id=…&gt;</Code> (palet rumah), model lain lewat <Code>&lt;GltfModel gaya=&quot;satin&quot;&gt;</Code>. Ingat: kode dulu, CC0 hanya untuk benda organik/rumit. Tambah dari Poly Haven: <Code>npm --prefix pipeline run polyhaven -- --model &lt;id&gt;</Code></p>
          </div>
        ) : (
          <EmptyState icon={Boxes} title="Belum ada objek 3D" />
        )
      ) : tab === 'adegan' ? (
        <div className="space-y-8">
          {scenes.length ? (
            <Grid cols={COLS4}>
              {scenes.map((c) => {
                const preset = Object.entries(c.props).find(([, v]) => typeof v === 'object' && v !== null) as [string, Record<string, string>] | undefined;
                return (
                  <AssetCard
                    key={c.id}
                    onClick={() => setOpen({ kind: 'scene', c })}
                    thumb={<Thumb src={c.preview} alt={c.id} aspect="aspect-[4/5]" />}
                    title={c.id}
                    subtitle={c.topic}
                    meta={<>{c.manual ? <Badge tone="warn">manual</Badge> : preset ? <Badge>{Object.keys(preset[1]).length} {preset[0]}</Badge> : null}{vidBadges(c.dipakai)}</>}
                  />
                );
              })}
            </Grid>
          ) : (
            <EmptyState icon={Clapperboard} title="Belum ada adegan untuk gaya ini" />
          )}
          <Section icon={Play} title="Komponen umum" count={a.parts.length}>
            <div className="flex flex-wrap gap-2">{a.parts.map((p) => <span key={p} className="rounded-lg border border-line bg-panel px-2.5 py-1 text-xs">{p}</span>)}</div>
            <p className="text-xs text-muted">File adegan: {a.sceneFiles.join(', ') || '—'}{a.libraryFiles.length > 0 && <> · Library: {a.libraryFiles.join(', ')}</>}</p>
          </Section>
        </div>
      ) : tab === 'audio' ? (
        <div className="space-y-8">
          <Chips
            items={[{ key: 'sfx', label: 'SFX', count: sfxShort.length }, { key: 'suasana', label: 'Suasana', count: sfxAmb.length }, { key: 'narator', label: 'Narator', count: a.voices.length }]}
            value={sub.audio}
            onChange={setSubOf('audio')}
          />
          {sub.audio === 'narator' ? (
            <Section icon={Mic} title="Sampel suara narator" count={a.voices.length}>
              {a.voices.length ? <Grid cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{a.voices.map((s) => <AudioCard key={s.path} f={s} icon={Mic} />)}</Grid> : <EmptyState icon={Mic} title="Belum ada sampel" />}
              <p className="text-xs text-muted">Narator: pilih suara di ElevenLabs Voice Library (<Code>npm --prefix pipeline run voices -- list</Code>).</p>
            </Section>
          ) : sub.audio === 'suasana' ? (
            <Section icon={CloudRain} title="Suara suasana (ambience)" count={sfxAmb.length}>
              <Grid cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{sfxAmb.map((s) => <AudioCard key={s.path} f={s} icon={CloudRain} meta={vidBadges(s.dipakai)} />)}</Grid>
              <p className="text-xs text-muted">Rekaman panjang yang di-loop pelan lewat <Code>storyboard.ambience</Code> (<Code>from</Code>/<Code>to</Code> per segmen).</p>
            </Section>
          ) : (
            <Section icon={Music} title="Efek suara" count={sfxShort.length}>
              <Grid cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{sfxShort.map((s) => <AudioCard key={s.path} f={s} icon={Music} meta={vidBadges(s.dipakai)} />)}</Grid>
              <p className="text-xs text-muted">Dibuat otomatis dari entri <Code>sfx</Code> storyboard (<Code>npm run sound -- ensure</Code>): Freesound CC0, cadangan ElevenLabs.</p>
            </Section>
          )}
        </div>
      ) : a.credits.length ? (
        <div className="overflow-x-auto rounded-xl border border-line shadow-card">
          <table className="w-full text-sm">
            <thead className="bg-panel-2 text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-4 py-2.5">Aset</th><th className="px-4 py-2.5">Jenis</th><th className="px-4 py-2.5">Lisensi</th><th className="px-4 py-2.5 text-right">Sumber</th></tr></thead>
            <tbody>
              {a.credits.map((c, i) => (
                <tr key={i} className="border-t border-line bg-panel">
                  <td className="px-4 py-2.5 font-medium">{c.id}</td>
                  <td className="px-4 py-2.5 text-muted">{c.type}</td>
                  <td className="px-4 py-2.5"><Badge tone={c.license === 'CC0' ? 'ok' : 'warn'}>{c.license}</Badge></td>
                  <td className="px-4 py-2.5 text-right"><a className="inline-flex items-center gap-1 text-accent hover:underline" href={c.source} target="_blank" rel="noreferrer">buka <ExternalLink className="size-3.5" /></a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={FileText} title="Belum ada catatan lisensi" />
      )}

      {open && <Modal onClose={() => setOpen(null)}>{open.kind === 'scene' ? <SceneDetail c={open.c} /> : open.kind === 'show' ? <ShowDetail x={open.x} /> : <LibDetail x={open.x} />}</Modal>}
    </div>
  );
}

function AudioCard({ f, icon: Icon, meta }: { f: FileInfo; icon: Ico; meta?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border border-line bg-panel p-3 shadow-card">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent"><Icon className="size-4" /></span>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold" title={f.name}>{f.name.replace(/\.(mp3|wav)$/i, '')}</div>
          <div className="text-xs text-muted">{f.name.split('.').pop()?.toUpperCase()} · {fmtSize(f.size)}</div>
        </div>
      </div>
      {meta && <div className="flex flex-wrap gap-1.5">{meta}</div>}
      <audio controls preload="none" src={fileUrl(f.path)} className="mt-auto h-9 w-full" />
    </div>
  );
}
