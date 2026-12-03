// Pembungkus gaya visual channel: pencahayaan HDRI, tone mapping sinematik, vignette, dan LATAR tempat:
//   latar="studio"  (default) latar gelap untuk close-up benda/mekanisme/cutaway
//   latar="ruangan" dalam ruangan: lantai, dinding, jendela bercahaya, lampu hangat (atur lewat `ruangan`)
//   latar="siang" | "senja" | "malam" | "mendung"  luar ruangan: langit, awan, cakrawala, tanah, matahari
// Latar ruangan & langit otomatis memberi bayangan pada semua mesh padat (lihat shadows.ts).
// Semua adegan memakai ini supaya tampilannya seragam.
import { useThree } from '@react-three/fiber';
import { ThreeCanvas } from '@remotion/three';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { useHdriEnvironment } from './assets';
import { RUANG, Ruangan, RuanganProps } from './Ruangan';
import { PostFX, PostFXOptions } from './postfx';
import { AutoShadows } from './shadows';
import { Cakrawala, LATAR, Latar, LatarLuar, Sky, Tanah } from './Sky';

export const STUDIO_HDRI = 'hdri/brown_photostudio_02_1k.hdr';

const Environment: React.FC<{ file?: string; intensity: number }> = ({ file, intensity }) => {
  useHdriEnvironment(file, intensity);
  return null;
};

export type CinematicProps = {
  children: React.ReactNode;
  hdri?: string;
  envIntensity?: number;
  exposure?: number;
  /** 'studio' (gelap, default) | 'ruangan' | 'siang' | 'senja' | 'malam' | 'mendung'. */
  latar?: Latar;
  /** Latar langit: siluet kejauhan 'kota' | 'bukit' | 'hutan' | 'kosong'. */
  cakrawala?: Cakrawala;
  /** Latar langit: tanah 'rumput' | 'aspal' | 'pasir' | 'kosong' (kalau adegan punya lantai sendiri). */
  tanah?: Tanah;
  /** Latar langit: jarak kabut [mulai, habis]; default [40, 88]. */
  kabut?: [number, number];
  /** Skala cahaya matahari/langit atau lampu ruangan. */
  cahaya?: number;
  /** Setengah lebar area bayangan (unit). Default 22 (langit) / 14 (ruangan). */
  bayangan?: number;
  /** Latar ruangan: jenis & ukuran ({ ruang: 'kamar'|'dapur'|'kamar-mandi'|'ruang-tamu', dinding, sisi, meja, lebar, tinggi }). */
  ruangan?: Omit<RuanganProps, 'cahaya' | 'bayangan'>;
  /** Post-processing (AO, bloom, depth of field, grain); `false` = mati (render lama). Lihat postfx.tsx. */
  postfx?: PostFXOptions | false;
  /** Jarak pandang kamera (unit), default 100. Lebih besar untuk pemandangan luas; awan ikut dijauhkan. */
  jauh?: number;
  /** Latar langit: pengali besar awan (default 1). */
  awan?: number;
};

// Latar digambar DI DALAM scene (bukan CSS di belakang kanvas transparan) supaya post-processing benar.
const bgCache = new Map<string, THREE.Texture | THREE.Color>();
function sceneBackground(key: string): THREE.Texture | THREE.Color {
  let bg = bgCache.get(key);
  if (bg) return bg;
  if (key === 'studio') {
    const c = document.createElement('canvas');
    c.width = 540;
    c.height = 960;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(270, 403, 0, 270, 403, 620);
    grd.addColorStop(0, '#1f2836');
    grd.addColorStop(0.58, '#0b0e14');
    grd.addColorStop(1, '#040507');
    g.fillStyle = grd;
    g.fillRect(0, 0, 540, 960);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    bg = tex;
  } else {
    bg = new THREE.Color(key);
  }
  bgCache.set(key, bg);
  return bg;
}

const SceneBackground: React.FC<{ value: string }> = ({ value }) => {
  const scene = useThree((s) => s.scene);
  scene.background = sceneBackground(value);
  return null;
};

export const Cinematic: React.FC<CinematicProps> = ({
  children,
  hdri = STUDIO_HDRI,
  envIntensity,
  exposure,
  latar = 'studio',
  cakrawala,
  tanah,
  kabut,
  cahaya,
  bayangan,
  ruangan,
  postfx = {},
  jauh = 100,
  awan,
}) => {
  const { width, height } = useVideoConfig();
  const outdoor = latar !== 'studio' && latar !== 'ruangan';
  const indoor = latar === 'ruangan';
  const sky = outdoor ? LATAR[latar as LatarLuar] : null;
  const env = envIntensity ?? (sky ? sky.env : indoor ? 0.3 : 0.6);
  const exp = exposure ?? (sky ? sky.exposure : 1);
  const bg = sky ? sky.horizon : indoor ? RUANG[ruangan?.ruang ?? 'kamar'].wall : 'radial-gradient(ellipse at 50% 42%, #1f2836 0%, #0b0e14 58%, #040507 100%)';
  const lit = outdoor || indoor;
  const fx = postfx !== false;
  // Dengan post-processing, latar studio juga memberi bayangan (lampu kunci adegan otomatis jadi sumber bayangan).
  const shadows = lit || fx;
  return (
    <AbsoluteFill style={{ background: bg }}>
      <ThreeCanvas
        width={width}
        height={height}
        dpr={1}
        shadows={shadows ? 'percentage' : false}
        camera={{ fov: 30, near: 0.05, far: jauh, position: [0, 2, 8] }}
        gl={{ antialias: !fx, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: exp }}
      >
        <Environment file={hdri} intensity={env} />
        {shadows && <AutoShadows />}
        {fx && <SceneBackground value={sky ? sky.horizon : indoor ? RUANG[ruangan?.ruang ?? 'kamar'].wall : 'studio'} />}
        {fx && <PostFX {...postfx} width={width} height={height} studioShadow={!lit} />}
        {outdoor && <Sky latar={latar as LatarLuar} cakrawala={cakrawala} tanah={tanah} kabut={kabut} cahaya={cahaya} bayangan={bayangan} jauh={jauh} awan={awan} />}
        {indoor && <Ruangan {...ruangan} cahaya={cahaya} bayangan={bayangan} />}
        {children}
      </ThreeCanvas>
      {/* Vignette: tepi gelap, fokus ke tengah (lebih tipis untuk latar terang) */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) ${lit ? 62 : 52}%, rgba(0,0,0,${lit ? 0.28 : 0.6}) 100%)`,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
