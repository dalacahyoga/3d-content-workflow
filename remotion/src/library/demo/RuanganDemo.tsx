// Etalase latar dalam ruangan (components/Ruangan.tsx) untuk halaman Aset → Latar & tempat (remotion/showcase.json).
// Satu ruang per klip, bapak berdiri sebagai pembanding skala, kamera geser pelan.
//   <Cinematic latar="ruangan" ruangan={{ ruang: 'dapur' }} hdri={HDRI['dapur']}>
import { Cinematic } from '../../components/Cinematic';
import type { Ruang } from '../../components/Ruangan';
import { CameraMove } from '../camera';
import { HDRI } from '../hdri';
import { usePreloadMaterials } from '../materials';

export type RuanganDemoProps = { durationSec: number; ruang?: Ruang };

export const RuanganDemo: React.FC<RuanganDemoProps> = ({ ruang = 'kamar' }) => {
  return (
    <Cinematic latar="ruangan" ruangan={{ ruang }} hdri={HDRI[ruang]}>
      <CameraMove gerak="geser" target={[0, 11, -4]} jarak={75} sudut={16} elevasi={6} fov={38} />
    </Cinematic>
  );
};
