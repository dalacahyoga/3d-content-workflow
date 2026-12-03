# CLAUDE.md — Media Workflow

Template studio video YouTube Shorts **"how things work"** berbahasa Indonesia: animasi 3D (Remotion + Three.js) + narasi ElevenLabs, dikelola dari **dashboard lokal** dengan agent Claude dan 4 gate approval owner (pemilik channel).
UI, docs, pesan error, dan komunikasi dengan owner dalam **Bahasa Indonesia**.

Setup dari nol: [README.md](README.md). Peta dokumen: [docs/README.md](docs/README.md).

## Menjalankan
```bash
npm run setup       # sekali: install dashboard, pipeline, remotion + unduh model whisper (alignment lokal)
npm run dashboard   # http://localhost:3000 (Next.js 16 dev)
npm run studio      # preview adegan Remotion interaktif
npm run previews    # thumbnail halaman Aset (hanya yang belum ada; --force = semua)
```
Bake AO model statis (opsional, Blender): `npm --prefix pipeline run bake -- models/<path>.glb` → `assets/models/baked/…` (pakai `<GltfModel … ao={1.8} />`).
Alat bantu sesi Claude Code: skill `.claude/skills/remotion-best-practices` · MCP `.mcp.json`: `context7` (dokumentasi Remotion/three/R3F/Next) dan `blender` (`npm run blender:mcp`). Alat `generate_3d`/`generate_gaussian_world`/Sketchfab di Blender MCP jangan dipakai (lisensi aset hanya CC0/CC-BY). Agent dashboard memakai `--strict-mcp-config --disable-slash-commands` (`jobs.ts`, `assistant.ts`, `claude.ts`) sehingga MCP & skill ini **tidak** ikut ke agent; jangan dihapus.
Butuh: Node 20+, ffmpeg (Homebrew; tanpa libass → subtitle dirender sebagai PNG), whisper-cpp, Claude Code login, `pipeline/.env` (`ELEVENLABS_API_KEY`). Blender opsional.

## Struktur
| Folder | Isi |
|---|---|
| `dashboard/` | Next.js 16 (App Router, `cacheComponents: true`). Data **berbasis file**, tanpa DB. `lib/store.ts` (data), `lib/agents.ts` (agent ide/script/storyboard), `lib/sceneBuilder.ts` (agent adegan), `lib/agentSpecs.ts` (spesifikasi agent + `AGENT_MODEL` model/effort; sinkronkan bila agent berubah), `lib/jobs.ts` (job background), `components/panels.tsx` (panel per tahap) |
| `pipeline/` | Mesin produksi Node: `import-vo`, `motion`, `assemble`, `still`, `cover`, `tts`, `sound`, `polyhaven`, `find-asset` (lihat `pipeline/README.md`). Gaya teks video di `config.mjs` (`ASSEMBLY.subtitle/overlay`) |
| `remotion/` | Animasi: `src/components` (`Cinematic`, langit `Sky`, `Ruangan`, `parts`, post-processing), `src/library` (bank model Kenney CC0, material, kamera, efek, cutaway, HDRI; demo di `library/demo`; **tanpa tokoh**), `src/scenes` (adegan per topik, dibuat Scene Builder), `catalog.json` (daftar adegan yang dibaca agent), `showcase.json` (etalase halaman Aset), `SCENE_GUIDE.md` (aturan membuat adegan) |
| `videos/<id>/` | Per video: `state.json` (tahap & job), `script.json`, `storyboard.json`, `vo/` (naskah + narasi), `feedback.jsonl` (catatan revisi), `output/` (hasil, boleh dihapus) |
| `data/` | `ideas.json` (bank ide), `channel.json` (brand + akun platform), `jadwal.json` (slot jam tayang), `biaya.jsonl` (pemakaian Claude), `rahasia/` (token OAuth: jangan dibaca/ditampilkan), `chat/` (riwayat Asisten) |
| `assets/` | `models/`, `hdri/`, `textures/`, `library/` (Kenney), `fonts/`, `sfx/` (diisi `npm run sound`), `previews/` (dibuat `npm run previews`), `CREDITS.json` (lisensi) |
| `docs/` | `konten/panduan.md` (aturan konten, **diisi owner**, dibaca agent), `produksi/` (alur, upload YouTube), `dashboard/arsitektur.md` |

## Alur produksi (tahap di `state.json.step`)
`script → storyboard → voice → render → review → publish → done`
1. Ide (Bank ide) → **Produksi** = Gate 1. Idea Scout menyarankan gaya per ide (kartun/realistis).
2. Script: Script Writer mengikuti `docs/konten/panduan.md` → approve = Gate 2 (menulis segmen ke storyboard + `vo/naskah.txt`). Format `singkat` (≤60 dtk) atau `panjang` (60–90 dtk) dipilih agent (`script.json` `format` + `formatWhy`); owner bisa memaksa lewat catatan generate ulang.
3. Storyboard: Visual Director memilih adegan dari `remotion/catalog.json`; shot tanpa adegan berisi `newScene` (brief) → **Scene Builder** membuat adegan + still → approve = Gate 3. `npm run still` juga membuat **lembar kontak** `output/stills/kontak/<shot>.jpg` (6 frame merata) untuk cek gerak.
4. Voice: owner generate narasi **utuh** di web ElevenLabs → upload → `import-vo` (Forced Alignment ElevenLabs, potong per segmen, pangkas jeda). Kalau kuota habis/gagal koneksi, otomatis pakai **alignment lokal** `pipeline/lib/alignLocal.mjs` (whisper.cpp); `--lokal` = langsung lokal. Kunci cadangan `ELEVENLABS_API_KEY_2` … `_9` (`lib/eleven.mjs`). Jangan beri `--prompt` naskah ke whisper.
5. SFX: entri `sfx` di storyboard (`name`, `segment`, `word`, `prompt`, `duration`) → `npm run sound -- ensure` (Freesound CC0 kalau ada `FREESOUND_API_KEY`, cadangan ElevenLabs AI) → `assets/sfx/<name>.mp3`, lisensi di `CREDITS.json`. Cek judul rekaman hasil pencarian otomatis. Suara suasana = `storyboard.ambience` (`from`/`to` detik atau id segmen, `"s5+1.2"` maju, `"s3-0.4"` mundur dari akhir segmen). `sfxMix: "natural"` → tiap SFX disetel ±-30 LUFS.
6. Render: `motion` (Remotion per shot, durasi ikut narasi, `{"$word": …}` = sinkron kata) + `assemble` (ffmpeg: subtitle, label `overlay`, SFX). Cover `output/cover.jpg` dari `npm run cover` (`videos/<id>/cover.json`), otomatis di akhir job render.
7. Review = Gate 4 → upload lewat halaman **Jadwal upload** (`/jadwal`, `lib/jadwal.ts`): kalender 7 hari dengan slot jam (`data/jadwal.json`), kit upload per video (`components/uploadKit.tsx`), catatan tayang + link per platform di `state.json.publish`. **Upload otomatis YouTube** (`lib/youtube.ts`, `docs/produksi/upload-youtube.md`): YouTube Data API resmi, OAuth (`YOUTUBE_CLIENT_ID/SECRET`, token `data/rahasia/youtube.json`).
- **Revisi script** setelah video jadi: tombol di tab Review (`set-step` → `script`). `shotSegmentGaps` (`lib/sfx.ts`) memblokir approve storyboard & render kalau shot/segmen tidak cocok. Kartu **Perlu diperbaiki sebelum render** (`Warnings`) menampilkan narasi basi, SFX/kata sinkron yang hilang; tombol **Minta rekomendasi kata** (`lib/wordSuggest.ts`).
- **Revisi suara** lewat panel **Review suara** (`components/soundReview.tsx`): SFX volume/geser/matikan/hapus, bisukan kata narasi (`storyboard.voMute`), rekam ulang kalimat (`import-vo --segments s3,s5`).

## Agent Claude
- Dipanggil via `claude -p --json-schema` memakai **login langganan** (bukan API key). Model & effort semua agent: `AGENT_MODEL` di `dashboard/lib/agentSpecs.ts`.
- **Scene Builder** (`lib/sceneBuilder.ts` + `jobs.ts:startClaudeJob`): Claude Code headless yang menulis file. WAJIB `--setting-sources project --permission-mode default --permission-prompts none` + `--allowedTools` terbatas. **Jangan hapus `--setting-sources project`**: tanpa itu izin global di `~/.claude/settings.json` ikut berlaku.
- Izin tulis di `--allowedTools` harus `Edit(/path)` (bukan `Write(path)`), path **diawali `/`** (relatif ke root proyek). Izin yang ditolak dicatat `⛔` di log job.
- **Agent belajar dari video yang disetujui** (`lib/learning.ts`): narasi final (Gate 2), storyboard & adegan (Gate 3), ide yang jadi/ditolak, dan catatan revisi owner (`videos/<id>/feedback.jsonl`). Konsekuensi: **approve gate = menjadikannya contoh**.
- **Gaya video** (`lib/gaya.ts`): `state.json` `gaya: "kartun" | "realistis"`. **Template tidak menyertakan tokoh**: buat komponennya di `remotion/src/library/`, catat di `library/README.md` + SCENE_GUIDE "Gaya video"; sebelum ada, agent membuat shot tanpa orang. Agent membedakan contoh per gaya.
- **Adegan manual** (`state.json` `adeganManual: true`): tombol agent storyboard/adegan dikunci (`assertAgentAllowed`).
- **Tahan koneksi putus** (`lib/net.ts`): `claudeJson` mengirim ulang; Scene Builder `--resume` (maks 3x); tombol **Lanjutkan** (`continue-scenes`).
- **Pemakaian Claude** (`lib/usage.ts`): tiap panggilan agent dicatat di `data/biaya.jsonl` (token + estimasi dolar setara API). `total_cost_usd` panggilan `--resume` (revisi/lanjutkan adegan, retry koneksi, Asisten) itu kumulatif per sesi: `recordUsage` menyimpan `session` + `costCum` dan mencatat selisihnya (beri `resumedFrom`). Panggilan agent baru wajib diberi `track` / `agent`.
- **Revisi adegan per shot**: catatan per kartu shot + catatan umum, satu job. Job sukses menghapus `output/clips/<shot>/` shot yang direvisi (`invalidateClips`).
- **Asisten** (`lib/assistant.ts`): tanya-jawab, **hanya baca** (`--tools Read Grep Glob`, `.env` ditolak).
- Aturan untuk agent ditaruh di `docs/konten/panduan.md` dan `remotion/SCENE_GUIDE.md`, bukan di skill.

## Jebakan yang sudah ditemukan
- **Waktu disimpan dalam WIB**, format `YYYY-MM-DDTHH:mm:ss` tanpa zona: pakai `wib()` / `parseWib()` (`dashboard/lib/time.ts`, `pipeline/lib/util.mjs`). Jangan `new Date().toISOString()`.
- **Turbopack sering tidak memuat ulang** `globals.css` dan file `lib/` server: stop server, `rm -rf dashboard/.next`, jalankan lagi.
- Next.js 16: baca `dashboard/AGENTS.md` + `node_modules/next/dist/docs/`. `params` berupa Promise; halaman klien pakai `useParams()` dibungkus `<Suspense>`; komponen server tidak boleh mengoper fungsi ke komponen klien.
- Remotion + Three: setelah aset async siap, `advance()` sebelum `continueRender` (sudah di `components/assets.ts`); `Asset` wajib `usePreloadAssets` di luar `<Cinematic>`. Mutasi per frame saat render, bukan di `useLayoutEffect`.
- Restart dashboard saat job berjalan → `state.json` tetap `job.status: running`; ubah manual ke `error`.
- **Post-processing** (`components/postfx.tsx`): render target sRGB 8-bit (`RGBA8`) + flag `isXRRenderTarget`; jangan ganti ke HalfFloat/linear. AO layar tidak bekerja di Chrome headless+ANGLE → bake AO di Blender.
- Kamera `Cinematic` punya `far=100` (dari kamera); prop `jauh` menaikkan batas ini.
- Adegan berat lama dimuat: `remotion.config.ts` memakai `setDelayRenderTimeoutInMilliseconds(120000)`. RAM kecil → render satu shot per perintah; isi `"concurrency": 1` di storyboard untuk adegan berat.
- Mengedit `remotion/src/library/*` saat sesi lain sedang render bisa membuat render gagal.
- ffmpeg + `atrim`/`concat` ke `libmp3lame` kadang gagal "inadequate AVFrame plane padding" → `asetnsamples=n=1152:p=0` (sudah di `import-vo`).
- **Durasi shot = durasi segmen dibagi `weight`**: kata sinkron (`$word`) bisa jatuh di luar shot; `motion` mencetak ⚠. Setelah menggeser weight, cek frame awal shot yang memanjang.
- Klip dengan format piksel berbeda → `assemble` menormalkan ke yuv420p/bt709 dan `-reinit_filter 0`.

## Halaman Aset (`dashboard/app/aset/page.tsx`)
Tab: **Karakter** (kosong sampai tokoh dibuat) · **Latar & tempat** (Luar · Ruangan · HDRI) · **Objek 3D** · **Adegan** · **Audio** · **Lisensi**. Etalase = `remotion/showcase.json` (`group`: karakter, gerak, manusia, latar, ruangan); grup baru wajib didaftarkan di `SHOW_GROUPS` + `KARAKTER_SUB`/`LATAR_SUB`.

## Konvensi
- Gaya teks video default netral (putih bergaris tepi); ubah di `pipeline/config.mjs` sesuai identitas channel.
- Aturan konten: `docs/konten/panduan.md` (kerangka, diisi owner). Aturan adegan: `remotion/SCENE_GUIDE.md`. 1 unit ≈ 10 cm, tanpa teks di 3D.
- Objek 3D: kode dulu; model CC0 untuk benda organik/rumit (`<GltfModel gaya="satin"|"palet">`).
- Hashtag placeholder `#namachannel` (`lib/agents.ts`, `lib/jadwal.ts`) diganti hashtag channel sendiri.
- Lisensi aset: hanya CC0/CC-BY, catat di `assets/CREDITS.json`. Narasi ElevenLabs akun gratis = non-komersial.
