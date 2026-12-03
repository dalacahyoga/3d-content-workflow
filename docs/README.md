# Media Workflow — Dokumentasi

Channel video pendek **"how things work"** berbahasa Indonesia: animasi 3D + narasi dengan hook kuat. Diproduksi dengan pipeline semi-otomatis, dan nantinya dijalankan dari **dashboard** berisi agent AI yang mengerjakan tiap tahap, dengan approval owner di setiap gate.

## Peta dokumen

| Dokumen | Isi | Baca saat… |
|---|---|---|
| **Konten** | | |
| [konten/panduan.md](konten/panduan.md) | Kerangka aturan channel (diisi sendiri): kriteria ide, format & struktur script, hook, gaya bahasa, gaya visual, suara, checklist upload. Dibaca agent | Menyiapkan channel, menulis atau mereview script |
| **Produksi** | | |
| [produksi/alur.md](produksi/alur.md) | Cara memakai dashboard, langkah per video, library aset, biaya | Memproduksi video |
| [produksi/upload-youtube.md](produksi/upload-youtube.md) | Setup & pemakaian upload otomatis ke YouTube | Menghubungkan YouTube |
| [../pipeline/README.md](../pipeline/README.md) | Detail teknis perintah pipeline | Menjalankan perintah |
| **Dashboard** | | |
| [dashboard/arsitektur.md](dashboard/arsitektur.md) | Agent, gate approval, apa yang sudah dibangun & rencana berikutnya | Mengembangkan dashboard |

## Keputusan utama

| Topik | Keputusan |
|---|---|
| Format | Vertikal 9:16; script `singkat` (≤60 detik) atau `panjang` (60–90 detik), dipilih Script Writer sesuai isi |
| Platform | YouTube Shorts dulu. TikTok, IG, FB menyusul |
| Channel | Nama brand & akun platform diisi sendiri di `data/channel.json`. Detail & checklist: dashboard → **Akun & channel** |
| Agent AI | Semua Opus 5.5 effort high (fokus kualitas). Agent belajar dari semua video yang disetujui + catatan revisi owner; **approve gate = menjadikannya contoh** |
| Narasi | Struktur, hook, dan gaya bahasa ditentukan sendiri di [panduan](konten/panduan.md) |
| Topik | "How things work"; kriteria ide diisi di [panduan](konten/panduan.md) |
| Visual | Animasi 3D dari kode (**Remotion + Three.js**): latar studio gelap untuk close-up/cutaway, latar langit atau ruangan untuk dunia nyata. Gaya video `kartun` atau `realistis`, tokoh dibuat sendiri. Tanpa AI video berbayar |
| Suara | Satu narator tetap dari ElevenLabs (pilih di Voice Library; `npm --prefix pipeline run voices -- list`), narasi dibuat utuh sekali jalan |
| Bahasa | Indonesia |
| Volume | Mulai 1 video per 1–2 hari, lalu sesuaikan dengan traction |
| Monetisasi | Setelah melihat hasil. Wajib ElevenLabs berbayar sebelum monetisasi |
| Builder | Owner sendiri, dibantu Claude |

## Referensi

Pilih satu atau dua channel referensi "how things work" yang formatnya ingin diikuti. Yang diambil adalah **format**: hook kuat dan penjelasan visual. **Tampilan dan tokohnya tidak ditiru**, karena channel ini punya identitas visual sendiri.

## Struktur project

```
dashboard/   aplikasi web lokal (npm run dashboard → http://localhost:3000)
pipeline/    mesin produksi: import-vo → motion → assemble
remotion/    animasi 3D: src/components, src/scenes, catalog.json
videos/      satu folder per video: state.json, script.json, storyboard.json, vo/, output/
data/        ideas.json (bank ide)
assets/      sfx/, models/, hdri/, library/, previews/, voice-samples/, CREDITS.json
docs/        dokumentasi (folder ini)
```
