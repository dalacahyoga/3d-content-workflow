// Bayangan otomatis untuk latar langit/ruangan: setiap mesh padat memberi & menerima bayangan, tanpa perlu
// menandai satu per satu di tiap adegan (termasuk model glTF yang selesai dimuat belakangan).
// Dikecualikan: mesh dengan userData.noShadow, material tembus pandang (opacity < 0.95)/glow (MeshBasic, Shader, Points, Sprite).
// userData.receiveOnly = hanya menerima (lantai/tanah).
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';

export const noShadow = { noShadow: true } as const;

function apply(o: THREE.Object3D) {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return;
  if (o.userData.noShadow) {
    m.castShadow = m.receiveShadow = false;
    return;
  }
  const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
  const solid = mats.every((x) => x && (!x.transparent || x.opacity >= 0.95) && !(x as THREE.MeshBasicMaterial).isMeshBasicMaterial && !(x as THREE.ShaderMaterial).isShaderMaterial);
  m.receiveShadow = solid;
  m.castShadow = solid && !o.userData.receiveOnly;
}

/** Pasang di dalam ThreeCanvas. Dijalankan tepat sebelum setiap render (scene.onBeforeRender), jadi selalu mutakhir. */
export const AutoShadows: React.FC = () => {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      prev.apply(scene, args);
      scene.traverse(apply);
    };
    return () => {
      scene.onBeforeRender = prev;
    };
  }, [scene]);
  return null;
};
