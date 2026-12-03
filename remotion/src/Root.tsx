import { Composition } from 'remotion';
import { Showcase,ShowcaseProps } from './library/Showcase';
import { CityPower, CityPowerProps } from './library/demo/CityPower';
import { LatarDemo, LatarDemoProps } from './library/demo/LatarDemo';
import { RuanganDemo, RuanganDemoProps } from './library/demo/RuanganDemo';
import { MaterialDemo, MaterialDemoProps } from './library/demo/MaterialDemo';
import { AssetThumb, AssetThumbProps } from './library/AssetThumb';

const FPS = 30;

export const RemotionRoot: React.FC = () => (
  <>
    {/* Etalase bank aset (remotion/src/library). section: people, buildings, road, vehicles, furniture, nature, industry, fx. */}
    <Composition
      id="Library"
      component={Showcase}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={6 * FPS}
      defaultProps={{ section: 'people', durationSec: 6, mannequin: false } satisfies ShowcaseProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })}
    />
    {/* Contoh adegan dari bank aset: listrik dari tiang ke rumah (jalan, mobil, orang, arus mengalir). */}
    <Composition
      id="CityPower"
      component={CityPower}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={6 * FPS}
      defaultProps={{ durationSec: 6, powerOnAt: 1 } satisfies CityPowerProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })}
    />
    {/* Contoh latar dunia luar (langit + cakrawala): <Cinematic latar="siang|senja|malam|mendung" cakrawala="kota|bukit|hutan">. */}
    <Composition
      id="LatarDemo"
      component={LatarDemo}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={6 * FPS}
      defaultProps={{ durationSec: 6, latar: 'siang', cakrawala: 'kota' } satisfies LatarDemoProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })}
    />
    {/* Contoh latar dalam ruangan: <Cinematic latar="ruangan" ruangan={{ ruang: 'kamar|dapur|kamar-mandi|ruang-tamu' }}>. Etalase halaman Aset. */}
    <Composition
      id="RuanganDemo"
      component={RuanganDemo}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={4 * FPS}
      defaultProps={{ durationSec: 4, ruang: 'kamar' } satisfies RuanganDemoProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })}
    />
    {/* Etalase material library (library/materials.tsx) & kit cutaway (library/cutaway.tsx). section: material, cutaway. */}
    <Composition
      id="MaterialDemo"
      component={MaterialDemo}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={6 * FPS}
      defaultProps={{ durationSec: 6, section: 'material' } satisfies MaterialDemoProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.durationSec * FPS)) })}
    />
    {/* Thumbnail satu aset (dashboard → Aset). Dirender oleh library/tools/previews.mjs, bukan untuk video tayang. */}
    <Composition
      id="AssetThumb"
      component={AssetThumb}
      width={640}
      height={640}
      fps={FPS}
      durationInFrames={1}
      defaultProps={{} satisfies AssetThumbProps}
    />
  </>
);
