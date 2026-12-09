/* ==========================================================================
   Племя: докосмическая эра.
   Отдельная модель поселения для первого среза:
   - жители и жилища, перенаселение;
   - работы-слайдеры (еда, дерево, камень, охота, кожевник, мастер,
     разведка, исследования, плавка);
   - стройка со слайдером людей (убывающая отдача);
   - исследования за ресурсы и время (25% сразу, остальное постепенно);
   - разведка недр по слоям, медь и плавильня с освоением;
   - сезоны, события, хроника.
   Чистая логика, без DOM. Работает в браузере и в Node.
   ========================================================================== */
(function (root) {
  'use strict';

  const CFG = {
    DAY_HOURS: 24,
    SEASON_HOURS: 24,
    MAX_POP: 120,
    MATURE_HOURS: 48,
    START_POP: 8,
    BUILD_BASE: 6,
    BUILD_PENALTY: 0.15,
    FOOD_PER_POP: 0.5,
    WATER_PER_POP: 0.4,
    STORAGE_BASE: 150,
    STORAGE_PER: 150,
    MASTERY_PER_HOUR: 0.1
  };

  const SEASONS = [
    { key: 'summer', name: 'Лето', icon: '☀️' },
    { key: 'autumn', name: 'Осень', icon: '🍂' },
    { key: 'winter', name: 'Зима', icon: '❄️' },
    { key: 'spring', name: 'Весна', icon: '🌱' }
  ];

  const RES = {
    food:    { name: 'Еда',         icon: '🍖', unit: 'ед' },
    water:   { name: 'Вода',        icon: '💧', unit: 'ед' },
    wood:    { name: 'Дерево',      icon: '🌲', unit: 'ед' },
    stone:   { name: 'Камень',      icon: '⛰', unit: 'ед' },
    hide:    { name: 'Кожа',        icon: '🟫', unit: 'ед' },
    clothes: { name: 'Одежда',      icon: '🧵', unit: 'шт' },
    weapons: { name: 'Оружие',      icon: '🏹', unit: 'шт' },
    tools:   { name: 'Инструменты', icon: '🪓', unit: 'шт' },
    ore:     { name: 'Руда',        icon: '🪨', unit: 'ед' },
    copper:  { name: 'Медь',        icon: '🟠', unit: 'ед' },
    scrap:   { name: 'Брак',        icon: '🗑', unit: 'ед' },
    dishes:  { name: 'Посуда',      icon: '🏺', unit: 'шт' }
  };

  const JOBS = [
    { key: 'food',     name: 'Собирательство', icon: '🍖', fixed: Infinity },
    { key: 'wood',     name: 'Дерево',         icon: '🌲', fixed: Infinity },
    { key: 'stone',    name: 'Камень',         icon: '⛰', fixed: Infinity },
    { key: 'hunt',     name: 'Охота',          icon: '🏹', fixed: Infinity, armed: true },
    { key: 'tanner',   name: 'Кожевник',       icon: '🟫', fixed: 1 },
    { key: 'master',   name: 'Мастер',         icon: '🛠', fixed: 1 },
    { key: 'explore',  name: 'Разведка',       icon: '🔭', fixed: Infinity },
    { key: 'research', name: 'Исследования',   icon: '📖', fixed: Infinity },
    { key: 'smelter',  name: 'Плавка',         icon: '🔥', fixed: 1, building: 'smelter' }
  ];

  const BUILDINGS = {
    dwelling:  { key: 'dwelling',  name: 'Жилище',    icon: '🛖', cost: { wood: 10, stone: 5 },  base: 6,  max: 30, housing: 4 },
    tanner:    { key: 'tanner',    name: 'Кожевня',   icon: '🟫', cost: { wood: 15, stone: 5 },  base: 8,  max: 1 },
    workshop:  { key: 'workshop',  name: 'Мастерская', icon: '🛠', cost: { wood: 20, stone: 10 }, base: 10, max: 1 },
    well:      { key: 'well',      name: 'Колодец',   icon: '💧', cost: { wood: 10, stone: 10 }, base: 6,  max: 1 },
    warehouse: { key: 'warehouse', name: 'Склад',     icon: '📦', cost: { wood: 20, stone: 10 }, base: 8,  max: 4, storage: CFG.STORAGE_PER },
    smelter:   { key: 'smelter',   name: 'Плавильня', icon: '🔥', cost: { wood: 30, stone: 40 }, base: 10, max: 1, tech: 'copperSmelt' }
  };

  const IDEAS = {
    stoneTools: {
      key: 'stoneTools', name: 'Каменные инструменты', icon: '🪓',
      cost: { wood: 10, stone: 10 }, hours: 4,
      desc: 'Инструменты ускоряют добычу. Каменные иногда ломаются.',
      reason: 'Без инструментов добыча медленная'
    },
    tanning: {
      key: 'tanning', name: 'Дубление кожи', icon: '🧵',
      cost: { hide: 8, wood: 5 }, hours: 4,
      desc: 'Больше одежды из кожи. Одежда нужна жителям.',
      reason: 'С охоты пошла кожа'
    },
    bowSpear: {
      key: 'bowSpear', name: 'Лук и копьё', icon: '🏹',
      cost: { wood: 12, stone: 4 }, hours: 5,
      desc: 'Позволяет вооружать охотников.',
      reason: 'Охота без оружия невозможна'
    },
    warmHouses: {
      key: 'warmHouses', name: 'Тёплые жилища', icon: '🔥',
      cost: { wood: 18, stone: 10 }, hours: 5,
      desc: 'Зимой жители меньше страдают.',
      reason: 'Скоро зима, жилища холодные'
    },
    copperSmelt: {
      key: 'copperSmelt', name: 'Плавка меди', icon: '🟠',
      cost: { wood: 25, stone: 20 }, hours: 8,
      desc: 'Открывает плавильню: медь, посуда, путь к сплавам.',
      reason: 'В недрах найдена медная руда',
      needs: 'copper'
    }
  };

  const LAYERS = [
    { name: 'Поверхность',            hours: 8,  reveal: { wood: 30, stone: 30 }, note: 'Лес и камни рядом' },
    { name: 'Недра 0.2–20%',          hours: 12, reveal: { ore: 40 }, note: 'Найдена медная руда', copper: true },
    { name: 'Глубокие недра 20–80%',  hours: 20, reveal: { ore: 80 }, note: 'Богатая руда глубже' },
    { name: 'Ядро 80–100%',           hours: 30, reveal: { ore: 120 }, note: 'Редкие металлы в ядре' }
  ];

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const r1 = v => Math.round(v * 100) / 100;

  function hash(str) {
    let h = 2166136261;
    str = String(str);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rand(s) {
    s.rndState = (Math.imul(s.rndState, 1664525) + 1013904223) >>> 0;
    return s.rndState / 4294967296;
  }

  function log(s, text, type) {
    s.chronicle.push({ t: s.t, day: s.day, text: text, type: type || 'info' });
    if (s.chronicle.length > 80) s.chronicle.shift();
  }

  // ---------- создание ----------
  function create(seed) {
    const s = {
      seed: String(seed || 'tribe-' + Date.now()),
      rndState: hash(seed || 'tribe'),
      t: 0,
      day: 1,
      speed: 0,
      res: { food: 60, water: 40, wood: 30, stone: 20, hide: 0, clothes: 8, weapons: 0, tools: 0, ore: 0, copper: 0, scrap: 0, dishes: 0 },
      pop: CFG.START_POP,
      children: [],
      housing: 8,
      happiness: 60,
      skills: { food: 1, wood: 1, stone: 1, hunt: 1, tanner: 1, master: 1, explore: 1, research: 1, smelter: 1 },
      jobs: { food: 2, wood: 1, stone: 1, hunt: 0, tanner: 1, master: 0, explore: 1, research: 0, smelter: 0 },
      masterMode: 'weapons',
      buildings: { dwelling: 2, tanner: 1, workshop: 1, well: 1 },
      build: null,
      research: null,
      done: {},
      unlock: {},
      explore: { layer: 0, progress: 0 },
      smelt: { mastery: 0 },
      survive: 0.25,          // часы сытости/воды
      growth: 0,
      flags: {},
      season: 0,
      events: 0,
      nextEvent: 9,
      chronicle: []
    };
    log(s, 'Племя основано. Жителей: ' + s.pop + '.', 'start');
    return s;
  }

  // ---------- производные величины ----------
  function totalPop(s) { return s.pop + s.children.length; }
  function seasonOf(s) { return SEASONS[Math.floor(s.t / CFG.SEASON_HOURS) % 4]; }
  function storageCap(s) {
    return CFG.STORAGE_BASE + (s.buildings.warehouse || 0) * CFG.STORAGE_PER;
  }
  function housingOf(s) {
    return (s.buildings.dwelling || 0) * BUILDINGS.dwelling.housing;
  }
  function effOf(s) { return 0.7 + (s.happiness / 100) * 0.4; }

  function jobCap(s, key) {
    const def = JOBS.find(j => j.key === key);
    if (!def) return 0;
    if (def.building && !(s.buildings[def.building] > 0)) return 0;
    const current = s.jobs[key] || 0;
    const others = Math.max(0, assignedWorkers(s) - current);
    const freeFor = Math.max(0, s.pop - others);
    if (def.fixed !== Infinity) return Math.min(def.fixed, freeFor);
    if (def.armed) {
      if (!s.done.bowSpear) return 0;
      return Math.min(freeFor, Math.floor((s.res.weapons || 0) / 2));
    }
    return freeFor;
  }

  function assignedWorkers(s) {
    let sum = 0;
    for (const j of JOBS) sum += s.jobs[j.key] || 0;
    return sum;
  }

  // ---------- управление работами ----------
  function setJob(s, key, value) {
    const cap = jobCap(s, key);
    const v = clamp(Math.round(value), 0, cap);
    s.jobs[key] = v;
    normalizeJobs(s);
    return s.jobs[key];
  }

  function normalizeJobs(s) {
    // ставим капы
    for (const j of JOBS) {
      const cap = jobCap(s, j.key);
      if ((s.jobs[j.key] || 0) > cap) s.jobs[j.key] = cap;
    }
    // сумма не больше взрослых
    let total = assignedWorkers(s);
    let guard = 0;
    while (total > s.pop && guard++ < 500) {
      let worst = null;
      for (const j of JOBS) {
        if ((s.jobs[j.key] || 0) <= 0) continue;
        if (!worst || s.jobs[j.key] > s.jobs[worst]) worst = j.key;
      }
      if (!worst) break;
      s.jobs[worst]--;
      total--;
    }
  }

  // ---------- стройка ----------
  function canBuild(s, key) {
    const def = BUILDINGS[key];
    if (!def) return { ok: false, why: 'Неизвестная постройка' };
    if ((s.buildings[key] || 0) >= def.max) return { ok: false, why: 'Достигнут предел' };
    if (def.tech && !s.done[def.tech]) return { ok: false, why: 'Нужна технология' };
    if (s.build) return { ok: false, why: 'Сначала достройте текущее' };
    for (const k in def.cost) {
      if ((s.res[k] || 0) + 1e-9 < def.cost[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + def.cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function startBuild(s, key) {
    const chk = canBuild(s, key);
    if (!chk.ok) return chk;
    const def = chk.def;
    for (const k in def.cost) s.res[k] -= def.cost[k];
    s.build = { key: key, progress: 0, workers: 0 };
    log(s, 'Начата стройка: ' + def.name, 'build');
    return { ok: true, def: def };
  }

  function buildWorkers(s) {
    if (!s.build) return 0;
    return Math.max(0, s.pop - assignedWorkers(s));
  }

  function setBuildWorkers(s, n) {
    if (!s.build) return 0;
    const free = Math.max(0, s.pop - assignedWorkers(s));
    s.build.workers = clamp(Math.round(n), 0, free);
    return s.build.workers;
  }

  function buildHours(s, key, workers) {
    if (!workers) return Infinity;
    return BUILDINGS[key].base / (workers * (1 + CFG.BUILD_PENALTY * Math.max(0, workers - 2)));
  }

  // ---------- исследования ----------
  function ideaVisible(s, key) {
    const idea = IDEAS[key];
    if (!idea) return false;
    if (s.done[key] || (s.research && s.research.key === key)) return false;
    if (idea.needs === 'copper' && !s.flags.copper) return false;
    if (key === 'tanning' && (s.res.hide || 0) <= 0 && !s.flags.hunted) return false;
    return true;
  }

  function canResearch(s, key) {
    const idea = IDEAS[key];
    if (!idea) return { ok: false, why: 'Неизвестная идея' };
    if (s.done[key]) return { ok: false, why: 'Уже изучено' };
    if (s.research) return { ok: false, why: 'Идёт другое исследование' };
    if (!ideaVisible(s, key)) return { ok: false, why: 'Идея пока недоступна' };
    const upfront = {};
    for (const k in idea.cost) upfront[k] = idea.cost[k] * 0.25;
    for (const k in upfront) {
      if ((s.res[k] || 0) + 1e-9 < upfront[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + Math.ceil(upfront[k]) };
      }
    }
    return { ok: true, idea: idea, upfront: upfront };
  }

  function startResearch(s, key) {
    const chk = canResearch(s, key);
    if (!chk.ok) return chk;
    for (const k in chk.upfront) s.res[k] -= chk.upfront[k];
    s.research = { key: key, progress: 0, need: chk.idea.hours };
    log(s, 'Начато исследование: ' + chk.idea.name, 'research');
    return { ok: true, idea: chk.idea };
  }

  function researchRemaining(s) {
    const r = s.research;
    if (!r) return null;
    const idea = IDEAS[r.key];
    const left = {};
    for (const k in idea.cost) left[k] = idea.cost[k] * 0.75;
    return left;
  }

  // ---------- тик ----------
  function step(s, dt) {
    s.t += dt;
    s.day = Math.floor(s.t / CFG.DAY_HOURS) + 1;
    s.season = Math.floor(s.t / CFG.SEASON_HOURS) % 4;
    const season = SEASONS[s.season];
    const winter = season.key === 'winter';

    normalizeJobs(s);

    const eff = effOf(s);
    const workers = Math.max(1, s.pop);
    const toolBonus = 1 + 0.25 * Math.min(1, (s.res.tools || 0) / workers);
    const J = s.jobs;

    // производство
    s.res.food += (J.food || 0) * 3 * eff * (winter ? 0.5 : 1) * toolBonus * dt;
    s.res.wood += (J.wood || 0) * 2 * eff * (winter ? 0.8 : 1) * toolBonus * dt;
    s.res.stone += (J.stone || 0) * 1.5 * eff * toolBonus * dt;

    if ((J.hunt || 0) > 0) {
      const n = Math.min(J.hunt, Math.floor((s.res.weapons || 0) / 2));
      if (n > 0) {
        s.res.food += n * 1.5 * eff * dt;
        s.res.hide += n * 0.6 * eff * dt;
        s.flags.hunted = true;
      }
    }

    if ((J.tanner || 0) > 0) {
      const rate = s.done.tanning ? 0.45 : 0.3;
      const want = (J.tanner || 0) * rate * 2 * dt;
      const used = Math.min(s.res.hide, want);
      s.res.hide -= used;
      s.res.clothes += used * 0.5;
    }

    if ((J.master || 0) > 0) {
      const n = J.master;
      if (s.masterMode === 'tools' && s.done.stoneTools) {
        const wood = Math.min(s.res.wood, n * 0.5 * dt);
        const stone = Math.min(s.res.stone, n * 0.4 * dt);
        s.res.wood -= wood;
        s.res.stone -= stone;
        s.res.tools += n * 1.5 * dt * Math.min(1, (wood + stone) / Math.max(1e-6, n * 0.9 * dt));
      } else {
        const wood = Math.min(s.res.wood, n * 0.5 * dt);
        s.res.wood -= wood;
        s.res.weapons += n * 2 * dt * Math.min(1, wood / Math.max(1e-6, n * 0.5 * dt));
      }
    }

    // вода из колодца
    if ((s.buildings.well || 0) > 0) s.res.water += 6 * dt;

    // разведка недр
    if ((J.explore || 0) > 0 && s.explore.layer < LAYERS.length) {
      s.explore.progress += (J.explore || 0) * 0.5 * eff * dt;
      const layer = LAYERS[s.explore.layer];
      if (s.explore.progress >= layer.hours) {
        s.explore.progress = 0;
        s.explore.layer++;
        for (const k in layer.reveal) s.res[k] = (s.res[k] || 0) + layer.reveal[k];
        if (layer.copper) s.flags.copper = true;
        log(s, 'Разведка: ' + layer.name + '. ' + layer.note + '.', 'explore');
      }
    }

    // исследования
    if (s.research) {
      const n = J.research || 0;
      if (n > 0) {
        const idea = IDEAS[s.research.key];
        const perHour = {};
        let canPay = true;
        for (const k in idea.cost) {
          perHour[k] = idea.cost[k] * 0.75 / idea.hours;
          if ((s.res[k] || 0) < perHour[k] * dt) canPay = false;
        }
        if (canPay) {
          for (const k in perHour) s.res[k] -= perHour[k] * dt;
          s.research.progress += n * eff * dt;
          if (s.research.progress >= s.research.need) {
            const key = s.research.key;
            s.done[key] = true;
            s.research = null;
            if (key === 'stoneTools') s.unlock.tools = true;
            log(s, 'Изучено: ' + idea.name + '.', 'research');
          }
        }
      }
    }

    // плавка
    if ((J.smelter || 0) > 0 && (s.buildings.smelter || 0) > 0) {
      const n = J.smelter;
      const oreUse = Math.min(s.res.ore, n * 0.6 * dt);
      const woodUse = Math.min(s.res.wood, n * 0.4 * dt);
      s.res.ore -= oreUse;
      s.res.wood -= woodUse;
      const fuelOk = woodUse >= n * 0.4 * dt - 1e-9;
      if (fuelOk && oreUse > 0) {
        if (s.smelt.mastery < 1) {
          s.smelt.mastery = Math.min(1, s.smelt.mastery + CFG.MASTERY_PER_HOUR * n * dt);
          s.res.scrap += 0.1 * dt;
          if (s.smelt.mastery >= 1) log(s, 'Плавильня освоена: мастер научился плавить медь.', 'smith');
        } else {
          s.res.copper += 0.4 * n * dt;
        }
      }
    }

    // потребление
    const eaters = totalPop(s);
    s.res.food -= eaters * CFG.FOOD_PER_POP * dt;
    s.res.water -= eaters * CFG.WATER_PER_POP * dt;

    let hungry = false;
    if (s.res.food < 0) { s.res.food = 0; hungry = true; }
    if (s.res.water < 0) { s.res.water = 0; hungry = true; }
    s.flags.hungry = hungry;

    // износ инструментов
    if ((s.res.tools || 0) > 0) {
      const used = Math.min(s.res.tools, (J.wood || 0) + (J.stone || 0) + (J.food || 0) + (J.hunt || 0));
      const breaks = used * 0.004 * dt;
      if (rand(s) < breaks) {
        s.res.tools = Math.max(0, s.res.tools - 1);
        log(s, 'Каменный инструмент сломался.', 'wear');
      }
    }

    // стройка
    if (s.build) {
      const def = BUILDINGS[s.build.key];
      const n = clamp(s.build.workers, 0, Math.max(0, s.pop - assignedWorkers(s)));
      if (n > 0) {
        s.build.progress += dt * n * (1 + CFG.BUILD_PENALTY * Math.max(0, n - 2)) / def.base;
        if (s.build.progress >= 1) {
          s.buildings[s.build.key] = (s.buildings[s.build.key] || 0) + 1;
          if (s.build.key === 'dwelling') s.housing += def.housing;
          log(s, 'Построено: ' + def.name + '.', 'build');
          s.build = null;
        }
      }
    }

    // дети
    if (s.children.length) {
      s.children = s.children.filter(born => {
        if (s.t - born >= CFG.MATURE_HOURS) {
          s.pop += 1;
          log(s, 'Ребёнок вырос и стал работником.', 'pop');
          return false;
        }
        return true;
      });
    }

    // прирост
    const room = housingOf(s) - totalPop(s);
    if (room > 0 && !hungry && s.happiness >= 45) {
      s.growth += dt * 0.005 * Math.max(1, s.pop);
      if (s.growth >= 1) {
        s.growth = 0;
        s.children.push(s.t);
        log(s, 'В племени родился ребёнок.', 'pop');
      }
    }

    // голодная смерть
    if (hungry && rand(s) < 0.002 * dt * s.pop) {
      if (s.pop > 1) {
        s.pop -= 1;
        log(s, 'Житель погиб от голода.', 'death');
      }
    }

    // счастье
    let target = 55;
    if (s.res.food < 5) target -= 20; else if (s.res.food < 20) target -= 8;
    if (s.res.water < 5) target -= 20; else if (s.res.water < 15) target -= 8;
    if (totalPop(s) > housingOf(s)) target -= 15;
    else if (totalPop(s) >= housingOf(s)) target -= 5;
    if ((s.res.clothes || 0) < totalPop(s) * 0.5) target -= 8;
    if (winter && !s.done.warmHouses) target -= 10;
    if (s.done.warmHouses) target += 5;
    target += Math.min(10, (s.buildings.warehouse || 0) * 3);
    target = clamp(target, 0, 100);
    s.happiness += (target - s.happiness) * Math.min(1, dt * 0.5);
    s.housing = housingOf(s);

    // события
    s.nextEvent -= dt;
    if (s.nextEvent <= 0) {
      s.nextEvent = 8 + rand(s) * 6;
      randomEvent(s);
    }

    // капы склада
    const c = storageCap(s);
    for (const k in s.res) {
      if (k === 'clothes' || k === 'weapons' || k === 'tools' || k === 'dishes') continue;
      if (s.res[k] > c) s.res[k] = c;
      if (s.res[k] < 0) s.res[k] = 0;
    }
  }

  function randomEvent(s) {
    const r = rand(s);
    if (r < 0.3) {
      if (s.res.food > 25) {
        s.res.food -= 10;
        s.pop += 1;
        log(s, 'Странники попросили еды и остались жить в племени. +1 житель.', 'event');
      } else {
        log(s, 'Странники прошли мимо: еды не хватило, чтобы их принять.', 'event');
      }
    } else if (r < 0.55) {
      const loss = s.res.food * 0.2;
      s.res.food -= loss;
      log(s, 'Засуха. Потеряно еды: ' + Math.round(loss) + '.', 'event');
    } else if (r < 0.78) {
      s.res.food += 20;
      log(s, 'Удачная охота: запас еды пополнился.', 'event');
    } else {
      if ((s.res.weapons || 0) >= 2) {
        log(s, 'Хищники подходили к поселению, но охотники их отогнали.', 'event');
      } else {
        s.res.food = Math.max(0, s.res.food - 10);
        log(s, 'Хищники утащили часть припасов. Нужно оружие.', 'event');
      }
    }
  }

  function tick(s, hours) {
    if (!isFinite(hours) || hours <= 0) return;
    let left = Math.min(hours, 24 * 5);
    let guard = 0;
    while (left > 1e-9 && guard++ < 4000) {
      const dt = Math.min(1, left);
      step(s, dt);
      left -= dt;
    }
  }

  // ---------- сводка для интерфейса ----------
  function snapshot(s) {
    const season = seasonOf(s);
    const winter = season.key === 'winter';
    const eff = effOf(s);
    const J = s.jobs;
    const toolBonus = 1 + 0.25 * Math.min(1, (s.res.tools || 0) / Math.max(1, s.pop));
    const foodRate = (J.food || 0) * 3 * eff * (winter ? 0.5 : 1) * toolBonus
      + Math.min(J.hunt || 0, Math.floor((s.res.weapons || 0) / 2)) * 1.5 * eff
      - totalPop(s) * CFG.FOOD_PER_POP;
    const waterRate = ((s.buildings.well || 0) > 0 ? 6 : 0) - totalPop(s) * CFG.WATER_PER_POP;
    return {
      day: s.day,
      time: timeLabel(s.t),
      season: season,
      seasonName: season.name,
      happiness: Math.round(s.happiness),
      pop: s.pop,
      children: s.children.length,
      housing: housingOf(s),
      storage: storageCap(s),
      eff: Math.round(eff * 100),
      foodRate: r1(foodRate),
      waterRate: r1(waterRate),
      build: s.build,
      research: s.research,
      layer: s.explore.layer < LAYERS.length ? LAYERS[s.explore.layer] : null,
      layerProgress: s.explore.layer < LAYERS.length ? clamp(s.explore.progress / LAYERS[s.explore.layer].hours, 0, 1) : 1,
      mastery: s.smelt.mastery,
      copper: s.res.copper > 0
    };
  }

  function timeLabel(t) {
    const h = Math.floor(t % 24);
    const m = Math.floor((t % 1) * 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function serialize(s) { return JSON.parse(JSON.stringify(s)); }
  function deserialize(raw) {
    if (!raw || !raw.seed) return null;
    const base = create(raw.seed);
    const s = Object.assign(base, raw);
    s.res = Object.assign(base.res, raw.res || {});
    s.jobs = Object.assign(base.jobs, raw.jobs || {});
    s.buildings = Object.assign(base.buildings, raw.buildings || {});
    s.skills = Object.assign(base.skills, raw.skills || {});
    s.children = raw.children || [];
    s.chronicle = raw.chronicle || [];
    return s;
  }

  const API = {
    CFG, SEASONS, RES, JOBS, BUILDINGS, IDEAS, LAYERS,
    create, tick, snapshot, serialize, deserialize,
    setJob, jobCap, normalizeJobs,
    canBuild, startBuild, setBuildWorkers, buildWorkers, buildHours,
    ideaVisible, canResearch, startResearch, researchRemaining,
    storageCap, housingOf, totalPop, seasonOf, timeLabel, effOf,
    rand, log
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.TRIBE = API;
})(typeof self !== 'undefined' ? self : this);
