#!/usr/bin/env python3
import os, io, random
import numpy as np
from pathlib import Path

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
import torchvision.transforms as T
import torchvision.transforms.functional as TF
from torchvision import models
from PIL import Image
from tqdm import tqdm

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_KEY"]
IMG_SIZE = 512
EPOCHS   = 50
BATCH    = 8
LR       = 3e-4
DEVICE   = "cuda" if torch.cuda.is_available() else "cpu"
CACHE    = Path("/content/lawn_cache")

def _sb():
    from supabase import create_client
    return create_client(SUPABASE_URL, SUPABASE_KEY)

def list_sample_ids():
    sb = _sb()
    all_files, limit, offset = [], 1000, 0
    while True:
        batch = sb.storage.from_("lawn-training").list("samples", options={"limit": limit, "offset": offset})
        all_files.extend(batch)
        if len(batch) < limit:
            break
        offset += limit
    names = {f["name"] for f in all_files}
    ids   = {f["name"].rsplit(".", 1)[0].replace("_mask", "").replace("_meta", "") for f in all_files}
    return sorted(s for s in ids if f"{s}.jpg" in names and f"{s}_mask.png" in names)

def prefetch_all(ids):
    CACHE.mkdir(exist_ok=True)
    sb      = _sb()
    missing = [s for s in ids if not (CACHE / f"{s}.jpg").exists()]
    if not missing:
        print(f"All {len(ids)} samples already on disk.")
        return
    print(f"Downloading {len(missing)} samples to disk …")
    for i, sid in enumerate(missing):
        (CACHE / f"{sid}.jpg").write_bytes(
            sb.storage.from_("lawn-training").download(f"samples/{sid}.jpg"))
        (CACHE / f"{sid}_mask.png").write_bytes(
            sb.storage.from_("lawn-training").download(f"samples/{sid}_mask.png"))
        if (i + 1) % 50 == 0:
            print(f"  {i+1}/{len(missing)}")
    print("Download complete.")

class LawnDataset(Dataset):
    def __init__(self, ids, augment):
        self.ids     = ids
        self.augment = augment

    def __len__(self): return len(self.ids)

    def __getitem__(self, idx):
        sid  = self.ids[idx]
        img  = Image.open(CACHE / f"{sid}.jpg").convert("RGB").resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
        mask = Image.open(CACHE / f"{sid}_mask.png").convert("L").resize((IMG_SIZE, IMG_SIZE), Image.NEAREST)
        if self.augment:
            if random.random() > .5: img, mask = TF.hflip(img), TF.hflip(mask)
            if random.random() > .5: img, mask = TF.vflip(img), TF.vflip(mask)
            a    = random.uniform(-25, 25)
            img  = TF.rotate(img,  a, interpolation=TF.InterpolationMode.BILINEAR)
            mask = TF.rotate(mask, a, interpolation=TF.InterpolationMode.NEAREST)
            img  = T.ColorJitter(.35, .35, .25, .06)(img)
        img_t  = T.Normalize([.485, .456, .406], [.229, .224, .225])(T.ToTensor()(img))
        mask_t = torch.from_numpy(np.array(mask) > 127).float().unsqueeze(0)
        return img_t, mask_t

class _DConv(nn.Module):
    def __init__(self, ic, oc):
        super().__init__()
        self.seq = nn.Sequential(
            nn.Conv2d(ic, oc, 3, padding=1, bias=False), nn.BatchNorm2d(oc), nn.ReLU(True),
            nn.Conv2d(oc, oc, 3, padding=1, bias=False), nn.BatchNorm2d(oc), nn.ReLU(True),
        )
    def forward(self, x): return self.seq(x)

class LawnUNet(nn.Module):
    def __init__(self):
        super().__init__()
        enc = models.resnet34(weights="IMAGENET1K_V1")
        self.e0   = nn.Sequential(enc.conv1, enc.bn1, enc.relu)
        self.pool = enc.maxpool
        self.e1   = enc.layer1
        self.e2   = enc.layer2
        self.e3   = enc.layer3
        self.e4   = enc.layer4
        self.u4, self.d4 = nn.ConvTranspose2d(512, 256, 2, 2), _DConv(512, 256)
        self.u3, self.d3 = nn.ConvTranspose2d(256, 128, 2, 2), _DConv(256, 128)
        self.u2, self.d2 = nn.ConvTranspose2d(128,  64, 2, 2), _DConv(128,  64)
        self.u1, self.d1 = nn.ConvTranspose2d( 64,  64, 2, 2), _DConv(128,  64)
        self.u0          = nn.ConvTranspose2d( 64,  32, 2, 2)
        self.d0          = _DConv(32, 32)
        self.head        = nn.Conv2d(32, 1, 1)

    def forward(self, x):
        e0 = self.e0(x)
        e1 = self.e1(self.pool(e0))
        e2 = self.e2(e1)
        e3 = self.e3(e2)
        e4 = self.e4(e3)
        d  = self.d4(torch.cat([self.u4(e4), e3], 1))
        d  = self.d3(torch.cat([self.u3(d),  e2], 1))
        d  = self.d2(torch.cat([self.u2(d),  e1], 1))
        d  = self.d1(torch.cat([self.u1(d),  e0], 1))
        d  = self.d0(self.u0(d))
        return self.head(d)

def dice_loss(pred, tgt, eps=1e-6):
    p = torch.sigmoid(pred)
    i = (p * tgt).sum((2, 3))
    u = p.sum((2, 3)) + tgt.sum((2, 3))
    return (1 - (2 * i + eps) / (u + eps)).mean()

def loss_fn(pred, tgt):
    return .5 * nn.BCEWithLogitsLoss()(pred, tgt) + .5 * dice_loss(pred, tgt)

def iou(pred, tgt):
    p = (torch.sigmoid(pred) > .5).float()
    i = (p * tgt).sum()
    return (i / (p.sum() + tgt.sum() - i + 1e-6)).item()

def train():
    print(f"Device: {DEVICE}")
    all_ids = list_sample_ids()
    print(f"Samples found: {len(all_ids)}")
    if len(all_ids) < 20:
        print("Too few samples. Collect more first.")
        return

    prefetch_all(all_ids)

    random.shuffle(all_ids)
    cut    = max(1, int(len(all_ids) * 0.85))
    tr_dl  = DataLoader(LawnDataset(all_ids[:cut], True),  batch_size=BATCH, shuffle=True,  num_workers=0)
    va_dl  = DataLoader(LawnDataset(all_ids[cut:], False), batch_size=BATCH, shuffle=False, num_workers=0)

    model = LawnUNet().to(DEVICE)
    opt   = optim.AdamW(model.parameters(), lr=LR, weight_decay=1e-4)
    sched = optim.lr_scheduler.CosineAnnealingLR(opt, T_max=EPOCHS, eta_min=LR / 50)
    best  = 0.0

    for epoch in range(1, EPOCHS + 1):
        model.train(); tl = 0
        for imgs, masks in tqdm(tr_dl, desc=f"Epoch {epoch:02d}/{EPOCHS} train", leave=False):
            imgs, masks = imgs.to(DEVICE), masks.to(DEVICE)
            opt.zero_grad()
            l = loss_fn(model(imgs), masks)
            l.backward(); opt.step(); tl += l.item()

        model.eval(); vi = 0
        with torch.no_grad():
            for imgs, masks in va_dl:
                vi += iou(model(imgs.to(DEVICE)), masks.to(DEVICE))
        vi /= max(1, len(va_dl)); tl /= max(1, len(tr_dl)); sched.step()
        print(f"Epoch {epoch:02d}/{EPOCHS}  loss={tl:.4f}  val_iou={vi:.4f}  lr={sched.get_last_lr()[0]:.2e}")
        if vi > best:
            best = vi
            torch.save(model.state_dict(), "lawn_unet_best.pth")
            print(f"  → New best IoU {vi:.4f}")

    print(f"\nDone. Best val IoU: {best:.4f}")
    print("Exporting to ONNX …")
    model.load_state_dict(torch.load("lawn_unet_best.pth", map_location=DEVICE))
    model.eval().cpu()
    torch.onnx.export(
        model, torch.randn(1, 3, IMG_SIZE, IMG_SIZE), "lawn_unet.onnx",
        input_names=["image"], output_names=["mask_logits"],
        dynamic_axes={"image": {0: "batch"}, "mask_logits": {0: "batch"}},
        opset_version=17,
    )
    from pathlib import Path
    size_mb = Path("lawn_unet.onnx").stat().st_size / 1e6
    print(f"Exported: lawn_unet.onnx ({size_mb:.1f} MB)")
    print("\nNext: upload lawn_unet.onnx to Supabase Storage → lawn-training/models/lawn_unet.onnx")

if __name__ == "__main__":
    train()
