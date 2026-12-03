// <Asset id="car-kit/sedan" /> — model dari bank aset (assets/library/kenney),
// diwarnai ulang ke palet rumah, dengan animasi yang dikunci ke frame Remotion (deterministik saat render).
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { stylize } from './palette';

type V3 = [number, number, number];
const cache = new Map<string, Promise<GLTF>>();

const fileOf = (id: string) => `library/kenney/${id}.glb`;
function loadAsset(id: string) {
  const file = fileOf(id);
  let p = cache.get(file);
  if (!p) {
    p = new GLTFLoader().loadAsync(staticFile(file));
    cache.set(file, p);
  }
  return p;
}

/**
 * WAJIB dipanggil di LUAR <Cinematic>/<ThreeCanvas> (mis. di awal komponen adegan) dengan semua id yang dipakai.
 * Komponen di dalam kanvas baru dirender setelah kanvas siap, sehingga delayRender milik <Asset> bisa terlambat
 * terdaftar dan Remotion memotret frame sebelum model termuat (frame kosong/hitam). Hook ini menahan render
 * sampai semua model termuat + 2 frame browser supaya <Asset> sempat ter-render.
 */
export function usePreloadAssets(ids: string[]) {
  const key = ids.join('|');
  const [handle] = useState(() => delayRender(`Preload ${ids.length} aset`));
  useEffect(() => {
    Promise.all(key.split('|').filter(Boolean).map(loadAsset))
      .catch((e) => console.error('Preload aset gagal', e))
      .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      .finally(() => continueRender(handle));
  }, [key, handle]);
}

/** Ukuran default (dimensi terbesar, unit project: 1 unit ≈ 10 cm) per paket. */
const DEFAULT_SIZE: Record<string, number> = {
  'car-kit': 45,
  'furniture-kit': 15,
  'city-kit-suburban': 90,
  'city-kit-commercial': 150,
  'city-kit-roads': 60,
  'nature-kit': 50,
  'factory-kit': 20,
};

export type AssetProps = {
  /** "<paket>/<nama>", lihat assets/library/manifest.json */
  id: string;
  /** dimensi terbesar dalam unit project; default per paket (orang 17 = 1,7 m) */
  size?: number;
  /** nama animasi (karakter): idle, walk, sprint, sit, pick-up, emote-yes, emote-no, interact-right, drive, … */
  anim?: string;
  /** kecepatan animasi (1 = normal) */
  animSpeed?: number;
  /** geser waktu animasi (detik), supaya banyak karakter tidak bergerak serempak */
  animOffset?: number;
  position?: V3;
  rotation?: V3;
  /** false = warna asli Kenney; default true (palet rumah) */
  styled?: boolean;
  /** paksa satu warna (mis. HOUSE.shell untuk siluet manekin seragam) */
  tint?: string;
};

export const Asset: React.FC<AssetProps> = ({ id, size, anim, animSpeed = 1, animOffset = 0, position = [0, 0, 0], rotation = [0, 0, 0], styled = true, tint }) => {
  const file = fileOf(id);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [gltf, setGltf] = useState<GLTF | null>(null);
  const [handle] = useState(() => delayRender(`Asset ${id}`));

  useLayoutEffect(() => {
    loadAsset(id).then(setGltf).catch((e) => {
      console.error(`Gagal memuat ${file}`, e);
      continueRender(handle);
    });
  }, [id, file, handle]);

  const built = useMemo(() => {
    if (!gltf) return null;
    const model = cloneSkinned(gltf.scene);
    if (styled || tint) stylize(model, tint);
    const s = new THREE.Vector3();
    new THREE.Box3().setFromObject(model).getSize(s);
    model.scale.setScalar((size ?? DEFAULT_SIZE[id.split('/')[0]] ?? 10) / Math.max(s.x, s.y, s.z));
    const box = new THREE.Box3().setFromObject(model);
    const c = new THREE.Vector3();
    box.getCenter(c);
    model.position.set(-c.x, -box.min.y, -c.z); // berdiri di y=0, terpusat
    const group = new THREE.Group();
    group.add(model);
    const clip = anim ? gltf.animations.find((a) => a.name === anim) : undefined;
    if (anim && !clip) console.warn(`Animasi "${anim}" tidak ada di ${id}. Tersedia: ${gltf.animations.map((a) => a.name).join(', ')}`);
    const mixer = clip ? new THREE.AnimationMixer(model) : null;
    if (mixer && clip) mixer.clipAction(clip).play();
    return { group, mixer };
  }, [gltf, styled, tint, size, id, anim]);

  // Animasi dikunci ke frame: setTime() menghitung pose absolut, jadi render paralel tetap konsisten.
  // Dipanggil saat render (bukan di effect) supaya pose sudah benar ketika <ThreeCanvas> menggambar frame ini.
  built?.mixer?.setTime((frame / fps) * animSpeed + animOffset);

  // Saat render, <ThreeCanvas> hanya menggambar ulang ketika nomor frame berubah (frameloop "never").
  // Model yang selesai dimuat belakangan harus memicu gambar ulang sendiri sebelum continueRender.
  const advance = useThree((s) => s.advance);
  useLayoutEffect(() => {
    if (!built) return;
    advance(performance.now());
    continueRender(handle);
  }, [built, handle, advance]);

  return built ? <primitive object={built.group} position={position} rotation={rotation} /> : null;
};
