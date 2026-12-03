# Alur Produksi

Cara mengubah script yang sudah di-approve menjadi video siap upload. Detail perintah ada di [pipeline/README.md](../../pipeline/README.md).

← [Kembali ke peta dokumen](../README.md)

## 0. Lewat dashboard (cara utama)

```bash
npm run dashboard        # dari root project → http://localhost:3000
```

Menu: **Home** (ringkasan, apa yang perlu dikerjakan, job berjalan) · **Konten** (papan/daftar semua video; ikon kecil di pojok kartu = ada proses berjalan/gagal, detail di tooltip) · **Bank ide** (tab Belum dipilih / Dipilih / Ditolak / Semua) · **Aset** (adegan 3D, bank aset, model, HDRI, SFX, suara, lisensi, dengan thumbnail) · **Jadwal upload** (kalender slot tayang, kit upload per platform, catat link postingan) · **Dokumentasi** (folder docs/) · **Pengaturan** (status sistem & agent) · *Analitik* (segera).

| Halaman | Yang dilakukan | Siapa |
|---|---|---|
| **Bank ide** | Generate ide baru (Claude) → klik **Produksi** (Gate 1). **Tolak** tidak menghapus: ide pindah ke tab Ditolak (bisa **Kembalikan**) dan topiknya tidak akan diusulkan Claude lagi | Claude + owner |
| Video → **Script** | Generate script + 3 hook (Claude Opus), pilih hook, edit, cek fakta → **Approve** (Gate 2) | Claude + owner |
| Video → **Storyboard** | Generate shot (Claude). Shot berlabel "adegan baru" → klik **Buat adegan dengan Claude** (agent Scene Builder menulis adegan 3D + render still, 10–30 menit) → review still, kirim revisi kalau perlu → **Approve** (Gate 3) | Claude + owner |
| Video → **Storyboard → Efek suara** | Cek SFX per momen (bunyi diputar langsung), **Siapkan SFX** / **Buat ulang (AI)**. Sumber: Freesound CC0 (kalau `FREESOUND_API_KEY` diisi) → cadangan ElevenLabs AI. Otomatis juga saat render | Owner |
| Video → **Voice over** | Copy naskah → generate di ElevenLabs web → upload mp3 (otomatis diimport) | Owner |
| Video → **Render** | Klik render (motion + assemble + cover), log tampil langsung | Otomatis |
| Video → **Review** | Tonton video → **Approve** (Gate 4) atau kembali ke tahap sebelumnya: **Revisi script**, **Ganti narasi**, **Revisi storyboard** | Owner |
| **Jadwal upload** | Pilih slot jam tayang (kalender 7 hari, atau tab Upload di halaman video → link ke kit) → di kit upload: download video + cover (teks/shot cover bisa diganti lalu **Buat ulang cover**), copy caption per platform → upload manual barengan ke YouTube, TikTok, IG, FB → tempel link postingan + **✓ Sudah tayang** per platform. Jam tayang dibaca otomatis dari link. Semua akun aktif tercatat = video selesai | Owner |

Saat ada job berjalan, halaman video menampilkan nama job + langkah yang sedang dikerjakan (mis. *Render video · Rakit video (assemble) (2/2)*).

Agent memakai login Claude Code di laptop (`claude -p`), bukan API key terpisah. Langkah di bawah ini adalah yang terjadi di balik layar, dan bisa juga dijalankan manual.

## 1. Gambaran alur

```
storyboard.json ─► naskah.txt ─► ElevenLabs (web) ─► vo/<suara>.mp3
                                                          │
                                       npm run import-vo  ▼  (potong per kalimat + timing kata)
                                                     output/audio/
                                                          │
                     komponen Remotion ─► npm run motion  ▼  (render 3D per shot, durasi ikut narasi)
                                                     output/clips/
                                                          │
                                       npm run assemble   ▼  (gabung + subtitle + label + SFX)
                                                     output/final.mp4 + subtitles.srt
                                                          │
                                          npm run cover   ▼  (still + teks pertanyaan, cover.json)
                                                     output/cover.jpg
```

**Cover** dipasang manual di semua platform: Instagram (potongan grid di tengah), Facebook, TikTok (Edit post; sebagian video terkunci ±7 hari → tunggu, jangan hapus/upload ulang), YouTube Shorts lewat **YouTube Studio di laptop** (Content → Shorts → Thumbnail → Upload file; aplikasi HP tidak ada opsi upload). Mengganti cover tidak memengaruhi distribusi FYP.

## 2. Langkah per video

| # | Langkah | Siapa | Waktu kira-kira |
|---|---|---|---|
| 1 | Buat folder `videos/<id>/` + `storyboard.json` (segmen narasi, shot, label, SFX) | Claude | 15–30 menit |
| 2 | Buat/kembangkan adegan Remotion kalau topiknya baru | Claude | 1–3 jam (topik baru), menit (pakai ulang) |
| 3 | Preview still/klip per shot (Gate 3) | Owner | 10 menit |
| 4 | `npm run import-vo -- --script` → copy naskah ke ElevenLabs → download mp3 ke `vo/` | Owner | 5 menit |
| 5 | `npm run import-vo -- --file … --name …` | Claude / owner | 1 menit |
| 6 | `npm run motion && npm run assemble` | Claude / owner | 10–20 menit (render) |
| 7 | Tonton `final.mp4` (Gate 4) → revisi per shot kalau perlu | Owner | 10 menit |
| 8 | Upload ke YouTube Shorts ([checklist](../konten/panduan.md#7-checklist-upload)) | Owner | 5 menit |

## 3. File per video

```
videos/<id>/
  storyboard.json     sumber utama: segmen narasi, shot (komponen + props Remotion), label, SFX
  vo/naskah.txt       teks narasi utuh untuk ElevenLabs
  vo/<suara>.mp3      narasi hasil download ElevenLabs
  output/             hasil generate (boleh dihapus, bisa dibuat ulang)
    audio/            narasi per kalimat + timing kata
    clips/<shot>/     klip Remotion per shot
    final.mp4         video siap upload
    subtitles.srt     salinan teks subtitle (tidak diupload; subtitle sudah tertanam di video)
    review.html       halaman review lokal
```

## 4. Library aset

Aset dibuat **sekali** dan dipakai ulang. Semakin banyak video, semakin cepat produksinya.

**Komponen animasi** (`remotion/src/`)

| Lokasi | Isi |
|---|---|
| `components/Cinematic.tsx` | Pembungkus adegan: latar gelap, HDRI studio, vignette, post-processing. Prop `latar` (`studio`, langit, atau `ruangan`) |
| `components/Sky.tsx` | Latar langit prosedural: preset pagi, siang, senja, malam, mendung, hujan; awan, kabut, siluet kota/bukit/hutan, tanah |
| `components/Ruangan.tsx` | Latar dalam ruangan: kamar, dapur, kamar mandi, ruang tamu, kelas |
| `library/` | Bank aset Kenney, efek, material, kamera, HDRI, cutaway (lihat `remotion/src/library/README.md`) |
| `components/parts.tsx` | Kamera, glow, lampu indikator, uap, riak, kotak membulat, garis medan magnet, bara panas, pemuat model 3D |
| `scenes/<Topik>.tsx` | Adegan per topik (dibuat Scene Builder, awalnya kosong). Daftar lengkap & preset: `remotion/catalog.json` |

**Aset file** (`assets/`)

| Folder | Isi |
|---|---|
| `sfx/` | Efek suara (diisi otomatis lewat `npm run sound -- ensure`) |
| `models/` | Model 3D glTF/GLB (talenan, mangkuk, sendok kayu) |
| `hdri/` | Pencahayaan studio & per tempat (Poly Haven CC0) |
| `library/` | Bank aset Kenney (CC0) + `manifest.json` |
| `previews/` | Thumbnail halaman Aset (`scenes/`, `library/`, `models/`, `hdri/`, `showcase/` klip etalase), dibuat `npm run previews` |
| `CREDITS.json` | Sumber + lisensi setiap aset |

**Menambah topik baru:** buat `scenes/<Topik>.tsx` dengan komponen dari `parts.tsx`, daftarkan di `remotion/src/Root.tsx`, lalu rujuk dari field `remotion` di storyboard. Preview interaktif: `cd remotion && npm run studio`.

**Thumbnail halaman Aset:** dibuat otomatis setelah job Scene Builder selesai. Untuk adegan/aset yang ditambah manual: klik **Perbarui preview** di halaman Aset atau `npm run previews` dari root. Yang dirender hanya yang belum punya thumbnail + adegan yang filenya berubah; `npm run previews -- --force` merender ulang semua (±5 menit untuk ±80 thumbnail).

**Sumber objek 3D: kode dulu.** Benda geometris/buatan manusia dibangun dari kode (Three.js + preset `Mat`). Model unduhan hanya untuk benda organik/rumit (buah, makanan, tanaman, hewan, kendaraan detail) dan wajib diseragamkan: `<GltfModel gaya="satin">` (warna asli, permukaan clay satin rumah) atau `gaya="palet"` (palet rumah, seperti `<Asset>`). Aturan lengkap: `remotion/SCENE_GUIDE.md`.

**Sumber model unduhan:**
- [Poly Haven](https://polyhaven.com/models): CC0, bisa langsung `npm run polyhaven -- --model <id>`.
- [Sketchfab](https://sketchfab.com/search?features=downloadable&type=models): filter CC0/CC-BY, butuh login.
- [Mixamo](https://www.mixamo.com): manusia + animasi, akun Adobe.

Syarat: lisensi CC0/CC-BY (bukan NonCommercial), format `.glb`/`.gltf`, di bawah ±20MB.

## 5. Biaya

| Komponen | Biaya |
|---|---|
| Animasi, render, subtitle, SFX, musik (YouTube Audio Library) | $0 (lokal / gratis) |
| Model 3D & HDRI (Poly Haven CC0) | $0 |
| **ElevenLabs Starter**: ±30.000 karakter/bulan (±35 video), lisensi komersial | ±$5/bulan |

Biaya terbesar adalah **waktu**: membuat adegan untuk topik baru dan render (±10–20 menit per video di laptop).

## 6. Masalah umum

| Gejala | Solusi |
|---|---|
| Ada frame hitam | RAM penuh. Tutup aplikasi berat, lalu `npm run motion -- --shots <id> --force` |
| Animasi "klik" tidak pas dengan suara | Pastikan naskah di ElevenLabs sama persis dengan `naskah.txt`, lalu import ulang |
| `import-vo` gagal di segmen tertentu dengan `inadequate AVFrame plane padding` / `Error submitting audio frame` (libmp3lame) | Bug ffmpeg ≥8, sudah ditangani (`asetnsamples` sebelum encoder di `import-vo.mjs`). Kalau muncul lagi di skrip lain yang memotong audio ke mp3, pasang filter yang sama. Narasi tidak perlu diupload ulang: jalankan ulang `import-vo` untuk file `vo/` yang ada |
| Satu kalimat narasi salah ucap / SFX terlalu keras atau mengganggu | Panel **Review suara** (tab Render/Review): bisukan kata tertentu (klik kata), rekam ulang kalimat itu saja, atau atur volume/geser/matikan SFX, lalu render ulang. Jangan lewat "Kirim revisi" adegan |
| Mau mengubah narasi video yang sudah jadi | Tab Review → **Revisi script** → edit teks per segmen (lebih aman daripada Generate ulang, yang bisa mengubah jumlah segmen) → Approve script → cek/approve storyboard → rekam ulang narasi utuh → render. Shot & adegan tetap dipakai |
| Kartu "⚠ Perlu diperbaiki" setelah script direvisi: kata pemicu SFX / sinkron animasi tidak ada di narasi | Klik **✨ Minta rekomendasi kata** (Claude memilih kata yang pas + alasannya, terisi di pilihan kata) → cek → **Simpan**. Kata pemicu SFX juga bisa diganti kapan saja lewat **Ganti kata pemicu** di bagian Efek suara (bisa pindah segmen). Kata yang hilang tidak membuat job Siapkan SFX gagal, hanya peringatan |
| "Storyboard tidak cocok dengan script" (shot memakai segmen yang tidak ada / segmen tanpa shot) | Jumlah segmen berubah setelah script di-generate ulang. Generate ulang storyboard (catatan: pertahankan adegan yang ada) atau edit storyboard JSON. Approve storyboard & render ditahan sampai cocok |
| `import-vo` error jumlah kata tidak cocok | Teks yang dibacakan berbeda dari storyboard. Generate ulang pakai `naskah.txt` |
| Video terkunci "Masih ada job berjalan" padahal tidak ada proses | Dashboard di-restart saat job jalan. Ubah `job.status` di `videos/<id>/state.json` dari `running` ke `error`, lalu ulangi job |
| Thumbnail di halaman Aset tidak muncul / lama | Klik **Perbarui preview** (log: `assets/previews/last-run.log`) |
| Adegan berubah tapi video tidak | `npm run motion -- --force` (shot yang props-nya sama otomatis di-skip) |
