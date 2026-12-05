# Radially warps the hand-drawn logo so the middle opens up, then draws a
# flat record button there. Usage: warp.py <src.png> <out.png> <button_ratio>
import sys
import numpy as np
from PIL import Image, ImageDraw

src_path, out_path, new_ring = sys.argv[1], sys.argv[2], float(sys.argv[3])
img = np.asarray(Image.open(src_path).convert("RGBA")).astype(np.float32)
h, w = img.shape[:2]
cx, cy = w / 2, h / 2
R = w / 2
# Find the old button: furthest strongly red pixel near the centre.
ys, xs = np.mgrid[0:h, 0:w]
dist = np.hypot(xs - cx, ys - cy)
red = (img[..., 0] > 180) & (img[..., 1] < 70) & (img[..., 2] < 70) & (img[..., 3] > 200)
old_ring = dist[red & (dist < R * 0.5)].max() / R
print(f"old ring radius {old_ring:.3f}, new {new_ring:.3f}")
gap = 0.035  # white gap between button and coral, of R
B_old = (old_ring + gap) * R
B_new = (new_ring + gap) * R
# Output radius -> source radius: coral band squeezed from [B_old, R] into [B_new, R].
r_out = dist
r_src = np.where(r_out < B_new, 0, B_old + (r_out - B_new) * (R - B_old) / (R - B_new))
scale = np.divide(r_src, r_out, out=np.zeros_like(r_out), where=r_out > 0)
sx = cx + (xs - cx) * scale
sy = cy + (ys - cy) * scale
# Bilinear sample.
x0 = np.clip(np.floor(sx).astype(int), 0, w - 2); y0 = np.clip(np.floor(sy).astype(int), 0, h - 2)
fx = (sx - x0)[..., None]; fy = (sy - y0)[..., None]
out = (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
       + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)
out[r_out < B_new] = 0
res = Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA")
# Flat button, drawn at 4x and downsampled for clean edges.
S = 4
layer = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
d = ImageDraw.Draw(layer)
def circle(r, fill):
    d.ellipse([cx * S - r * S, cy * S - r * S, cx * S + r * S, cy * S + r * S], fill=fill)
RED = (240, 38, 43, 255)
ring = new_ring * R
ring_w = 0.06 * R
circle(ring, RED)
circle(ring - ring_w, (255, 255, 255, 255))
circle(ring - ring_w - 0.045 * R, RED)
layer = layer.resize((w, h), Image.LANCZOS)
res.alpha_composite(layer)
res.save(out_path)
