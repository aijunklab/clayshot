# 눈 배경: 카메라·물체 위치는 그대로, 하늘·땅·윗면만 겨울로. 원본 .blend는 저장하지 않는다
import bpy, os, sys
argv = sys.argv[sys.argv.index('--') + 1:]
out, pct, samples = argv[0], int(argv[1]), int(argv[2])
s = bpy.context.scene
w = s.world.node_tree; N = w.nodes; L = w.links
env = next(n for n in N if n.type == 'TEX_ENVIRONMENT'); bgn = next(n for n in N if n.type == 'BACKGROUND')
hs = N.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = 0.15; hs.inputs['Value'].default_value = 1.12
L.new(env.outputs['Color'], hs.inputs['Color']); L.new(hs.outputs['Color'], bgn.inputs['Color'])
# 흐린 겨울 하늘: 하늘색을 회백색 쪽으로 섞는다
mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.inputs['Factor'].default_value = 0.3
mix.inputs['B'].default_value = (0.82, 0.85, 0.9, 1)
L.new(hs.outputs['Color'], mix.inputs['A']); L.new(mix.outputs['Result'], bgn.inputs['Color'])
print('ENV', env.image and env.image.filepath, env.image and env.image.has_data)

def snow_bsdf(nt):
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    p.inputs['Base Color'].default_value = (0.86, 0.9, 0.97, 1); p.inputs['Roughness'].default_value = 0.55
    try: p.inputs['Subsurface Weight'].default_value = 0.15
    except KeyError: pass
    # 눈 표면의 잔물결
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 12
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.25
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], p.inputs['Normal'])
    return p

def cover(mat, top_only, amount, base=0.0):
    nt = mat.node_tree; o = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    orig = o.inputs['Surface'].links[0].from_socket
    sn = snow_bsdf(nt)
    ms = nt.nodes.new('ShaderNodeMixShader')
    # 덮이는 정도: 윗면(법선이 위)일수록, 얼룩 무늬로 군데군데
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.35; mr.inputs['From Max'].default_value = 0.6; mr.inputs['To Min'].default_value = base
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value'])
    fac = mr.outputs['Result']
    if top_only:
        g = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Normal'], sep.inputs['Vector'])
        up = nt.nodes.new('ShaderNodeMapRange'); up.inputs['From Min'].default_value = 0.6; up.inputs['From Max'].default_value = 0.85
        nt.links.new(sep.outputs['Z'], up.inputs['Value'])
        m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; nt.links.new(up.outputs['Result'], m2.inputs[0]); nt.links.new(fac, m2.inputs[1]); fac = m2.outputs['Value']
    m3 = nt.nodes.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; m3.use_clamp = True; m3.inputs[1].default_value = amount
    nt.links.new(fac, m3.inputs[0])
    nt.links.new(m3.outputs['Value'], ms.inputs['Fac']); nt.links.new(orig, ms.inputs[1]); nt.links.new(sn.outputs['BSDF'], ms.inputs[2])
    nt.links.new(ms.outputs['Shader'], o.inputs['Surface'])

for o in s.objects:
    if o.hide_render or o.type != 'MESH': continue
    for m in o.data.materials:
        if not m or not m.use_nodes: continue
        if o.name == 'Lawn': cover(m, False, 1.0, 0.8)
        elif o.name.startswith(('TrapHouse', 'Pad')): cover(m, True, 1.8)
bpy.data.objects['GrassBlades'].hide_render = True
for o in s.objects:
    if o.name.startswith(('WsPole', 'Sock')): o.hide_render = True   # 원래 배경엔 없는 풍향기: 바람 깃발은 코드가 그린다   # 풀잎은 눈에 묻힌다
s.view_settings.exposure = -0.4; s.view_settings.look = next((l for l in ['AgX - Medium High Contrast', 'Medium High Contrast'] if l in [i.identifier for i in s.view_settings.bl_rna.properties['look'].enum_items_static]), s.view_settings.look) if False else s.view_settings.look
try: s.view_settings.look = 'AgX - Medium High Contrast'
except TypeError: pass
s.render.resolution_percentage = pct; s.cycles.samples = samples
s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 88
s.render.filepath = out
bpy.ops.render.render(write_still=True)
print('DONE', out)
