# Panduan Konten

Kerangka aturan channel. Dibaca utuh oleh agent Idea Scout, Script Writer, dan Visual Director, juga dipakai saat review (Gate 1–4). Isi tiap bagian dengan aturan channel-mu sendiri; judul bagian jangan diubah karena dirujuk prompt agent.

← [Kembali ke peta dokumen](../README.md)

## 1. Kriteria ide yang bagus

- Satu video = satu pertanyaan/satu ide utama.
- Faktanya bisa dicek dari sumber terpercaya.
- Mekanismenya bisa divisualkan (gerak, potongan, aliran, perubahan).

> Isi dengan kriteria ide channel-mu (tema, target penonton, jenis topik yang dihindari).

## 2. Struktur script: pilih format sesuai konten

Ada dua format (`script.json` `format`). Pilih yang paling pas dengan isi; jangan memanjangkan topik yang jawabannya singkat. Ragu → singkat.

### 2A. Format singkat

- Durasi ≤ 60 detik, satu jawaban/satu mekanisme.
- Segmen pertama = hook, segmen terakhir = penutup.

> Isi dengan struktur segmen format singkat channel-mu (urutan bagian, perkiraan jumlah kata/segmen).

### 2B. Format panjang

- Durasi 60–90 detik, untuk proses bertahap atau jawaban yang butuh beberapa langkah.
- Tiap langkah menambah pemahaman, bukan mengulang.

> Isi dengan struktur segmen format panjang channel-mu.

## 3. Rumus hook

- Hook ada di kalimat pertama, langsung ke pertanyaan atau hal yang membuat penasaran.
- Hook harus dijawab di dalam video (jangan menjanjikan yang tidak dibahas).

> Isi dengan rumus/tipe hook channel-mu dan contohnya.

## 4. Gaya bahasa

- Kalimat pendek, mudah diucapkan narator.
- Istilah teknis dijelaskan dengan kata sehari-hari saat pertama muncul.
- Angka dibuat mudah dibayangkan (perbandingan, pembulatan wajar).
- Bedakan fakta dan teori; jangan melebih-lebihkan.

> Isi dengan gaya bahasa channel-mu (sapaan ke penonton, nada, kata yang dipakai/dihindari).

## 5. Gaya visual

- Format vertikal 1080×1920; subjek utama jelas di tengah, sisakan ruang untuk subtitle.
- Yang disebut narasi terlihat di layar pada saat yang sama.
- Ganti shot atau sudut kamera tiap beberapa detik; kamera tidak diam total.
- Teks di layar dibuat pipeline (subtitle + label `overlay` di storyboard), bukan teks di dalam adegan 3D.

> Isi dengan gaya visual channel-mu (latar, palet, jumlah label per video, aturan shot).

### Gaya video: kartun vs realistis

Setiap video punya satu gaya (`state.json` `gaya`): `kartun` atau `realistis`. Tokoh dibuat sendiri di `remotion/src/library/` dan dicatat di `remotion/SCENE_GUIDE.md` bagian "Gaya video". Selama belum ada tokoh, cerita disampaikan lewat benda, mekanisme, dan latar tanpa orang.

> Isi dengan kapan memakai tiap gaya dan cara narasi menghadirkan tokoh.

## 6. Suara

- Satu narator untuk semua video supaya channel punya identitas suara. Pilih suara di ElevenLabs Voice Library; daftar suara akunmu: `npm --prefix pipeline run voices -- list`.
- Generate seluruh narasi sekali jalan (bukan per kalimat) supaya intonasi konsisten.
- Dengarkan ulang: kata kunci jelas, istilah asing & angka diucapkan benar, durasi sesuai format.
- SFX & suara suasana secukupnya, lebih pelan dari narasi.

> Isi dengan pilihan suara, setelan ElevenLabs, dan aturan SFX/suasana channel-mu.

## 7. Checklist upload

- [ ] Judul jelas dan sesuai isi video.
- [ ] Deskripsi singkat + hashtag maks 5, sama di semua platform: `#namachannel` (ganti dengan nama channel-mu) + hashtag topik.
- [ ] Atribusi aset CC-BY (kalau ada) dari `assets/CREDITS.json`.
- [ ] Ikuti kebijakan label konten sintetis/AI di tiap platform.

> Isi dengan format judul/deskripsi/caption per platform channel-mu.
