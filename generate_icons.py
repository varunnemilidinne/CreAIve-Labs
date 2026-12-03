"""
Generate creAIve Labs app icons for iOS.
Full square background — no rounded corners — iOS applies its own squircle mask.
"""
from PIL import Image, ImageDraw
import math, os

OUT = "ios/App/App/Assets.xcassets/AppIcon.appiconset"

SIZES = [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024]

BG      = (17, 17, 17)       # #111
RED     = (204, 32, 32)      # #cc2020

def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), BG)
    draw = ImageDraw.Draw(img)

    s = size
    cx = s / 2

    # Scale factor relative to 1024 design space
    k = s / 1024

    #  "C" arc: open circle, right side open 
    # In 1024 space: centre ~(560, 512), radius ~220, arc from 40° to 320°
    arc_cx  = 560 * k
    arc_cy  = 512 * k
    arc_r   = 220 * k
    lw_arc  = max(1, round(56 * k))   # stroke width

    # Draw arc as a series of thick line segments
    start_deg = 40
    end_deg   = 320
    steps     = 120
    pts = []
    for i in range(steps + 1):
        t = math.radians(start_deg + (end_deg - start_deg) * i / steps)
        pts.append((arc_cx + arc_r * math.cos(t), arc_cy + arc_r * math.sin(t)))

    for i in range(len(pts) - 1):
        draw.line([pts[i], pts[i+1]], fill=RED, width=lw_arc)

    #  Dot: filled circle on the right 
    dot_cx = 560 * k
    dot_cy = 512 * k
    dot_r  = 80 * k
    draw.ellipse(
        [dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r],
        fill=RED
    )

    return img


os.makedirs(OUT, exist_ok=True)
for sz in SIZES:
    img = draw_icon(sz)
    name = f"icon-{sz}.png"
    img.save(os.path.join(OUT, name), "PNG")
    print(f"   {name}")

print("Done.")
