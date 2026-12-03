# Upload otomatis ke YouTube

Dashboard bisa mengupload `output/final.mp4` langsung ke channel kamu lewat **YouTube Data API v3** (API resmi Google, izin OAuth dari akun channel sendiri). Ini bukan bot atau otomatisasi browser: caranya sama dengan Buffer/Later.

Kode: `dashboard/lib/youtube.ts` · route `app/api/youtube/*` · tombol di kartu YouTube pada kit upload (`components/uploadKit.tsx`) · koneksi di halaman **Akun & channel** → YouTube.

## Kebijakan (cek ulang di dokumentasi Google, bisa berubah)
- Sejak **2 Nov 2026**, video yang diupload lewat API dari proyek yang **belum diaudit tidak lagi dikunci private** ([revision history](https://developers.google.com/youtube/data/revision_history)). Audit tidak wajib.
- 1 upload ≈ **100 unit kuota**, bucket kuota sendiri (default 10.000/hari). Kuota reset tengah malam waktu Pasifik (≈ 14:00–15:00 WIB).
- `privacyStatus` dan `hasPaidProductPlacement` selalu diisi eksplisit (sejak 16 Nov 2026 field paid placement tidak lagi otomatis `false`).

## Setup sekali (±15–20 menit)
Kerjakan di laptop (browser desktop), bukan HP. Nama menu bisa sedikit berbeda kalau Google mengubah tampilan; cari lewat kolom **Search** di atas console kalau tidak ketemu.

### Langkah 0: Masuk ke Google Cloud Console
1. Buka [console.cloud.google.com](https://console.cloud.google.com).
2. Pastikan yang login adalah **akun Google channel** (email channel di halaman Akun & channel), bukan akun pribadi. Cek foto profil di pojok kanan atas; kalau salah, klik foto → **Add account / Switch account**.
3. Kunjungan pertama: muncul dialog persetujuan. Pilih **Country: Indonesia**, centang Terms of Service → **Agree and continue**.
4. **Tidak perlu kartu kredit / billing.** Kalau ada banner "Start free trial" / "Activate", abaikan saja (YouTube Data API gratis dalam batas kuota).

### Langkah 1: Buat project
1. Di bar atas, klik **pemilih project** (tulisan "Select a project" atau nama project, di sebelah logo Google Cloud).
2. Di jendela yang muncul, klik **New project** (kanan atas jendela).
3. Isi:
   - **Project name**: `<Nama channel> Dashboard`
   - **Location / Organization**: biarkan **No organization**
4. Klik **Create**, tunggu ±30 detik sampai notifikasi (ikon lonceng) selesai.
5. Klik pemilih project lagi → pilih project yang baru dibuat. Pastikan nama itu yang tampil di bar atas sebelum lanjut (semua langkah berikutnya berlaku untuk project yang sedang dipilih).

### Langkah 2: Aktifkan YouTube Data API v3
1. Menu ☰ (kiri atas) → **APIs & Services** → **Library**.
2. Ketik `YouTube Data API v3` di kolom pencarian → klik hasilnya (ikon YouTube merah).
3. Klik **Enable**. Setelah itu halaman pindah ke detail API (ada tombol "Manage" / "Disable API" = sudah aktif).

### Langkah 3: Atur layar izin OAuth (Google Auth Platform)
1. Menu ☰ → **APIs & Services** → **OAuth consent screen** (akan diarahkan ke **Google Auth Platform**). Klik **Get started**.
2. **App information**:
   - **App name**: `<Nama channel> Dashboard`
   - **User support email**: pilih email channel
   - **Next**
3. **Audience**: pilih **External** → **Next**. (Internal hanya untuk akun Google Workspace.)
4. **Contact information**: isi email channel → **Next**.
5. **Finish**: centang persetujuan *Google API Services: User Data Policy* → **Continue** → **Create**.

### Langkah 4: Tambahkan izin (scope) YouTube
1. Di menu kiri Google Auth Platform → **Data Access** → **Add or remove scopes**.
2. Di kolom filter, cari dan centang:
   - `.../auth/youtube.upload` (Manage your YouTube videos)
   - `.../auth/youtube.readonly` (View your YouTube account)
3. **Update** → di bawah halaman klik **Save**.

Dashboard hanya minta dua izin ini: upload video + membaca nama channel (untuk memastikan channel yang benar). Dashboard **tidak bisa** menghapus/mengubah video yang sudah ada.

### Langkah 5: Publikasikan aplikasi (penting)
0. Syarat tombol **Publish app** aktif: di **Branding** harus ada **homepage URL** + **privacy policy URL** publik. Siapkan sendiri halaman web publik milik channel (template ini tidak menyertakannya; mis. halaman statis di Cloudflare Pages/GitHub Pages) dengan kebijakan privasi yang menyebut pemakaian YouTube API Services, isi homepage, privacy policy, dan authorized domain-nya, lalu **Save**. Google Sites tidak bisa dipakai (domain Google tidak boleh jadi authorized domain). Isinya tidak diperiksa Google selama tidak mengajukan verifikasi.
1. Menu kiri → **Audience**. Status awal **Publishing status: Testing**.
2. Klik **Publish app** → **Confirm**. Status menjadi **In production**.
3. Kalau muncul keterangan bahwa aplikasi butuh verifikasi: abaikan, **tidak perlu mengajukan verifikasi**. Aplikasi yang belum diverifikasi tetap bisa dipakai (maks. 100 akun; kita cuma 1). Konsekuensinya hanya layar peringatan saat login (lihat Langkah 8).

Kenapa wajib: selama status *Testing*, izin kedaluwarsa tiap **7 hari**, jadi harus klik "Hubungkan YouTube" ulang tiap minggu, dan upload terjadwal bisa gagal kalau izinnya habis.

### Langkah 6: Buat OAuth client (Client ID + Secret)
1. Menu kiri → **Clients** → **+ Create client**.
2. **Application type**: **Web application** (bukan Desktop).
3. **Name**: `Dashboard lokal`.
4. **Authorized JavaScript origins**: kosongkan.
5. **Authorized redirect URIs** → **+ Add URI** → isi persis:
   ```
   http://localhost:3000/api/youtube/callback
   ```
   (http, bukan https; tanpa garis miring di akhir.)
6. **Create**.
7. Muncul jendela berisi **Client ID** dan **Client secret**. **Salin keduanya sekarang** atau klik **Download JSON**: Google hanya menampilkan secret sekali. Kalau terlewat, buka client itu → **Add secret** untuk membuat secret baru.

### Langkah 7: Isi `pipeline/.env`
1. Buka `pipeline/.env` di VS Code.
2. Tambahkan dua baris (tanpa tanda kutip, tanpa spasi di sekitar `=`):
   ```
   YOUTUBE_CLIENT_ID=1234567890-xxxx.apps.googleusercontent.com
   YOUTUBE_CLIENT_SECRET=GOCSPX-xxxxxxxx
   ```
3. Simpan. Tidak perlu restart dashboard.
4. Jangan tempel secret di chat/Asisten/tempat lain. Kalau bocor: Clients → client itu → hapus secret lama, buat baru.

### Langkah 8: Hubungkan dari dashboard
1. Buka dashboard lewat **`http://localhost:3000`** (bukan 127.0.0.1, harus sama dengan redirect URI).
2. **Akun & channel** → tab **YouTube** → kartu **Upload otomatis** → **Hubungkan YouTube**.
3. Pilih akun Google channel. Kalau akun itu punya beberapa channel/Brand Account, pilih channel yang benar.
4. Layar **"Google hasn't verified this app"** → klik **Advanced** (kiri bawah) → **Go to <nama aplikasi> (unsafe)**. Aman: aplikasinya milik kita sendiri.
5. Centang semua izin yang diminta → **Continue**.
6. Kembali ke dashboard; kartu menampilkan "Terhubung ke <nama channel> @<handle>".
   - Kalau channel yang terhubung bukan handle yang tercatat di Akun & channel (`data/channel.json`), upload otomatis dikunci: **Putuskan** lalu hubungkan ulang dan pilih channel yang benar.
   - Token disimpan di `data/rahasia/youtube.json` (tidak bisa dibaca Asisten). Jangan dibagikan.

### Kalau ada error
| Pesan | Penyebab & solusi |
|---|---|
| `Error 400: redirect_uri_mismatch` | Redirect URI di Langkah 6 tidak persis sama, atau dashboard dibuka lewat 127.0.0.1. Cek ejaan, http, port 3000, tanpa `/` di akhir. Perubahan di Google bisa butuh 5 menit. |
| `Error 403: access_denied` | Aplikasi masih *Testing* dan akun belum jadi test user → selesaikan Langkah 5. |
| `invalid_client` | Client ID/secret salah salin (spasi/kutip) atau secret sudah dihapus. |
| "YouTube Data API v3 has not been used in project…" | Langkah 2 belum, atau project yang dipilih salah. Tunggu beberapa menit setelah Enable. |
| "Akun Google ini belum punya channel YouTube" | Saat login memilih akun/Brand Account yang salah → ulangi, pilih channel yang benar. |
| "Google tidak memberi refresh token" | Cabut akses aplikasi dashboard di [myaccount.google.com/permissions](https://myaccount.google.com/permissions), lalu hubungkan ulang. |

## Cara pakai
1. Atur **jam tayang** video di Jadwal upload (atau biarkan kosong).
2. Di kartu **YouTube Shorts** → **Upload otomatis** → konfirmasi.
   - Jam tayang > 10 menit lagi → diupload **private + dijadwalkan** (`publishAt`); YouTube yang menayangkannya, laptop boleh mati.
   - Tanpa jam / sudah lewat → langsung **publik**.
3. Progres tampil di kartu (job `upload-youtube`, log di `videos/<id>/output/logs/`). Selesai → otomatis tercatat tayang (`posts.youtube.src = "api"`, link Shorts), sama seperti menandai manual.

Metadata: judul, deskripsi + hashtag = caption YouTube di kit upload (`script.youtube`), tag = hashtag tanpa `#`, kategori Education, bahasa Indonesia, *not made for kids*.

## Batasan
- **Ubah jadwal setelah upload terjadwal** tidak ikut ke YouTube (izin dashboard hanya upload + baca). Kartu menampilkan peringatan; ubah jamnya di YouTube Studio.
- **Batalkan** catatan tayang hanya menghapus catatan di dashboard, **tidak** menghapus video di YouTube.
- Restart dashboard saat upload berjalan → job terkunci `running` (lihat jebakan di CLAUDE.md); video yang setengah terupload tidak muncul di channel.
- Cabut izin: tombol **Putuskan** di Akun & channel (hapus token lokal) + [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
