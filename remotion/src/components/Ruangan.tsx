// Latar dalam ruangan untuk <Cinematic latar="ruangan" ruang="...">: lantai bertekstur, dinding belakang dengan jendela
// bercahaya (langit di luar), dinding samping, plint, opsional meja dapur/wastafel (adegan di atas meja), dan cahaya
// interior hangat yang menimbulkan bayangan. Prosedural & deterministik.
import { useMemo } from 'react';
import * as THREE from 'three';
import { noShadow } from './shadows';

export type Ruang = 'kamar' | 'dapur' | 'kamar-mandi' | 'ruang-tamu' | 'kelas';
type V3 = [number, number, number];

type Preset = { wall: string; accent: string; floor: string; floorLine: string; pattern: 'kayu' | 'keramik'; counter: string; light: string; sky: [string, string]; night?: boolean; /** posisi x jendela belakang (× lebar), default 0.14 */ jendela?: number };

export const RUANG: Record<Ruang, Preset> = {
  kamar: { wall: '#d9d2c5', accent: '#c4b8a6', floor: '#b08a66', floorLine: '#977252', pattern: 'kayu', counter: '#a8835f', light: '#ffe2bf', sky: ['#9fd0f5', '#e8f4fb'] },
  'ruang-tamu': { wall: '#e3ddd2', accent: '#9fb3a0', floor: '#a98563', floorLine: '#8d6b4c', pattern: 'kayu', counter: '#a8835f', light: '#ffe6c8', sky: ['#9fd0f5', '#e8f4fb'] },
  dapur: { wall: '#e8e4dc', accent: '#cfd8dc', floor: '#cfcac0', floorLine: '#b3ada2', pattern: 'keramik', counter: '#3a3d43', light: '#fff0d8', sky: ['#a6d4f5', '#eef7fc'] },
  'kamar-mandi': { wall: '#bcd5da', accent: '#9fbcc3', floor: '#a7b3b8', floorLine: '#8b989d', pattern: 'keramik', counter: '#e9eef0', light: '#f3f7ff', sky: ['#b5dcf5', '#f0f8fc'] },
  // kelas SD/SMP: dinding krem, lambris hijau, tegel abu; jendela di kanan supaya papan tulis muat
  kelas: { wall: '#ece4cf', accent: '#6f9a83', floor: '#c9c5bb', floorLine: '#aaa69c', pattern: 'keramik', counter: '#a8835f', light: '#fff3dc', sky: ['#9fd0f5', '#e8f4fb'], jendela: 0.36 },
};

/** Tekstur kanvas (dibuat sekali per kombinasi warna): papan kayu atau keramik. */
const texCache = new Map<string, THREE.CanvasTexture>();
function patternTexture(kind: 'kayu' | 'keramik' | 'ubin-dinding', base: string, line: string) {
  const key = `${kind}|${base}|${line}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = line;
  if (kind === 'kayu') {
    g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(0, i * 64);
      g.lineTo(256, i * 64);
      g.stroke();
      const off = (i * 97) % 256; // sambungan papan selang-seling
      g.beginPath();
      g.moveTo(off, i * 64);
      g.lineTo(off, i * 64 + 64);
      g.stroke();
    }
  } else {
    g.lineWidth = kind === 'keramik' ? 4 : 3;
    const n = kind === 'keramik' ? 2 : 4;
    for (let i = 0; i <= n; i++) {
      const p = (i * 256) / n;
      g.beginPath();
      g.moveTo(0, p);
      g.lineTo(256, p);
      g.moveTo(p, 0);
      g.lineTo(p, 256);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

const Box: React.FC<{ p: V3; s: V3; color: string; map?: THREE.Texture; rough?: number }> = ({ p, s, color, map, rough = 0.85 }) => (
  <mesh position={p}>
    <boxGeometry args={s} />
    <meshStandardMaterial color={map ? '#ffffff' : color} map={map} roughness={rough} />
  </mesh>
);

/** Kaca jendela: gradasi langit cerah, bercahaya sendiri (tidak terkena bayangan/tone mapping). */
const WindowPane: React.FC<{ p: V3; w: number; h: number; sky: [string, string] }> = ({ p, w, h, sky }) => {
  const mat = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, sky[0]);
    gr.addColorStop(1, sky[1]);
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  }, [sky]);
  return (
    <mesh position={p} material={mat} userData={noShadow}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
};

export type RuanganProps = {
  ruang?: Ruang;
  /** Posisi z dinding belakang (default -10). */
  dinding?: number;
  /** Posisi x dinding samping kiri; null = tanpa dinding samping (default -16). */
  sisi?: number | null;
  /** Tinggi meja/konter (unit) untuk adegan di atas meja: permukaan meja di y=0, lantai di y=-meja. 0 = tanpa meja. */
  meja?: number;
  /** Lebar ruangan (default 60). */
  lebar?: number;
  /** Tinggi dinding dari lantai (default 28). */
  tinggi?: number;
  /** Skala cahaya interior. */
  cahaya?: number;
  /** Setengah lebar area bayangan (unit), sesuaikan dengan ukuran adegan. */
  bayangan?: number;
  /** Warna langit di jendela [atas, bawah]; default cerah siang per ruang. Mis. malam hujan ['#0d1828', '#2a3d55']. */
  langit?: [string, string];
};

export const Ruangan: React.FC<RuanganProps> = ({ ruang = 'kamar', dinding = -10, sisi = -16, meja = 0, lebar = 60, tinggi = 28, cahaya = 1, bayangan = 14, langit }) => {
  // objek preset stabil antar-frame (dipakai sebagai dependency useMemo tekstur)
  const l0 = langit?.[0];
  const l1 = langit?.[1];
  const p = useMemo(() => (l0 && l1 ? { ...RUANG[ruang], sky: [l0, l1] as [string, string] } : RUANG[ruang]), [ruang, l0, l1]);
  const fy = -meja; // y lantai
  const top = fy + tinggi;
  const depth = 60;
  const floorTex = useMemo(() => {
    const t = patternTexture(p.pattern, p.floor, p.floorLine).clone();
    t.repeat.set(lebar / (p.pattern === 'kayu' ? 12 : 6), depth / (p.pattern === 'kayu' ? 12 : 6));
    t.needsUpdate = true;
    return t;
  }, [p, lebar]);
  const tileTex = useMemo(() => {
    const t = patternTexture('ubin-dinding', p.accent, p.wall).clone();
    t.repeat.set(lebar / 6, 1.5);
    t.needsUpdate = true;
    return t;
  }, [p, lebar]);

  // Jendela di dinding belakang (agak ke kanan supaya tidak tepat di belakang objek utama)
  const wx = lebar * (p.jendela ?? 0.14);
  const ww = Math.min(14, lebar * 0.25);
  const wy0 = fy + Math.max(meja + 3, tinggi * 0.32);
  const wy1 = Math.min(top - 3, wy0 + tinggi * 0.45);
  const wh = wy1 - wy0;
  const z = dinding;
  const L = -lebar / 2;
  const Rr = lebar / 2;
  const wallT = 0.6;
  const wetRoom = ruang === 'dapur' || ruang === 'kamar-mandi';

  return (
    <group>
      {/* lantai */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, fy - 0.001, z + depth / 2]} userData={{ receiveOnly: true }}>
        <planeGeometry args={[lebar, depth]} />
        <meshStandardMaterial map={floorTex} roughness={p.pattern === 'kayu' ? 0.7 : 0.45} />
      </mesh>
      {/* dinding belakang dengan lubang jendela */}
      <Box p={[(L + (wx - ww / 2)) / 2, fy + tinggi / 2, z - wallT / 2]} s={[wx - ww / 2 - L, tinggi, wallT]} color={p.wall} />
      <Box p={[(Rr + (wx + ww / 2)) / 2, fy + tinggi / 2, z - wallT / 2]} s={[Rr - (wx + ww / 2), tinggi, wallT]} color={p.wall} />
      <Box p={[wx, (fy + wy0) / 2, z - wallT / 2]} s={[ww, wy0 - fy, wallT]} color={p.wall} />
      <Box p={[wx, (wy1 + top) / 2, z - wallT / 2]} s={[ww, top - wy1, wallT]} color={p.wall} />
      {/* kaca + kusen + ambang */}
      <WindowPane p={[wx, (wy0 + wy1) / 2, z - wallT - 0.05]} w={ww} h={wh} sky={p.sky} />
      {[
        [wx - ww / 2, (wy0 + wy1) / 2, 0.35, wh + 0.7],
        [wx + ww / 2, (wy0 + wy1) / 2, 0.35, wh + 0.7],
        [wx, wy1, ww + 0.7, 0.35],
        [wx, (wy0 + wy1) / 2, 0.18, wh],
        [wx, (wy0 + wy1) / 2, ww, 0.18],
      ].map(([x, y, w, h], i) => (
        <Box key={i} p={[x, y, z - wallT / 2 + 0.05]} s={[w, h, wallT + 0.3]} color="#f4f1ea" rough={0.5} />
      ))}
      <Box p={[wx, wy0 - 0.15, z + 0.2]} s={[ww + 1.4, 0.3, 1.2]} color="#f4f1ea" rough={0.5} />
      {/* dinding samping kiri */}
      {sisi !== null && <Box p={[sisi - wallT / 2, fy + tinggi / 2, z + depth / 2]} s={[wallT, tinggi, depth]} color={new THREE.Color(p.wall).multiplyScalar(0.93).getStyle()} />}
      {/* plint (list bawah dinding) */}
      <Box p={[0, fy + 0.35, z + 0.15]} s={[lebar, 0.7, 0.3]} color={p.accent} />
      {sisi !== null && <Box p={[sisi + 0.15, fy + 0.35, z + depth / 2]} s={[0.3, 0.7, depth]} color={p.accent} />}
      {/* meja konter + ubin dinding di atasnya (adegan di atas meja) */}
      {meja > 0 && (
        <group>
          <Box p={[0, -0.4, z + 6]} s={[lebar, 0.8, 12]} color={p.counter} rough={0.35} />
          <Box p={[0, fy + (meja - 0.8) / 2, z + 5.8]} s={[lebar, meja - 0.8, 11.4]} color={wetRoom ? '#f1efe9' : p.counter} />
          {/* garis pintu lemari */}
          {Array.from({ length: Math.floor(lebar / 6) }, (_, i) => L + 3 + i * 6).map((x) => (
            <Box key={x} p={[x, fy + (meja - 0.8) / 2, z + 11.55]} s={[0.12, meja - 1.6, 0.1]} color="#c9c4ba" />
          ))}
          {wetRoom && (
            <mesh position={[0, 3, z + 0.02]} userData={{ receiveOnly: true }}>
              <planeGeometry args={[lebar, 6]} />
              <meshStandardMaterial map={tileTex} roughness={0.3} />
            </mesh>
          )}
        </group>
      )}
      {/* cahaya: lampu utama hangat (dengan bayangan) + pantulan ruangan + cahaya jendela */}
      <hemisphereLight args={[p.light, p.floor, 0.9 * cahaya]} />
      <directionalLight
        position={[bayangan * 0.8, bayangan * 1.6, bayangan * 1.2]}
        intensity={1.9 * cahaya}
        color={p.light}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-bayangan}
        shadow-camera-right={bayangan}
        shadow-camera-top={bayangan}
        shadow-camera-bottom={-bayangan}
        shadow-camera-near={0.5}
        shadow-camera-far={bayangan * 6}
        shadow-bias={-0.0004}
        shadow-normalBias={bayangan * 0.002}
        shadow-radius={4}
      />
      <directionalLight position={[wx, (wy0 + wy1) / 2, z - 20]} intensity={0.8 * cahaya} color={p.sky[0]} />
    </group>
  );
};
