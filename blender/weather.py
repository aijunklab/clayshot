# 해질녘·비·야간 배경: 카메라·물체는 그대로, 하늘·조명·땅만 바꾼다. 원본 .blend는 저장하지 않는다
# blender -b range.blend --python blender/weather.py -- <dusk|rain|night> <출력.jpg> <해상도%> <샘플>
import bpy, sys
from math import radians
from mathutils import Vector
kind, out, pct, samples = sys.argv[sys.argv.index('--') + 1:][:4]
s = bpy.context.scene
nt = s.world.node_tree; N = nt.nodes; L = nt.links
env = next(n for n in N if n.type == 'TEX_ENVIRONMENT'); bg = next(n for n in N if n.type == 'BACKGROUND')

# 높이별 색(수평선 → 하늘 꼭대기), HDR 채도, 밝기
SKY = {
    'dusk': ([(0.0, (1.0, 0.3, 0.06)), (0.08, (1.0, 0.36, 0.1)), (0.22, (0.75, 0.32, 0.3)), (0.4, (0.35, 0.27, 0.45)), (0.8, (0.14, 0.18, 0.4))], 0.15, 1.0),
    'rain': ([(0.0, (0.62, 0.66, 0.7)), (0.3, (0.42, 0.46, 0.5)), (0.8, (0.3, 0.33, 0.37))], 0.1, 0.8),
    'night': ([(0.0, (0.05, 0.075, 0.14)), (0.15, (0.022, 0.035, 0.08)), (0.6, (0.008, 0.013, 0.035))], 0.1, 1.0),
}[kind]
hs = N.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = SKY[1]; hs.inputs['Value'].default_value = SKY[2]
# 원래 해가 만드는 한낮 그림자를 지운다(밝기 상한)
cap = N.new('ShaderNodeVectorMath'); cap.operation = 'MINIMUM'; cap.inputs[1].default_value = (1.2, 1.2, 1.2)
L.new(env.outputs['Color'], cap.inputs[0]); L.new(cap.outputs['Vector'], hs.inputs['Color'])
tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sep.inputs['Vector'])
ramp = N.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
while len(e) > 1: e.remove(e[-1])
for i, (p, c) in enumerate(SKY[0]):
    el = e[0] if i == 0 else e.new(p)
    el.position = p; el.color = (*c, 1)
L.new(sep.outputs['Z'], ramp.inputs['Fac'])
mul = N.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
L.new(hs.outputs['Color'], mul.inputs[0]); L.new(ramp.outputs['Color'], mul.inputs[1]); L.new(mul.outputs['Vector'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = {'dusk': 2.3, 'rain': 2.3, 'night': 1.2}[kind]

def light(type_, loc, target, energy, color, **kw):
    d = bpy.data.lights.new('W', type_); d.energy = energy; d.color = color
    for k, v in kw.items(): setattr(d, k, v)
    o = bpy.data.objects.new('W', d); s.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

if kind == 'dusk':   # 오른쪽 낮은 해: 그림자가 왼쪽으로 길게
    light('SUN', (30, 2, 8), (0, 8, 0), 8.0, (1.0, 0.5, 0.2), angle=radians(1.5))
if kind == 'night':  # 사대 뒤 양쪽 조명탑
    for x in (-14, 14):
        light('SPOT', (x, -6, 13), (x * 0.15, 17, 0), 14000, (0.9, 0.95, 1.0), spot_size=radians(75), spot_blend=0.8, shadow_soft_size=0.4)

def wet(mat, dark, rough, puddles):
    t = mat.node_tree; p = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    b = p.inputs['Base Color']; m = t.nodes.new('ShaderNodeHueSaturation'); m.inputs['Value'].default_value = dark
    if b.is_linked: t.links.new(b.links[0].from_socket, m.inputs['Color'])
    else: m.inputs['Color'].default_value = b.default_value
    t.links.new(m.outputs['Color'], b)
    r = p.inputs['Roughness']
    for l in list(r.links): t.links.remove(l)
    r.default_value = rough
    if not puddles: return
    o = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); orig = o.inputs['Surface'].links[0].from_socket
    w = t.nodes.new('ShaderNodeBsdfPrincipled'); w.inputs['Base Color'].default_value = (0.03, 0.035, 0.03, 1); w.inputs['Roughness'].default_value = 0.04
    g = t.nodes.new('ShaderNodeNewGeometry'); z = t.nodes.new('ShaderNodeTexNoise'); z.inputs['Scale'].default_value = puddles
    t.links.new(g.outputs['Position'], z.inputs['Vector'])
    mr = t.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.64; mr.inputs['From Max'].default_value = 0.72; mr.inputs['To Max'].default_value = 0.7
    t.links.new(z.outputs['Fac'], mr.inputs['Value'])
    ms = t.nodes.new('ShaderNodeMixShader'); t.links.new(mr.outputs['Result'], ms.inputs['Fac'])
    t.links.new(orig, ms.inputs[1]); t.links.new(w.outputs['BSDF'], ms.inputs[2]); t.links.new(ms.outputs['Shader'], o.inputs['Surface'])

if kind == 'rain':
    for m in bpy.data.materials:
        if m.name == 'Lawn': wet(m, 0.75, 0.4, 0.9)
        elif m.name == 'Blades': wet(m, 0.75, 0.3, 0)
        elif m.name.startswith('concrete'): wet(m, 0.75, 0.2, 0)
for o in s.objects:
    if o.name.startswith(('WsPole', 'Sock')): o.hide_render = True   # 바람 깃발은 코드가 그린다
# 그래픽카드가 되면 쓰고, 안 되면 CPU
prefs = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
    try: prefs.compute_device_type = t
    except TypeError: continue
    prefs.get_devices()
    gpu = [d for d in prefs.devices if d.type == t]
    if gpu:
        for d in prefs.devices: d.use = d.type == t
        s.cycles.device = 'GPU'; print('GPU', t, [d.name for d in gpu]); break
s.render.resolution_percentage = int(pct); s.cycles.samples = int(samples)
s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 88
s.render.filepath = out
bpy.ops.render.render(write_still=True)
print('DONE', out)
