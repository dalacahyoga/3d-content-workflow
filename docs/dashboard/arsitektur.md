# Arsitektur Dashboard

Dashboard web berisi "pegawai AI" yang mengerjakan tiap tahap konten, dengan **approval owner di setiap gate**. Versi lokal sudah berjalan (lihat bagian 0). Sisanya rencana.

← [Kembali ke peta dokumen](../README.md)

## 0. Yang sudah dibangun (MVP lokal, 2026-11-22)

| Bagian | Implementasi |
|---|---|
| Aplikasi | Next.js 16 di `dashboard/`, jalan lokal (`npm run dashboard`) |
| Data | **File, tanpa database**: `data/ideas.json`, `data/channel.json`, `data/jadwal.json`, `videos/<id>/state.json`, `script.json`, `storyboard.json` |
| Agent | `dashboard/lib/agents.ts` memanggil `claude -p` dengan `--json-schema` (output terstruktur). Model & effort semua agent diatur di `AGENT_MODEL` (`lib/agentSpecs.ts`), sekarang semua Opus 5.5 effort high. Aturan konten dibaca dari `docs/konten/panduan.md`, daftar adegan dari `remotion/catalog.json` |
| Job | `dashboard/lib/jobs.ts` menjalankan `npm run import-vo / motion / assemble` di background; log di `videos/<id>/output/logs/`. Langkah yang sedang dikerjakan dicatat di `state.job.step/stepNo/steps` (untuk agent: tool terakhir, mis. "Menulis scenes/X.tsx"); label job di `lib/steps.ts` (`jobLabel`, `jobText`) |
| Biaya Claude | `lib/usage.ts`: `recordUsage` menambah satu baris ke `data/biaya.jsonl` per panggilan (`claudeJson` lewat opsi `track`, job Scene Builder per percobaan di event `result`, Asisten tanpa `video`). Angka dari `total_cost_usd` + `usage` hasil `claude -p` (estimasi setara API; langganan = tidak ditagih per panggilan). Pada `--resume` `total_cost_usd` kumulatif seluruh sesi, jadi `recordUsage` (opsi `resumedFrom`) mencatat selisih dengan entri terakhir sesi yang sama (`session`, `costCum`); sesi tanpa catatan sebelumnya → taksiran dari token (`costFromTokens`). `videoUsage(id)` → kartu **Pemakaian Claude** di halaman video (token sebagai angka utama, dolar sebagai keterangan; total, per agent, per panggilan) |
| Riwayat narasi | `app/api/videos/[id]/voice` mencatat tiap upload di `vo/riwayat.json` (nama file asli, ukuran, waktu, lokasi); narasi lama bernama sama dipindah ke `vo/riwayat/<waktu>-<nama>` (tidak ditimpa). Panel Voice menampilkan riwayat + path lengkap di laptop (Copy path, tombol Finder = aksi `reveal-vo` → `open -R`, dibatasi ke folder `vo/`). Browser tidak memberi folder asal file (mis. Downloads), hanya nama file aslinya (`lib/voHistory.ts`). Tombol **Hapus** per kartu = aksi `delete-vo` (`deleteVo`): menghapus file audio + entrinya di riwayat, dibatasi ke file audio di `vo/`, ditolak saat job berjalan; audio yang sudah diimport (`output/audio`) tidak ikut dihapus. File timpa per kalimat tersimpan di `vo/segmen/<waktu>-<segmen>-<suara>.mp3` dengan field `segments` (badge "timpa s3") |
| Review suara | `components/soundReview.tsx`, tampil di tab Render (tanpa tombol render kedua) & Review. **SFX**: putar, volume 0–2, geser −3…+3 dtk dari kata pemicu, Aktif (matikan = `off: true` di storyboard, dilewati `assemble`), Hapus; disimpan sekaligus lewat aksi `update-sfx` (indeks + nama dicocokkan; ditolak saat job berjalan). **Narasi**: tiap kalimat tampil sebagai kata yang bisa diklik (`voWords` di `GET /api/videos/<id>`, dari `output/audio/<seg>.json`; indeks sama dengan `wordsFromAlignment`). Klik kata/rentang → **Bisukan** = aksi `update-vomute` → `storyboard.voMute` (dipakai `assemble`: gain 0 + ramp 30 ms, kata hilang dari subtitle), **Suarakan lagi** menghapusnya. **Rekam ulang kalimat**: putar `output/audio/<seg>.mp3`, copy teksnya ke ElevenLabs, upload → `POST /api/videos/<id>/voice` dengan `segments` → job `import-vo --segments` (step → render). Revisi di sini tidak masuk `feedback.jsonl` (bukan pelajaran agent) |
| Revisi setelah jadi | Tab Review: **Revisi script** / **Ganti narasi** / **Revisi storyboard** = aksi `set-step` (halaman otomatis pindah ke tab tahap baru). `ScriptPanel` menampilkan kotak peringatan kalau video sudah lewat tahap script. Pengaman (`lib/sfx.ts`): `voStale` (narasi beda dengan naskah), `staleShotWords` (kata `$word` animasi hilang), `shotSegmentGaps` (shot memakai segmen yang hilang / segmen tanpa shot → approve storyboard & render ditolak), semua tampil di `Warnings` |
| Kata pemicu | Bagian Efek suara: **Ganti kata pemicu** per SFX (pilih segmen + kata, aksi `update-sfx` dengan `segment`). Kartu `Warnings` → **Minta rekomendasi kata** = aksi `suggest-words` (`lib/wordSuggest.ts`, model Visual Director, tercatat di biaya): saran untuk SFX & `$word` yang hilang disimpan di `output/saran-kata.json` (dipakai hanya selama teks segmen sama), terisi otomatis di `WordPicker` beserta alasannya; storyboard baru berubah saat owner menekan Simpan. `sound ensure` tidak lagi exit 1 untuk kata pemicu yang hilang (hanya file SFX yang gagal dibuat) |
| Gate | Gate 1 di Bank ide; Gate 2–4 di halaman video (tombol Approve) |
| Scene Builder | `dashboard/lib/sceneBuilder.ts`: Claude Code headless (`claude -p`, stream-json) dengan izin terbatas. Hanya boleh menulis `remotion/src/scenes/**`, `Root.tsx`, `catalog.json`, storyboard video itu, dan hanya boleh menjalankan typecheck, render still, serta `find-asset` (cari & unduh model CC0 dari Poly Haven / ±880 model Kenney). Aturan di `remotion/SCENE_GUIDE.md`. Revisi melanjutkan sesi yang sama (`--resume`). Batas anggaran per job `--max-budget-usd`. Izin tulis memakai aturan `Edit(/path)`: `Write(path)` diabaikan Claude Code, dan awalan `/` (root proyek) wajib supaya aturan tetap berlaku setelah agent `cd` di Bash. Izin yang ditolak dicatat `⛔` di log; kalau yang ditolak penulisan file **di dalam proyek**, job ditandai **error** (bukan "Selesai"); penolakan tulis di luar proyek (coretan `/tmp`) hanya dicatat karena agent biasanya beralih ke Edit dan tetap selesai. Pesan agent di log dipotong 4.000 karakter (ringkasan akhir & catatan revisi tetap terbaca). Setelah sukses, job menjalankan `npm run previews -- --only scenes` (opsi `after` di `startClaudeJob`) supaya thumbnail adegan di halaman Aset ikut diperbarui. **Koneksi putus** (`lib/net.ts`, `isNetworkError`): job menunggu internet (cek DNS `api.anthropic.com` tiap 30 dtk, maks 15 mnt) lalu `--resume` sesi yang sama dengan `CONTINUE_PROMPT`, maks 3x; log mencatat `⏸`/`▶`. Tetap gagal → tombol **Lanjutkan** (`continue-scenes`, job `scene-lanjut`, tanpa catatan feedback). Prompt meminta kerangka adegan + Root/catalog/storyboard ditulis sedini mungkin. `claudeJson` (agent JSON) juga mengirim ulang panggilan yang sama setelah error jaringan. **Revisi per shot**: tiap kartu shot punya kolom catatan, catatan umum + tombol "Kirim revisi" di bawah daftar shot; semua dikirim dalam satu job (`revise-scenes` dengan `shotNotes`), draf tersimpan di localStorage browser. Agent diminta mengubah hanya shot yang disebut (preset ikut disebut) dan merender ulang still shot itu saja (`--shots`); kalau ada catatan umum, semua still dirender ulang. Di `feedback.jsonl` tercatat sebagai `[shot 07] …` / `[umum] …`. Setelah job adegan sukses, klip render lama shot yang direvisi dihapus (`invalidateClips`, opsi `onSuccess` di `startClaudeJob`) karena `motion` hanya membandingkan props, bukan kode adegan |
| Halaman Aset | `app/aset/page.tsx` + `app/api/assets` (field `preview` per item, `dipakai` = video pemakai dari storyboard untuk adegan & SFX). Tab: Karakter (Kartun · Realistis; isinya tokoh buatan sendiri dari `remotion/showcase.json`, template tidak menyertakan tokoh), Latar & tempat (Luar · Ruangan · HDRI), Objek 3D (Kenney + `assets/models`, filter sumber), Adegan (catalog + adegan manual), Audio (SFX · Suasana · Narator), Lisensi; filter gaya di header menyaring Karakter & Adegan. Thumbnail dibuat `remotion/src/library/tools/previews.mjs` (komposisi `AssetThumb`: satu aset, kamera menyesuaikan ukuran, palet rumah). Tombol **Perbarui preview** → `app/api/assets/previews` (status di memori server) |
| Asisten (chat) | Tombol di pojok kanan bawah semua halaman (`components/Assistant.tsx`, dipasang di `Shell`). Server `app/api/chat` + `lib/assistant.ts`: `claude -p` stream-json + `--include-partial-messages` (teks tampil bertahap), **hanya baca** (`--tools Read Grep Glob`, `--setting-sources project`, `--permission-prompts none`, `.env` ditolak lewat `--disallowedTools`). Baca di luar proyek otomatis ditolak; jangan menambah deny `Read(~/**)` karena proyek ada di dalam home dan semua file jadi terblokir. Tiap pertanyaan diawali konteks halaman (video + tahap + job terakhir). Percakapan disambung `--resume`, riwayat di `data/chat/<id>.json`, id percakapan aktif di `localStorage` browser. Model di `AGENT_MODEL.asisten` (Opus 5.5, effort medium), tanpa `--max-budget-usd` (biaya tetap tercatat), timeout 5 menit. Indikator dev Next dipindah ke kanan atas supaya tidak menutupi panel. **Chat ide**: kolom chat di tiap kartu Bank ide membuka jendela chat ide itu (`IdeaChat` di `app/ideas/page.tsx`, logika stream bersama di `components/chat.tsx`). `POST /api/chat` dengan `ideaId` → id tetap `idea-<id>`, konteks = isi ide terkini (`ideaContext`). Claude tetap hanya baca: usulan ditulis di blok ```` ```usulan {json} ```` ```` dan diterapkan owner lewat tombol **Terapkan** (`POST /api/ideas/<id>` `action: update`, field `topic/hook/wow/why/reuse`; ide yang sudah jadi video ditolak). `GET /api/ideas` menambah `chat` = jumlah pesan |
| Bahan belajar agent | `lib/learning.ts`. Tidak ada video yang dikunci sebagai contoh. Script Writer: narasi final (storyboard.segments) semua video dengan step > script, maks 6 terbaru. Visual Director: shot semua video dengan step > storyboard, maks 4 terbaru, + daftar adegan yang dipakai video itu. Scene Builder: daftar file adegan yang disetujui, wajib membaca min. 2. Idea Scout: ide ber-`videoId` (contoh) dan ide `rejected` (hindari). Catatan revisi owner disimpan per tahap (`script`/`storyboard`/`scene`) di `videos/<id>/feedback.jsonl` setelah aksi sukses, lalu 12 catatan terbaru dari video lain disisipkan sebagai pelajaran. **Gaya video** (`lib/gaya.ts`, `kartun`/`realistis`): contoh storyboard, adegan, dan catatan revisi storyboard/adegan hanya dari video bergaya sama |
| Bank ide | `app/ideas/page.tsx`. Badge kesiapan ("Butuh adegan baru" / "Komponen tersedia") dibaca dari kolom `reuse` ide (`baru: …`), dan **hanya tampil untuk ide yang belum jadi video** (setelah diproduksi, adegan barunya sudah dibuat Scene Builder). ID ide berurutan `i001…`; ide baru melanjutkan nomor terbesar. Idea Scout menyarankan gaya (`gaya`/`gayaWhy`, ★ di pemilih); owner memilih gaya di kartu sebelum **Produksi** (`POST /api/ideas/<id>` `action: approve, gaya`) |
| Branding dashboard | Sidebar (`Brand` di `components/Shell.tsx`, bawaan "Studio · Media Workflow"), judul tab (`app/layout.tsx`), favicon `app/icon.png`. Ganti dengan logo/nama channel sendiri |
| Halaman Agent AI | `app/agents/page.tsx`: grid kartu ringkas (ikon, nama, peran, badge model + effort) untuk agent aktif dan yang direncanakan; klik kartu → **preview detail** (panel modal, tutup via X/latar/Esc) berisi pemicu, input, output, alat & izin, batas, gate, file aturan. Sumber data tunggal `lib/agentSpecs.ts` (juga dipakai daftar agent di Pengaturan). **Model & effort** tiap agent diatur di `AGENT_MODEL` (file yang sama) dan dibaca langsung oleh `lib/agents.ts` dan `lib/sceneBuilder.ts`. Bawaan (fokus kualitas): semua agent Opus 5.5 effort high; timeout agent JSON 15 menit; anggaran estimasi Scene Builder $16/job, $8/revisi. Kalau adegan masih kurang: naikkan Scene Builder ke effort `xhigh` atau `claude-fable-5-2`. **Ubah agent di `lib/agents.ts`/`sceneBuilder.ts` → perbarui juga `agentSpecs.ts`** |
| Halaman Akun & channel | `app/channel/page.tsx` + `app/api/channel` (GET; POST `{platform, patch}` ubah nama/handle/URL/status/catatan/checklist). Data `data/channel.json` (identitas brand + email/no. HP + akun YouTube/TikTok/Instagram/Facebook, per akun: nama, handle, URL, jenis, login, email, no. HP, catatan, checklist). Tampilan: kartu brand + tab per platform dengan logo resmi (`components/PlatformIcon.tsx`, path Simple Icons CC0). Jangan simpan password |
| Jadwal upload | `app/jadwal/page.tsx` + `app/api/jadwal` (GET; POST `schedule` / `post` / `slots` / `upload-youtube` / `cover`) + `lib/jadwal.ts` (MVP manual). Slot jam default di `data/jadwal.json` (`{ slots: ["18:00"] }`, ubah sesuai jadwal channel-mu). Per video di `state.json.publish`: `at` (jam tayang WIB `YYYY-MM-DDTHH:mm`) + `posts.<platform>` `{ url, at, src }`. Tampilan: kartu angka (siap tayang + stok hari, terjadwal, belum dijadwal, tayang 7 hari), kalender 7 hari (slot kosong = pilih video, slot ±30 mnt = "Waktunya!"), kit upload per video (`?v=<id>` membuka langsung; dipakai link di tab Upload): preview + unduh video, **cover** (`CoverEditor`: gambar `output/cover.jpg`, unduh, 2 baris teks + pilihan shot dari still → aksi `cover` = tulis `videos/<id>/cover.json` + jalankan `pipeline/scripts/cover.mjs`, ±1 dtk; data `cover` dari `coverInfo` di `lib/jadwal.ts`; job render juga membuat cover di langkah terakhir dengan `--soft`), ubah jam tayang, kartu per platform berisi caption utuh + Copy (dari `script.youtube`: YouTube = judul + deskripsi + hashtag, TikTok/IG/FB = judul + hashtag; semua platform maks 5 hashtag yang sama lewat `tags5`: `#namachannel` → hashtag topik), tombol Upload, kolom link, **✓ Sudah tayang** / Batalkan; daftar Sudah tayang dengan ikon platform. **Jam dari link** (`postTimeFromUrl`): TikTok = ID video >> 32 (detik unix), IG = shortcode → media ID >> 23 + epoch IG, YouTube = `publishDate` dari halaman publik, FB tidak bisa tanpa login → ikut jam IG (`src: 'ig'`); gagal dibaca = jam saat diklik (`src: 'manual'`). `publish.at` = posting paling awal yang jamnya dari link. Semua akun aktif (`channel.json`) tercatat → step `done`; batal saat tadinya lengkap → kembali `publish`. Caption **tanpa** label AI, .srt, atau atribusi ElevenLabs |
| Waktu | Semua waktu yang disimpan dalam **WIB** `YYYY-MM-DDTHH:mm:ss` tanpa zona: `wib()` / `parseWib()` di `lib/time.ts`, `wib()` di `pipeline/lib/util.mjs`. Jangan `toISOString()` langsung (UTC). Jangan simpan waktu UTC |
| Komponen UI bersama | `components/ui.tsx`: `Card`, `Badge`, `StatCard`, `EmptyState`, `JobIcon` (ikon proses kecil), `Skeleton` (placeholder memuat). Pakai ini supaya semua halaman seragam |
| Belum | Trend Scout, upload otomatis TikTok (butuh audit) & IG/FB (Graph API), analitik. YouTube sudah: [upload-youtube.md](../produksi/upload-youtube.md) |

**Catatan keamanan:** agent yang menulis file dijalankan dengan `--setting-sources project` supaya **tidak mewarisi izin global** di `~/.claude/settings.json` (di laptop ini global mengizinkan `Write`/`Edit`/`Bash` tanpa batas). Tanpa flag ini, batas izin agent tidak berlaku. Semua agent juga memakai `--strict-mcp-config --disable-slash-commands` (`jobs.ts`, `assistant.ts`, `claude.ts`): MCP proyek (`.mcp.json`: context7, blender) & skill `.claude/skills` hanya untuk sesi Claude Code interaktif, tidak ikut ke agent (juga tidak memuat connector claude.ai).

**Batasan restart:** semua data di file, jadi restart dashboard tidak menghapus apa pun. Tapi job yang sedang berjalan saat restart ikut mati dan `state.json` tetap `running`, sehingga video terkunci sampai status diubah manual (perbaikan otomatis belum dibuat).

**Batasan otomatisasi:** adegan pertama dari Scene Builder bisa meleset dan perlu 1–2 revisi. Semakin banyak komponen di `remotion/`, semakin sering storyboard bisa dirakit dari adegan yang sudah ada tanpa kode baru.

## 1. Alur besar

```
[Trend Scout] → [Idea & Script Writer] → [Visual Director] → [Producer] → [Publisher & Analyst]
                      │ Gate 1 & 2             │ Gate 3          │ Gate 4        │
                      ▼                        ▼                 ▼               ▼
                 pilih ide,              preview animasi    approve video   metrik → feedback
                 approve script          per shot           + caption       ke Trend & Writer
```

Semua alur dikendalikan **Orchestrator** (kode biasa: state machine + job queue), bukan LLM.

## 2. Agent (5 + 1 orchestrator)

Prinsip: **tidak semua "pegawai" harus LLM.** Langkah mekanis cukup kode biasa: lebih murah, cepat, dan mudah di-debug.

| # | Pegawai | Jenis | Tugas | Model |
|---|---|---|---|---|
| 0 | **Orchestrator** | Kode | Status konten, antrian job, gate approval, retry | — |
| 1 | **Trend Scout** | Kode + LLM murah | Ambil tren (Google Trends, YouTube trending, TikTok Creative Center), beri skor | Haiku |
| 2 | **Idea & Script Writer** | LLM | Batch 10 ide → owner pilih → script + 3 hook, sesuai [panduan konten](../konten/panduan.md) | Opus 5.5 |
| 3 | **Visual Director** | LLM | Script → storyboard: pilih adegan Remotion + props, label, momen sinkron; rekomendasi kata pemicu setelah script direvisi | Opus 5.5 |
| 4 | **Producer** | Kode | Narasi ElevenLabs → `import-vo` → `motion` → `assemble` (pipeline yang sudah ada) | — |
| 5 | **Publisher & Analyst** | Kode + LLM murah | Judul/deskripsi/hashtag, upload terjadwal, metrik, laporan mingguan | Haiku |

- Ide + script digabung dalam satu agent supaya konteks tidak dikirim dua kali.
- Trend Scout **ditunda ke Fase 3**. Ide evergreen "how things work" cukup untuk berbulan-bulan.
- **Producer sudah ada** dalam bentuk `pipeline/`. Dashboard tinggal memanggilnya.

## 3. Gate approval

| Gate | Yang direview | Catatan |
|---|---|---|
| 1 | Pilih ide dari batch | Cukup klik |
| 2 | Script + hook | Bisa edit langsung |
| 3 | Preview animasi per shot | Revisi per shot (render ulang 1 shot saja) |
| 4 | Video final + judul/caption | Cek terakhir sebelum publish |

Aksi di setiap gate: **Approve / Revisi (dengan catatan) / Tolak**. Revisi hanya mengirim catatan + artefak tahap itu ke agent.

## 4. Status konten (state machine)

```
IDEA_PROPOSED → IDEA_APPROVED → SCRIPT_DRAFT → SCRIPT_APPROVED
→ STORYBOARD_DRAFT → PREVIEW_READY → PREVIEW_APPROVED
→ VOICE_READY → VIDEO_RENDERING → VIDEO_READY → VIDEO_APPROVED → SCHEDULED → PUBLISHED
(setiap gate bisa → REVISION_REQUESTED / REJECTED)
```

## 5. Tech stack

| Bagian | Pilihan |
|---|---|
| Dashboard | Next.js |
| Database | File JSON (sekarang); Postgres kalau nanti pindah ke server |
| Orchestrator / job queue | Inngest / Temporal / BullMQ |
| Storage | Cloudflare R2 / S3 |
| LLM | Claude (Haiku, Sonnet, Opus) |
| Animasi | Remotion + Three.js (render lokal / worker) |
| Suara | ElevenLabs API (paket berbayar), timing kata via timestamps / Forced Alignment |
| Render akhir | ffmpeg |
| Publish | Manual lewat halaman Jadwal upload (sekarang); nanti YouTube Data API, IG/FB Graph API |

## 6. Hemat token

- **Artefak ringkas:** setiap agent menerima JSON tahap sebelumnya, bukan riwayat chat.
- **Prompt caching:** panduan konten, contoh script terbaik, daftar komponen animasi.
- **Output JSON terstruktur**, tanpa teks basa-basi.
- **Batch API** untuk pekerjaan tidak mendesak (batch ide, scoring tren).
- **Model bertingkat:** Haiku untuk scoring/caption, Sonnet/Opus hanya untuk script.

## 7. Biaya operasional (perkiraan)

| Komponen | / bulan |
|---|---|
| LLM untuk agent | $5–20 |
| Hosting dashboard + DB + storage | $0–30 |
| ElevenLabs (sudah dihitung di [produksi](../produksi/alur.md#5-biaya)) | ±$5 |

## 8. Catatan platform (ekspansi nanti)

- **TikTok Content Posting API:** butuh audit app. Sebelum lolos audit, posting hanya bisa private.
- **Instagram:** akun Business/Creator yang terhubung ke Facebook Page. Reels bisa lewat Graph API.
- **YouTube:** upload otomatis sudah ada ([upload-youtube.md](../produksi/upload-youtube.md)); sejak 2 Nov 2026 tanpa audit tidak dikunci private, 1 upload ≈ 100 unit kuota.
- **Data tren:** dari sumber resmi, bukan scraping yang melanggar ToS.
- **Label AI:** wajib di YouTube & TikTok untuk konten sintetis.
