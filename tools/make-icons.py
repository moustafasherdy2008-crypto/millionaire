#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يولّد أيقونات التطبيق من شعار اللعبة.

الاستخدام العادي (الأيقونات من العلامة المربعة الموجودة):

    python3 tools/make-icons.py

إذا استبدلت assets/logo.png بشعار جديد وأردت اشتقاق العلامة منه تلقائيًا
(يقصّ سطر الحقوق في الأسفل ثم يأخذ مربعًا حول الرسم):

    python3 tools/make-icons.py --from-logo

ينتج:
    assets/logo-mark.png          العلامة المربعة (1024×1024)
    icons/icon-192.png            أيقونة عادية
    icons/icon-512.png            أيقونة عادية
    icons/icon-maskable-512.png   أيقونة maskable بمنطقة آمنة
    icons/apple-touch-icon.png    180×180 لآيفون

يتطلب Pillow:  pip install pillow
"""
import os
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.exit("Pillow غير مثبت. شغّل: pip install pillow")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
ICONS = os.path.join(ROOT, "icons")
LOGO = os.path.join(ASSETS, "logo.png")
MARK = os.path.join(ASSETS, "logo-mark.png")
NAVY = (10, 16, 36)


def strip_caption(img):
    """يقصّ سطر الحقوق الصغير في أسفل البطاقة (نص فاتح محايد)."""
    w, h = img.size
    px = img.load()
    top = h
    for y in range(h - 1, int(h * 0.88), -1):
        hits = 0
        for x in range(int(w * 0.2), int(w * 0.8), 3):
            r, g, b = px[x, y][:3]
            if (r + g + b) / 3 > 110 and (max(r, g, b) - min(r, g, b)) < 45:
                hits += 1
        if hits > 6:
            top = y
    if top < h - 2:
        return img.crop((0, 0, w, max(1, top - 12)))
    return img


def square_mark(img):
    """مربع حول مركز الرسم مع هامش صغير."""
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = max(0, (h - side) // 2)
    return img.crop((left, top, left + side, top + side))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def make_icon(mark, size, radius_ratio, inset):
    canvas = Image.new("RGB", (size, size), NAVY)
    inner = round(size * (1 - 2 * inset))
    canvas.paste(mark.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    out = canvas.convert("RGBA")
    if radius_ratio:
        out.putalpha(rounded_mask(size, round(size * radius_ratio)))
    return out


if "--from-logo" in sys.argv:
    if not os.path.exists(LOGO):
        sys.exit("لا يوجد assets/logo.png")
    card = strip_caption(Image.open(LOGO).convert("RGB"))
    card.save(LOGO, optimize=True)
    square_mark(card).resize((1024, 1024), Image.LANCZOS).save(MARK, optimize=True)
    print("اشتُقت العلامة من assets/logo.png → assets/logo-mark.png")

if not os.path.exists(MARK):
    sys.exit("لا يوجد assets/logo-mark.png — شغّل مع --from-logo أولًا.")

mark = Image.open(MARK).convert("RGB")
os.makedirs(ICONS, exist_ok=True)

for name, size, radius, inset in [
    ("icon-192.png", 192, 0.22, 0.02),
    ("icon-512.png", 512, 0.22, 0.02),
    ("icon-maskable-512.png", 512, 0.0, 0.12),
    ("apple-touch-icon.png", 180, 0.0, 0.02),
]:
    make_icon(mark, size, radius, inset).save(os.path.join(ICONS, name), optimize=True)
    print("كتب icons/%s (%d×%d)" % (name, size, size))

print("تم. ارفع icons/ وحدّث CACHE_VERSION في sw.js ليصل التحديث للمستخدمين.")
