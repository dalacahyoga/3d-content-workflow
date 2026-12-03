// Komposisi "AssetThumb": satu aset di panggung, kamera 3/4, untuk thumbnail halaman Aset di dashboard.
// Dirender massal oleh tools/previews.mjs. `id` = aset bank (palet rumah), `model` = glTF lain di assets/ (warna asli).
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Cinematic } from '../components/Cinematic';
import { Asset, usePreloadAssets } from './Asset';
import { Stage, StandardLights } from './fx';

export type AssetThumbProps = { id?: string; model?: string; anim?: string };

const SIZE = 2; // dimensi terbesar aset di thumbnail

/** Model glTF di luar bank (mis. Poly Haven), dinormalisasi ke ukuran SIZE dan berdiri di y=0. */
const RawModel: React.FC<{ file: string }> = ({ file }) => {
  const [gltf, setGltf] = useState<GLTF | null>(null);
  const [handle] = useState(() => delayRender(`Model ${file}`));
  useLayoutEffect(() => {
    new GLTFLoader().loadAsync(staticFile(file)).then(setGltf).catch((e) => {
      console.error(`Gagal memuat ${file}`, e);
      continueRender(handle);
    });
  }, [file, handle]);
  const group = useMemo(() => {
    if (!gltf) return null;
    const model = gltf.scene.clone();
    const s = new THREE.Vector3();
    new THREE.Box3().setFromObject(model).getSize(s);
    model.scale.setScalar(SIZE / Math.max(s.x, s.y, s.z));
    const box = new THREE.Box3().setFromObject(model);
    const c = new THREE.Vector3();
    box.getCenter(c);
    model.position.set(-c.x, -box.min.y, -c.z);
    const g = new THREE.Group();
    g.add(model);
    return g;
  }, [gltf]);
  const advance = useThree((st) => st.advance);
  useLayoutEffect(() => {
    if (!group) return;
    advance(performance.now());
    continueRender(handle);
  }, [group, handle, advance]);
  return group ? <primitive object={group} /> : null;
};

const DIR = new THREE.Vector3(2.9, 2.3, 3.9).normalize(); // sudut kamera 3/4 dari atas
const FOV = 30;

/** Kamera yang membingkai isi `target` (bola pembatas) setiap kali kanvas menggambar, jadi aset tinggi/datar sama-sama pas. */
const FitCamera: React.FC<{ target: React.RefObject<THREE.Group | null> }> = ({ target }) => {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  useFrame(() => {
    // Pose tulang (animasi) baru dihitung saat render; perbarui dulu supaya kotak pembatas karakter akurat.
    target.current?.updateMatrixWorld(true);
    target.current?.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.update());
    const box = target.current ? new THREE.Box3().setFromObject(target.current, true) : new THREE.Box3();
    const sphere = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.2) : box.getBoundingSphere(new THREE.Sphere());
    const dist = (sphere.radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.08;
    camera.fov = FOV;
    camera.position.copy(sphere.center).addScaledVector(DIR, dist);
    camera.lookAt(sphere.center);
    camera.updateProjectionMatrix();
  }, -1);
  return null;
};

export const AssetThumb: React.FC<AssetThumbProps> = ({ id, model, anim }) => {
  usePreloadAssets(id ? [id] : []);
  const ref = useRef<THREE.Group>(null);
  return (
    <Cinematic envIntensity={0.55}>
      <StandardLights scale={0.6} />
      <FitCamera target={ref} />
      <Stage radius={4} />
      <group ref={ref} rotation={[0, -0.35, 0]}>
        {id ? <Asset id={id} size={SIZE} anim={anim} /> : model ? <RawModel file={model} /> : null}
      </group>
    </Cinematic>
  );
};
