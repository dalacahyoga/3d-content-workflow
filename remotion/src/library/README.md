# Bank aset & animasi (gaya clean explainer 3D)

Aset umum yang bisa dipakai di topik apa pun (64 model Kenney CC0: bangunan, jalan, kendaraan, perabot, alam, industri) dan
efek penjelas buatan sendiri (arus listrik, aliran cairan, panah, sinyal, percikan, panas, gir).
Semua aset diwarnai ulang ke **satu palet** (`palette.ts`), jadi bisa dicampur tanpa terlihat beda gaya.

## Pakai di adegan

```tsx
import { Asset, FlowCable, StandardLights, usePreloadAssets } from '../library';

export const Adegan: React.FC = () => {
  usePreloadAssets(['car-kit/sedan']); // WAJIB, di luar <Cinematic>
  return (
    <Cinematic>
      <StandardLights />
      <Asset id="car-kit/sedan" size={45} position={[0, 0, 0]} />
      <FlowCable points={[[0, 1, 0], [2, 1.5, 0], [4, 1, 0]]} on={1} />
    </Cinematic>
  );
};
```

- **Daftar id**: `manifest.ts` (atau `assets/library/manifest.json`). Format `<paket>/<nama>`.
- **Tokoh manusia**: bank ini tidak punya model manusia (manekin Kenney `mini-characters` sudah dihapus) dan template
  tidak menyediakan tokoh. Lihat bagian **Tokoh (buat sendiri)** di bawah.
- **Animasi** (`anim`, `animOffset`): hanya untuk model bank yang punya klip animasi.
- **Skala**: `size` = dimensi terbesar dalam unit project (1 unit ≈ 10 cm). Kamera `<Cinematic>` punya `far=100`,
  jadi adegan berskala kota dibungkus `<group scale={0.04}>` (lihat `demo/CityPower.tsx`).
- **Efek** (`fx.tsx`): `FlowCable`, `FlowPipe`, `Arrow3D`, `SignalWaves`, `Sparks`, `Drops`, `HeatWaves`, `Highlight`,
  `Gear`, `Stage`, `StandardLights`. Semua deterministik per frame (aman untuk render paralel).

## Material & cutaway

- **Material** (`materials.tsx`): preset PBR clean-stylized dengan nama sehari-hari: `krom`, `logam-sikat`, `aluminium`,
  `kuningan`, `tembaga`, `besi-gelap`, `plastik`, `plastik-glossy`, `plastik-gelap`, `karet`, `porselen`, `tegel`, `kaca`,
  `air`, `kayu`, `plester`, `beton`, `cat`, `kain`. Pakai `<mesh><boxGeometry /><Mat name="kuningan" /></mesh>`;
  `color`/`repeat`/`opacity` bisa diubah. Preset bertekstur (kayu, logam-sikat, plester, beton, kain) wajib
  `usePreloadMaterials([...])` di luar `<Cinematic>`. Tekstur CC0 ambientCG ada di `assets/textures/<nama>/`.
- **Cutaway** (`cutaway.tsx`): `<Cutaway normal offset>` membelah isinya; bidang potong berwarna rata otomatis.
  Kode warna baku `CUT`: dingin biru, hangat oranye muda, panas merah. `<FluidMat suhu={0..1}>` untuk cairan,
  `<Bubbles>` untuk gelembung yang ikut arus, `<GlowWire heat={0..1}>` untuk kawat/elemen yang memanas dan menyala.
- Etalase: komposisi `MaterialDemo` (`section`: `material` | `cutaway`, `hdri`: nama dari `HDRI`, `gerak`: preset kamera).

## Kamera & HDRI

- **Gerak kamera** (`camera.tsx`): kamera tidak pernah diam total. `<CameraMove gerak="pushIn" target={[0, 0.5, 0]} jarak={6} />`
  (sepanjang shot, atau `mulai`/`durasi` dalam detik). Preset: `pushIn`, `pullOut`, `reveal`, `orbit`, `orbitPelan`,
  `naik`, `turun`, `geser`, `masuk` (menyelam ke dalam benda, transisi ke cutaway), `diam` (drift kecil).
  Default sudut 3/4 (`sudut` 25°, `elevasi` 12°); `kuat` memperbesar/memperkecil gerak, `goyang` = guncangan tangan halus.
  Membungkus `CameraRig`, jadi fokus DOF otomatis ke `target`.
- **HDRI per tempat** (`hdri.ts`): `HDRI.dapur`, `HDRI['kamar-mandi']`, `ruang-tamu`, `kamar`, `kelas`, `siang`, `senja`, `malam`,
  `mendung`, `studio`, `studio-terang`. Dipasang lewat `<Cinematic hdri={HDRI.dapur}>` supaya pantulan logam/kaca sesuai tempat;
  `hdriUntuk(latar)` memilihkan dari nama latar/ruang. HDRI hanya cahaya & pantulan, latarnya tetap dari `latar`.

## Tokoh (buat sendiri)

Template tidak menyertakan tokoh, host, atau manusia tembus pandang. Video punya gaya `kartun` atau `realistis`
(`state.json` `gaya`); tokoh untuk tiap gaya dibuat sendiri oleh pemilik channel:

1. Buat komponen di folder ini, mis. `tokoh.tsx` (geometri kode, atau model GLB CC0/CC-BY milik sendiri di `assets/models/`,
   lisensi dicatat di `assets/CREDITS.json`), lalu ekspor dari `index.ts`. Jangan meniru karakter channel lain.
2. Ikuti konvensi bank ini: 1 unit = 10 cm, kaki menapak y = 0, menghadap +Z, material dari `materials.tsx`
   (preset bertekstur wajib `usePreloadMaterials`, di luar `<Cinematic>`), animasi deterministik dari frame.
3. Catat API-nya di bagian ini **dan** di `remotion/SCENE_GUIDE.md` bagian "Gaya video": nama komponen & props
   (gerak/pose, ekspresi, busana), daftar material untuk preload, tinggi tokoh + framing kamera yang disarankan
   (seluruh badan / setengah badan / close-up wajah di bingkai 9:16), titik tangan untuk memegang benda, dan batasannya.
   Agent Scene Builder hanya memakai tokoh yang tercatat di sana.
4. Opsional: tambahkan demo komposisi + item `remotion/showcase.json` supaya tokoh tampil di dashboard → Aset.

Sebelum ada tokoh, adegan dibuat tanpa orang (benda, mekanisme, latar; tangan cukup POV sederhana).

## Latar tempat (langit & ruangan)

`<Cinematic latar=...>` mengganti latar gelap studio dengan tempat nyata (`components/Sky.tsx`, `components/Ruangan.tsx`):
- Luar: `latar="pagi|siang|senja|malam|mendung|hujan"` + `cakrawala="kota|bukit|hutan"` + `tanah="rumput|aspal|pasir"`.
- Dalam: `latar="ruangan" ruangan={{ ruang: 'kamar'|'dapur'|'kamar-mandi'|'ruang-tamu'|'kelas', dinding, sisi, meja }}`.
- Keduanya otomatis memberi bayangan ke semua mesh padat (`components/shadows.ts`).
Contoh: komposisi `LatarDemo` (`npx remotion still LatarDemo out.png --props='{"durationSec":6,"latar":"senja","cakrawala":"bukit"}'`)
dan `RuanganDemo` (`--props='{"durationSec":4,"ruang":"dapur"}'`).
Aturan pemakaian ada di `SCENE_GUIDE.md`.

## Kenapa `usePreloadAssets` wajib

Saat render, `<ThreeCanvas>` hanya menggambar ulang ketika nomor frame berubah, dan isi kanvas dirender setelah
kanvas siap. Tanpa preload di luar kanvas, Remotion bisa memotret frame sebelum model termuat (frame kosong).
`<Asset>` juga memanggil `advance()` sendiri setelah model siap.

## Menambah aset

1. Tambah nama model ke `SELECTION` di `tools/fetch-kenney.mjs` (nama persis dari paket Kenney; 800+ model tersedia
   di paket yang sama: city-kit-*, car-kit, furniture-kit, nature-kit, factory-kit, dll). Jangan tambahkan lagi `mini-characters`: tokoh manusia dibuat sendiri (lihat bagian Tokoh).
2. `cd remotion && node src/library/tools/fetch-kenney.mjs` → salin model, perbarui `manifest.ts`,
   `assets/library/manifest.json`, dan `assets/CREDITS.json`. Paket mentah di-cache di `~/.cache/mediaworkflow-kenney`.
3. Cek tampilan: `npx remotion still Library out.png --props='{"section":"vehicles","durationSec":6}'`.
4. Buat thumbnail-nya untuk dashboard: `npm run previews` dari root (atau tombol **Perbarui preview** di halaman Aset).

Semua aset Kenney berlisensi **CC0** (bebas komersial, tanpa kredit wajib). Sumber lain: hanya CC0/CC-BY.

## Komposisi

- `Library` — etalase per kategori (`section`: buildings, road, vehicles, furniture, nature, industry, fx; daftar di
  `SECTIONS` `Showcase.tsx`).
- `CityPower` — contoh adegan: listrik dari tiang ke rumah, mobil melintas.
- `LatarDemo`, `RuanganDemo`, `MaterialDemo` — etalase latar langit, ruangan, dan material/cutaway.
- **Etalase dashboard** (`remotion/showcase.json`): tokoh buatan sendiri dan latar yang tampil sebagai klip loop di
  dashboard → Aset. `group` menentukan tempatnya: `karakter`/`gerak` (tokoh kartun) dan `manusia` (tokoh realistis) → tab **Karakter**, `latar`/`ruangan` → tab **Latar & tempat**. Grup baru wajib
  didaftarkan di `SHOW_GROUPS` + `KARAKTER_SUB`/`LATAR_SUB` (`dashboard/app/aset/page.tsx`). Tiap item = komposisi demo
  + props (mis. `LatarDemo` dengan `latar`/`cakrawala`). `npm run previews` merender `assets/previews/showcase/<id>.mp4` (4 detik) + poster `.jpg`, dan
  merender ulang kalau file komponen atau `showcase.json` berubah. Tokoh/latar baru → tambahkan item di sini.
- `AssetThumb` — thumbnail satu aset (`id` = aset bank, `model` = glTF di `assets/`), kamera otomatis membingkai objek.
  Dipakai `tools/previews.mjs` (`npm run previews` dari root) untuk halaman Aset di dashboard → `assets/previews/`.
