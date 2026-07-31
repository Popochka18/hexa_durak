#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════
# Гекса-Дурак · ГЕНЕРАТОР PNG-КАРТ
#
# Рисует все 92 карты в каждой из шести колод: 6 мастей × 15 рангов,
# лицо джокера и рубашку. Формы мастей — те же контуры, что и в
# векторной версии (js/cards.js), поэтому растр и интерфейс совпадают.
#
#   python3 tools/make_cards.py            # все колоды
#   python3 tools/make_cards.py classic    # только одну
#
# Итог: assets/cards/<колода>/<масть>_<ранг>.png, joker.png, back.png
# ═══════════════════════════════════════════════════════════════════════

import math, os, re, sys
from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT  = os.path.join(ROOT, 'assets', 'cards')

W, H = 280, 406           # итоговый размер карты (соотношение 1.45)
SS   = 3                  # суперсэмплинг: рисуем крупнее, потом ужимаем
SW, SH = W * SS, H * SS

FONT_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
FONT_REG  = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'

SUITS = ['wheels', 'crowns', 'spades', 'crosses', 'diamonds', 'hearts']
RANKS = list(range(1, 16))                      # 1..10, В, Б, Д, К, Т
LABEL = {11: 'В', 12: 'Б', 13: 'Д', 14: 'К', 15: 'Т'}
NAME  = {12: 'БАШНЯ'}                           # подпись только у Башни

def lbl(r): return LABEL.get(r, str(r))

# ── Палитры: те же значения, что в css/cards.css ─────────────────────

THEMES = {
 'classic': dict(
    face=('#f4ead4', '#e0d0af'), edge='#b9a273', ink='#241d15',
    frame='#7a5c2a', frame_a=0.34, gild='#a8862f',
    suit=dict(wheels='#7a5320', crowns='#a8862f', spades='#1c1c20',
              crosses='#24271f', diamonds='#a8201f', hearts='#b62a26', joker='#6b3fa0'),
    back=('#6d1620', '#370a10'), back_frame='#d6b260', pattern='lattice'),

 'steampunk': dict(
    face=('#e9d8b0', '#c7ad7e'), edge='#8a6a3d', ink='#3a2a17',
    frame='#5c3e1a', frame_a=0.42, gild='#c98a3a',
    suit=dict(wheels='#8a5a1e', crowns='#b07a24', spades='#2e2620',
              crosses='#3b3228', diamonds='#a5401c', hearts='#9c3320', joker='#2e7d6a'),
    back=('#6b3a1c', '#241105'), back_frame='#ffb45a', pattern='rivets'),

 'fantasy': dict(
    face=('#2c2c36', '#191921'), edge='#4a4658', ink='#d3cabb',
    frame='#b4aadc', frame_a=0.20, gild='#9a7fd0',
    suit=dict(wheels='#8fa2b8', crowns='#c9a94a', spades='#dcd6ca',
              crosses='#a9bd97', diamonds='#c4453c', hearts='#d2564a', joker='#b98cff'),
    back=('#191426', '#06040b'), back_frame='#9a7fd0', pattern='sigils'),

 'royal': dict(
    face=('#f8f1de', '#e7dbbc'), edge='#a9924f', ink='#1b2340',
    frame='#1e2d5f', frame_a=0.30, gild='#c9a227',
    suit=dict(wheels='#6b4e9e', crowns='#b8912a', spades='#1b2340',
              crosses='#24406a', diamonds='#a3162a', hearts='#b32233', joker='#7a1f5c'),
    back=('#1a2c56', '#080e22'), back_frame='#c9a227', pattern='damask'),

 'tarot': dict(
    face=('#efe4c6', '#d8c69f'), edge='#9c8248', ink='#3a2b1c',
    frame='#785028', frame_a=0.36, gild='#b8892f',
    suit=dict(wheels='#2f6f6a', crowns='#b8892f', spades='#2b2418',
              crosses='#4a5a2e', diamonds='#9c3a1e', hearts='#a83a2c', joker='#6a3d9a'),
    back=('#241c4e', '#0a0619'), back_frame='#b8892f', pattern='stars'),

 'minimal': dict(
    face=('#f6f6f3', '#e8e8e3'), edge='#c2c2bc', ink='#14161a',
    frame='#000000', frame_a=0.13, gild='#6b7280',
    suit=dict(wheels='#52525b', crowns='#7a6a3d', spades='#18181b',
              crosses='#3f3f46', diamonds='#b91c1c', hearts='#dc2626', joker='#2563eb'),
    back=('#2a2c31', '#121316'), back_frame='#ffffff', pattern='grid'),
}

def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def mix(c1, c2, t):
    return tuple(round(a + (b - a) * t) for a, b in zip(c1, c2))

# ═══ Разбор SVG-контуров ═══════════════════════════════════════════════
# Поддержаны M/L/H/V/C/S/Z в обоих регистрах — этого хватает на все
# формы мастей. Кривые дробятся на отрезки, дальше заливается полигон.

TOK = re.compile(r'([MmLlHhVvCcSsZz])|(-?\d*\.?\d+(?:e-?\d+)?)')

def parse_path(d, steps=26):
    """SVG-контур → список замкнутых полигонов в координатах 0..100."""
    toks = [(m.group(1), m.group(2)) for m in TOK.finditer(d)]
    polys, cur = [], []
    x = y = sx = sy = 0.0
    px = py = 0.0          # опорная точка для гладкой кривой S
    cmd = None
    i = 0

    def num():
        nonlocal i
        while toks[i][1] is None:
            i += 1
        v = float(toks[i][1]); i += 1
        return v

    def bez(x0, y0, x1, y1, x2, y2, x3, y3):
        for s in range(1, steps + 1):
            t = s / steps; u = 1 - t
            cur.append((u*u*u*x0 + 3*u*u*t*x1 + 3*u*t*t*x2 + t*t*t*x3,
                        u*u*u*y0 + 3*u*u*t*y1 + 3*u*t*t*y2 + t*t*t*y3))

    while i < len(toks):
        if toks[i][0]:
            cmd = toks[i][0]; i += 1
            if cmd in 'Zz':
                if len(cur) > 2: polys.append(cur)
                cur = []; x, y = sx, sy
                continue
        if i >= len(toks):
            break
        rel = cmd.islower()
        c = cmd.upper()

        if c == 'M':
            nx, ny = num(), num()
            x, y = (x + nx, y + ny) if rel else (nx, ny)
            if len(cur) > 2: polys.append(cur)
            cur = [(x, y)]; sx, sy = x, y
            cmd = 'l' if rel else 'L'          # дальше пары трактуются как L
            px, py = x, y
        elif c == 'L':
            nx, ny = num(), num()
            x, y = (x + nx, y + ny) if rel else (nx, ny)
            cur.append((x, y)); px, py = x, y
        elif c == 'H':
            nx = num(); x = x + nx if rel else nx
            cur.append((x, y)); px, py = x, y
        elif c == 'V':
            ny = num(); y = y + ny if rel else ny
            cur.append((x, y)); px, py = x, y
        elif c == 'C':
            a, b, cc, dd, e, f = (num() for _ in range(6))
            if rel: a, b, cc, dd, e, f = x+a, y+b, x+cc, y+dd, x+e, y+f
            bez(x, y, a, b, cc, dd, e, f)
            px, py = cc, dd; x, y = e, f
        elif c == 'S':
            cc, dd, e, f = (num() for _ in range(4))
            if rel: cc, dd, e, f = x+cc, y+dd, x+e, y+f
            a, b = 2*x - px, 2*y - py
            bez(x, y, a, b, cc, dd, e, f)
            px, py = cc, dd; x, y = e, f
        else:
            num()
    if len(cur) > 2: polys.append(cur)
    return polys

# ═══ Формы мастей (те же, что в js/cards.js) ═══════════════════════════

def gear_poly(cx, cy, ro, ri, teeth):
    step = 2*math.pi/teeth; ow = step*0.17; iw = step*0.17
    pts = []
    for k in range(teeth):
        a = -math.pi/2 + k*step
        for r, ang in ((ro, a-ow), (ro, a+ow), (ri, a+step/2-iw), (ri, a+step/2+iw)):
            pts.append((cx + math.cos(ang)*r, cy + math.sin(ang)*r))
    return pts

def star_poly(cx, cy, ro, ri, points):
    step = 2*math.pi/points
    pts = []
    for k in range(points):
        a = -math.pi/2 + k*step
        pts.append((cx + math.cos(a)*ro, cy + math.sin(a)*ro))
        pts.append((cx + math.cos(a+step/2)*ri, cy + math.sin(a+step/2)*ri))
    return pts

SPADE = ('M50 6C50 6 16 33 16 55c0 13 9 22 20 22 6 0 11-2 14-6-2 13-6 20-14 25h28'
         'c-8-5-12-12-14-25 3 4 8 6 14 6 11 0 20-9 20-22C84 33 50 6 50 6Z')
HEART = ('M50 93C50 93 9 62 9 37 9 21 21 11 34 11c8 0 13 4 16 9 3-5 8-9 16-9 13 0 25 10 25 26'
         ' 0 25-41 56-41 56Z')
DIAMOND = 'M50 5 87 50 50 95 13 50Z'
CLUB_STEM = 'M45 58c1 16-2 27-9 36h28c-7-9-10-20-9-36Z'
CROWN_BODY = 'M12 60 5 21l25 18L50 8l20 31 25-18-7 39Z'

# Каждая масть — список операций: ('fill', полигоны) или ('hole', полигоны)
def glyph_ops(name):
    if name == 'spades':   return [('fill', parse_path(SPADE))]
    if name == 'hearts':   return [('fill', parse_path(HEART))]
    if name == 'diamonds': return [('fill', parse_path(DIAMOND))]
    if name == 'crosses':
        ops = [('circle', (50, 28, 19)), ('circle', (27, 60, 19)), ('circle', (73, 60, 19)),
               ('fill', parse_path(CLUB_STEM))]
        return ops
    if name == 'crowns':
        return [('fill', parse_path(CROWN_BODY)),
                ('rect', (11, 68, 78, 13)),
                ('circle', (5, 17, 6)), ('circle', (50, 5, 6)), ('circle', (95, 17, 6))]
    if name == 'wheels':
        return [('fill', [gear_poly(50, 50, 47, 34, 9)]),
                ('hole', [[(50 + math.cos(a*math.pi/50)*15, 50 + math.sin(a*math.pi/50)*15)
                           for a in range(100)]]),
                ('circle', (50, 50, 7))]
    if name == 'joker':
        return [('fill', [star_poly(50, 50, 47, 17, 8)]),
                ('ring', (50, 50, 8, 4))]
    raise ValueError(name)

_glyph_cache = {}

def glyph_mask(name, size):
    """Маска знака масти размером size×size (режим L)."""
    key = (name, size)
    if key in _glyph_cache:
        return _glyph_cache[key]
    pad = 4
    big = size * 2                     # рисуем вдвое крупнее ради сглаживания
    m = Image.new('L', (big + pad*2, big + pad*2), 0)
    d = ImageDraw.Draw(m)
    k = big / 100.0
    def P(pts): return [(pad + x*k, pad + y*k) for x, y in pts]
    for op, val in glyph_ops(name):
        if op == 'fill':
            for poly in val: d.polygon(P(poly), fill=255)
        elif op == 'hole':
            for poly in val: d.polygon(P(poly), fill=0)
        elif op == 'circle':
            cx, cy, r = val
            d.ellipse([pad + (cx-r)*k, pad + (cy-r)*k, pad + (cx+r)*k, pad + (cy+r)*k], fill=255)
        elif op == 'rect':
            x, y, w, h = val
            d.rounded_rectangle([pad + x*k, pad + y*k, pad + (x+w)*k, pad + (y+h)*k],
                                radius=3*k, fill=255)
        elif op == 'ring':
            cx, cy, r, lw = val
            d.ellipse([pad + (cx-r)*k, pad + (cy-r)*k, pad + (cx+r)*k, pad + (cy+r)*k],
                      outline=0, width=max(1, int(lw*k)))
    m = m.resize((size + pad, size + pad), Image.LANCZOS)
    _glyph_cache[key] = m
    return m

def tint(mask, color):
    """Маска + цвет → RGBA-картинка."""
    img = Image.new('RGBA', mask.size, color + (0,))
    img.putalpha(mask)
    return img

# ═══ Подложка карты ════════════════════════════════════════════════════

def gradient(size, c1, c2, angle_deg):
    """Линейный градиент: считаем мелким и растягиваем — он всё равно гладкий."""
    gw, gh = 64, 92
    g = Image.new('RGB', (gw, gh))
    px = g.load()
    a = math.radians(angle_deg)
    dx, dy = math.sin(a), -math.cos(a)
    proj = [(x*dx + y*dy) for y in (0, gh-1) for x in (0, gw-1)]
    lo, hi = min(proj), max(proj)
    for y in range(gh):
        for x in range(gw):
            t = ((x*dx + y*dy) - lo) / (hi - lo or 1)
            px[x, y] = mix(c1, c2, t)
    return g.resize(size, Image.BICUBIC)

def radial_highlight(size, cx, cy, r, strength):
    gw, gh = 64, 92
    g = Image.new('L', (gw, gh), 0)
    px = g.load()
    for y in range(gh):
        for x in range(gw):
            dx = (x/gw - cx) / r
            dy = (y/gh - cy) / r
            d = math.hypot(dx, dy)
            px[x, y] = max(0, min(255, int(255 * strength * max(0.0, 1 - d*d))))
    return g.resize(size, Image.BICUBIC)

_patina = None
def patina(size):
    """Общая для всех карт сепия-крапина: карты — старые артефакты."""
    global _patina
    if _patina is None or _patina.size != size:
        # Зерно намеренно крупное: субпиксельный шум PNG не жмёт (76 КБ
        # против 20 КБ на карту), а на размере карты он всё равно не виден.
        n = Image.effect_noise(size, 26).filter(ImageFilter.GaussianBlur(SS * 2.0))
        _patina = n
    return _patina

def rounded_mask(size, radius):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0]-1, size[1]-1], radius=radius, fill=255)
    return m

def card_base(th):
    """Фон, кант и внутренняя рамка — одинаковы для всех карт колоды."""
    size = (SW, SH)
    radius = int(SW * 0.075)
    base = gradient(size, rgb(th['face'][0]), rgb(th['face'][1]), 160)

    # блик от лампы
    hi = radial_highlight(size, 0.32, 0.22, 0.62, 0.16)
    base = Image.composite(Image.new('RGB', size, (255, 255, 255)), base, hi.point(lambda v: v // 2))

    # Патина. Нейтраль множителя — 255, а не 128: иначе умножение просто
    # гасит лицо вдвое и вся колода уходит в грязь.
    p = patina(size).point(lambda v: 246 + (v - 128) * 0.09)
    sep = Image.merge('RGB', (p,
                              p.point(lambda v: int(v * 0.985)),
                              p.point(lambda v: int(v * 0.955))))
    base = ImageChops.multiply(base, sep)

    d = ImageDraw.Draw(base, 'RGBA')
    # кант
    d.rounded_rectangle([0, 0, SW-1, SH-1], radius=radius,
                        outline=rgb(th['edge']), width=max(2, SS))
    # резная внутренняя рамка
    ins = int(SW * 0.045)
    d.rounded_rectangle([ins, ins, SW-1-ins, SH-1-ins], radius=int(SW*0.04),
                        outline=rgb(th['frame']) + (int(255*th['frame_a']),), width=max(2, SS))
    return base, radius

# ═══ Лицо карты ════════════════════════════════════════════════════════

_font_cache = {}
def font(path, size):
    key = (path, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(path, size)
    return _font_cache[key]

def corner_tile(th, suit, rank, is_joker=False):
    """Уголок: ранг и маленький знак масти под ним."""
    col = rgb(th['suit'][suit if not is_joker else 'joker'])
    text = 'ДЖ' if is_joker else lbl(rank)
    fs = int(SW * 0.27) if len(text) == 1 else int(SW * 0.155)
    f = font(FONT_BOLD, fs)
    pip = int(SW * 0.17)
    gm = glyph_mask('joker' if is_joker else suit, pip)

    tmp = Image.new('RGBA', (SW, SH), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.text((0, 0), text, font=f, fill=col + (255,))
    bb = tmp.getbbox()
    tw = bb[2] - bb[0]; thh = bb[3] - bb[1]

    cw_ = max(tw, gm.size[0])
    tile = Image.new('RGBA', (cw_, thh + int(SW*0.02) + gm.size[1]), (0, 0, 0, 0))
    tile.paste(tmp.crop(bb), ((cw_ - tw)//2, 0), tmp.crop(bb))
    tile.alpha_composite(tint(gm, col), ((cw_ - gm.size[0])//2, thh + int(SW*0.02)))
    return tile

def make_face(th, suit, rank, is_joker=False):
    base, radius = card_base(th)
    img = base.convert('RGBA')
    d = ImageDraw.Draw(img, 'RGBA')
    col = rgb(th['suit']['joker' if is_joker else suit])

    # рамка «двора» у старших рангов
    if not is_joker and rank >= 11:
        ins = int(SW * 0.12)
        d.rounded_rectangle([ins, ins, SW-1-ins, SH-1-ins], radius=int(SW*0.02),
                            outline=col + (77,), width=max(2, SS))
        ins2 = ins + int(SW * 0.035)
        d.rounded_rectangle([ins2, ins2, SW-1-ins2, SH-1-ins2], radius=int(SW*0.02),
                            outline=col + (128,), width=max(1, SS//2 or 1))

    # центральный знак
    em = int(SW * (0.54 if is_joker else (0.40 if rank >= 11 else 0.46)))
    gm = glyph_mask('joker' if is_joker else suit, em)
    img.alpha_composite(tint(gm, col), ((SW - gm.size[0])//2, (SH - gm.size[1])//2))

    # уголки
    tile = corner_tile(th, suit, rank, is_joker)
    off = int(SW * 0.1)
    img.alpha_composite(tile, (off, off))
    img.alpha_composite(tile.rotate(180, expand=True),
                        (SW - off - tile.size[0], SH - off - tile.size[1]))

    # Подпись ставим под самым знаком и держим узкой: у нижнего уголка
    # ранг набран крупно, и разрядка тут же на него наедет.
    cap = 'ДЖОКЕР' if is_joker else NAME.get(rank)
    if cap:
        f = font(FONT_REG, int(SW * 0.075))
        tw = d.textlength(cap, font=f)
        d.text(((SW - tw)/2, SH * 0.655), cap, font=f, fill=col + (176,))

    img.putalpha(rounded_mask((SW, SH), radius))
    return img.resize((W, H), Image.LANCZOS)

# ═══ Рубашка ═══════════════════════════════════════════════════════════

def make_back(th):
    size = (SW, SH)
    radius = int(SW * 0.075)
    img = gradient(size, rgb(th['back'][0]), rgb(th['back'][1]), 160).convert('RGBA')
    fr = rgb(th['back_frame'])
    pat = th['pattern']

    ins = int(SW * 0.07)
    box = [ins, ins, SW-1-ins, SH-1-ins]
    art = Image.new('RGBA', size, (0, 0, 0, 0))
    a = ImageDraw.Draw(art, 'RGBA')
    cx, cy = SW/2, SH/2
    lw = max(2, SS)

    if pat == 'lattice':
        step = int(SW * 0.075)
        for k in range(-SH, SW + SH, step):
            a.line([(k, ins), (k + SH, SH - ins)], fill=fr + (43,), width=lw)
            a.line([(k, SH - ins), (k + SH, ins)], fill=fr + (43,), width=lw)
        for rr, al in ((0.225, 105), (0.185, 52)):
            r = SW * rr
            a.ellipse([cx-r, cy-r, cx+r, cy+r], outline=fr + (al,), width=lw)
    elif pat == 'rivets':
        step = int(SW * 0.14)
        for y in range(ins + step//2, SH - ins, step):
            for x in range(ins + step//2, SW - ins, step):
                r = SW * 0.011
                a.ellipse([x-r, y-r, x+r, y+r], fill=fr + (82,))
        for k in range(-SH, SW + SH, int(SW*0.05)):
            a.line([(k, ins), (k + int(SH*0.5), SH - ins)], fill=fr + (15,), width=lw)
        for rr, al in ((0.30, 74), (0.26, 38)):
            r = SW * rr
            a.ellipse([cx-r, cy-r, cx+r, cy+r], outline=fr + (al,), width=lw)
    elif pat == 'sigils':
        for rr, al in ((0.30, 87), (0.42, 56), (0.20, 40)):
            r = SW * rr
            a.ellipse([cx-r, cy-r, cx+r, cy+r], outline=fr + (al,), width=lw)
        for k in range(36):
            ang = k * math.pi / 18
            a.line([(cx + math.cos(ang)*SW*0.20, cy + math.sin(ang)*SW*0.20),
                    (cx + math.cos(ang)*SW*0.42, cy + math.sin(ang)*SW*0.42)],
                   fill=fr + (33,), width=lw)
    elif pat == 'damask':
        step = int(SW * 0.115)
        for j, y in enumerate(range(ins, SH - ins, step)):
            for x in range(ins, SW - ins, step):
                ox = step//2 if j % 2 else 0
                r = SW * 0.016
                a.ellipse([x+ox-r, y-r, x+ox+r, y+r], fill=fr + (56,))
                r2 = SW * 0.006
                a.ellipse([x+ox-r2, y-r2+step//2, x+ox+r2, y+r2+step//2], fill=fr + (38,))
        r = SW * 0.20
        a.ellipse([cx-r, cy-r, cx+r, cy+r], outline=fr + (66,), width=lw)
    elif pat == 'stars':
        r = SW * 0.26
        a.ellipse([cx-r, cy-r, cx+r, cy+r], outline=fr + (79,), width=lw)
        stars = [(.21,.22,1.0),(.71,.15,.7),(.33,.74,.78),(.82,.63,.6),(.58,.88,.7),
                 (.12,.52,.5),(.88,.34,.55),(.45,.35,.45),(.66,.47,.6),(.27,.55,.5),
                 (.5,.12,.65),(.5,.93,.6),(.15,.82,.55),(.85,.85,.5)]
        for sx, sy, s in stars:
            x, y = ins + sx*(SW-2*ins), ins + sy*(SH-2*ins)
            rr = SW * 0.006 * s * 1.6
            a.ellipse([x-rr, y-rr, x+rr, y+rr], fill=(255, 240, 200, int(200*s)))
            a.line([(x-rr*2.6, y), (x+rr*2.6, y)], fill=(255, 240, 200, int(110*s)), width=max(1, SS//2 or 1))
            a.line([(x, y-rr*2.6), (x, y+rr*2.6)], fill=(255, 240, 200, int(110*s)), width=max(1, SS//2 or 1))
    elif pat == 'grid':
        step = int(SW * 0.09)
        for x in range(ins, SW - ins, step): a.line([(x, ins), (x, SH-ins)], fill=fr + (20,), width=lw)
        for y in range(ins, SH - ins, step): a.line([(y*0 + ins, y), (SW-ins, y)], fill=fr + (20,), width=lw)

    # обрезаем узор по внутренней рамке
    clip = Image.new('L', size, 0)
    ImageDraw.Draw(clip).rounded_rectangle(box, radius=int(SW*0.03), fill=255)
    art.putalpha(ImageChops.multiply(art.getchannel('A'), clip))
    img.alpha_composite(art)

    d = ImageDraw.Draw(img, 'RGBA')
    d.rounded_rectangle(box, radius=int(SW*0.03), outline=fr + (107,), width=lw)
    d.rounded_rectangle([0, 0, SW-1, SH-1], radius=radius, outline=fr + (107,), width=max(2, SS))

    hl = radial_highlight(size, 0.5, 0.34, 0.66, 0.10)
    img = Image.composite(Image.new('RGBA', size, (255, 255, 255, 255)), img, hl.point(lambda v: v//3))

    img.putalpha(rounded_mask(size, radius))
    return img.resize((W, H), Image.LANCZOS)

# ═══ Прогон ════════════════════════════════════════════════════════════

def build(themes):
    total = 0
    for name in themes:
        th = THEMES[name]
        d = os.path.join(OUT, name)
        os.makedirs(d, exist_ok=True)
        for suit in SUITS:
            for rank in RANKS:
                make_face(th, suit, rank).save(
                    os.path.join(d, f'{suit}_{rank}.png'), optimize=True)
                total += 1
        make_face(th, 'spades', 0, is_joker=True).save(os.path.join(d, 'joker.png'), optimize=True)
        make_back(th).save(os.path.join(d, 'back.png'), optimize=True)
        total += 2
        print(f'  {name}: {len(SUITS)*len(RANKS)} лиц + джокер + рубашка')
    return total

if __name__ == '__main__':
    want = sys.argv[1:] or list(THEMES)
    bad = [w for w in want if w not in THEMES]
    if bad:
        sys.exit(f'нет такой колоды: {", ".join(bad)}')
    print(f'Гекса-Дурак · рисую карты {W}×{H} (×{SS} суперсэмплинг)')
    n = build(want)
    print(f'готово: {n} PNG в {os.path.relpath(OUT, ROOT)}/')
