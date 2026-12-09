/* ==========================================================================
   Корабли игрока и разведка гексов.
   - постройка разведчика в колонии с космопортом;
   - миссия «сканировать гекс»;
   - найденные объекты (метеориты/обломки) видны только сканировавшему;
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

  const MODULES = {
    scanner: { key: 'scanner', name: 'Сканер', icon: '📡', desc: 'Позволяет вести разведку гексов' }
  };

  const SHIP_DEFS = {
    scout: {
      key: 'scout',
      name: 'Разведчик',
      hull: 'scout',
      modules: ['scanner'],
      cost: (TRAVEL && TRAVEL.HULLS && TRAVEL.HULLS.scout && TRAVEL.HULLS.scout.cost) || { steel: 40, alloys: 10 },
      time: (TRAVEL && TRAVEL.HULLS && TRAVEL.HULLS.scout && TRAVEL.HULLS.scout.build) || 6
    }
  };

  function ensure(state) {
    if (!state.ships) state.ships = [];
    if (!state.scanned) state.scanned = {};
    if (!state.hexFound) state.hexFound = {};
    if (state._shipId == null) state._shipId = 0;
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
  function canBuild(state, col) {
    if (!col) return { ok: false, why: 'Нет колонии' };
    if (!((col.buildings && col.buildings.spaceport) > 0)) return { ok: false, why: 'Нужен космопорт' };
    const def = SHIP_DEFS.scout;
    const res = state.player.res;
    for (const k in def.cost) {
      if ((res[k] || 0) + 1e-9 < def.cost[k]) {
        const r = D.RES_BY_KEY[k];
        return { ok: false, why: 'Не хватает: ' + (r ? r.name : k) + ' ' + def.cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function build(state, col) {
    const chk = canBuild(state, col);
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

  const API = {
    CFG, MODULES, SHIP_DEFS,
    ensure, canBuild, build,
    freeScanShips, busyShips, hasScanner, shipTitle,
    sendScan, stop, tick,
    isScanned, scannedHexCount, foundAt,
    hoursBetween, scanKey, keyOf, cellDist, inGrid
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.SHIPS = API;
})(typeof self !== 'undefined' ? self : this);
