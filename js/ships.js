/* ==========================================================================
   Корабли игрока, модули, шаблоны и разведка гексов.
   - исследования модулей в колонии с космопортом;
   - сборка шаблонов кораблей из изученных модулей;
   - постройка корабля по готовому шаблону;
   - миссия «сканировать гекс»;
   - найденные объекты видны только сканировавшему;
   - изученный гекс подсвечивается и ускоряет перемещение.
   ========================================================================== */
(function (root) {
  'use strict';

  const D = (typeof module === 'object' && module.exports) ? require('./data.js') : root.DATA;
  const GEN = (typeof module === 'object' && module.exports) ? require('./gen.js') : root.GEN;
  const TRAVEL = (typeof module === 'object' && module.exports) ? require('./travel.js') : root.TRAVEL;

  const CFG = {
    scanBaseHours: 1.0,     // минимум на скан в своём гексе
    hoursPerBigHex: 3.0,    // перелёт через один большой гекс
    localSpeed: 1.0,        // часов на клетку мини-сетки
    scannedSpeedBonus: 0.5  // множитель времени, если гекс уже изучен
  };

  // ---------- Модули корабля ----------
  // research — стоимость изучения в очках исследований.
  // effect — вклад модуля в характеристики корабля.
  const MODULES = {
    fuelTank: {
      key: 'fuelTank', name: 'Топливный бак', icon: '⛽', group: 'Энергия',
      research: 90, desc: 'Запас топлива для дальних перелётов.',
      effect: { fuel: 120 }
    },
    engine: {
      key: 'engine', name: 'Двигатель', icon: '🚀', group: 'Движение',
      research: 120, desc: 'Сокращает время полёта между гексами.',
      effect: { speed: 0.25 }
    },
    scanner: {
      key: 'scanner', name: 'Сканер', icon: '📡', group: 'Разведка',
      research: 60, desc: 'Позволяет сканировать гексы и находить объекты.',
      effect: { scan: 1 }
    },
    computer: {
      key: 'computer', name: 'Бортовой компьютер', icon: '🧠', group: 'Управление',
      research: 100, desc: 'Прокладывает маршрут и ускоряет обработку данных.',
      effect: { nav: 0.2, scan: 0.15 }
    },
    crew: {
      key: 'crew', name: 'Жилой модуль', icon: '🛏', group: 'Экипаж',
      research: 80, desc: 'Каюты и системы жизнеобеспечения экипажа.',
      effect: { crew: 12 }
    },
    cargo: {
      key: 'cargo', name: 'Склад', icon: '📦', group: 'Груз',
      research: 70, desc: 'Трюм для ресурсов и найденных объектов.',
      effect: { cargo: 80 }
    },
    hardpoint: {
      key: 'hardpoint', name: 'Модуль вооружения', icon: '🛡', group: 'Защита',
      research: 150, desc: 'Слоты под установку щита и оружия.',
      effect: { weaponSlots: 1, shieldSlots: 1 }
    }
  };

  const MODULE_ORDER = ['fuelTank', 'engine', 'scanner', 'computer', 'crew', 'cargo', 'hardpoint'];
  const BASE_MODULES = ['engine', 'scanner', 'computer'];

  // ---------- Шаблоны кораблей ----------
  // assembly — разовая стоимость сборки шаблона.
  // cost — стоимость постройки одного корабля по шаблону.
  const SHIP_DEFS = {
    scout: {
      key: 'scout', name: 'Разведчик', hull: 'scout',
      modules: ['engine', 'scanner', 'computer'],
      assembly: {},
      cost: (TRAVEL && TRAVEL.HULLS && TRAVEL.HULLS.scout && TRAVEL.HULLS.scout.cost) || { steel: 40, alloys: 10 },
      time: (TRAVEL && TRAVEL.HULLS && TRAVEL.HULLS.scout && TRAVEL.HULLS.scout.build) || 6
    },
    cargo: {
      key: 'cargo', name: 'Грузовик', hull: 'cargo',
      modules: ['engine', 'fuelTank', 'cargo', 'computer'],
      assembly: { alloys: 30 },
      cost: { steel: 70, alloys: 22 }, time: 8
    },
    explorer: {
      key: 'explorer', name: 'Исследователь', hull: 'explorer',
      modules: ['engine', 'fuelTank', 'scanner', 'computer', 'crew'],
      assembly: { alloys: 55 },
      cost: { steel: 110, alloys: 42 }, time: 12
    },
    frigate: {
      key: 'frigate', name: 'Фрегат', hull: 'frigate',
      modules: ['engine', 'fuelTank', 'computer', 'crew', 'cargo', 'hardpoint'],
      assembly: { alloys: 90 },
      cost: { steel: 180, alloys: 75 }, time: 18
    },
    cruiser: {
      key: 'cruiser', name: 'Крейсер', hull: 'cruiser',
      modules: ['engine', 'fuelTank', 'scanner', 'computer', 'crew', 'cargo', 'hardpoint'],
      assembly: { alloys: 160 },
      cost: { steel: 300, alloys: 130 }, time: 30
    }
  };

  const TEMPLATE_ORDER = ['scout', 'cargo', 'explorer', 'frigate', 'cruiser'];

  function ensure(state) {
    if (!state.ships) state.ships = [];
    if (!state.scanned) state.scanned = {};
    if (!state.hexFound) state.hexFound = {};
    if (state._shipId == null) state._shipId = 0;

    if (!state.player) state.player = {};
    if (!state.player.shipModules) state.player.shipModules = {};
    // базовые модули уже знакомы — старый разведчик продолжает работать
    for (const k of BASE_MODULES) {
      if (state.player.shipModules[k] == null) state.player.shipModules[k] = true;
    }
    if (!state.player.templates) state.player.templates = {};
    if (state.player.templates.scout == null) state.player.templates.scout = true;
  }

  function nextShipId(state) {
    ensure(state);
    state._shipId = (state._shipId || 0) + 1;
    return state._shipId;
  }

  function keyOf(hex, q, r) { return hex + ':' + q + ',' + r; }

  function cellDist(q1, r1, q2, r2) {
    const dq = q2 - q1, dr = r2 - r1;
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
  }

  function inGrid(q, r) {
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 4;
  }

  function hasScanner(ship) {
    return !!(ship && Array.isArray(ship.modules) && ship.modules.indexOf('scanner') >= 0);
  }

  function shipTitle(ship) {
    const def = SHIP_DEFS[ship.hull] || SHIP_DEFS.scout;
    return def.name + ' #' + ship.id;
  }

  // ---------- характеристики ----------
  function statsOf(shipOrDef) {
    const modules = (shipOrDef && Array.isArray(shipOrDef.modules)) ? shipOrDef.modules : [];
    const st = {
      speed: 0, nav: 0, scan: 0, crew: 0, cargo: 0, fuel: 0,
      weaponSlots: 0, shieldSlots: 0
    };
    for (const key of modules) {
      const mod = MODULES[key];
      if (!mod || !mod.effect) continue;
      for (const k in mod.effect) st[k] = (st[k] || 0) + mod.effect[k];
    }
    st.modules = modules.slice();
    st.hasScanner = modules.indexOf('scanner') >= 0;
    st.speedFactor = 1 + st.speed + st.nav * 0.5;
    return st;
  }

  // ---------- исследования модулей ----------
  function playerSpaceport(state) {
    const cols = (state.byOwner && state.byOwner.get(0)) || [];
    for (const c of cols) {
      if (c.buildings && c.buildings.spaceport > 0) return c;
    }
    return null;
  }

  function isModuleResearched(state, key) {
    ensure(state);
    return !!state.player.shipModules[key];
  }

  function canResearchModule(state, key) {
    ensure(state);
    const mod = MODULES[key];
    if (!mod) return { ok: false, why: 'Неизвестный модуль' };
    if (state.player.shipModules[key]) return { ok: false, why: 'Уже изучено' };
    if (!playerSpaceport(state)) return { ok: false, why: 'Нужен космопорт' };
    const points = state.player.research || 0;
    if (points + 1e-9 < mod.research) {
      return { ok: false, why: 'Нужно ' + mod.research + ' очк. исследований' };
    }
    return { ok: true, mod: mod };
  }

  function researchModule(state, key) {
    const chk = canResearchModule(state, key);
    if (!chk.ok) return chk;
    const mod = chk.mod;
    state.player.research = (state.player.research || 0) - mod.research;
    state.player.shipModules[key] = true;
    if (state.log) {
      state.log.push({ t: state.t, day: state.day, text: '🔬 Изучен модуль: ' + mod.name, type: 'research' });
    }
    return { ok: true, mod: mod };
  }

  // ---------- шаблоны ----------
  function isTemplateAssembled(state, key) {
    ensure(state);
    return !!state.player.templates[key];
  }

  function canAssemble(state, key) {
    ensure(state);
    const def = SHIP_DEFS[key];
    if (!def) return { ok: false, why: 'Неизвестный шаблон' };
    if (state.player.templates[key]) return { ok: false, why: 'Шаблон уже собран' };
    const missing = def.modules.filter(k => !state.player.shipModules[k]);
    if (missing.length) {
      return {
        ok: false,
        why: 'Не изучены модули: ' + missing.map(k => (MODULES[k] ? MODULES[k].name : k)).join(', ')
      };
    }
    const cost = def.assembly || {};
    const res = state.player.res;
    for (const k in cost) {
      if ((res[k] || 0) + 1e-9 < cost[k]) {
        const r = D.RES_BY_KEY[k];
        return { ok: false, why: 'Не хватает: ' + (r ? r.name : k) + ' ' + cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function assemble(state, key) {
    const chk = canAssemble(state, key);
    if (!chk.ok) return chk;
    const def = chk.def;
    const cost = def.assembly || {};
    for (const k in cost) state.player.res[k] = (state.player.res[k] || 0) - cost[k];
    state.player.templates[key] = true;
    if (state.log) {
      state.log.push({ t: state.t, day: state.day, text: '🧩 Собран шаблон: ' + def.name, type: 'ship' });
    }
    return { ok: true, def: def };
  }

  function templatesOf(state) {
    ensure(state);
    return TEMPLATE_ORDER.map(key => {
      const def = SHIP_DEFS[key];
      return {
        def: def,
        assembled: !!state.player.templates[key],
        modules: def.modules.map(k => {
          const mod = MODULES[k];
          return { key: k, mod: mod, researched: !!state.player.shipModules[k] };
        }),
        stats: statsOf(def)
      };
    });
  }

  // ---------- разведка ----------
  function scanKey(state, hex, q, r) {
    return keyOf(hex, q, r);
  }

  function isScanned(state, hex, q, r) {
    ensure(state);
    return state.scanned[keyOf(hex, q, r)] === 0;
  }

  function scannedHexCount(state, hex) {
    ensure(state);
    const prefix = hex + ':';
    let n = 0;
    for (const k in state.scanned) if (k.indexOf(prefix) === 0 && state.scanned[k] === 0) n++;
    return n;
  }

  function foundAt(state, hex, q, r) {
    ensure(state);
    return state.hexFound[keyOf(hex, q, r)] || null;
  }

  // ---------- постройка ----------
  function canBuild(state, col, templateKey) {
    ensure(state);
    if (!col) return { ok: false, why: 'Нет колонии' };
    if (!((col.buildings && col.buildings.spaceport) > 0)) return { ok: false, why: 'Нужен космопорт' };
    const key = templateKey || 'scout';
    const def = SHIP_DEFS[key];
    if (!def) return { ok: false, why: 'Неизвестный шаблон' };
    if (!state.player.templates[key]) return { ok: false, why: 'Шаблон не собран' };
    const res = state.player.res;
    for (const k in def.cost) {
      if ((res[k] || 0) + 1e-9 < def.cost[k]) {
        const r = D.RES_BY_KEY[k];
        return { ok: false, why: 'Не хватает: ' + (r ? r.name : k) + ' ' + def.cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function build(state, col, templateKey) {
    const chk = canBuild(state, col, templateKey);
    if (!chk.ok) return chk;
    const def = chk.def;
    ensure(state);
    for (const k in def.cost) state.player.res[k] = (state.player.res[k] || 0) - def.cost[k];

    const planet = state.galaxy.planetById(col.planetId);
    let hex = -1, q = 0, r = 0;
    if (planet && TRAVEL) {
      hex = TRAVEL.hexOfStar(state.galaxy, planet.starIdx);
      const cell = TRAVEL.starCell(state.galaxy, planet.starIdx);
      q = cell.q; r = cell.r;
    }

    const ship = {
      id: nextShipId(state),
      owner: 0,
      hull: def.hull,
      name: def.name,
      template: def.key,
      modules: def.modules.slice(),
      hex: hex,
      q: q,
      r: r,
      planetId: col.planetId,
      status: 'idle',
      mission: null,
      builtT: state.t
    };
    state.ships.push(ship);
    if (typeof state.log !== 'undefined') {
      state.log.push({ t: state.t, text: '🛠 Построен ' + def.name + ' #' + ship.id, type: 'ship' });
    }
    return { ok: true, ship: ship };
  }

  // ---------- список для сканирования ----------
  function freeScanShips(state) {
    ensure(state);
    return state.ships.filter(s => s.owner === 0 && s.status === 'idle' && hasScanner(s));
  }

  function busyShips(state) {
    ensure(state);
    return state.ships.filter(s => s.owner === 0 && s.status === 'mission');
  }

  function hoursBetween(state, ship, hex, q, r) {
    const fromHex = ship.hex;
    if (fromHex == null || fromHex < 0) return CFG.scanBaseHours;
    let hours;
    if (fromHex === hex) {
      hours = cellDist(ship.q, ship.r, q, r) * CFG.localSpeed;
    } else {
      const ga = state.galaxy;
      const fc = fromHex % ga.cols, fr = (fromHex / ga.cols) | 0;
      const tc = hex % ga.cols, tr = (hex / ga.cols) | 0;
      hours = GEN.hexDistance(fc, fr, tc, tr) * CFG.hoursPerBigHex + cellDist(0, 0, q, r) * CFG.localSpeed;
    }
    if (scannedHexCount(state, fromHex) > 0) hours *= CFG.scannedSpeedBonus;
    const stats = statsOf(ship);
    if (stats.speedFactor > 1) hours /= stats.speedFactor;
    if (hours < CFG.scanBaseHours) hours = CFG.scanBaseHours;
    return Math.round(hours * 100) / 100;
  }

  function sendScan(state, shipId, hex, q, r) {
    ensure(state);
    const ship = state.ships.find(s => s.id === shipId);
    if (!ship) return { ok: false, why: 'Корабль не найден' };
    if (ship.status !== 'idle') return { ok: false, why: 'Корабль занят' };
    if (!hasScanner(ship)) return { ok: false, why: 'На корабле нет сканера' };
    if (!inGrid(q, r)) return { ok: false, why: 'Клетка вне сетки' };
    if (isScanned(state, hex, q, r)) return { ok: false, why: 'Этот гекс уже изучен' };
    const hours = hoursBetween(state, ship, hex, q, r);
    ship.mission = {
      type: 'scan',
      hex: hex, q: q, r: r,
      fromHex: ship.hex, fromQ: ship.q, fromR: ship.r,
      startedT: state.t,
      arriveT: state.t + hours,
      hours: hours
    };
    ship.status = 'mission';
    return { ok: true, ship: ship, hours: hours };
  }

  function stop(state, shipId) {
    ensure(state);
    const ship = state.ships.find(s => s.id === shipId);
    if (!ship) return { ok: false, why: 'Корабль не найден' };
    if (ship.status !== 'mission' || !ship.mission) return { ok: false, why: 'Корабль свободен' };
    const target = ship.mission;
    ship.hex = target.fromHex;
    ship.q = target.fromQ;
    ship.r = target.fromR;
    ship.status = 'idle';
    ship.mission = null;
    return { ok: true, ship: ship, target: { hex: target.hex, q: target.q, r: target.r } };
  }

  // ---------- тик миссий ----------
  function reveal(state, hex, q, r) {
    const key = keyOf(hex, q, r);
    state.scanned[key] = 0;
    const rnd = GEN.rngFor(state.galaxy.seed, 'scan', hex, q, r);
    if (!state.hexFound[key]) {
      const wreck = rnd.next() < 0.38;
      const resKeys = ['stone', 'steel', 'alloys'];
      state.hexFound[key] = {
        id: key,
        kind: wreck ? 'wreck' : 'meteor',
        cell: { q: q, r: r },
        resource: resKeys[rnd.int(resKeys.length)],
        amount: Math.round(20 + rnd.next() * 80),
        foundT: state.t
      };
    }
    return state.hexFound[key];
  }

  function tick(state) {
    ensure(state);
    const events = [];
    for (const ship of state.ships) {
      if (ship.owner !== 0) continue;
      if (ship.status !== 'mission' || !ship.mission) continue;
      if (state.t + 1e-9 < ship.mission.arriveT) continue;
      const m = ship.mission;
      if (m.type === 'scan') {
        const found = reveal(state, m.hex, m.q, m.r);
        ship.hex = m.hex;
        ship.q = m.q;
        ship.r = m.r;
        ship.status = 'idle';
        ship.mission = null;
        const label = found && found.kind === 'wreck' ? 'обломки' : 'метеориты';
        if (state.log) state.log.push({ t: state.t, text: '🔎 ' + shipTitle(ship) + ' изучил гекс — найдены ' + label, type: 'scan' });
        events.push({ type: 'scanDone', shipId: ship.id, hex: m.hex, q: m.q, r: m.r });
      }
    }
    return events;
  }

  // ---------- демо ----------
  // Готовит колонию к показу модулей: космопорт, исследования, шаблоны.
  // Часть модулей оставлена для исследования вручную.
  function setupDemo(state) {
    ensure(state);
    const col = state.colonies.get(state.player.homePlanet) ||
      ((state.byOwner && state.byOwner.get(0)) || [])[0];
    if (!col) return { ok: false, why: 'Нет колонии игрока' };

    col.buildings = col.buildings || {};
    col.buildings.spaceport = Math.max(1, col.buildings.spaceport || 0);
    col.pop = Math.max(col.pop || 0, 900);
    if (!col.queue) col.queue = [];
    if (!col.recipe) col.recipe = 'steel';

    state.player.techs = state.player.techs || {};
    state.player.techs.orbital = true;
    state.player.techs.colony = true;

    state.player.res = state.player.res || {};
    const res = state.player.res;
    res.steel = Math.max(res.steel || 0, 900);
    res.alloys = Math.max(res.alloys || 0, 450);
    state.player.research = Math.max(state.player.research || 0, 2500);

    // изучены базовые и грузовые модули; экипаж и вооружение — для демонстрации кнопки
    const known = ['fuelTank', 'engine', 'scanner', 'computer', 'cargo'];
    for (const k of known) state.player.shipModules[k] = true;

    state.player.templates.scout = true;
    state.player.templates.cargo = true;

    let ship = null;
    if (!state.ships.length) {
      const r = build(state, col, 'scout');
      if (r.ok) ship = r.ship;
    }

    return {
      ok: true,
      colony: col,
      modules: MODULE_ORDER.length,
      knownModules: known.length,
      templates: TEMPLATE_ORDER.filter(k => state.player.templates[k]).length,
      ship: ship
    };
  }

  const API = {
    CFG, MODULES, MODULE_ORDER, TEMPLATE_ORDER, SHIP_DEFS, BASE_MODULES,
    ensure, statsOf,
    canBuild, build,
    isModuleResearched, canResearchModule, researchModule,
    isTemplateAssembled, canAssemble, assemble, templatesOf,
    playerSpaceport, setupDemo,
    freeScanShips, busyShips, hasScanner, shipTitle,
    sendScan, stop, tick,
    isScanned, scannedHexCount, foundAt,
    hoursBetween, scanKey, keyOf, cellDist, inGrid
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.SHIPS = API;
})(typeof self !== 'undefined' ? self : this);
