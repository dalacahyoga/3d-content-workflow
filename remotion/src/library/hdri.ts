// HDRI pencahayaan per tempat (Poly Haven CC0, 2k, di assets/hdri/). HDRI hanya memberi CAHAYA & PANTULAN
// (logam, kaca, porselen), bukan latar; latar tetap dari <Cinematic latar=…> (Sky.tsx / Ruangan.tsx).
// Pantulan krom/kuningan di dapur harus terlihat seperti dapur, bukan studio foto, jadi pilih HDRI sesuai tempat:
//
//   <Cinematic latar="ruangan" ruangan={{ ruang: 'kamar-mandi' }} hdri={HDRI['kamar-mandi']}>
//   <Cinematic latar="senja" hdri={HDRI.senja}>
//   <Cinematic hdri={hdriUntuk('dapur')}>     // dari nama latar/ruang; studio → STUDIO_HDRI
//
// Memilih HDRI baru: cek warna rata-rata dulu (tanpa render), mis.
//   ffmpeg -i x.hdr -vf "scale=1:1:flags=area,format=gbrpf32le" -f rawvideo - | (baca 3 float: G, B, R)
// Rata-rata HDRI luar didominasi langit, jadi "senja" sering ternyata biru. Ruangan yang gelap (luminans < 0.2)
// membuat material tampak kusam.
export const HDRI = {
  /** studio foto gelap (default Cinematic untuk close-up/cutaway) */
  studio: 'hdri/brown_photostudio_02_1k.hdr',
  /** studio terang & lembut */
  'studio-terang': 'hdri/blocky_photo_studio_1k.hdr',
  /** dapur: ruang kayu hangat bercahaya jendela (kiara_interior ditolak: terlalu gelap & kebiruan) */
  dapur: 'hdri/studio_country_hall_2k.hdr',
  /** kamar mandi bersih bertegel putih */
  'kamar-mandi': 'hdri/modern_bathroom_2k.hdr',
  /** ruang tamu/rumah kosong berlantai kayu, cahaya jendela */
  'ruang-tamu': 'hdri/lebombo_2k.hdr',
  /** kelas: ruang kosong berlantai, cahaya jendela siang */
  kelas: 'hdri/lebombo_2k.hdr',
  /** kamar: cahaya jendela siang yang lembut */
  kamar: 'hdri/brown_photostudio_04_2k.hdr',
  /** luar ruangan siang, berawan sebagian */
  siang: 'hdri/kloofendal_48d_partly_cloudy_2k.hdr',
  /** langit senja jingga-merah muda (HDRI senja lain rata-ratanya justru kebiruan) */
  senja: 'hdri/the_sky_is_on_fire_2k.hdr',
  /** malam dingin, bulan & bintang */
  malam: 'hdri/kloppenheim_02_2k.hdr',
  /** mendung / hujan: cahaya rata tanpa bayangan tajam */
  mendung: 'hdri/cannon_2k.hdr',
} as const;

export type HdriName = keyof typeof HDRI;

/** HDRI yang cocok untuk nama latar Cinematic atau ruang Ruangan ('hujan' → mendung, 'ruangan' → ruang-tamu). */
export function hdriUntuk(nama: string): string {
  if (nama in HDRI) return HDRI[nama as HdriName];
  if (nama === 'hujan') return HDRI.mendung;
  if (nama === 'ruangan') return HDRI['ruang-tamu'];
  return HDRI.studio;
}
