#!/usr/bin/env python3
"""Планеты из AI-тайлов: пустыни и льды.

Каждый запуск делает один вариант и подписывает его (тип · вариант · ревизия).
Тайлы берутся из art/planets/ai-tiles/tiles и обрезаются, чтобы не попал
водяной знак в правом нижнем углу.

Запуск:
    python tools/planet-tiles.py --type desert --seed 101 --variant 1 --rev 1
"""
import argparse
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILES = os.path.join(ROOT, 'art', 'planets', 'ai-tiles', 'tiles')
OUT_ROOT = r'C:\Users\admin\Desktop\тесты'
FONT = r'C:\Windows\Fonts\segoeui.ttf'

SIZE = 512          # холст спрайта
RADIUS = 167
MAP_W, MAP_H = 1024, 512
LIGHT = (-0.58, -0.52, 0.62)
LIGHT = tuple(c / math.sqrt(sum(v * v for v in LIGHT)) for c in LIGHT)

# --- настройки циклов: тут крутим параметры между ревизиями ---
PRESETS = {
    'desert': dict(
        base=('sand', 7.0),           # тайл и масштаб
        rock=('land', 4.5),           # каменистые плато
        rock_level=0.55,
        cap=0.70,                     # сила полярных шапок
        warp=0.55,                    # доменное искажение
        dune=0.12,                    # сила дюн
        contrast=1.18,
        tint=(0.99, 0.95, 0.90),      # тёплый сдвиг
        tile_mix=0.30,                # сколько исходного цвета тайла оставить
        detail_gain=0.80,             # микроконтраст фактуры
        craters=0,
        spin=0.70,                    # поворот выборки тайла, чтобы не было полос
        albedo=0.30,                  # крупные светлые/тёмные области
        relief=11.0,                  # подкраска склонов
        canyon=0.55,                  # каньоны и трещины
        basin=0.45,                   # крупные тёмные низины
        grain=0.22,                   # мелкая зернистость
    ),
    'frozen': dict(
        base=('ice3', 8.0),
        rock=('ice2', 5.0),
        rock_level=0.52,
        cap=0.95,
        warp=0.42,
        dune=0.10,
        contrast=1.25,
        tint=(0.90, 1.00, 1.10),
        tile_mix=0.15,
        craters=6,
        spin=-0.55,
        spin2=0.85,
        detail_gain=0.80,
        albedo=0.12,
        relief=18.0,
        canyon=0.85,
        canyon_min=0.42,
        crevasse_tint=0.60,
        basin=0.25,
        grain=0.10,
        shards=0.38,
        bright=1.28,
        ambient=(14, 26, 44),
    ),
}

LABEL = {'desert': 'Пустынная планета', 'frozen': 'Ледяная планета'}


# ---------------------------------------------------------------- утилиты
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


def noise_layer(rng, w, h, size, blur=0):
    im = Image.new('L', (w, h))
    im.putdata([rng.randrange(256) for _ in range(w * h)])
    im = im.resize(size, Image.BICUBIC)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return im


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


def load_tile(name):
    """Тайл 400×400 без водяного знака, зеркальная мозаика 2×2 (бесшовно)."""
    im = Image.open(os.path.join(TILES, name + '.png')).convert('RGB')
    im = im.crop((56, 40, 456, 440)).resize((512, 512), Image.LANCZOS)
    mosaic = Image.new('RGB', (1024, 1024))
    mosaic.paste(im, (0, 0))
    mosaic.paste(im.transpose(Image.FLIP_LEFT_RIGHT), (512, 0))
    mosaic.paste(im.transpose(Image.FLIP_TOP_BOTTOM), (0, 512))
    mosaic.paste(im.transpose(Image.ROTATE_180), (512, 512))
    return mosaic.tobytes()


_TILE_CACHE = {}


def tile(name):
    if name not in _TILE_CACHE:
        _TILE_CACHE[name] = load_tile(name)
    return _TILE_CACHE[name]


TW = TH = 1024


def sample(buf, u, v):
    """Билинейная выборка по зеркальной мозаике: без швов и складок."""
    x = (u % 1.0) * TW
    y = (v % 1.0) * TH
    x0, y0 = int(x), int(y)
    x1, y1 = (x0 + 1) % TW, (y0 + 1) % TH
    fx, fy = x - x0, y - y0
    i00 = (y0 * TW + x0) * 3
    i10 = (y0 * TW + x1) * 3
    i01 = (y1 * TW + x0) * 3
    i11 = (y1 * TW + x1) * 3
    out = [0.0, 0.0, 0.0]
    for c in range(3):
        out[c] = (buf[i00 + c] * (1 - fx) + buf[i10 + c] * fx) * (1 - fy) + \
                 (buf[i01 + c] * (1 - fx) + buf[i11 + c] * fx) * fy
    return out


# ---------------------------------------------------------------- карта
PALETTES = {
    'desert': {
        'low': [(0.00, (74, 46, 30)), (0.22, (120, 74, 44)), (0.42, (162, 104, 60)),
                (0.60, (196, 138, 84)), (0.76, (214, 166, 110)), (0.90, (230, 198, 152)),
                (1.00, (244, 228, 198))],
        'rock': [(0.00, (58, 44, 38)), (0.45, (96, 74, 62)), (0.75, (132, 108, 92)),
                 (1.00, (176, 154, 136))],
        'cap': (226, 236, 244),
    },
    'frozen': {
        'low': [(0.00, (36, 66, 92)), (0.25, (72, 112, 140)), (0.45, (128, 168, 194)),
                (0.65, (186, 214, 232)), (0.82, (226, 240, 250)), (1.00, (252, 254, 255))],
        'rock': [(0.00, (70, 110, 136)), (0.50, (130, 170, 196)), (1.00, (226, 240, 250))],
        'cap': (255, 255, 255),
    },
}


def make_map(kind, seed):
    p = PRESETS[kind]
    pal = PALETTES[kind]
    rng = random.Random(seed)
    size = (MAP_W, MAP_H)

    warp1 = fbm(rng, size, 4, (3, 2)).load()
    warp2 = fbm(random.Random(seed + 11), size, 4, (4, 2)).load()
    macro = fbm(random.Random(seed + 23), size, 5, (5, 3)).load()
    micro = fbm(random.Random(seed + 31), size, 4, (32, 16)).load()
    dunes = ridged(random.Random(seed + 41), size, 4, (52, 6)).load()
    canyons = ridged(random.Random(seed + 61), size, 5, (7, 4)).load()
    basins = fbm(random.Random(seed + 71), size, 3, (2, 1)).load()
    fine = fbm(random.Random(seed + 81), size, 4, (96, 48)).load()

    base = tile(p['base'][0])
    rock = tile(p['rock'][0])
    s_base = p['base'][1]
    s_rock = p['rock'][1]

    tile_mix = p['tile_mix']
    contrast = p['contrast']
    tint = p['tint']
    detail_gain = p.get('detail_gain', 0.0)
    albedo = p.get('albedo', 0.0)
    relief = p.get('relief', 0.0)
    ca, sa = math.cos(p.get('spin', 0.0)), math.sin(p.get('spin', 0.0))
    cb, sb = math.cos(p.get('spin2', p.get('spin', 0.0) + 1.1)), math.sin(p.get('spin2', p.get('spin', 0.0) + 1.1))
    out = bytearray(MAP_W * MAP_H * 3)

    for x in range(MAP_W):
        for y in range(MAP_H):
            lat = abs((y / (MAP_H - 1)) - 0.5) * 2.0
            u = x / MAP_W
            v = y / (MAP_H - 1)

            du = (warp1[x, y] / 255 - 0.5) * p['warp']
            dv = (warp2[x, y] / 255 - 0.5) * p['warp'] * 0.45

            c1 = sample(base, (u * ca - v * sa) * s_base + du, (u * sa + v * ca) * s_base * 0.55 + dv)
            c2 = sample(rock, (u * cb - v * sb) * s_rock - du * 0.7, (u * sb + v * cb) * s_rock * 0.5 - dv * 0.7)

            l1 = (c1[0] * 0.299 + c1[1] * 0.587 + c1[2] * 0.114) / 255.0
            l2 = (c2[0] * 0.299 + c2[1] * 0.587 + c2[2] * 0.114) / 255.0

            h = macro[x, y] / 255.0
            hp = micro[x, y] / 255.0
            elev = clamp(h * 0.72 + hp * 0.28, 0, 1)

            # каменистые плато: там, где горный тайл светлее и выше
            rockK = smoothstep(p['rock_level'] - 0.08, p['rock_level'] + 0.1, h) * clamp(0.4 + l2, 0.4, 1.2)
            col_base = ramp(pal['low'], clamp(elev * contrast, 0, 1))
            col_rock = ramp(pal['rock'], clamp(l2 * contrast, 0, 1))
            col = [lerp(col_base[i], col_rock[i], rockK) for i in range(3)]

            # подмешиваем исходный цвет тайла, чтобы фактура читалась
            col[0] = lerp(col[0], c1[0], tile_mix)
            col[1] = lerp(col[1], c1[1], tile_mix)
            col[2] = lerp(col[2], c1[2], tile_mix)

            # дюны/заструги: только пятнами, а не по всей планете
            if p['dune'] > 0:
                patch = smoothstep(0.42, 0.78, h)
                d = (dunes[x, y] / 255 - 0.5) * patch
                k = 1.0 + d * p['dune']
                col[0] *= k
                col[1] *= k
                col[2] *= k

            # крупные светлые и тёмные области — планета не должна быть ровной
            if albedo:
                k = 1.0 + (h - 0.5) * albedo
                col[0] *= k
                col[1] *= k
                col[2] *= k

            # рельеф: склоны светлее/темнее в зависимости от перепада высот
            if relief:
                xl = x - 1 if x > 0 else x
                xr = x + 1 if x < MAP_W - 1 else x
                yu = y - 1 if y > 0 else y
                yd = y + 1 if y < MAP_H - 1 else y
                dx = (macro[xr, y] - macro[xl, y]) / 255.0
                dy = (macro[x, yd] - macro[x, yu]) / 255.0
                k = clamp(1.0 + (dx * -1.35 + dy * -1.05) * relief, 0.55, 1.55)
                col[0] *= k
                col[1] *= k
                col[2] *= k

            # каньоны/трещины: узкие тёмные линии по хребтам шума
            canyon = p.get('canyon', 0.0)
            if canyon:
                cmin = p.get('canyon_min', 0.60)
                cv = canyons[x, y] / 255.0
                if cv > cmin:
                    k = 1.0 - (cv - cmin) / (1.0 - cmin) * canyon
                    col[0] *= k
                    col[1] *= k
                    col[2] *= k
                    if p.get('crevasse_tint'):
                        t = (cv - cmin) / (1.0 - cmin) * p['crevasse_tint']
                        col[0] = lerp(col[0], 34, t)
                        col[1] = lerp(col[1], 62, t)
                        col[2] = lerp(col[2], 104, t)

            # низины: тёмный базальт в крупных впадинах
            basin = p.get('basin', 0.0)
            if basin:
                bv = basins[x, y] / 255.0
                k = 1.0 - smoothstep(0.45, 0.15, bv) * basin
                k2 = 1.0 + smoothstep(0.55, 0.85, bv) * basin * 0.3
                col[0] *= k * k2
                col[1] *= k * k2
                col[2] *= k * k2

            # микроконтраст: фактура тайла должна быть видна
            if detail_gain:
                k = 1.0 + (hp - 0.5) * detail_gain
                col[0] *= k
                col[1] *= k
                col[2] *= k

            # полярные шапки
            if p['cap'] > 0:
                cap = smoothstep(0.72, 0.98, lat) * p['cap'] * (0.6 + 0.4 * hp)
                if cap > 0.01:
                    for i in range(3):
                        col[i] = lerp(col[i], pal['cap'][i], cap)

            # тонировка
            col[0] = clamp(col[0] * tint[0], 0, 255)
            col[1] = clamp(col[1] * tint[1], 0, 255)
            col[2] = clamp(col[2] * tint[2], 0, 255)

            # мелкая зернистость: убирает «пластилиновую» гладкость
            if p.get('grain'):
                k = 1.0 + (fine[x, y] / 255.0 - 0.5) * p['grain']
                col[0] *= k
                col[1] *= k
                col[2] *= k

            if p.get('bright'):
                col[0] *= p['bright']
                col[1] *= p['bright']
                col[2] *= p['bright']

            # ледяные гребни: светлые острые пики
            shards = p.get('shards', 0.0)
            if shards:
                k = 1.0 + smoothstep(0.62, 0.92, fine[x, y] / 255.0) * shards
                col[0] *= k
                col[1] *= k
                col[2] *= k

            i = (y * MAP_W + x) * 3
            out[i] = int(clamp(col[0], 0, 255))
            out[i + 1] = int(clamp(col[1], 0, 255))
            out[i + 2] = int(clamp(col[2], 0, 255))

    return out


# ---------------------------------------------------------------- сфера
def add_craters(px, seed, count, tone):
    """Кратеры в экранном пространстве: светлый вал и тень внутри."""
    rng = random.Random(seed)
    cx = cy = SIZE / 2
    for _ in range(count):
        a = rng.uniform(0, 6.2832)
        d = math.sqrt(rng.uniform(0.05, 0.9)) * RADIUS
        x = int(cx + math.cos(a) * d)
        y = int(cy + math.sin(a) * d)
        rad = rng.uniform(4, 18) * (1.0 - 0.45 * d / RADIUS)
        for oy in range(int(-rad), int(rad) + 1):
            for ox in range(int(-rad), int(rad) + 1):
                px_x, px_y = x + ox, y + oy
                if not (0 <= px_x < SIZE and 0 <= px_y < SIZE):
                    continue
                dd = math.hypot(ox, oy) / rad
                if dd > 1.0:
                    continue
                i = (px_y * SIZE + px_x) * 4
                if px[i + 3] == 0:
                    continue
                # внешний вал светлее, внутренняя часть темнее
                if dd > 0.78:
                    f = 1.0 + 0.12 * (dd - 0.78) / 0.22
                else:
                    f = 1.0 - 0.16 * (1.0 - dd / 0.78)
                px[i] = int(clamp(px[i] * f, 0, 255))
                px[i + 1] = int(clamp(px[i + 1] * f, 0, 255))
                px[i + 2] = int(clamp(px[i + 2] * f, 0, 255))


def render_sphere(map_rgb, ambient=None):
    out = bytearray(SIZE * SIZE * 4)
    cx = cy = SIZE / 2.0
    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x + 0.5 - cx) / RADIUS
            ny = (y + 0.5 - cy) / RADIUS
            d2 = nx * nx + ny * ny
            if d2 >= 1.0:
                d = math.sqrt(d2)
                a = int(clamp((1.02 - d) / 0.02, 0, 1) * 255)
                if a == 0:
                    continue
                nz = 0.0
            else:
                a = 255
                nz = math.sqrt(1.0 - d2)

            lon = math.atan2(nx, max(nz, 0.0001))
            u = lon / 6.2832 + 0.5
            u -= math.floor(u)
            v = 0.5 - math.asin(clamp(ny, -1, 1)) / math.pi

            fx = u * (MAP_W - 1)
            fy = v * (MAP_H - 1)
            x0, y0 = int(fx), int(fy)
            x1, y1 = (x0 + 1) % MAP_W, min(MAP_H - 1, y0 + 1)
            tx, ty = fx - x0, fy - y0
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

            ndl = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1)
            sh = 0.06 + 1.02 * math.pow(ndl, 1.25)
            limb = 0.55 + 0.45 * math.pow(max(nz, 0.0), 0.40)
            k = sh * limb

            i = (y * SIZE + x) * 4
            if ambient:
                amb = (1.0 - ndl) * (0.25 + 0.75 * nz)
                out[i] = int(clamp(r * k + ambient[0] * amb, 0, 255))
                out[i + 1] = int(clamp(g * k + ambient[1] * amb, 0, 255))
                out[i + 2] = int(clamp(b * k + ambient[2] * amb, 0, 255))
            else:
                out[i] = int(clamp(r * k, 0, 255))
                out[i + 1] = int(clamp(g * k, 0, 255))
                out[i + 2] = int(clamp(b * k, 0, 255))
            out[i + 3] = a
    return out

def with_caption(img, text, sub):
    W = SIZE
    H = SIZE + 62
    card = Image.new('RGB', (W, H), (10, 12, 18))
    card.paste(img, (0, 0), img)
    d = ImageDraw.Draw(card)
    try:
        f1 = ImageFont.truetype(FONT, 20)
        f2 = ImageFont.truetype(FONT, 13)
    except Exception:
        f1 = f2 = ImageFont.load_default()
    d.text((20, SIZE + 8), text, font=f1, fill=(230, 240, 255))
    d.text((20, SIZE + 36), sub, font=f2, fill=(140, 160, 185))
    d.line([(0, SIZE + 1), (W, SIZE + 1)], fill=(30, 40, 56))
    return card


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--type', required=True, choices=list(PRESETS))
    ap.add_argument('--seed', type=int, default=101)
    ap.add_argument('--variant', type=int, default=1)
    ap.add_argument('--rev', type=int, default=1)
    args = ap.parse_args()

    m = make_map(args.type, args.seed)
    px = render_sphere(m, PRESETS[args.type].get('ambient'))
    craters = PRESETS[args.type].get('craters', 0)
    if craters:
        add_craters(px, args.seed + 7, craters, (200, 190, 170))
    sphere = Image.frombytes('RGBA', (SIZE, SIZE), bytes(px))

    sub = 'сид %d · вариант %d · ревизия %d' % (args.seed, args.variant, args.rev)
    card = with_caption(sphere, LABEL[args.type], sub)

    d = os.path.join(OUT_ROOT, 'пустыни' if args.type == 'desert' else 'ледяные')
    os.makedirs(d, exist_ok=True)
    name = '%s-v%02d-r%02d.png' % (args.type, args.variant, args.rev)
    path = os.path.join(d, name)
    card.save(path)
    print('готово:', path, round(os.path.getsize(path) / 1024), 'КБ')


if __name__ == '__main__':
    main()
