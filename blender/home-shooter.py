# 첫 화면 캐릭터: 뒤 오른쪽에서 본, 총(또는 휴대폰)으로 클레이를 겨누는 모습. 리그 원본(hero-rig.blend)은 저장하지 않는다
# blender -b ../1브랜딩/hero-rig.blend --python blender/home-shooter.py -- <출력.webp|png> <해상도%> <샘플> <gun|phone>
import bpy, sys, os
from math import radians, sin, cos
from mathutils import Vector, Matrix
out, pct, samples, prop = (sys.argv[sys.argv.index('--') + 1:] + ['gun'])[:4]
PHONE = prop == 'phone'
here = os.path.dirname(os.path.abspath(__file__))
s = bpy.context.scene
ns = {}; exec(bpy.data.texts['hero_pose.py'].as_string(), ns); pose = ns['pose']
arm = bpy.data.objects['HeroRig']
EL = 20                                    # 총구를 드는 각도
AIM = Vector((0, -cos(radians(EL)), sin(radians(EL))))
# 왼발이 앞으로 나가는 사격 자세: 몸은 오른쪽으로 틀고 얼굴은 총을 따라간다
BODY = {'hips': (0, 0, -26), 'spine': (-3, 0, -14), 'head': (-10, 9, 40)}
if PHONE: BODY = {'hips': (0, 0, -14), 'spine': (-2, 0, -8), 'head': (-12, 0, 20)}
LEGS = {'thigh.L': (0.26, -0.42, -1), 'shin.L': (0.10, -0.10, -1), 'thigh.R': (-0.30, 0.30, -1), 'shin.R': (-0.05, 0.22, -1)}
pose(aims=LEGS, turns=BODY, ground=False)
P = {n: arm.pose.bones[n] for n in ('upper_arm.L', 'forearm.L', 'upper_arm.R', 'forearm.R')}
shR, shL = P['upper_arm.R'].head.copy(), P['upper_arm.L'].head.copy()
BUTT = shR + Vector((-0.035, -0.03, 0.055))
def reach(side, target, pole):             # 두 마디 팔: 손목이 target에 오게 팔꿈치 방향을 구한다
    a, b = P[f'upper_arm.{side}'], P[f'forearm.{side}']
    l1, l2 = a.length, b.length; sh = a.head.copy(); d = target - sh; r = min(d.length, (l1 + l2) * 0.995); u = d.normalized()
    k = (l1 * l1 - l2 * l2 + r * r) / (2 * r); h = max(l1 * l1 - k * k, 0) ** 0.5
    pole = (pole - u * pole.dot(u)).normalized(); el = sh + u * k + pole * h
    print('REACH', side, round(d.length, 3), 'max', round(l1 + l2, 3))
    return {f'upper_arm.{side}': el - sh, f'forearm.{side}': (sh + u * r) - el, f'hand.{side}': AIM + Vector((0, 0, 0.4))}
DOWN = Vector((0, 0, -0.055))
aims = {**LEGS, **reach('R', BUTT + AIM * 0.20 + DOWN + Vector((0, 0.03, 0)), Vector((-1, 0.2, -0.35))), **reach('L', BUTT + AIM * 0.40 + DOWN + Vector((0.02, 0.03, -0.01)), Vector((0.5, -0.1, -1)))}
if PHONE:   # 리모컨처럼 눕혀 두 손으로: 오른손은 아래쪽 끝, 왼손은 앞쪽을 받친다
    HOLD = (shR + shL) / 2 + Vector((-0.05, -0.40, 0.09))
    aims = {**LEGS, **reach('R', HOLD - AIM * 0.09 + Vector((-0.045, 0.03, -0.03)), Vector((-0.6, 0.2, -1))), **reach('L', HOLD - AIM * 0.03 + Vector((0.07, 0.03, -0.045)), Vector((0.6, 0.1, -1)))}
pose(aims=aims, turns=BODY, ground=True)

gx = AIM.cross(Vector((0, 0, 1))).normalized(); gz = gx.cross(AIM)   # 물건의 위가 위를 보게
def mat(name, col, emit=0, rough=0.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Emission Color'].default_value = (*col, 1); p.inputs['Emission Strength'].default_value = emit
    return m
def phone(root):
    def slab(w, l, h, z, m, bev, y=0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, y, z)); o = bpy.context.object; o.scale = (w, l, h); bpy.ops.object.transform_apply(location=False, scale=True)
        # 모서리는 위에서 본 네 귀만 둥글게
        b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 6; b.limit_method = 'ANGLE'; o.data.materials.append(m); o.parent = root
    slab(0.145, 0.32, 0.04, 0, mat('case', (0.012, 0.012, 0.014)), 0.018)
    slab(0.122, 0.292, 0.004, 0.02, mat('screen', (0.1, 0.36, 0.72), 0.55), 0.0018)
    for rad, h, col in ((0.046, 0.003, (1, 1, 1)), (0.036, 0.004, (1.0, 0.2, 0.02))):
        bpy.ops.mesh.primitive_cylinder_add(radius=rad, depth=h, vertices=48, location=(0, 0.06, 0.0235)); o = bpy.context.object; o.data.materials.append(mat('dot', col, 0.6)); o.parent = root

# 폰 화면에 쓴 그 총을 손에: 크기는 인형에 맞춰 줄이고 조금 굵게
if PHONE:
    root = bpy.data.objects.new('PhoneRoot', None); s.collection.objects.link(root); phone(root)
    root.matrix_world = Matrix.Translation(arm.matrix_world @ HOLD) @ Matrix((gx, AIM, gz)).transposed().to_4x4() @ Matrix.Rotation(radians(24), 4, 'Y')   # 화면이 보이게 살짝 기울인다
else:
    src = open(os.path.join(here, 'phone-gun.py'), encoding='utf8').read().split('def lights():')[0]
    src = '\n'.join(l for l in src.split('\n') if not l.startswith(('outdir', 'bpy.ops.wm', 's = bpy', 's.render')))
    g = {'s': s}; before = set(s.objects); exec(src, g); g['gun'](0, 2)
    root = bpy.data.objects.new('GunRoot', None); s.collection.objects.link(root)
    for o in set(s.objects) - before - {root}: o.parent = root
    K = 0.0082
    root.matrix_world = Matrix.Translation(arm.matrix_world @ BUTT) @ Matrix((gx, AIM, gz)).transposed().to_4x4() @ Matrix.Diagonal((K * 1.45, K, K * 1.3, 1)) @ Matrix.Translation((0, 42, 3.5))

for n in ('HeroGround', 'SitBlock', 'Key', 'Fill', 'Rim'):
    if n in bpy.data.objects: bpy.data.objects[n].hide_render = True
TH = radians(74)                           # 바로 뒤에서 오른쪽으로 돌아온 만큼: 뒤통수와 오른쪽 얼굴이 같이 보인다
back = Vector((-sin(TH), cos(TH), 0)); right = Vector((-cos(TH), -sin(TH), 0)); C = Vector((0, 0, 0.72)) + right * 0.2
def aim_at(o, t): o.rotation_euler = (Vector(t) - o.location).to_track_quat('-Z', 'Y').to_euler()
for off, e, size, col in ((back * 1.8 - right * 1.6 + Vector((0, 0, 3.2)), 95, 1.6, (1, .95, .88)), (back * 2.6 + right * 2.0 + Vector((0, 0, 1.0)), 45, 2.5, (.92, .95, 1)), (-back * 2.2 + right * 1.0 + Vector((0, 0, 2.6)), 80, 1.5, (1, .97, .92))):
    d = bpy.data.lights.new('L', 'AREA'); d.energy = e; d.size = size; d.color = col
    o = bpy.data.objects.new('L', d); s.collection.objects.link(o); o.location = off; aim_at(o, C)
cd = bpy.data.cameras.new('HomeCam'); cd.lens = 85; cam = bpy.data.objects.new('HomeCam', cd); s.collection.objects.link(cam)
cam.location = C + back * 4.6 + Vector((0, 0, 0.75)); aim_at(cam, C); s.camera = cam
s.render.film_transparent = True; s.render.resolution_x = 1100; s.render.resolution_y = 1100; s.render.resolution_percentage = int(pct)
s.render.engine = 'CYCLES'; s.cycles.samples = int(samples); s.cycles.use_denoising = True
s.render.image_settings.file_format = 'WEBP' if out.endswith('webp') else 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.quality = 88
s.render.filepath = out; bpy.ops.render.render(write_still=True); print('DONE')
