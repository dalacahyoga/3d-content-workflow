// Etalase material library + kit cutaway.
//   section="material" : semua preset materials.tsx berjajar (kotak membulat), kamera bergeser pelan
//   section="cutaway"  : keran pencampur dibelah — kanal panas/dingin, bola katup, gelembung, kawat pemanas menyala
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cinematic } from '../../components/Cinematic';
import { CameraRig, RoundedBox } from '../../components/parts';
import { CameraMove, Gerak } from '../camera';
import { Bubbles, Cutaway, FluidMat, GlowWire, HollowPipe } from '../cutaway';
import { HDRI, HdriName } from '../hdri';
import { MAT_NAMES, Mat, usePreloadMaterials } from '../materials';

type V3 = [number, number, number];
export type MaterialDemoProps = {
  durationSec: number;
  section?: 'material' | 'cutaway';
  /** HDRI pencahayaan (library/hdri.ts) untuk membandingkan pantulan material */
  hdri?: HdriName;
  /** preset gerak kamera untuk section cutaway (library/camera.tsx) */
  gerak?: Gerak;
};

const COLS = 4;

const MaterialGrid: React.FC<{ t: number }> = ({ t }) => (
  <>
    <CameraRig pos={[interpolate(t, [0, 6], [-0.6, 0.6]), 1.2, 19]} target={[0, 0, 0]} fov={34} frame={t} />
    {MAT_NAMES.map((name, i) => {
      const row = Math.floor(i / COLS);
      const col = i % COLS;
      const rows = Math.ceil(MAT_NAMES.length / COLS);
      const p: V3 = [(col - (COLS - 1) / 2) * 1.6, ((rows - 1) / 2 - row) * 1.75, 0];
      return (
        <group key={name} position={p} rotation={[0.35, -0.6 + t * 0.12, 0]}>
          <RoundedBox size={[1.05, 1.05, 1.05]} radius={0.16}>
            <Mat name={name} />
          </RoundedBox>
        </group>
      );
    })}
  </>
);

/** Keran pencampur dibelah: badan kuningan, kanal panas (kiri) & dingin (kanan) bertemu di bola katup. */
const MixerCutaway: React.FC<{ t: number; gerak: Gerak }> = ({ t, gerak }) => {
  const mix = interpolate(t, [1, 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const open = interpolate(t, [0, 1.2], [0.9, 0], { extrapolateRight: 'clamp' }); // bidang potong bergerak masuk
  const heat = interpolate(t, [0.5, 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <>
      <CameraMove gerak={gerak} target={[0, -0.4, 0]} jarak={8} sudut={18} elevasi={9} fov={34} />
      {/* Aturan cutaway: badan berongga, isi mengisi rongga, tidak ada benda pejal yang saling tembus. */}
      <Cutaway normal={[0, 0, -1]} offset={open}>
        {/* rumah katup (tegak) + pipa masuk panas/dingin + pipa keluar */}
        <HollowPipe rOuter={0.85} rInner={0.6} length={2} position={[0, 0.3, 0]}>
          <Mat name="kuningan" />
        </HollowPipe>
        {([-1, 1] as const).map((s) => (
          <group key={s}>
            {/* pipa berhenti di permukaan luar rumah katup (x = ±0.85): menembus dinding = bercak di bidang potong.
                Sambungan berlubang sungguhan perlu dimodelkan di Blender (boolean). */}
            <HollowPipe rOuter={0.5} rInner={0.36} length={1.6} position={[s * 1.65, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <Mat name="kuningan" />
            </HollowPipe>
            <mesh position={[s * 1.65, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.355, 0.355, 1.6, 48]} />
              <FluidMat suhu={s < 0 ? 1 : 0} />
            </mesh>
          </group>
        ))}
        <HollowPipe rOuter={0.45} rInner={0.32} length={1.5} position={[0, -1.45, 0]}>
          <Mat name="kuningan" />
        </HollowPipe>
        <mesh position={[0, -1.45, 0]}>
          <cylinderGeometry args={[0.315, 0.315, 1.5, 48]} />
          <FluidMat suhu={mix * 0.5 + 0.25} />
        </mesh>
        {/* bola katup + tuas */}
        <mesh>
          <sphereGeometry args={[0.58, 48, 32]} />
          <Mat name="krom" />
        </mesh>
        <mesh position={[0, 1.4, 0]} rotation={[0, 0, interpolate(mix, [0, 1], [0.45, -0.45])]}>
          <boxGeometry args={[0.2, 1.8, 0.28]} />
          <Mat name="krom" />
        </mesh>
      </Cutaway>
      <Bubbles position={[-1.65, 0, 0.05]} size={[1.5, 0.55, 0.05]} dir={[1, 0, 0]} speed={0.8} seed={1} />
      <Bubbles position={[1.65, 0, 0.05]} size={[1.5, 0.55, 0.05]} dir={[-1, 0, 0]} speed={0.8} seed={2} />
      <Bubbles position={[0, -1.45, 0.05]} size={[0.45, 1.4, 0.05]} dir={[0, -1, 0]} speed={0.6} seed={3} on={mix} />
      {/* elemen pemanas di bawah keran */}
      <GlowWire points={[[-1.8, -2.6, -0.6], [-1.2, -3, -0.6], [-0.6, -2.6, -0.6], [0, -3, -0.6], [0.6, -2.6, -0.6], [1.2, -3, -0.6], [1.8, -2.6, -0.6]]} radius={0.06} heat={heat} />
      <mesh position={[0, 0, -1.4]}>
        <planeGeometry args={[14, 14]} />
        <Mat name="tegel" repeat={3} />
      </mesh>
    </>
  );
};

export const MaterialDemo: React.FC<MaterialDemoProps> = ({ section = 'material', hdri = 'studio', gerak = 'orbitPelan' }) => {
  usePreloadMaterials(MAT_NAMES);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  return <Cinematic hdri={HDRI[hdri]}>{section === 'cutaway' ? <MixerCutaway t={t} gerak={gerak} /> : <MaterialGrid t={t} />}</Cinematic>;
};
