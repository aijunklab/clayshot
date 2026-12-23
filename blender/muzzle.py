# 첫 화면 총구 불꽃과 연기: blender -b --factory-startup --python blender/muzzle.py -- <출력 폴더> <너비px> <샘플> <side|first|dust> [프레임,프레임]
# side: 첫 화면 캐릭터 옆모습. first: 큰 화면, 총 든 사람이 앞으로 쏠 때(총구가 그림 가운데, 아래에서 34%)
# dust: 클레이가 깨질 때 사방으로 퍼지는 주황 가루 구름(가운데에서 시작)
# 총구는 그림의 왼쪽에서 14%, 아래에서 34% 자리. 총열은 오른쪽 위 20도를 향한다
import bpy, sys
from math import sin, cos
out, W, samples, view, only = (sys.argv[sys.argv.index('--') + 1:] + [''])[:5]
N = 20
OSL = '''
float blob(point p, point c, float r, float n) { return smoothstep(0.0, 0.55, 1.0 - length(p - c) / r - n); }
shader muzzle(float T = 0, vector Ax = vector(1, 0, 0), vector Side = vector(0, 0, 1), float Thin = 0, float Dust = 0, output float Density = 0, output float Glow = 0, output color Fire = 0, output color Tint = 0) {
  vector ax = Ax;
  point p = P;
  vector w1 = noise("uperlin", p * 1.7 - vector(T * 1.2, 0, T * 1.6), T * 2) - 0.5;
  float n = noise("uperlin", p * 4.5 - vector(T * 2, 0, T * 3), T * 3) * 0.6 + noise("uperlin", p * 10, T * 4) * 0.3 + noise("uperlin", p * 21, T * 4) * 0.12;
  point q = p + w1 * (0.25 + 0.6 * T);
  /* 연기: 앞으로 밀려 나가다 멈추고 부풀며 떠오른다 */
  float go = 1 - exp(-7 * T), grow = 1 - exp(-4.5 * T), s = 0;
  for (int i = 0; i < 9; i++) {
    float f = i / 8.0;
    vector j = (vector) cellnoise(i + 3) - 0.5;
    point c = ax * (0.12 + (1.75 - 0.75 * Thin) * f * go) + j * (0.5 + 0.4 * Thin) * go * (0.3 + f) + vector(0, 0, (0.35 + 0.35 * (1 - f)) * T * T * 1.6);
    if (Dust > 0) { float g = i * 2.4, e = sqrt(f) * (0.8 + 0.25 * cellnoise(i + 40)); c = vector(cos(g) * 1.05 * e, j[1], sin(g) * 0.8 * e) * go + vector(0, 0, -0.25 * T * T); }
    s += blob(q, c, 0.2 + (0.46 + 0.3 * f) * grow, n * (0.3 + 0.75 * T + 0.22 * Thin));
  }
  float smoke = min(s, 1.0) * (9 - 5.5 * Thin) * pow(max(1 - T, 0), 1.5) * smoothstep(0.0, 0.07, T);
  /* 불길: 뾰족한 혀 하나와 짧은 곁불 둘. 첫 네 장에만 */
  float k = T / 0.05, life = 1 - smoothstep(1.4, 4.2, k), L = 1.0 + 0.95 * smoothstep(0.0, 1.2, k), fire = 0;
  for (int i = 0; i < 3; i++) {
    float b = (i == 1 ? 0.5 : (i == 2 ? -0.62 : 0)), l = i == 0 ? L : L * (i == 1 ? 0.4 : 0.33);
    vector d = Ax * cos(b) + Side * sin(b);
    vector u = p - point(0) + ((vector) noise("uperlin", p * 5 - ax * T * 40, T * 9) - 0.5) * 0.3 * min(1, length(p - point(0)) * 1.6);
    float x = dot(u, d) / l, r = length(u - d * dot(u, d));
    float R = (i == 0 ? 0.36 : 0.24) * pow(max(x, 0), 0.45) * pow(max(1 - x, 0), 0.75) * 1.9;
    if (x > 0 && x < 1) fire = max(fire, smoothstep(0.0, 0.5, 1 - r / max(R, 1e-3) - (n - 0.45) * (0.9 + 0.5 * k)) * (1 - 0.45 * x));
  }
  fire = max(fire, smoothstep(0, 0.6, 1 - length(p - point(0)) / 0.15)) * life;
  fire *= 1 - Dust;
  Density = smoke * (1 - fire) + fire * 9;
  Glow = 9 * fire * (0.8 + 2.2 * fire * fire);
  Fire = mix(color(1, 0.2, 0.01), color(1, 0.72, 0.3), smoothstep(0.35, 0.9, fire));
  Tint = mix(mix(color(0.95, 0.95, 0.96), color(0.97, 0.66, 0.42), Dust), color(0.05, 0.01, 0), min(1, fire * 3));
}
'''
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene; r = s.render
s.render.engine = 'CYCLES'; s.cycles.shading_system = True; s.cycles.samples = int(samples); s.cycles.use_denoising = True
if hasattr(s.cycles, 'volume_biased'): s.cycles.volume_biased = True   # 검은 점 잡티 방지
s.cycles.volume_bounces = 3; s.cycles.volume_step_rate = 0.5
r.film_transparent = True; r.resolution_x = int(W); r.resolution_y = int(W) * 3 // 4; r.resolution_percentage = 100
s.view_settings.view_transform = 'Standard'; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.86, 0.9, 1, 1); bg.inputs[1].default_value = 0.75
CX, CZ = (1.44 if view == 'side' else 0), (0 if view == 'dust' else 0.48)   # 너비 4, 높이 3
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 4; cam.location = (CX, -8, CZ); cam.rotation_euler = (1.5708, 0, 0)
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.collection.objects.link(sun); sun.data.energy = 4.5; sun.data.color = (1, 0.95, 0.87); sun.rotation_euler = (0.6, 0.55, 0)
bpy.ops.mesh.primitive_cube_add(size=1, location=(CX, 0, CZ)); box = bpy.context.object; box.scale = (3.96, 2.4 if view == 'side' else 5, 2.96)
m = bpy.data.materials.new('v'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
t = bpy.data.texts.new('muzzle.osl'); t.write(OSL)
o = nt.nodes.new('ShaderNodeOutputMaterial'); v = nt.nodes.new('ShaderNodeVolumePrincipled'); sc = nt.nodes.new('ShaderNodeScript'); sc.script = t
print('OUTPUTS', [x.name for x in sc.outputs])
v.inputs['Density Attribute'].default_value = ''; v.inputs['Anisotropy'].default_value = 0.2
nt.links.new(sc.outputs['Density'], v.inputs['Density']); nt.links.new(sc.outputs['Tint'], v.inputs['Color']); nt.links.new(sc.outputs['Glow'], v.inputs['Emission Strength']); nt.links.new(sc.outputs['Fire'], v.inputs['Emission Color'])
nt.links.new(v.outputs[0], o.inputs['Volume']); box.data.materials.append(m)
A = 0.349 if view == 'side' else 0.42   # 총열이 들린 각도
ax, side = ((cos(A), 0, sin(A)), (-sin(A), 0, cos(A))) if view == 'side' else ((0, cos(A), sin(A)), (1, 0, 0))
sc.inputs['Ax'].default_value = ax; sc.inputs['Side'].default_value = side
sc.inputs['Dust'].default_value = 1 if view == 'dust' else 0
sc.inputs['Thin'].default_value = 0 if view == 'side' else 1   # 큰 화면은 옅고 넓게: 겨누는 데 방해되지 않게
for i in ([int(x) for x in only.split(',')] if only else range(N)):
    sc.inputs['T'].default_value = (i + 0.35) / N
    r.filepath = f'{out}/f{i:02d}.png'; bpy.ops.render.render(write_still=True)
print('DONE')
