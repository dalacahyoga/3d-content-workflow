import { Config } from '@remotion/cli/config';

// Three.js butuh WebGL di Chrome headless; "angle" paling stabil di macOS.
Config.setChromiumOpenGlRenderer('angle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
// Adegan berat (ribuan objek instanced) butuh waktu memuat lebih lama saat beberapa tab render bersamaan.
Config.setDelayRenderTimeoutInMilliseconds(120000);

// Aset bersama (HDRI, model glTF/GLB) diambil dari folder assets/ di root project: staticFile('hdri/...').
Config.setPublicDir('../assets');
