// Pemuat aset dari folder assets/ (lihat remotion.config.ts → setPublicDir).
// Remotion harus menunggu aset selesai dimuat sebelum memotret frame, jadi pakai delayRender/continueRender.
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const hdriCache = new Map<string, Promise<THREE.DataTexture>>();
const gltfCache = new Map<string, Promise<THREE.Group>>();

/** Pasang HDRI sebagai pencahayaan lingkungan (pantulan realistis), bukan sebagai latar. */
export function useHdriEnvironment(file: string | undefined, intensity: number) {
  const scene = useThree((s) => s.scene);
  // Saat render, ThreeCanvas hanya menggambar ulang ketika nomor frame berubah. Setelah aset async siap,
  // gambar ulang manual (advance) sebelum continueRender, kalau tidak frame bisa tertangkap tanpa aset.
  const advance = useThree((s) => s.advance);
  const [handle] = useState(() => (file ? delayRender(`HDRI ${file}`) : null));
  useEffect(() => {
    if (!file || handle === null) return;
    let p = hdriCache.get(file);
    if (!p) {
      p = new HDRLoader().loadAsync(staticFile(file));
      hdriCache.set(file, p);
    }
    p.then((tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = tex;
      advance(performance.now());
      continueRender(handle);
    }).catch((e) => {
      console.error(e);
      continueRender(handle);
    });
  }, [file, handle, scene, advance]);
  useEffect(() => {
    scene.environmentIntensity = intensity;
  }, [scene, intensity]);
}

/** Muat model glTF/GLB. Mengembalikan null sampai selesai. */
export function useGltf(file: string) {
  const [obj, setObj] = useState<THREE.Group | null>(null);
  const advance = useThree((s) => s.advance);
  const [handle] = useState(() => delayRender(`GLTF ${file}`));
  useEffect(() => {
    let p = gltfCache.get(file);
    if (!p) {
      p = new GLTFLoader().loadAsync(staticFile(file)).then((g) => g.scene);
      gltfCache.set(file, p);
    }
    p.then(setObj).catch((e) => {
      console.error(e);
      continueRender(handle);
    });
  }, [file, handle]);
  useEffect(() => {
    if (!obj) return;
    advance(performance.now()); // gambar ulang setelah model masuk scene (lihat catatan di useHdriEnvironment)
    continueRender(handle);
  }, [obj, handle, advance]);
  return obj;
}
