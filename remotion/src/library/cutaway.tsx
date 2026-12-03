// Kit cutaway: membelah benda untuk memperlihatkan isinya, dengan bahasa visual yang konsisten:
//   - bidang potong berwarna rata (otomatis dari warna material, atau ditentukan)
//   - cairan: dingin = biru, hangat = oranye muda, panas = merah (fluidColor / <FluidMat suhu>)
//   - gelembung kecil yang ikut arus (<Bubbles>)
//   - kawat/elemen yang memanas & menyala (<GlowWire heat>), terang supaya kena bloom postfx
//
// Contoh:
//   <Cutaway normal={[0, 0, -1]} offset={0}>        // buang separuh depan (z > 0), kamera melihat isinya
//     <mesh><cylinderGeometry args={[1, 1, 3, 48]} /><Mat name="kuningan" /></mesh>
//     <mesh><cylinderGeometry args={[0.7, 0.7, 3.01, 48]} /><FluidMat suhu={0.8} /></mesh>
//   </Cutaway>
//   <Bubbles position={[0, 0, 0]} size={[1.2, 3, 0.2]} dir={[0, 1, 0]} />
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Glow, rand } from '../components/parts';

type V3 = [number, number, number];

/** Warna baku cutaway. */
export const CUT = {
  /** bidang potong rumah/badan benda (plastik, cor) */
  potong: '#e9d6b0',
  dingin: '#4f9fe6',
  hangat: '#f3a46b',
  panas: '#ec5a4a',
  gelembung: '#ffffff',
  /** kawat dingin (tembaga) → menyala */
  kawat: '#b8673f',
  nyala: '#ff7a1a',
  intiNyala: '#ffbf66',
} as const;

const C_DINGIN = new THREE.Color(CUT.dingin);
const C_HANGAT = new THREE.Color(CUT.hangat);
const C_PANAS = new THREE.Color(CUT.panas);

/** Warna cairan menurut suhu: 0 = dingin (biru), 0.5 = hangat, 1 = panas (merah). */
export function fluidColor(suhu: number, out = new THREE.Color()) {
  const s = THREE.MathUtils.clamp(suhu, 0, 1);
  return s < 0.5 ? out.copy(C_DINGIN).lerp(C_HANGAT, s * 2) : out.copy(C_HANGAT).lerp(C_PANAS, (s - 0.5) * 2);
}

/** Material cairan untuk cutaway (warna rata, sedikit mengkilap). `suhu` boleh dianimasikan per frame. */
export const FluidMat: React.FC<{ suhu?: number; opacity?: number }> = ({ suhu = 0, opacity = 1 }) => {
  const m = useMemo(() => new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 }), []);
  fluidColor(suhu, m.color); // mutasi saat render (aman untuk render paralel Remotion)
  m.transparent = opacity < 1;
  m.opacity = opacity;
  return <primitive object={m} attach="material" />;
};

// ---- Cutaway --------------------------------------------------------------------------------
type R3FMaterial = THREE.Material & { __r3f?: unknown };

/**
 * Membelah semua mesh di dalamnya dengan satu bidang (koordinat dunia).
 * `normal` mengarah ke bagian yang DISISAKAN; `offset` menggeser bidang sepanjang normal (boleh dianimasikan
 * untuk efek "membuka"). Bidang potong digambar sebagai warna rata (sisi belakang mesh tanpa cahaya).
 *
 * Warna bidang potong per mesh: `cap` (semua mesh) → `mesh.userData.cap` → warna materialnya sendiri dicerahkan.
 * Mesh dengan `userData.noCap = true`, material transparan/dua sisi/MeshBasic, skinned & instanced tetap
 * terpotong tapi tanpa bidang potong (cocok untuk glow, kaca, bidang datar).
 * ATURAN MODEL: bidang potong hanya rapi untuk mesh tertutup (solid) yang TIDAK saling menembus.
 *   - Badan yang berisi sesuatu dibuat berongga (HollowPipe / hollowCylinder), isinya mengisi rongga
 *     (sedikit lebih kecil, mis. jari-jari dalam − 0.005 supaya tidak berkedip).
 *   - Jangan menaruh silinder cairan di dalam silinder pejal: permukaan dalam yang saling tembus akan
 *     terlihat sebagai bercak/bulan sabit di bidang potong.
 *   - Mesh terbuka (bidang datar) akan memperlihatkan warna rata di sisi dalamnya; beri `userData.noCap`.
 *   - Dua mesh yang bersentuhan jangan punya permukaan berimpit (z-fighting garis-garis di bidang potong): beri celah ±0.3 mm.
 *   - `offset` yang dianimasikan jangan berhenti di celah antar-mesh: frame di celah tampil tanpa bidang potong (kedip gelap).
 */
export const Cutaway: React.FC<{ normal?: V3; offset?: number; cap?: string; children: React.ReactNode }> = ({ normal = [0, 0, -1], offset = 0, cap, children }) => {
  const gl = useThree((s) => s.gl);
  gl.localClippingEnabled = true;
  const plane = useMemo(() => new THREE.Plane(), []);
  plane.normal.set(...normal).normalize();
  plane.constant = offset;
  const group = useRef<THREE.Group>(null);
  const done = useRef(new WeakSet<THREE.Object3D>());
  const caps = useRef<THREE.MeshBasicMaterial[]>([]);
  const capColor = cap;

  // Model GLTF bisa masuk belakangan, jadi pindai di setiap gambar (idempoten; mesh yang sudah diproses dilewati).
  useFrame(() => {
    const root = group.current;
    if (!root) return;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.isCap) return;
      // Material bisa diganti belakangan (mis. props berubah), jadi cek ulang setiap kali: belum terpotong → potong.
      const clip = (m: THREE.Material) => {
        if (m.clippingPlanes?.includes(plane)) return m;
        const mm = (m as R3FMaterial).__r3f ? m : m.clone(); // material milik JSX diubah langsung; material bersama (GLTF) diklon
        mm.clippingPlanes = [plane];
        mm.clipShadows = true;
        mm.needsUpdate = true;
        return mm;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clip) : clip(mesh.material);
      if (done.current.has(mesh)) return;
      done.current.add(mesh);
      const first = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      const skip =
        mesh.userData.noCap ||
        (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
        (mesh as THREE.InstancedMesh).isInstancedMesh ||
        first.transparent ||
        first.side === THREE.DoubleSide ||
        (first as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial;
      if (skip) return;
      const col = new THREE.Color(capColor ?? mesh.userData.cap ?? (first.color ? first.color.clone().lerp(new THREE.Color('#ffffff'), 0.06) : CUT.potong));
      // toneMapped=false: warna bidang potong tampil persis sesuai palet (tidak dipucatkan tone mapping)
      const capMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide, clippingPlanes: [plane], toneMapped: false });
      caps.current.push(capMat);
      const capMesh = new THREE.Mesh(mesh.geometry, capMat);
      capMesh.userData.isCap = true;
      capMesh.renderOrder = mesh.renderOrder;
      mesh.add(capMesh);
    });
  });

  // `cap` bisa berubah antar render: perbarui warna bidang potong yang sudah ada.
  if (capColor) for (const m of caps.current) m.color.set(capColor);

  return <group ref={group}>{children}</group>;
};

// ---- Pipa berongga --------------------------------------------------------------------------
/**
 * Geometri pipa berongga yang tertutup rapat (dinding luar + dinding dalam + dua cincin ujung), sumbu Y,
 * berpusat di titik asal. Pakai ini untuk badan yang dibelah, bukan silinder pejal yang ditembus isinya.
 */
export function hollowCylinder(rOuter: number, rInner: number, length: number, segments = 64) {
  const outer = new THREE.CylinderGeometry(rOuter, rOuter, length, segments, 1, true);
  const inner = new THREE.CylinderGeometry(rInner, rInner, length, segments, 1, true);
  // dinding dalam menghadap ke rongga: balik urutan segitiga & normal
  const idx = inner.getIndex()!;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, a);
  }
  const n = inner.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const top = new THREE.RingGeometry(rInner, rOuter, segments).rotateX(-Math.PI / 2).translate(0, length / 2, 0);
  const bottom = new THREE.RingGeometry(rInner, rOuter, segments).rotateX(Math.PI / 2).translate(0, -length / 2, 0);
  const merged = mergeGeometries([outer, inner, top, bottom]);
  for (const g of [outer, inner, top, bottom]) g.dispose();
  return merged!;
}

/** Pipa/selongsong berongga siap dibelah. `rotation` untuk mengubah arah (default tegak, sumbu Y). */
export const HollowPipe: React.FC<{ rOuter: number; rInner: number; length: number; position?: V3; rotation?: V3; segments?: number; children?: React.ReactNode }> = ({
  rOuter,
  rInner,
  length,
  position,
  rotation,
  segments = 64,
  children,
}) => {
  const geo = useMemo(() => hollowCylinder(rOuter, rInner, length, segments), [rOuter, rInner, length, segments]);
  return (
    <mesh geometry={geo} position={position} rotation={rotation}>
      {children}
    </mesh>
  );
};

// ---- Gelembung ------------------------------------------------------------------------------
/**
 * Gelembung kecil yang mengalir di dalam kotak (pusat `position`, ukuran `size`) searah `dir`.
 * Deterministik per frame. Taruh sedikit di depan bidang potong supaya terlihat di atas cairan.
 */
export const Bubbles: React.FC<{
  position?: V3;
  size: V3;
  dir?: V3;
  speed?: number;
  count?: number;
  radius?: number;
  color?: string;
  on?: number;
  seed?: number;
}> = ({ position = [0, 0, 0], size, dir = [0, 1, 0], speed = 1, count = 24, radius = 0.035, color = CUT.gelembung, on = 1, seed = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const d = useMemo(() => new THREE.Vector3(...dir).normalize(), [dir]);
  const len = Math.abs(d.x) * size[0] + Math.abs(d.y) * size[1] + Math.abs(d.z) * size[2];
  if (on <= 0.01) return null;
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, i) => {
        const k = seed * 1000 + i;
        // posisi acak di kotak, lalu digeser sepanjang arah alir dan dibungkus (wrap) di dalam kotak
        const base = new THREE.Vector3((rand(k * 3 + 1) - 0.5) * size[0], (rand(k * 3 + 2) - 0.5) * size[1], (rand(k * 3 + 3) - 0.5) * size[2]);
        const along = base.dot(d);
        const moved = (((along + len / 2 + t * speed * (0.7 + rand(k + 7) * 0.6)) % len) + len) % len - len / 2;
        const p = base.addScaledVector(d, moved - along);
        const r = radius * (0.5 + rand(k + 11));
        return (
          <mesh key={i} position={p}>
            <sphereGeometry args={[r, 10, 8]} />
            {/* toneMapped (default true): gelembung tidak boleh kena bloom */}
            <meshBasicMaterial color={color} transparent opacity={0.7 * on} />
          </mesh>
        );
      })}
    </group>
  );
};

// ---- Kawat menyala ----------------------------------------------------------------------------
/**
 * Kawat/elemen pemanas yang memanas: `heat` 0 = tembaga biasa, 1 = menyala oranye dengan inti hampir putih
 * (cukup terang untuk bloom postfx). Jalur dari titik-titik `points` (spline halus).
 */
export const GlowWire: React.FC<{ points: V3[]; radius?: number; heat?: number; glow?: boolean }> = ({ points, radius = 0.03, heat = 0, glow = true }) => {
  const curve = useMemo(() => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.3), [points]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, Math.max(48, points.length * 32), radius, 10, false), [curve, points.length, radius]);
  const h = THREE.MathUtils.clamp(heat, 0, 1);
  const core = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const metal = useMemo(() => new THREE.MeshPhysicalMaterial({ color: CUT.kawat, metalness: 1, roughness: 0.3 }), []);
  // warna: tembaga → oranye → oranye terang. Sengaja TIDAK putih: di latar terang, putih + bloom/aditif jadi kabut putih
  // dan kehilangan kesan "menyala oranye" (sudah diuji). Di latar gelap pendaran Glow memberi halo.
  core.color.set(CUT.kawat).lerp(new THREE.Color(CUT.nyala), Math.min(1, h * 1.6)).lerp(new THREE.Color(CUT.intiNyala), Math.max(0, h - 0.6) / 0.4);
  // pendaran tipis di sepanjang kawat; nyala utamanya dari bloom postfx (inti hampir putih)
  const glowPts = useMemo(() => curve.getSpacedPoints(Math.max(4, Math.round(curve.getLength() / (radius * 8)))), [curve, radius]);
  return (
    <group>
      <mesh geometry={geo} material={h > 0.05 ? core : metal} />
      {glow &&
        h > 0.2 &&
        glowPts.map((p, i) => <Glow key={i} position={[p.x, p.y, p.z]} color={CUT.nyala} size={radius * 7} opacity={(0.22 * (h - 0.2)) / 0.8} />)}
    </group>
  );
};
