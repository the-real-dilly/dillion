"""Render the opening shot with Blender 4.3. Run with blender -b -t 2 -P scripts/art/deli_sub.py -a."""
import bpy
import math as m
import random
from mathutils import Vector
from math import sin, cos, pi

rand = random.Random(9242).uniform
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 7
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = False
scene.render.resolution_x = 1000
scene.render.resolution_y = 750
scene.render.resolution_percentage = 90
scene.render.fps = 24
scene.frame_end = 74
scene.render.filepath = '/tmp/roll/'
scene.render.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -.34
scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (0, 0, 0)

def food(name, low, high, rough=.43, scale=8, bump=.2):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    shader = nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = rough
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 5
    coord = nodes.new('ShaderNodeTexCoord')
    link(coord.outputs['Object'], noise.inputs[0])
    mix = nodes.new('ShaderNodeValToRGB')
    a, b = mix.color_ramp.elements
    a.position, b.position = .32, .68
    a.color, b.color = (*low,1), (*high,1)
    link(noise.outputs[0], mix.inputs[0])
    link(mix.outputs[0], shader.inputs[0])
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 44
    grain.inputs['Detail'].default_value = 3
    link(coord.outputs['Object'],grain.inputs[0])
    relief = nodes.new('ShaderNodeBump')
    relief.inputs['Strength'].default_value = bump
    relief.inputs['Distance'].default_value = .045
    link(grain.outputs[0],relief.inputs['Height'])
    link(relief.outputs[0],shader.inputs['Normal'])
    return mat

crust = food('Toasted',(.29,.062,.009),(.98,.43,.071),.5,2.8,.53)
crumb = food('Crumb',(.58,.255,.052),(1,.77,.44),.7,9,.65)
seed = food('Sesame',(.76,.43,.105),(1,.94,.65))
green = food('Little gem',(.022,.093,.002),(.34,.64,.018),.32,4,.26)
lime = food('Frisee',(.12,.34,.003),(.68,.86,.061),.31,4,.3)
ham = food('Ham',(.5,.055,.049),(.97,.367,.27),.34,9)
salami = food('Soppressata',(.17,.009,.004),(.8,.094,.06),.31,11)
cheese = food('Cheddar',(.91,.326,.014),(1,.7,.152),.33,2,.035)
tomato = food('Tomato skin',(.47,.002,.001),(.94,.055,.003),.23,5,.055)
flesh = food('Tomato flesh',(.55,.019,.003),(1,.159,.042),.31,7)
onion = food('Red onion',(.19,.015,.134),(.77,.263,.518),.26,3,.05)
white = food('Onion flesh',(.81,.48,.67),(1,.92,.83))

def obj(name, data=None, parent=None):
    o = bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.parent = parent
    return o

def drop(name, x, y, z, land, tilt=.17):
    o = obj(name)
    dx, dy, rz, rx = rand(-.9,.9), rand(-.25,.35),rand(-.74,.74),rand(-.32,.42)
    for frame, height, spin in [(land-14,6.4,1),(land-8,3.2,.62),(land-3,.94,.19),(land,0,0),(land+2,.092,-.036),(land+5,0,0)]:
        o.location = x+spin*dx, y+spin*dy, z+height
        o.rotation_euler = rx*spin, tilt*spin, rz*spin
        o.keyframe_insert('location',frame=frame)
        o.keyframe_insert('rotation_euler',frame=frame)
    return o

def surface(parent, mat, rows, cols, fun, close=False, thick=0):
    verts = [fun(i/rows, j/cols) for i in range(rows+1) for j in range(cols + (not close))]
    faces = []
    n = cols + (not close)
    for i in range(rows):
        for j in range(cols):
            a,b = i*n+j, i*n+(j+1)%n
            faces.append((a,a+n,b+n,b))
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    o = obj(mat.name,mesh,parent)
    if thick:
        mod = o.modifiers.new('Slice','SOLIDIFY')
        mod.thickness = thick
        bevel = o.modifiers.new('Edge','BEVEL')
        bevel.width = thick*.39
        bevel.segments = 3
        bevel.limit_method = 'ANGLE'
    return o

def egg(mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6)
    ball = bpy.context.object
    mesh = ball.data
    mesh.materials.append(mat)
    bpy.data.objects.remove(ball,do_unlink=True)
    return mesh
sesame = egg(seed)
fat = egg(crumb)

def width(x):
    return m.sqrt(max(0,1-(max(0,abs(x)-2.28)/1.08)**2))

def bun(x,a,up):
    w = width(x)
    y = 1.21*w*cos(a)
    ridge = min(1, max(0, (abs(sin(2.21*(x+.28*y)))-.949)*20))
    ridge *= max(0, sin(a))**4 if abs(x)<2.86 and up else 0
    r = 1+ .008*cos(12*x+5*a)+.007*sin(22*x-4*a)+.004*cos(58*x-7*a)
    z = (.935 if up else -.62)*w*(sin(a)**.77)*r
    return (x,y*r,z-.125*ridge)

for up in [False,True]:
    bread = drop('Top roll' if up else 'Base',0,0,2.22 if up else .69,60 if up else 4,-.53 if up else .31)
    def cap(u,v):
        return bun(6.72*u-3.36,(1-v if up else v)*pi,up)
    loaf = surface(bread,crust,240,64,cap)
    loaf.data.materials.append(crumb)
    for f in loaf.data.polygons:
        x,y,z = f.center
        if abs(z)<.085 or (up and abs(sin(2.21*(x+.28*y)))>.97 and abs(x)<2.86 and abs(y)<.72):
            f.material_index = 1
    surface(bread,crumb,100,8,lambda u,v:(6.72*u-3.36,1.21*width(6.72*u-3.36)*(v*2-1),0))
    if up:
        for _ in range(390):
            x,a = rand(-3.22,3.22),rand(.24,pi-.16)
            pos = bun(x,a,True)
            if abs(sin(2.21*(x+.28*pos[1])))>.926: continue
            s = obj('Seed', sesame,bread)
            s.location = pos
            s.rotation_euler = Vector((m.copysign(max(0,abs(x)-2.28),x),cos(a),sin(a))).to_track_quat('Z','Y').to_euler()
            s.rotation_euler.rotate_axis('Z',rand(-pi,pi))
            s.scale = (.062,.028,.024)

def lettuce(z,at,shade):
    for j in range(8):
        phase = rand(-2,2)
        p = drop('Lettuce', (j-3.5)*.775,rand(-.1,.1),z,at+j%3,rand(-.68,.68))
        def leaf(u,v):
            a = 2*pi*v
            edge = .082*sin(11*a+phase)+.039*cos(24*a+phase)+.016*sin(43*a)
            w = u*(1+edge*u*u)
            return (.85*w*cos(a),w*1.29*sin(a),(.13*sin(8*a+4*u+phase)+.064*cos(21*a-2*u)+.091*sin(5*a))*u*u+.043*sin(a)*u)
        surface(p,shade,14,124,leaf,True,.017)

lettuce(.79,12,green)
for k,meat in enumerate((ham,salami,ham,salami)):
    for j in range(6):
        p = drop('Fold', (j-2.5)*1.045+rand(-.09,.1),rand(-.13,.01),.96+.119*k,17+k*3+j%3,rand(-.54,.54))
        phase=rand(-1,1)
        def fold(u,v):
            a = 2*pi*v
            x,y = .77*u*cos(a), 1.27*u*sin(a)
            return (x+.089*sin(6*y+phase),y,.123*sin(8*x+phase+2*y)+.064*cos(5*y+x+phase))
        surface(p,meat,23,72,fold,True,.052)
        if meat == salami:
            for _ in range(75):
                u,v = rand(.1,.98), rand(0,1)
                q = obj('Marbling',fat,p)
                q.location=fold(u,v)
                q.scale = (rand(.024,.06),.03,.017)

for i in range(4):
    p = drop('Cheese',(i-1.5)*1.42,-.06,1.535+.017*i,31+i,-.5)
    def slice_xy(u,v):
        x,y = (u-.5)*1.82,(v-.5)*2.34
        xx, yy = x*.95-y*.31, x*.31+y*.95
        return xx,yy,.049*sin(xx*4)-1.72*max(0,abs(yy)-.963)**2
    surface(p,cheese,26,30,slice_xy,False,.064)

for i in range(5):
    p = drop('Tomato', (i-2)*1.175,rand(-.51,-.35),1.725+.015*i,37+i,-.47)
    def disc(u,v):
        a = 2*pi*v
        return .889*u*cos(a), .83*u*sin(a), .116*u*cos(a)+.042*u*sin(a*4)
    s = surface(p,tomato,14,60,disc,True,.183)
    s.data.materials.append(flesh)
    for poly in s.data.polygons:
        if poly.index < 13*60: poly.material_index = 1
for j in range(7):
    p = drop('Onion',(j-3)*.826,rand(-.65,.04),1.885+.022*(j%3),43+j%3,.64)
    for radius in (.73,.57):
        def ring(u,v):
            a = 2*pi*v
            r = radius+.075*u
            return r*cos(a),r*sin(a),.06*sin(a*3+j)+.066*cos(a)
        s=surface(p,onion,3,60,ring,True,.071)
        s.data.materials.append(white)
        for f in s.data.polygons:
            if f.index<120: f.material_index=1

lettuce(2.061,49,lime)
for i in range(60):
    s=obj('Crumb',sesame)
    start=rand(58,61)
    x,y=rand(-2.9,2.9),rand(-1.5,-.86)
    vx,vy,vz=rand(-.114,.114),rand(-.11,.01),rand(.06,.29)
    for t in range(19):
        s.location=(x+t*vx,y+t*vy,2.08+vz*t-.026*t*t)
        s.scale=(.037,.021,.019) if t else (0,0,0)
        s.rotation_euler=(.41*t, x+.5*t, y)
        for prop in ['location','scale','rotation_euler']:
            s.keyframe_insert(prop,frame=start+t)

def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()

for pos,energy,size,color in [
    ((-4,-4.6,7),700,4.5,(1,.84,.66)),
    ((4.4,-3.8,3),330,3.5,(1,.87,.81)),
    ((1.5,3,5),1300,3.6,(1,.65,.28)),
    ((-5,2,2.5),540,2,(1,.42,.11)),
    ((0,-3,-2),95,3,(1,.6,.4))]:
    lamp=bpy.data.lights.new('Softbox','AREA')
    lamp.energy, lamp.size, lamp.color=energy,size,color
    spot=obj('Spot',lamp)
    spot.location=pos
    aim(spot,(0,0,1.4))
cam=obj('Dolly',bpy.data.cameras.new('Cinema'))
scene.camera=cam
cam.data.lens=65
for f in range(1,75):
    a=(f-1)/73
    t=1-(1-a)**1.55
    theta=-.72+1.06*t
    height=1.91+.41*sin(t*pi)-.36*t
    dist=13.9+1.77*sin(t*pi)-.28*t
    cam.location=(dist*sin(theta),-dist*cos(theta),height+(6.2-3.42*t))
    aim(cam,(0,0,height))
    cam.keyframe_insert('location',frame=f)
    cam.keyframe_insert('rotation_euler',frame=f)
