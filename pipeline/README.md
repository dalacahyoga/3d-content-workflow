# Pipeline Produksi Video

Mengubah satu `storyboard.json` menjadi video Shorts 9:16 siap upload:

```
storyboard.json ──► voice over: import-vo (narasi ElevenLabs utuh) atau tts (per segmen)
                       │
                       ▼
                    motion (render animasi 3D Remotion per shot, durasi ikut voice over)
                       │
                       ▼
                    assemble (gabung klip + VO + subtitle + label + SFX + musik) ──► final.mp4
```

## Setup (sekali)

```bash
cd pipeline && npm install
cd ../remotion && npm install
cp ../pipeline/.env.example ../pipeline/.env   # isi ELEVENLABS_API_KEY (dibutuhkan import-vo)
```

Butuh `ffmpeg` & `ffprobe` (sudah ada via Homebrew). Subtitle dirender sebagai PNG, jadi tidak perlu ffmpeg dengan libass.

## Struktur project

```
docs/                       dokumentasi: konten, produksi, dashboard (mulai dari docs/README.md)
assets/sfx/                 sound effect yang dipakai ulang lintas video
assets/models/, assets/hdri/  model 3D (glTF/GLB) & pencahayaan studio; sumber + lisensi di assets/CREDITS.json
videos/<id>/
  storyboard.json           sumber utama: segmen VO, shot, label, SFX, props Remotion
  output/                   hasil generate: audio/, clips/, final.mp4, subtitles.srt, review.html
videos/<id>/vo/             naskah.txt + narasi utuh hasil download ElevenLabs (mis. narator.mp3)
assets/voice-samples/       sampel suara untuk memilih narator
remotion/src/
  components/               bagian animasi yang dipakai ulang lintas topik
    Cinematic.tsx           pembungkus adegan: latar (studio/langit/ruangan), HDRI, post-processing
    Sky.tsx, Ruangan.tsx    latar langit & dalam ruangan
    parts.tsx               kamera, glow, lampu indikator, uap, riak, kotak membulat,
                            medan magnet, bara panas, pemuat model glTF
    assets.ts               pemuat HDRI & glTF dari folder assets/
  library/                  bank aset Kenney CC0, efek, material, kamera, HDRI, cutaway (lihat README-nya)
  scenes/                   adegan per topik (dibuat Scene Builder), merakit komponen di atas
pipeline/
  scripts/                  perintah npm (lihat tabel di bawah)
  lib/                      timeline, subtitle, TTS provider, halaman review
  config.mjs                setting TTS ElevenLabs & render (ukuran, font, gaya subtitle)
```

## Perintah

Semua dari folder `pipeline/`. Tanpa `--video <id>`, id bawaan = `01-contoh`.

| Perintah | Fungsi |
|---|---|
| `npm run import-vo -- --file <narasi.mp3> --name <label>` | Import **satu file narasi utuh** (misalnya download dari web ElevenLabs): timing kata via ElevenLabs Forced Alignment, dipotong per segmen, jeda > 0,6 detik dipangkas. `--script` mencetak teks narasi untuk di-copy. `--segments s3,s5` = timpa kalimat itu saja (file berisi teks segmen tersebut, berurutan; segmen lain tidak disentuh; `--script --segments …` mencetak teksnya) |
| `npm run tts -- --provider eleven` | Alternatif: voice over per segmen lewat API (butuh akun ElevenLabs berbayar untuk suara library). `--provider edge` = cadangan gratis |
| `npm run sound -- ensure --video <id>` | Siapkan semua SFX di storyboard: cek kata pemicu (dibetulkan otomatis kalau mirip), file yang belum ada dicari di **Freesound** (CC0, butuh `FREESOUND_API_KEY`) lalu cadangan **ElevenLabs AI**. Juga: `search <kata>`, `get <id> --name <nama>`, `gen <nama> --prompt "…"`, `status --video <id>`. Exit 1 hanya kalau file SFX tidak ada/gagal dibuat; kata pemicu yang tidak ada di narasi cukup peringatan (dipilih ulang di dashboard) |
| `npm run sound -- search "rain city" --min 20 --max 90` lalu `get <id> --name <nama> --max 90` | Rekaman suasana panjang untuk `storyboard.ambience` (`{ file, volume: 0.15, fadeIn: 1, fadeOut: 1.5, from?, to? }`, di-loop oleh `assemble`; `from`/`to` = detik atau id segmen, `"s4+0.9"` maju, `"s3-0.4"` mundur dari akhir segmen; aturan suara channel di `docs/konten/panduan.md` bagian 6). Tiap entri `sfx` juga bisa punya `volume` & `fadeIn` (default 0.06 s) |
| `storyboard.intro` (detik) | Adegan pembuka tanpa narasi sebelum segmen pertama (mis. 2,5 dtk). `assemble` memberi hening di awal, narasi/subtitle/SFX/kata sinkron ikut bergeser, waktunya masuk ke shot pertama. SFX di masa intro: kata pertama + `offset` negatif |
| `segments[].jeda` (detik) | Hening tambahan setelah segmen itu supaya animasi sempat selesai (mis. 1,1 dtk untuk transisi pindah tempat). Durasi semua shot di segmen itu ikut bertambah, jadi `weight` shot sebelumnya perlu disesuaikan kalau panjangnya mau tetap |
| `npm run sfx -- --synth` | Buat `assets/sfx/klik.mp3` (sekali) |
| `npm run motion` | Render shot Remotion. Shot yang props/durasinya tidak berubah otomatis di-skip; `--shots 08,09` atau `--force` untuk memaksa |
| `npm run still -- --video <id>` | Render satu PNG per shot ke `videos/<id>/output/stills/` untuk cek cepat adegan (dipakai Scene Builder). `--shots 03,05`, `--at 0.6` (posisi dalam shot, 0–1, default 0.6) |
| `npm run cover -- --video <id>` (`--all`) | Cover upload 1080×1920 ke `videos/<id>/output/cover.jpg`: still shot + teks pertanyaan kapital (Poppins Bold, garis tepi gelap) di sepertiga bawah, baris awal putih + baris terakhir memakai warna label (`ASSEMBLY.overlay.color`), aman untuk potongan grid IG 3:4 & angka tayangan TikTok. Gaya diatur di `STYLE` `scripts/cover.mjs`. Ukuran huruf tetap 108 px (min 96) supaya semua cover seragam; baris yang kepanjangan dipecah, bukan dikecilkan. Pengaturan `videos/<id>/cover.json` `{ shot, lines, at? }` (tanpa file = shot pertama + judul script). Otomatis di akhir job render (`--soft`); teks/shot bisa diganti di kit upload |
| `npm run assemble` | Render `output/final.mp4` + `subtitles.srt` |
| `npm run review` | Buka halaman review lokal (video final + klip per shot) |
| `npm run find-asset -- search <kata>` / `get kenney <kit>/<nama>` / `get polyhaven <id>` | Cari & unduh model 3D CC0 (±880 model Kenney ter-cache + katalog Poly Haven) ke `assets/models/`, lisensi tercatat di `CREDITS.json`. Dipakai juga oleh Scene Builder |
| `npm run bake -- models/<path>.glb [--distance 0.25] [--res 1024] [--bevel F] [--smooth DEG]` | Bengkel Blender (headless, Cycles GPU): bake ambient occlusion ke model statis → `assets/models/baked/<path>.glb` (occlusionTexture glTF, UV kedua; material asli utuh). Pakai `<GltfModel file="models/baked/…" ao={1.8} />`. Butuh `brew install --cask blender`. Script: `blender/bake_ao.py`. Jangan bersamaan dengan render |
| `npm run polyhaven -- --model <id>` / `--hdri <id>` | Download aset CC0 dari Poly Haven ke `assets/models/` atau `assets/hdri/`, tercatat di `assets/CREDITS.json` |
| `npm run voices -- list` / `test --ids a,b` | Daftar & sampel suara ElevenLabs |

Urutan setelah mengubah script/teks: generate ulang narasi di ElevenLabs → `import-vo` → `motion` → `assemble`. Memilih narator: pilih suara di ElevenLabs Voice Library, lalu `npm run voices -- list`.

## Cara kerja storyboard

Setiap shot punya field `remotion`:

```json
{ "id": "09", "segment": "s5", "weight": 1, "visual": "Tutup termos dibuka, uap keluar…",
  "remotion": { "composition": "NamaAdegan",
                "props": { "shot": "buka", "bukaAt": { "$word": { "segment": "s5", "word": "buka", "offset": -0.08 } } } } }
```

- Durasi shot = durasi segmen voice over, dibagi antar shot sesuai `weight`.
- `{"$word": …}` diganti otomatis dengan detik saat kata itu diucapkan, sehingga animasi sinkron dengan narasi.
- `overlay` = label teks di atas layar (misalnya `100°C`; gaya di `ASSEMBLY.overlay`). `sfx` = efek suara yang ditempel ke kata tertentu.
- Preview & edit adegan secara interaktif: `cd remotion && npm run studio`.

## Kalau error

- **Subtitle kepanjangan / font:** atur `ASSEMBLY.subtitle` & `ASSEMBLY.font` di `config.mjs`.
- **Frame hitam di hasil Remotion:** biasanya RAM penuh (ada aplikasi berat lain berjalan bersamaan). Render ulang shot itu dengan `npm run motion -- --shots <id> --force`.
