# 폰 화면용 상하쌍대 총(뒤 위에서 내려다봄)과 탄, 방아쇠. 단위 1 = 1cm, +Y가 총구 쪽
# blender -b --factory-startup --python blender/phone-gun.py -- <출력 폴더> <해상도%> <샘플> <g각도-탄수(예 g52-2), shell, trigger, host(큰 화면 총열 assets/gun.png) 를 쉼표로>
import bpy, bmesh, sys
from math import radians, sin, cos, pi
from mathutils import Vector, Matrix
outdir, pct, samples, which = sys.argv[sys.argv.index('--') + 1:][:4]
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = int(samples); s.cycles.use_denoising = True
s.render.film_transparent = True; s.render.resolution_percentage = int(pct)
s.render.image_settings.file_format = 'WEBP'; s.render.image_settings.quality = 86; s.render.image_settings.color_mode = 'RGBA'

def mat(name, color, metal=0.0, rough=0.4, bump=None, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree
    p = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Metallic'].default_value = metal; p.inputs['Roughness'].default_value = rough
    tc = t.nodes.new('ShaderNodeTexCoord')
    if tex == 'wood':
        mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 0.1, 1.0); t.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.6; n.inputs['Detail'].default_value = 9; n.inputs['Distortion'].default_value = 1.6
        t.links.new(mp.outputs['Vector'], n.inputs['Vector'])
        r = t.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
        e[0].position = 0.34; e[0].color = (0.035, 0.012, 0.005, 1); e[1].position = 0.68; e[1].color = (0.3, 0.115, 0.036, 1)
        t.links.new(n.outputs[0], r.inputs['Fac']); t.links.new(r.outputs['Color'], p.inputs['Base Color'])
        p.inputs['Coat Weight'].default_value = 0.5; p.inputs['Coat Roughness'].default_value = 0.15
    if bump:
        scale, strength = bump
        n = t.nodes.new('ShaderNodeTexVoronoi') if tex == 'scroll' else t.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale; t.links.new(tc.outputs['Object'], n.inputs['Vector'])
        b = t.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = 0.05
        t.links.new(n.outputs[0], b.inputs['Height']); t.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m
BLUED = mat('blued', (0.028, 0.032, 0.042), 1, 0.24); NICKEL = mat('nickel', (0.5, 0.5, 0.52), 1, 0.27, (3.2, 0.35), 'scroll')
STEEL = mat('steel', (0.42, 0.43, 0.46), 1, 0.25); WOOD = mat('wood', (0.2, 0.08, 0.03), 0, 0.35, tex='wood')
BLACK = mat('black', (0.004, 0.004, 0.005), 0, 0.7); BRASS = mat('brass', (0.78, 0.5, 0.16), 1, 0.22)
RED = mat('hull', (0.62, 0.035, 0.02), 0, 0.32); WHITE = mat('bead', (0.95, 0.95, 0.9), 0, 0.3)

def finish(o, m, bevel=0.0, smooth=True):
    o.data.materials.append(m)
    if smooth:
        for f in o.data.polygons: f.use_smooth = True
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 5; b.limit_method = 'ANGLE'
        o.modifiers.new('w', 'WEIGHTED_NORMAL')
    return o
def cyl(r, y0, y1, z, m, x=0, verts=64, r2=None, bevel=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2 or r, depth=y1 - y0, location=(x, (y0 + y1) / 2, z), rotation=(-pi / 2, 0, 0))
    o = bpy.context.object
    for f in o.data.polygons: f.use_smooth = len(f.vertices) == 4
    o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; b.limit_method = 'ANGLE'
    return o
def box(x, y0, y1, z0, z1, m, bevel=0.1, cx=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object
    o.scale = (x, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(location=False, scale=True)
    return finish(o, m, bevel)
def loft(secs, m, n=48, power=2.4):   # (y, 중심 z, 반폭, 반높이) 단면을 잇는다
    bm = bmesh.new(); rings = []
    for y, z, w, h in secs:
        ring = []
        for i in range(n):
            a = 2 * pi * i / n; c, d = cos(a), sin(a)
            ring.append(bm.verts.new((w * abs(c) ** (2 / power) * (1 if c > 0 else -1), y, z + h * abs(d) ** (2 / power) * (1 if d > 0 else -1))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('loft'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('loft', me); s.collection.objects.link(o)
    finish(o, m); sub = o.modifiers.new('s', 'SUBSURF'); sub.levels = sub.render_levels = 2
    return o

HINGE = Vector((0, 3.2, -4.0)); LOW = -2.5
def gun(angle, loaded):
    opened = angle > 0
    # 움직이지 않는 쪽: 기관부, 레버, 안전장치, 개머리판
    box(4.5, -7.5, -0.05, -4.4, 0.95, NICKEL, 0.55)
    for x in (-2.0, 2.0): box(0.5, -0.6, 4.4, -4.6, -1.3, NICKEL, 0.2, x)
    box(1.15, -7.2, -1.6, 0.9, 1.22, STEEL, 0.14)
    lever = cyl(0.62, -0.1, 0.35, 0, STEEL, bevel=0.1); lever.rotation_euler = (0, 0, 0); lever.location = (0, -5.0, 1.32)
    arm = box(0.75, -8.6, -5.0, 1.24, 1.62, STEEL, 0.17)
    if opened:   # 레버는 열 때 옆으로 돌아간다
        arm.matrix_world = Matrix.Translation((0, -5.0, 0)) @ Matrix.Rotation(radians(min(32, angle)), 4, 'Z') @ Matrix.Translation((0, 5.0, 0)) @ arm.matrix_world
    loft([(-6.6, -1.7, 2.2, 2.6), (-8.2, -1.75, 2.12, 2.5), (-11, -2.1, 1.75, 2.15), (-15, -2.9, 1.72, 2.1), (-20, -3.3, 2.0, 2.7), (-28, -3.6, 2.3, 3.6), (-42, -4.4, 2.5, 5.2)], WOOD)
    box(1.0, -13.2, -7.4, 0.1, 0.52, STEEL, 0.2); box(0.62, -11.9, -10.5, 0.45, 0.82, BLUED, 0.12)
    # 꺾이는 쪽: 총열, 리브, 가늠쇠, 앞손잡이
    before = set(s.objects)
    box(3.5, 0.0, 6.0, LOW - 1.35, 1.12, BLUED, 0.35)
    cyl(1.22, 5.5, 70, 0, BLUED, r2=1.05); cyl(1.22, 5.5, 70, LOW, BLUED, r2=1.05)
    box(0.95, 0.2, 69.5, 1.42, 1.62, BLUED, 0.04)
    for i in range(33): box(0.5, 1.2 + i * 2.1, 2.0 + i * 2.1, 0.95, 1.46, BLUED, 0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.3, location=(0, 69, 1.85)); finish(bpy.context.object, WHITE)
    loft([(6.6, -2.7, 2.0, 1.7), (9, -2.8, 2.35, 2.1), (16, -2.8, 2.45, 2.2), (25, -2.8, 2.2, 2.0), (28, -2.7, 1.5, 1.5)], WOOD)
    for i, z in enumerate((LOW, 0) if opened else ()):
        cyl(1.12, -0.03, 0.2, z, STEEL, bevel=0.03); cyl(0.98, -0.05, 0.2, z, BLACK)
        if i < loaded: cyl(1.02, -0.17, 0.2, z, BRASS, bevel=0.06); cyl(0.33, -0.2, 0.1, z, STEEL, bevel=0.03); cyl(0.4, -0.18, 0.1, z, BLACK)
    if opened:
        R = Matrix.Translation(HINGE) @ Matrix.Rotation(radians(-angle), 4, 'X') @ Matrix.Translation(-HINGE)
        bpy.context.view_layer.update()
        for o in set(s.objects) - before: o.matrix_world = R @ o.matrix_world

def lights():
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs['Color'].default_value = (0.5, 0.56, 0.66, 1); b.inputs['Strength'].default_value = 0.35
    for loc, size, e, c in (((-28, -4, 34), 16, 26000, (1, 0.95, 0.88)), ((30, 22, 26), 12, 17000, (0.82, 0.9, 1)), ((0, -40, 30), 18, 9000, (1, 1, 1))):
        d = bpy.data.lights.new('a', 'AREA'); d.size = size; d.energy = e; d.color = c
        o = bpy.data.objects.new('a', d); s.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0, 2, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
def cam(loc, target, lens, w, h, ortho=None):
    d = bpy.data.cameras.new('c'); d.lens = lens; d.sensor_fit = 'HORIZONTAL'
    if ortho: d.type = 'ORTHO'; d.ortho_scale = ortho
    o = bpy.data.objects.new('c', d); s.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); s.camera = o
    s.render.resolution_x = w; s.render.resolution_y = h

for k in which.split(','):
    for o in list(s.objects): bpy.data.objects.remove(o)
    lights()
    if k[0] == 'g':
        gun(*map(int, k[1:].split('-'))); cam((0, -19, 33), (0, 0.5, 0), 112, 900, 1900)
    elif k == 'host':   # 큰 화면: 눈높이에서 총열 끝을 내려다본다. 가늠쇠가 (960, 777)에 와야 host.mjs의 총구 자리와 맞는다
        gun(0, 2); next(n for n in BLUED.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = 0.36   # 폰 총보다 무광: 번쩍이면 클레이보다 총에 눈이 간다
        for o in [o for o in s.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
        # 풀색이 비치면 잔디에 묻혀 투명해 보인다: 둘레는 어둡게 두고, 총열이 비추는 앞쪽에 조명을 세워 쇠의 반짝이는 줄을 만든다
        next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND').inputs['Strength'].default_value = 0.12
        for loc, w, h, e in (((-62, 185, 32), 26, 26, 6500), ((62, 185, 32), 18, 26, 2400), ((0, 182, 76), 70, 34, 4200), ((-10, 40, 60), 20, 20, 40000)):
            d = bpy.data.lights.new('a', 'AREA'); d.shape = 'RECTANGLE'; d.size = w; d.size_y = h; d.energy = e
            o = bpy.data.objects.new('a', d); s.collection.objects.link(o); o.location = loc
            o.rotation_euler = (Vector((0, 60, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam((0, 16, 21.85), (0, 100, 21.85), 24, 1920, 1080); s.camera.data.shift_y = -243 / 1920
        s.render.image_settings.file_format = 'PNG'
    elif k == 'shell':   # 위가 앞(플라스틱), 아래가 황동
        cyl(1.0, -1.6, 4.4, 0, RED, bevel=0.22); cyl(1.04, -2.6, -0.9, 0, BRASS, bevel=0.05); cyl(1.13, -2.75, -2.55, 0, BRASS, bevel=0.05)
        for i in range(24):   # 플라스틱 세로 골
            a = 2 * pi * i / 24; cyl(0.05, -0.8, 3.9, sin(a), RED, x=cos(a), verts=8)
        cam((0, 0.8, 40), (0, 0.8, 0), 50, 340, 960, 9)
    elif k == 'trigger':   # 정면에서 본 휘어진 방아쇠 날
        loft([(3.2, 0, 1.0, 0.5), (2.0, 0.1, 0.95, 0.5), (0, 0.0, 0.85, 0.45), (-2.0, 0.55, 0.8, 0.4), (-3.2, 1.35, 0.72, 0.35)], STEEL, power=3)
        for x in (-0.4, 0, 0.4):
            box(0.07, -2.0, 2.0, 0.42, 0.6, BLUED, 0.02, x)
        cam((0, 0, 40), (0, 0, 0), 50, 320, 900, 8)
    s.render.filepath = f'{outdir}/{k}.' + ('png' if k == 'host' else 'webp'); bpy.ops.render.render(write_still=True); print('DONE', k)
