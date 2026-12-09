/* ==========================================================================
   Вид планеты: какой спрайт показывать для планеты с её типом,
   температурой, атмосферой и карликовостью.

   Правила подобраны так, чтобы картинка не противоречила карточке:
   раскалённый «океан» не может быть синим, а ледяная «пустыня» — песчаной.
   Модуль без DOM: используется и в игре, и в тестах (test/consistency.js).
   ========================================================================== */
(function (root) {
  'use strict';

  const DIR = {
    continental: 'continental',
    ocean: 'ocean',
    desert: 'desert',
    frozen: 'frozen',
    gasGiant: 'gas-giant',
    solidGiant: 'solid-giant',
    metal: 'metal',
    airless: 'airless',
    lava: 'lava'
  };

  // границы, при которых тип «перекрашивается» в другое состояние
  const HOT_LAVA = 520;       // выше — расплавленная поверхность
  const HOT_SCORCHED = 260;   // выше — выжженная пустыня вместо воды/зелени
  const COLD_FROZEN = -20;    // ниже — всё сковано льдом

  function artType(p) {
    if (!p) return DIR.desert;
    const t = Number(p.temperature) || 0;
    const key = p.typeKey;

    // гиганты всегда полосатые: это их природа, температура не меняет вид
    if (key === 'gasGiant' || key === 'solidGiant') return DIR[key];

    // карликовые планеты: атмосферы нет, поэтому только лёд/камень/лава
    if (p.isDwarf) {
      if (t >= HOT_LAVA) return DIR.lava;
      if (t <= COLD_FROZEN) return DIR.frozen;
      const dep = p.deposits || {};
      const rocky = dep.iron || dep.copper || dep.uranium || dep.tungsten || dep.stone;
      return rocky ? DIR.airless : DIR.desert;
    }

    if (key === 'frozen') return DIR.frozen;

    if (key === 'metal') {
      if (t >= HOT_LAVA + 180) return DIR.lava;
      if (t <= COLD_FROZEN - 10) return DIR.frozen;
      return DIR.metal;
    }

    if (t >= HOT_LAVA) return DIR.lava;              // любая твёрдая планета плавится
    if (t <= COLD_FROZEN) return DIR.frozen;         // и замерзает

    if (key === 'ocean') {
      return t >= HOT_SCORCHED ? DIR.desert : DIR.ocean;   // вода выкипела — сухая кора
    }
    if (key === 'continental') {
      return t >= HOT_SCORCHED ? DIR.desert : DIR.continental;
    }
    if (key === 'desert') return DIR.desert;

    return DIR[key] || DIR.desert;
  }

  function spriteFile(dir, n) {
    n = 1 + ((n % 24) + 24) % 24;
    return dir + '-' + (n < 10 ? '0' + n : n) + '.webp';
  }

  function spritePath(p) {
    const dir = artType(p);
    return 'sprites/planets/' + dir + '/' + spriteFile(dir, p.id * 7 + 3);
  }

  // атмосфера и температура подкрашивают готовый спрайт
  const ATMO_KEYS = { none: 0, breathable: 1, thin: 2, toxic: 3, methane: 4, hydrogen: 5 };

  function filter(p) {
    let atmo = 0;
    if (p) atmo = typeof p.atmo === 'string' ? (ATMO_KEYS[p.atmo] || 0) : (p.atmo || 0);
    const f = [];
    if (atmo === 0) f.push('saturate(0.55)', 'brightness(0.88)');
    else if (atmo === 2) f.push('saturate(0.8)', 'brightness(0.96)');
    else if (atmo === 3) f.push('hue-rotate(35deg)', 'saturate(1.15)');
    else if (atmo === 4) f.push('hue-rotate(70deg)', 'saturate(1.05)');
    else if (atmo === 5) f.push('hue-rotate(-25deg)', 'saturate(0.9)');
    if (p) {
      if (p.temperature >= 500) f.push('sepia(0.14)');
      else if (p.temperature <= 170) f.push('brightness(1.05)');
    }
    return f.length ? f.join(' ') : 'none';
  }

  const API = { DIR, artType, spriteFile, spritePath, filter, HOT_LAVA, HOT_SCORCHED, COLD_FROZEN };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.PLANET_ART = API;
})(typeof self !== 'undefined' ? self : this);
