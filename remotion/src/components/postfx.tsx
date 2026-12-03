// Post-processing sinematik supaya gambar terasa 3D (volume & kedalaman), dipasang otomatis oleh <Cinematic>:
//   1. Depth of field (prop `dof`): latar depan/belakang kabur, fokus ke target kamera (CameraRig)
//   2. Bloom: hanya piksel yang hampir putih (glow/emissive toneMapped={false}) yang berpendar
//   3. Film grain sangat halus (deterministik per frame)
// Plus: lampu kunci (directional) di latar studio otomatis memberi bayangan yang mengikuti titik fokus kamera.
// Ambient occlusion layar (GTAO bawaan three & N8AO) sudah dicoba dan tidak menghasilkan AO yang benar di
// Chrome headless + ANGLE/Metal → AO diambil dari bake Blender pada aset (lihat pipeline/blender), bukan di sini.
//
// Tampilan dasar adegan TIDAK berubah: scene digambar persis seperti render lama (tone mapping per material,
// blending di ruang sRGB 8-bit), lalu efek ditambahkan di atasnya. Render diambil alih lewat useFrame
// prioritas 1; Remotion tetap memanggil advance() per frame, jadi hasil tetap deterministik.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { useCurrentFrame } from 'remotion';
import * as THREE from 'three';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export type PostFXOptions = {
  /** Kekuatan bloom (0 = mati). Default 0.2. */
  bloom?: number;
  /** Ambang terang bloom (0..1, hanya piksel di atasnya yang berpendar). Default 0.92. */
  bloomThreshold?: number;
  /** Depth of field: bukaan lensa, 0 = mati. Halus ≈ 1, makro ≈ 3. Fokus = target CameraRig. Default 0. */
  dof?: number;
  /** Film grain 0..1. Default 0.015. */
  grain?: number;
};

export const POSTFX_DEFAULT: Required<PostFXOptions> = { bloom: 0.2, bloomThreshold: 0.92, dof: 0, grain: 0.015 };

/** Titik fokus kamera (diisi CameraRig lewat camera.userData.focus). */
export function cameraFocus(camera: THREE.Camera): THREE.Vector3 {
  const f = camera.userData.focus as THREE.Vector3 | undefined;
  if (f) return f;
  return new THREE.Vector3(0, 0, -10).applyMatrix4(camera.matrixWorld);
}

// Pass terakhir: film grain. Buffer sudah berisi nilai sRGB final, jadi tidak ada konversi warna lagi.
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.015 }, seed: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float amount; uniform float seed; varying vec2 vUv;
    float h(vec2 p){ p = fract(p * vec2(443.897, 441.423) + seed); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c += (h(gl_FragCoord.xy) - 0.5) * amount * (1.0 - l * 0.7); // grain hampir hilang di highlight
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Lampu directional terkuat dari depan diberi bayangan; area bayangan mengikuti titik fokus kamera. */
function updateStudioShadow(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  let key: THREE.DirectionalLight | null = null;
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (!l.isDirectionalLight || !l.visible || l.userData.noShadow) return;
    const dir = (l.userData.origDir as THREE.Vector3 | undefined) ?? l.position.clone().sub(l.target.position);
    if (dir.y <= 0 || dir.z < -0.2 * dir.length()) return; // lampu rim dari belakang/bawah tidak dipakai
    if (!key || l.intensity > key.intensity) key = l;
  });
  if (!key) return;
  const l = key as THREE.DirectionalLight;
  if (!l.userData.origDir) l.userData.origDir = l.position.clone().sub(l.target.position).normalize();
  const focus = cameraFocus(camera);
  const half = Math.max(0.5, camera.position.distanceTo(focus) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.6);
  // Arah cahaya dipertahankan; posisinya digeser ke titik fokus supaya peta bayangan tajam di subjek.
  l.target.position.copy(focus);
  l.position.copy(focus).addScaledVector(l.userData.origDir as THREE.Vector3, half * 3);
  l.target.updateMatrixWorld();
  l.updateMatrixWorld();
  l.castShadow = true;
  const cam = l.shadow.camera;
  cam.left = cam.bottom = -half;
  cam.right = cam.top = half;
  cam.near = 0.01;
  cam.far = half * 6;
  cam.updateProjectionMatrix();
  if (l.shadow.mapSize.x !== 2048) {
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.map?.dispose();
    l.shadow.map = null;
  }
  l.shadow.bias = -0.0004;
  l.shadow.normalBias = half * 0.004;
  l.shadow.radius = 4;
}


export const PostFX: React.FC<PostFXOptions & { width: number; height: number; studioShadow?: boolean }> = ({ width, height, studioShadow, ...opts }) => {
  const o = { ...POSTFX_DEFAULT, ...opts };
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const frame = useCurrentFrame();

  const { composer, bokeh, bloom, final } = useMemo(() => {
    // Buffer 8-bit berisi nilai sRGB, sama dengan framebuffer layar lama: blending di ruang gamma dan terpotong di 1
    // pada setiap langkah (glow bertumpuk + partikel transparan tetap seperti dulu). internalFormat RGBA8 mencegah
    // three memakai SRGB8_ALPHA8 (encode ganda), karena shader sudah meng-encode sRGB. MSAA 4x pengganti antialias kanvas.
    const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', samples: 4 });
    const composer = new EffectComposer(gl, rt);
    composer.setPixelRatio(1);
    composer.setSize(width, height);
    // three hanya menerapkan tone mapping + encode sRGB per material saat menggambar ke layar ATAU ke render target
    // XR. Dengan flag ini scene digambar persis seperti render lama.
    for (const t of [composer.renderTarget1, composer.renderTarget2]) (t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    composer.addPass(new RenderPass(scene, camera));
    const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0, maxblur: 0.006 });
    composer.addPass(bokeh);
    const bloom = new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), 0.2, 0.5, 0.92);
    composer.addPass(bloom);
    const final = new ShaderPass(FinalShader);
    composer.addPass(final);
    return { composer, bokeh, bloom, final };
  }, [gl, scene, camera, width, height]);

  useEffect(() => () => composer.dispose(), [composer]);

  // Pengaturan per frame (props bisa berubah antar-shot dalam satu komposisi).
  bokeh.enabled = o.dof > 0;
  bloom.enabled = o.bloom > 0;
  bloom.strength = o.bloom;
  bloom.threshold = o.bloomThreshold;
  final.uniforms.amount.value = o.grain;
  final.uniforms.seed.value = (frame * 0.6180339) % 1;

  useFrame(() => {
    if (studioShadow) updateStudioShadow(scene, camera);
    if (bokeh.enabled) {
      const u = (bokeh as unknown as { uniforms: Record<string, THREE.IUniform> }).uniforms;
      const focus = camera.position.distanceTo(cameraFocus(camera));
      u.focus.value = focus;
      // Bukaan relatif terhadap jarak fokus → tidak bergantung skala adegan. Benda di 2× jarak fokus kabur
      // ±10 px × dof (radius efektif = 0,4 × maxblur × lebar layar). dof 1 = halus, 2 = close-up, 3 = makro.
      u.aperture.value = (o.dof * 0.02) / Math.max(0.01, focus);
      u.maxblur.value = o.dof * 0.025;
    }
    // Peta bayangan cukup dihitung sekali per frame (bukan di setiap pass yang menggambar ulang scene).
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    composer.render();
  }, 1);

  return null;
};
