# Reshapes the big purple blob of the hand-drawn logo into a lobed/finger
# coral by cutting rounded slots into its OUTER edge (the side away from the
# button). Everything else in the picture is untouched.
# Usage: purple_fingers.py <src.png> <out.png> <slots> <depth 0..1> <width px>
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

src, out, slots, depth, width = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
img = np.asarray(Image.open(src).convert("RGBA")).astype(np.float32)
h, w = img.shape[:2]
cx, cy = w / 2, h / 2
ys, xs = np.mgrid[0:h, 0:w]
r, g, b, a = img[..., 0], img[..., 1], img[..., 2], img[..., 3]
purple = (r > 120) & (g < 60) & (b > 200) & (a > 10)
lab, n = ndimage.label(purple)
sizes = ndimage.sum(purple, lab, range(1, n + 1))
purple = lab == (np.argmax(sizes) + 1)
dist = np.hypot(xs - cx, ys - cy)
ang = np.arctan2(ys - cy, xs - cx)
pa, pd = ang[purple], dist[purple]
a0, a1 = np.percentile(pa, 4), np.percentile(pa, 96)
cut = np.zeros((h, w), bool)
for k in range(slots):
    t = a0 + (a1 - a0) * (k + 1) / (slots + 1)
    sel = np.abs(pa - t) < 0.01
    if not sel.any(): continue
    r_out, r_in = pd[sel].max(), pd[sel].min()
    r_end = r_out - depth * (r_out - r_in)
    # Capsule along the ray at angle t from r_end outward.
    ux, uy = np.cos(t), np.sin(t)
    px, py = xs - cx, ys - cy
    along = np.clip(px * ux + py * uy, r_end, r_out + 60)
    d = np.hypot(px - along * ux, py - along * uy)
    cut |= d < width / 2
new = purple & ~cut
# Round off the new corners in the same soft style as the rest of the drawing.
rad = int(width * 0.35)
disk = np.hypot(*np.mgrid[-rad:rad + 1, -rad:rad + 1]) <= rad
new = ndimage.binary_opening(new, disk)
soft = ndimage.gaussian_filter(new.astype(np.float32), 1.0)
removed = purple & (soft < 0.5)
o = img.copy()
edge = ndimage.binary_dilation(purple, iterations=2) & ~ndimage.binary_erosion(purple, iterations=2)
# Pixels that were purple and are now cut away become transparent; purple
# edge pixels get a fresh antialiased alpha.
zone = purple | edge
only_purple = zone & ~((r > 150) & (g > 60))  # don't touch other colours drawn on top
o[..., 3] = np.where(only_purple, np.minimum(a, np.clip(soft, 0, 1) * 255), a)
Image.fromarray(o.clip(0, 255).astype(np.uint8), "RGBA").save(out)
print(out)
