/* ==========================================================================
   Полёты: единый движок перемещения по трём масштабам.
   orbit  — орбита планеты в системе звезды;
   local  — мини-гексы внутри одного глобального гекса;
   galaxy — гексы глобальной карты.

   Модуль не зависит от DOM. В браузере — root.TRAVEL, в Node — module.exports.
   ========================================================================== */
(function (root) {
  'use strict';

  const D = (typeof module === 'object' && module.exports) ? require('./data.js') : root.DATA;
  const GEN = (typeof module === 'object' && module.exports) ? require('./gen.js') : root.GEN;

  const SQRT3 = Math.sqrt(3);
  const KIND_BLACKHOLE = 3;
  const LOCAL_RING = 5;        // туманное кольцо мини-сетки
  const STAR_SPOTS = [[0, 0], [2, 0], [-1, 2], [1, -2]];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

  // ---------- Характеристики корпусов ----------
  const HULLS = {
    colony: {
      key: 'colony', name: 'Колонист',
      vLocal: 1.5, vHex: 0.35, tank: 60, useHex: 1.0, cargo: 200,
      crew: 12, atmo: false, launchFuel: 20,
      cost: { steel: 120, alloys: 30 }, build: 12
    },
    transport: {
      key: 'transport', name: 'Транспорт',
      vLocal: 1.2, vHex: 0.25, tank: 80, useHex: 0.8, cargo: 2000,
      crew: 20, atmo: false, launchFuel: 25,
      cost: { steel: 150, alloys: 40 }, build: 16
    },
    scout: {
      key: 'scout', name: 'Разведчик',
      vLocal: 3.0, vHex: 0.80, tank: 30, useHex: 0.4, cargo: 0,
      crew: 4, atmo: true, launchFuel: 5,
      cost: { steel: 40, alloys: 10 }, build: 6
    },
    warship: {
      key: 'warship', name: 'Военный',
      vLocal: 2.0, vHex: 0.50, tank: 50, useHex: 1.2, cargo: 100,
      crew: 30, atmo: false, launchFuel: 15,
      cost: { steel: 200, alloys: 60 }, build: 20
    }
  };

  const CFG = {
    orbitBase: 0.5,
    orbitPerAU: 1.5,
    orbitFuelPerAU: 0.3,

    localCellTime: 0.25,
    localFuel: 0.05,

    ring2Penalty: 8,
    ring3Speed: 2,

    escapeTime: 3,
    escapeFuelShare: 0.2,
    escapeMinV: 0.25,

    launchTime: 2,
    launchTimeAtmo: 3,
    landingTime: 2,
    landingTimeAtmo: 1,

    refuelTime: 0.5,

    crewPop: 10,
    crewFood: 0.0009,
    crewWater: 0.0012,
    crewGrace: 24,

    wearFlight: 0.02,      // % в час
    wearDrift: 0.4,        // % в час
    crit: 25,

    wreckWindow: 72
  };

  // ---------- Утилиты ----------
  function planetOf(state, id) {
    return state.galaxy.planetById(id);
  }

  function now(state) {
    return state.t || 0;
  }

  function nextId(state) {
    state._travelId = (state._travelId || 0) + 1;
    return state._travelId;
  }

  function ensureState(state) {
    if (!state.fleets) state.fleets = [];
    if (!state.wrecks) state.wrecks = [];
    if (!state.travelEvents) state.travelEvents = [];
  }

  // ---------- Геометрия глобальной карты ----------
  function hexOfStar(galaxy, starIdx) {
    let lo = 0, hi = galaxy.nHex - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const start = galaxy.starStart[mid];
      const end = galaxy.starStart[mid + 1];
      if (starIdx < start) hi = mid - 1;
      else if (starIdx >= end) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  function hexDistance(galaxy, a, b) {
    return GEN.hexDistance(a % galaxy.cols, (a / galaxy.cols) | 0,
      b % galaxy.cols, (b / galaxy.cols) | 0);
  }

  function hexNeighbors(galaxy, hex) {
    return GEN.neighbors(hex % galaxy.cols, (hex / galaxy.cols) | 0, galaxy.cols, galaxy.rows);
  }

  function isDanger(galaxy, hex) {
    return galaxy.kind[hex] === KIND_BLACKHOLE && galaxy.bhRing[hex] <= 2;
  }

  function stepHours(galaxy, hex, hull) {
    let h = 1 / hull.vHex;
    if (galaxy.kind[hex] === KIND_BLACKHOLE) {
      const ring = galaxy.bhRing[hex];
      if (ring <= 1) return Infinity;
      if (ring === 2) h *= CFG.ring2Penalty;
      else if (ring === 3) h /= CFG.ring3Speed;
    }
    return h;
  }

  // ---------- Мини-сетка гекса ----------
  function inMini(q, r) {
    const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
    if (d > LOCAL_RING) return false;
    if (d === LOCAL_RING) {
      const onR = (Math.abs(q) === LOCAL_RING ? 1 : 0) +
        (Math.abs(r) === LOCAL_RING ? 1 : 0) +
        (Math.abs(q + r) === LOCAL_RING ? 1 : 0);
      if (onR > 1) return false;
    }
    return true;
  }

  function miniKey(q, r) { return q + ',' + r; }

  function miniPath(from, to) {
    if (!from || !to) return null;
    if (from.q === to.q && from.r === to.r) return [{ q: from.q, r: from.r }];
    const start = miniKey(from.q, from.r), goal = miniKey(to.q, to.r);
    const q = [{ q: from.q, r: from.r }];
    const came = new Map([[start, null]]);
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      for (const d of DIRS) {
        const nq = cur.q + d[0], nr = cur.r + d[1];
        if (!inMini(nq, nr)) continue;
        const key = miniKey(nq, nr);
        if (came.has(key)) continue;
        came.set(key, cur);
        if (key === goal) {
          const path = [{ q: nq, r: nr }];
          let p = cur;
          while (p && !(p.q === from.q && p.r === from.r)) {
            path.push({ q: p.q, r: p.r });
            p = came.get(miniKey(p.q, p.r));
          }
          path.push({ q: from.q, r: from.r });
          path.reverse();
          return path;
        }
        q.push({ q: nq, r: nr });
      }
    }
    return null;
  }

  function starCell(galaxy, starIdx) {
    const hex = hexOfStar(galaxy, starIdx);
    if (hex < 0) return null;
    const list = galaxy.hexStarsList(hex);
    const idx = list.indexOf(starIdx);
    const spot = STAR_SPOTS[idx] || STAR_SPOTS[0];
    return { hex, q: spot[0], r: spot[1] };
  }

  // туманные клетки гекса: по 4 на сторону, с привязкой к соседнему гексу
  function fogCells(galaxy, hexIdx) {
    const cols = galaxy.cols, rows = galaxy.rows;
    const col = hexIdx % cols, row = (hexIdx / cols) | 0;
    const nbs = GEN.neighbors(col, row, cols, rows);
    if (!nbs.length) return [];
    const ox = SQRT3 * (col + 0.5 * (row & 1));
    const oy = 1.5 * row;
    const nbAngles = nbs.map(nb => {
      const c = nb % cols, r = (nb / cols) | 0;
      const nx = SQRT3 * (c + 0.5 * (r & 1));
      const ny = 1.5 * r;
      return Math.atan2(ny - oy, nx - ox);
    });
    const out = [];
    for (let q = -LOCAL_RING; q <= LOCAL_RING; q++) {
      for (let r = -LOCAL_RING; r <= LOCAL_RING; r++) {
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== LOCAL_RING) continue;
        const onR = (Math.abs(q) === LOCAL_RING ? 1 : 0) +
          (Math.abs(r) === LOCAL_RING ? 1 : 0) +
          (Math.abs(q + r) === LOCAL_RING ? 1 : 0);
        if (onR > 1) continue;
        // та же раскладка, что и в отрисовке мини-сетки (ui.js): «flat-top»,
        // иначе сторона из 4 клеток бьётся на два соседних гекса
        const a = Math.atan2(SQRT3 * (r + q / 2), 1.5 * q);
        let best = -1, bd = 1e9;
        for (let i = 0; i < nbAngles.length; i++) {
          let d = Math.abs(a - nbAngles[i]);
          if (d > Math.PI) d = 2 * Math.PI - d;
          if (d < bd) { bd = d; best = i; }
        }
        out.push({ q, r, hex: bd <= 0.62 ? nbs[best] : -1, bd, angle: a });
      }
    }
    return out;
  }

  function exitFogCell(galaxy, hexIdx, nextHex) {
    const cells = fogCells(galaxy, hexIdx).filter(c => c.hex === nextHex);
    if (!cells.length) return null;
    cells.sort((a, b) => a.bd - b.bd);
    return cells[0];
  }

  function entryFogCell(galaxy, hexIdx, prevHex) {
    const cells = fogCells(galaxy, hexIdx).filter(c => c.hex === prevHex);
    if (!cells.length) return null;
    cells.sort((a, b) => a.bd - b.bd);
    return cells[0];
  }

  // ---------- A* по глобальным гексам ----------
  function galaxyPath(galaxy, fromHex, toHex, hull, opts) {
    opts = opts || {};
    if (fromHex === toHex) return [fromHex];
    const key = fromHex + '>' + toHex + (opts.allowRing2 ? '!' : '');
    if (galaxy._travelPaths && galaxy._travelPaths.has(key)) return galaxy._travelPaths.get(key);
    const open = [{ hex: fromHex, f: 0 }];
    const g = new Map([[fromHex, 0]]);
    const came = new Map();
    const closed = new Set();
    let guard = 0;
    while (open.length && guard++ < 200000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0].hex;
      if (cur === toHex) {
        const path = [cur];
        let p = came.get(cur);
        while (p !== undefined) {
          path.push(p);
          p = came.get(p);
        }
        path.reverse();
        if (!galaxy._travelPaths) galaxy._travelPaths = new Map();
        if (galaxy._travelPaths.size > 3000) galaxy._travelPaths.clear();
        galaxy._travelPaths.set(key, path);
        return path;
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      for (const nb of hexNeighbors(galaxy, cur)) {
        if (closed.has(nb)) continue;
        if (galaxy.kind[nb] === KIND_BLACKHOLE) {
          const ring = galaxy.bhRing[nb];
          if (ring <= 1) continue;
          if (ring === 2 && !opts.allowRing2) continue;
        }
        const step = stepHours(galaxy, nb, hull);
        if (!isFinite(step)) continue;
        const ng = (g.has(cur) ? g.get(cur) : 0) + step;
        if (ng < (g.has(nb) ? g.get(nb) : Infinity)) {
          g.set(nb, ng);
          came.set(nb, cur);
          const h = hexDistance(galaxy, nb, toHex) * (0.5 / hull.vHex);
          open.push({ hex: nb, f: ng + h });
        }
      }
    }
    return null;
  }

  // ---------- Порты ----------
  function hexHasPort(state, hex, owner) {
    for (const col of state.colonies.values()) {
      if (col.owner !== owner) continue;
      if (!((col.buildings && col.buildings.spaceport) > 0)) continue;
      const p = planetOf(state, col.planetId);
      if (!p) continue;
      if (hexOfStar(state.galaxy, p.starIdx) === hex) return true;
    }
    return false;
  }

  function portHexSet(state, owner) {
    const set = new Set();
    for (const col of state.colonies.values()) {
      if (col.owner !== owner) continue;
      if (!((col.buildings && col.buildings.spaceport) > 0)) continue;
      const p = planetOf(state, col.planetId);
      if (p) set.add(hexOfStar(state.galaxy, p.starIdx));
    }
    return set;
  }

  function hasSpaceport(state, planetId) {
    const col = state.colonies.get(planetId);
    return !!(col && col.buildings && col.buildings.spaceport > 0);
  }

  // ---------- Сборка маршрута ----------
  function addLocalLegs(legs, path, hull) {
    if (!path) return false;
    for (let i = 1; i < path.length; i++) {
      legs.push({
        scale: 'local',
        dur: CFG.localCellTime / hull.vLocal,
        fuel: CFG.localFuel,
        cell: { q: path[i].q, r: path[i].r }
      });
    }
    return true;
  }

  function totalFuel(legs) {
    let s = 0;
    for (const l of legs) s += l.fuel || 0;
    return s;
  }

  function totalTime(legs) {
    let s = 0;
    for (const l of legs) s += l.dur || 0;
    return s;
  }

  function insertRefuels(state, spec, legs, hull) {
    if (spec.owner !== 0 || spec.abstract) return { ok: true };
    for (let iter = 0; iter < 40; iter++) {
      let fuel = Math.min(hull.tank, totalFuel(legs));
      let lastRefuel = -1;
      let inserted = false;
      for (let i = 0; i < legs.length; i++) {
        if (legs[i].scale === 'refuel') {
          lastRefuel = i;
          fuel = hull.tank;
          continue;
        }
        if ((legs[i].fuel || 0) > fuel + 1e-9) {
          let at = -1;
          for (let j = i - 1; j > lastRefuel; j--) {
            if (legs[j].canRefuel) { at = j; break; }
          }
          if (at < 0) {
            return {
              ok: false,
              why: 'Не хватает топлива: нужен космопорт на маршруте'
            };
          }
          legs.splice(at + 1, 0, { scale: 'refuel', dur: CFG.refuelTime, fuel: 0 });
          inserted = true;
          break;
        }
        fuel -= legs[i].fuel || 0;
      }
      if (!inserted) return { ok: true };
    }
    return { ok: false, why: 'Не хватает топлива: нужны космопорты на маршруте' };
  }

  function planRoute(state, spec) {
    ensureState(state);
    const hull = HULLS[spec.hull];
    if (!hull) return { ok: false, why: 'Неизвестный корпус' };

    const fromPlanet = spec.fromPlanetId != null ? planetOf(state, spec.fromPlanetId) : null;
    const toPlanet = spec.toPlanetId != null ? planetOf(state, spec.toPlanetId) : null;
    const fromStarIdx = fromPlanet ? fromPlanet.starIdx : spec.fromStarIdx;
    const toStarIdx = toPlanet ? toPlanet.starIdx : spec.toStarIdx;
    if (fromStarIdx == null || toStarIdx == null) return { ok: false, why: 'Не указан маршрут' };

    const a = starCell(state.galaxy, fromStarIdx);
    const b = starCell(state.galaxy, toStarIdx);
    if (!a || !b) return { ok: false, why: 'Звезда не найдена' };

    const legs = [];
    const ports = (spec.owner === 0 && !spec.abstract) ? portHexSet(state, 0) : null;

    // старт с поверхности планеты
    if (fromPlanet) {
      if (spec.owner === 0 && !spec.abstract) {
        const col = state.colonies.get(fromPlanet.id);
        if (!col || col.owner !== 0) return { ok: false, why: 'Нет колонии в точке старта' };
      }
      const port = (spec.owner !== 0 || spec.abstract) ? true : hasSpaceport(state, fromPlanet.id);
      if (!port && !hull.atmo) {
        return { ok: false, why: 'Этот корпус не взлетает с планеты без космопорта' };
      }
      legs.push({
        scale: 'launch',
        dur: port ? CFG.launchTime : CFG.launchTimeAtmo,
        fuel: hull.launchFuel * (port ? 1 : 1.5),
        planetId: fromPlanet.id
      });
    }

    // внутри одной системы — только орбитальные участки
    if (fromPlanet && toPlanet && fromPlanet.starIdx === toPlanet.starIdx) {
      const da = Math.abs((fromPlanet.distance || 0.5) - (toPlanet.distance || 0.5));
      legs.push({
        scale: 'orbit',
        dur: CFG.orbitBase + CFG.orbitPerAU * da,
        fuel: CFG.orbitFuelPerAU * da,
        planetId: toPlanet.id
      });
    } else {
      // от планеты к мини-клетке звезды
      if (fromPlanet) {
        const d = fromPlanet.distance || 0.5;
        legs.push({
          scale: 'orbit',
          dur: CFG.orbitBase + CFG.orbitPerAU * d,
          fuel: CFG.orbitFuelPerAU * d,
          planetId: fromPlanet.id,
          toStar: true
        });
      }

      if (a.hex === b.hex) {
        const path = miniPath(a, b);
        if (!path) return { ok: false, why: 'Нет пути в мини-сетке' };
        addLocalLegs(legs, path, hull);
      } else {
        const gpath = galaxyPath(state.galaxy, a.hex, b.hex, hull, {
          allowRing2: !!spec.allowRing2
        });
        if (!gpath) return { ok: false, why: 'Маршрут не найден' };

        const exit = exitFogCell(state.galaxy, a.hex, gpath[1]);
        const p1 = exit ? miniPath(a, exit) : null;
        if (!p1) return { ok: false, why: 'Нет выхода из гекса' };
        addLocalLegs(legs, p1, hull);

        for (let i = 1; i < gpath.length; i++) {
          const hex = gpath[i];
          const leg = {
            scale: 'galaxy',
            dur: stepHours(state.galaxy, hex, hull),
            fuel: hull.useHex,
            hex,
            fromHex: gpath[i - 1]
          };
          if (spec.owner === 0 && !spec.abstract) leg.canRefuel = ports.has(hex);
          legs.push(leg);
        }

        const entry = entryFogCell(state.galaxy, b.hex, gpath[gpath.length - 2]);
        const p2 = entry ? miniPath(entry, b) : null;
        if (!p2) return { ok: false, why: 'Нет входа в гекс' };
        addLocalLegs(legs, p2, hull);
      }

      // от мини-клетки звезды к планете
      if (toPlanet) {
        const d = toPlanet.distance || 0.5;
        legs.push({
          scale: 'orbit',
          dur: CFG.orbitBase + CFG.orbitPerAU * d,
          fuel: CFG.orbitFuelPerAU * d,
          planetId: toPlanet.id
        });
      }
    }

    if (toPlanet) {
      const port = spec.owner === 0 ? hasSpaceport(state, toPlanet.id) : true;
      legs.push({
        scale: 'landing',
        dur: port ? CFG.landingTime : CFG.landingTimeAtmo,
        fuel: 0,
        planetId: toPlanet.id
      });
    }

    const ref = insertRefuels(state, spec, legs, hull);
    if (!ref.ok) return ref;

    return {
      ok: true,
      legs,
      time: totalTime(legs),
      fuel: totalFuel(legs),
      hull
    };
  }

  // ---------- Запуск ----------
  function launch(state, spec) {
    ensureState(state);
    const plan = planRoute(state, spec);
    if (!plan.ok) return plan;
    const hull = plan.hull;
    const owner = spec.owner | 0;
    const isAbstract = spec.abstract != null ? !!spec.abstract : owner !== 0;
    const fromPlanet = spec.fromPlanetId != null ? planetOf(state, spec.fromPlanetId) : null;
    const fromStarIdx = fromPlanet ? fromPlanet.starIdx : spec.fromStarIdx;
    const toStarIdx = spec.toStarIdx != null ? spec.toStarIdx : (spec.toPlanetId != null ? (planetOf(state, spec.toPlanetId) || {}).starIdx : null);
    const fromCell = fromStarIdx != null ? starCell(state.galaxy, fromStarIdx) : null;
    const toCell = toStarIdx != null ? starCell(state.galaxy, toStarIdx) : null;
    let initial = Math.min(hull.tank, plan.fuel);

    if (owner === 0 && !isAbstract) {
      const col = state.colonies.get(spec.fromPlanetId);
      if (!col) return { ok: false, why: 'Нет колонии в точке старта' };
      const stock = state.player.res.jetFuel || 0;
      if (stock < initial - 1e-9) {
        return {
          ok: false,
          why: 'Не хватает реактивного топлива: нужно ' + initial.toFixed(1) + ' т'
        };
      }
      const needPop = hull.crew * CFG.crewPop;
      if (col.pop < needPop) return { ok: false, why: 'Не хватает населения для экипажа' };
      state.player.res.jetFuel = stock - initial;
      col.pop -= needPop;
    } else {
      initial = hull.tank;
    }

    const foodNeed = hull.crew * CFG.crewFood * plan.time;
    const waterNeed = hull.crew * CFG.crewWater * plan.time;
    let food = 0, water = 0;
    if (owner === 0 && !isAbstract) {
      food = Math.min(state.player.res.food || 0, foodNeed);
      water = Math.min(state.player.res.water || 0, waterNeed);
      state.player.res.food = (state.player.res.food || 0) - food;
      state.player.res.water = (state.player.res.water || 0) - water;
    } else {
      food = foodNeed;
      water = waterNeed;
    }

    const fleet = {
      id: nextId(state),
      owner,
      hull: hull.key,
      mission: spec.mission || 'move',
      fromPlanetId: spec.fromPlanetId != null ? spec.fromPlanetId : null,
      toPlanetId: spec.toPlanetId != null ? spec.toPlanetId : null,
      toStarIdx: spec.toStarIdx != null ? spec.toStarIdx : null,
      legs: plan.legs,
      leg: 0,
      legT: 0,
      fuel: initial,
      condition: 100,
      crew: hull.crew,
      cargo: Object.assign({}, spec.cargo || {}),
      supplies: { food, water },
      starveT: 0,
      pushThrough: !!spec.pushThrough,
      abstract: isAbstract,
      docked: false,
      stranded: false,
      done: false,
      dead: false,
      t0: now(state),
      arriveT: now(state) + plan.time,
      originHex: fromCell ? fromCell.hex : null,
      toHex: toCell ? toCell.hex : null,
      visFrom: fromCell ? { hex: fromCell.hex, q: fromCell.q, r: fromCell.r } : null,
      visTo: toCell ? { hex: toCell.hex, q: toCell.q, r: toCell.r } : null,
      pos: { scale: fromPlanet ? 'planet' : 'galaxy', planetId: spec.fromPlanetId || null, starIdx: fromStarIdx, hex: fromCell ? fromCell.hex : null }
    };
    if (fleet.mission === 'colonize' && !fleet.cargo.colonists) fleet.cargo.colonists = 300;
    state.fleets.push(fleet);
    return { ok: true, fleet, plan };
  }

  // ---------- События ----------
  function event(state, type, fleet, extra) {
    const e = { type, t: now(state), fleet: fleet || null };
    if (extra) Object.assign(e, extra);
    state.travelEvents.push(e);
  }

  // ---------- Износ и экипаж ----------
  function crewTick(state, f, dt) {
    if (f.abstract) return true;
    const useFood = f.crew * CFG.crewFood * dt;
    const useWater = f.crew * CFG.crewWater * dt;
    const food = f.supplies.food || 0;
    const water = f.supplies.water || 0;
    if (food >= useFood && water >= useWater) {
      f.supplies.food = food - useFood;
      f.supplies.water = water - useWater;
      f.starveT = 0;
      return true;
    }
    f.supplies.food = Math.max(0, food - useFood);
    f.supplies.water = Math.max(0, water - useWater);
    f.starveT += dt;
    if (f.starveT >= CFG.crewGrace) {
      makeWreck(state, f, 'экипаж погиб без припасов');
      return false;
    }
    return true;
  }

  function wearTick(state, f, dt) {
    if (f.loop) return true;
    const rate = f.stranded ? CFG.wearDrift : CFG.wearFlight;
    f.condition -= rate * dt;
    if (f.condition <= 0) {
      makeWreck(state, f, 'корпус разрушился');
      return false;
    }
    return true;
  }

  function makeWreck(state, f, reason) {
    if (f.dead || f.done) return;
    f.dead = true;
    f.done = true;
    f.crew = 0;
    const w = {
      id: nextId(state),
      owner: f.owner,
      hull: f.hull,
      hex: f.pos && f.pos.hex != null ? f.pos.hex : null,
      planetId: f.pos && f.pos.planetId != null ? f.pos.planetId : null,
      scale: f.pos ? f.pos.scale : 'galaxy',
      cell: f.pos ? f.pos.cell : null,
      t: now(state),
      decayT: now(state) + CFG.wreckWindow,
      salvageOnly: false,
      salvaged: false,
      repaired: false,
      reason: reason || ''
    };
    state.wrecks.push(w);
    event(state, 'wreck', f, { wreck: w, reason });
  }

  // ---------- Чёрные дыры ----------
  function safeHexNear(galaxy, fromHex, toHex) {
    let best = -1, bestScore = Infinity;
    for (let i = 0; i < galaxy.nHex; i++) {
      if (galaxy.kind[i] === KIND_BLACKHOLE && galaxy.bhRing[i] <= 2) continue;
      const dFrom = hexDistance(galaxy, i, fromHex);
      if (dFrom > 5) continue;
      const score = dFrom * 10 + hexDistance(galaxy, i, toHex);
      if (score < bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  function tryEscape(state, f, hex) {
    const hull = HULLS[f.hull];
    const need = hull.tank * CFG.escapeFuelShare;
    const ok = f.fuel >= need - 1e-9 && hull.vHex >= CFG.escapeMinV;
    if (!ok) {
      makeWreck(state, f, 'чёрная дыра: не хватило возможностей вырваться');
      return;
    }
    f.fuel -= need;
    const safe = safeHexNear(state.galaxy, hex, f.toHex != null ? f.toHex : hex);
    if (safe < 0) {
      makeWreck(state, f, 'чёрная дыра: нет безопасного выхода');
      return;
    }
    // выходим в безопасный гекс и пересчитываем остаток маршрута
    const rest = buildRestFromHex(state, f, safe);
    if (!rest) {
      makeWreck(state, f, 'чёрная дыра: маршрут не восстановлен');
      return;
    }
    f.legs = [{ scale: 'escape', dur: CFG.escapeTime, fuel: 0, hex: safe }].concat(rest);
    f.leg = 0;
    f.legT = 0;
    f.stranded = false;
    f.pos = { scale: 'galaxy', hex: safe };
    event(state, 'escaped', f, { hex });
  }

  function buildRestFromHex(state, f, fromHex) {
    const galaxy = state.galaxy;
    const toPlanet = f.toPlanetId != null ? planetOf(state, f.toPlanetId) : null;
    const toStarIdx = toPlanet ? toPlanet.starIdx : f.toStarIdx;
    if (toStarIdx == null) return null;
    const b = starCell(galaxy, toStarIdx);
    if (!b) return null;
    const legs = [];
    const hull = HULLS[f.hull];
    const ports = f.owner === 0 ? portHexSet(state, f.owner) : null;
    if (fromHex === b.hex) {
      // уже в нужном гексе: входим через ближайшую туманную клетку
      const cells = fogCells(galaxy, b.hex);
      let entry = null, best = Infinity;
      for (const c of cells) {
        const p = miniPath(c, b);
        if (p && p.length < best) { best = p.length; entry = c; }
      }
      if (!entry) return null;
      const path = miniPath(entry, b);
      if (!path) return null;
      addLocalLegs(legs, path, hull);
    } else {
      const gpath = galaxyPath(galaxy, fromHex, b.hex, hull, { allowRing2: false });
      if (!gpath) return null;
      const entry = entryFogCell(galaxy, b.hex, gpath[gpath.length - 2]);
      if (!entry) return null;
      for (let i = 1; i < gpath.length; i++) {
        const hex = gpath[i];
        const leg = {
          scale: 'galaxy',
          dur: stepHours(galaxy, hex, hull),
          fuel: hull.useHex,
          hex,
          fromHex: gpath[i - 1]
        };
        if (f.owner === 0) leg.canRefuel = ports.has(hex);
        legs.push(leg);
      }
      const path = miniPath(entry, b);
      if (!path) return null;
      addLocalLegs(legs, path, hull);
    }
    if (toPlanet) {
      const d = toPlanet.distance || 0.5;
      legs.push({
        scale: 'orbit',
        dur: CFG.orbitBase + CFG.orbitPerAU * d,
        fuel: CFG.orbitFuelPerAU * d,
        planetId: toPlanet.id
      });
      legs.push({
        scale: 'landing',
        dur: CFG.landingTime,
        fuel: 0,
        planetId: toPlanet.id
      });
    }
    return legs;
  }

  // ---------- Шаг флота ----------
  function onLegEnter(state, f, leg) {
    if (leg.scale === 'galaxy') {
      f.pos = { scale: 'galaxy', hex: leg.hex };
      f.pos.toHex = leg.hex;
      const kind = state.galaxy.kind[leg.hex];
      if (kind === KIND_BLACKHOLE) {
        const ring = state.galaxy.bhRing[leg.hex];
        if (ring === 1) {
          makeWreck(state, f, 'чёрная дыра: кольцо 1');
          return;
        }
        if (ring === 2 && !f.pushThrough) {
          tryEscape(state, f, leg.hex);
          return;
        }
      }
    } else if (leg.scale === 'local') {
      f.pos = { scale: 'local', cell: leg.cell, hex: (f.pos && f.pos.hex != null) ? f.pos.hex : f.originHex };
    } else if (leg.scale === 'orbit') {
      f.pos = { scale: 'orbit', planetId: leg.planetId, toStar: !!leg.toStar };
    } else if (leg.scale === 'launch') {
      f.pos = { scale: 'orbit', planetId: leg.planetId };
    } else if (leg.scale === 'landing') {
      f.pos = { scale: 'planet', planetId: leg.planetId };
    } else if (leg.scale === 'refuel') {
      refuelFleet(state, f);
    } else if (leg.scale === 'escape') {
      f.pos = { scale: 'galaxy', hex: leg.hex };
    }
  }

  function refuelFleet(state, f) {
    const hull = HULLS[f.hull];
    if (f.owner !== 0) {
      f.fuel = hull.tank;
      return;
    }
    const add = Math.max(0, hull.tank - f.fuel);
    const stock = state.player.res.jetFuel || 0;
    const take = Math.min(add, stock);
    state.player.res.jetFuel = stock - take;
    f.fuel += take;
    event(state, 'refueled', f, { took: take });
  }

  function finishFleet(state, f) {
    if (f.done || f.dead) return;
    if (f.loop && f.legs.length) {
      // демо: разворот, пересборка логического пути и новый отсчёт
      const a = f.visFrom;
      f.visFrom = f.visTo;
      f.visTo = a;
      f.legs = demoLegs(HULLS[f.hull], f.visFrom, f.visTo);
      f.leg = 0;
      f.legT = 0;
      f.t0 = now(state);
      f.arriveT = now(state) + totalTime(f.legs);
      return;
    }
    f.done = true;
    f.leg = f.legs.length;
    event(state, 'arrived', f);
  }

  function stepFleet(state, f, hours) {
    if (f.done || f.dead || f.docked) return;
    let dt = hours;
    let guard = 0;
    while (dt > 1e-9 && !f.done && !f.dead && !f.stranded && guard++ < 10000) {
      if (f.leg >= f.legs.length) { finishFleet(state, f); break; }
      const leg = f.legs[f.leg];
      const remain = Math.max(0, leg.dur - f.legT);
      const step = Math.min(dt, remain);
      // топливо (у абстрактных флотов ботов топливо не тратится)
      if (!f.abstract && leg.fuel > 0 && leg.dur > 0) {
        const need = leg.fuel * (step / leg.dur);
        if (f.fuel < need - 1e-9) {
          const frac = need > 1e-9 ? f.fuel / need : 1;
          f.legT += step * frac;
          f.fuel = 0;
          f.stranded = true;
          event(state, 'stranded', f);
          break;
        }
        f.fuel -= need;
      }
      f.legT += step;
      dt -= step;
      if (f.legT >= leg.dur - 1e-9) {
        f.leg++;
        f.legT = 0;
        onLegEnter(state, f, leg);
      }
    }
    if (f.dead || f.done) return;
    if (!crewTick(state, f, hours)) return;
    if (!wearTick(state, f, hours)) return;
    if (!f.stranded && f.leg >= f.legs.length) finishFleet(state, f);
  }

  // ---------- Главный тик ----------
  function advance(state, hours) {
    ensureState(state);
    if (!(hours > 0)) return;
    for (const f of state.fleets) {
      if (!f.done && !f.dead) stepFleet(state, f, hours);
    }
    for (const w of state.wrecks) {
      if (!w.repaired && !w.salvaged && !w.salvageOnly && now(state) > w.decayT) {
        w.salvageOnly = true;
      }
    }
  }

  // ---------- Обломки ----------
  function salvage(state, wreckId) {
    ensureState(state);
    const w = state.wrecks.find(x => x.id === wreckId);
    if (!w || w.salvaged) return { ok: false, why: 'Обломки недоступны' };
    w.salvaged = true;
    if (w.owner === 0) {
      const hull = HULLS[w.hull];
      const steel = Math.round(((hull && hull.cost.steel) || 0) * 0.4);
      const alloys = Math.round(((hull && hull.cost.alloys) || 0) * 0.4);
      state.player.res.steel = (state.player.res.steel || 0) + steel;
      state.player.res.alloys = (state.player.res.alloys || 0) + alloys;
      return { ok: true, steel, alloys };
    }
    return { ok: true };
  }

  function canRepairWreck(state, w) {
    if (!w || w.salvaged || w.repaired) return { ok: false, why: 'Обломки недоступны' };
    if (now(state) > w.decayT) return { ok: false, why: 'Окно ремонта истекло' };
    return { ok: true };
  }

  function repairWreck(state, wreckId) {
    const w = state.wrecks.find(x => x.id === wreckId);
    const chk = canRepairWreck(state, w);
    if (!chk.ok) return chk;
    return { ok: false, why: 'Буксировка и ремонт обломков — следующий этап' };
  }

  // ---------- Демо-флоты для просмотра ----------
  function demoLegs(hull, a, b) {
    const path = miniPath(a, b) || [a, b];
    const legs = [];
    for (let i = 1; i < path.length; i++) {
      legs.push({
        scale: 'local',
        dur: CFG.localCellTime / hull.vLocal,
        fuel: 0,
        cell: { q: path[i].q, r: path[i].r }
      });
    }
    return legs;
  }

  function spawnDemoFleets(state, hexIdx, count) {
    ensureState(state);
    // повторный запуск демо заменяет старые демо-флоты
    state.fleets = state.fleets.filter(f => f.mission !== 'demo');
    const trips = [
      { owner: 0, hull: 'scout', a: { q: 0, r: 0 }, b: { q: 3, r: 0 } },
      { owner: 1, hull: 'transport', a: { q: -2, r: 1 }, b: { q: 2, r: -1 } },
      { owner: 2, hull: 'colony', a: { q: 0, r: -3 }, b: { q: 0, r: 3 } }
    ];
    const out = [];
    const n = Math.max(1, Math.min(trips.length, count || 3));
    for (let k = 0; k < n; k++) {
      const spec = trips[k];
      const hull = HULLS[spec.hull];
      const legs = demoLegs(hull, spec.a, spec.b);
      const dur = totalTime(legs);
      const f = {
        id: nextId(state),
        owner: spec.owner,
        hull: spec.hull,
        mission: 'demo',
        fromPlanetId: null,
        toPlanetId: null,
        toStarIdx: null,
        legs: legs,
        leg: 0,
        legT: 0,
        fuel: hull.tank,
        condition: 100,
        crew: hull.crew,
        cargo: {},
        supplies: { food: 999, water: 999 },
        starveT: 0,
        pushThrough: false,
        abstract: true,
        docked: false,
        stranded: false,
        done: false,
        dead: false,
        loop: true,
        t0: now(state),
        arriveT: now(state) + dur,
        originHex: hexIdx,
        toHex: hexIdx,
        visFrom: { hex: hexIdx, q: spec.a.q, r: spec.a.r },
        visTo: { hex: hexIdx, q: spec.b.q, r: spec.b.r },
        pos: { scale: 'local', hex: hexIdx, cell: { q: spec.a.q, r: spec.a.r } }
      };
      state.fleets.push(f);
      out.push(f);
    }
    return out;
  }

  const API = {
    HULLS, CFG,
    hexOfStar, hexDistance, stepHours,
    starCell, fogCells, miniPath, inMini,
    galaxyPath, planRoute, launch,
    advance, salvage, canRepairWreck, repairWreck,
    totalFuel, totalTime,
    spawnDemoFleets,
    _insertRefuels: insertRefuels
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.TRAVEL = API;
})(typeof self !== 'undefined' ? self : this);
