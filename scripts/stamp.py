#!/usr/bin/env python3
"""Cache-busting: stamp every page/asset link with a version and write version.json.
Usage: python3 scripts/stamp.py [VERSION]   (default: UTC timestamp)
Runs automatically in the Pages workflow with the commit SHA."""
import re, sys, json, time, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
v = sys.argv[1] if len(sys.argv) > 1 else time.strftime("%Y%m%d%H%M%S", time.gmtime())
files = ["index.html", "app.js", "games.js", "dilly-gone-mad.html", "dilly-goes-wild.html", "last-zone-preview.html", "last-zone.html", "dilly-nite.html", "dilly-nite-trailer.html", "dilly-motorsport.html", "thin-air.html", "dilly-studios.html", "studios.js", "john-pork.html", "missing-floppa.html"]
files += sorted(str(f.relative_to(root)) for f in (root / "dilly-nite").glob("*.js"))
files += sorted(str(f.relative_to(root)) for f in (root / "missing-floppa").glob("*.js"))
files += sorted(str(f.relative_to(root)) for f in (root / "dilly-motorsport").glob("*.js"))
files += sorted(str(f.relative_to(root)) for f in (root / "thin-air").glob("*.js"))
files += sorted(str(f.relative_to(root)) for f in (root / "john-pork").glob("*.js"))
files += ["blackout/index.html", "blackout/game.js", "blackout/view.js", "blackout/net.js"]
files += [str(f.relative_to(root)) for f in (root / "dilly-deli").rglob("*") if f.suffix in {".html", ".js"}]
files += [str(f.relative_to(root)) for f in (root / "dilly-ai").rglob("*") if f.suffix in {".html", ".js"}]
files += ["after-hours/index.html", "after-hours/game.js"]
files += [str(f.relative_to(root)) for f in (root / "deli-tycoon").glob("*") if f.suffix in {".html", ".js"}]
files += [str(f.relative_to(root)) for f in (root / "iron-ridge").glob("*") if f.suffix in {".html", ".js"}]
files += [str(f.relative_to(root)) for f in (root / "fpv-front-line").glob("*") if f.suffix in {".html", ".js", ".mjs"}]
for name in files:
    p = root / name
    if not p.exists():
        continue
    s = p.read_text()
    s2 = re.sub(r'(\?v=)[A-Za-z0-9]+', r'\g<1>' + v, s)
    s2 = re.sub(r'(window\.DILLION_V\s*=\s*")[^"]*(")', r'\g<1>' + v + r'\g<2>', s2)
    s2 = re.sub(r'(const\s+V\s*=\s*")[^"]*(")', r'\g<1>' + v + r'\g<2>', s2)
    if s2 != s:
        p.write_text(s2)
(root / "version.json").write_text(json.dumps({"v": v}) + "\n")
print("stamped", v)
