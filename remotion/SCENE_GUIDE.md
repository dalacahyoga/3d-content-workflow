# Panduan membuat adegan (Scene Builder)

Aturan teknis menulis adegan Remotion + Three.js di repo ini. Dibaca agent Scene Builder (dashboard) dan siapa pun yang menambah adegan. Satu topik = satu file adegan.

## Wajib dibaca dulu
- `remotion/catalog.json`: adegan & komponen yang sudah ada (pakai ulang sebisa mungkin).
- `remotion/src/library/README.md`: bank aset (64 model Kenney CC0), efek (`FlowCable`, `FlowPipe`, `Arrow3D`, `SignalWaves`, `Sparks`, `Drops`, `HeatWaves`, `Highlight`, `Gear`, `Stage`, `StandardLights`), material, kamera, HDRI, dan tokoh buatan pemilik (kalau sudah ada).
- Contoh: `remotion/src/library/demo/` (`CityPower`, `LatarDemo`, `RuanganDemo`, `MaterialDemo`). Kalau sudah ada adegan yang disetujui di `remotion/src/scenes/`, baca minimal satu sebagai contoh pola preset `shot`.
- Komponen umum: `remotion/src/components/parts.tsx` (`CameraRig`, `Glow`, `IndicatorLight`, `Steam`, `Ripple`, `RoundedBox`, `FieldLines`, `Embers`, `GltfModel`), `Cinematic.tsx`.

## Struktur adegan
- File: `remotion/src/scenes/<NamaTopik>.tsx` (PascalCase).
- Ekspor komponen + tipe props: `{ shot: '<preset>' | …; durationSec: number; <momenSinkron>?: number }`. Satu adegan melayani banyak shot lewat preset `shot` (pola umum: fungsi `computeState(shot, frame, …)` mengatur kamera + keadaan per preset).
- Momen sinkron (detik relatif awal shot) diisi dari storyboard lewat `{"$word": …}` (lihat **Mendaftarkan**).
- Bungkus dengan `<Cinematic>`. Animasi **hanya** dari `useCurrentFrame()` / `useVideoConfig()` (deterministik): jangan `Math.random()` tanpa seed, jangan `Date`, jangan `useFrame`. Mutasi objek Three per frame dilakukan saat render, bukan di `useLayoutEffect`.
- Skala: 1 unit ≈ 10 cm, lantai di y = 0. Adegan berskala kota: bungkus `<group scale={0.04}>`.
- Kamera `Cinematic` punya `far=100`: geometri yang lebih jauh dari ±100 unit **dari kamera** terpotong. Perkecil dunia (group scale) kalau perlu jarak jauh.
- **Tanpa teks/angka di 3D.** Label dibuat pipeline dari field `overlay` di storyboard.

## Preload aset (wajib)
- `Asset` dari library: `usePreloadAssets([...])` **di luar** `<Cinematic>`.
- Material bertekstur (kayu, logam-sikat, plester, beton, kain): `usePreloadMaterials([...])` di luar `<Cinematic>`.
- `GltfModel` & HDRI dimuat lewat `components/assets.ts`, yang sudah memanggil `advance()` sebelum `continueRender`; jangan menulis loader sendiri.

## Latar (prop `latar` di `<Cinematic>`)
- `studio` (default, gelap): close-up benda, cutaway, makro, diagram.
- Luar: `latar="pagi|siang|senja|malam|mendung|hujan"` + `cakrawala="kota|bukit|hutan|kosong"` + `tanah="rumput|aspal|pasir|kosong"` (`components/Sky.tsx`; `kabut` [mulai, habis], `tanah="kosong"` kalau adegan punya lantai sendiri). Contoh `library/demo/LatarDemo.tsx`.
- Dalam: `latar="ruangan" ruangan={{ ruang: 'kamar'|'dapur'|'kamar-mandi'|'ruang-tamu'|'kelas', dinding, sisi, meja, lebar, tinggi }}` (`components/Ruangan.tsx`, contoh `RuanganDemo`). `dinding` = z dinding belakang, `sisi` = x dinding kiri (`null` = tanpa), `meja` = tinggi konter (permukaan meja y = 0, lantai turun ke y = −meja).
- HDRI sesuai tempat: `hdri={HDRI.dapur}` / `hdriUntuk(latar)` dari `library/hdri.ts`.
- Latar langit & ruangan otomatis memberi bayangan (`components/shadows.ts`); `bayangan` = setengah lebar area bayangan. `userData={{ noShadow: true }}` untuk mengecualikan mesh.
- Pakai satu tempat yang konsisten untuk seluruh video kecuali storyboard meminta lain; shot makro/cutaway tetap di tempat yang sama dengan latar dikaburkan DOF.

## Objek 3D: kode dulu, model CC0 kalau perlu
- Default: bangun dari kode (geometri Three + preset `Mat`, komponen `library/` & `components/`). Pakai `RoundedBox` untuk benda kotak dan segmen ≥ 32 untuk bentuk bulat.
- Model hanya untuk benda organik/rumit. Cari & unduh:
  - `npm --prefix pipeline run find-asset -- search <kata bahasa Inggris…>` (Kenney + Poly Haven)
  - `npm --prefix pipeline run find-asset -- get kenney <kit>/<nama>` → `assets/models/kenney/<kit>/<nama>.glb`
  - `npm --prefix pipeline run find-asset -- get polyhaven <id>` → `assets/models/<id>/<id>.gltf`
  - Pakai: `<GltfModel file="models/…" size={22} gaya="palet" position={[…]} />` (`size` = dimensi terbesar). `gaya` wajib diisi: `satin` (warna asli, permukaan diseragamkan) atau `palet` (warna dipetakan ke palet). Lisensi tercatat otomatis di `assets/CREDITS.json`.
  - Model yang sudah ada di bank aset: `<Asset id="<kit>/<nama>" />`.
  - Versi AO hasil bake Blender (kalau ada di `assets/models/baked/…`): `<GltfModel file="models/baked/…" ao={1.8} />`.

## Material, cahaya, post-processing
- Material: preset `Mat`/`useMat` dari `library/materials.tsx` (krom, kuningan, plastik, kaca, air, kayu, dll.), bukan `meshStandardMaterial` polos.
- Glow: `toneMapped={false}` atau komponen `Glow`. Di latar terang, hindari emissive tinggi + `AdditiveBlending` besar (jadi putih menyilaukan).
- Post-processing otomatis di `<Cinematic>` (`components/postfx.tsx`): bloom, grain, DOF (`postfx={{ dof: 1–3 }}`, fokus otomatis ke target kamera); `postfx={false}` = mati. AO layar tidak tersedia di render headless; kontak/celah didapat dari bayangan + model baked.

## Kamera & kedalaman
- Kamera tidak pernah diam total: `<CameraMove gerak="pushIn|pullOut|reveal|orbit|orbitPelan|naik|turun|geser|masuk|diam" target jarak />` dari `library/camera.tsx` (atau `useCameraMove` → `CameraRig`).
- Sudut 3/4, bukan frontal (kecuali penampang/diagram). Fov 28–40; jangan di bawah 26 kecuali close-up wajah dengan lensa tele.
- Bingkai vertikal 1080×1920: subjek di tengah, sisakan ruang atas (label) & bawah (subtitle).
- Lapisan depan–tengah–belakang bila memungkinkan; benda menyentuh lantai/meja supaya bayangannya terlihat.

## Cutaway
- Bungkus benda dengan `<Cutaway normal offset>` (`library/cutaway.tsx`). Badan berisi dibuat berongga (`HollowPipe`/`hollowCylinder`), isinya sedikit lebih kecil; cairan `FluidMat`, gelembung `Bubbles`, kawat panas `GlowWire`.
- Jangan ada benda pejal yang saling tembus atau dua permukaan berimpit (bercak/kedip di bidang potong); beri celah kecil.

## Gaya video: kartun vs realistis
Setiap video punya satu gaya (`state.json` `gaya`: `kartun` | `realistis`; prompt Scene Builder menyebutkannya). Satu video = satu gaya.
- **Tokoh tidak disediakan template.** Pemilik membuat komponen tokoh sendiri di `remotion/src/library/`, mengekspornya dari `library/index.ts`, lalu mencatat di sini dan di `library/README.md`: nama komponen & props, material untuk preload, satuan & arah hadap (disarankan 1 unit = 10 cm, kaki di y = 0, menghadap +Z), tinggi & framing kamera yang disarankan, serta batasannya. Agent hanya memakai tokoh yang tercatat; jangan membuat tokoh sendiri di file adegan.
- **Tokoh kartun**: _(belum ada; isi setelah dibuat)_
- **Tokoh realistis**: _(belum ada; isi setelah dibuat)_
- **Tanpa tokoh** untuk gaya video itu → shot tanpa orang: benda, mekanisme, cutaway, latar; aksi manusia disiratkan lewat POV tangan sederhana atau benda yang bergerak sendiri.

## Mendaftarkan
1. `remotion/src/Root.tsx`: tambah `<Composition id="<NamaTopik>" … calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })} />` (ikuti pola yang ada).
2. `remotion/catalog.json`: entri di `compositions` (`id`, `topic`, `description`, `props` + daftar preset `shot`). Adegan bergaya realistis: `"gaya": "realistis"` (tanpa field = kartun).
3. Storyboard (`videos/<id>/storyboard.json`): ganti `newScene` tiap shot dengan `"remotion": { "composition": "<NamaTopik>", "props": { "shot": "<preset>" } }`. Momen sinkron: `{"$word": {"segment": "s5", "word": "<kata>", "offset": 0}}` sebagai nilai prop (detik relatif awal shot, diisi saat render). Durasi shot = durasi segmen dibagi `weight`, jadi kata sinkron bisa jatuh di luar shot: cek `t1` vs `durationSec` di `output/work/remotion-<shot>.json`.
4. Thumbnail dashboard → Aset dibuat otomatis setelah job Scene Builder; kalau adegan dibuat manual, `npm run previews`.

## Efek suara (SFX)
Entri SFX di storyboard: `{"name": "…", "file": "assets/sfx/<name>.mp3", "segment": "s4", "word": "<kata>", "prompt": "<deskripsi bahasa Inggris>", "duration": 2, "offset": 0, "volume": 1}`. `word` harus ada di teks segmen itu. File disiapkan otomatis saat render; jangan membuat file audio sendiri.

## Cek hasil (wajib, ulangi sampai bagus)
- Typecheck: `npm --prefix remotion run typecheck`
- Still per shot: `npm --prefix pipeline run still -- --video <id>` (atau `--shots 03,05`, `--at 0.1`) → `videos/<id>/output/stills/<shot>.png` (default 60% durasi) + lembar kontak `output/stills/kontak/<shot>.jpg` (6 frame merata; `--frames 9` untuk gerak cepat).
- Lihat setiap still dan lembar kontak (baca file gambarnya): subjek jelas & tidak terpotong, tidak gelap/kosong, sesuai brief, subjek utama sudah terlihat di titik still 60%.
- Aturan umum:
  - Tidak ada yang menembus: tangan/badan/benda tidak masuk ke benda lain, kamera tidak menembus objek.
  - Kaki menapak lantai/tanah; benda tidak melayang kecuali memang melayang.
  - Tidak ada kedip/z-fighting (permukaan berimpit), benda tidak meloncat/hilang antar-frame.
  - Tidak ada teks/angka di 3D.
  - Yang disebut narasi terlihat jelas tepat di kata kuncinya.

> Tambahkan pelajaran dari revisimu di sini.

- Perintah (agent dashboard): jalankan persis seperti di atas dari root proyek, satu perintah per panggilan. Jangan pakai `cd`, `&&`, `;`, atau `cat`/`sed`/`grep` di Bash; untuk membaca/mencari file pakai Read/Grep/Glob.

## Batasan
- Jangan mengubah adegan/komponen/library yang sudah ada (boleh mengimpor). Jangan menyentuh `dashboard/`, `pipeline/`, `assets/` secara langsung (unduhan model hanya lewat `find-asset`).
- Jangan menambah dependency npm.
