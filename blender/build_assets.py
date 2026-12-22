# blender -b --factory-startup -P blender/build_assets.py [-- name name ...]
# Builds every model of the game into src/assets/models/*.glb and keeps an editable blender/rustwind.blend.
import sys, os, time, traceback
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from kit import *
import importlib

OUT = os.path.join(HERE, '..', 'src', 'assets', 'models')
os.makedirs(OUT, exist_ok=True)
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# every module lists its own work: JOBS = {name: (function returning [Node], dict(ao=, rays=, ground=))}
jobs = {}
for mod in ('bikes', 'drowned', 'seabed', 'reused'):
    if os.path.exists(os.path.join(HERE, mod + '.py')):
        jobs.update(importlib.import_module(mod).JOBS)

bad = 0
for i, (name, (make, kw)) in enumerate(jobs.items()):
    if only and name not in only:
        continue
    t = time.time()
    try:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
        export(os.path.join(OUT, name + '.glb'), make(), preview=None if only else col, **kw)
        for o in col.objects:
            o.location.x += (i % 8) * 60
            o.location.y += (i // 8) * 90
    except Exception:
        bad += 1
        print('FAILED', name); traceback.print_exc()
if not only:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'rustwind.blend'), compress=True)
print('DONE failed=%d' % bad)
