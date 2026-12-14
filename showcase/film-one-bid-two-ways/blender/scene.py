"""GeM-Ready film: the realistic desk shots, built entirely in code (no downloaded models or templates).

blender -b --factory-startup --python scene.py -- SHOT OUTDIR [still FRAME] [samples N] [pct P] [save FILE.blend]
SHOT: open | chai | disq | dism1 | dism2 | dism3 | morning
Scene frame F = film frame n + 1, so the laptop screen shows exactly the film frame being replaced.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SHOT, OUT = argv[0], argv[1]
OPT = dict(zip(argv[2::2], argv[3::2]))
HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "tex")
SCREEN = os.path.join(HERE, "screen")
R = math.radians

# Shots: first film frame n, last film frame n, impact frame n (stamp shots), look.
SHOTS = {
    "open":    dict(n0=0,    n1=95,   night=True),
    "chai":    dict(n0=417,  n1=453,  night=True),
    "disq":    dict(n0=1044, n1=1092, night=True,  hit=1053, ink="ink_disqualified"),
    "dism1":   dict(n0=2439, n1=2465, night=True,  hit=2446, ink="ink_dismissed", label="label_digitech"),
    "dism2":   dict(n0=2790, n1=2816, night=True,  hit=2797, ink="ink_dismissed", label="label_masjidmoth"),
    "dism3":   dict(n0=3082, n1=3109, night=True,  hit=3089, ink="ink_dismissed", label="label_trijal"),
    "morning": dict(n0=2118, n1=2165, night=False),
}
S = SHOTS[SHOT]
F0, F1 = S["n0"] + 1, S["n1"] + 1

# ---------------------------------------------------------------- scene and render
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "ONEAPI"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "ONEAPI"
sc.cycles.device = "GPU"
sc.cycles.samples = int(OPT.get("samples", 128))
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.02
sc.cycles.use_denoising = True
try:
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.denoising_use_gpu = True
except Exception:
    pass
sc.cycles.max_bounces = 10
sc.cycles.transmission_bounces = 12
sc.cycles.volume_bounces = 1
sc.cycles.caustics_reflective = False
sc.cycles.caustics_refractive = False
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
sc.render.resolution_percentage = int(OPT.get("pct", 100))
sc.render.fps = 30
sc.render.use_motion_blur = True
sc.render.motion_blur_shutter = 0.5
sc.render.film_transparent = False
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.view_settings.view_transform = "AgX"
for look in ("AgX - Medium High Contrast", "Medium High Contrast", "AgX - Base Contrast", "None"):
    try:
        sc.view_settings.look = look
        break
    except Exception:
        continue
sc.frame_start, sc.frame_end = F0, F1
bpy.context.preferences.edit.keyframe_new_interpolation_type = "BEZIER"


# ---------------------------------------------------------------- helpers
def link(ob):
    sc.collection.objects.link(ob)
    return ob


def from_bm(name, bm, mat=None, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = link(bpy.data.objects.new(name, me))
    if mat:
        me.materials.append(mat)
    return ob


def bevel(ob, w, seg=3):
    m = ob.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method = w, seg, "ANGLE"
    m.harden_normals = True
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def cube(name, sx, sy, sz, loc, mat=None, bev=0.0, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx; v.co.y *= sy; v.co.z *= sz
    ob = from_bm(name, bm, mat)
    ob.location, ob.rotation_euler = loc, rot
    if bev:
        bevel(ob, bev)
    return ob


def cone(name, r1, r2, h, loc, mat=None, seg=48, smooth=True, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
    ob = from_bm(name, bm, mat, smooth)
    ob.location, ob.rotation_euler = loc, rot
    return ob


def sphere(name, r, loc, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=r)
    ob = from_bm(name, bm, mat, True)
    ob.location = loc
    return ob


def plane(name, w, h, loc, mat=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5, calc_uvs=True)
    for v in bm.verts:
        v.co.x *= w; v.co.y *= h
    ob = from_bm(name, bm, mat)
    ob.location, ob.rotation_euler = loc, rot
    return ob


def principled(name, color, rough=0.5, metal=0.0, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k, v in kw.items():
        b.inputs[k].default_value = v
    return m


def nodes(m):
    return m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]


def image_mat(name, file, rough=0.6, alpha=False, value=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l, b = nodes(m)
    t = n.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX, file + ".png"))
    t.interpolation = "Cubic"
    l.new(t.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    if alpha:
        a = t.outputs["Alpha"]
        if value is not None:
            mul = n.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
            l.new(a, mul.inputs[0]); l.new(value.outputs[0], mul.inputs[1])
            a = mul.outputs[0]
        l.new(a, b.inputs["Alpha"])
    return m


def wood(name, dark, mid, light, scale=(1.5, 24, 1.5), coat=0.25):
    m = principled(name, mid, 0.32)
    n, l, b = nodes(m)
    tc = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    l.new(tc.outputs["Object"], mp.inputs["Vector"])
    wave = n.new("ShaderNodeTexWave"); wave.wave_type = "BANDS"; wave.bands_direction = "Y"
    wave.inputs["Scale"].default_value = 0.6; wave.inputs["Distortion"].default_value = 9
    wave.inputs["Detail"].default_value = 6; wave.inputs["Detail Scale"].default_value = 1.4
    noi = n.new("ShaderNodeTexNoise"); noi.inputs["Scale"].default_value = 6; noi.inputs["Detail"].default_value = 10
    l.new(mp.outputs["Vector"], wave.inputs["Vector"]); l.new(mp.outputs["Vector"], noi.inputs["Vector"])
    mix = n.new("ShaderNodeMath"); mix.operation = "MULTIPLY_ADD"
    l.new(wave.outputs["Fac"], mix.inputs[0]); mix.inputs[1].default_value = 0.7
    l.new(noi.outputs["Fac"], mix.inputs[2])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, (*dark, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.95, (*light, 1)
    e = ramp.color_ramp.elements.new(0.65); e.color = (*mid, 1)
    l.new(mix.outputs[0], ramp.inputs["Fac"]); l.new(ramp.outputs["Color"], b.inputs["Base Color"])
    rr = n.new("ShaderNodeMapRange"); rr.inputs[3].default_value = 0.42; rr.inputs[4].default_value = 0.26
    l.new(mix.outputs[0], rr.inputs[0]); l.new(rr.outputs[0], b.inputs["Roughness"])
    bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.08; bump.inputs["Distance"].default_value = 0.002
    l.new(mix.outputs[0], bump.inputs["Height"]); l.new(bump.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    return m


def noisy(m, strength=0.15, scale=60.0):
    """A little surface grain so nothing looks like perfect CG plastic."""
    n, l, b = nodes(m)
    noi = n.new("ShaderNodeTexNoise"); noi.inputs["Scale"].default_value = scale; noi.inputs["Detail"].default_value = 8
    bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = strength; bump.inputs["Distance"].default_value = 0.0005
    l.new(noi.outputs["Fac"], bump.inputs["Height"]); l.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def empty(name, loc):
    e = link(bpy.data.objects.new(name, None))
    e.location = loc
    return e


def key(ob, attr, frame, value):
    setattr(ob, attr, value)
    ob.keyframe_insert(attr, frame=frame)


# ---------------------------------------------------------------- materials
M_DESK = wood("desk", (0.06, 0.03, 0.016), (0.17, 0.09, 0.045), (0.30, 0.17, 0.085))
M_HANDLE = wood("stamp wood", (0.20, 0.10, 0.04), (0.38, 0.21, 0.09), (0.55, 0.33, 0.16), scale=(4, 40, 4), coat=0.5)
M_WALL = noisy(principled("wall", (0.50, 0.46, 0.40), 0.85), 0.25, 30)
M_ALU = noisy(principled("aluminium", (0.30, 0.31, 0.33), 0.32, 1.0), 0.02, 400)
M_BLACK = principled("bezel", (0.012, 0.012, 0.014), 0.25)
M_KEYS = principled("keys", (0.02, 0.02, 0.022), 0.55)
M_GLASS = principled("glass", (0.95, 0.97, 0.96), 0.02, **{"Transmission Weight": 1.0, "IOR": 1.47})
M_TEA = principled("tea", (0.86, 0.63, 0.42), 0.22, **{"Subsurface Weight": 0.85, "Subsurface Scale": 0.012,
                                                       "Subsurface Radius": (1.0, 0.55, 0.28)})
M_FOAM = principled("foam", (0.50, 0.33, 0.18), 0.45, **{"Subsurface Weight": 0.6, "Subsurface Scale": 0.002})
M_LAMP = principled("lamp paint", (0.035, 0.07, 0.055), 0.38, 0.4)
M_LAMPIN = principled("lamp inside", (0.9, 0.88, 0.82), 0.4)
M_BULB = principled("bulb", (1, 1, 1), 0.2, **{"Emission Color": (1.0, 0.75, 0.48, 1), "Emission Strength": 40.0})
M_MANILA = noisy(principled("manila", (0.74, 0.58, 0.32), 0.78), 0.2, 120)
M_TAPE = noisy(principled("red tape", (0.42, 0.04, 0.04), 0.6), 0.15, 200)
M_RUBBER = principled("rubber", (0.22, 0.03, 0.03), 0.7)
M_PEN = principled("pen", (0.02, 0.03, 0.10), 0.3, 0.2)
M_SLAT = principled("blind slat", (0.82, 0.80, 0.76), 0.6)
M_FRAME = principled("window frame", (0.75, 0.74, 0.70), 0.5)

# ---------------------------------------------------------------- the room
desk = cube("desk", 1.9, 1.05, 0.04, (0, 0.02, -0.02), M_DESK, 0.004)
WALL_Y = 0.78
hole = dict(x0=-0.30, x1=0.62, z0=0.22, z1=1.05)
cube("wall L", 1.2, 0.06, 2.2, (hole["x0"] - 0.6, WALL_Y, 0.6), M_WALL)
cube("wall R", 1.2, 0.06, 2.2, (hole["x1"] + 0.6, WALL_Y, 0.6), M_WALL)
cube("wall B", hole["x1"] - hole["x0"], 0.06, 1.0, ((hole["x0"] + hole["x1"]) / 2, WALL_Y, hole["z0"] - 0.5), M_WALL)
cube("wall T", hole["x1"] - hole["x0"], 0.06, 1.0, ((hole["x0"] + hole["x1"]) / 2, WALL_Y, hole["z1"] + 0.5), M_WALL)
wx, ww, wz, wh = (hole["x0"] + hole["x1"]) / 2, hole["x1"] - hole["x0"], (hole["z0"] + hole["z1"]) / 2, hole["z1"] - hole["z0"]
for nm, sx, sz, loc in (("frame b", ww, 0.03, (wx, WALL_Y - 0.035, hole["z0"])), ("frame t", ww, 0.03, (wx, WALL_Y - 0.035, hole["z1"])),
                        ("frame l", 0.03, wh, (hole["x0"], WALL_Y - 0.035, wz)), ("frame r", 0.03, wh, (hole["x1"], WALL_Y - 0.035, wz)),
                        ("frame m", 0.02, wh, (wx, WALL_Y - 0.035, wz))):
    cube(nm, sx, 0.04, sz, loc, M_FRAME, 0.003)
# Venetian blinds, half open: slats tilted so a low sun throws stripes onto the desk.
for i in range(int(wh / 0.032)):
    cube(f"slat {i}", ww - 0.04, 0.025, 0.0012, (wx, WALL_Y - 0.075, hole["z1"] - 0.03 - i * 0.032), M_SLAT, rot=(R(-38), 0, 0))
# Outside: the sky, and at night a few far-off city lights for bokeh.
sky_m = principled("sky", (0, 0, 0), 1.0)
sky = plane("sky", 6, 3, (wx, WALL_Y + 1.6, 0.6), sky_m, rot=(R(90), 0, 0))
sky.visible_shadow = False
sky_n, sky_l, sky_b = nodes(sky_m)
sky_b.inputs["Emission Color"].default_value = (0.010, 0.018, 0.045, 1) if S["night"] else (0.55, 0.72, 1.0, 1)
sky_b.inputs["Emission Strength"].default_value = 1.0 if S["night"] else 4.0
if S["night"]:
    import random
    rnd = random.Random(4)
    city = principled("city light", (0, 0, 0), 1, **{"Emission Color": (1.0, 0.7, 0.4, 1), "Emission Strength": 30.0})
    city2 = principled("city light cool", (0, 0, 0), 1, **{"Emission Color": (0.6, 0.8, 1.0, 1), "Emission Strength": 18.0})
    for i in range(26):
        s = sphere(f"city {i}", rnd.uniform(0.006, 0.014), (rnd.uniform(-1.4, 1.6), WALL_Y + rnd.uniform(0.9, 1.5), rnd.uniform(0.25, 0.75)),
                   city if rnd.random() < 0.7 else city2)
        s.visible_shadow = False

world = bpy.data.worlds.new("world"); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.006, 0.008, 0.016, 1) if S["night"] else (0.32, 0.40, 0.55, 1)
bg.inputs["Strength"].default_value = 0.6 if S["night"] else 0.5

# ---------------------------------------------------------------- the laptop
LX, LY = 0.03, 0.12
BASE_D, BASE_W, BASE_H = 0.215, 0.31, 0.014
cube("laptop base", BASE_W, BASE_D, BASE_H, (LX, LY, BASE_H / 2), M_ALU, 0.003)
plane("keyboard well", 0.285, 0.105, (LX, LY + 0.04, BASE_H + 0.0002), M_BLACK)
key_proto = cube("keys", 0.0152, 0.0152, 0.0016, (LX - 0.1305, LY + 0.0815, BASE_H + 0.0009), M_KEYS, 0.0008)
a1 = key_proto.modifiers.new("cols", "ARRAY"); a1.count = 14; a1.relative_offset_displace = (1.24, 0, 0)
a2 = key_proto.modifiers.new("rows", "ARRAY"); a2.count = 5; a2.relative_offset_displace = (0, -1.24, 0)
cube("space bar", 0.095, 0.0152, 0.0016, (LX, LY - 0.0065, BASE_H + 0.0009), M_KEYS, 0.0008)
plane("trackpad", 0.11, 0.068, (LX, LY - 0.058, BASE_H + 0.0003), principled("trackpad", (0.27, 0.28, 0.30), 0.22, 1.0))
HINGE = Vector((LX, LY + BASE_D / 2, BASE_H))
TILT = R(-18)
lid = empty("lid", HINGE); lid.rotation_euler = (TILT, 0, 0)
LID_H = 0.205
lid_shell = cube("lid shell", BASE_W, 0.006, LID_H, (0, 0.003, LID_H / 2), M_ALU, 0.003); lid_shell.parent = lid
bez = plane("bezel", BASE_W - 0.004, LID_H - 0.004, (0, -0.0002, LID_H / 2), M_BLACK, rot=(R(90), 0, 0)); bez.parent = lid
# The screen: the film frame of this exact moment, as light, under a thin glossy glass layer.
scr_m = bpy.data.materials.new("screen"); scr_m.use_nodes = True
sn, sl = scr_m.node_tree.nodes, scr_m.node_tree.links
for nd in list(sn):
    if nd.type != "OUTPUT_MATERIAL":
        sn.remove(nd)
st = sn.new("ShaderNodeTexImage")
first = os.path.join(SCREEN, f"f_{F0:05d}.jpg")
img = bpy.data.images.load(first); img.source = "SEQUENCE"
st.image = img
st.image_user.frame_start = 1; st.image_user.frame_offset = 0; st.image_user.frame_duration = 4000
st.image_user.use_auto_refresh = True
em = sn.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = float(OPT.get("screen", 1.2 if S["night"] else 2.6))
gl = sn.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = 0.04; gl.inputs["Color"].default_value = (0.05, 0.05, 0.05, 1)
add = sn.new("ShaderNodeAddShader")
sl.new(st.outputs["Color"], em.inputs["Color"]); sl.new(em.outputs[0], add.inputs[0]); sl.new(gl.outputs[0], add.inputs[1])
sl.new(add.outputs[0], sn["Material Output"].inputs["Surface"])
SCR_W, SCR_H, SCR_Z = 0.29, 0.29 * 9 / 16, 0.0185 + 0.29 * 9 / 32
screen = plane("screen", SCR_W, SCR_H, (0, -0.0004, SCR_Z), scr_m, rot=(R(90), 0, 0)); screen.parent = lid
bpy.context.view_layer.update()
SCREEN_C = screen.matrix_world.translation.copy()
SCREEN_N = (lid.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()

# ---------------------------------------------------------------- the chai glass (cutting chai: tapered, faceted)
GX, GY = -0.30, -0.10
glass = cone("chai glass", 0.0215, 0.0295, 0.086, (GX, GY, 0.043), M_GLASS, seg=12, smooth=False)
# A drinking glass is open at the top: drop the top cap.
_bm = bmesh.new(); _bm.from_mesh(glass.data)
bmesh.ops.delete(_bm, geom=[max(_bm.faces, key=lambda f: f.calc_center_median().z)], context="FACES")
_bm.to_mesh(glass.data); _bm.free()
sol = glass.modifiers.new("wall", "SOLIDIFY"); sol.thickness = 0.0019; sol.offset = -1
# Round the rim: a flat-topped wall catches the lamp as a hard white band; a real rim is a thin rounded highlight.
rim = glass.modifiers.new("rim", "BEVEL"); rim.width = 0.0009; rim.segments = 4; rim.limit_method = "ANGLE"
cone("glass foot", 0.0214, 0.0214, 0.006, (GX, GY, 0.003), M_GLASS, seg=12, smooth=False)
cone("tea", 0.0195, 0.0262, 0.064, (GX, GY, 0.006 + 0.032), M_TEA, seg=24)
cone("foam", 0.0262, 0.0262, 0.0012, (GX, GY, 0.0706), M_FOAM, seg=24)
# Steam: a thin volume that rises and curls; driven by noise moving with time.
steam_m = bpy.data.materials.new("steam"); steam_m.use_nodes = True
vn, vl = steam_m.node_tree.nodes, steam_m.node_tree.links
vn.remove(vn["Principled BSDF"])
vol = vn.new("ShaderNodeVolumePrincipled"); vol.inputs["Color"].default_value = (0.95, 0.95, 0.95, 1)
vol.inputs["Anisotropy"].default_value = 0.45
vtc = vn.new("ShaderNodeTexCoord"); vmp = vn.new("ShaderNodeMapping")
vl.new(vtc.outputs["Generated"], vmp.inputs["Vector"])
vnoise = vn.new("ShaderNodeTexNoise"); vnoise.noise_dimensions = "4D"
vnoise.inputs["Scale"].default_value = 3.2; vnoise.inputs["Detail"].default_value = 6; vnoise.inputs["Distortion"].default_value = 1.4
vl.new(vmp.outputs["Vector"], vnoise.inputs["Vector"])
vramp = vn.new("ShaderNodeMapRange"); vramp.inputs[1].default_value = 0.52; vramp.inputs[2].default_value = 0.78
vl.new(vnoise.outputs["Fac"], vramp.inputs[0])
sep = vn.new("ShaderNodeSeparateXYZ"); vl.new(vtc.outputs["Generated"], sep.inputs[0])
fade_up = vn.new("ShaderNodeMapRange"); fade_up.inputs[1].default_value = 0.0; fade_up.inputs[2].default_value = 1.0
fade_up.inputs[3].default_value = 1.0; fade_up.inputs[4].default_value = 0.0
vl.new(sep.outputs["Z"], fade_up.inputs[0])
grad = vn.new("ShaderNodeTexGradient"); grad.gradient_type = "SPHERICAL"
cen = vn.new("ShaderNodeMapping"); cen.inputs["Location"].default_value = (-1.0, -1.0, 0); cen.inputs["Scale"].default_value = (2.0, 2.0, 0)
vl.new(vtc.outputs["Generated"], cen.inputs["Vector"]); vl.new(cen.outputs["Vector"], grad.inputs["Vector"])
m1 = vn.new("ShaderNodeMath"); m1.operation = "MULTIPLY"; vl.new(vramp.outputs[0], m1.inputs[0]); vl.new(fade_up.outputs[0], m1.inputs[1])
m2 = vn.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; vl.new(m1.outputs[0], m2.inputs[0]); vl.new(grad.outputs["Fac"], m2.inputs[1])
m3 = vn.new("ShaderNodeMath"); m3.operation = "MULTIPLY"; vl.new(m2.outputs[0], m3.inputs[0]); m3.inputs[1].default_value = float(OPT.get("steam", 35))
vl.new(m3.outputs[0], vol.inputs["Density"])
vl.new(vol.outputs[0], vn["Material Output"].inputs["Volume"])
steam = cube("steam", 0.08, 0.08, 0.30, (GX, GY, 0.072 + 0.15), steam_m)
steam.visible_shadow = False
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
vnoise.inputs["W"].default_value = 0.0; vnoise.inputs["W"].keyframe_insert("default_value", frame=1)
vnoise.inputs["W"].default_value = 0.012 * 3600; vnoise.inputs["W"].keyframe_insert("default_value", frame=3601)
vmp.inputs["Location"].default_value = (0, 0, 0); vmp.inputs["Location"].keyframe_insert("default_value", frame=1)
vmp.inputs["Location"].default_value = (0, 0, -0.018 * 3600); vmp.inputs["Location"].keyframe_insert("default_value", frame=3601)
bpy.context.preferences.edit.keyframe_new_interpolation_type = "BEZIER"

# ---------------------------------------------------------------- the desk lamp
LB = Vector((-0.62, 0.36, 0))
cone("lamp base", 0.075, 0.07, 0.018, LB + Vector((0, 0, 0.009)), M_LAMP)
j1 = LB + Vector((0, 0, 0.02)); j2 = LB + Vector((0.10, -0.02, 0.36)); head = Vector((-0.40, 0.17, 0.44))
for nm, a, b in (("lamp arm 1", j1, j2), ("lamp arm 2", j2, head)):
    d = b - a
    arm = cone(nm, 0.007, 0.007, d.length, (a + b) / 2, M_LAMP, seg=16)
    arm.rotation_mode = "QUATERNION"; arm.rotation_quaternion = d.to_track_quat("Z", "Y")
sphere("lamp joint", 0.012, j2, M_LAMP)
aim = Vector((-0.12, -0.10, 0.0))
shade_dir = (aim - head).normalized()
shade = cone("lamp shade", 0.022, 0.075, 0.11, head + shade_dir * 0.04, M_LAMP, seg=48)
shade.rotation_mode = "QUATERNION"; shade.rotation_quaternion = shade_dir.to_track_quat("Z", "Y")
sol2 = shade.modifiers.new("wall", "SOLIDIFY"); sol2.thickness = 0.0015
shade.data.materials.append(M_LAMPIN)
sphere("bulb", 0.018, head + shade_dir * 0.075, M_BULB)
spot_d = bpy.data.lights.new("lamp light", "SPOT")
spot_d.energy = float(OPT.get("lamp", 160.0)) if S["night"] else 0.0
spot_d.color = (1.0, 0.70, 0.45)
spot_d.spot_size = R(95); spot_d.spot_blend = 0.55
try:
    spot_d.shadow_soft_size = 0.02
except Exception:
    pass
spot = link(bpy.data.objects.new("lamp light", spot_d))
spot.location = head + shade_dir * 0.06
spot.rotation_mode = "QUATERNION"; spot.rotation_quaternion = shade_dir.to_track_quat("-Z", "Y")
bpy.data.objects["bulb"].hide_render = not S["night"]

# A faint cool fill from the room, so shadows aren't pitch black.
fill_d = bpy.data.lights.new("fill", "AREA"); fill_d.size = 1.2; fill_d.color = (0.6, 0.7, 1.0)
fill_d.energy = 6.0 if S["night"] else 25.0
fill = link(bpy.data.objects.new("fill", fill_d)); fill.location = (0.6, -1.4, 1.2)
fill.rotation_euler = (R(55), 0, R(25))
# Morning sun through the blinds.
if not S["night"]:
    sun_d = bpy.data.lights.new("sun", "SUN"); sun_d.energy = float(OPT.get("sun", 5.0)); sun_d.color = (1.0, 0.86, 0.70)
    sun_d.angle = R(1.2)
    sun = link(bpy.data.objects.new("sun", sun_d))
    sun.rotation_euler = (R(-62), R(14), R(180 + 18))

# ---------------------------------------------------------------- files, pen, paper
FX, FY = 0.50, -0.03
for i in range(3):
    f = cube(f"file {i}", 0.235, 0.315, 0.007, (FX + 0.006 * i, FY - 0.004 * i, 0.0035 + 0.0075 * i), M_MANILA, 0.0015,
             rot=(0, 0, R(9 - 3 * i)))
    lab = plane(f"file label {i}", 0.17, 0.049, (0, -0.10, 0.0036), image_mat(f"file label {i}", f"label_file{i}", 0.7))
    lab.parent = f
tape = cube("red tape", 0.016, 0.33, 0.0016, (FX + 0.012, FY - 0.006, 0.0236), M_TAPE, rot=(0, 0, R(3)))
pen = cone("pen", 0.0045, 0.0045, 0.14, (0.30, -0.24, 0.0045), M_PEN, seg=24, rot=(0, R(90), R(20)))

PX, PY = -0.02, -0.22
paper = plane("paper", 0.21, 0.297, (PX, PY, 0.0004), image_mat("paper", "paper_canwork", 0.8), rot=(0, 0, R(-5)))
case_folder = cube("case folder", 0.235, 0.315, 0.006, (PX, PY, 0.003), M_MANILA, 0.0015, rot=(0, 0, R(-4)))
if S.get("label"):
    cl = plane("case label", 0.20, 0.1067, (0, 0.06, 0.0031), image_mat("case label", S["label"], 0.7)); cl.parent = case_folder
paper.hide_render = SHOT != "disq"
case_folder.hide_render = not SHOT.startswith("dism")


# Shot lights: a warm rim behind the chai so the steam and glass edges catch light; a soft key over the case folder.
def area(name, size, energy, loc, look_at, color=(1.0, 0.72, 0.48)):
    d = bpy.data.lights.new(name, "AREA"); d.size = size; d.energy = energy; d.color = color
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    o.rotation_mode = "QUATERNION"; o.rotation_quaternion = (Vector(look_at) - Vector(loc)).to_track_quat("-Z", "Y")
    return o
if SHOT == "chai":
    area("chai rim", 0.10, 1.6, (GX + 0.06, GY + 0.26, 0.15), (GX, GY, 0.15))
    area("chai key", 0.30, 4.5, (GX - 0.30, GY - 0.20, 0.30), (GX, GY, 0.06))
if SHOT.startswith("dism"):
    area("case key", 0.35, float(OPT.get("key", 2.6)), (PX - 0.10, PY + 0.05, 0.55), (PX, PY, 0.0))

# ---------------------------------------------------------------- the rubber stamp and its ink
INK_W = 0.13
stamp = empty("stamp", (0, 0, 0))
cube("stamp rubber", 0.108, 0.027, 0.003, (0, 0, 0.0015), M_RUBBER, 0.0006).parent = stamp
cube("stamp block", 0.112, 0.031, 0.016, (0, 0, 0.011), M_HANDLE, 0.002).parent = stamp
cone("stamp neck", 0.008, 0.011, 0.05, (0, 0, 0.043), M_HANDLE, seg=32).parent = stamp
sphere("stamp knob", 0.019, (0, 0, 0.078), M_HANDLE).parent = stamp
ink_val = None
if "hit" in S:
    hitF = S["hit"] + 1
    top = 0.0068 if SHOT.startswith("dism") else 0.0008
    ink_m = bpy.data.materials.new("ink"); ink_m.use_nodes = True
    ink_val = ink_m.node_tree.nodes.new("ShaderNodeValue")
    bpy.data.materials.remove(ink_m)
    vnode_mat = bpy.data.materials.new("ink tmp")
    ink_mat = image_mat("ink", S["ink"], 0.55, alpha=True, value=None)
    inn, inl, inb = nodes(ink_mat)
    val = inn.new("ShaderNodeValue")
    mul = inn.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    tex_node = [n for n in inn if n.type == "TEX_IMAGE"][0]
    for lk in list(inb.inputs["Alpha"].links):
        inl.remove(lk)
    inl.new(tex_node.outputs["Alpha"], mul.inputs[0]); inl.new(val.outputs[0], mul.inputs[1]); inl.new(mul.outputs[0], inb.inputs["Alpha"])
    val.outputs[0].default_value = 0.0; val.outputs[0].keyframe_insert("default_value", frame=hitF - 1)
    val.outputs[0].default_value = 1.0; val.outputs[0].keyframe_insert("default_value", frame=hitF)
    target = Vector((PX + 0.004, PY - 0.035, top)) if SHOT == "disq" else Vector((PX + 0.01, PY - 0.05, top))
    rotz = R(-7) if SHOT == "disq" else R({"dism1": -9, "dism2": 6, "dism3": -4}[SHOT])
    ink = plane("ink", INK_W, INK_W * 420 / 1800, target + Vector((0, 0, 0.0003)), ink_mat, rot=(0, 0, rotz))
    stamp.rotation_euler = (0, 0, rotz)
    # Down fast, a small squash on contact, a beat, then up.
    fall = 8 if SHOT == "disq" else 6
    key(stamp, "location", hitF - fall, target + Vector((0.02, -0.03, 0.34)))
    key(stamp, "rotation_euler", hitF - fall, (R(-9), R(5), rotz))
    key(stamp, "location", hitF - 2, target + Vector((0.002, -0.003, 0.05)))
    key(stamp, "location", hitF, target)
    key(stamp, "rotation_euler", hitF, (0, 0, rotz))
    key(stamp, "scale", hitF, (1, 1, 1))
    key(stamp, "scale", hitF + 1, (1.01, 1.01, 0.95))
    key(stamp, "scale", hitF + 3, (1, 1, 1))
    hold = 9 if SHOT == "disq" else 5
    key(stamp, "location", hitF + hold, target)
    key(stamp, "rotation_euler", hitF + hold, (0, 0, rotz))
    key(stamp, "location", hitF + hold + 9, target + Vector((-0.03, 0.05, 0.36)))
    key(stamp, "rotation_euler", hitF + hold + 9, (R(8), R(-6), rotz + R(4)))
else:
    for o in [o for o in bpy.data.objects if o.name.startswith("stamp")]:
        o.hide_render = True

# ---------------------------------------------------------------- camera
cam_d = bpy.data.cameras.new("cam"); cam = link(bpy.data.objects.new("cam", cam_d)); sc.camera = cam
cam_d.sensor_fit = "HORIZONTAL"; cam_d.sensor_width = 36
cam_d.dof.use_dof = True
tgt = empty("look", (0, 0, 0))
tr = cam.constraints.new("TRACK_TO"); tr.target = tgt; tr.track_axis = "TRACK_NEGATIVE_Z"; tr.up_axis = "UP_Y"
cam_d.dof.focus_object = tgt


def cam_key(F, loc, look, lens, fstop):
    key(cam, "location", F, Vector(loc)); key(tgt, "location", F, Vector(look))
    cam_d.lens = lens; cam_d.keyframe_insert("lens", frame=F)
    cam_d.dof.aperture_fstop = fstop; cam_d.dof.keyframe_insert("aperture_fstop", frame=F)


if SHOT == "open":
    # Wide on the desk at night, then a push into the laptop until its screen fills the frame exactly.
    lens_end = 40.0
    d_end = (SCR_W / 2) / math.tan(math.atan(18 / lens_end))
    end = SCREEN_C + SCREEN_N * d_end
    cam_key(F0, (0.78, -1.15, 0.50), SCREEN_C + Vector((-0.10, 0.0, -0.02)), 30, 2.2)
    cam_key(F0 + 30, (0.58, -0.86, 0.40), SCREEN_C + Vector((-0.06, 0, -0.01)), 32, 2.4)
    cam_key(F0 + 62, (0.20, -0.36, 0.28), SCREEN_C, 36, 3.2)
    cam_key(F0 + 86, tuple(end), SCREEN_C, lens_end, 5.6)
    cam_key(F1, tuple(end), SCREEN_C, lens_end, 5.6)
elif SHOT == "chai":
    gc = (GX, GY, 0.05)
    cam_key(F0, (GX - 0.12, GY - 0.40, 0.19), (GX, GY, 0.075), 85, 2.2)
    cam_key(F1, (GX - 0.10, GY - 0.35, 0.175), (GX, GY, 0.075), 85, 2.2)
elif SHOT == "morning":
    cam_key(F0, (-0.62, -0.52, 0.16), SCREEN_C + Vector((-0.10, 0, -0.03)), 35, 2.8)
    cam_key(F1, (-0.50, -0.56, 0.17), SCREEN_C + Vector((-0.06, 0, -0.03)), 35, 2.8)
else:
    hit = S["hit"] + 1
    tp = Vector((PX + 0.004, PY - 0.035, 0.0)) if SHOT == "disq" else Vector((PX + 0.01, PY - 0.05, 0.006))
    if SHOT == "disq":
        cam_key(F0, tp + Vector((0.22, -0.34, 0.20)), tp + Vector((0, 0.02, 0)), 50, 2.8)
        cam_key(F1, tp + Vector((0.15, -0.25, 0.15)), tp + Vector((0, 0.01, 0)), 50, 2.8)
    elif SHOT == "dism1":
        cam_key(F0, tp + Vector((0.03, -0.12, 0.40)), tp + Vector((0, 0.03, 0)), 40, 4.0)
        cam_key(F1, tp + Vector((0.02, -0.10, 0.34)), tp + Vector((0, 0.03, 0)), 40, 4.0)
    elif SHOT == "dism2":
        # From the front left and above, so the ink reads the right way up (the low side angle left it upside down and soft).
        cam_key(F0, tp + Vector((-0.17, -0.25, 0.23)), tp + Vector((0.01, 0.02, 0)), 50, 3.2)
        cam_key(F1, tp + Vector((-0.13, -0.21, 0.19)), tp + Vector((0.01, 0.02, 0)), 50, 3.2)
    else:
        cam_key(F0, tp + Vector((0.12, -0.20, 0.30)), tp + Vector((0, 0.02, 0)), 50, 3.2)
        cam_key(F1, tp + Vector((0.09, -0.17, 0.26)), tp + Vector((0, 0.02, 0)), 50, 3.2)
    # A short shake on impact: nudge what the camera looks at.
    base = tgt.location.copy()
    for k, (dx, dz) in enumerate(((0.0, 0.0), (0.004, -0.006), (-0.003, 0.004), (0.0015, -0.002), (0.0, 0.0))):
        sc.frame_set(hit + k - 1 if k else hit - 1)
        cur = tgt.location.copy()
        key(tgt, "location", hit + k - 1 if k else hit - 1, cur + Vector((dx, 0, dz)))

sc.frame_set(F0)
os.makedirs(OUT, exist_ok=True)
if OPT.get("save"):
    bpy.ops.wm.save_as_mainfile(filepath=OPT["save"])
if "still" in OPT:
    sc.frame_set(int(OPT["still"]) + 1)
    sc.render.filepath = os.path.join(OUT, f"{SHOT}_{int(OPT['still']):05d}.png")
    bpy.ops.render.render(write_still=True)
else:
    sc.render.filepath = os.path.join(OUT, SHOT + "_")
    bpy.ops.render.render(animation=True)
print("DONE", SHOT)
