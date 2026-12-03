"""
Python OpenCV lawn zone detector — Vercel serverless function.
Endpoint: POST /api/cv_measure

Uses multiple color spaces + morphological ops to detect mowable grass
in any season (summer green, winter dormant/yellow-brown, dry/patchy).

Algorithm:
  1. Convert image to HSV + CIE Lab + compute ExG vegetation index
  2. Union of positive vegetation signals (green, dormant, ExG)
  3. Subtract definite non-lawn (shadows, roofs, pavement, water, dirt)
  4. Morphological open→close to denoise and fill gaps
  5. Connected components → contours → simplified polygons
"""

from http.server import BaseHTTPRequestHandler
import json
import base64
import numpy as np
import cv2


#  Helpers 

def build_lot_mask(boundary_pct: list, W: int, H: int) -> np.ndarray:
    """Rasterise a % polygon onto a W×H binary mask using cv2.fillPoly."""
    mask = np.zeros((H, W), dtype=np.uint8)
    if len(boundary_pct) < 3:
        # No boundary supplied → treat whole image as lot
        mask[:] = 1
        return mask
    pts = np.array(
        [[int(x / 100 * (W - 1)), int(y / 100 * (H - 1))] for x, y in boundary_pct],
        dtype=np.int32,
    )
    cv2.fillPoly(mask, [pts], 1)
    return mask


def detect_lawn_mask(img_bgr: np.ndarray, lot_mask: np.ndarray) -> np.ndarray:
    """
    Multi-method vegetation mask restricted to the lot boundary.

    Positive signals (any → candidate lawn pixel):
      • summer_green : HSV green range
      • lab_green    : CIE-Lab a-channel (negative = green)
      • winter_grass : warm/yellow tones of dormant grass in Lab
      • exg_pos      : Excess Green Index > threshold

    Negative signals (all exclude from lawn):
      • deep shadow  : very dark pixels (tree canopy / building shade)
      • glare        : very bright + unsaturated (concrete / white roof)
      • pavement     : grey mid-tone (asphalt / driveway)
      • red_roof     : strong red/orange hue (tile / brick roofs)
      • water/pool   : blue hue + saturated
      • bare_dirt    : warm brown, ExG negative (mulch beds / bare soil)
    """
    H, W = img_bgr.shape[:2]

    #  Color space conversions 
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2Lab)

    h  = hsv[:, :, 0].astype(np.float32)   # 0–180 in OpenCV
    s  = hsv[:, :, 1].astype(np.float32)   # 0–255
    v  = hsv[:, :, 2].astype(np.float32)   # 0–255

    L  = lab[:, :, 0].astype(np.float32)
    a  = lab[:, :, 1].astype(np.float32) - 128.0   # green<0, red>0
    b  = lab[:, :, 2].astype(np.float32) - 128.0   # yellow>0, blue<0

    B  = img_bgr[:, :, 0].astype(np.float32)
    G  = img_bgr[:, :, 1].astype(np.float32)
    R  = img_bgr[:, :, 2].astype(np.float32)
    total = R + G + B + 1e-6
    exg = (2.0 * G - R - B) / total    # Excess Green Index, -1..1

    #  Positive vegetation signals 
    # Summer green (HSV hue 35-95°, visible saturation, medium brightness)
    summer_green = (h >= 35) & (h <= 95) & (s >= 30) & (v >= 40) & (v <= 220)

    # CIE-Lab green channel
    lab_green = (a < -8) & (L > 30) & (L < 210)

    # Dormant / winter grass: warm yellow-brown, low-medium sat, medium brightness
    winter_grass = (
        (a > -12) & (a < 18) &
        (b >  8)  & (b < 40) &
        (L >  50) & (L < 185) &
        (s <  130)
    )

    # Excess Green Index — broad vegetation proxy
    exg_pos = exg > 0.04

    # Grass in tree shadow: darker pixels that still show a green or warm-green
    # signal in Lab. Tree shadows cast on grass retain a subtle green tint that
    # pavement/roof shadows do not.
    shadow_grass = (
        (v >= 15) & (v < 55) &     # dark (in shade) but not pure black
        (s >= 12) &                  # not pure grey — has some chromatic signal
        (
            ((h >= 35) & (h <= 105)) |   # green-ish hue under shade
            (a < -3)                      # Lab green signal survives in shadow
        )
    )

    vegetation = summer_green | lab_green | winter_grass | shadow_grass | (exg_pos & (v > 35))

    #  Negative exclusion signals 
    # Only exclude truly black pixels — shadow_grass above already handles dark grass
    deep_shadow = v < 15
    glare       = (v > 228) & (s < 45)
    pavement    = (s < 20)  & (v > 55) & (v < 205)        # grey asphalt / concrete
    red_roof    = ((h < 12) | (h > 168)) & (s > 75)       # brick / clay / red shingle
    water       = (h > 100) & (h < 142) & (s > 55)        # pool / standing water
    bare_dirt   = (
        (h >= 10) & (h <= 30) &
        (s >= 55) & (v > 15) & (v < 165) &
        (exg < -0.12)
    )

    not_lawn = deep_shadow | glare | pavement | red_roof | water | bare_dirt

    #  Combine & restrict to lot 
    raw = (vegetation & ~not_lawn & (lot_mask > 0)).astype(np.uint8)

    # Morphological cleanup: open removes small non-grass specks, close fills gaps
    k_open  = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5,  5))
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))
    cleaned = cv2.morphologyEx(raw,     cv2.MORPH_OPEN,  k_open)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, k_close)

    return cleaned


def _direction_candidates(dy: float, dx: float) -> list:
    """Return ordered label candidates for a zone centroid offset (dy, dx) from lot center."""
    if abs(dy) >= abs(dx):
        if dy > 0:   # south of center → front
            return ["Front lawn", "Front side lawn", "South lawn", "Front corner"]
        else:         # north of center → back
            return ["Back lawn", "Back side lawn", "North lawn", "Back corner"]
    else:
        if dx > 0:   # east of center → right
            return ["Right side yard", "Right lawn", "Side yard", "East lawn"]
        else:         # west of center → left
            return ["Left side yard", "Left lawn", "Side yard", "West lawn"]


def _assign_labels(zones: list, lot_cx: float, lot_cy: float) -> None:
    """Assign unique directional labels in-place. Zones must already be sorted largest→smallest."""
    used: set = set()
    for zone in zones:
        dy = zone["_cy"] - lot_cy
        dx = zone["_cx"] - lot_cx
        candidates = _direction_candidates(dy, dx)
        label = next((c for c in candidates if c not in used), None)
        if label is None:
            label = f"Lawn area {len(used) + 1}"
        zone["label"] = label
        used.add(label)


def extract_zones(
    lawn_mask: np.ndarray,
    W: int, H: int,
    img_width_ft: float, img_height_ft: float,
    lot_cx: float, lot_cy: float,
    min_sqft: float = 150,
) -> list:
    pixel_sqft = (img_width_ft / W) * (img_height_ft / H)
    min_pixels = max(8, int(min_sqft / pixel_sqft))

    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(
        lawn_mask, connectivity=8
    )

    zones = []
    for i in range(1, num_labels):
        area_px = int(stats[i, cv2.CC_STAT_AREA])
        if area_px < min_pixels:
            continue

        sqft   = round(area_px * pixel_sqft)
        cx_pct = (centroids[i][0] / W) * 100
        cy_pct = (centroids[i][1] / H) * 100

        # Extract and simplify contour
        comp_mask = (labels == i).astype(np.uint8)
        contours, _ = cv2.findContours(
            comp_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if not contours:
            continue

        main_contour = max(contours, key=cv2.contourArea)
        epsilon = 0.012 * cv2.arcLength(main_contour, True)
        approx  = cv2.approxPolyDP(main_contour, epsilon, True)

        polygon = [
            [round(float(pt[0][0]) / W * 100, 2),
             round(float(pt[0][1]) / H * 100, 2)]
            for pt in approx
        ]
        if len(polygon) < 3:
            continue

        zones.append({"label": "", "sqft": sqft, "polygon": polygon, "_cx": cx_pct, "_cy": cy_pct})

    zones.sort(key=lambda z: z["sqft"], reverse=True)
    zones = zones[:6]

    # Assign unique directional labels (largest zone first for priority)
    _assign_labels(zones, lot_cx, lot_cy)

    # Remove internal centroid fields before returning
    for z in zones:
        z.pop("_cx", None)
        z.pop("_cy", None)

    return zones


#  Core processor 

def process(body: dict) -> dict:
    img_b64      = body.get("image_b64", "")
    lot_boundary = body.get("lot_boundary", [])
    img_width_ft = float(body.get("img_width_ft", 486))
    img_height_ft= float(body.get("img_height_ft", 365))
    lot_cx       = float(body.get("lot_cx_pct", 50.0))
    lot_cy       = float(body.get("lot_cy_pct", 50.0))

    # Decode image
    img_bytes = base64.b64decode(img_b64)
    img_array = np.frombuffer(img_bytes, dtype=np.uint8)
    img_bgr   = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
    if img_bgr is None:
        return {"error": "Failed to decode image", "zones": [], "total_sqft": 0}

    H, W = img_bgr.shape[:2]
    print(f"[cv-python] image {W}x{H}, lot_pts={len(lot_boundary)}, "
          f"img={img_width_ft:.0f}x{img_height_ft:.0f}ft")

    lot_mask  = build_lot_mask(lot_boundary, W, H)
    lawn_mask = detect_lawn_mask(img_bgr, lot_mask)
    zones     = extract_zones(lawn_mask, W, H, img_width_ft, img_height_ft, lot_cx, lot_cy)

    total_sqft    = sum(z["sqft"] for z in zones)
    green_pixels  = int(np.sum(lawn_mask > 0))
    lot_pixels    = int(np.sum(lot_mask  > 0))

    print(f"[cv-python] lot_px={lot_pixels} green_px={green_pixels} "
          f"zones={len(zones)} total={total_sqft}sqft")

    # Encode the binary mask as PNG for training data collection.
    # The mask is a small binary image — compresses to ~5–15 KB.
    _, mask_png = cv2.imencode(".png", lawn_mask * 255)
    mask_b64 = base64.b64encode(mask_png.tobytes()).decode()

    return {
        "zones":             zones,
        "total_sqft":        total_sqft,
        "green_pixel_count": green_pixels,
        "lot_pixel_count":   lot_pixels,
        "mask_b64":          mask_b64,
    }


#  Vercel handler 

class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            length  = int(self.headers.get("Content-Length", 0))
            body    = json.loads(self.rfile.read(length))
            result  = process(body)
            payload = json.dumps(result).encode()
            self.send_response(200)
            self.send_header("Content-Type",   "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as exc:
            import traceback
            traceback.print_exc()
            err = json.dumps({"error": str(exc), "zones": [], "total_sqft": 0}).encode()
            self.send_response(500)
            self.send_header("Content-Type",   "application/json")
            self.send_header("Content-Length", str(len(err)))
            self.end_headers()
            self.wfile.write(err)

    def log_message(self, fmt, *args):
        pass   # suppress default request log noise
