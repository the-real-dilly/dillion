import json, sys
from PIL import Image, ImageDraw
d = json.load(open("raw.json")); pts = d["pts"]
xs = [-p[0] for p in pts]; zs = [p[1] for p in pts]
x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
S = 700 / max(x1 - x0, z1 - z0, 1)
P = lambda x, z: (50 + (-x - x0) * S, 50 + (z1 - z) * S)
im = Image.new("RGB", (int((x1-x0)*S)+100, int((z1-z0)*S)+100), (20, 30, 25)); dr = ImageDraw.Draw(im)
for i in range(len(pts)-1): dr.line([P(*pts[i]), P(*pts[i+1])], fill=(220,220,220), width=3)
for i,m in enumerate(d["marks"]):
    q = P(m[0], m[1]); dr.ellipse([q[0]-4,q[1]-4,q[0]+4,q[1]+4], fill=(255,200,0) if m[2] else (90,160,255)); dr.text((q[0]+6,q[1]-6), str(i)+m[2], fill=(255,255,255))
q = P(0,0); dr.ellipse([q[0]-6,q[1]-6,q[0]+6,q[1]+6], fill=(255,50,50))
im.save(sys.argv[1]); print("saved")
