// Contoh adegan dari bank aset: "Bagaimana listrik sampai ke rumah".
// Jalan + mobil melintas, rumah, tiang listrik dengan arus mengalir, orang berjalan. Skala: 1 unit ≈ 10 cm.
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Cinematic } from "../../components/Cinematic";
import type { Cakrawala, Latar } from "../../components/Sky";
import { CameraRig } from "../../components/parts";
import { Asset, usePreloadAssets } from "../Asset";
import { usePreloadMaterials } from "../materials";
import {
  FlowCable,
  Highlight,
  SignalWaves,
  Stage,
  StandardLights,
} from "../fx";
import { ACCENT } from "../palette";

type V3 = [number, number, number];
export type CityPowerProps = { durationSec: number; powerOnAt?: number; latar?: Latar; cakrawala?: Cakrawala };

const IDS = [
  "city-kit-roads/road-straight",
  "city-kit-roads/electricity-pole",
  "city-kit-suburban/building-type-a",
  "city-kit-suburban/building-type-c",
  "city-kit-suburban/tree-large",
  "car-kit/sedan",
  "car-kit/van",
];

// Kamera <Cinematic> punya far=100, jadi kota berskala nyata dikecilkan 0,04× (koordinat tetap ditulis dalam unit project).
const S = 0.04;
const POLE_H = 75; // tinggi tiang (7,5 m)
const POLES: V3[] = [
  [-150, 0, -45],
  [-30, 0, -45],
  [90, 0, -45],
];
const top = (p: V3, dz = 0): V3 => [p[0], POLE_H - 6, p[2] + dz];

export const CityPower: React.FC<CityPowerProps> = ({ powerOnAt = 1, latar = "studio", cakrawala = "kota" }) => {
  usePreloadAssets(IDS);
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const k = frame / Math.max(1, durationInFrames - 1);
  const power = interpolate(t, [powerOnAt, powerOnAt + 0.6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Kabel: tiang ke tiang (melengkung sedikit), lalu tiang terakhir ke rumah.
  const sag = (a: V3, b: V3): V3[] => [
    a,
    [(a[0] + b[0]) / 2, a[1] - 8, (a[2] + b[2]) / 2],
    b,
  ];
  const houseA: V3 = [-60, 0, -120];
  const houseC: V3 = [60, 0, -125];
  const cables: V3[][] = [
    sag(top(POLES[0]), top(POLES[1])),
    sag(top(POLES[1]), top(POLES[2])),
    [top(POLES[1]), [-45, 52, -80], [houseA[0] + 10, 48, houseA[2] + 30]],
    [top(POLES[2]), [75, 52, -85], [houseC[0] + 8, 48, houseC[2] + 32]],
  ];

  const camPos: V3 = [
    interpolate(k, [0, 1], [190, 90]) * S,
    interpolate(k, [0, 1], [200, 160]) * S,
    interpolate(k, [0, 1], [450, 390]) * S,
  ];

  return (
    <Cinematic envIntensity={latar === "studio" ? 0.55 : undefined} latar={latar} cakrawala={cakrawala} tanah="rumput">
      <StandardLights />
      <CameraRig
        pos={camPos}
        target={[-10 * S, 30 * S, -60 * S]}
        fov={30}
        frame={t}
      />
      <group scale={S}>
        {latar === "studio" && <Stage radius={260} />}

        {[-180, -120, -60, 0, 60, 120, 180].map((x) => (
          <Asset
            key={x}
            id="city-kit-roads/road-straight"
            size={60}
            position={[x, 0, 20]}
          />
        ))}
        <Asset
          id="city-kit-suburban/building-type-a"
          size={95}
          position={houseA}
          rotation={[0, 0.15, 0]}
        />
        <Asset
          id="city-kit-suburban/building-type-c"
          size={95}
          position={houseC}
          rotation={[0, -0.15, 0]}
        />
        <Asset
          id="city-kit-suburban/tree-large"
          size={70}
          position={[-150, 0, -110]}
        />
        <Asset
          id="city-kit-suburban/tree-large"
          size={55}
          position={[150, 0, -120]}
        />

        {POLES.map((p, i) => (
          <Asset
            key={i}
            id="city-kit-roads/electricity-pole"
            size={POLE_H}
            position={p}
          />
        ))}
        {cables.map((pts, i) => (
          <FlowCable
            key={i}
            points={pts}
            radius={0.9}
            speed={0.35}
            pulses={5}
            on={power}
            start={powerOnAt}
          />
        ))}
        <SignalWaves
          position={[houseA[0], 70, houseA[2]]}
          maxRadius={22}
          color={ACCENT.ok}
          on={power}
        />
        <SignalWaves
          position={[houseC[0], 70, houseC[2]]}
          maxRadius={22}
          color={ACCENT.ok}
          on={power}
        />
        <Highlight
          position={top(POLES[1])}
          radius={10}
          color={ACCENT.electric}
          on={power}
        />

        {/* Lalu lintas & pejalan kaki */}
        <Asset
          id="car-kit/sedan"
          size={45}
          position={[interpolate(t, [0, 6], [-220, 200]), 0, 32]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Asset
          id="car-kit/van"
          size={50}
          position={[interpolate(t, [0, 6], [210, -230]), 0, 8]}
          rotation={[0, -Math.PI / 2, 0]}
        />
      </group>
    </Cinematic>
  );
};
