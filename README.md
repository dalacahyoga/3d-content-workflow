# Media Workflow: studio video Shorts "how things work"

Template studio produksi video pendek (YouTube Shorts / TikTok / Reels) berbahasa Indonesia yang menjelaskan cara kerja hal sehari-hari dengan **animasi 3D** (Remotion + Three.js) dan **narasi ElevenLabs**. Semua dikelola dari **dashboard lokal** berisi agent Claude, dengan 4 gate persetujuan oleh pemilik channel.

```
Ide ─► Script ─► Storyboard + adegan 3D ─► Narasi ─► Render ─► Review ─► Upload
 G1       G2            G3                                        G4
```

- **Idea Scout** mengusulkan ide, **Script Writer** menulis naskah, **Visual Director** menyusun storyboard, dan **Scene Builder** menulis kode adegan Remotion. Semuanya berjalan lewat Claude Code (login langganan, bukan API key).
- Agent belajar dari video yang sudah Anda setujui. Approve sebuah gate berarti menjadikan hasilnya contoh untuk video berikutnya.
- Data berbasis file (`data/`, `videos/<id>/`), tanpa database.

## Setup dari nol (macOS)

1. **Alat sistem**
   ```bash
   brew install node ffmpeg whisper-cpp
   brew install --cask blender        # opsional: bake AO model
   ```
   Butuh Node 20+. Login Claude Code (`claude` di terminal) dengan akun berlangganan.
2. **Kunci API**
   ```bash
   cp pipeline/.env.example pipeline/.env
   ```
   Isi `ELEVENLABS_API_KEY`. `FREESOUND_API_KEY` (SFX CC0) dan `YOUTUBE_CLIENT_ID/SECRET` (upload otomatis) opsional.
3. **Dependensi + model whisper** (±4 GB node_modules + 465 MB model alignment lokal)
   ```bash
   npm run setup
   ```
4. **Identitas channel**: tulis aturan kontenmu di `docs/konten/panduan.md` (kerangka kosong, dibaca agent), atur gaya teks video di `pipeline/config.mjs`, lalu isi nama channel dan akun di halaman **Akun & channel** dashboard (atau langsung `data/channel.json`). Ganti hashtag `#namachannel` di `dashboard/lib/agents.ts` dan `dashboard/lib/jadwal.ts` dengan hashtag channel Anda.
5. **Jalankan**
   ```bash
   npm run previews    # thumbnail halaman Aset (sekali, agak lama)
   npm run dashboard   # http://localhost:3000
   npm run studio      # preview adegan Remotion
   ```

## Isi template

| Folder | Isi |
|---|---|
| `dashboard/` | Next.js 16: Bank ide, halaman video per tahap, Aset, Jadwal upload, Asisten chat, agent Claude (`lib/agents.ts`, `lib/sceneBuilder.ts`, `lib/agentSpecs.ts`) |
| `pipeline/` | Mesin produksi Node: `import-vo`, `motion`, `assemble`, `still`, `cover`, `sound`, `polyhaven`, bake AO Blender (lihat `pipeline/README.md`) |
| `remotion/` | Animasi: `src/components` (langit, ruangan, kamera sinematik), `src/library` (material, kamera, efek, cutaway, bank model Kenney), demo di `src/library/demo`, `catalog.json` (adegan yang dibaca agent), `SCENE_GUIDE.md` |
| `docs/` | Kerangka panduan konten (`konten/panduan.md`, **isi sendiri**, dibaca agent), alur produksi, arsitektur dashboard |
| `assets/` | Model 3D, HDRI, tekstur, font: semuanya CC0/OFL, tercatat di `assets/CREDITS.json` |
| `data/`, `videos/` | Kosong: diisi saat Anda memakai dashboard |

**Tokoh belum disediakan.** Template sengaja tidak menyertakan maskot atau tokoh manusia: buat komponen tokohmu sendiri di `remotion/src/library/` (gaya `kartun` dan/atau `realistis`), catat API-nya di `remotion/src/library/README.md` dan bagian "Gaya video" di `remotion/SCENE_GUIDE.md`, lalu agent akan memakainya. Sebelum itu, agent membuat shot tanpa orang.

`remotion/src/scenes/` masih kosong. Adegan pertama dibuat oleh Scene Builder dari storyboard video pertama Anda, lalu didaftarkan di `remotion/catalog.json` dan `remotion/src/Root.tsx`.

## Lisensi aset & narasi

- Hanya pakai aset CC0/CC-BY dan catat di `assets/CREDITS.json`.
- Narasi dari akun ElevenLabs gratis hanya untuk pemakaian non-komersial. Upgrade ke paket berbayar sebelum channel dimonetisasi.

Panduan teknis lengkap untuk Claude Code ada di [CLAUDE.md](CLAUDE.md), peta dokumen di [docs/README.md](docs/README.md).

## Lisensi

Kode template: [MIT](LICENSE). Aset di `assets/` memakai lisensinya masing-masing (CC0 / OFL), lihat `assets/CREDITS.json`.
