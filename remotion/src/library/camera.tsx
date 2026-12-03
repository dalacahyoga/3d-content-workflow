// Preset gerak kamera. Aturan channel: kamera TIDAK PERNAH diam total (lihat docs/konten/panduan.md:
// ganti shot tiap 2–3 detik, kamera selalu bergerak pelan). Adegan cukup memilih gerak + subjek:
//
//   <CameraMove gerak="pushIn" target={[0, 0.5, 0]} jarak={6} />                 // sepanjang shot
//   <CameraMove gerak="orbit" target={[0, 1, 0]} jarak={8} sudut={30} mulai={0.5} durasi={2} />
//   const cam = useCameraMove('reveal', { target, jarak: 5 });  <CameraRig {...cam} />   // kalau perlu nilainya
//
// Posisi kamera dihitung di sekitar `target` (koordinat bola): `sudut` = putaran kiri/kanan (derajat, 0 = depan
// dari +z, positif = kamera bergeser ke kanan), `elevasi` = dari atas (derajat), `jarak` = unit ke target.
// Default sudut 25° & elevasi 12° = sudut 3/4 (SCENE_GUIDE: jangan frontal).
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { CameraRig } from '../components/parts';

type V3 = [number, number, number];

/** Satu keadaan kamera relatif terhadap nilai dasar: Δsudut & Δelevasi (derajat), faktor jarak, Δfov, geser target (× jarak). */
type Pose = { sudut?: number; elevasi?: number; jarak?: number; fov?: number; geser?: V3 };

export const GERAK = {
  /** Mendekat pelan ke subjek (paling umum: menegaskan benda yang sedang dibahas). */
  pushIn: { dari: { jarak: 1.12, sudut: -3 }, ke: { jarak: 0.82, sudut: 3 } },
  /** Menjauh pelan dari subjek (penutup penjelasan, memberi napas). */
  pullOut: { dari: { jarak: 0.85 }, ke: { jarak: 1.15, elevasi: 4 } },
  /** Mulai dekat lalu mundur & naik memperlihatkan konteks/tempat (dari detail ke dunia). */
  reveal: { dari: { jarak: 0.55, elevasi: -6, sudut: -8 }, ke: { jarak: 1.25, elevasi: 10, sudut: 6 } },
  /** Memutari subjek (memperlihatkan bentuk 3D). */
  orbit: { dari: { sudut: -28 }, ke: { sudut: 28 } },
  /** Memutari pelan sambil sedikit mendekat (default aman untuk close-up benda). */
  orbitPelan: { dari: { sudut: -10, jarak: 1.04 }, ke: { sudut: 10, jarak: 0.94 } },
  /** Kamera naik (crane up): dari rendah menatap ke atas → dari atas. */
  naik: { dari: { elevasi: -10, geser: [0, -0.12, 0] }, ke: { elevasi: 28, geser: [0, 0.06, 0] } },
  /** Kamera turun (crane down): dari atas → sejajar mata. */
  turun: { dari: { elevasi: 38 }, ke: { elevasi: 8 } },
  /** Geser menyamping (truck) dengan subjek tetap di tengah. */
  geser: { dari: { geser: [-0.18, 0, 0], sudut: -6 }, ke: { geser: [0.18, 0, 0], sudut: 6 } },
  /** Menyelam masuk ke dalam benda (transisi ke shot cutaway/penampang). Akhiri shot di titik paling dekat. */
  masuk: { dari: { jarak: 1 }, ke: { jarak: 0.22, fov: 10 } },
  /** Hampir diam: drift sangat kecil (untuk shot yang fokus ke animasi benda). */
  diam: { dari: { jarak: 1.02, sudut: -1.5 }, ke: { jarak: 0.98, sudut: 1.5 } },
} satisfies Record<string, { dari: Pose; ke: Pose }>;

export type Gerak = keyof typeof GERAK;
export const GERAK_NAMES = Object.keys(GERAK) as Gerak[];

const EASE = {
  /** mulai & berhenti halus (default) */
  halus: Easing.bezier(0.45, 0, 0.25, 1),
  linear: Easing.linear,
  /** cepat di awal lalu melambat (untuk masuk/reveal yang "menghentak") */
  cepat: Easing.bezier(0.15, 0.7, 0.3, 1),
} as const;

export type CameraMoveOptions = {
  /** titik yang ditatap (pusat subjek) */
  target: V3;
  /** jarak dasar kamera ke target (unit; 1 unit ≈ 10 cm) */
  jarak: number;
  /** sudut dasar kiri/kanan, derajat (default 25 = 3/4 dari kanan; negatif = dari kiri) */
  sudut?: number;
  /** elevasi dasar, derajat (default 12) */
  elevasi?: number;
  fov?: number;
  /** detik mulai gerak (default 0) */
  mulai?: number;
  /** lama gerak, detik (default: sampai akhir shot) */
  durasi?: number;
  /** pengali besar gerak: 0.5 = separuh, 2 = dua kali (default 1) */
  kuat?: number;
  ease?: keyof typeof EASE;
  /** guncangan tangan halus (0 = tidak; 0.01–0.03 terasa "handheld") */
  goyang?: number;
};

const D2R = Math.PI / 180;

/** Hitung posisi/target/fov kamera pada frame sekarang. */
export function useCameraMove(gerak: Gerak, o: CameraMoveOptions) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const mulai = o.mulai ?? 0;
  const durasi = o.durasi ?? Math.max(0.1, durationInFrames / fps - mulai);
  const k = interpolate(t, [mulai, mulai + durasi], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE[o.ease ?? 'halus'] });
  const g: { dari: Pose; ke: Pose } = GERAK[gerak];
  const s = o.kuat ?? 1;
  const mix = (a = 0, b = 0) => (a + (b - a) * k) * s;
  // faktor jarak dicampur di ruang log supaya dekat/jauh terasa merata; `kuat` memperbesar penyimpangan dari 1
  const jf = Math.exp(Math.log(g.dari.jarak ?? 1) + (Math.log(g.ke.jarak ?? 1) - Math.log(g.dari.jarak ?? 1)) * k) ** s;
  const az = ((o.sudut ?? 25) + mix(g.dari.sudut, g.ke.sudut)) * D2R;
  const el = ((o.elevasi ?? 12) + mix(g.dari.elevasi, g.ke.elevasi)) * D2R;
  const dist = o.jarak * jf;
  const gd = g.dari.geser ?? [0, 0, 0];
  const gk = g.ke.geser ?? [0, 0, 0];
  const target: V3 = [0, 1, 2].map((i) => o.target[i] + mix(gd[i], gk[i]) * o.jarak) as V3;
  const pos: V3 = [target[0] + Math.sin(az) * Math.cos(el) * dist, target[1] + Math.sin(el) * dist, target[2] + Math.cos(az) * Math.cos(el) * dist];
  const fov = (o.fov ?? 30) + mix(g.dari.fov, g.ke.fov);
  return { pos, target, fov, shake: (o.goyang ?? 0) * o.jarak, frame: t };
}

/** Kamera dengan preset gerak (membungkus CameraRig; fokus DOF otomatis ke `target`). */
export const CameraMove: React.FC<CameraMoveOptions & { gerak: Gerak }> = ({ gerak, ...o }) => {
  const cam = useCameraMove(gerak, o);
  return <CameraRig pos={cam.pos} target={cam.target} fov={cam.fov} shake={cam.shake} frame={cam.frame} />;
};
