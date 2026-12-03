// Latar dunia luar ruangan untuk <Cinematic latar="...">: kubah langit bergradasi + matahari/bulan, awan,
// kabut yang menyatu dengan cakrawala, tanah luas, dan siluet kejauhan (kota/bukit/hutan).
// Semua prosedural & deterministik per frame (aman untuk render paralel). Gaya tetap "clean explainer".
import { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { noShadow } from './shadows';

export type Latar = 'studio' | 'ruangan' | 'pagi' | 'siang' | 'senja' | 'malam' | 'mendung' | 'hujan';
export type LatarLuar = Exclude<Latar, 'studio' | 'ruangan'>;
export type Cakrawala = 'kota' | 'bukit' | 'hutan' | 'kosong';
export type Tanah = 'rumput' | 'aspal' | 'pasir' | 'kosong';

type Preset = {
  top: string; // warna langit di atas
  horizon: string; // warna langit di cakrawala (= warna kabut)
  sun: [number, number, number]; // arah matahari/bulan
  sunColor: string;
  sunIntensity: number;
  sunDisk: number; // ukuran piringan (0 = tidak tampak)
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  cloud: string;
  clouds: number;
  far: string; // warna siluet kejauhan
  stars?: boolean;
  exposure: number;
  env: number; // kekuatan HDRI lingkungan

};

export const LATAR: Record<LatarLuar, Preset> = {
  // pagi cerah: matahari rendah di timur, cahaya hangat keputihan, langit biru muda
  pagi: {
    top: '#3f86d8', horizon: '#ffe3c2', sun: [0.75, 0.32, -0.55], sunColor: '#ffe6c4', sunIntensity: 2.3, sunDisk: 0.045,
    hemiSky: '#d8e8ff', hemiGround: '#6f8f5a', hemi: 1.05, cloud: '#fff4e8', clouds: 8, far: '#a7b8c8', exposure: 1, env: 0.32,
  },
  siang: {
    top: '#1f6fd0', horizon: '#b9dcf2', sun: [0.5, 0.75, -0.45], sunColor: '#fff3dd', sunIntensity: 2.4, sunDisk: 0.035,
    hemiSky: '#cfe6ff', hemiGround: '#6f8f5a', hemi: 1.1, cloud: '#ffffff', clouds: 9, far: '#8fb0c8', exposure: 1, env: 0.35,
  },
  senja: {
    top: '#253a7a', horizon: '#ffb37a', sun: [-0.6, 0.12, -0.8], sunColor: '#ffb070', sunIntensity: 2.2, sunDisk: 0.06,
    hemiSky: '#ffc9a0', hemiGround: '#4a3f5a', hemi: 0.8, cloud: '#ffd0b5', clouds: 7, far: '#7a5f78', exposure: 1, env: 0.3,
  },
  malam: {
    top: '#040817', horizon: '#1c2b4f', sun: [0.4, 0.6, -0.7], sunColor: '#9fb8ff', sunIntensity: 0.9, sunDisk: 0.025,
    hemiSky: '#3a5590', hemiGround: '#141a28', hemi: 0.4, cloud: '#3a4766', clouds: 0, far: '#141d33', stars: true, exposure: 1, env: 0.06,
  },
  hujan: {
    top: '#2a3340', horizon: '#5d6877', sun: [0.3, 0.8, -0.5], sunColor: '#c9d4e2', sunIntensity: 0.8, sunDisk: 0,
    hemiSky: '#8a98ab', hemiGround: '#2c3530', hemi: 0.9, cloud: '#4a5361', clouds: 0, far: '#56616f', exposure: 1, env: 0.25,
  },
  mendung: {
    top: '#7d8a99', horizon: '#c8cfd6', sun: [0.3, 0.8, -0.5], sunColor: '#e8edf2', sunIntensity: 1.1, sunDisk: 0,
    hemiSky: '#d5dce3', hemiGround: '#5f6b5a', hemi: 1.2, cloud: '#e6eaee', clouds: 14, far: '#9aa5b0', exposure: 1, env: 0.4,
  },
};

const TANAH: Record<Exclude<Tanah, 'kosong'>, string> = { rumput: '#7ea667', aspal: '#5d6270', pasir: '#d9c49a' };

// Angka acak deterministik (supaya setiap frame/render paralel menghasilkan susunan yang sama).
const rand = (seed: number) => {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
};

const R = 90; // radius kubah langit (kamera Cinematic far=100)

const SkyDome: React.FC<{ p: Preset }> = ({ p }) => {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(p.top) },
          horizon: { value: new THREE.Color(p.horizon) },
          sunDir: { value: new THREE.Vector3(...p.sun).normalize() },
          sunColor: { value: new THREE.Color(p.sunColor) },
          sunDisk: { value: p.sunDisk },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            // Kubah selalu berpusat di kamera (hanya rotasi view), jadi tidak pernah terpotong far plane.
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunDisk;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = max(d.y, 0.0);
            vec3 col = mix(horizon, top, pow(h, 0.35));
            float s = max(dot(d, sunDir), 0.0);
            if (sunDisk > 0.0) {
              col += sunColor * pow(s, 18.0) * 0.35;                       // pendar
              col = mix(col, sunColor * 1.6, smoothstep(1.0 - sunDisk * 0.02, 1.0 - sunDisk * 0.015, s)); // piringan
            }
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [p],
  );
  return (
    <mesh material={mat} renderOrder={-10} frustumCulled={false} userData={noShadow}>
      <sphereGeometry args={[R, 48, 24]} />
    </mesh>
  );
};

const Stars: React.FC = () => {
  const geo = useMemo(() => {
    const r = rand(7);
    const pts: number[] = [];
    for (let i = 0; i < 500; i++) {
      const th = r() * Math.PI * 2;
      const y = 0.08 + r() * 0.92;
      const k = Math.sqrt(1 - y * y);
      pts.push(Math.cos(th) * k * (R - 2), y * (R - 2), Math.sin(th) * k * (R - 2));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial color="#dfe8ff" size={1.6} sizeAttenuation={false} fog={false} toneMapped={false} />
    </points>
  );
};

/** Awan empuk dari bola-bola; bergerak pelan mengikuti frame. */
// f = pengali jarak (jauh/100, awan tetap di belakang pemandangan luas); ukuran = pengali besar awan.
const Clouds: React.FC<{ n: number; color: string; drift: number; f?: number; ukuran?: number }> = ({ n, color, drift, f = 1, ukuran = 1 }) => {
  const clouds = useMemo(() => {
    const r = rand(42);
    return Array.from({ length: n }, () => {
      const ang = -Math.PI * 0.95 + r() * Math.PI * 0.9; // sebagian besar di belakang (z negatif)
      const dist = 70 + r() * 12;
      return {
        x: Math.cos(ang) * dist,
        z: Math.sin(ang) * dist,
        y: 16 + r() * 22,
        s: 1.3 + r() * 1.4,
        puffs: Array.from({ length: 4 + Math.floor(r() * 3) }, (_, i) => [i * 1.1 - 2 + r() * 0.4, r() * 0.6, (r() - 0.5) * 0.8, 0.9 + r() * 0.7] as const),
      };
    });
  }, [n]);
  return (
    <group>
      {clouds.map((c, i) => (
        <group key={i} position={[(c.x + drift * (0.6 + (i % 3) * 0.2)) * f, c.y * f, c.z * f]} scale={[c.s * f * ukuran, c.s * 0.75 * f * ukuran, c.s * f * ukuran]}>
          {c.puffs.map(([x, y, z, s], j) => (
            <mesh key={j} position={[x, y, z]} scale={s} userData={noShadow}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshStandardMaterial color={color} roughness={1} fog={false} emissive={color} emissiveIntensity={0.25} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

/** Siluet di kejauhan, melingkari panggung. Kabut membuatnya samar seperti jauh. */
const Horizon: React.FC<{ kind: Cakrawala; color: string; night: boolean }> = ({ kind, color, night }) => {
  const items = useMemo(() => {
    const r = rand(kind.length * 97);
    if (kind === 'kota') {
      return Array.from({ length: 90 }, () => {
        const a = r() * Math.PI * 2;
        const d = 58 + r() * 24;
        const w = 2.5 + r() * 4;
        return { x: Math.cos(a) * d, z: Math.sin(a) * d, w, dd: 2.5 + r() * 4, h: 3 + r() ** 2.5 * 13, rot: r() * Math.PI, lit: r() > 0.45 };
      });
    }
    if (kind === 'hutan') {
      return Array.from({ length: 160 }, () => {
        const a = r() * Math.PI * 2;
        const d = 52 + r() * 28;
        const h = 3 + r() * 4;
        return { x: Math.cos(a) * d, z: Math.sin(a) * d, w: h * 0.32, dd: 0, h, rot: 0, lit: false };
      });
    }
    if (kind === 'bukit') {
      return Array.from({ length: 16 }, () => {
        const a = r() * Math.PI * 2;
        const d = 60 + r() * 15;
        return { x: Math.cos(a) * d, z: Math.sin(a) * d, w: 14 + r() * 16, dd: 0, h: 5 + r() * 9, rot: 0, lit: false };
      });
    }
    return [];
  }, [kind]);
  return (
    <group>
      {items.map((b, i) =>
        kind === 'kota' ? (
          <mesh key={i} position={[b.x, b.h / 2, b.z]} rotation={[0, b.rot, 0]} userData={noShadow}>
            <boxGeometry args={[b.w, b.h, b.dd]} />
            <meshStandardMaterial
              color={color}
              roughness={0.9}
              emissive={night ? '#ffcf7a' : '#000000'}
              emissiveIntensity={night && b.lit ? 0.12 : 0}
            />
          </mesh>
        ) : kind === 'hutan' ? (
          <mesh key={i} position={[b.x, b.h / 2, b.z]} userData={noShadow}>
            <coneGeometry args={[b.w, b.h, 7]} />
            <meshStandardMaterial color={color} roughness={1} flatShading />
          </mesh>
        ) : (
          <mesh key={i} position={[b.x, 0, b.z]} scale={[b.w, b.h, b.w * 0.6]} userData={noShadow}>
            <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={1} />
          </mesh>
        ),
      )}
    </group>
  );
};

export const Sky: React.FC<{
  latar: LatarLuar;
  cakrawala?: Cakrawala;
  tanah?: Tanah;
  /** Jarak kabut [mulai, habis] dalam unit adegan; perkecil untuk adegan kecil supaya cakrawala tetap samar. */
  kabut?: [number, number];
  /** Skala lampu matahari/langit (kalau adegan juga memakai StandardLights, ini bisa diturunkan). */
  cahaya?: number;
  /** Setengah lebar area bayangan matahari (unit dunia), default 22. */
  bayangan?: number;
  /** Jarak pandang kamera (Cinematic `jauh`, default 100): awan & bintang ikut dijauhkan supaya tetap di belakang pemandangan. */
  jauh?: number;
  /** Pengali besar awan (default 1). */
  awan?: number;
}> = ({ latar, cakrawala = 'kosong', tanah = 'rumput', kabut = [40, 88], cahaya = 1, bayangan = 22, jauh = 100, awan = 1 }) => {
  const f = jauh / 100;
  const p = LATAR[latar];
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sun = new THREE.Vector3(...p.sun).normalize().multiplyScalar(40);
  const groundColor = tanah === 'kosong' ? null : TANAH[tanah];
  const farColor = latar === 'malam' ? p.far : new THREE.Color(p.far).lerp(new THREE.Color(groundColor ?? p.far), 0.25).getStyle();
  return (
    <>
      <fog attach="fog" args={[p.horizon, kabut[0], kabut[1]]} />
      <SkyDome p={p} />
      {p.stars && (
        <group scale={f}>
          <Stars />
        </group>
      )}
      <Clouds n={p.clouds} color={p.cloud} drift={(frame / fps) * 0.4} f={f} ukuran={awan} />
      {cakrawala !== 'kosong' && <Horizon kind={cakrawala} color={cakrawala === 'kota' ? farColor : latar === 'malam' ? p.far : '#5f8a58'} night={latar === 'malam'} />}
      {groundColor && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} userData={{ receiveOnly: true }}>
          <circleGeometry args={[R - 1, 96]} />
          <meshStandardMaterial color={latar === 'malam' ? new THREE.Color(groundColor).multiplyScalar(0.35) : latar === 'hujan' ? new THREE.Color(groundColor).multiplyScalar(0.55) : groundColor} roughness={1} />
        </mesh>
      )}
      <hemisphereLight args={[p.hemiSky, p.hemiGround, p.hemi * cahaya]} />
      <directionalLight
        position={sun.toArray()}
        intensity={p.sunIntensity * cahaya}
        color={p.sunColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-bayangan}
        shadow-camera-right={bayangan}
        shadow-camera-top={bayangan}
        shadow-camera-bottom={-bayangan}
        shadow-camera-near={1}
        shadow-camera-far={120}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
        shadow-radius={latar === 'mendung' || latar === 'hujan' ? 12 : 4}
      />
    </>
  );
};
