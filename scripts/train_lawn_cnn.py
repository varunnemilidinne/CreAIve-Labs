#!/usr/bin/env python3
"""
Lawn U-Net Training Script
==========================
Trains a ResNet-34 encoder U-Net for binary grass / not-grass segmentation
on satellite images collected by the auto-measure pipeline.

Quick start (Google Colab — free T4 GPU):
  !pip install torch torchvision supabase pillow tqdm
  !SUPABASE_URL=... SUPABASE_SERVICE_KEY=... python train_lawn_cnn.py

After training you get two files:
  lawn_unet_best.pth   ← PyTorch weights (keep as backup)
  lawn_unet.onnx       ← Upload this to Supabase Storage at
                          lawn-training/models/lawn_unet.onnx
                          The inference endpoint will download it on cold start.
"""

import os, io, json, random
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
IMG_SIZE     = 512      # resize to square for U-Net (must be divisible by 32)
EPOCHS       = 50
BATCH        = 8        # reduce to 4 if running out of VRAM
LR           = 3e-4
DEVICE       = "cuda" if torch.cuda.is_available() else "cpu"

#  Supabase helpers 

def _sb():
    from supabase import create_client
    return create_client(SUPABASE_URL, SUPABASE_KEY)

def list_sample_ids() -> list[str]:
    all_files = []
    limit, offset = 1000, 0
    while True:
        batch = _sb().storage.from_("lawn-training").list(
            "samples", options={"limit": limit, "offset": offset}
        )
        all_files.extend(batch)
        if len(batch) < limit:
            break
        offset += limit

    names = {f["name"] for f in all_files}
    ids = {f["name"].rsplit(".", 1)[0].replace("_mask", "").replace("_meta", "")
           for f in all_files}
    valid = set()
    for sid in ids:
        if f"{sid}.jpg" in names and f"{sid}_mask.png" in names:
            valid.add(sid)
    return sorted(valid)

CACHE_DIR = Path("/content/lawn_cache")

def prefetch_all(ids: list[str]) -> None:
    CACHE_DIR.mkdir(exist_ok=True)
    sb = _sb()
    missing = [s for s in ids if not (CACHE_DIR / f"{s}.jpg").exists()]
    if not missing:
        print(f"All {len(ids)} samples already cached.")
        return
    print(f"Downloading {len(missing)} samples to disk …")
    for i, sid in enumerate(missing):
        img_b  = sb.storage.from_("lawn-training").download(f"samples/{sid}.jpg")
        mask_b = sb.storage.from_("lawn-training").download(f"samples/{sid}_mask.png")
        (CACHE_DIR / f"{sid}.jpg").write_bytes(img_b)
        (CACHE_DIR / f"{sid}_mask.png").write_bytes(mask_b)
        if (i + 1) % 50 == 0:
            print(f"  {i + 1}/{len(missing)} downloaded")
    print("Download complete.")

#  Dataset 

class LawnDataset(Dataset):
    def __init__(self, ids: list, augment: bool):
        self.ids     = ids
        self.augment = augment

    def __len__(self): return len(self.ids)

    def __getitem__(self, idx):
        sid = self.ids[idx]
        img  = Image.open(CACHE_DIR / f"{sid}.jpg").convert("RGB")
        mask = Image.open(CACHE_DIR / f"{sid}_mask.png").convert("L")

        img  = img.resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)
        mask = mask.resize((IMG_SIZE, IMG_SIZE), Image.NEAREST)

        if self.augment:
            img, mask = self._aug(img, mask)

        img_t  = T.Normalize([0.485, 0.456, 0.406],
                              [0.229, 0.224, 0.225])(T.ToTensor()(img))
        mask_t = torch.from_numpy(np.array(mask) > 127).float().unsqueeze(0)
        return img_t, mask_t

    @staticmethod
    def _aug(img, mask):
        if random.random() > 0.5:
            img, mask = TF.hflip(img), TF.hflip(mask)
        if random.random() > 0.5:
            img, mask = TF.vflip(img), TF.vflip(mask)
        angle = random.uniform(-25, 25)
        img   = TF.rotate(img,  angle, interpolation=TF.InterpolationMode.BILINEAR)
        mask  = TF.rotate(mask, angle, interpolation=TF.InterpolationMode.NEAREST)
        img   = T.ColorJitter(brightness=0.35, contrast=0.35,
                               saturation=0.25, hue=0.06)(img)
        return img, mask

#  U-Net (ResNet-34 encoder) 

class _DConv(nn.Module):
    def __init__(self, ic, oc):
        super().__init__()
        self.seq = nn.Sequential(
            nn.Conv2d(ic, oc, 3, padding=1, bias=False), nn.BatchNorm2d(oc), nn.ReLU(True),
            nn.Conv2d(oc, oc, 3, padding=1, bias=False), nn.BatchNorm2d(oc), nn.ReLU(True),
        )
    def forward(self, x): return self.seq(x)

class LawnUNet(nn.Module):
    def __init__(self, pretrained: bool = True):
        super().__init__()
        enc       = models.resnet34(weights="IMAGENET1K_V1" if pretrained else None)
        self.e0   = nn.Sequential(enc.conv1, enc.bn1, enc.relu)  # 64,  H/2
        self.pool = enc.maxpool
        self.e1   = enc.layer1   # 64,  H/4
        self.e2   = enc.layer2   # 128, H/8
        self.e3   = enc.layer3   # 256, H/16
        self.e4   = enc.layer4   # 512, H/32

        self.up4, self.dec4 = nn.ConvTranspose2d(512, 256, 2, 2), _DConv(512, 256)
        self.up3, self.dec3 = nn.ConvTranspose2d(256, 128, 2, 2), _DConv(256, 128)
        self.up2, self.dec2 = nn.ConvTranspose2d(128,  64, 2, 2), _DConv(128,  64)
        self.up1, self.dec1 = nn.ConvTranspose2d( 64,  64, 2, 2), _DConv(128,  64)
        self.up0            = nn.ConvTranspose2d( 64,  32, 2, 2)
        self.dec0           = _DConv(32, 32)
        self.head           = nn.Conv2d(32, 1, 1)

    def forward(self, x):
        e0 = self.e0(x)
        e1 = self.e1(self.pool(e0))
        e2 = self.e2(e1)
        e3 = self.e3(e2)
        e4 = self.e4(e3)
        d  = self.dec4(torch.cat([self.up4(e4), e3], 1))
        d  = self.dec3(torch.cat([self.up3(d),  e2], 1))
        d  = self.dec2(torch.cat([self.up2(d),  e1], 1))
        d  = self.dec1(torch.cat([self.up1(d),  e0], 1))
        d  = self.dec0(self.up0(d))
        return self.head(d)

#  Loss & metrics 

def dice_loss(pred, tgt, eps=1e-6):
    p = torch.sigmoid(pred)
    i = (p * tgt).sum((2, 3))
    u = p.sum((2, 3)) + tgt.sum((2, 3))
    return (1 - (2 * i + eps) / (u + eps)).mean()

def loss_fn(pred, tgt):
    return 0.5 * nn.BCEWithLogitsLoss()(pred, tgt) + 0.5 * dice_loss(pred, tgt)

def iou(pred, tgt, t=0.5):
    p = (torch.sigmoid(pred) > t).float()
    i = (p * tgt).sum()
    return (i / (p.sum() + tgt.sum() - i + 1e-6)).item()

#  Train 

def train():
    print(f"Device: {DEVICE}")

    all_ids = list_sample_ids()
    print(f"Samples found: {len(all_ids)}")
    if len(all_ids) < 100:
        print(f"WARNING: {len(all_ids)} samples is low — aim for 500+ before production training.")
        if len(all_ids) < 20:
            print("Too few samples to train. Measure more properties first.")
            return

    random.shuffle(all_ids)
    prefetch_all(all_ids)
    cut = max(1, int(len(all_ids) * 0.85))
    tr_ids, va_ids = all_ids[:cut], all_ids[cut:]

    tr_dl = DataLoader(LawnDataset(tr_ids, augment=True),  batch_size=BATCH, shuffle=True,  num_workers=0)
    va_dl = DataLoader(LawnDataset(va_ids, augment=False), batch_size=BATCH, shuffle=False, num_workers=0)

    model = LawnUNet(pretrained=True).to(DEVICE)
    opt   = optim.AdamW(model.parameters(), lr=LR, weight_decay=1e-4)
    sched = optim.lr_scheduler.CosineAnnealingLR(opt, T_max=EPOCHS, eta_min=LR / 50)

    best_iou = 0.0
    for epoch in range(1, EPOCHS + 1):
        model.train()
        tr_loss = 0.0
        for imgs, masks in tqdm(tr_dl, desc=f"Epoch {epoch:02d}/{EPOCHS} train", leave=False):
            imgs, masks = imgs.to(DEVICE), masks.to(DEVICE)
            opt.zero_grad()
            l = loss_fn(model(imgs), masks)
            l.backward()
            opt.step()
            tr_loss += l.item()

        model.eval()
        va_iou = 0.0
        with torch.no_grad():
            for imgs, masks in tqdm(va_dl, desc=f"Epoch {epoch:02d}/{EPOCHS} val  ", leave=False):
                va_iou += iou(model(imgs.to(DEVICE)), masks.to(DEVICE))
        va_iou    /= max(1, len(va_dl))
        tr_loss   /= max(1, len(tr_dl))
        sched.step()
        print(f"Epoch {epoch:02d}/{EPOCHS}  loss={tr_loss:.4f}  val_iou={va_iou:.4f}  lr={sched.get_last_lr()[0]:.2e}")

        if va_iou > best_iou:
            best_iou = va_iou
            torch.save(model.state_dict(), "lawn_unet_best.pth")
            print(f"  → New best (IoU {va_iou:.4f}) saved to lawn_unet_best.pth")

    print(f"\nDone. Best val IoU: {best_iou:.4f}")
    print("Exporting to ONNX …")
    model.load_state_dict(torch.load("lawn_unet_best.pth", map_location=DEVICE))
    export_onnx(model)


def export_onnx(model: nn.Module):
    model.eval().to("cpu")
    dummy = torch.randn(1, 3, IMG_SIZE, IMG_SIZE)
    path  = "lawn_unet.onnx"
    torch.onnx.export(
        model, dummy, path,
        input_names=["image"], output_names=["mask_logits"],
        dynamic_axes={"image": {0: "batch"}, "mask_logits": {0: "batch"}},
        opset_version=17,
    )
    size_mb = Path(path).stat().st_size / 1e6
    print(f"Exported: {path}  ({size_mb:.1f} MB)")
    print()
    print("Next step:")
    print("  Upload lawn_unet.onnx to Supabase Storage:")
    print("    bucket: lawn-training")
    print("    path:   models/lawn_unet.onnx")
    print()
    print("  Then the live app will automatically use the CNN model.")


if __name__ == "__main__":
    train()
