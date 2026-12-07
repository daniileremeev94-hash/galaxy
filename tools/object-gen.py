#!/usr/bin/env python3
"""Все объекты игры из AI-тайлов и процедурных материалов.

Каждый тип — 3 варианта, у планет различаются цвет и размер.
Выход: Desktop/тесты/объекты/<категория>/<тип>-<вариант>.png

Запуск:  python tools/object-gen.py
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILES = os.path.join(ROOT, 'art', 'planets', 'ai-tiles', 'tiles')
OUT = r'C:\Users\admin\Desktop\тесты\объекты'
FONT = r'C:\Windows\Fonts\segoeui.ttf'

SIZE = 512
MAP_W, MAP_H = 768, 384
LIGHT = (-0.58, -0.52, 0.62)
LIGHT = tuple(c / math.sqrt(sum(v * v for v in LIGHT)) for c in LIGHT)

TW = TH = 1024
REV = 3             # текущая ревизия (влияет на количество суши и контраст)
SET_MODE = False    # режим набора: 10 вариантов на тип, папки по типам


# ---------------------------------------------------------------- базовое
def clamp(v, a, b):
    return a if v < a else b if v > b else v


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def ramp(stops, t):
    if t <= stops[0][0]:
        return stops[0][1]
    for i in range(1, len(stops)):
        p0, c0 = stops[i - 1]
        p1, c1 = stops[i]
        if t <= p1:
            k = (t - p0) / (p1 - p0) if p1 > p0 else 0.0
            return (lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k))
    return stops[-1][1]


def noise_layer(rng, w, h, size):
    im = Image.new('L', (w, h))
    im.putdata([rng.randrange(256) for _ in range(w * h)])
    return im.resize(size, Image.BICUBIC)


def fbm(rng, size, octaves, base):
    acc = None
    amp, total = 1.0, 0.0
    w, h = base
    for _ in range(octaves):
        layer = noise_layer(rng, max(2, w), max(2, h), size)
        if acc is None:
            acc, total = layer, amp
        else:
            total += amp
            acc = Image.blend(acc, layer, amp / total)
        amp *= 0.52
        w *= 2
        h *= 2
    return acc


def ridged(rng, size, octaves, base):
    acc = None
    amp, total = 1.0, 0.0
    w, h = base
    for _ in range(octaves):
        layer = noise_layer(rng, max(2, w), max(2, h), size)
        layer = layer.point(lambda v: 255 - abs(v - 127) * 2)
        if acc is None:
            acc, total = layer, amp
        else:
            total += amp
            acc = Image.blend(acc, layer, amp / total)
        amp *= 0.55
        w *= 2
        h *= 2
    return acc


_TILE = {}


def tile(name):
    if name in _TILE:
        return _TILE[name]
    im = Image.open(os.path.join(TILES, name + '.png')).convert('RGB')
    im = im.crop((56, 40, 456, 440)).resize((512, 512), Image.LANCZOS)
    m = Image.new('RGB', (1024, 1024))
    m.paste(im, (0, 0))
    m.paste(im.transpose(Image.FLIP_LEFT_RIGHT), (512, 0))
    m.paste(im.transpose(Image.FLIP_TOP_BOTTOM), (0, 512))
    m.paste(im.transpose(Image.ROTATE_180), (512, 512))
    _TILE[name] = m.tobytes()
    return _TILE[name]


def sample(buf, u, v):
    x = (u % 1.0) * TW
    y = (v % 1.0) * TH
    x0, y0 = int(x), int(y)
    x1, y1 = (x0 + 1) % TW, (y0 + 1) % TH
    fx, fy = x - x0, y - y0
    i00 = (y0 * TW + x0) * 3
    i10 = (y0 * TW + x1) * 3
    i01 = (y1 * TW + x0) * 3
    i11 = (y1 * TW + x1) * 3
    return [(buf[i00 + c] * (1 - fx) + buf[i10 + c] * fx) * (1 - fy) +
            (buf[i01 + c] * (1 - fx) + buf[i11 + c] * fx) * fy for c in range(3)]


# ---------- газовые гиганты: редкие полосы, кольца, атмосфера ----------
def make_lut(dark, light, bands):
    """Палитра по широте: bands — сколько тёмных полос (0 — почти ровный)."""
    if bands <= 0:
        pole = tuple(int(v * 0.80) for v in light)
        return [(-1.0, pole), (-0.55, light), (0.0, light), (0.55, light), (1.0, pole)]
    stops = []
    steps = bands * 2
    for i in range(steps + 1):
        t = -1.0 + 2.0 * i / steps
        stops.append((t, dark if i % 2 else light))
    pole = tuple(int(v * 0.52) for v in light)
    stops[0] = (-1.0, pole)
    stops[-1] = (1.0, pole)
    return stops


GAS_LOOKS = {
    'gasGiant': [
        dict(r=170, pal='jupiter', bands=4, dark=(186, 138, 96), light=(236, 214, 182),
             atmo=(255, 214, 168), ring=None),
        dict(r=120, pal='saturn', bands=3, dark=(196, 172, 136), light=(236, 224, 200),
             atmo=(255, 234, 196), ring=((222, 206, 176), 118)),
        dict(r=150, pal='neptune', bands=2, dark=(20, 52, 104), light=(66, 122, 182),
             atmo=(140, 184, 255), ring=None),
        dict(r=175, pal='uranus', bands=0, dark=(120, 176, 182), light=(158, 206, 210),
             atmo=(176, 222, 226), ring=((196, 224, 230), 84)),
        dict(r=160, pal='hot', bands=2, dark=(196, 108, 58), light=(242, 190, 132),
             atmo=(255, 156, 92), ring=None),
        dict(r=168, pal='ice', bands=1, dark=(150, 172, 214), light=(198, 210, 238),
             atmo=(186, 198, 255), ring=((206, 214, 244), 76)),
    ],
    'solidGiant': [
        dict(r=172, pal='slate', bands=0, dark=(96, 100, 108), light=(146, 150, 158),
             atmo=(176, 184, 200), ring=None),
        dict(r=152, pal='mauve', bands=0, dark=(112, 92, 118), light=(158, 138, 164),
             atmo=(206, 176, 222), ring=((208, 190, 220), 70)),
        dict(r=192, pal='sand', bands=2, dark=(142, 118, 86), light=(196, 172, 134),
             atmo=(232, 204, 164), ring=None),
        dict(r=164, pal='steel', bands=1, dark=(104, 110, 122), light=(160, 168, 180),
             atmo=(188, 198, 212), ring=((196, 204, 216), 78)),
    ],
}
for _kind, _looks in GAS_LOOKS.items():
    for _l in _looks:
        _l['lut'] = make_lut(_l['dark'], _l['light'], _l['bands'])


def interp_lut(lut, t):
    if t <= lut[0][0]:
        return lut[0][1]
    for i in range(1, len(lut)):
        t0, c0 = lut[i - 1]
        t1, c1 = lut[i]
        if t <= t1:
            k = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
            return (lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k))
    return lut[-1][1]


def gas_map(kind, seed, v):
    look = GAS_LOOKS[kind][v % len(GAS_LOOKS[kind])]
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)

    warp = fbm(rng, size, 4, (4, 2)).load()
    streak = ridged(random.Random(seed + 11), size, 4, (48, 6)).load()
    fine = fbm(random.Random(seed + 21), size, 4, (64, 32)).load()
    swirl = fbm(random.Random(seed + 31), size, 3, (10, 6)).load()
    flat = look['bands'] <= 0

    out = bytearray(MAP_W * MAP_H * 3)
    for x in range(MAP_W):
        for y in range(MAP_H):
            u = x / MAP_W
            vv = y / (MAP_H - 1)
            lat = (vv - 0.5) * 2.0

            w = (warp[x, y] / 255.0 - 0.5) * (0.10 if not flat else 0.03)
            lm = clamp(lat + w, -1, 1)
            col = interp_lut(look['lut'], lm)

            # вытянутые волокна вдоль широт (слабее на ровных планетах)
            amp = 0.10 if not flat else 0.03
            col = [c * (1.0 + (streak[x, y] / 255.0 - 0.5) * amp) for c in col]

            sw = (swirl[x, y] / 255.0 - 0.5) * (0.14 if not flat else 0.05)
            col = [c * (1.0 + sw) for c in col]

            # полярная дымка
            haze = smoothstep(0.72, 0.99, abs(lat))
            if haze > 0.01:
                col = [lerp(col[i2], (74, 76, 84)[i2], haze * 0.5) for i2 in range(3)]

            g = 1.0 + (fine[x, y] / 255.0 - 0.5) * 0.06
            i = (y * MAP_W + x) * 3
            out[i] = int(clamp(col[0] * g, 0, 255))
            out[i + 1] = int(clamp(col[1] * g, 0, 255))
            out[i + 2] = int(clamp(col[2] * g, 0, 255))
    return out


PLANETS = {
    'continental': dict(tiles=('land', 'ocean'), sea=0.42, ocean='ocean',
                        cap=0.55, tint=(1.0, 1.0, 1.0), warm=0.0),
    'ocean': dict(tiles=('land', 'ocean'), sea=0.90, ocean='ocean',
                  cap=0.35, tint=(0.96, 1.02, 1.08), warm=0.0, lift=0.24),
    'desert': dict(tiles=('sand', 'land'), sea=0.10, ocean=None,
                   cap=0.55, tint=(1.02, 0.97, 0.90), warm=0.15),
    'frozen': dict(tiles=('ice3', 'ice2'), sea=0.30, ocean=None,
                   cap=0.90, tint=(0.92, 1.0, 1.08), warm=0.0),
    'lava': dict(tiles=('sand', 'land'), sea=0.0, ocean=None,
                 cap=0.0, tint=(1.0, 0.85, 0.8), warm=0.35),
    'metal': dict(tiles=('land', 'sand'), sea=0.0, ocean=None,
                  cap=0.15, tint=(0.95, 0.95, 0.98), warm=0.05),
    'airless': dict(tiles=('sand', 'land'), sea=0.0, ocean=None,
                    cap=0.05, tint=(0.95, 0.93, 0.90), warm=0.0),
    'gasGiant': dict(tiles=None, sea=0.0, ocean=None, cap=0.0, tint=(1.0, 1.0, 1.0), warm=0.1),
    'solidGiant': dict(tiles=None, sea=0.0, ocean=None, cap=0.0, tint=(0.95, 0.97, 1.05), warm=0.0),
}

PLANET_LOOKS = {
    'continental': [
        dict(pal='cool', r=142, sea_pal=((6, 30, 66), (14, 70, 120), (30, 110, 150)),
             land=((70, 112, 60), (110, 148, 86), (150, 170, 110))),
        dict(pal='warm', r=162, sea_pal=((10, 40, 70), (20, 90, 130), (46, 130, 150)),
             land=((96, 120, 62), (140, 150, 90), (186, 170, 120))),
        dict(pal='teal', r=182, sea_pal=((6, 34, 60), (12, 66, 108), (28, 104, 138)),
             land=((52, 104, 70), (90, 140, 96), (140, 166, 120))),
    ],
    'ocean': [
        dict(pal='deep', r=146, sea_pal=((4, 16, 44), (8, 44, 92), (20, 84, 132), (40, 120, 148)),
             land=((92, 132, 78), (128, 158, 96), (168, 176, 120))),
        dict(pal='teal', r=166, sea_pal=((6, 34, 78), (12, 70, 120), (32, 120, 150), (58, 152, 168)),
             land=((84, 140, 104), (120, 172, 124), (170, 186, 132))),
        dict(pal='green', r=186, sea_pal=((8, 30, 58), (14, 62, 100), (36, 108, 128), (62, 142, 150)),
             land=((104, 148, 84), (146, 176, 104), (188, 190, 140))),
    ],
    'desert': [
        dict(pal='pale', r=138, sea_pal=((120, 96, 70),), land=((196, 168, 124), (224, 198, 152))),
        dict(pal='rust', r=160, sea_pal=((110, 60, 38),), land=((176, 96, 54), (212, 140, 86))),
        dict(pal='basalt', r=180, sea_pal=((70, 56, 50),), land=((120, 96, 84), (168, 142, 120))),
    ],
    'frozen': [
        dict(pal='pale', r=140, sea_pal=((70, 120, 150),), land=((196, 224, 240), (240, 250, 255))),
        dict(pal='blue', r=158, sea_pal=((40, 90, 130),), land=((150, 196, 226), (226, 240, 250))),
        dict(pal='violet', r=176, sea_pal=((80, 96, 140),), land=((186, 200, 230), (238, 242, 252))),
        dict(pal='lavender', r=148, sea_pal=((88, 104, 150),), land=((200, 206, 240), (244, 240, 252))),
        dict(pal='steel', r=166, sea_pal=((56, 92, 124),), land=((170, 206, 232), (232, 246, 252))),
        dict(pal='violet-blue', r=184, sea_pal=((64, 84, 138),), land=((176, 188, 226), (236, 234, 252))),
    ],
    'lava': [
        dict(pal='basalt', r=140, sea_pal=((30, 14, 12),), land=((58, 28, 22), (120, 60, 34))),
        dict(pal='rust', r=160, sea_pal=((40, 16, 12),), land=((86, 34, 22), (186, 74, 32))),
        dict(pal='orange', r=180, sea_pal=((36, 18, 10),), land=((102, 42, 18), (232, 122, 42))),
        dict(pal='brown', r=150, sea_pal=((34, 20, 12),), land=((86, 48, 26), (166, 96, 44))),
        dict(pal='copper', r=170, sea_pal=((38, 18, 10),), land=((112, 54, 22), (214, 118, 52))),
        dict(pal='ash', r=190, sea_pal=((26, 22, 20),), land=((72, 56, 48), (156, 108, 76))),
    ],
    'metal': [
        dict(pal='steel', r=140, sea_pal=((70, 72, 78),), land=((120, 122, 128), (170, 172, 178))),
        dict(pal='rust', r=162, sea_pal=((80, 64, 56),), land=((140, 96, 70), (190, 130, 90))),
        dict(pal='bronze', r=182, sea_pal=((88, 72, 48),), land=((150, 120, 70), (200, 168, 100))),
    ],
    'airless': [
        dict(pal='grey', r=132, sea_pal=((80, 78, 76),), land=((110, 108, 104), (170, 168, 164))),
        dict(pal='brown', r=154, sea_pal=((78, 70, 64),), land=((116, 104, 92), (178, 164, 148))),
        dict(pal='bluegrey', r=176, sea_pal=((72, 76, 84),), land=((104, 112, 122), (168, 176, 186))),
    ],
    'gasGiant': [
        dict(pal='jupiter', r=170, bands=((186, 138, 96), (236, 214, 182))),
        dict(pal='saturn', r=120, bands=((196, 172, 136), (236, 224, 200))),
        dict(pal='neptune', r=150, bands=((30, 66, 122), (52, 100, 156))),
        dict(pal='uranus', r=175, bands=((120, 176, 182), (158, 206, 210))),
        dict(pal='hot', r=160, bands=((196, 108, 58), (242, 190, 132))),
        dict(pal='ice', r=168, bands=((150, 172, 214), (198, 210, 238))),
    ],
    'solidGiant': [
        dict(pal='slate', r=172, bands=((96, 100, 108), (146, 150, 158))),
        dict(pal='mauve', r=152, bands=((112, 92, 118), (158, 138, 164))),
        dict(pal='sand', r=192, bands=((142, 118, 86), (196, 172, 134))),
        dict(pal='steel', r=164, bands=((104, 110, 122), (160, 168, 180))),
    ],
}


def planet_map(kind, seed, v):
    if kind in ('gasGiant', 'solidGiant'):
        return gas_map(kind, seed, v)
    cfg = PLANETS[kind]
    look = PLANET_LOOKS[kind][v]
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)

    macro = fbm(rng, size, 5, (4, 2)).load()
    micro = fbm(random.Random(seed + 11), size, 4, (32, 16)).load()
    warp1 = fbm(random.Random(seed + 21), size, 4, (3, 2)).load()
    warp2 = fbm(random.Random(seed + 31), size, 3, (5, 3)).load()
    gpx = fbm(random.Random(seed + 41), size, 4, (48, 24)).load()
    phase = rng.uniform(0, 6.2832)

    # острова для океанических миров: немного суши, но она должна быть видна
    islands = []
    if kind == 'ocean' and REV <= 1:
        irng = random.Random(seed + 77)
        for i in range(6):
            iu = irng.uniform(0.38, 0.62) if i < 3 else irng.uniform(0.0, 1.0)
            iv = irng.uniform(0.22, 0.78)
            rad = irng.uniform(0.040, 0.080)
            islands.append((iu, iv, 1.0, rad))
            # второй лепесток, чтобы остров не был ровным эллипсом
            a = irng.uniform(0, 6.2832)
            islands.append((iu + math.cos(a) * rad * 0.7,
                            clamp(iv + math.sin(a) * rad * 0.5, 0.05, 0.95),
                            0.65, rad * irng.uniform(0.45, 0.7)))

    out = bytearray(MAP_W * MAP_H * 3)

    if cfg['tiles']:
        ta, tb = cfg['tiles']
        ta_buf, tb_buf = tile(ta), tile(tb)
        ca, sa = math.cos(0.65), math.sin(0.65)
        cb, sb = math.cos(1.75), math.sin(1.75)

    for x in range(MAP_W):
        for y in range(MAP_H):
            lat = abs((y / (MAP_H - 1)) - 0.5) * 2.0
            u = x / MAP_W
            vv = y / (MAP_H - 1)

            h = macro[x, y] / 255.0
            hp = micro[x, y] / 255.0
            elev = clamp(h * 0.75 + hp * 0.25, 0, 1)

            if kind in ('gasGiant', 'solidGiant'):
                bands = look['bands']
                band_n = 4 + v
                pole = smoothstep(0.0, 0.30, min(vv, 1.0 - vv))
                band = math.sin((vv * band_n
                                 + 0.55 * math.sin(u * 12.56 + phase)
                                 + (warp1[x, y] / 255.0 - 0.5) * 0.75) * 6.2832 + phase)
                t = clamp(band * 0.5 + 0.5 + (warp2[x, y] / 255.0 - 0.5) * 0.18, 0, 1)
                t = lerp(0.52, t, 0.55 + 0.45 * pole)
                col = ramp([(0.0, bands[0]), (0.5, bands[1]), (1.0, bands[2])], t)
                # вихрь у третьего варианта
                if v == 2:
                    du = (u - 0.32) * 2.4
                    dv = (vv - 0.56) * 5.5
                    dist = math.hypot(du, dv)
                    if dist < 0.24:
                        k = (1.0 - dist / 0.24) ** 1.5
                        col = (lerp(col[0], 238, k * 0.6), lerp(col[1], 156, k * 0.6), lerp(col[2], 100, k * 0.6))
            else:
                if cfg['tiles']:
                    du = (warp1[x, y] / 255 - 0.5) * 0.45
                    dv = (warp2[x, y] / 255 - 0.5) * 0.18
                    c1 = sample(ta_buf, (u * ca - vv * sa) * 6.0 + du, (u * sa + vv * ca) * 3.2 + dv)
                    c2 = sample(tb_buf, (u * cb - vv * sb) * 4.0 - du, (u * sb + vv * cb) * 2.4 - dv)
                    l1 = (c1[0] * .299 + c1[1] * .587 + c1[2] * .114) / 255.0
                    l2 = (c2[0] * .299 + c2[1] * .587 + c2[2] * .114) / 255.0
                    elev = clamp(elev * 0.7 + l1 * 0.2 + l2 * 0.1, 0, 1)

                    # океанический мир: растягиваем рельеф, чтобы суша была,
                    # но её оставалось мало и она была естественной формы
                    if cfg.get('lift'):
                        k = 1.20 + REV * 0.18
                        elev = clamp((elev - 0.5) * k + 0.5, 0, 1)

                    # острова у океанических миров: немного суши, но она должна быть видна
                    if islands:
                        for iu, iv, amp, rad in islands:
                            du = abs(u - iu)
                            du = min(du, 1.0 - du)
                            dv = vv - iv
                            d2 = (du / rad) ** 2 + (dv / (rad * 0.72)) ** 2
                            if d2 < 2.4:
                                edge = (macro[x, y] / 255.0 - 0.5) * 0.06
                                bump = amp * 0.10 * (1.0 - d2 / 2.4) + edge
                                elev = max(elev, cfg['sea'] - 0.02 + bump)

                sea = cfg['sea']
                if sea and elev < sea:
                    depth = elev / sea
                    stops = look['sea_pal']
                    col = ramp([(i / max(1, len(stops) - 1), c) for i, c in enumerate(stops)], depth)
                    # блик мелководья
                    if depth > 0.85:
                        k = (depth - 0.85) / 0.15 * (0.12 if kind == 'ocean' else 0.35)
                        tgt = (48, 120, 140) if kind == 'ocean' else (120, 180, 190)
                        col = (lerp(col[0], tgt[0], k), lerp(col[1], tgt[1], k), lerp(col[2], tgt[2], k))
                    # океан: течения
                    if kind == 'ocean':
                        cur = (warp1[x, y] / 255.0 - 0.5) * 0.10
                        col = (col[0] * (1 + cur), col[1] * (1 + cur), col[2] * (1 + cur * 0.8))
                else:
                    t = (elev - sea) / max(1 - sea, 0.001)
                    if kind == 'ocean':
                        t = clamp((elev - sea) / 0.08, 0, 1)
                    stops = look['land']
                    col = ramp([(i / max(1, len(stops) - 1), c) for i, c in enumerate(stops)], t)
                    # рельеф
                    xl = x - 1 if x > 0 else x
                    xr = x + 1 if x < MAP_W - 1 else x
                    yu = y - 1 if y > 0 else y
                    yd = y + 1 if y < MAP_H - 1 else y
                    dx = (macro[xr, y] - macro[xl, y]) / 255.0
                    dy = (macro[x, yd] - macro[x, yu]) / 255.0
                    k = clamp(1.0 + (dx * -1.4 + dy * -1.1) * 12.0, 0.6, 1.5)
                    col = (col[0] * k, col[1] * k, col[2] * k)

                if kind == 'lava':
                    glow = smoothstep(0.55, 0.9, hp) * (0.5 + cfg.get('warm', 0) * 2)
                    col = (lerp(col[0], 255, glow), lerp(col[1], 120 + 80 * glow, glow), lerp(col[2], 40, glow * 0.9))
                if kind == 'metal':
                    vein = smoothstep(0.6, 0.9, hp)
                    col = (lerp(col[0], 210, vein * 0.5), lerp(col[1], 130, vein * 0.5), lerp(col[2], 80, vein * 0.5))

                # шапки
                if cfg['cap'] > 0:
                    cap = smoothstep(0.74, 0.98, lat) * cfg['cap'] * (0.6 + 0.4 * hp)
                    if cap > 0.01:
                        col = (lerp(col[0], 236, cap), lerp(col[1], 244, cap), lerp(col[2], 252, cap))

            # зерно и тонировка
            g = 1.0 + (gpx[x, y] / 255.0 - 0.5) * 0.16
            # оттенок: каждый вариант чуть теплее или холоднее
            d = ((seed % 9) - 4) * 0.012
            col = (col[0] * cfg['tint'][0] * g * (1 + d),
                   col[1] * cfg['tint'][1] * g,
                   col[2] * cfg['tint'][2] * g * (1 - d))

            i = (y * MAP_W + x) * 3
            out[i] = int(clamp(col[0], 0, 255))
            out[i + 1] = int(clamp(col[1], 0, 255))
            out[i + 2] = int(clamp(col[2], 0, 255))

    return out


def sphere(px_map, radius, ambient=None, soft=False):
    out = bytearray(SIZE * SIZE * 4)
    cx = cy = SIZE / 2.0
    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x + 0.5 - cx) / radius
            ny = (y + 0.5 - cy) / radius
            d2 = nx * nx + ny * ny
            if d2 >= 1.0:
                d = math.sqrt(d2)
                a = int(clamp((1.03 - d) / 0.03, 0, 1) * 255)
                if a == 0:
                    continue
                nz = 0.0
            else:
                a = 255
                nz = math.sqrt(1.0 - d2)

            lon = math.atan2(nx, max(nz, 1e-4))
            u = lon / 6.2832 + 0.5
            u -= math.floor(u)
            v = 0.5 - math.asin(clamp(ny, -1, 1)) / math.pi

            fx = u * (MAP_W - 1)
            fy = v * (MAP_H - 1)
            x0, y0 = int(fx), int(fy)
            x1, y1 = min(MAP_W - 1, x0 + 1), min(MAP_H - 1, y0 + 1)
            tx, ty = fx - x0, fy - y0
            p00 = (y0 * MAP_W + x0) * 3
            p10 = (y0 * MAP_W + x1) * 3
            p01 = (y1 * MAP_W + x0) * 3
            p11 = (y1 * MAP_W + x1) * 3
            r = (px_map[p00] * (1 - tx) + px_map[p10] * tx) * (1 - ty) + (px_map[p01] * (1 - tx) + px_map[p11] * tx) * ty
            g = (px_map[p00 + 1] * (1 - tx) + px_map[p10 + 1] * tx) * (1 - ty) + (px_map[p01 + 1] * (1 - tx) + px_map[p11 + 1] * tx) * ty
            b = (px_map[p00 + 2] * (1 - tx) + px_map[p10 + 2] * tx) * (1 - ty) + (px_map[p01 + 2] * (1 - tx) + px_map[p11 + 2] * tx) * ty

            ndl = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1)
            sh = (0.10 + 0.85 * math.pow(ndl, 1.1)) if not soft else (0.35 + 0.7 * ndl)
            limb = 0.58 + 0.42 * math.pow(max(nz, 0), 0.4)
            k = sh * limb

            i = (y * SIZE + x) * 4
            if ambient:
                amb = (1 - ndl) * (0.25 + 0.75 * nz)
                out[i] = int(clamp(r * k + ambient[0] * amb, 0, 255))
                out[i + 1] = int(clamp(g * k + ambient[1] * amb, 0, 255))
                out[i + 2] = int(clamp(b * k + ambient[2] * amb, 0, 255))
            else:
                out[i] = int(clamp(r * k, 0, 255))
                out[i + 1] = int(clamp(g * k, 0, 255))
                out[i + 2] = int(clamp(b * k, 0, 255))
            out[i + 3] = a
    return out


def craters_on_sphere(px, seed, count, radius):
    """Кратеры на сфере: центр задаётся направлением, размер — углом.

    Поэтому у лимба кратеры сжимаются, а на обратной стороне их не видно.
    """
    rng = random.Random(seed)
    cx = cy = SIZE / 2.0
    for _ in range(count):
        vv = [rng.uniform(-1, 1) for _ in range(3)]
        ln = math.sqrt(sum(a * a for a in vv))
        if ln < 0.2:
            continue
        c = [a / ln for a in vv]
        if c[2] < 0.12:            # кратер на обратной стороне
            continue
        ang = rng.uniform(0.045, 0.20)     # угловой радиус, радианы

        sx = cx + c[0] * radius
        sy = cy + c[1] * radius
        rr = ang * radius * 1.9
        x0 = max(0, int(sx - rr))
        x1 = min(SIZE, int(sx + rr) + 1)
        y0 = max(0, int(sy - rr))
        y1 = min(SIZE, int(sy + rr) + 1)

        for py in range(y0, y1):
            for px_x in range(x0, x1):
                nx = (px_x + 0.5 - cx) / radius
                ny = (py + 0.5 - cy) / radius
                d2 = nx * nx + ny * ny
                if d2 >= 1.0:
                    continue
                nz = math.sqrt(1.0 - d2)
                dot = nx * c[0] + ny * c[1] + nz * c[2]
                if dot <= 0.0:
                    continue
                a = math.acos(min(1.0, dot))
                if a > ang:
                    continue
                t = a / ang
                if t > 0.78:
                    f = 1.0 + 0.16 * (t - 0.78) / 0.22
                else:
                    f = 1.0 - 0.22 * (1.0 - t / 0.78)
                i = (py * SIZE + px_x) * 4
                if px[i + 3] == 0:
                    continue
                px[i] = int(clamp(px[i] * f, 0, 255))
                px[i + 1] = int(clamp(px[i + 1] * f, 0, 255))
                px[i + 2] = int(clamp(px[i + 2] * f, 0, 255))


# ---------------------------------------------------------------- звёзды
STARS = {
    'white-dwarf': dict(color=(220, 238, 255), core=(255, 255, 255), r=96, spots=0.05),
    'red-dwarf': dict(color=(255, 122, 92), core=(255, 210, 180), r=120, spots=0.35),
    'yellow': dict(color=(255, 215, 106), core=(255, 250, 220), r=150, spots=0.22),
    'orange-dwarf': dict(color=(255, 171, 92), core=(255, 230, 190), r=138, spots=0.28),
    'giant': dict(color=(255, 207, 138), core=(255, 244, 220), r=178, spots=0.18),
    'subgiant': dict(color=(255, 230, 184), core=(255, 250, 235), r=160, spots=0.15),
    'supergiant': dict(color=(159, 220, 255), core=(240, 250, 255), r=200, spots=0.12),
    'hypergiant': dict(color=(199, 179, 255), core=(245, 240, 255), r=214, spots=0.10),
}


def plasma(nx, ny, nz, phase):
    v = (math.sin(11.0 * nx + 4.5 * ny + phase)
         + math.sin(8.5 * ny - 6.0 * nz + 2.0 * phase)
         + math.sin(7.5 * nz + 5.0 * nx + 3.1 * phase)) / 3.0
    return 0.5 + 0.5 * v


def plasma_fine(nx, ny, nz, phase):
    v = (math.sin(23.0 * nx - 9.0 * nz + phase * 2)
         + math.sin(19.0 * ny + 13.0 * nz + phase * 3)) / 2.0
    return 0.5 + 0.5 * v


def star_sprite(cls, seed, v):
    cfg = STARS[cls]
    rng = random.Random(seed)
    base, core = cfg['color'], cfg['core']
    R = cfg['r'] + v * 10
    glow_r = R * 1.30
    phase = rng.uniform(0, 6.28)

    size = (MAP_W, MAP_H)
    n1 = fbm(random.Random(seed + 1), size, 5, (6, 3)).load()
    n2 = fbm(random.Random(seed + 2), size, 5, (7, 4)).load()

    spots = []
    for _ in range(3 + v):
        a = rng.uniform(0, 6.2832)
        b = math.asin(rng.uniform(-1, 1))
        spots.append((math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b), rng.uniform(0.18, 0.42)))

    out = bytearray(SIZE * SIZE * 4)
    cx = cy = SIZE / 2.0
    for y in range(SIZE):
        for x in range(SIZE):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            d = math.hypot(dx, dy)
            i = (y * SIZE + x) * 4
            if d > glow_r:
                continue

            if d <= R:
                nx, ny = dx / R, dy / R
                nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
                lon = math.atan2(nx, max(nz, 1e-4))
                lat = math.asin(clamp(ny, -1, 1))

                # бесшовная грануляция: два шумовых слоя с маской по долготе
                u = (lon / 6.2832 + 0.5) % 1.0
                vv = 0.5 - lat / math.pi
                w = 0.5 + 0.5 * math.cos(lon)          # 0 на шве первого слоя (lon = π)
                gx = int(u * (MAP_W - 1))
                gy = int(clamp(vv, 0, 1) * (MAP_H - 1))
                gx2 = int(((u + 0.5) % 1.0) * (MAP_W - 1))
                g1 = n1[gx, gy] / 255.0
                g2 = n2[gx2, gy] / 255.0
                gran = g1 * w + g2 * (1 - w)

                k = 0.70 + 0.42 * gran

                for sx, sy, sz, sw in spots:
                    dot = nx * sx + ny * sy + nz * sz
                    if dot > 0.25:
                        k *= 1.0 - cfg['spots'] * math.exp(-((1 - dot) / sw) ** 2)

                limb = 0.52 + 0.48 * math.pow(nz, 0.55)
                col = [lerp(base[c], core[c], 0.35 * gran) * k * limb for c in range(3)]

                out[i] = int(clamp(col[0], 0, 255))
                out[i + 1] = int(clamp(col[1], 0, 255))
                out[i + 2] = int(clamp(col[2], 0, 255))
                out[i + 3] = 255
            else:
                t = 1.0 - (d - R) / (glow_r - R)
                a = int(pow(t, 1.2) * 90)
                if a > 3:
                    out[i] = int(clamp(base[0] * (0.75 + 0.25 * t), 0, 255))
                    out[i + 1] = int(clamp(base[1] * (0.75 + 0.25 * t), 0, 255))
                    out[i + 2] = int(clamp(base[2] * (0.75 + 0.25 * t), 0, 255))
                    out[i + 3] = a
    return out


# ---------------------------------------------------------------- спутники
MOONS = {
    'barren': dict(color=(140, 136, 130), dark=(80, 76, 72), cap=0.02, r=104, craters=26, terrain='rock'),
    'continental': dict(color=(104, 168, 128), dark=(40, 80, 60), cap=0.12, r=110, craters=8,
                        terrain='continents', sea=0.52,
                        water=((16, 48, 86), (30, 78, 122), (52, 108, 146)),
                        land=((74, 118, 62), (110, 150, 82), (160, 168, 110))),
    'frozen': dict(color=(198, 224, 246), dark=(96, 140, 180), cap=0.6, r=112, craters=10, terrain='ice'),
    'lava': dict(color=(120, 50, 30), dark=(40, 22, 18), cap=0.0, r=100, craters=14, terrain='rock'),
    'ocean': dict(color=(84, 148, 220), dark=(30, 70, 130), cap=0.2, r=108, craters=6,
                  terrain='continents', sea=0.74,
                  water=((10, 36, 72), (20, 66, 110), (40, 100, 140)),
                  land=((80, 130, 90), (120, 164, 104), (170, 180, 120))),
}


def moon_sprite(kind, seed, v):
    cfg = MOONS[kind]
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)
    if cfg.get('terrain') == 'continents':
        h = fbm(rng, size, 4, (3, 2))
    else:
        h = fbm(rng, size, 5, (5, 3))
    h = h.load()
    fine = fbm(random.Random(seed + 9), size, 4, (32, 16))
    fine = fine.load()

    out = bytearray(MAP_W * MAP_H * 3)
    for x in range(MAP_W):
        for y in range(MAP_H):
            lat = abs((y / (MAP_H - 1)) - 0.5) * 2
            t = clamp(h[x, y] / 255 * 0.8 + fine[x, y] / 255 * 0.2, 0, 1)

            if cfg.get('terrain') == 'continents':
                sea = cfg['sea']
                if t < sea:
                    depth = t / sea
                    stops = cfg['water']
                    col = ramp([(i / (len(stops) - 1), c) for i, c in enumerate(stops)], depth)
                else:
                    tt = (t - sea) / 0.12
                    tt = clamp(tt, 0, 1)
                    stops = cfg['land']
                    col = ramp([(i / (len(stops) - 1), c) for i, c in enumerate(stops)], tt)
                    # рельеф
                    dx = (h[(x + 1) % MAP_W, y] - h[x - 1, y]) / 255.0
                    dy = (h[x, min(MAP_H - 1, y + 1)] - h[x, max(0, y - 1)]) / 255.0
                    k = clamp(1.0 + (dx * -1.4 + dy * -1.1) * 14.0, 0.6, 1.5)
                    col = [c * k for c in col]
            else:
                col = [lerp(cfg['dark'][i], cfg['color'][i], t) for i in range(3)]

            if kind == 'lava' and fine[x, y] > 210:
                col = [255, 140, 60]
            if cfg['cap'] > 0:
                cap = smoothstep(0.8, 0.98, lat) * cfg['cap']
                col = [lerp(col[i], 245, cap) for i in range(3)]
            md = ((v % 5) - 2) * 0.03
            col = [clamp(col[0] * (1 + md), 0, 255), clamp(col[1], 0, 255), clamp(col[2] * (1 - md), 0, 255)]
            i = (y * MAP_W + x) * 3
            out[i], out[i + 1], out[i + 2] = int(col[0]), int(col[1]), int(col[2])

    px = sphere(out, cfg['r'] + v * 6, ambient=(8, 8, 10))
    return px, cfg['craters']


# ---------------------------------------------------------------- метеориты
def meteor_sprite(size_kind, seed, v):
    rng = random.Random(seed)
    out = bytearray(SIZE * SIZE * 4)
    cx = cy = SIZE / 2
    base_r = 150 if size_kind == 'large' else 96
    R = base_r + v * 8
    pts = []
    n = 9 + v * 2
    for i in range(n):
        a = i / n * 6.2832
        rr = R * (0.62 + rng.random() * 0.38)
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))

    mask = Image.new('L', (SIZE, SIZE), 0)
    d = ImageDraw.Draw(mask)
    d.polygon(pts, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.0))

    for y in range(SIZE):
        for x in range(SIZE):
            a = mask.getpixel((x, y))
            if a == 0:
                continue
            nx = (x - cx) / R
            ny = (y - cy) / R
            nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
            ndl = clamp(nx * -0.55 + ny * -0.5 + nz * 0.67, 0, 1)
            k = 0.18 + 0.95 * math.pow(ndl, 1.2)
            tone = (92 + v * 12, 86 + v * 10, 80 + v * 8)
            i = (y * SIZE + x) * 4
            out[i] = int(clamp(tone[0] * k, 0, 255))
            out[i + 1] = int(clamp(tone[1] * k, 0, 255))
            out[i + 2] = int(clamp(tone[2] * k, 0, 255))
            out[i + 3] = a

    # кратеры
    for _ in range(10 + v * 4):
        a0 = rng.random() * 6.2832
        d0 = math.sqrt(rng.random()) * R * 0.8
        mx, my = int(cx + math.cos(a0) * d0), int(cy + math.sin(a0) * d0)
        rad = 5 + rng.random() * 12
        for oy in range(int(-rad), int(rad) + 1):
            for ox in range(int(-rad), int(rad) + 1):
                px_x, px_y = mx + ox, my + oy
                if not (0 <= px_x < SIZE and 0 <= px_y < SIZE):
                    continue
                dd = math.hypot(ox, oy) / rad
                if dd > 1:
                    continue
                i = (px_y * SIZE + px_x) * 4
                if out[i + 3] == 0:
                    continue
                f = 1.0 + (0.14 if dd > 0.78 else -0.2)
                out[i] = int(clamp(out[i] * f, 0, 255))
                out[i + 1] = int(clamp(out[i + 1] * f, 0, 255))
                out[i + 2] = int(clamp(out[i + 2] * f, 0, 255))
    return out


# ---------------------------------------------------------------- чёрные дыры
def blackhole_sprite(seed, v):
    rng = random.Random(seed)
    out = bytearray(SIZE * SIZE * 4)
    cx = cy = SIZE / 2
    R = 70 + v * 9
    disk_a = R * (2.0 + v * 0.18)
    disk_b = R * (0.62 + v * 0.06)
    phase = rng.uniform(0, 6.28)

    for y in range(SIZE):
        for x in range(SIZE):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            d = math.hypot(dx, dy)
            i = (y * SIZE + x) * 4

            ex = dx / disk_a
            ey = dy / disk_b
            e = math.hypot(ex, ey)
            ang = math.atan2(dy, dx)
            heat = 0.55 + 0.45 * math.cos(ang * 2 + phase)

            in_disk = 0.92 < e < 1.58
            disk_t = 1.0 - abs(e - 1.15) / 0.43 if in_disk else 0.0

            inside = d <= R

            # передняя часть диска перекрывает тень (dy > 0)
            if inside and not (dy > 0 and in_disk):
                out[i] = out[i + 1] = out[i + 2] = 3
                out[i + 3] = 255
                continue

            if in_disk:
                t = clamp(disk_t, 0, 1) * heat
                r = lerp(255, 150, 1 - t)
                g = lerp(226, 70, 1 - t)
                b = lerp(170, 40, 1 - t)
                a = int(clamp(t, 0, 1) * 235)
                if a > out[i + 3]:
                    out[i] = int(clamp(r, 0, 255))
                    out[i + 1] = int(clamp(g, 0, 255))
                    out[i + 2] = int(clamp(b, 0, 255))
                    out[i + 3] = a

            # фотонное кольцо по границе тени
            ring = R * 1.02
            if abs(d - ring) < 1.5 and out[i + 3] < 200:
                k = 1.0 - abs(d - ring) / 1.5
                out[i] = int(255 * k)
                out[i + 1] = int(236 * k)
                out[i + 2] = int(200 * k)
                out[i + 3] = max(out[i + 3], int(240 * k))

            # мягкое свечение вокруг
            if not inside and out[i + 3] < 40 and d < R * 3.4:
                t = 1.0 - (d - R) / (R * 2.4)
                a = int(pow(max(t, 0), 2.4) * 60)
                if a > out[i + 3]:
                    out[i] = 130
                    out[i + 1] = 78
                    out[i + 2] = 44
                    out[i + 3] = a
    return out


# ---------------------------------------------------------------- вывод
def caption(img, kind, sub):
    W = SIZE
    H = SIZE + 56
    card = Image.new('RGB', (W, H), (10, 12, 18))
    card.paste(img, (0, 0), img)
    d = ImageDraw.Draw(card)
    try:
        f1 = ImageFont.truetype(FONT, 19)
        f2 = ImageFont.truetype(FONT, 12)
    except Exception:
        f1 = f2 = ImageFont.load_default()
    d.text((18, SIZE + 6), kind, font=f1, fill=(230, 240, 255))
    d.text((18, SIZE + 32), sub, font=f2, fill=(140, 160, 185))
    d.line([(0, SIZE + 1), (W, SIZE + 1)], fill=(30, 40, 56))
    return card


def save(px, folder, name, kind, sub):
    img = Image.frombytes('RGBA', (SIZE, SIZE), bytes(px))
    d = os.path.join(OUT, folder)
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, name + '.png')
    caption(img, kind, sub).save(path)
    print('  ', folder + '/' + name, round(os.path.getsize(path) / 1024), 'КБ')


def add_ring(px, R, color=(214, 198, 172), alpha=120, tilt_deg=25.0):
    """Кольцо под углом 25°, полупрозрачное, целиком в кадре."""
    cx = cy = SIZE / 2.0
    a = min(R * 1.55, 248.0)
    b = a * 0.42
    t = math.radians(tilt_deg)
    ca, sa = math.cos(t), math.sin(t)

    for y in range(SIZE):
        for x in range(SIZE):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            rx = dx * ca + dy * sa
            ry = -dx * sa + dy * ca
            e = math.hypot(rx / a, ry / b)
            if not (0.80 < e < 1.005):
                continue
            if 0.885 < e < 0.905:            # деление
                continue
            tt = 1.0 - abs(e - 0.93) / 0.10
            aa = clamp(tt, 0, 1) * alpha / 255.0
            if aa <= 0.01:
                continue
            # задняя половина кольца уходит за планету
            if dy < 0 and (dx * dx + dy * dy) < R * R:
                continue
            i = (y * SIZE + x) * 4
            da = px[i + 3] / 255.0
            oa = aa + da * (1 - aa)
            if oa <= 0:
                continue
            for c in range(3):
                px[i + c] = int(clamp((color[c] * aa + px[i + c] * da * (1 - aa)) / oa, 0, 255))
            px[i + 3] = int(clamp(oa * 255, 0, 255))


def add_atmosphere(px, R, color, strength=1.0):
    """Выраженная атмосфера: свечение снаружи и подсветка лимба изнутри."""
    cx = cy = SIZE / 2.0
    outer = R * 1.30
    for y in range(SIZE):
        for x in range(SIZE):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            d = math.hypot(dx, dy)
            if d > outer:
                continue
            i = (y * SIZE + x) * 4
            if d > R:
                t = 1.0 - (d - R) / (outer - R)
                a = clamp(pow(t, 2.2) * 0.30 * strength, 0, 1)
                if a <= 0.004:
                    continue
                da = px[i + 3] / 255.0
                oa = a + da * (1 - a)
                for c in range(3):
                    px[i + c] = int(clamp((color[c] * a + px[i + c] * da * (1 - a)) / oa, 0, 255))
                px[i + 3] = int(clamp(oa * 255, 0, 255))
            else:
                # светящийся лимб
                k = smoothstep(0.82, 1.0, d / R) * 0.16 * strength
                if k > 0.01 and px[i + 3] > 0:
                    for c in range(3):
                        px[i + c] = int(clamp(lerp(px[i + c], color[c], k), 0, 255))


def main():
    import sys
    global OUT, REV, SET_MODE
    only = None
    count = 3
    cycles = False
    rev = 3
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == '--only' and i + 1 < len(args):
            only = set(args[i + 1].split(','))
            i += 2
        elif args[i] == '--count' and i + 1 < len(args):
            count = int(args[i + 1])
            i += 2
        elif args[i] == '--rev' and i + 1 < len(args):
            rev = int(args[i + 1])
            i += 2
        elif args[i] == '--out' and i + 1 < len(args):
            OUT = args[i + 1]
            i += 2
        elif args[i] == '--cycles':
            cycles = True
            i += 1
        elif args[i] == '--set':
            SET_MODE = True
            i += 1
        else:
            i += 1
    want = lambda c: (only is None or c in only)

    REV = rev

    # циклы: чем выше ревизия, тем меньше суши и сильнее контраст
    sea_shift = (rev - 3) * 0.012
    lift_shift = (rev - 3) * 0.012
    for cfg in PLANETS.values():
        if cfg.get('lift'):
            cfg['lift'] = clamp(cfg['lift'] + lift_shift, 0.16, 0.34)
            cfg['sea'] = clamp(cfg['sea'] + sea_shift, 0.84, 0.95)
    for m in MOONS.values():
        if m.get('terrain') == 'continents':
            m['sea'] = clamp(m['sea'] + sea_shift, 0.42, 0.82)

    if want('planets'):
        print('планеты', 'набор x10' if SET_MODE else '')
        for kind in PLANETS:
            looks = PLANET_LOOKS[kind]
            if SET_MODE:
                n = 10
            else:
                n = (len(looks) if kind == 'gasGiant' else 1) if cycles else count
            for v in range(n):
                li = v % len(looks)
                base_look = looks[li]
                glook = GAS_LOOKS[kind][li] if kind in GAS_LOOKS else None
                if SET_MODE:
                    radius = base_look['r'] + (v % 5) * 5
                    seed = 4000 + sum(ord(c) for c in kind) + (v + 1) * 97
                else:
                    radius = base_look['r'] + (v // len(looks)) * 4
                    seed = 4000 + sum(ord(c) for c in kind) + v * 37
                m = planet_map(kind, seed, li)
                amb = (10, 12, 16) if kind in ('airless', 'metal') else (12, 18, 30)
                px = sphere(m, radius, ambient=amb)
                if kind == 'airless':
                    craters_on_sphere(px, seed + 5, 34, radius)
                elif kind == 'metal':
                    craters_on_sphere(px, seed + 5, 18, radius)
                if glook:
                    if glook.get('ring'):
                        rc, ra = glook['ring']
                        add_ring(px, radius, rc, ra)
                    if glook.get('atmo'):
                        add_atmosphere(px, radius, glook['atmo'], 1.0)
                folder = ('planets/' + kind) if SET_MODE else 'planets'
                name = ('%s-%02d' % (kind, v + 1)) if SET_MODE else (kind + '-' + str(v + 1))
                save(px, folder, name,
                     kind, 'вариант %d · радиус %d · палитра %s' % (v + 1, radius, base_look['pal']))

    if want('moons'):
        print('спутники', 'набор x10' if SET_MODE else '')
        for kind in MOONS:
            n = 10 if SET_MODE else (1 if cycles else count)
            for v in range(n):
                if SET_MODE:
                    seed = 6000 + sum(ord(c) for c in kind) + (v + 1) * 83
                else:
                    seed = 6000 + sum(ord(c) for c in kind) + v * 29
                px, craters = moon_sprite(kind, seed, v if SET_MODE else v % 3)
                radius = MOONS[kind]['r'] + (v % 4) * 5
                craters_on_sphere(px, seed + 7, craters, radius)
                folder = ('moons/' + kind) if SET_MODE else 'moons'
                name = ('%s-%02d' % (kind, v + 1)) if SET_MODE else (kind + '-' + str(v + 1))
                save(px, folder, name, kind,
                     'вариант %d · радиус %d · кратеров %d' % (v + 1, radius, craters))

    if want('stars') and not cycles:
        print('звёзды')
        for cls in STARS:
            for v in range(count):
                seed = 5000 + sum(ord(c) for c in cls) + v * 53
                px = star_sprite(cls, seed, v % 3)
                save(px, 'stars', cls + '-' + str(v + 1), cls,
                     'вариант %d · радиус %d' % (v + 1, STARS[cls]['r'] + (v % 3) * 10))

    if want('meteorites') and not cycles:
        print('метеориты')
        for size_kind in ('large', 'small'):
            for v in range(count):
                seed = 7000 + len(size_kind) * 10 + v * 61
                px = meteor_sprite(size_kind, seed, v % 3)
                save(px, 'meteorites', size_kind + '-' + str(v + 1), size_kind, 'вариант %d' % (v + 1))

    if want('blackholes') and not cycles:
        print('чёрные дыры')
        for v in range(count):
            px = blackhole_sprite(8000 + v * 71, v % 3)
            save(px, 'blackholes', 'blackhole-' + str(v + 1), 'чёрная дыра', 'вариант %d' % (v + 1))


if __name__ == '__main__':
    main()
