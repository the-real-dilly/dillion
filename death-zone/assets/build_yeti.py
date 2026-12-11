import bpy
import math
import os


ROOT = os.path.dirname(os.path.abspath(__file__))


def material(name, color, roughness=0.88):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


def ico(name, location, scale, mat, subdivisions=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def cube(name, location, scale, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Soft low-poly corners", "BEVEL")
        mod.width = bevel
        mod.segments = 1
    return obj


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)

fur = material("Snow spirit • pearl", (0.83, 0.87, 0.84))
fur_light = material("Snow spirit • face", (0.94, 0.94, 0.87))
fur_shadow = material("Snow spirit • shadow", (0.58, 0.68, 0.68))
gold = material("Couch • summit yellow", (0.94, 0.61, 0.11))
gold_light = material("Couch • piping", (1.0, 0.78, 0.25))
dark = material("Eyes • midnight", (0.055, 0.085, 0.10), 0.3)
scarf = material("Scarf • rescue red", (0.72, 0.16, 0.15))

# Couch faces forward along +Y. Blender's Z-up is converted to glTF's Y-up on export.
cube("Couch seat", (0, 0, 1.15), (4.7, 1.85, 0.64), gold, 0.16)
cube("Couch back", (0, -0.74, 2.12), (4.7, 0.38, 1.75), gold, 0.14)
cube("Seat cushion", (0, 0.23, 1.52), (3.85, 1.25, 0.23), gold_light, 0.09)
for side in (-1, 1):
    cube("Couch arm", (side * 2.19, 0.05, 1.74), (0.46, 1.95, 1.15), gold, 0.12)
    cube("Couch foot", (side * 1.72, -0.55, 0.48), (0.18, 0.2, 0.72), dark, 0.035)
    cube("Couch foot", (side * 1.72, 0.65, 0.48), (0.18, 0.2, 0.72), dark, 0.035)
for x in (-1.35, 1.35):
    cube("Cushion seam", (x, 0.24, 1.645), (0.035, 1.05, 0.025), gold, 0.01)

# A seated, woolly mountain creature: deliberately toy-like rather than threatening.
ico("Yeti body", (0, -0.03, 2.54), (0.91, 0.75, 1.18), fur, 2)
ico("Yeti head", (0, -0.02, 3.78), (0.88, 0.76, 0.78), fur_light, 2)
ico("Yeti muzzle", (0, 0.65, 3.55), (0.43, 0.25, 0.32), fur_light, 1)
ico("Yeti nose", (0, 0.88, 3.65), (0.13, 0.1, 0.09), dark, 1)
for side in (-1, 1):
    ico("Yeti ear", (side * 0.78, 0, 3.93), (0.25, 0.2, 0.3), fur_shadow, 1)
    ico("Yeti eye", (side * 0.31, 0.65, 3.92), (0.085, 0.07, 0.105), dark, 1)
    arm = ico("Yeti arm", (side * 0.91, 0.18, 2.58), (0.33, 0.39, 0.76), fur, 1)
    arm.rotation_euler[1] = side * -0.42
    ico("Yeti hand", (side * 1.05, 0.47, 2.04), (0.34, 0.3, 0.28), fur_light, 1)
    leg = ico("Yeti leg", (side * 0.48, 0.55, 1.82), (0.38, 0.58, 0.37), fur_shadow, 1)
    leg.rotation_euler[0] = math.radians(-18)
    ico("Yeti foot", (side * 0.48, 0.92, 1.72), (0.43, 0.46, 0.22), fur_light, 1)

cube("Yeti scarf", (0, 0.02, 3.0), (1.25, 0.84, 0.19), scarf, 0.06)
scarf_tail = cube("Scarf tail", (0.48, 0.25, 2.77), (0.24, 0.23, 0.55), scarf, 0.04)
scarf_tail.rotation_euler[1] = math.radians(-18)

# Keep a polished preview in the authored .blend as well as the game-ready model.
world = bpy.data.worlds.new("Death Zone studio") if not bpy.data.worlds else bpy.data.worlds[0]
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.07, 0.13, 0.2, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
bpy.context.scene.world = world

bpy.ops.object.select_all(action="SELECT")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "yeti-couch.blend"))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(ROOT, "yeti-couch.glb"),
    export_format="GLB",
    export_apply=True,
    export_materials="EXPORT",
)
