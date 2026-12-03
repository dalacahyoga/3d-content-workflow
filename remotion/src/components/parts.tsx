// Komponen kecil yang dipakai ulang lintas adegan/topik.
import { useThree } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { stylizeMaterial } from '../library/palette';
import { useGltf } from './assets';

export type V3 = [number, number, number];

export const rand = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---- Tekstur lingkaran lembut (dipakai glow & uap) -----------------------------------
let softTex: THREE.CanvasTexture | null = null;
export function softCircleTexture() {
  if (softTex) return softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  softTex = new THREE.CanvasTexture(c);
  return softTex;
}

/** Kamera dengan posisi/target/fov per frame + guncangan kecil opsional. */
export const CameraRig: React.FC<{ pos: V3; target: V3; fov?: number; shake?: number; frame?: number }> = ({ pos, target, fov = 30, shake = 0, frame = 0 }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  // Diatur langsung saat render (bukan di useLayoutEffect) supaya kamera sudah benar ketika frame digambar.
  camera.position.set(pos[0] + Math.sin(frame * 3.1) * shake, pos[1] + Math.cos(frame * 2.7) * shake, pos[2]);
  camera.fov = fov;
  const focus = new THREE.Vector3(...target);
  camera.lookAt(focus);
  camera.userData.focus = focus; // titik fokus depth of field & area bayangan studio (postfx.tsx)
  camera.updateProjectionMatrix();
  return null;
};

/** Pendaran cahaya palsu (pengganti bloom) di sekitar sumber cahaya. */
export const Glow: React.FC<{ position: V3; color: string; size: number; opacity?: number }> = ({ position, color, size, opacity = 1 }) =>
  opacity <= 0.01 ? null : (
    <sprite position={position} scale={[size, size, 1]}>
      <spriteMaterial map={softCircleTexture()} color={color} transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </sprite>
  );

/** Lampu indikator kecil yang menyala + glow. */
export const IndicatorLight: React.FC<{ position: V3; color: string; on: boolean; size?: number }> = ({ position, color, on, size = 0.07 }) => (
  <group position={position}>
    <mesh>
      <sphereGeometry args={[size, 24, 24]} />
      <meshStandardMaterial color={on ? color : '#1b1b1d'} emissive={color} emissiveIntensity={on ? 1.2 : 0} roughness={0.2} toneMapped={!on} />
    </mesh>
    {on && <pointLight color={color} intensity={1.4} distance={1.2} />}
    <Glow position={[0, 0, 0.02]} color={color} size={size * 7} opacity={on ? 0.8 : 0} />
  </group>
);

/** Kotak dengan sudut membulat. */
export const RoundedBox: React.FC<{ size: V3; radius?: number; position?: V3; rotation?: V3; children?: React.ReactNode }> = ({ size, radius = 0.05, position, rotation, children }) => {
  const geom = useMemo(() => new RoundedBoxGeometry(size[0], size[1], size[2], 4, Math.min(radius, Math.min(...size) / 2 - 0.001)), [size, radius]);
  return (
    <mesh geometry={geom} position={position} rotation={rotation}>
      {children}
    </mesh>
  );
};

/** Uap mengepul dari sebuah titik. */
export const Steam: React.FC<{ origin: V3; amount: number; t: number; spread?: number; rise?: number; scale?: number; count?: number; flatZ?: number }> = ({
  origin, amount, t, spread = 0.35, rise = 2.6, scale = 1, count = 22, flatZ = 1,
}) => {
  if (amount < 0.02) return null;
  return (
    <group>
      {Array.from({ length: count }, (_, i) => {
        const f = (t * (0.22 + rand(i + 400) * 0.18) + rand(i + 401)) % 1;
        const x = origin[0] + (rand(i + 402) * 2 - 1) * spread + Math.sin(t * 1.3 + i) * 0.15 * f;
        const z = origin[2] + (rand(i + 403) * 2 - 1) * spread * flatZ;
        const size = (0.4 + f * 1.4) * scale;
        return (
          <sprite key={i} position={[x, origin[1] + f * rise, z]} scale={[size, size, 1]}>
            <spriteMaterial map={softCircleTexture()} transparent opacity={amount * Math.sin(Math.PI * f) * 0.3} depthWrite={false} />
          </sprite>
        );
      })}
    </group>
  );
};

/** Riak lingkaran (penanda tekan / klik). k = 0..1 */
export const Ripple: React.FC<{ position: V3; k: number }> = ({ position, k }) => (
  <mesh position={position} scale={1 + k * 5}>
    <ringGeometry args={[0.1, 0.125, 48]} />
    <meshBasicMaterial color="#ffffff" transparent opacity={1 - k} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
  </mesh>
);

/**
 * Gaya material model unduhan (CC0) supaya selaras dengan objek buatan kode:
 * - 'mentah': material asli apa adanya (default, hanya untuk adegan lama; adegan baru jangan).
 * - 'satin':  warna & tekstur asli dipertahankan, permukaan diseragamkan ke "clay satin" rumah
 *             (kasar 0,5, tanpa logam, clearcoat tipis). Untuk benda organik: buah, makanan, tanaman, hewan.
 * - 'palet':  warna dipetakan ke palet rumah (`HOUSE`, sama seperti `<Asset>`), atau satu warna lewat `tint`.
 *             Untuk benda buatan manusia yang terpaksa memakai model.
 * AO hasil bake & normal map tetap dipakai di semua gaya.
 */
export type GayaModel = 'mentah' | 'satin' | 'palet';

function restyleMaterial(src: THREE.Material, gaya: GayaModel, tint: string | undefined, ao: number): THREE.Material {
  const s = src as THREE.MeshStandardMaterial;
  let m: THREE.MeshStandardMaterial;
  if (gaya === 'mentah') m = s.clone();
  else if (gaya === 'palet' || tint) m = (stylizeMaterial(src, tint) as THREE.MeshPhysicalMaterial).clone();
  else {
    m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.45 });
    if (s.color) m.color.copy(s.color);
    m.map = s.map ?? null;
    m.vertexColors = s.vertexColors;
    m.transparent = s.transparent;
    m.opacity = s.opacity;
    m.side = s.side;
  }
  if (gaya !== 'mentah') {
    if (s.aoMap) m.aoMap = s.aoMap;
    if (s.normalMap) {
      m.normalMap = s.normalMap;
      m.normalScale.copy(s.normalScale);
    }
  }
  if (m.aoMap) m.aoMapIntensity = ao;
  return m;
}

/**
 * Model glTF/GLB dari assets/, diskalakan ke ukuran terbesar `size`, alas di y=0, tengah di x/z=0.
 * `ao` = kekuatan ambient occlusion hasil bake Blender (model di models/baked/…, default 1; 1.5–2 lebih tegas).
 * `gaya` / `tint`: penyeragaman material, lihat `GayaModel`.
 */
export const GltfModel: React.FC<{ file: string; size: number; position?: V3; rotation?: V3; ao?: number; gaya?: GayaModel; tint?: string }> = ({
  file, size, position = [0, 0, 0], rotation = [0, 0, 0], ao = 1, gaya = 'mentah', tint,
}) => {
  const src = useGltf(file);
  const obj = useMemo(() => {
    if (!src) return null;
    const o = src.clone(true);
    if (ao !== 1 || gaya !== 'mentah' || tint) {
      // material di-clone supaya AO/gaya tidak bocor ke pemakaian model yang sama di tempat lain
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => restyleMaterial(x, gaya, tint, ao));
        m.material = Array.isArray(m.material) ? mats : mats[0];
      });
    }
    const s = new THREE.Vector3();
    new THREE.Box3().setFromObject(o).getSize(s);
    o.scale.setScalar(size / Math.max(s.x, s.y, s.z));
    const box = new THREE.Box3().setFromObject(o);
    const c = new THREE.Vector3();
    box.getCenter(c);
    o.position.set(-c.x, -box.min.y, -c.z);
    const g = new THREE.Group();
    g.add(o);
    return g;
  }, [src, size, ao, gaya, tint]);
  return obj ? <primitive object={obj} position={position} rotation={rotation} /> : null;
};

/** Garis medan magnet (loop di sekitar sumbu Y) dengan butir yang mengalir. */
export const FieldLines: React.FC<{ strength: number; t: number; yBottom: number; yTop: number; startX?: number; radii?: number[]; perRing?: number }> = ({
  strength, t, yBottom, yTop, startX = 0.3, radii = [0.45, 0.75, 1.05], perRing = 6,
}) => {
  const curves = useMemo(() => {
    const cy = (yBottom + yTop) / 2;
    const ry = (yTop - yBottom) / 2;
    const list: { curve: THREE.CatmullRomCurve3; geom: THREE.TubeGeometry; phase: number }[] = [];
    radii.forEach((rx, i) => {
      for (let j = 0; j < perRing; j++) {
        const rot = (j / perRing) * Math.PI * 2 + i * 0.4;
        const pts = Array.from({ length: 25 }, (_, k) => {
          const a = -Math.PI / 2 + (k / 24) * Math.PI;
          const x = startX + rx * Math.cos(a);
          return new THREE.Vector3(x * Math.cos(rot), cy + ry * Math.sin(a), x * Math.sin(rot));
        });
        const curve = new THREE.CatmullRomCurve3(pts);
        list.push({ curve, geom: new THREE.TubeGeometry(curve, 48, 0.016, 6, false), phase: rand(i * 10 + j) * Math.PI * 2 });
      }
    });
    return list;
  }, [yBottom, yTop, startX, radii, perRing]);
  if (strength <= 0.01) return null;
  return (
    <group>
      {curves.map(({ curve, geom, phase }, i) => (
        <group key={i}>
          <mesh geometry={geom}>
            <meshBasicMaterial color="#5cc0ff" transparent opacity={strength * (0.35 + 0.25 * Math.sin(t * 3 + phase))} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh position={curve.getPoint((t * 0.55 + phase / (Math.PI * 2)) % 1)}>
            <sphereGeometry args={[0.035, 12, 12]} />
            <meshBasicMaterial color="#cdeeff" transparent opacity={strength} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** Bara/percikan panas yang naik pelan. */
export const Embers: React.FC<{ heat: number; t: number; y: number; radius?: number; count?: number }> = ({ heat, t, y, radius = 0.95, count = 26 }) => {
  if (heat < 0.2) return null;
  return (
    <group>
      {Array.from({ length: count }, (_, i) => {
        const f = (t * (0.18 + rand(i) * 0.2) + rand(i + 50)) % 1;
        const a = rand(i + 100) * Math.PI * 2;
        const r = 0.35 + rand(i + 200) * (radius - 0.35);
        return (
          <mesh key={i} position={[Math.cos(a) * r, y - 0.5 + f * 0.6, Math.sin(a) * r]}>
            <sphereGeometry args={[0.018 + rand(i + 300) * 0.02, 8, 8]} />
            <meshBasicMaterial color="#ffb066" transparent opacity={heat * Math.sin(Math.PI * f) * 0.9} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
};
