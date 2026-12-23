# 깨진 클레이 조각: blender -b --factory-startup --python blender/shards.py -- <출력.webp> <조각정보.json> <칸 px> <샘플>
# 속이 빈 접시를 8조각으로 깨고, 조각마다 한 바퀴 구르는 모습을 24칸에 렌더한다. 0번 칸은 첫 화면 클레이와 같은 각도라 붙여 놓으면 온전한 클레이가 된다
import bpy, bmesh, sys, json
from math import sin, cos, pi, radians
from mathutils import Matrix, Vector
import random
out, info, TILE, samples = sys.argv[sys.argv.index('--') + 1:][:4]; TILE = int(TILE)
random.seed(7); STEPS = 24
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene

def mat(name, col, rough, bump, scale):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Roughness'].default_value = rough
    no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 8
    co = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(co.outputs['Object'], no.inputs['Vector'])
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = 0.05
    nt.links.new(no.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    mx = nt.nodes.new('ShaderNodeValToRGB'); mx.color_ramp.elements[0].position = 0.35; mx.color_ramp.elements[1].position = 0.7
    mx.color_ramp.elements[0].color = (*[c * 0.72 for c in col], 1); mx.color_ramp.elements[1].color = (*col, 1)
    nt.links.new(no.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[0], p.inputs['Base Color'])
    return m
MATS = [mat('paint', (1.0, 0.24, 0.035), 0.42, 0.06, 30), mat('pitch', (0.055, 0.042, 0.036), 0.6, 0.35, 14), mat('break', (0.11, 0.075, 0.055), 0.8, 1.0, 9)]

# 접시 단면 (반지름, 높이): 바깥 계단 → 테두리 → 안쪽
top = [(0, .36), (.27, .36), (.31, .40), (.43, .40), (.49, .36), (.52, .30), (.66, .29), (.73, .25), (.77, .16), (.90, .12), (.985, .04), (1.0, -.04), (.985, -.09)]
under = [(.90, -.09), (.87, -.03), (.74, .02), (.66, .14), (.46, .19), (.40, .25), (0, .25)]
SEG = 96
def dish():
    bm = bmesh.new(); prof = top + under; rings = []
    for r, z in prof: rings.append([bm.verts.new((0, 0, z))] if r == 0 else [bm.verts.new((r * cos(2 * pi * i / SEG), r * sin(2 * pi * i / SEG), z)) for i in range(SEG)])
    for k in range(len(prof) - 1):
        a, b = rings[k], rings[k + 1]
        for i in range(SEG):
            j = (i + 1) % SEG
            vs = [a[0], b[i], b[j]] if len(a) == 1 else [a[i], b[0], a[j]] if len(b) == 1 else [a[i], b[i], b[j], a[j]]
            f = bm.faces.new(vs); f.smooth = True; f.material_index = 0 if k < len(top) - 1 else 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

seeds = [Vector((.10, .06, .15)), Vector((-.22, -.30, .15))]
for i in range(6):
    a = 2 * pi * (i + random.uniform(-.22, .22)) / 6; seeds.append(Vector((cos(a), sin(a), 0)) * random.uniform(.62, .78) + Vector((0, 0, random.uniform(-.1, .3))))
HERO = Matrix.Rotation(radians(-12), 4, 'Y') @ Matrix.Rotation(radians(48), 4, 'X')   # 첫 화면 클레이를 보는 각도 (카메라는 +Y를 본다)
shards = []
for i, c in enumerate(seeds):
    bm = dish()
    for j, d in enumerate(seeds):
        if i == j: continue
        n = (d - c).normalized()
        cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(c + d) / 2, plane_no=n, clear_outer=True)['geom_cut']
        ed = [e for e in cut if isinstance(e, bmesh.types.BMEdge)]
        if ed:
            fs = bmesh.ops.triangle_fill(bm, edges=ed, use_beauty=True, normal=n)['geom']
            for f in fs:
                if isinstance(f, bmesh.types.BMFace): f.material_index = 2; f.smooth = False
    if not bm.verts: print('EMPTY', i); continue
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lo = [min(v.co[k] for v in bm.verts) for k in range(3)]; hi = [max(v.co[k] for v in bm.verts) for k in range(3)]
    mid = Vector([(a + b) / 2 for a, b in zip(lo, hi)]); bmesh.ops.translate(bm, verts=bm.verts, vec=-mid)
    R = max(v.co.length for v in bm.verts); me = bpy.data.meshes.new(f's{i}'); bm.to_mesh(me); bm.free()
    for m in MATS: me.materials.append(m)
    p = HERO @ mid; shards.append((me, R, p.x, -p.z, p.y))
shards.sort(key=lambda q: -q[4])   # 먼 조각부터 그리게

for k, (me, R, *_ ) in enumerate(shards):
    ax = Vector((random.uniform(-1, 1), random.uniform(-.5, .5), random.uniform(-1, 1))).normalized()
    for t in range(STEPS):
        o = bpy.data.objects.new('o', me); s.collection.objects.link(o); o.visible_shadow = False   # 옆 칸에 그림자가 지지 않게
        o.matrix_world = Matrix.Translation((t + .5, 0, -(k + .5))) @ Matrix.Rotation(2 * pi * t / STEPS, 4, ax) @ HERO @ Matrix.Scale(.49 / R, 4)
json.dump([[round(v, 4) for v in (R / .49, x, y)] for _, R, x, y, _ in shards], open(info, 'w'))   # [칸 너비, x, y] 단위는 클레이 반지름

n = len(shards); r = s.render; s.render.engine = 'CYCLES'; s.cycles.samples = int(samples); s.cycles.use_denoising = True
r.film_transparent = True; r.resolution_x = TILE * STEPS; r.resolution_y = TILE * n; r.resolution_percentage = 100
s.view_settings.view_transform = 'Standard'; r.image_settings.file_format = 'WEBP'; r.image_settings.color_mode = 'RGBA'; r.image_settings.quality = 88
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = STEPS; cam.location = (STEPS / 2, -8, -n / 2); cam.rotation_euler = (pi / 2, 0, 0)
def sun(e, col, rot): o = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.collection.objects.link(o); o.data.energy = e; o.data.color = col; o.rotation_euler = rot; o.data.angle = .3
sun(3.4, (1, .94, .85), (radians(48), 0, radians(38))); sun(1.0, (.75, .85, 1), (radians(70), 0, radians(-60)))
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.85, .9, 1, 1); bg.inputs[1].default_value = .65
r.filepath = out; bpy.ops.render.render(write_still=True); print('DONE', n)
