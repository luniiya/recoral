# Warps the hand-drawn logo: bigger button, and every coral piece pulled so
# its inner edge sits at the same distance from the button (an even, clean
# band). Usage: warp2.py <src.png> <out.png> <ring_ratio> <button_style>
#   button_style: original | disc | darkgap
import sys
import numpy as np
from PIL import Image

src_path, out_path, new_ring, style = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
src_img = Image.open(src_path).convert("RGBA")
img = np.asarray(src_img).astype(np.float32)
h, w = img.shape[:2]
cx, cy = w / 2, h / 2
R = w / 2
ys, xs = np.mgrid[0:h, 0:w]
dx, dy = xs - cx, ys - cy
dist = np.hypot(dx, dy)
ang = np.arctan2(dy, dx)
red = (img[..., 0] > 180) & (img[..., 1] < 70) & (img[..., 2] < 70) & (img[..., 3] > 200)
old_ring = dist[red & (dist < R * 0.5)].max()

# Where the coral starts, per angle.
BINS = 720
coral = (img[..., 3] > 128) & (dist > old_ring + 6)
bins = ((ang[coral] + np.pi) / (2 * np.pi) * BINS).astype(int) % BINS
rin = np.full(BINS, R * 0.98)
np.minimum.at(rin, bins, dist[coral])
# Bridge the gaps between pieces (min over a window) and cap so a gap
# doesn't drag far pieces in, then smooth so shapes bend gently.
win = 10  # bins each side = 5 degrees
padded = np.concatenate([rin[-win:], rin, rin[:win]])
rin = np.array([padded[i:i + 2 * win + 1].min() for i in range(BINS)])
rin = np.minimum(rin, R * 0.66)
k = np.exp(-0.5 * (np.arange(-24, 25) / 8) ** 2); k /= k.sum()
padded = np.concatenate([rin[-24:], rin, rin[:24]])
rin = np.convolve(padded, k, mode="valid")

gap = (float(sys.argv[5]) if len(sys.argv) > 5 else 0.045) * R
T = new_ring * R + gap  # every piece's inner edge lands here
bin_idx = ((ang + np.pi) / (2 * np.pi) * BINS).astype(int) % BINS
rin_px = rin[bin_idx]
r_src = rin_px + (dist - T) * (R - rin_px) / (R - T)
scale = np.divide(r_src, dist, out=np.zeros_like(dist), where=dist > 0)
sx, sy = cx + dx * scale, cy + dy * scale
x0 = np.clip(np.floor(sx).astype(int), 0, w - 2); y0 = np.clip(np.floor(sy).astype(int), 0, h - 2)
fx = np.clip(sx - x0, 0, 1)[..., None]; fy = np.clip(sy - y0, 0, 1)[..., None]
out = (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
       + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)
out[dist < T] = 0
res = Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA")

ring = new_ring * R
def shaded_disc(radius, base=(240, 20, 20), rim=0.62):
    # Flat red with a soft darker rim, darker toward the bottom, like the
    # original's inner shadow.
    size = int(radius * 2) + 4
    yy, xx = np.mgrid[0:size, 0:size]
    c = size / 2
    d = np.hypot(xx - c, yy - c - radius * 0.06) / radius
    shade = 1 - (1 - rim) * np.clip((d - 0.72) / 0.3, 0, 1) ** 1.6
    rgb = np.stack([np.full_like(d, base[0]) * shade, np.full_like(d, base[1]) * shade, np.full_like(d, base[2]) * shade], -1)
    a = np.clip((radius - np.hypot(xx - c, yy - c)) + 0.5, 0, 1) * 255
    disc = Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), "RGBA")
    return disc, size

def paste_center(layer):
    res.alpha_composite(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)))

if style == "original":
    rr = int(old_ring + 2)
    crop = src_img.crop((int(cx - rr), int(cy - rr), int(cx + rr), int(cy + rr)))
    size = int(ring * 2)
    crop = crop.resize((size, size), Image.LANCZOS)
    m = np.zeros((size, size)); yy, xx = np.mgrid[0:size, 0:size]
    m = np.clip(size / 2 - np.hypot(xx - size / 2, yy - size / 2) + 0.5, 0, 1)
    arr = np.asarray(crop).astype(np.float32); arr[..., 3] *= m
    paste_center(Image.fromarray(arr.astype(np.uint8), "RGBA"))
elif style == "disc":
    paste_center(shaded_disc(ring)[0])
elif style == "darkgap":
    paste_center(shaded_disc(ring, base=(225, 18, 18), rim=0.55)[0])
    paste_center(shaded_disc(ring * 0.84, base=(150, 8, 8), rim=0.9)[0])
    paste_center(shaded_disc(ring * 0.78)[0])
res.save(out_path)
