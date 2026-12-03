# Bengkel aset Blender: bake ambient occlusion ke model GLB/glTF (dijalankan headless lewat pipeline/scripts/bake.mjs).
#
#   blender -b --factory-startup -P pipeline/blender/bake_ao.py -- <masuk.glb> <keluar.glb> [opsi]
#
# Hasil: GLB yang sama + tekstur occlusion (glTF occlusionTexture, UV kedua "AO"). Three.js (GLTFLoader) memakainya
# otomatis sebagai aoMap → celah, sudut, dan bagian bawah benda gelap lembut seperti render Blender, tanpa biaya
# saat render Remotion. Material/warna asli tidak diubah (palet tetap bisa diatur di adegan).
#
# Opsi:
#   --res N         resolusi tekstur AO (default 1024)
#   --samples N     sampel Cycles (default 512)
#   --blur N        jumlah blur 3×3 pada tekstur AO untuk menghilangkan bintik (default 2, 0 = mati)
#   --distance F    jarak AO relatif terhadap ukuran model (default 0.25 = 25% dimensi terbesar)
#   --no-ground     jangan pakai lantai sementara (untuk benda yang tidak berdiri di lantai)
#   --smooth DEG    shade smooth by angle (mis. 40) untuk model faset yang terlalu kotak; default: biarkan
#   --bevel F       bevel tepi tajam (lebar relatif ukuran model, mis. 0.006) supaya tepi menangkap cahaya
#   --cpu           paksa CPU (default GPU Metal kalau ada)
#
# Batasan pilot: hanya mesh statis (tanpa armature/animasi). Semua mesh digabung jadi satu objek.
import math
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(argv) < 2:
        raise SystemExit('Pakai: -- <masuk.glb> <keluar.glb> [--res N] [--samples N] [--blur N] [--distance F] [--no-ground] [--smooth DEG] [--bevel F] [--cpu]')
    o = {'inp': argv[0], 'out': argv[1], 'res': 1024, 'samples': 512, 'blur': 2, 'distance': 0.25, 'ground': True, 'smooth': None, 'bevel': None, 'cpu': False}
    i = 2
    while i < len(argv):
        a = argv[i]
        if a == '--no-ground':
            o['ground'] = False
        elif a == '--cpu':
            o['cpu'] = True
        elif a in ('--res', '--samples', '--blur'):
            o[a[2:]] = int(argv[i + 1]); i += 1
        elif a in ('--distance', '--smooth', '--bevel'):
            o[a[2:]] = float(argv[i + 1]); i += 1
        else:
            raise SystemExit(f'Opsi tidak dikenal: {a}')
        i += 1
    return o


def log(msg):
    print(f'[bake] {msg}', flush=True)


def setup_cycles(opt):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = opt['samples']
    scene.cycles.use_denoising = False
    device = 'CPU'
    if not opt['cpu']:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            prefs.compute_device_type = 'METAL'
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            if any(d.type == 'METAL' for d in prefs.devices):
                device = 'GPU'
        except Exception as e:  # noqa: BLE001
            log(f'GPU Metal tidak tersedia ({e}), pakai CPU')
    scene.cycles.device = device
    log(f'Cycles {device}, {opt["samples"]} sampel')


def import_model(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        raise SystemExit('Tidak ada mesh di model')
    if any(o.type == 'ARMATURE' for o in bpy.context.scene.objects):
        raise SystemExit('Model beranimasi/armature belum didukung pilot bake')
    return meshes


def join_meshes(meshes):
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    # data mesh yang dipakai bersama (instance) harus dipisah dulu supaya bisa diberi UV unik
    bpy.ops.object.make_single_user(object=True, obdata=True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    return obj


def model_size(obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi, max(hi - lo)


def tidy(obj, opt, size):
    bpy.context.view_layer.objects.active = obj
    if opt['smooth'] is not None:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(opt['smooth']))
        log(f'shade smooth by angle {opt["smooth"]}°')
    if opt['bevel']:
        width = opt['bevel'] * size
        m = obj.modifiers.new('Bevel', 'BEVEL')
        m.width = width
        m.segments = 2
        m.limit_method = 'ANGLE'
        m.angle_limit = math.radians(40)
        m.harden_normals = True
        bpy.ops.object.modifier_apply(modifier=m.name)  # setelah ini `m` sudah tidak valid
        log(f'bevel {width:.4f}')


def make_ao_uv(obj):
    me = obj.data
    if 'AO' in me.uv_layers:
        me.uv_layers.remove(me.uv_layers['AO'])
    uv = me.uv_layers.new(name='AO')
    me.uv_layers.active = uv
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # UV asli (warna/tekstur) tetap jadi UV render; "AO" hanya untuk occlusion → TEXCOORD_1
    me.uv_layers[0].active_render = True
    return uv


def add_ground(lo, hi, size):
    bpy.ops.mesh.primitive_plane_add(size=size * 6, location=((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z - size * 0.001))
    g = bpy.context.active_object
    g.name = '_bake_ground'
    return g


def gltf_output_group():
    # Node group khusus yang dikenali exporter glTF Blender untuk occlusion.
    name = 'glTF Material Output'
    ng = bpy.data.node_groups.get(name)
    if ng:
        return ng
    ng = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    ng.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    ng.interface.new_socket('Thickness', in_out='INPUT', socket_type='NodeSocketFloat')
    return ng


def setup_materials(obj, img):
    """Setiap material: node gambar AO (target bake, UV 'AO') + sambungan ke glTF Material Output → Occlusion."""
    group = gltf_output_group()
    if not obj.data.materials:
        mat = bpy.data.materials.new('Material')
        mat.use_nodes = True
        obj.data.materials.append(mat)
    for mat in obj.data.materials:
        if mat is None:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        for n in [n for n in nt.nodes if n.name.startswith('_ao_')]:
            nt.nodes.remove(n)
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.name = '_ao_uv'; uvn.uv_map = 'AO'
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.name = '_ao_tex'; tex.image = img
        tex.location = (-600, -600); uvn.location = (-800, -600)
        nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])
        sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.name = '_ao_sep'; sep.location = (-350, -600)
        nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
        out = nt.nodes.new('ShaderNodeGroup'); out.name = '_ao_gltf'; out.node_tree = group; out.location = (-150, -600)
        nt.links.new(sep.outputs['Red'], out.inputs['Occlusion'])
        # node gambar AO harus aktif & terpilih supaya jadi target bake
        for n in nt.nodes:
            n.select = False
        tex.select = True
        nt.nodes.active = tex


def bake(obj, ground, opt, size):
    scene = bpy.context.scene
    scene.world = scene.world or bpy.data.worlds.new('World')
    scene.world.light_settings.distance = opt['distance'] * size
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    log(f'bake AO {opt["res"]}px, jarak {scene.world.light_settings.distance:.3f} (ukuran model {size:.3f}), lantai {"ya" if ground else "tidak"}')
    scene.render.bake.margin = 16
    bpy.ops.object.bake(type='AO', margin=16, use_clear=True)


def soften(img, passes):
    """Bake Cycles tanpa denoise → bintik halus. Blur 3×3 beberapa kali (margin pulau UV 16 px, jadi aman)."""
    if passes <= 0:
        return
    import numpy as np
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    a = px.reshape(h, w, 4)[:, :, 0].copy()
    for _ in range(passes):
        p = np.pad(a, 1, mode='edge')
        a = sum(p[1 + dy:h + 1 + dy, 1 + dx:w + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0
    out = px.reshape(h, w, 4)
    out[:, :, 0] = out[:, :, 1] = out[:, :, 2] = a
    img.pixels.foreach_set(out.ravel())
    img.update()
    log(f'blur AO {passes}×')


def main():
    opt = parse_args()
    setup_cycles(opt)
    obj = join_meshes(import_model(opt['inp']))
    lo, hi, size = model_size(obj)
    tidy(obj, opt, size)
    make_ao_uv(obj)
    img = bpy.data.images.new('ao', opt['res'], opt['res'], alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    setup_materials(obj, img)
    ground = add_ground(lo, hi, size) if opt['ground'] else None
    setup_cycles(opt)  # read_factory_settings di import_model mereset pengaturan render
    bake(obj, ground, opt, size)
    if ground:
        bpy.data.objects.remove(ground, do_unlink=True)
    soften(img, opt['blur'])
    img.pack()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=opt['out'], export_format='GLB', use_selection=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_apply=True)
    log(f'selesai → {opt["out"]}')


main()
