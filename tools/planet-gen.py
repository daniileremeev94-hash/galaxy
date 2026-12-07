#!/usr/bin/env python3
"""Генератор спрайтов планет для «Галактики 14400».

Что делает:
  1. Строит для каждой планеты свою равнопромежуточную карту (512x256):
     континенты, океаны, полярные шапки, горы, пояса газовых гигантов —
     всё от сида, поэтому две планеты одного типа не похожи.
  2. Проецирует карту на сферу (512x512, прозрачный фон), считает
     освещение, лимб и атмосферный ореол.
  3. Пишет PNG в sprites/planets/<тип>/<тип>-NN.png и контактный лист
     для просмотра.

Зависимости: только Pillow (numpy не нужен).
Запуск:
    python tools/planet-gen.py --type continental --count 24
    python tools/planet-gen.py --type all --count 24
"""
import argparse
import math
import os
import random
import sys
import zlib

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(ROOT, 'sprites', 'planets')

SIZE = 512          # размер холста спрайта
RADIUS = 167        # радиус диска планеты (в игре рисуется как r * 3.05)
MAP_W, MAP_H = 512, 256

LIGHT = (-0.60, -0.52, 0.55)   # направление света: сверху-слева, косое
LIGHT = tuple(c / math.sqrt(sum(v * v for v in LIGHT)) for c in LIGHT)


# ---------------------------------------------------------------- утилиты
def clamp(v, a, b):
    return a if v < a else b if v > b else v


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def ramp(stops, t):
    """stops: [(позиция, (r, g, b)), ...] по возрастанию позиции."""
    if t <= stops[0][0]:
        return stops[0][1]
    for i in range(1, len(stops)):
        p0, c0 = stops[i - 1]
        p1, c1 = stops[i]
        if t <= p1:
            k = (t - p0) / (p1 - p0) if p1 > p0 else 0.0
            return (lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k))
    return stops[-1][1]


def noise_layer(rng, w, h, size, blur=0):
    """Гладкий шум: случайная сетка w×h, растянутая до size."""
    im = Image.new('L', (w, h))
    im.putdata([rng.randrange(256) for _ in range(w * h)])
    im = im.resize(size, Image.BICUBIC)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return im


def fbm(rng, size, octaves=5, base=(6, 3)):
    """Фрактальный шум как изображение 'L' (0..255)."""
    acc = None
    amp = 1.0
    total = 0.0
    w, h = base
    for i in range(octaves):
        layer = noise_layer(rng, max(2, w), max(2, h), size)
        if acc is None:
            acc = layer
            total = amp
        else:
            total += amp
            acc = Image.blend(acc, layer, amp / total)
        amp *= 0.52
        w *= 2
        h *= 2
    return acc


def ridged(rng, size, octaves=5, base=(5, 3)):
    """Хребтовый шум — для гор и трещин."""
    acc = None
    amp = 1.0
    total = 0.0
    w, h = base
    for i in range(octaves):
        layer = noise_layer(rng, max(2, w), max(2, h), size)
        layer = layer.point(lambda v: 255 - abs(v - 127) * 2)
        if acc is None:
            acc = layer
            total = amp
        else:
            total += amp
            acc = Image.blend(acc, layer, amp / total)
        amp *= 0.55
        w *= 2
        h *= 2
    return acc


# ---------------------------------------------------------------- карты
def map_rocky(kind, seed):
    """Равнопромежуточная карта твёрдой планеты: RGB-байты W×H."""
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)

    height = fbm(rng, size, 5, (5, 3))
    detail = fbm(rng, size, 4, (16, 8))
    micro = fbm(rng, size, 4, (64, 32))
    waves = ridged(rng, size, 3, (40, 6))
    ridge = ridged(rng, size, 5, (6, 4))
    humid = fbm(random.Random(seed + 7717), size, 4, (4, 2))

    hpx = height.load()
    dpx = detail.load()
    mpx = micro.load()
    gpx = waves.load()
    rpx = ridge.load()
    wpx = humid.load()

    # палитры
    if kind == 'continental':
        stops_water = [(0.00, (4, 14, 40)), (0.30, (7, 32, 74)), (0.58, (12, 58, 108)),
                       (0.80, (20, 84, 128)), (0.93, (36, 112, 142)), (1.00, (66, 140, 156))]
        stops_land = [(0.00, (188, 176, 132)), (0.08, (124, 142, 84)), (0.24, (74, 116, 58)),
                      (0.42, (54, 96, 48)), (0.58, (86, 100, 60)), (0.72, (118, 106, 82)),
                      (0.86, (146, 140, 130)), (0.95, (214, 218, 220)), (1.00, (250, 252, 255))]
        sea = 0.50
    elif kind == 'ocean':
        stops_water = [(0.00, (2, 12, 38)), (0.35, (5, 28, 68)), (0.65, (9, 54, 106)),
                       (0.86, (18, 86, 138)), (0.96, (48, 132, 156)), (1.00, (96, 178, 176))]
        stops_land = [(0.00, (198, 190, 146)), (0.12, (104, 140, 84)), (0.40, (56, 104, 60)),
                      (0.70, (100, 108, 92)), (1.00, (212, 216, 216))]
        sea = 0.82
    elif kind == 'desert':
        stops_water = [(0.00, (12, 26, 42)), (0.60, (26, 62, 82)), (1.00, (72, 112, 116))]
        stops_land = [(0.00, (146, 86, 48)), (0.14, (188, 128, 70)), (0.34, (206, 158, 98)),
                      (0.52, (178, 120, 72)), (0.70, (128, 74, 54)), (0.86, (92, 66, 58)),
                      (1.00, (210, 194, 172))]
        sea = 0.22
    elif kind == 'frozen':
        stops_water = [(0.00, (10, 44, 78)), (0.50, (24, 86, 128)), (0.80, (62, 132, 170)),
                       (1.00, (128, 188, 214))]
        stops_land = [(0.00, (140, 182, 210)), (0.20, (188, 216, 236)), (0.45, (220, 234, 246)),
                      (0.70, (242, 246, 250)), (1.00, (255, 255, 255))]
        sea = 0.36
    elif kind == 'lava':
        stops_water = [(0.00, (14, 8, 8)), (0.60, (30, 16, 14)), (1.00, (52, 24, 20))]
        stops_land = [(0.00, (22, 12, 11)), (0.30, (40, 20, 17)), (0.52, (62, 32, 25)),
                      (0.68, (92, 48, 32)), (0.84, (150, 78, 38)), (1.00, (230, 152, 70))]
        sea = 0.0
    elif kind == 'metal':
        stops_water = [(0.00, (24, 26, 30)), (1.00, (42, 44, 48))]
        stops_land = [(0.00, (52, 50, 52)), (0.24, (82, 78, 76)), (0.46, (114, 100, 84)),
                      (0.62, (142, 106, 74)), (0.78, (104, 92, 88)), (1.00, (180, 182, 186))]
        sea = 0.0
    else:  # airless
        stops_water = [(0.00, (48, 46, 44)), (1.00, (70, 68, 66))]
        stops_land = [(0.00, (54, 52, 50)), (0.30, (80, 78, 76)), (0.55, (108, 106, 102)),
                      (0.75, (142, 140, 136)), (1.00, (188, 186, 182))]
        sea = 0.0

    out = bytearray(MAP_W * MAP_H * 3)

    for x in range(MAP_W):
        for y in range(MAP_H):
            lat = abs((y / (MAP_H - 1)) - 0.5) * 2.0      # 0 экватор, 1 полюс
            n1 = hpx[x, y] / 255.0
            n2 = dpx[x, y] / 255.0
            n3 = rpx[x, y] / 255.0
            n4 = wpx[x, y] / 255.0
            n5 = mpx[x, y] / 255.0

            # материки: крупные формы + рваная береговая линия
            elev = n1 * 0.70 + n2 * 0.14 + n3 * 0.09 + (n5 - 0.5) * 0.07
            elev += 0.09 * (1.0 - lat * lat) - 0.03
            elev = clamp(elev, 0.0, 1.0)

            if elev < sea:
                depth = elev / max(sea, 0.001)
                col = ramp(stops_water, depth)
                if depth > 0.82:
                    k = (depth - 0.82) / 0.18
                    col = (lerp(col[0], 96, k * 0.6), lerp(col[1], 156, k * 0.6), lerp(col[2], 168, k * 0.6))
                # течения: вытянутые полосы
                if kind in ('continental', 'ocean'):
                    streak = (gpx[x, y] / 255.0 - 0.5) * 0.20
                    col = (col[0] * (1 + streak), col[1] * (1 + streak), col[2] * (1 + streak * 0.8))
                ice = smoothstep(0.74, 0.97, lat) * (0.5 + 0.5 * n5)
                if ice > 0.01:
                    col = (lerp(col[0], 230, ice), lerp(col[1], 240, ice), lerp(col[2], 250, ice))
            else:
                t = (elev - sea) / max(1.0 - sea, 0.001)
                col = ramp(stops_land, t)

                # рельеф: подкраска склонов по перепаду высот (свет сверху-слева)
                hL = hpx[(x - 1) % MAP_W, y] / 255.0
                hR = hpx[(x + 1) % MAP_W, y] / 255.0
                hU = hpx[x, max(0, y - 1)] / 255.0
                hD = hpx[x, min(MAP_H - 1, y + 1)] / 255.0
                relief = 1.0 + ((hR - hL) * -1.35 + (hD - hU) * -1.05) * 3.2
                relief = clamp(relief, 0.55, 1.45)
                col = (col[0] * relief, col[1] * relief, col[2] * relief)

                # береговая линия
                if abs(elev - sea) < 0.012:
                    k = 1.0 - abs(elev - sea) / 0.012
                    col = (lerp(col[0], 198, k * 0.7), lerp(col[1], 186, k * 0.7), lerp(col[2], 142, k * 0.7))

                # влажность: сухие области уходят в оливу и охра, влажные — в тёмную зелень
                if kind in ('continental', 'ocean'):
                    dry = smoothstep(0.50, 0.82, 1.0 - n4) * (1.0 - smoothstep(0.55, 0.85, lat))
                    wet = smoothstep(0.45, 0.8, n4)
                    col = (lerp(col[0], 176, dry * 0.60 + wet * 0.05),
                           lerp(col[1], 138, dry * 0.55 - wet * 0.08),
                           lerp(col[2], 86, dry * 0.60 + wet * 0.05))
                    if wet > 0.2:
                        k = (wet - 0.2) * 0.35
                        col = (col[0] * (1 - k), col[1] * (1 - k * 0.2), col[2] * (1 - k))

                # горные гребни
                if n3 > 0.60 and kind not in ('lava', 'airless', 'metal'):
                    k = smoothstep(0.60, 0.95, n3) * 0.55
                    col = (lerp(col[0], 220, k), lerp(col[1], 224, k), lerp(col[2], 228, k))

                if kind == 'lava':
                    glow = smoothstep(0.52, 0.95, n3) * smoothstep(0.28, 0.72, n2)
                    col = (lerp(col[0], 255, glow), lerp(col[1], 110 + 100 * glow, glow), lerp(col[2], 36, glow * 0.9))
                if kind == 'metal':
                    vein = smoothstep(0.56, 0.9, n3)
                    col = (lerp(col[0], 198, vein * 0.72), lerp(col[1], 100, vein * 0.72), lerp(col[2], 54, vein * 0.72))

                # снег: у полюсов и на больших высотах
                if kind in ('continental', 'ocean', 'frozen', 'desert'):
                    snow = smoothstep(0.82, 0.98, lat) * 0.9 + smoothstep(0.80, 0.97, t) * 0.7
                    snow = clamp(snow, 0.0, 1.0)
                    if snow > 0.01:
                        col = (lerp(col[0], 238, snow), lerp(col[1], 244, snow), lerp(col[2], 252, snow))

            # мелкая зернистость, чтобы поверхность не была «пластиковой»
            grain = (n5 - 0.5) * 22.0
            i = (y * MAP_W + x) * 3
            out[i] = int(clamp(col[0] + grain, 0, 255))
            out[i + 1] = int(clamp(col[1] + grain, 0, 255))
            out[i + 2] = int(clamp(col[2] + grain, 0, 255))

    return out


def cloud_map(seed, coverage=0.62):
    """Карта облаков: белые вихри, гуще у экватора и в средних широтах."""
    rng = random.Random(seed + 4242)
    size = (MAP_W, MAP_H)
    base = fbm(rng, size, 5, (5, 3))
    wisp = fbm(random.Random(seed + 91), size, 4, (14, 8))
    bpx = base.load()
    wpx = wisp.load()

    out = bytearray(MAP_W * MAP_H)
    for x in range(MAP_W):
        for y in range(MAP_H):
            lat = abs((y / (MAP_H - 1)) - 0.5) * 2.0
            v = bpx[x, y] * 0.74 + wpx[x, y] * 0.26
            band = 0.72 + 0.55 * math.exp(-((lat - 0.06) / 0.13) ** 2) \
                        + 0.25 * math.exp(-((lat - 0.52) / 0.18) ** 2)
            v = v * band - (1.0 - coverage) * 90.0
            out[y * MAP_W + x] = int(clamp(v, 0, 255))
    return out


def map_gas(seed, solid=False):
    """Пояса газового гиганта: горизонтальные полосы + турбулентность."""
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)

    turb = fbm(rng, size, 5, (6, 4))
    swirl = fbm(random.Random(seed + 313), size, 4, (10, 6))
    fine = fbm(random.Random(seed + 907), size, 3, (28, 14))

    tpx = turb.load()
    spx = swirl.load()
    fpx = fine.load()

    if solid:
        stops = [(0.00, (58, 52, 60)), (0.20, (92, 84, 88)), (0.40, (132, 118, 104)),
                 (0.58, (112, 104, 108)), (0.76, (150, 140, 132)), (1.00, (188, 182, 176))]
    else:
        stops = [(0.00, (96, 74, 58)), (0.16, (160, 118, 82)), (0.32, (206, 174, 132)),
                 (0.48, (232, 214, 178)), (0.62, (208, 168, 120)), (0.76, (168, 128, 96)),
                 (0.90, (214, 190, 160)), (1.00, (240, 226, 198))]

    bands = rng.uniform(5.5, 11.0)          # число поясов
    phase = rng.uniform(0.0, 6.28)
    wobble = rng.uniform(0.6, 2.2)
    out = bytearray(MAP_W * MAP_H * 3)

    for x in range(MAP_W):
        for y in range(MAP_H):
            v = y / (MAP_H - 1)
            t = (tpx[x, y] / 255.0 - 0.5) * 0.55
            s = (spx[x, y] / 255.0 - 0.5) * 0.35
            f = fpx[x, y] / 255.0

            band = math.sin((v * bands + t * wobble) * 6.2832 + phase)
            band = band * 0.5 + 0.5
            band = clamp(band * 0.72 + s + (f - 0.5) * 0.16 + 0.14, 0.0, 1.0)
            col = ramp(stops, band)

            # тёмные вихри
            if s > 0.16:
                k = smoothstep(0.16, 0.24, s) * 0.45
                col = (col[0] * (1 - k), col[1] * (1 - k), col[2] * (1 - k))

            i = (y * MAP_W + x) * 3
            out[i] = int(clamp(col[0], 0, 255))
            out[i + 1] = int(clamp(col[1], 0, 255))
            out[i + 2] = int(clamp(col[2], 0, 255))

    return out


# ---------------------------------------------------------------- сфера
def build_sphere_tables():
    """Предрасчёт: для каждого пикселя холста — координаты на карте и свет."""
    cx = cy = SIZE / 2.0
    lon = [0.0] * (SIZE * SIZE)
    vv = [0.0] * (SIZE * SIZE)
    shade = [0.0] * (SIZE * SIZE)
    rim = [0.0] * (SIZE * SIZE)
    ndls = [0.0] * (SIZE * SIZE)
    alpha = [0] * (SIZE * SIZE)
    idx = []

    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x + 0.5 - cx) / RADIUS
            ny = (y + 0.5 - cy) / RADIUS
            d2 = nx * nx + ny * ny
            i = y * SIZE + x
            if d2 >= 1.0:
                # мягкий край: считаем цвет «на лимбе», а не чёрный ободок
                d = math.sqrt(d2)
                a = int(clamp((1.025 - d) / 0.025, 0.0, 1.0) * 255)
                alpha[i] = a
                if a == 0:
                    continue
                nz = 0.0
                lon[i] = math.atan2(nx, 0.0001) if abs(nx) > 1e-6 else 0.0
                vv[i] = 0.5 - math.asin(clamp(ny, -1.0, 1.0)) / math.pi
                ndl = 0.0
            else:
                nz = math.sqrt(max(0.0, 1.0 - d2))
                lon[i] = math.atan2(nx, nz)
                vv[i] = 0.5 - math.asin(clamp(ny, -1.0, 1.0)) / math.pi
                ndl = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0.0, 1.0)
                alpha[i] = 255
            ndls[i] = ndl
            shade[i] = 0.10 + 1.00 * math.pow(ndl, 1.15)
            rim[i] = math.pow(1.0 - nz, 2.0)
            idx.append(i)

    return lon, vv, shade, rim, ndls, alpha, idx


TABLES = None


def render_sphere(map_rgb, atmo, strength, u_off, soft_light=False, clouds=None, cloud_max=0.0):
    lon, vv, shade, rim, ndls, alpha, idx = TABLES
    out = bytearray(SIZE * SIZE * 4)

    for i in idx:
        u = lon[i] / 6.2832 + 0.5 + u_off
        u -= math.floor(u)
        v = vv[i]

        fx = u * (MAP_W - 1)
        fy = v * (MAP_H - 1)
        x0 = int(fx)
        y0 = int(fy)
        x1 = (x0 + 1) % MAP_W
        y1 = min(MAP_H - 1, y0 + 1)
        tx = fx - x0
        ty = fy - y0

        p00 = (y0 * MAP_W + x0) * 3
        p10 = (y0 * MAP_W + x1) * 3
        p01 = (y1 * MAP_W + x0) * 3
        p11 = (y1 * MAP_W + x1) * 3

        r = (map_rgb[p00] * (1 - tx) + map_rgb[p10] * tx) * (1 - ty) + \
            (map_rgb[p01] * (1 - tx) + map_rgb[p11] * tx) * ty
        g = (map_rgb[p00 + 1] * (1 - tx) + map_rgb[p10 + 1] * tx) * (1 - ty) + \
            (map_rgb[p01 + 1] * (1 - tx) + map_rgb[p11 + 1] * tx) * ty
        b = (map_rgb[p00 + 2] * (1 - tx) + map_rgb[p10 + 2] * tx) * (1 - ty) + \
            (map_rgb[p01 + 2] * (1 - tx) + map_rgb[p11 + 2] * tx) * ty

        sh = shade[i]
        if soft_light:
            sh = 0.42 + (sh - 0.05) * 0.60

        # облака: ниже и выше экватора их больше (как в ITCZ и у полюсов)
        if clouds is not None and cloud_max > 0.0:
            ci = y0 * MAP_W + x0
            c0 = clouds[ci]
            c1 = clouds[ci + (1 if x1 > x0 else 0)]
            cv = (c0 * (1 - tx) + c1 * tx) / 255.0
            cv = smoothstep(0.52, 0.86, cv) * cloud_max
            if cv > 0.002:
                r = lerp(r, 244, cv)
                g = lerp(g, 248, cv)
                b = lerp(b, 255, cv)

        r *= sh
        g *= sh
        b *= sh

        # ореол только на освещённой стороне — иначе получается неоновое кольцо
        k = rim[i] * strength * smoothstep(0.02, 0.30, ndls[i])
        r += (atmo[0] - r) * k
        g += (atmo[1] - g) * k
        b += (atmo[2] - b) * k

        o = i * 4
        out[o] = int(clamp(r, 0, 255))
        out[o + 1] = int(clamp(g, 0, 255))
        out[o + 2] = int(clamp(b, 0, 255))
        out[o + 3] = alpha[i]

    return out


def draw_craters(px, seed, count, tone):
    """Кратеры в экранном пространстве — только для безвоздушных/металлических."""
    rng = random.Random(seed)
    cx = cy = SIZE / 2
    for _ in range(count):
        a = rng.uniform(0, 6.2832)
        d = math.sqrt(rng.uniform(0, 0.92)) * RADIUS
        x = int(cx + math.cos(a) * d)
        y = int(cy + math.sin(a) * d)
        rad = rng.uniform(3, 16) * (1.0 - d / RADIUS * 0.35)
        for oy in range(int(-rad), int(rad) + 1):
            for ox in range(int(-rad), int(rad) + 1):
                px_x = x + ox
                px_y = y + oy
                if not (0 <= px_x < SIZE and 0 <= px_y < SIZE):
                    continue
                dd = math.hypot(ox, oy) / rad
                if dd > 1.0:
                    continue
                i = (px_y * SIZE + px_x) * 4
                if px[i + 3] == 0:
                    continue
                # тень на верхней-левой кромке, свет на нижней-правой
                k = 1.0 + (-0.55 if oy < 0 and ox < 0 else 0.45) * (1.0 - dd) * 0.55
                px[i] = int(clamp(px[i] * k + tone[0] * 0.04, 0, 255))
                px[i + 1] = int(clamp(px[i + 1] * k + tone[1] * 0.04, 0, 255))
                px[i + 2] = int(clamp(px[i + 2] * k + tone[2] * 0.04, 0, 255))


def add_haze(px, atmo, strength):
    """Свечение атмосферы: мягкое наложение с корректным альфа-смешением."""
    cx = cy = SIZE / 2
    width = 7.0
    for y in range(SIZE):
        for x in range(SIZE):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            d = math.hypot(dx, dy)
            if d <= RADIUS - 1.0:
                continue
            i = (y * SIZE + x) * 4
            fall = math.exp(-((d - RADIUS) / width) ** 2)
            nx = dx / max(d, 1e-6)
            ny = dy / max(d, 1e-6)
            lit = clamp(0.30 + 0.70 * (nx * LIGHT[0] + ny * LIGHT[1]), 0.0, 1.0)
            sa = clamp(fall * strength, 0.0, 1.0) * lit
            if sa <= 0.002:
                continue
            da = px[i + 3] / 255.0
            oa = sa + da * (1.0 - sa)
            if oa <= 0:
                continue
            for c in range(3):
                px[i + c] = int(clamp((atmo[c] * sa + px[i + c] * da * (1.0 - sa)) / oa, 0, 255))
            px[i + 3] = int(clamp(oa * 255, 0, 255))


# ---------------------------------------------------------------- типы
TYPES = {
    'continental': dict(rock=True, atmo=(118, 176, 240), rim=0.0, craters=0, glow=0.9),
    'ocean': dict(rock=True, atmo=(110, 176, 240), rim=0.0, craters=0, glow=0.9),
    'desert': dict(rock=True, atmo=(238, 176, 126), rim=0.0, craters=0, glow=0.7),
    'frozen': dict(rock=True, atmo=(196, 226, 250), rim=0.0, craters=0, glow=0.8),
    'lava': dict(rock=True, atmo=(238, 128, 74), rim=0.0, craters=0, glow=0.9),
    'metal': dict(rock=True, atmo=(188, 164, 132), rim=0.0, craters=26, glow=0.45),
    'airless': dict(rock=True, atmo=(160, 160, 160), rim=0.0, craters=42, glow=0.0),
    'gas-giant': dict(rock=False, atmo=(244, 206, 172), rim=0.0, craters=0, glow=0.9),
    'solid-giant': dict(rock=False, atmo=(186, 190, 206), rim=0.0, craters=0, glow=0.7),
}


def make_sprite(kind, index, seed):
    cfg = TYPES[kind]
    if cfg['rock']:
        m = map_rocky(kind, seed)
    else:
        m = map_gas(seed, solid=(kind == 'solid-giant'))

    clouds = None
    cloud_max = 0.0
    if kind in ('continental', 'ocean', 'frozen'):
        clouds = cloud_map(seed, coverage=0.6 if kind != 'ocean' else 0.5)
        cloud_max = 0.72 if kind == 'continental' else 0.6

    px = bytearray(render_sphere(m, cfg['atmo'], cfg['rim'], rng_off(seed),
                                 soft_light=not cfg['rock'],
                                 clouds=clouds, cloud_max=cloud_max))
    if cfg['craters']:
        draw_craters(px, seed + 55, cfg['craters'], (200, 196, 190))
    if cfg['glow']:
        add_haze(px, cfg['atmo'], cfg['glow'] * 1.5)

    img = Image.frombytes('RGBA', (SIZE, SIZE), bytes(px))
    return img


def rng_off(seed):
    return (seed % 997) / 997.0


# ---------------------------------------------------------------- вывод
def contact_sheet(paths, cols, out_path, label=True):
    n = len(paths)
    rows = (n + cols - 1) // cols
    cell = 256
    pad = 8
    sheet = Image.new('RGB', (cols * (cell + pad) + pad, rows * (cell + pad) + pad), (8, 10, 16))
    for i, p in enumerate(paths):
        im = Image.open(p).convert('RGBA').resize((cell, cell), Image.LANCZOS)
        bg = Image.new('RGBA', (cell, cell), (8, 10, 16, 255))
        bg.alpha_composite(im)
        x = pad + (i % cols) * (cell + pad)
        y = pad + (i // cols) * (cell + pad)
        sheet.paste(bg.convert('RGB'), (x, y))
    sheet.save(out_path)
    print('контактный лист:', out_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--type', default='continental', help='тип планеты или all')
    ap.add_argument('--count', type=int, default=24)
    ap.add_argument('--seed', type=int, default=14400)
    ap.add_argument('--out', default=SPRITES)
    ap.add_argument('--preview', default=None)
    args = ap.parse_args()

    kinds = list(TYPES) if args.type == 'all' else [args.type]
    for kind in kinds:
        if kind not in TYPES:
            sys.exit('неизвестный тип: ' + kind)

    global TABLES
    TABLES = build_sphere_tables()

    for kind in kinds:
        d = os.path.join(args.out, kind)
        os.makedirs(d, exist_ok=True)
        made = []
        for i in range(1, args.count + 1):
            seed = args.seed * 1000 + zlib.crc32(f'{kind}:{i}'.encode()) % 100000
            img = make_sprite(kind, i, seed)
            name = f'{kind}-{i:02d}.png'
            p = os.path.join(d, name)
            img.save(p, optimize=True)
            made.append(p)
            print(f'  {name}  {os.path.getsize(p) / 1024:.0f} КБ')
        if args.preview:
            contact_sheet(made, 6, args.preview)


if __name__ == '__main__':
    main()
