/* ==========================================================================
   Биосфера планеты: откуда взялась жизнь и до чего дошла.

   Правила:
   - жизнь возможна на твёрдых мирах земного типа; металлические и
     твёрдые гиганты безжизненны, на газовых гигантах — только вирусы;
   - происхождение выбирается детерминированно из сида, по условиям планеты;
   - уровень — число от 0 до 7.9: 0 нет жизни, 1 вирусы, 2 одноклеточные,
     3 простейшие многоклеточные, 4 ткани и нервы, 5 развитая биосфера,
     6 полуразумные, 7.0 племена … 7.9 галактическая;
   - биосферы до 7.0 статичны (не эволюционируют). Если биосфера способна
     дойти до 5 уровня, позже на её основе может появиться ИИ-цивилизация 7.0;
   - подземный океан — отдельный слой жизни, может существовать параллельно
     с поверхностной биосферой.

   Модуль без DOM: используется игрой (карточка, анимация, колонизация)
   и тестами (test/consistency.js).
   ========================================================================== */
(function (root) {
  'use strict';

  // Миры, где в принципе возможна жизнь. Металлические и гиганты — вне списка.
  const TERRA = { desert: 1, continental: 1, ocean: 1, frozen: 1 };

  // Шансы и пороги (этап 1: только почва под ИИ, сами расы не создаются)
  const LIFE_BASE_CHANCE = 0.27;      // было 0.09, по решению ×3
  const GAS_VIRUS_CHANCE = 0.03;      // вирусы на газовых гигантах
  const SUBSURFACE_CHANCE = 0.2;      // подземный океан на водных мирах
  const CIV_SPAWN_CHANCE = 0.3;       // доля подходящих биосфер, которые «берёт ИИ»
  const CIV_START_STAGE = 7;          // ИИ-цивилизация появляется сразу на 7.0
  const CIV_MAX_STAGE = 7.9;          // верхняя граница шкалы
  const SEMI_CHANCE = 0.12;           // шанс, что биосфера у потолка станет полуразумной (6)

  function hashStr(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function rngFor() {
    let a = hashStr(Array.prototype.join.call(arguments, ':'));
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const dep = (p, k, v) => !!(p.deposits && p.deposits[k] >= (v == null ? 0.2 : v));
  const inT = (p, a, b) => p.temperature >= a && p.temperature <= b;
  const t = (p) => p.typeKey;
  const isTerra = (p) => !!(p && TERRA[t(p)] && !p.isDwarf);
  const isDwarf = (p) => !!(p && p.isDwarf && TERRA[t(p)]);

  // ---------- 12 путей зарождения ----------
  // w — вес при выборе, start/cap — с какого уровня начинается и до какого доходит
  const ORIGINS = [
    {
      key: 'meteor', name: 'Метеорит', w: 9, start: 2, cap: 5,
      why: 'жизнь занесена извне: ограниченный набор генов, часть проявится позже',
      cond: p => (isTerra(p) || isDwarf(p)) && (dep(p, 'water') || p.atmo > 0) && inT(p, -60, 220)
    },
    {
      key: 'broth', name: 'Первичный бульон', w: 14, start: 1, cap: 5,
      why: 'органика в воде, молнии и ультрафиолет собрали первые молекулы',
      cond: p => t(p) === 'ocean' && dep(p, 'water') && inT(p, 0, 120) && p.atmo > 0
    },
    {
      key: 'vent', name: 'Гидротермальные источники', w: 13, start: 1, cap: 4,
      why: 'подводные гейзеры: энергия из химии, а не из света',
      cond: p => t(p) === 'ocean' && dep(p, 'water') && inT(p, -10, 200)
    },
    {
      key: 'rna', name: 'РНК с нуля', w: 12, start: 1, cap: 5,
      why: 'самореплицирующиеся молекулы, конкуренция репликаторов, затем клетка',
      cond: p => (isTerra(p) || isDwarf(p)) && (dep(p, 'water') || dep(p, 'sand')) && inT(p, 0, 90)
    },
    {
      key: 'wreck', name: 'Крушение корабля', w: 4, start: 3, cap: 7,
      why: 'выжившие ассимилировались как инвазивный вид и забыли родную цивилизацию',
      cond: p => isTerra(p) && dep(p, 'water') && inT(p, -20, 140)
    },
    {
      key: 'ice', name: 'Подлёдный океан', w: 9, start: 1, cap: 3,
      why: 'жизнь у подводных гейзеров под корой, выход через трещины льда',
      cond: p => (t(p) === 'desert' || t(p) === 'continental' || t(p) === 'ocean') && dep(p, 'water') && p.temperature <= -20
    },
    {
      key: 'crust', name: 'Трещины коры', w: 8, start: 1, cap: 2,
      why: 'подземная жизнь в породах, медленное расширение тоннелей',
      cond: p => (t(p) === 'desert' || t(p) === 'metal' || p.isDwarf) && (p.temperature <= -20 || p.temperature >= 200)
    },
    {
      key: 'mud', name: 'Вулканические грязевые котлы', w: 8, start: 1, cap: 3,
      why: 'термофилы в горячей грязи: быстрые мутации, высокий риск вымирания',
      cond: p => (t(p) === 'continental' || t(p) === 'desert') && dep(p, 'water') && dep(p, 'sulfur') && inT(p, 40, 160)
    },
    {
      key: 'virus', name: 'Вирусное зарождение', w: 7, start: 0, cap: 2,
      why: 'паразитические репликаторы объединились и «изобрели» клетку как носитель',
      cond: p => (isTerra(p) || isDwarf(p)) && (dep(p, 'water') || p.atmo > 0)
    },
    {
      key: 'radiation', name: 'Радиационные мутации', w: 6, start: 1, cap: 3,
      why: 'жизнь питается радиацией: медленный метаболизм, высокая устойчивость',
      cond: p => dep(p, 'uranium', 0.5)
    },
    {
      key: 'clay', name: 'Жизнь из глины', w: 6, start: 1, cap: 4,
      why: 'минеральные матрицы собирают органику, сначала жизнь похожа на кристалл',
      cond: p => (isTerra(p) || isDwarf(p)) && dep(p, 'water') && (dep(p, 'sand') || dep(p, 'stone')) && inT(p, 0, 80)
    },
    {
      key: 'thaw', name: 'Короткие оттепели', w: 7, start: 1, cap: 3,
      why: 'жизнь в мерзлоте активна рывками при оттепелях: медленная, но почти неубиваемая',
      cond: p => dep(p, 'water') && p.temperature <= -20
    }
  ];

  const BY_KEY = {};
  ORIGINS.forEach(o => { BY_KEY[o.key] = o; });

  // Отдельное зарождение для подземного океана: не связано с поверхностью.
  // Потолок 5 — этого достаточно, чтобы позже «включилась» ИИ-цивилизация.
  const SUBSURFACE_ORIGIN = {
    key: 'underice', name: 'Подземный океан', w: 1, start: 1, cap: 5,
    why: 'замкнутый океан под корой: своя экосистема, без выхода на поверхность',
    cond: p => !!p
  };

  const STAGE_NAMES = [
    'безжизненная',
    'репликаторы (вирусы)',
    'одноклеточные',
    'простейшие многоклеточные',
    'сложные многоклеточные',
    'развитая биосфера',
    'полуразумные'
  ];
  // 10 подуровней шкалы 7.0…7.9
  const CIV_NAMES = [
    'племена', 'древние царства', 'век металла', 'средневековье',
    'промышленная', 'ранний космос', 'экспансия',
    'межпланетная', 'межзвёздная', 'галактическая'
  ];

  function stageName(stage) {
    if (stage >= 7) {
      const i = Math.min(CIV_NAMES.length - 1, Math.round((stage - 7) * 10));
      return CIV_NAMES[i];
    }
    return STAGE_NAMES[Math.round(stage)] || STAGE_NAMES[0];
  }

  function stageTitle(stage) {
    return stage >= 7 ? 'Уровень 7.' + Math.round((stage - 7) * 10) : 'Уровень ' + Math.round(stage);
  }

  // цена колонизации: стерильный мир дороже (купола, кислород, замкнутый цикл)
  function colonyFactor(bio) {
    if (!bio || !bio.alive) return 2.5;
    const s = bio.stage;
    if (s <= 2) return 1.0;
    if (s <= 5) return 1.2;
    if (s <= 6.9) return 1.6;
    return 4.0;                       // разумных можно только завоевать
  }

  function none(p) {
    return {
      alive: false, stage: 0, origin: null, originName: 'Жизни нет',
      wreck: false, events: [], age: 0, extinctions: 0, planetId: p ? p.id : -1,
      layer: 'surface', civilizable: false, civ: null,
      surfaceWater: !!(p && p.surfaceWater)
    };
  }

  function pick(rnd, list) {
    let total = 0;
    for (const o of list) total += o.w;
    let x = rnd() * total;
    for (const o of list) { x -= o.w; if (x <= 0) return o; }
    return list[list.length - 1];
  }

  function eligible(p) {
    if (!p) return [];
    if (t(p) === 'gasGiant' || t(p) === 'solidGiant' || t(p) === 'metal') return [];
    return ORIGINS.filter(o => {
      try { return o.cond(p); } catch (e) { return false; }
    });
  }

  // Газовые гиганты: только вирусы, низкий шанс, без цивилизации.
  function gasVirus(p, seed) {
    const rnd = rngFor('bio-gas', seed, p.id);
    if (rnd() > GAS_VIRUS_CHANCE) return none(p);
    const stage = 1 + (rnd() < 0.5 ? 0 : 1);
    return {
      alive: true, stage,
      origin: 'virus', originName: 'Вирусное зарождение',
      why: 'вирусные репликаторы в верхних слоях атмосферы',
      wreck: false, events: [], age: Math.round(5 + rnd() * 35),
      extinctions: 0, planetId: p.id,
      layer: 'surface', civilizable: false, civ: null,
      surfaceWater: false
    };
  }

  // ---------- биосфера обычной планеты ----------
  function forPlanet(p, seed) {
    if (!p) return none(p);
    if (t(p) === 'solidGiant' || t(p) === 'metal') return none(p);
    if (t(p) === 'gasGiant') return gasVirus(p, seed);

    // жизнь — редкость: даже на подходящем мире она появляется не всегда
    const rnd = rngFor('bio', seed, p.id);
    let chance = LIFE_BASE_CHANCE;
    if (dep(p, 'water') || p.surfaceWater) chance += 0.05;
    if (p.atmo > 0) chance += 0.04;
    if (t(p) === 'ocean' || t(p) === 'frozen') chance += 0.06;
    if (p.isDwarf) chance *= 0.5;
    if (rnd() > chance) return none(p);

    // «крушение корабля» — не зарождение, а событие: для случайных миров его нет
    const list = eligible(p).filter(o => o.key !== 'wreck');
    if (!list.length) return none(p);

    const o = pick(rnd, list);
    const span = o.cap - o.start;
    let stage = o.start + Math.min(span, Math.floor(Math.pow(rnd(), 1.8) * (span + 1)));

    // редкие вымирания откатывают уровень
    const ext = stage > o.start + 1 && rnd() < 0.22 ? 1 : 0;
    if (ext) stage = Math.max(o.start, stage - 1);

    // у самого потолка биосфера иногда становится полуразумной (6),
    // но дальше 7.0 сама не идёт — это уже цивилизация
    if (stage === o.cap && o.cap >= 5 && rnd() < SEMI_CHANCE) stage = 6;

    return {
      alive: stage > 0,
      stage,
      origin: o.key,
      originName: o.name,
      wreck: o.key === 'wreck',
      why: o.why,
      extinctions: ext,
      events: [],
      age: Math.round(20 + rnd() * 80),
      planetId: p.id,
      layer: 'surface',
      // почва под ИИ: биосфера способна дойти до 5 уровня
      civilizable: o.cap >= 5,
      civ: null,
      surfaceWater: !!p.surfaceWater
    };
  }

  // ---------- подземный океан ----------
  // Отдельный слой жизни. Может существовать параллельно с поверхностной.
  function forSubsurface(p, seed) {
    if (!p) return null;
    if (t(p) === 'gasGiant' || t(p) === 'solidGiant' || t(p) === 'metal') return null;
    const hasWater = dep(p, 'water') || p.surfaceWater || t(p) === 'ocean' || t(p) === 'frozen';
    if (!hasWater) return null;

    const rnd = rngFor('bio-sub', seed, p.id);
    let chance = SUBSURFACE_CHANCE;
    if (p.isDwarf) chance *= 0.5;
    if (rnd() > chance) return null;

    const o = SUBSURFACE_ORIGIN;
    const span = o.cap - o.start;
    let stage = o.start + Math.min(span, Math.floor(Math.pow(rnd(), 1.8) * (span + 1)));
    const ext = stage > o.start + 1 && rnd() < 0.22 ? 1 : 0;
    if (ext) stage = Math.max(o.start, stage - 1);
    if (stage === o.cap && rnd() < SEMI_CHANCE) stage = 6;

    return {
      alive: stage > 0,
      stage,
      origin: o.key,
      originName: o.name,
      why: o.why,
      wreck: false,
      extinctions: ext,
      events: [],
      age: Math.round(20 + rnd() * 80),
      planetId: p.id,
      layer: 'subsurface',
      civilizable: true,
      civ: null,
      surfaceWater: !!p.surfaceWater
    };
  }

  // ---------- биосфера родной планеты игрока ----------
  // К началу игры местный вид уже разумен: уровень 7.0 (племена)
  function forHome(p, seed) {
    const list = eligible(p);
    const rnd = rngFor('home', seed, p.id);
    const o = list.length ? pick(rnd, list) : BY_KEY.meteor;

    const events = [];
    const stages = [];
    for (let s = Math.max(1, Math.round(o.start)); s <= 6; s++) stages.push(s);
    stages.push(7);

    let pos = 0.06;
    const gaps = [0.10, 0.13, 0.14, 0.15, 0.14, 0.12, 0.16];
    let idx = 0;
    for (const s of stages) {
      events.push({ at: pos, stage: s, text: 'уровень ' + s + ' · ' + stageName(s) });
      pos += gaps[idx % gaps.length];
      idx++;
    }

    // 0–2 вымирания: откат на уровень и возврат
    const exts = rnd() < 0.45 ? (rnd() < 0.3 ? 2 : 1) : 0;
    for (let i = 0; i < exts; i++) {
      const at = clamp01(0.25 + rnd() * 0.5);
      events.push({ at, stage: Math.max(1, 4 - i), text: 'вымирание и выжившие' });
    }
    events.sort((a, b) => a.at - b.at);

    return {
      alive: true,
      stage: 7,
      origin: o.key,
      originName: o.name,
      why: o.why,
      wreck: o.key === 'wreck',
      extinctions: exts,
      events,
      age: Math.round(60 + rnd() * 40),
      planetId: p.id,
      layer: 'surface',
      civilizable: true,
      civ: null,
      surfaceWater: !!p.surfaceWater
    };
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // краткая строка для карточки планеты
  function describe(bio) {
    if (!bio || !bio.alive) return 'Жизни нет';
    return bio.originName + ' · ' + stageTitle(bio.stage) + ' (' + stageName(bio.stage) + ')';
  }

  // ---------- почва под будущие ИИ-расы ----------
  // Пока только предикаты: сами фракции/расы не создаются.
  function canCivilize(bio) {
    return !!(bio && bio.alive && bio.civilizable);
  }

  function civAppears(bio, seed, planetId) {
    if (!canCivilize(bio)) return false;
    const rnd = rngFor('civ', seed, planetId == null ? bio.planetId : planetId);
    return rnd() < CIV_SPAWN_CHANCE;
  }

  const API = {
    ORIGINS, BY_KEY, SUBSURFACE_ORIGIN,
    forPlanet, forHome, forSubsurface, none,
    stageName, stageTitle, describe, colonyFactor,
    canCivilize, civAppears,
    TERRA, isTerra,
    LIFE_BASE_CHANCE, GAS_VIRUS_CHANCE, SUBSURFACE_CHANCE,
    CIV_SPAWN_CHANCE, CIV_START_STAGE, CIV_MAX_STAGE, CIV_NAMES
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.BIOSPHERE = API;
})(typeof self !== 'undefined' ? self : this);
