/* ==========================================================================
   Племя: докосмическая эра, планета и поселения.
   - на планете несколько поселений, одно принадлежит игроку;
   - у каждого поселения свои жители, ресурсы, работы и стройка;
   - исследования и разведка недр — общие для планеты;
   - сезоны, события, хроника, перенаселение, голод.
   Чистая логика, без DOM. Работает в браузере и в Node.
   ========================================================================== */
(function (root) {
  'use strict';

  const CFG = {
    VERSION: 3,
    DAY_HOURS: 24,
    SEASON_HOURS: 24,
    MAX_POP: 120,
    MATURE_HOURS: 48,
    BUILD_BASE: 6,
    BUILD_PENALTY: 0.15,
    FOOD_PER_POP: 0.5,
    WATER_PER_POP: 0.4,
    MASTERY_PER_HOUR: 0.1,
    STARVE_GRACE: 6,       // часов голода до первых смертей
    STARVE_RATE: 0.25      // шанс смерти в час после голода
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

  // Базовые лимиты склада. Склад повышает их в полтора раза за штуку.
  const CAPS = {
    food: 60, water: 60, wood: 80, stone: 80, hide: 30,
    ore: 100, copper: 50, scrap: 20, clothes: 30,
    weapons: 20, tools: 20, dishes: 20
  };

  const JOBS = [
    { key: 'food',     name: 'Собирательство', icon: '🍖', fixed: Infinity },
    { key: 'water',    name: 'Вода',           icon: '💧', fixed: Infinity },
    { key: 'wood',     name: 'Дерево',         icon: '🌲', fixed: Infinity },
    { key: 'stone',    name: 'Камень',         icon: '⛰', fixed: Infinity },
    { key: 'hunt',     name: 'Охота',          icon: '🏹', fixed: Infinity, armed: true },
    { key: 'tanner',   name: 'Кожевник',       icon: '🟫', fixed: 1, building: 'tanner' },
    { key: 'master',   name: 'Мастер',         icon: '🛠', fixed: 1, building: 'workshop' },
    { key: 'explore',  name: 'Разведка',       icon: '🔭', fixed: Infinity },
    { key: 'research', name: 'Исследования',   icon: '📖', fixed: Infinity },
    { key: 'mine',     name: 'Шахта',          icon: '⛏', fixed: 4, building: 'mine' },
    { key: 'smelter',  name: 'Плавка',         icon: '🔥', fixed: 1, building: 'smelter' }
  ];

  const BUILDINGS = {
    dwelling:  { key: 'dwelling',  name: 'Жилище',    icon: '🛖', cost: { wood: 10, stone: 5 },  base: 6,  max: 30, housing: 4 },
    tanner:    { key: 'tanner',    name: 'Кожевня',   icon: '🟫', cost: { wood: 15, stone: 5 },  base: 8,  max: 1 },
    workshop:  { key: 'workshop',  name: 'Мастерская', icon: '🛠', cost: { wood: 20, stone: 10 }, base: 10, max: 1 },
    well:      { key: 'well',      name: 'Колодец',   icon: '💧', cost: { wood: 10, stone: 10 }, base: 6,  max: 1 },
    warehouse: { key: 'warehouse', name: 'Склад',     icon: '📦', cost: { wood: 20, stone: 10 }, base: 8,  max: 4 },
    mine:      { key: 'mine',      name: 'Шахта',     icon: '⛏', cost: { wood: 25, stone: 25 }, base: 8,  max: 1, flag: 'copper' },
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
    { name: 'Недра 0.2–20%',          hours: 12, deposit: { copper: 150 }, note: 'Найдено медное месторождение', copper: true },
    { name: 'Глубокие недра 20–80%',  hours: 20, deposit: { copper: 300 }, note: 'Богатая руда глубже' },
    { name: 'Ядро 80–100%',           hours: 30, deposit: { copper: 500 }, note: 'Крупное месторождение в ядре' }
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
    if (s.chronicle.length > 90) s.chronicle.shift();
  }

  // ---------- создание ----------
  function baseRes() {
    return { food: 60, water: 40, wood: 30, stone: 20, hide: 0, clothes: 8, weapons: 0, tools: 0, ore: 0, copper: 0, scrap: 0, dishes: 0 };
  }

  function makeSettlement(id, name, owner, x, y, opts) {
    opts = opts || {};
    return {
      id: id,
      name: name,
      owner: owner,
      x: x,
      y: y,
      pop: opts.pop || 8,
      children: [],
      housing: 0,
      happiness: 60,
      res: Object.assign(baseRes(), opts.res || {}),
      jobs: Object.assign({ food: 0, water: 0, wood: 0, stone: 0, hunt: 0, tanner: 0, master: 0, explore: 0, research: 0, mine: 0, smelter: 0 }, opts.jobs || {}),
      buildings: Object.assign({}, opts.buildings || {}),
      build: null,
      smelt: { mastery: 0 },
      masterMode: 'weapons',
      growth: 0,
      hungry: 0,
      aiNext: 0
    };
  }

  function create(seed) {
    const own = makeSettlement(1, 'Наше племя', 0, 0.42, 0.58, {
      pop: 8,
      buildings: { dwelling: 2, tanner: 1, workshop: 1, well: 1 },
      jobs: { food: 2, water: 1, wood: 1, stone: 1, tanner: 1, explore: 1 }
    });
    const other = makeSettlement(2, 'Соседнее племя', 1, 0.68, 0.34, {
      pop: 6,
      buildings: { dwelling: 2, well: 1 },
      jobs: { food: 2, water: 1, wood: 1, stone: 1, explore: 1 }
    });

    const s = {
      v: CFG.VERSION,
      seed: String(seed || 'tribe-' + Date.now()),
      rndState: hash(seed || 'tribe'),
      t: 0,
      day: 1,
      speed: 0,
      season: 0,
      research: null,
      done: {},
      flags: {},
      explore: { layer: 0, progress: 0 },
      deposits: { copper: { amount: 0, discovered: false } },
      chronicle: [],
      nextEvent: 9,
      planet: {
        name: 'Планета племени',
        settlements: [own, other]
      }
    };
    for (const st of s.planet.settlements) {
      st.housing = housingOf(st);
      st._bowSpear = !!s.done.bowSpear;
    }
    log(s, 'Племя основано на планете. Поселений: 2.', 'start');
    return s;
  }

  // ---------- производные величины ----------
  function totalPop(st) { return st.pop + st.children.length; }
  function seasonOf(s) { return SEASONS[Math.floor(s.t / CFG.SEASON_HOURS) % 4]; }
  function housingOf(st) { return (st.buildings.dwelling || 0) * BUILDINGS.dwelling.housing; }
  function effOf(st) { return 0.7 + (st.happiness / 100) * 0.4; }
  function resCap(st, key) {
    const base = CAPS[key] || 100;
    return Math.round(base * (1 + 0.5 * (st.buildings.warehouse || 0)));
  }
  function storageCap(st) {
    return { food: resCap(st, 'food'), water: resCap(st, 'water'), wood: resCap(st, 'wood'), stone: resCap(st, 'stone') };
  }

  function settlements(s) { return s.planet.settlements; }
  function settlement(s, id) {
    return s.planet.settlements.find(x => x.id === id) || null;
  }
  function capital(s) {
    return s.planet.settlements.find(x => x.owner === 0) || s.planet.settlements[0];
  }

  function assignedWorkers(st) {
    let sum = 0;
    for (const j of JOBS) sum += st.jobs[j.key] || 0;
    return sum;
  }

  function jobCap(st, key) {
    const def = JOBS.find(j => j.key === key);
    if (!def) return 0;
    if (def.building && !(st.buildings[def.building] > 0)) return 0;
    const current = st.jobs[key] || 0;
    const others = Math.max(0, assignedWorkers(st) - current);
    const buildUse = st.build ? (st.build.workers || 0) : 0;
    const freeFor = Math.max(0, st.pop - others - buildUse);
    if (def.fixed !== Infinity) return Math.min(def.fixed, freeFor);
    if (def.armed) {
      if (!st._bowSpear) return 0;
      return Math.min(freeFor, Math.floor((st.res.weapons || 0) / 2));
    }
    return freeFor;
  }

  function normalizeJobs(s, st) {
    for (const j of JOBS) {
      st._bowSpear = !!s.done.bowSpear;
      const cap = jobCap(st, j.key);
      if ((st.jobs[j.key] || 0) > cap) st.jobs[j.key] = cap;
    }
    let total = assignedWorkers(st);
    let guard = 0;
    while (total > st.pop && guard++ < 500) {
      let worst = null;
      for (const j of JOBS) {
        if ((st.jobs[j.key] || 0) <= 0) continue;
        if (!worst || st.jobs[j.key] > st.jobs[worst]) worst = j.key;
      }
      if (!worst) break;
      st.jobs[worst]--;
      total--;
    }
  }

  function setJob(s, sid, key, value) {
    const st = settlement(s, sid);
    if (!st) return 0;
    st._bowSpear = !!s.done.bowSpear;
    const cap = jobCap(st, key);
    const v = clamp(Math.round(value), 0, cap);
    st.jobs[key] = v;
    normalizeJobs(s, st);
    return st.jobs[key];
  }

  // ---------- стройка ----------
  function canBuild(s, sid, key) {
    const st = settlement(s, sid);
    if (!st) return { ok: false, why: 'Нет поселения' };
    const def = BUILDINGS[key];
    if (!def) return { ok: false, why: 'Неизвестная постройка' };
    if ((st.buildings[key] || 0) >= def.max) return { ok: false, why: 'Достигнут предел' };
    if (def.tech && !s.done[def.tech]) return { ok: false, why: 'Нужна технология' };
    if (def.flag && !s.flags[def.flag]) return { ok: false, why: 'Сначала найдите месторождение' };
    if (st.build) return { ok: false, why: 'Сначала достройте текущее' };
    for (const k in def.cost) {
      if ((st.res[k] || 0) + 1e-9 < def.cost[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + def.cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function startBuild(s, sid, key) {
    const chk = canBuild(s, sid, key);
    if (!chk.ok) return chk;
    const st = settlement(s, sid);
    const def = chk.def;
    for (const k in def.cost) st.res[k] -= def.cost[k];
    st.build = { key: key, progress: 0, workers: 0 };
    log(s, st.name + ': начата стройка — ' + def.name, 'build');
    return { ok: true, def: def };
  }

  function freeWorkers(st) {
    return Math.max(0, st.pop - assignedWorkers(st));
  }

  function setBuildWorkers(s, sid, n) {
    const st = settlement(s, sid);
    if (!st || !st.build) return 0;
    st.build.workers = clamp(Math.round(n), 0, freeWorkers(st));
    normalizeJobs(s, st);
    return st.build.workers;
  }

  function buildHours(key, workers) {
    if (!workers) return Infinity;
    return BUILDINGS[key].base / (workers * (1 + CFG.BUILD_PENALTY * Math.max(0, workers - 2)));
  }

  // ---------- исследования (общие для планеты) ----------
  function totalHide(s) {
    let sum = 0;
    for (const st of settlements(s)) if (st.owner === 0) sum += st.res.hide || 0;
    return sum;
  }

  function ideaVisible(s, key) {
    const idea = IDEAS[key];
    if (!idea) return false;
    if (s.done[key] || (s.research && s.research.key === key)) return false;
    if (idea.needs === 'copper' && !s.flags.copper) return false;
    if (key === 'tanning' && totalHide(s) <= 0 && !s.flags.hunted) return false;
    return true;
  }

  function canResearch(s, key) {
    const idea = IDEAS[key];
    if (!idea) return { ok: false, why: 'Неизвестная идея' };
    if (s.done[key]) return { ok: false, why: 'Уже изучено' };
    if (s.research) return { ok: false, why: 'Идёт другое исследование' };
    if (!ideaVisible(s, key)) return { ok: false, why: 'Идея пока недоступна' };
    const cap = capital(s);
    const upfront = {};
    for (const k in idea.cost) upfront[k] = idea.cost[k] * 0.25;
    for (const k in upfront) {
      if ((cap.res[k] || 0) + 1e-9 < upfront[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + Math.ceil(upfront[k]) };
      }
    }
    return { ok: true, idea: idea, upfront: upfront };
  }

  function startResearch(s, key) {
    const chk = canResearch(s, key);
    if (!chk.ok) return chk;
    const cap = capital(s);
    for (const k in chk.upfront) cap.res[k] -= chk.upfront[k];
    s.research = { key: key, progress: 0, need: chk.idea.hours };
    log(s, 'Начато исследование: ' + chk.idea.name, 'research');
    return { ok: true, idea: chk.idea };
  }

  function researchersOf(s) {
    let n = 0;
    for (const st of settlements(s)) if (st.owner === 0) n += st.jobs.research || 0;
    return n;
  }

  function explorersOf(s) {
    let n = 0;
    for (const st of settlements(s)) if (st.owner === 0) n += (st.jobs.explore || 0) * effOf(st);
    return n;
  }

  // ---------- ИИ соседних поселений ----------
  function aiBuild(s, st) {
    if (st.build) return;
    const list = [];
    if (totalPop(st) >= housingOf(st)) list.push('dwelling');
    if (!(st.buildings.well > 0)) list.push('well');
    if (!(st.buildings.tanner > 0) && st.res.hide > 0) list.push('tanner');
    if (!(st.buildings.workshop > 0) && s.done.bowSpear) list.push('workshop');
    if (st.res.wood > resCap(st, 'wood') * 0.85 && (st.buildings.warehouse || 0) < 2) list.push('warehouse');
    for (const key of list) {
      if (canBuild(s, st.id, key).ok) { startBuild(s, st.id, key); return; }
    }
  }

  function aiGovern(s, st, dt) {
    if (st.owner === 0) return;
    if (st.build) st.build.workers = Math.max(0, Math.min(st.build.workers || 0, freeWorkers(st)));

    st.aiNext = (st.aiNext == null ? 0 : st.aiNext) - dt;
    if (st.aiNext > 0) return;
    st.aiNext = 2;

    const eff = effOf(st);
    const eaters = totalPop(st);
    const capF = resCap(st, 'food');
    const starving = st.res.food < capF * 0.2 || st.hungry > 0;

    const jobs = {};
    for (const j of JOBS) jobs[j.key] = 0;
    let free = st.pop;
    const take = (k, n) => {
      const v = clamp(Math.round(n), 0, free);
      jobs[k] = v;
      free -= v;
    };

    const foodBase = Math.ceil((eaters * CFG.FOOD_PER_POP) / (3 * eff)) + 1;
    take('food', starving ? free : foodBase);

    if (!starving) {
      const waterNeed = Math.max(0, eaters * CFG.WATER_PER_POP - ((st.buildings.well || 0) > 0 ? 4 : 0));
      take('water', Math.ceil(waterNeed / (4 * eff)));

      // оружие и охота
      if (s.done.bowSpear && (st.buildings.workshop || 0) > 0 &&
          st.res.wood > 15 && (st.res.weapons || 0) < 4) take('master', 1);
      const armed = Math.floor((st.res.weapons || 0) / 2);
      if (armed > 0) take('hunt', Math.min(2, armed));
      if (st.res.hide > 2 && (st.buildings.tanner || 0) > 0) take('tanner', 1);

      aiBuild(s, st);

      if (st.res.wood < resCap(st, 'wood')) take('wood', Math.min(free, 2));
      if (st.res.stone < resCap(st, 'stone')) take('stone', Math.min(free, 1));
    }

    // на стройку — хотя бы один свободный
    if (st.build && free === 0) {
      for (const k of ['wood', 'stone', 'food']) {
        if (jobs[k] > 1) { jobs[k]--; free++; break; }
      }
    }

    st.jobs = jobs;
    normalizeJobs(s, st);
    if (st.build) st.build.workers = free;
  }

  // ---------- тик ----------
  function step(s, dt) {
    s.t += dt;
    s.day = Math.floor(s.t / CFG.DAY_HOURS) + 1;
    s.season = Math.floor(s.t / CFG.SEASON_HOURS) % 4;
    const season = SEASONS[s.season];

    for (const st of settlements(s)) {
      st._bowSpear = !!s.done.bowSpear;
      if (st.owner !== 0) aiGovern(s, st, dt);
      normalizeJobs(s, st);
      tickSettlement(s, st, dt, season);
    }

    tickResearch(s, dt);
    tickExplore(s, dt);
    tickEvents(s, dt);
  }

  function tickSettlement(s, st, dt, season) {
    const winter = season.key === 'winter';
    const eff = effOf(st);
    const workers = Math.max(1, st.pop);
    const toolBonus = 1 + 0.25 * Math.min(1, (st.res.tools || 0) / workers);
    const J = st.jobs;

    st.res.food += (J.food || 0) * 3 * eff * (winter ? 0.5 : 1) * toolBonus * dt;
    st.res.water += (J.water || 0) * 4 * eff * dt;
    st.res.wood += (J.wood || 0) * 2 * eff * (winter ? 0.8 : 1) * toolBonus * dt;
    st.res.stone += (J.stone || 0) * 1.5 * eff * toolBonus * dt;
    if ((st.buildings.well || 0) > 0) st.res.water += 4 * dt;

    if ((J.hunt || 0) > 0) {
      const n = Math.min(J.hunt, Math.floor((st.res.weapons || 0) / 2));
      if (n > 0) {
        st.res.food += n * 1.5 * eff * dt;
        st.res.hide += n * 0.6 * eff * dt;
        s.flags.hunted = true;
      }
    }

    if ((J.tanner || 0) > 0) {
      const rate = s.done.tanning ? 0.45 : 0.3;
      const want = (J.tanner || 0) * rate * 2 * dt;
      const used = Math.min(st.res.hide, want);
      st.res.hide -= used;
      st.res.clothes += used * 0.5;
    }

    if ((J.master || 0) > 0) {
      const n = J.master;
      if (st.masterMode === 'tools' && s.done.stoneTools) {
        const wood = Math.min(st.res.wood, n * 0.5 * dt);
        const stone = Math.min(st.res.stone, n * 0.4 * dt);
        st.res.wood -= wood;
        st.res.stone -= stone;
        st.res.tools += n * 1.5 * dt * Math.min(1, (wood + stone) / Math.max(1e-6, n * 0.9 * dt));
      } else {
        const wood = Math.min(st.res.wood, n * 0.5 * dt);
        st.res.wood -= wood;
        st.res.weapons += n * 2 * dt * Math.min(1, wood / Math.max(1e-6, n * 0.5 * dt));
      }
    }

    if ((J.mine || 0) > 0 && (st.buildings.mine || 0) > 0) {
      const n = J.mine;
      const dep = s.deposits && s.deposits.copper;
      if (dep && dep.amount > 0) {
        const take = Math.min(dep.amount, n * 1.2 * eff * dt);
        dep.amount -= take;
        st.res.ore += take;
        s.flags.mined = true;
      }
    }

    if ((J.smelter || 0) > 0 && (st.buildings.smelter || 0) > 0) {
      const n = J.smelter;
      const oreUse = Math.min(st.res.ore, n * 0.6 * dt);
      const woodUse = Math.min(st.res.wood, n * 0.4 * dt);
      st.res.ore -= oreUse;
      st.res.wood -= woodUse;
      const fuelOk = woodUse >= n * 0.4 * dt - 1e-9;
      if (fuelOk && oreUse > 0) {
        if (st.smelt.mastery < 1) {
          st.smelt.mastery = Math.min(1, st.smelt.mastery + CFG.MASTERY_PER_HOUR * n * dt);
          st.res.scrap += 0.1 * dt;
          if (st.smelt.mastery >= 1) log(s, st.name + ': плавильня освоена, мастер научился плавить медь.', 'smith');
        } else {
          st.res.copper += 0.4 * n * dt;
        }
      }
    }

    // потребление
    const eaters = totalPop(st);
    st.res.food -= eaters * CFG.FOOD_PER_POP * dt;
    st.res.water -= eaters * CFG.WATER_PER_POP * dt;

    let hungry = false;
    if (st.res.food < 0) { st.res.food = 0; hungry = true; }
    if (st.res.water < 0) { st.res.water = 0; hungry = true; }
    if (hungry) st.hungry += dt; else st.hungry = Math.max(0, st.hungry - dt * 2);

    // голод убивает быстро
    if (hungry && st.hungry > CFG.STARVE_GRACE && rand(s) < CFG.STARVE_RATE * dt) {
      if (st.pop > 1) {
        st.pop -= 1;
        log(s, st.name + ': житель погиб от голода.', 'death');
      }
    }

    // износ инструментов
    if ((st.res.tools || 0) > 0) {
      const used = Math.min(st.res.tools, (J.wood || 0) + (J.stone || 0) + (J.food || 0) + (J.hunt || 0));
      if (rand(s) < used * 0.004 * dt) {
        st.res.tools = Math.max(0, st.res.tools - 1);
        log(s, st.name + ': каменный инструмент сломался.', 'wear');
      }
    }

    // стройка
    if (st.build) {
      const def = BUILDINGS[st.build.key];
      const n = clamp(st.build.workers, 0, freeWorkers(st));
      if (n > 0) {
        st.build.progress += dt * n * (1 + CFG.BUILD_PENALTY * Math.max(0, n - 2)) / def.base;
        if (st.build.progress >= 1) {
          st.buildings[st.build.key] = (st.buildings[st.build.key] || 0) + 1;
          if (st.build.key === 'dwelling') st.housing = housingOf(st);
          log(s, st.name + ': построено — ' + def.name, 'build');
          st.build = null;
        }
      }
    }

    // дети
    if (st.children.length) {
      st.children = st.children.filter(born => {
        if (s.t - born >= CFG.MATURE_HOURS) {
          st.pop += 1;
          log(s, st.name + ': ребёнок вырос и стал работником.', 'pop');
          return false;
        }
        return true;
      });
    }

    // прирост
    const room = housingOf(st) - totalPop(st);
    if (room > 0 && !hungry && st.happiness >= 45) {
      st.growth += dt * 0.005 * Math.max(1, st.pop);
      if (st.growth >= 1) {
        st.growth = 0;
        st.children.push(s.t);
        log(s, st.name + ': родился ребёнок.', 'pop');
      }
    }

    // счастье
    let target = 55;
    if (st.res.food < 5) target -= 25; else if (st.res.food < 20) target -= 10;
    if (st.res.water < 5) target -= 25; else if (st.res.water < 15) target -= 10;
    if (totalPop(st) > housingOf(st)) target -= 15;
    else if (totalPop(st) >= housingOf(st)) target -= 5;
    if ((st.res.clothes || 0) < totalPop(st) * 0.5) target -= 8;
    if (winter && !s.done.warmHouses) target -= 10;
    if (s.done.warmHouses) target += 5;
    if ((st.buildings.warehouse || 0) > 0) target += Math.min(10, st.buildings.warehouse * 3);
    target = clamp(target, 0, 100);
    st.happiness += (target - st.happiness) * Math.min(1, dt * 0.5);
    st.housing = housingOf(st);

    // лимиты
    for (const k in st.res) {
      const cap = resCap(st, k);
      if (st.res[k] > cap) st.res[k] = cap;
      if (st.res[k] < 0) st.res[k] = 0;
    }
  }

  function tickResearch(s, dt) {
    if (!s.research) return;
    const n = researchersOf(s);
    if (n <= 0) return;
    const idea = IDEAS[s.research.key];
    const cap = capital(s);
    const perHour = {};
    let canPay = true;
    for (const k in idea.cost) {
      perHour[k] = idea.cost[k] * 0.75 / idea.hours;
      if ((cap.res[k] || 0) < perHour[k] * dt) canPay = false;
    }
    if (!canPay) return;
    for (const k in perHour) cap.res[k] -= perHour[k] * dt;
    let effSum = 0;
    for (const st of settlements(s)) if (st.owner === 0) effSum += (st.jobs.research || 0) * effOf(st);
    s.research.progress += effSum * dt;
    if (s.research.progress >= s.research.need) {
      const key = s.research.key;
      s.done[key] = true;
      s.research = null;
      log(s, 'Изучено: ' + idea.name + '.', 'research');
    }
  }

  function tickExplore(s, dt) {
    if (s.explore.layer >= LAYERS.length) return;
    const n = explorersOf(s);
    if (n <= 0) return;
    s.explore.progress += n * 0.5 * dt;
    const layer = LAYERS[s.explore.layer];
    if (s.explore.progress >= layer.hours) {
      s.explore.progress = 0;
      s.explore.layer++;
      const cap = capital(s);
      if (layer.reveal) {
        for (const k in layer.reveal) cap.res[k] = (cap.res[k] || 0) + layer.reveal[k];
      }
      if (layer.deposit) {
        for (const k in layer.deposit) {
          if (!s.deposits[k]) s.deposits[k] = { amount: 0, discovered: false };
          s.deposits[k].amount += layer.deposit[k];
          s.deposits[k].discovered = true;
        }
      }
      if (layer.copper) s.flags.copper = true;
      log(s, 'Разведка: ' + layer.name + '. ' + layer.note + '.', 'explore');
    }
  }

  function tickEvents(s, dt) {
    s.nextEvent -= dt;
    if (s.nextEvent > 0) return;
    s.nextEvent = 8 + rand(s) * 6;
    const cap = capital(s);
    const r = rand(s);
    if (r < 0.3) {
      if (cap.res.food > 25) {
        cap.res.food -= 10;
        cap.pop += 1;
        log(s, 'Странники попросили еды и остались жить в племени. +1 житель.', 'event');
      } else {
        log(s, 'Странники прошли мимо: еды не хватило, чтобы их принять.', 'event');
      }
    } else if (r < 0.55) {
      const loss = cap.res.food * 0.2;
      cap.res.food -= loss;
      log(s, 'Засуха. Потеряно еды: ' + Math.round(loss) + '.', 'event');
    } else if (r < 0.78) {
      cap.res.food += 20;
      log(s, 'Удачная охота: запас еды пополнился.', 'event');
    } else {
      if ((cap.res.weapons || 0) >= 2) {
        log(s, 'Хищники подходили к поселению, но охотники их отогнали.', 'event');
      } else {
        cap.res.food = Math.max(0, cap.res.food - 10);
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
  function timeLabel(t) {
    const h = Math.floor(t % 24);
    const m = Math.floor((t % 1) * 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function settlementSnapshot(s, st) {
    const season = seasonOf(s);
    const winter = season.key === 'winter';
    const eff = effOf(st);
    const J = st.jobs;
    const toolBonus = 1 + 0.25 * Math.min(1, (st.res.tools || 0) / Math.max(1, st.pop));
    const foodRate = (J.food || 0) * 3 * eff * (winter ? 0.5 : 1) * toolBonus
      + Math.min(J.hunt || 0, Math.floor((st.res.weapons || 0) / 2)) * 1.5 * eff
      - totalPop(st) * CFG.FOOD_PER_POP;
    const waterRate = (J.water || 0) * 4 * eff + ((st.buildings.well || 0) > 0 ? 4 : 0)
      - totalPop(st) * CFG.WATER_PER_POP;
    return {
      id: st.id,
      name: st.name,
      owner: st.owner,
      x: st.x,
      y: st.y,
      pop: st.pop,
      children: st.children.length,
      housing: housingOf(st),
      happiness: Math.round(st.happiness),
      eff: Math.round(eff * 100),
      foodRate: r1(foodRate),
      waterRate: r1(waterRate),
      build: st.build,
      mastery: st.smelt.mastery,
      caps: {
        food: resCap(st, 'food'), water: resCap(st, 'water'),
        wood: resCap(st, 'wood'), stone: resCap(st, 'stone'),
        ore: resCap(st, 'ore'), copper: resCap(st, 'copper'),
        hide: resCap(st, 'hide'), clothes: resCap(st, 'clothes'),
        weapons: resCap(st, 'weapons'), tools: resCap(st, 'tools'),
        dishes: resCap(st, 'dishes'), scrap: resCap(st, 'scrap')
      }
    };
  }

  function snapshot(s) {
    const season = seasonOf(s);
    return {
      day: s.day,
      time: timeLabel(s.t),
      season: season,
      seasonName: season.name,
      research: s.research,
      layer: s.explore.layer < LAYERS.length ? LAYERS[s.explore.layer] : null,
      layerProgress: s.explore.layer < LAYERS.length ? clamp(s.explore.progress / LAYERS[s.explore.layer].hours, 0, 1) : 1,
      researchers: researchersOf(s),
      explorers: r1(explorersOf(s)),
      copper: !!s.flags.copper,
      deposits: {
        copper: s.deposits && s.deposits.copper ? Math.round(s.deposits.copper.amount) : 0
      },
      settlements: s.planet.settlements.map(st => settlementSnapshot(s, st))
    };
  }

  function serialize(s) { return JSON.parse(JSON.stringify(s)); }

  function deserialize(raw) {
    if (!raw || raw.v !== CFG.VERSION || !raw.planet || !raw.planet.settlements) return null;
    const s = create(raw.seed);
    s.t = raw.t || 0;
    s.day = raw.day || 1;
    s.speed = raw.speed || 0;
    s.season = raw.season || 0;
    s.rndState = raw.rndState || s.rndState;
    s.research = raw.research || null;
    s.done = raw.done || {};
    s.flags = raw.flags || {};
    s.explore = raw.explore || { layer: 0, progress: 0 };
    s.chronicle = raw.chronicle || [];
    s.nextEvent = raw.nextEvent != null ? raw.nextEvent : 9;
    s.deposits = raw.deposits || { copper: { amount: 0, discovered: false } };
    if (!s.deposits.copper) s.deposits.copper = { amount: 0, discovered: false };
    s.planet = raw.planet;
    for (const st of s.planet.settlements) {
      st.res = Object.assign(baseRes(), st.res || {});
      st.jobs = Object.assign({ food: 0, water: 0, wood: 0, stone: 0, hunt: 0, tanner: 0, master: 0, explore: 0, research: 0, mine: 0, smelter: 0 }, st.jobs || {});
      st.buildings = st.buildings || {};
      st.smelt = st.smelt || { mastery: 0 };
      st.children = st.children || [];
      st.housing = housingOf(st);
      st.hungry = st.hungry || 0;
      st.aiNext = st.aiNext || 0;
      st._bowSpear = !!s.done.bowSpear;
      normalizeJobs(s, st);
    }
    return s;
  }

  const API = {
    CFG, SEASONS, RES, CAPS, JOBS, BUILDINGS, IDEAS, LAYERS,
    create, tick, snapshot, settlementSnapshot, serialize, deserialize,
    settlements, settlement, capital,
    setJob, jobCap, normalizeJobs, assignedWorkers, freeWorkers,
    canBuild, startBuild, setBuildWorkers, buildHours,
    ideaVisible, canResearch, startResearch,
    totalPop, housingOf, seasonOf, timeLabel, effOf, resCap, storageCap,
    rand, log
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.TRIBE = API;
})(typeof self !== 'undefined' ? self : this);
