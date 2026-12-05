# Rebuilds the hand-drawn logo WITHOUT bending any coral: each coral piece is
# moved as a rigid shape (only slid along its own direction from the center)
# so all the inner pieces sit the same gap away from a bigger button. Then
# the whole thing is scaled down uniformly to fit.
# Usage: warp3.py <src.png> <out.png> <button_ratio> <gap_ratio> <style>
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

src_path, out_path = sys.argv[1], sys.argv[2]
p, q, style = float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
src = Image.open(src_path).convert("RGBA")
img = np.asarray(src).astype(np.float32)
h, w = img.shape[:2]
cx, cy = w / 2, h / 2
R = w / 2
ys, xs = np.mgrid[0:h, 0:w]
dist = np.hypot(xs - cx, ys - cy)
red = (img[..., 0] > 180) & (img[..., 1] < 70) & (img[..., 2] < 70) & (img[..., 3] > 200)
old_ring = dist[red & (dist < R * 0.5)].max()

# Pieces = connected blobs of coral (touching colours stay together).
solid = (img[..., 3] > 20) & (dist > old_ring + 6)
labels, n = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
pieces = []
for i in range(1, n + 1):
    m = (labels == i) & solid
    if m.sum() < 30: continue
    py, px = np.nonzero(m)
    y0, y1, x0, x1 = py.min(), py.max() + 1, px.min(), px.max() + 1
    crop = img[y0:y1, x0:x1].copy()
    crop[..., 3] *= m[y0:y1, x0:x1]
    c = np.array([px.mean() - cx, py.mean() - cy])
    pieces.append(dict(crop=crop, box=(x0, y0), pts=np.stack([px - cx, py - cy], 1).astype(np.float32),
                       u=c / np.linalg.norm(c), off=0.0, mn=np.hypot(px - cx, py - cy).min()))

# Keep the coral ring exactly as drawn: every piece moves outward by the SAME
# distance d (no resizing, no reshuffling), so the ring keeps its look and the
# hole in the middle just gets bigger. Then everything is scaled to fit.
# argv: p = push d as a fraction of R, q = gap between button and coral.
d = p * R
GROW = float(sys.argv[6]) if len(sys.argv) > 6 else 0
for pc in pieces:
    pc["c"] = pc["pts"].mean(0)
    rc = np.hypot(*pc["c"])
    # Pieces moved outward sit on a bigger circle, so they're grown a little
    # (same shape) to keep the ring as packed as the original.
    pc["k"] = ((rc + d) / rc) ** GROW
    pc["c_new"] = pc["c"] + pc["u"] * d
def placed(pc, step=1):
    return (pc["pts"][::step] - pc["c"]) * pc["k"] + pc["c_new"]
for pc in pieces:
    pc["mn_new"] = np.hypot(*placed(pc).T).min()
inner_mns = sorted(pc["mn_new"] for pc in pieces)
EDGE = np.percentile([m for m in inner_mns if m < inner_mns[0] + 0.12 * R], float(sys.argv[7]) if len(sys.argv) > 7 else 50)
for pc in pieces:
    pc["inner"] = pc["mn_new"] < EDGE + 0.10 * R
    if pc["inner"]:
        for _ in range(20):
            pc["c_new"] = pc["c_new"] + pc["u"] * (EDGE - np.hypot(*placed(pc).T).min())
sep = 0.01 * R
for _ in range(200):
    moved = False
    P = [placed(pc, 2) for pc in pieces]
    trees = [cKDTree(x) for x in P]
    for i in range(len(pieces)):
        for j in range(i + 1, len(pieces)):
            a, bb = P[i], P[j]
            if (a.min(0) - sep > bb.max(0)).any() or (bb.min(0) - sep > a.max(0)).any(): continue
            dd = trees[j].query(a, distance_upper_bound=sep)[0].min()
            if dd < sep:
                kk = j if np.hypot(*P[j].mean(0)) > np.hypot(*P[i].mean(0)) else i
                if pieces[kk]["inner"]:
                    other = i if kk == j else j
                    if pieces[other]["inner"]: continue
                    kk = other
                pieces[kk]["c_new"] = pieces[kk]["c_new"] + pieces[kk]["u"] * (min(sep - dd, sep) + 1)
                moved = True
    if not moved: break
hole = min(np.hypot(*placed(pc).T).min() for pc in pieces)
outer = max(max(np.hypot(*placed(pc).T).max() for pc in pieces) + 4, R)
b = hole - q * outer
# Render pieces in source units on a big canvas, then scale to fit.
S = int(outer * 2) + 8
canvas = Image.new("RGBA", (S, S))
for pc in pieces:
    im = Image.fromarray(pc["crop"].clip(0, 255).astype(np.uint8), "RGBA")
    im = im.resize((max(1, round(im.width * pc["k"])), max(1, round(im.height * pc["k"]))), Image.LANCZOS)
    x0, y0 = pc["box"]
    # Box corner relative to centroid, scaled, then put at the new centroid.
    ox = (x0 - cx - pc["c"][0]) * pc["k"] + pc["c_new"][0]
    oy = (y0 - cy - pc["c"][1]) * pc["k"] + pc["c_new"][1]
    canvas.alpha_composite(im, (int(round(ox + S / 2)), int(round(oy + S / 2))))
res = canvas.resize((w, w), Image.LANCZOS)
ring = b * (w / S)
def shaded_disc(radius, base=(240, 20, 20), rim=0.62):
    size = int(radius * 2) + 4
    yy, xx = np.mgrid[0:size, 0:size]
    c = size / 2
    d = np.hypot(xx - c, yy - c - radius * 0.06) / radius
    shade = 1 - (1 - rim) * np.clip((d - 0.72) / 0.3, 0, 1) ** 1.6
    rgb = np.stack([np.full_like(d, ch) * shade for ch in base], -1)
    a = np.clip((radius - np.hypot(xx - c, yy - c)) + 0.5, 0, 1) * 255
    return Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), "RGBA")

def paste_center(layer):
    res.alpha_composite(layer, (int(w / 2 - layer.width / 2), int(w / 2 - layer.height / 2)))

if style == "original":
    rr = int(old_ring + 2)
    crop = src.crop((int(cx - rr), int(cy - rr), int(cx + rr), int(cy + rr)))
    size = int(ring * 2)
    crop = np.asarray(crop.resize((size, size), Image.LANCZOS)).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    crop[..., 3] *= np.clip(size / 2 - np.hypot(xx - size / 2, yy - size / 2) + 0.5, 0, 1)
    paste_center(Image.fromarray(crop.astype(np.uint8), "RGBA"))
elif style == "disc":
    paste_center(shaded_disc(ring))
elif style == "darkgap":
    paste_center(shaded_disc(ring, base=(225, 18, 18), rim=0.55))
    paste_center(shaded_disc(ring * 0.84, base=(150, 8, 8), rim=0.9))
    paste_center(shaded_disc(ring * 0.78))
res.save(out_path)
print(out_path, "button", round(b / outer, 3), "hole", round(hole / outer, 3))
