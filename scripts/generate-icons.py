import sys
from PIL import Image, ImageDraw
out = sys.argv[1]
def hanger(size, fg, bg, scale=1.0, width_ratio=0.035):
    S = size * 4
    img = Image.new('RGBA', (S, S), bg)
    d = ImageDraw.Draw(img)
    w = int(S * width_ratio * scale)
    cx, cy = S / 2, S * 0.53
    u = S * 0.30 * scale
    # hook: arc above center
    r = u * 0.22
    hook_cx, hook_cy = cx - w / 2, cy - u * 0.62
    d.arc([hook_cx - r, hook_cy - r, hook_cx + r, hook_cy + r], start=150, end=450, fill=fg, width=w)
    neck_top = (hook_cx + w / 2, hook_cy + r - w)
    neck_bot = (cx, cy - u * 0.18)
    d.line([(cx, hook_cy + r - w / 2), neck_bot], fill=fg, width=w)
    left = (cx - u * 1.05, cy + u * 0.55)
    right = (cx + u * 1.05, cy + u * 0.55)
    d.line([neck_bot, left], fill=fg, width=w, joint='curve')
    d.line([neck_bot, right], fill=fg, width=w, joint='curve')
    d.line([left, right], fill=fg, width=w)
    for p in (neck_bot, left, right):
        d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=fg)
    return img.resize((size, size), Image.LANCZOS)
ink, paper = (34, 34, 34, 255), (250, 249, 246, 255)
clear = (0, 0, 0, 0)
hanger(1024, paper, ink).convert('RGB').save(f'{out}/icon.png')
hanger(512, ink, clear, scale=1.3, width_ratio=0.03).save(f'{out}/splash-icon.png')
hanger(1024, paper, clear, scale=0.62).save(f'{out}/android-icon-foreground.png')
Image.new('RGB', (1024, 1024), ink[:3]).save(f'{out}/android-icon-background.png')
hanger(1024, (255, 255, 255, 255), clear, scale=0.62).save(f'{out}/android-icon-monochrome.png')
hanger(48, ink, paper).save(f'{out}/favicon.png')
