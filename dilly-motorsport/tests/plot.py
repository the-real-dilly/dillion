import json
from PIL import Image, ImageDraw
d = json.load(open("tracks.json"))
for k, t in d.items():
    pts = t["pts"]
    xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    S = 760 / max(x1 - x0, z1 - z0)
    W = int((x1 - x0) * S) + 80; H = int((z1 - z0) * S) + 80
    im = Image.new("RGB", (W, H), (20, 30, 25)); dr = ImageDraw.Draw(im)
    P = lambda x, z: (40 + (x1 - x) * S, 40 + (z - z0) * S)  # mirror x so screen-right = world -X (top-down view with +Z down)
    wl = t["wl"]
    for i in range(len(pts)):
        a = P(*pts[i]); b = P(*pts[(i + 1) % len(pts)])
        dr.line([a, b], fill=(200, 200, 200), width=max(2, int(wl[min(i*2, len(wl)-1)] * 2 * S)))
    dr.ellipse([P(*pts[0])[0]-6, P(*pts[0])[1]-6, P(*pts[0])[0]+6, P(*pts[0])[1]+6], fill=(255, 60, 60))
    dr.ellipse([P(*pts[6])[0]-4, P(*pts[6])[1]-4, P(*pts[6])[0]+4, P(*pts[6])[1]+4], fill=(60, 255, 60))
    im.save(f"track_{k}.png")
print("ok")
