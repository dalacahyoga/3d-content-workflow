// Efek & elemen penjelas buatan sendiri (prosedural, deterministik per frame) untuk konten "how things work".
// Semua memakai palet HOUSE/ACCENT dan bisa dipakai di adegan mana pun di dalam <Cinematic>.
import { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { Glow, rand, softCircleTexture } from '../components/parts';
import { ACCENT, HOUSE } from './palette';

type V3 = [number, number, number];
const useT = (start = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return Math.max(0, frame / fps - start);
};
const curveOf = (points: V3[]) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.3);

/** Lampu standar channel (ambient + key hangat + rim biru). */
export const StandardLights: React.FC<{ scale?: number }> = ({ scale = 1 }) => (
  <>
    <ambientLight intensity={0.08} />
    <directionalLight position={[4 * scale, 7 * scale, 6 * scale]} intensity={1.6} color="#ffe6cc" />
    <directionalLight position={[-6 * scale, 3 * scale, -5 * scale]} intensity={2.2} color="#7fb6ff" />
  </>
);

/** Lantai panggung bulat gelap dengan bayangan lembut di tengah. */
export const Stage: React.FC<{ radius?: number; color?: string; shadow?: number }> = ({ radius = 10, color = HOUSE.counter, shadow = 0.55 }) => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
      <circleGeometry args={[radius, 96]} />
      <meshStandardMaterial color={color} roughness={0.35} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
      <planeGeometry args={[radius * 1.1, radius * 1.1]} />
      <meshBasicMaterial map={softCircleTexture()} color="#000000" transparent opacity={shadow} depthWrite={false} />
    </mesh>
  </group>
);

/** Kabel dengan pulsa arus yang mengalir di sepanjang jalurnya (listrik/data). */
export const FlowCable: React.FC<{ points: V3[]; radius?: number; color?: string; flow?: string; speed?: number; pulses?: number; on?: number; start?: number }> = ({
  points,
  radius = 0.08,
  color = HOUSE.dark,
  flow = ACCENT.electric,
  speed = 0.5,
  pulses = 6,
  on = 1,
  start = 0,
}) => {
  const t = useT(start);
  const curve = useMemo(() => curveOf(points), [points]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, Math.max(32, points.length * 24), radius, 12, false), [curve, points.length, radius]);
  return (
    <group>
      <mesh geometry={geo}>
        <meshPhysicalMaterial color={color} roughness={0.4} clearcoat={0.6} />
      </mesh>
      {on > 0.01 &&
        Array.from({ length: pulses }, (_, i) => {
          const u = (((t * speed + i / pulses) % 1) + 1) % 1;
          const p = curve.getPointAt(u);
          return (
            <group key={i} position={p}>
              <mesh>
                <sphereGeometry args={[radius * 1.6, 12, 12]} />
                <meshBasicMaterial color={flow} toneMapped={false} transparent opacity={on} />
              </mesh>
              <Glow position={[0, 0, 0]} color={flow} size={radius * 16} opacity={0.9 * on} />
            </group>
          );
        })}
    </group>
  );
};

let stripeTex: THREE.CanvasTexture | null = null;
function stripes() {
  if (stripeTex) return stripeTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 8;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 128, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0.35)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 8);
  stripeTex = new THREE.CanvasTexture(c);
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping;
  return stripeTex;
}

/** Pipa bening dengan cairan/gas mengalir (air, bensin, uap, refrigeran). */
export const FlowPipe: React.FC<{ points: V3[]; radius?: number; fluid?: string; speed?: number; fill?: number; start?: number }> = ({
  points,
  radius = 0.25,
  fluid = ACCENT.water,
  speed = 1,
  fill = 1,
  start = 0,
}) => {
  const t = useT(start);
  const curve = useMemo(() => curveOf(points), [points]);
  const len = useMemo(() => curve.getLength(), [curve]);
  const outer = useMemo(() => new THREE.TubeGeometry(curve, 128, radius, 20, false), [curve, radius]);
  const inner = useMemo(() => new THREE.TubeGeometry(curve, 128, radius * 0.72, 16, false), [curve, radius]);
  const tex = useMemo(() => {
    const tx = stripes().clone();
    tx.repeat.set(len / (radius * 6), 1);
    return tx;
  }, [len, radius]);
  tex.offset.x = -t * speed;
  tex.needsUpdate = true;
  return (
    <group>
      <mesh geometry={inner}>
        <meshBasicMaterial color={fluid} map={tex} transparent opacity={0.85 * fill} toneMapped={false} />
      </mesh>
      <mesh geometry={outer}>
        <meshPhysicalMaterial color={HOUSE.shell} roughness={0.08} transparent opacity={0.22} clearcoat={1} depthWrite={false} />
      </mesh>
    </group>
  );
};

/** Panah 3D yang "tumbuh" dari `from` ke `to` (progress 0–1) lalu berdenyut pelan. */
export const Arrow3D: React.FC<{ from: V3; to: V3; color?: string; width?: number; progress?: number }> = ({ from, to, color = ACCENT.heat, width = 0.18, progress = 1 }) => {
  const t = useT();
  const a = new THREE.Vector3(...from);
  const dir = new THREE.Vector3(...to).sub(a);
  const full = dir.length();
  const len = Math.max(0.001, full * Math.min(1, Math.max(0, progress)));
  const head = Math.min(width * 3, len * 0.45);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const pulse = 1 + 0.06 * Math.sin(t * 5);
  return (
    <group position={a} quaternion={q} scale={[pulse, 1, pulse]}>
      <mesh position={[0, (len - head) / 2, 0]}>
        <cylinderGeometry args={[width / 2, width / 2, len - head, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} toneMapped={false} />
      </mesh>
      <mesh position={[0, len - head / 2, 0]}>
        <coneGeometry args={[width * 1.3, head, 20]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} toneMapped={false} />
      </mesh>
    </group>
  );
};

/** Gelombang cincin yang menyebar (sinyal, suara, getaran, "perhatikan ini"). */
export const SignalWaves: React.FC<{ position?: V3; color?: string; maxRadius?: number; count?: number; period?: number; facing?: 'up' | 'camera'; on?: number }> = ({
  position = [0, 0, 0],
  color = ACCENT.electric,
  maxRadius = 2,
  count = 3,
  period = 1.6,
  facing = 'camera',
  on = 1,
}) => {
  const t = useT();
  return (
    <group position={position} rotation={facing === 'up' ? [-Math.PI / 2, 0, 0] : [0, 0, 0]}>
      {Array.from({ length: count }, (_, i) => {
        const k = (((t / period + i / count) % 1) + 1) % 1;
        const r = 0.1 + k * maxRadius;
        return (
          <mesh key={i}>
            <ringGeometry args={[r, r + maxRadius * 0.04, 64]} />
            <meshBasicMaterial color={color} transparent opacity={(1 - k) * 0.9 * on} toneMapped={false} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};

/** Percikan listrik: garis zig-zag berkedip acak (deterministik per frame). */
export const Sparks: React.FC<{ position?: V3; size?: number; color?: string; count?: number; intensity?: number }> = ({
  position = [0, 0, 0],
  size = 1,
  color = ACCENT.electricSoft,
  count = 6,
  intensity = 1,
}) => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2); // ganti bentuk tiap 2 frame
  const geos = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const pts: THREE.Vector3[] = [new THREE.Vector3()];
        const ang = rand(seed * 31 + i) * Math.PI * 2;
        const elev = (rand(seed * 17 + i) - 0.5) * 1.6;
        const dir = new THREE.Vector3(Math.cos(ang), elev, Math.sin(ang)).normalize();
        for (let s = 1; s <= 5; s++) {
          const j = new THREE.Vector3(rand(seed + i * 7 + s) - 0.5, rand(seed + i * 11 + s) - 0.5, rand(seed + i * 13 + s) - 0.5).multiplyScalar(size * 0.25);
          pts.push(dir.clone().multiplyScalar((s / 5) * size).add(j));
        }
        return new THREE.BufferGeometry().setFromPoints(pts);
      }),
    [seed, count, size],
  );
  if (intensity <= 0.01) return null;
  return (
    <group position={position}>
      {geos.map((g, i) => (
        <primitive
          key={i}
          object={new THREE.Line(g, new THREE.LineBasicMaterial({ color, toneMapped: false, transparent: true, opacity: intensity * (0.5 + 0.5 * rand(seed + i)) }))}
        />
      ))}
      <Glow position={[0, 0, 0]} color={color} size={size * 2.2} opacity={0.8 * intensity} />
    </group>
  );
};

/** Tetesan air jatuh berulang (keran, kondensasi, hujan lokal). */
export const Drops: React.FC<{ origin?: V3; fall?: number; count?: number; spread?: number; color?: string; size?: number; period?: number }> = ({
  origin = [0, 3, 0],
  fall = 3,
  count = 8,
  spread = 0.3,
  color = ACCENT.water,
  size = 0.07,
  period = 0.9,
}) => {
  const t = useT();
  return (
    <group position={origin}>
      {Array.from({ length: count }, (_, i) => {
        const k = (((t / period + rand(i)) % 1) + 1) % 1;
        const y = -k * k * fall;
        return (
          <mesh key={i} position={[(rand(i + 3) - 0.5) * spread, y, (rand(i + 9) - 0.5) * spread]} scale={[1, 1.6 + k, 1]}>
            <sphereGeometry args={[size, 12, 12]} />
            <meshPhysicalMaterial color={color} roughness={0.05} transmission={0} clearcoat={1} transparent opacity={0.9 * (1 - k * 0.3)} />
          </mesh>
        );
      })}
    </group>
  );
};

/** Gelombang panas: garis bergelombang oranye naik dan memudar. */
export const HeatWaves: React.FC<{ position?: V3; width?: number; rise?: number; count?: number; color?: string; intensity?: number }> = ({
  position = [0, 0, 0],
  width = 1.5,
  rise = 1.6,
  count = 4,
  color = ACCENT.heat,
  intensity = 1,
}) => {
  const t = useT();
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, i) => {
        const k = (((t * 0.6 + i / count) % 1) + 1) % 1;
        const pts = Array.from({ length: 40 }, (_, s) => {
          const x = (s / 39 - 0.5) * width;
          return new THREE.Vector3(x, Math.sin(x * 6 + t * 4 + i) * 0.06, 0);
        });
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity: Math.sin(k * Math.PI) * intensity, toneMapped: false }),
        );
        return <primitive key={i} object={line} position={[0, k * rise, 0]} />;
      })}
    </group>
  );
};

/** Highlight bercahaya: cincin di lantai + glow, untuk menunjuk komponen yang sedang dibahas. */
export const Highlight: React.FC<{ position?: V3; radius?: number; color?: string; on?: number }> = ({ position = [0, 0, 0], radius = 1, color = ACCENT.ok, on = 1 }) => {
  const t = useT();
  const s = 1 + 0.08 * Math.sin(t * 4);
  if (on <= 0.01) return null;
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[s, s, s]} position={[0, 0.02, 0]}>
        <ringGeometry args={[radius * 0.86, radius, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.9 * on} toneMapped={false} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <Glow position={[0, 0.05, 0]} color={color} size={radius * 3} opacity={0.35 * on} />
    </group>
  );
};

/** Gir berputar (mekanisme). teeth & speed bisa diatur; dua gir bersinggungan: speed berlawanan tanda. */
export const Gear: React.FC<{ radius?: number; teeth?: number; thickness?: number; speed?: number; color?: string; position?: V3; rotation?: V3 }> = ({
  radius = 1,
  teeth = 14,
  thickness = 0.3,
  speed = 0.5,
  color = HOUSE.chrome,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}) => {
  const t = useT();
  const geo = useMemo(() => {
    const shape = new THREE.Shape();
    const inner = radius * 0.82;
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = (i / (teeth * 2)) * Math.PI * 2;
      const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? radius : inner;
      if (i === 0) shape.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
      shape.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      shape.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, radius * 0.22, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    g.translate(0, 0, -thickness / 2);
    return g;
  }, [radius, teeth, thickness]);
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={geo} rotation={[0, 0, t * speed * Math.PI * 2]}>
        <meshPhysicalMaterial color={color} metalness={0.55} roughness={0.3} clearcoat={0.6} />
      </mesh>
    </group>
  );
};
