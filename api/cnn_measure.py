"""
CNN Lawn Detector — Vercel serverless function.
Endpoint: POST /api/cnn_measure

Uses a custom-trained U-Net (ResNet-34 encoder) exported to ONNX.
The model is downloaded from Supabase Storage on cold start and cached
in /tmp for the lifetime of the function instance.

Request / response schema is identical to /api/cv_measure so the
TypeScript caller can switch endpoints with a single string change.

Falls back to color-threshold rules if the model file is not yet uploaded.
"""

from http.server import BaseHTTPRequestHandler
import json, base64, os, io, time
import numpy as np
import cv2

#  Model cache 

_MODEL_PATH  = "/tmp/lawn_unet.onnx"
_MODEL_URL   = None   # set lazily from env
_ort_session = None   # cached across warm invocations

IMG_SIZE = 512        # must match training

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD  = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def _get_model_url() -> str | None:
    sb_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "")
    if not sb_url:
        return None
    # Public URL for the model file (bucket must be public, or use signed URL)
    return f"{sb_url}/storage/v1/object/public/lawn-training/models/lawn_unet.onnx"


def _load_model():
    global _ort_session
    if _ort_session is not None:
        return _ort_session

    model_url = _get_model_url()
    if not model_url:
        return None

    # Download if not already in /tmp
    if not os.path.exists(_MODEL_PATH):
        import urllib.request
        try:
            t0 = time.time()
            urllib.request.urlretrieve(model_url, _MODEL_PATH)
            print(f"[cnn] model downloaded in {time.time()-t0:.1f}s  ({os.path.getsize(_MODEL_PATH)//1_000_000} MB)")
        except Exception as e:
            print(f"[cnn] model download failed: {e}")
            return None

    try:
        import onnxruntime as ort
        opts = ort.SessionOptions()
        opts.inter_op_num_threads = 2
        opts.intra_op_num_threads = 2
        _ort_session = ort.InferenceSession(_MODEL_PATH, sess_options=opts, providers=["CPUExecutionProvider"])
        print("[cnn] ONNX model loaded")
        return _ort_session
    except Exception as e:
        print(f"[cnn] ONNX load failed: {e}")
        return None


#  Preprocessing 

def preprocess(img_bgr: np.ndarray) -> np.ndarray:
    img = cv2.resize(img_bgr, (IMG_SIZE, IMG_SIZE), interpolation=cv2.INTER_LINEAR)
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    img = (img - MEAN) / STD
    return img.transpose(2, 0, 1)[None]   # (1, 3, H, W)


#  OpenCV fallback (same logic as cv_measure.py) 

def _opencv_mask(img_bgr: np.ndarray, lot_mask: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2Lab)
    h = hsv[:,:,0].astype(np.float32)
    s = hsv[:,:,1].astype(np.float32)
    v = hsv[:,:,2].astype(np.float32)
    L = lab[:,:,0].astype(np.float32)
    a = lab[:,:,1].astype(np.float32) - 128.0
    b = lab[:,:,2].astype(np.float32) - 128.0
    B = img_bgr[:,:,0].astype(np.float32)
    G = img_bgr[:,:,1].astype(np.float32)
    R = img_bgr[:,:,2].astype(np.float32)
    exg = (2*G - R - B) / (R + G + B + 1e-6)

    summer_green  = (h>=35)&(h<=95)&(s>=30)&(v>=40)&(v<=220)
    lab_green     = (a<-8)&(L>30)&(L<210)
    winter_grass  = (a>-12)&(a<18)&(b>8)&(b<40)&(L>50)&(L<185)&(s<130)
    shadow_grass  = (v>=15)&(v<55)&(s>=12)&(((h>=35)&(h<=105))|(a<-3))
    exg_pos       = exg > 0.04

    vegetation = summer_green|lab_green|winter_grass|shadow_grass|(exg_pos&(v>35))

    deep_shadow = v < 15
    glare       = (v>228)&(s<45)
    pavement    = (s<20)&(v>55)&(v<205)
    red_roof    = ((h<12)|(h>168))&(s>75)
    water       = (h>100)&(h<142)&(s>55)
    bare_dirt   = (h>=10)&(h<=30)&(s>=55)&(v>15)&(v<165)&(exg<-0.12)

    raw = (vegetation & ~(deep_shadow|glare|pavement|red_roof|water|bare_dirt) & (lot_mask>0)).astype(np.uint8)
    ko  = cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5))
    kc  = cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(19,19))
    cleaned = cv2.morphologyEx(raw, cv2.MORPH_OPEN,  ko)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kc)
    return cleaned


#  Shared helpers (copied from cv_measure.py) 

def build_lot_mask(boundary_pct, W, H):
    mask = np.zeros((H, W), dtype=np.uint8)
    if len(boundary_pct) < 3:
        mask[:] = 1
        return mask
    pts = np.array([[int(x/100*(W-1)), int(y/100*(H-1))] for x,y in boundary_pct], dtype=np.int32)
    cv2.fillPoly(mask, [pts], 1)
    return mask


def _direction_candidates(dy, dx):
    if abs(dy) >= abs(dx):
        if dy > 0:
            return ["Front lawn", "Front side lawn", "South lawn", "Front corner"]
        return ["Back lawn", "Back side lawn", "North lawn", "Back corner"]
    if dx > 0:
        return ["Right side yard", "Right lawn", "Side yard", "East lawn"]
    return ["Left side yard", "Left lawn", "Side yard", "West lawn"]


def _assign_labels(zones, lot_cx, lot_cy):
    used = set()
    for z in zones:
        dy, dx = z["_cy"] - lot_cy, z["_cx"] - lot_cx
        label = next((c for c in _direction_candidates(dy, dx) if c not in used), None)
        if label is None:
            label = f"Lawn area {len(used)+1}"
        z["label"] = label
        used.add(label)


def extract_zones(lawn_mask, W, H, img_width_ft, img_height_ft, lot_cx, lot_cy, min_sqft=150):
    pixel_sqft = (img_width_ft / W) * (img_height_ft / H)
    min_px = max(8, int(min_sqft / pixel_sqft))
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(lawn_mask, connectivity=8)
    zones = []
    for i in range(1, num_labels):
        area_px = int(stats[i, cv2.CC_STAT_AREA])
        if area_px < min_px:
            continue
        sqft   = round(area_px * pixel_sqft)
        cx_pct = (centroids[i][0] / W) * 100
        cy_pct = (centroids[i][1] / H) * 100
        comp   = (labels == i).astype(np.uint8)
        cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue
        mc  = max(cnts, key=cv2.contourArea)
        eps = 0.012 * cv2.arcLength(mc, True)
        approx = cv2.approxPolyDP(mc, eps, True)
        poly = [[round(float(p[0][0])/W*100,2), round(float(p[0][1])/H*100,2)] for p in approx]
        if len(poly) < 3:
            continue
        zones.append({"label":"","sqft":sqft,"polygon":poly,"_cx":cx_pct,"_cy":cy_pct})
    zones.sort(key=lambda z: z["sqft"], reverse=True)
    zones = zones[:6]
    _assign_labels(zones, lot_cx, lot_cy)
    for z in zones:
        z.pop("_cx", None); z.pop("_cy", None)
    return zones


#  Core processor 

def process(body: dict) -> dict:
    img_b64       = body.get("image_b64", "")
    lot_boundary  = body.get("lot_boundary", [])
    img_width_ft  = float(body.get("img_width_ft", 486))
    img_height_ft = float(body.get("img_height_ft", 365))
    lot_cx        = float(body.get("lot_cx_pct", 50.0))
    lot_cy        = float(body.get("lot_cy_pct", 50.0))

    img_bgr = cv2.imdecode(np.frombuffer(base64.b64decode(img_b64), dtype=np.uint8), cv2.IMREAD_COLOR)
    if img_bgr is None:
        return {"error": "Failed to decode image", "zones": [], "total_sqft": 0}

    H, W = img_bgr.shape[:2]
    lot_mask = build_lot_mask(lot_boundary, W, H)

    #  Try CNN first 
    session  = _load_model()
    method   = "cnn"

    if session:
        try:
            inp       = preprocess(img_bgr)
            logits    = session.run(None, {"image": inp})[0]       # (1,1,512,512)
            prob      = 1 / (1 + np.exp(-logits[0, 0]))            # sigmoid → (512,512)
            mask_512  = (prob > 0.45).astype(np.uint8)
            lawn_mask_raw = cv2.resize(mask_512, (W, H), interpolation=cv2.INTER_NEAREST)
            lawn_mask = (lawn_mask_raw & (lot_mask > 0)).astype(np.uint8)
            # Light morphological cleanup (CNN output is already smooth)
            kc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
            lawn_mask = cv2.morphologyEx(lawn_mask, cv2.MORPH_CLOSE, kc)
        except Exception as e:
            print(f"[cnn] inference error: {e} — falling back to OpenCV")
            lawn_mask = _opencv_mask(img_bgr, lot_mask)
            method    = "opencv-fallback"
    else:
        print("[cnn] model not available — using OpenCV")
        lawn_mask = _opencv_mask(img_bgr, lot_mask)
        method    = "opencv-fallback"

    zones        = extract_zones(lawn_mask, W, H, img_width_ft, img_height_ft, lot_cx, lot_cy)
    total_sqft   = sum(z["sqft"] for z in zones)
    green_pixels = int(np.sum(lawn_mask > 0))
    lot_pixels   = int(np.sum(lot_mask  > 0))

    _, mask_png = cv2.imencode(".png", lawn_mask * 255)
    mask_b64    = base64.b64encode(mask_png.tobytes()).decode()

    print(f"[{method}] lot_px={lot_pixels} green_px={green_pixels} zones={len(zones)} total={total_sqft}sqft")

    return {
        "zones":             zones,
        "total_sqft":        total_sqft,
        "green_pixel_count": green_pixels,
        "lot_pixel_count":   lot_pixels,
        "mask_b64":          mask_b64,
        "method":            method,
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
            import traceback; traceback.print_exc()
            err = json.dumps({"error": str(exc), "zones": [], "total_sqft": 0}).encode()
            self.send_response(500)
            self.send_header("Content-Type",   "application/json")
            self.send_header("Content-Length", str(len(err)))
            self.end_headers()
            self.wfile.write(err)

    def log_message(self, fmt, *args): pass
