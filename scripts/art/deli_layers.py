"""Run with blender -b -P scripts/art/deli_layers.py to bake the customizable ingredient layers."""
exec(compile(open("scripts/art/deli_sub.py").read(), "scripts/art/deli_sub.py","exec"))
import bpy
import os
scene = bpy.context.scene
scene.frame_set(74)
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.render.resolution_x = 1100
scene.render.resolution_y = 520
scene.render.resolution_percentage = 100
scene.cycles.samples = 16
cam.animation_data_clear()
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 7.8
cam.location = (0,-20,3.35)
aim(cam,(0,0,0))

def layer(name, parts, center):
    for o in scene.objects:
        if o.type != 'MESH':
            continue
        o.hide_render = o.parent not in parts or (o.name.startswith('Seed') and name!='sesame')
    cam.location.z = 3.35+center
    scene.render.filepath='/tmp/layers/'+name+'.png'
    bpy.ops.render.render(write_still=True)

def group(name):
    return [o for o in scene.objects if o.type=='EMPTY' and o.name.startswith(name)]

turkey = food('Turkey',(.5,.256,.13),(.99,.751,.49),.35,5)
provolone = food('Provolone',(.76,.577,.256),(1,.939,.65),.36,4,.046)
dill = food('Pickles',(.057,.093,.008),(.35,.41,.03),.27,5,.3)
mayo = food('Mayo',(.93,.79,.52),(1,.97,.83),.28,2,.07)
mustard = food('Mustard',(.83,.289,0),(1,.653,.013),.26,5)
wheat = food('Wheat',(.066,.01,.001),(.53,.156,.017),.51,2.3,.7)

for i in range(9):
    p=obj('Pickle')
    p.location=((i-4)*.7,rand(-.9,-.34),0)
    def pickle(u,v):
        a = 2*pi*v
        r = (.583+.025*cos(18*a))*u
        return r*cos(a),r*sin(a),.112*u*cos(a)+.021*cos(u*30)*sin(a)
    surface(p,dill,17,91,pickle,True,.093)
p=obj('Sauce')
def sauce(u,v):
    a = 2*pi*v
    return 6.1*(u-.5),.82*sin(56*u)+.077*cos(a),.085*sin(a)+.07*cos(u*8)
surface(p,mayo,244,20,sauce,True)

def swap(old,new):
    for o in scene.objects:
        if o.type=='MESH' and o.data.materials[0] == old:
            o.data.materials[0] = new

layer('base',group('Base'),.69)
layer('sesame',group('Top roll'),2.22)
layer('white',group('Top roll'),2.22)
swap(crust,wheat)
layer('wheat',group('Top roll'),2.22)
layer('grain',group('Base'),.69)
layer('lettuce',[o for o in group('Lettuce') if o.location.z>1],2.061)
layer('tomato',group('Tomato'),1.66)
layer('onion',group('Onion'),1.86)
layer('pickles',group('Pickle'),-.03)
layer('cheddar',group('Cheese'),1.54)
swap(cheese,provolone)
layer('provolone',group('Cheese'),1.54)
def meat_slices(mat):
    return [o for o in group('Fold') if any(c.data.materials[0]==mat for c in o.children)]
layer('salami',meat_slices(salami),1.173)
layer('ham',meat_slices(ham),1.075)
swap(ham,turkey)
layer('turkey',meat_slices(turkey),1.075)
layer('mayo',group('Sauce'),0)
swap(mayo,mustard)
layer('mustard',group('Sauce'),0)
