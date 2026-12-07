#!/usr/bin/env python3
"""Спрайты для игры: 24 варианта безвоздушных и ледяных планет + все спутники.

Пишет файлы прямо в sprites/ в том виде и с теми именами, которые ждёт ui.js:
    sprites/planets/airless/airless-01.png … -24
    sprites/planets/frozen/frozen-01.png … -24
    sprites/moons/<dir>/moon-<dir>-01.png … -24

Запуск:  python tools/make-game-sprites.py [--n 24] [--only planets,moons]
"""
import argparse
import importlib.util
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

spec = importlib.util.spec_from_file_location('og', os.path.join(ROOT, 'tools', 'object-gen.py'))
og = importlib.util.module_from_spec(spec)
spec.loader.exec_module(og)

PLANET_R = 167      # тело спрайта = r * 3.05 в игре
MOON_R = 150        # MOON_SPRITE_K = 512 / 150

PLANET_KINDS = ['airless', 'frozen']
MOON_KINDS = ['barren', 'continental', 'frozen', 'lava', 'ocean']


def save_raw(px, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.frombytes('RGBA', (og.SIZE, og.SIZE), bytes(px)).save(path, optimize=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--n', type=int, default=24)
    ap.add_argument('--only', default='planets,moons')
    ap.add_argument('--rev', type=int, default=4)
    args = ap.parse_args()
    only = set(args.only.split(','))
    og.REV = args.rev

    if 'planets' in only:
        for kind in PLANET_KINDS:
            d = os.path.join(ROOT, 'sprites', 'planets', kind)
            looks = og.PLANET_LOOKS[kind]
            print('планеты', kind, 'x', args.n)
            for v in range(args.n):
                li = v % len(looks)
                seed = 9000 + sum(ord(c) for c in kind) + (v + 1) * 131
                m = og.planet_map(kind, seed, li)
                amb = (10, 12, 16) if kind in ('airless', 'metal') else (12, 18, 30)
                px = og.sphere(m, PLANET_R, ambient=amb)
                if kind == 'airless':
                    og.craters_on_sphere(px, seed + 5, 34, PLANET_R)
                name = '%s-%02d.png' % (kind, v + 1)
                save_raw(px, os.path.join(d, name))
                print('  ', name, round(os.path.getsize(os.path.join(d, name)) / 1024), 'КБ')

    if 'moons' in only:
        for kind in MOON_KINDS:
            og.MOONS[kind]['r'] = MOON_R
            d = os.path.join(ROOT, 'sprites', 'moons', kind)
            print('спутники', kind, 'x', args.n)
            for v in range(args.n):
                seed = 9500 + sum(ord(c) for c in kind) + (v + 1) * 113
                px, craters = og.moon_sprite(kind, seed, v % 3)
                og.craters_on_sphere(px, seed + 7, craters, MOON_R)
                name = 'moon-%s-%02d.png' % (kind, v + 1)
                save_raw(px, os.path.join(d, name))
                print('  ', name, round(os.path.getsize(os.path.join(d, name)) / 1024), 'КБ')


if __name__ == '__main__':
    main()
