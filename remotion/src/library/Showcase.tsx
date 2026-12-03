// Komposisi "Library": etalase bank aset per kategori, untuk cek keseragaman gaya & memilih aset.
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { Cinematic } from '../components/Cinematic';
import { CameraRig } from '../components/parts';
import { Asset, usePreloadAssets } from './Asset';
import { Arrow3D, Drops, FlowCable, FlowPipe, Gear, HeatWaves, Highlight, SignalWaves, Sparks, Stage, StandardLights } from './fx';
import { LIBRARY } from './manifest';
import { HOUSE } from './palette';

export const SECTIONS = ['people', 'buildings', 'road', 'vehicles', 'furniture', 'nature', 'industry', 'fx'] as const;
export type ShowcaseProps = { section: (typeof SECTIONS)[number]; durationSec: number; mannequin?: boolean };

const PEOPLE_ANIMS = ['idle', 'walk', 'emote-yes', 'pick-up', 'interact-right', 'sit', 'sprint'];

const FxGrid: React.FC = () => (
  <group>
    <group position={[-1.6, 0, -1.6]}>
      <FlowCable points={[[-0.6, 0.1, 0], [-0.2, 0.6, 0.2], [0.3, 0.2, -0.2], [0.6, 0.7, 0]]} radius={0.05} />
    </group>
    <group position={[0, 0, -1.6]}>
      <FlowPipe points={[[-0.6, 0.3, 0], [0, 0.3, 0], [0, 0.8, 0], [0.6, 0.8, 0]]} radius={0.12} />
    </group>
    <group position={[1.6, 0, -1.6]}>
      <Arrow3D from={[-0.5, 0.2, 0]} to={[0.5, 0.8, 0]} width={0.1} />
    </group>
    <group position={[-1.6, 0, 0]}>
      <SignalWaves position={[0, 0.5, 0]} maxRadius={0.6} />
    </group>
    <group position={[0, 0, 0]}>
      <Sparks position={[0, 0.5, 0]} size={0.5} />
    </group>
    <group position={[1.6, 0, 0]}>
      <Drops origin={[0, 1.1, 0]} fall={1} size={0.04} spread={0.2} />
    </group>
    <group position={[-1.6, 0, 1.6]}>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[1, 0.1, 0.6]} />
        <meshStandardMaterial color={HOUSE.dark} />
      </mesh>
      <HeatWaves position={[0, 0.15, 0]} width={0.9} rise={0.8} />
    </group>
    <group position={[0, 0, 1.6]}>
      <Highlight radius={0.5} />
    </group>
    <group position={[1.6, 0, 1.6]}>
      <Gear radius={0.35} position={[-0.2, 0.5, 0]} speed={0.4} />
      <Gear radius={0.25} teeth={10} position={[0.37, 0.5, 0]} speed={-0.56} />
    </group>
  </group>
);

export const Showcase: React.FC<ShowcaseProps> = ({ section, mannequin = false }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const items = section === 'fx' ? [] : LIBRARY.filter((a) => a.category === section);
  usePreloadAssets(items.map((a) => a.id));
  const n = section === 'fx' ? 9 : Math.max(1, items.length);
  const cols = 3;
  const rows = Math.ceil(n / cols);
  const gap = 1.6;
  const extent = Math.max(cols, rows) * gap;
  const k = frame / Math.max(1, durationInFrames - 1);
  const ang = -0.35 + k * 0.7; // orbit pelan
  // Muat grid di layar portrait 9:16 (fov vertikal 30°): lebar grid yang membatasi.
  const halfH = Math.atan(Math.tan((15 * Math.PI) / 180) * (9 / 16));
  const dist = Math.max(((cols * gap) / 2) * 1.35 / Math.tan(halfH), (rows * gap * 1.3) / (2 * Math.tan((15 * Math.PI) / 180)));
  const pos: [number, number, number] = [Math.sin(ang) * dist * 0.85, dist * 0.5, Math.cos(ang) * dist * 0.85];

  return (
    <Cinematic envIntensity={0.55}>
      <StandardLights scale={extent / 4} />
      <CameraRig pos={pos} target={[0, 0.2, 0]} fov={30} frame={frame / fps} />
      <Stage radius={extent * 0.95} />
      {section === 'fx' ? (
        <FxGrid />
      ) : (
        items.map((a, i) => {
          const c = i % cols;
          const r = Math.floor(i / cols);
          const x = (c - (cols - 1) / 2) * gap;
          const z = (r - (rows - 1) / 2) * gap;
          const anim = section === 'people' ? PEOPLE_ANIMS[i % PEOPLE_ANIMS.length] : undefined;
          return (
            <Asset
              key={a.id}
              id={a.id}
              size={section === 'people' ? 1.3 : 1.1}
              anim={anim && a.animations.includes(anim) ? anim : undefined}
              animOffset={i * 0.37}
              position={[x, 0, z]}
              rotation={[0, section === 'road' ? 0 : 0.35, 0]}
              tint={mannequin && section === 'people' ? HOUSE.shell : undefined}
            />
          );
        })
      )}
    </Cinematic>
  );
};
