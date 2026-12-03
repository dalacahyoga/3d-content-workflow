// Contoh latar dunia luar: jalan perumahan yang memanjang ke cakrawala, dengan langit (Cinematic latar=...).
// Dipakai untuk membandingkan preset latar: siang / senja / malam / mendung × cakrawala kota / bukit / hutan.
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cinematic } from '../../components/Cinematic';
import { CameraRig } from '../../components/parts';
import type { Cakrawala, Latar } from '../../components/Sky';
import { Asset, usePreloadAssets } from '../Asset';
import { usePreloadMaterials } from '../materials';

type V3 = [number, number, number];
export type LatarDemoProps = { durationSec: number; latar?: Latar; cakrawala?: Cakrawala };

const HOUSES = ['city-kit-suburban/building-type-a', 'city-kit-suburban/building-type-c', 'city-kit-suburban/building-type-h', 'city-kit-suburban/building-type-m'];
const IDS = [...HOUSES, 'city-kit-roads/road-straight', 'city-kit-roads/light-curved', 'city-kit-suburban/tree-large', 'nature-kit/tree_oak', 'car-kit/sedan', 'car-kit/taxi'];

const S = 0.04; // skala kota (1 unit project ≈ 10 cm; kamera far=100)
const ROAD = 60;
const ZS = Array.from({ length: 30 }, (_, i) => 120 - i * ROAD); // jalan dari dekat kamera sampai ~1600 unit ke belakang

export const LatarDemo: React.FC<LatarDemoProps> = ({ latar = 'siang', cakrawala = 'kota' }) => {
  usePreloadAssets(IDS);
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const k = frame / Math.max(1, durationInFrames - 1);
  const cam: V3 = [interpolate(k, [0, 1], [1.6, 0.9]), interpolate(k, [0, 1], [1.5, 1.3]), interpolate(k, [0, 1], [7.5, 5.5])];

  return (
    <Cinematic latar={latar} cakrawala={cakrawala} tanah="rumput">
      <CameraRig pos={cam} target={[-0.2, 1.25, -20]} fov={34} frame={t} />
      <group scale={S}>
        {ZS.map((z) => (
          <Asset key={z} id="city-kit-roads/road-straight" size={ROAD} position={[0, 0, z]} rotation={[0, Math.PI / 2, 0]} />
        ))}
        {ZS.filter((_, i) => i % 2 === 0 && i < 24).map((z, i) => (
          <group key={z}>
            <Asset id={HOUSES[i % 4]} size={95} position={[-95, 0, z - 30]} rotation={[0, Math.PI / 2, 0]} />
            <Asset id={HOUSES[(i + 2) % 4]} size={95} position={[95, 0, z]} rotation={[0, -Math.PI / 2, 0]} />
            {i > 0 && <Asset id={i % 2 ? 'city-kit-suburban/tree-large' : 'nature-kit/tree_oak'} size={60 + (i % 3) * 8} position={[i % 2 ? -48 : 48, 0, z - 60]} />}
            {i % 2 === 0 && <Asset id="city-kit-roads/light-curved" size={55} position={[40, 0, z + 20]} rotation={[0, Math.PI, 0]} />}
          </group>
        ))}

        <Asset id="car-kit/taxi" size={45} position={[-14, 0, interpolate(t, [0, 6], [-900, 60])]} rotation={[0, 0, 0]} />
        <Asset id="car-kit/sedan" size={45} position={[14, 0, interpolate(t, [0, 6], [40, -700])]} rotation={[0, Math.PI, 0]} />
      </group>
    </Cinematic>
  );
};
