import json
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

root = r'E:\广东废水\github'
out = os.path.join(root, 'ims', 'public', 'assets', 'archive')
os.makedirs(out, exist_ok=True)
snap = json.load(open(os.path.join(root, 'scripts', 'state.json'), encoding='utf-8'))
companies = snap['data']['data']['companies']
print('companies', len(companies), companies[0]['name'])

W, H = 512, 680
mono = ImageFont.truetype(r'C:\Windows\Fonts\consola.ttf', 20)
mono_b = ImageFont.truetype(r'C:\Windows\Fonts\consolab.ttf', 24)
zh = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 22)
zh_b = ImageFont.truetype(r'C:\Windows\Fonts\msyhbd.ttc', 44)
zh_l = ImageFont.truetype(r'C:\Windows\Fonts\msyhbd.ttc', 26)


def lerp(a, b, t):
    return a + (b - a) * t


def rgb(hex):
    return tuple(int(hex[i:i + 2], 16) for i in (1, 3, 5))


for idx, row in enumerate(companies):
    seed = idx * 7919 + 137
    tone = ['#9b7dff', '#5dc7ff', '#4be0d0', '#ffb86b'][idx % 4]
    c = rgb(tone)
    dark = tuple(max(5, int(v * 0.11)) for v in c)
    img = Image.new('RGB', (W, H), (8, 8, 16))
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        base = (int(lerp(10, dark[0], t * 0.9)), int(lerp(10, dark[1], t * 0.9)), int(lerp(18, dark[2], t * 0.9)))
        draw.line((0, y, W, y), fill=base)
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gx = 120 + (seed % 260)
    gy = 190 + (seed % 180)
    gd.ellipse((gx - 210, gy - 210, gx + 210, gy + 210), fill=(*c, 70))
    gd.ellipse((gx - 100, gy - 100, gx + 100, gy + 100), fill=(*c, 55))
    glow = glow.filter(ImageFilter.GaussianBlur(52))
    img = Image.alpha_composite(img.convert('RGBA'), glow)
    draw = ImageDraw.Draw(img)
    horizon = 380
    for i in range(-7, 8):
        draw.line((W / 2 + i * 24, horizon, W / 2 + i * 155, H), fill=(*c, 26), width=1)
    for j in range(1, 11):
        y = int(horizon + (H - horizon) * (j / 11) ** 1.55)
        draw.line((0, y, W, y), fill=(*c, 20), width=1)
    blocks = [(60, 230, 150, 420), (160, 180, 270, 420), (280, 260, 370, 420), (380, 210, 465, 420)]
    for k, (x1, y1, x2, y2) in enumerate(blocks):
        offset = ((seed >> (k * 3)) % 34) - 17
        y1 += offset
        draw.rectangle((x1, y1, x2, y2), fill=(12, 14, 26, 220), outline=(*c, 120), width=2)
        for wy in range(y1 + 22, y2 - 14, 28):
            for wx in range(x1 + 16, x2 - 16, 26):
                if (wx + wy + seed) % 5 != 0:
                    draw.rectangle((wx, wy, wx + 10, wy + 13), fill=(*c, 70))
    for k in range(3):
        x = 96 + k * 150 + (seed % 21)
        top = 130 + (seed >> k) % 90
        draw.rectangle((x, top, x + 38, 420), fill=(18, 20, 34, 235), outline=(*c, 130), width=2)
        draw.ellipse((x, top - 12, x + 38, top + 12), fill=(25, 28, 46, 235), outline=(*c, 140), width=2)
        draw.line((x + 19, top - 12, x + 19, top - 46), fill=(*c, 130), width=2)
    draw.rectangle((0, 420, W, 424), fill=(*c, 150))
    draw.line((28, 38, 120, 38), fill=(*c, 160), width=2)
    draw.text((28, 52), f'NO. {idx + 1:02d}  /  DOSSIER', font=mono, fill=(232, 232, 255, 210))
    draw.text((W - 150, 52), row.get('status', '')[:8], font=zh, fill=(*c, 210))
    draw.rectangle((0, 470, W, H), fill=(7, 8, 16, 220))
    draw.line((28, 470, W - 28, 470), fill=(*c, 120), width=1)
    name = row['name']
    draw.text((28, 494), name, font=zh_b if len(name) <= 10 else zh_l, fill=(245, 245, 255, 240))
    draw.text((28, 554), f"{row.get('zone', '')} · {row.get('type', '')}", font=zh, fill=(190, 190, 215, 220))
    draw.text((28, 594), f"{row['id']}  |  {row.get('status', '')}", font=mono_b, fill=(*c, 220))
    draw.rectangle((28, 636, 180, 640), fill=(*c, 190))
    draw.text((210, 622), 'ARCHIVE / 01', font=mono, fill=(180, 180, 205, 170))
    img.convert('RGB').save(os.path.join(out, f'card-{idx + 1:02d}.webp'), 'WEBP', quality=84)
print('generated', len(companies))
