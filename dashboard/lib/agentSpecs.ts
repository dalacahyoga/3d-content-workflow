// Spesifikasi agent AI ("pegawai AI") untuk halaman Agent AI & Pengaturan.
// Bahan belajar (contoh dari semua video yang disetujui + catatan revisi owner) dikumpulkan lib/learning.ts.
// Data murni (tanpa fs) supaya bisa dipakai komponen klien. Jaga tetap sinkron dengan lib/agents.ts, lib/sceneBuilder.ts, lib/claude.ts.

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
/** Model & effort tiap agent: SATU-SATUNYA tempat mengatur (dipakai kode agent dan halaman Agent AI).
 *  Alias Claude Code: 'opus' = Claude Opus 5.5. Fable 5.2 pakai nama lengkap 'claude-fable-5-2'
 *  (alias 'fable' di Claude Code 2.1.310 masih Fable 5.1). Default effort Opus 5.5 = medium, jadi selalu set eksplisit. */
export const AGENT_MODEL = {
  'idea-scout': { model: 'opus', label: 'Opus 5.5', effort: 'high' },
  'script-writer': { model: 'opus', label: 'Opus 5.5', effort: 'high' },
  'visual-director': { model: 'opus', label: 'Opus 5.5', effort: 'high' },
  'scene-builder': { model: 'opus', label: 'Opus 5.5', effort: 'high' },
  // chat tanya-jawab: medium supaya jawaban cepat
  asisten: { model: 'opus', label: 'Opus 5.5', effort: 'medium' },
} as const satisfies Record<string, { model: string; label: string; effort: Effort }>;

export type AgentSpec = {
  id: string;
  name: string;
  role: string;
  status: 'aktif' | 'rencana';
  /** id di AGENT_MODEL (agent aktif) */
  modelKey?: keyof typeof AGENT_MODEL;
  /** cara dijalankan */
  mode?: string;
  /** tahap produksi & tombol yang memicu */
  trigger: string;
  input: string[];
  output: string[];
  /** file aturan yang dibaca agent (edit di sini, bukan di kode) */
  rules: string[];
  /** alat & izin yang diberikan */
  tools?: string[];
  limits?: string[];
  gate?: string;
  code?: string;
};

export const AGENTS: AgentSpec[] = [
  {
    id: 'idea-scout',
    name: 'Idea Scout',
    role: 'Mencari ide video "how things work" yang layak diproduksi',
    status: 'aktif',
    modelKey: 'idea-scout',
    mode: 'claude -p, output JSON terstruktur (--json-schema), tanpa tools',
    trigger: 'Bank ide → tombol Generate ide (1–12 ide, opsional fokus topik)',
    input: ['Panduan konten', 'Katalog adegan Remotion (prioritas pakai ulang)', 'Daftar topik yang sudah ada (tidak diulang)', 'Belajar: semua ide yang sudah jadi video (contoh baik) + ide yang ditolak owner (dihindari)', 'Fokus permintaan owner'],
    output: ['Per ide: topik (maks 6 kata), hook (maks 12 kata), momen wow, aset yang dipakai ulang / "baru: …", alasan populer', 'Saran gaya video (kartun / realistis) + alasannya; owner memilih gaya final saat Produksi', 'Disimpan ke data/ideas.json (status baru)'],
    rules: ['docs/konten/panduan.md', 'remotion/catalog.json'],
    tools: ['Tidak ada (hanya menulis jawaban JSON)'],
    limits: ['Timeout 15 menit'],
    gate: 'Gate 1: owner memilih ide → Produksi',
    code: 'lib/agents.ts · generateIdeas',
  },
  {
    id: 'script-writer',
    name: 'Script Writer',
    role: 'Menulis naskah narasi dengan hook kuat; memilih format sesuai konten: singkat ≤60 dtk atau panjang 60–90 dtk',
    status: 'aktif',
    modelKey: 'script-writer',
    mode: 'claude -p, output JSON terstruktur (--json-schema), tanpa tools',
    trigger: 'Halaman video, tahap Script → Generate / Revisi script',
    input: ['Topik + catatan ide', 'Gaya video (kartun / realistis) dari state.json', 'Panduan konten (struktur, rumus hook, gaya bahasa, bagian Gaya video)', 'Belajar: narasi final video bergaya SAMA yang lolos Gate 2 (maks 5, contoh utama) + gaya lain di bagian terpisah (maks 3, pola bahasa saja)', 'Belajar: catatan revisi script owner di video lain (berlabel gaya)', 'Catatan revisi owner'],
    output: ['Format (singkat/panjang) + alasannya', '3 variasi hook', 'Segmen naskah sesuai struktur di panduan, diakhiri segmen penutup', 'Daftar fakta + sumber', 'Judul, deskripsi, hashtag YouTube', 'Disimpan ke videos/<id>/script.json'],
    rules: ['docs/konten/panduan.md', 'videos/*/storyboard.json (lolos Gate 2)'],
    tools: ['Tidak ada (hanya menulis jawaban JSON)'],
    limits: ['Timeout 15 menit'],
    gate: 'Gate 2: approve script → segmen ke storyboard + vo/naskah.txt',
    code: 'lib/agents.ts · generateScript',
  },
  {
    id: 'visual-director',
    name: 'Visual Director',
    role: 'Menyusun storyboard: shot, adegan, label, dan SFX',
    status: 'aktif',
    modelKey: 'visual-director',
    mode: 'claude -p, output JSON terstruktur (--json-schema), tanpa tools',
    trigger: 'Halaman video, tahap Storyboard → Generate storyboard; kartu peringatan → Minta rekomendasi kata (kata pemicu SFX/animasi yang hilang setelah script direvisi, hanya saran)',
    input: ['Segmen script', 'Gaya video: kartun atau realistis (shot berorang realistis selalu newScene)', 'Panduan konten (gaya visual)', 'Katalog adegan Remotion bergaya sama (catalogFor; realistis: entri kartun terpisah, hanya shot tanpa orang)', 'Belajar: storyboard video bergaya SAMA yang lolos Gate 3 (maks 4 terbaru) + daftar adegannya', 'Belajar: catatan revisi storyboard owner di video bergaya sama + gaya lain di bagian terpisah (hanya pelajaran umum)', 'Catatan owner'],
    output: ['1–2 shot per segmen (segmen, porsi durasi, visual, label teks)', 'Adegan dari katalog, atau brief newScene kalau belum ada', 'Daftar SFX (nama, segmen, kata pemicu, prompt, durasi), bunyi natural & pelan (sfxMix: natural)', 'Disimpan ke videos/<id>/storyboard.json'],
    rules: ['docs/konten/panduan.md', 'remotion/catalog.json'],
    tools: ['Tidak ada (hanya menulis jawaban JSON)'],
    limits: ['Timeout 15 menit'],
    gate: 'Gate 3: approve storyboard (setelah semua shot punya adegan + still)',
    code: 'lib/agents.ts · generateStoryboard · lib/wordSuggest.ts · suggestWords',
  },
  {
    id: 'scene-builder',
    name: 'Scene Builder',
    role: 'Membuat adegan animasi 3D baru untuk shot yang belum punya adegan',
    status: 'aktif',
    modelKey: 'scene-builder',
    mode: 'Claude Code headless (stream-json) yang menulis file, izin dibatasi',
    trigger: 'Halaman video, tahap Storyboard → Buat adegan (shot newScene) / Revisi adegan (catatan per shot + umum, dikirim sekaligus)',
    input: ['Brief newScene + narasi tiap shot', 'Gaya video: kartun atau realistis (tokoh dari remotion/src/library/, aturan di SCENE_GUIDE "Gaya video")', 'Panduan adegan & bank aset (64 model CC0 + efek)', 'Belajar: membaca min. 2 adegan bergaya sama yang sudah disetujui (pola preset, skala, kamera)', 'Belajar: catatan revisi adegan owner di video bergaya sama + gaya lain di bagian terpisah (hanya pelajaran umum)', 'Catatan owner / catatan revisi'],
    output: ['remotion/src/scenes/<Nama>.tsx dengan preset per shot', 'Didaftarkan di Root.tsx + catalog.json', 'Storyboard: newScene → remotion {composition, props}', 'Still per shot (output/stills) + lembar kontak gerak 6 frame (output/stills/kontak) + ringkasan revisi', 'Setelah sukses: thumbnail adegan (npm run previews)'],
    rules: ['remotion/SCENE_GUIDE.md', 'remotion/src/library/README.md', 'remotion/SCENE_GUIDE.md bagian "Gaya video" (tokoh per gaya)'],
    tools: [
      'Baca: semua file (Read, Glob, Grep)',
      'Tulis: remotion/src/scenes/**, Root.tsx, catalog.json, storyboard video itu',
      'Perintah: typecheck Remotion, render still, find-asset (cari & unduh model CC0 Poly Haven/Kenney)',
      'Pengaturan global owner diabaikan (--setting-sources project); MCP & skill proyek tidak dimuat (--strict-mcp-config --disable-slash-commands)',
    ],
    limits: ['Anggaran (estimasi) $16 per job, $8 per revisi', 'Maks 3 putaran perbaikan still', 'Revisi melanjutkan sesi yang sama (--resume)', 'Koneksi putus → tunggu internet (maks 15 mnt) lalu lanjut otomatis, maks 3x; tetap gagal → tombol "Lanjutkan"', 'Menulis kerangka adegan + storyboard sedini mungkin, baru disempurnakan', 'Objek 3D dibangun dari kode dulu; model CC0 hanya untuk benda organik/rumit, wajib GltfModel gaya="satin"/"palet" (tidak mentah)', 'Video dengan storyboard & adegan manual (adeganManual) dikunci: agent menolak'],
    gate: 'Hasilnya direview di Gate 3',
    code: 'lib/sceneBuilder.ts · startSceneBuilder, reviseScenes, continueScenes',
  },
  {
    id: 'asisten',
    name: 'Asisten',
    role: 'Menjawab pertanyaan owner seputar proyek (video, job, storyboard, aset, panduan) lewat chat di pojok kanan',
    status: 'aktif',
    modelKey: 'asisten',
    mode: 'Claude Code headless (stream-json), HANYA BACA, percakapan disambung (--resume)',
    trigger: 'Tombol Asisten di pojok kanan bawah semua halaman; kolom chat di tiap kartu Bank ide',
    input: ['Pertanyaan owner', 'Konteks halaman yang sedang dibuka (mis. video + tahap + status job)', 'File proyek yang dibacanya sendiri (state, storyboard, log job, panduan, katalog)'],
    output: ['Jawaban teks (markdown) yang tampil bertahap', 'Riwayat chat di data/chat/<id>.json (chat ide: data/chat/idea-<id>.json)', 'Chat ide: usulan perubahan ide (blok usulan) yang diterapkan owner lewat tombol Terapkan'],
    rules: ['CLAUDE.md', 'lib/assistant.ts (prompt sistem)'],
    tools: ['Baca: file di dalam proyek (Read, Glob, Grep)', 'Ditolak: semua .env (kunci API), menulis file, menjalankan perintah', 'Pengaturan global owner diabaikan (--setting-sources project); MCP & skill proyek tidak dimuat (--strict-mcp-config --disable-slash-commands)'],
    limits: ['Tanpa batas anggaran per pertanyaan (biaya tetap tercatat di data/biaya.jsonl)', 'Timeout 5 menit'],
    code: 'lib/assistant.ts · app/api/chat · components/Assistant.tsx · components/chat.tsx · app/ideas (IdeaChat)',
  },
  {
    id: 'producer',
    name: 'Producer',
    role: 'Menjalankan narasi ElevenLabs API → render → rakit video otomatis',
    status: 'rencana',
    trigger: 'Fase 2 roadmap',
    input: ['Naskah final', 'Storyboard'],
    output: ['Video final siap review'],
    rules: [],
  },
  {
    id: 'trend-scout',
    name: 'Trend Scout',
    role: 'Memantau topik yang sedang ramai untuk bahan ide',
    status: 'rencana',
    trigger: 'Fase 3 roadmap',
    input: ['Tren YouTube/TikTok/Google'],
    output: ['Usulan ide ke Bank ide'],
    rules: [],
  },
  {
    id: 'publisher',
    name: 'Publisher',
    role: 'Upload & jadwal ke YouTube, TikTok, Instagram, Facebook',
    status: 'rencana',
    trigger: 'Fase 3 roadmap (setelah Gate 4)',
    input: ['Video final', 'Judul, deskripsi, hashtag', 'Akun di halaman Akun & channel'],
    output: ['Video terjadwal ±18.00 WIB', 'Label konten AI'],
    rules: [],
  },
  {
    id: 'analyst',
    name: 'Analyst',
    role: 'Membaca metrik (views, retensi, CTR) dan membuat laporan mingguan',
    status: 'rencana',
    trigger: 'Fase 3 roadmap',
    input: ['Statistik platform'],
    output: ['Laporan mingguan', 'Hook/topik terbaik sebagai contoh untuk Script Writer'],
    rules: [],
  },
];
