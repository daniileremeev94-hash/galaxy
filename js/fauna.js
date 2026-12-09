/* ==========================================================================
   Космическая фауна: моллюски с погибшей океанической планеты.

   Слои:
   - улитки и створчатые — живут на 100 океанических мирах, фильтруют и охотятся;
   - кальмары — перелётные, помнят кормовые маршруты, размножаются в океанах;
   - киты — идут за кальмарами, едят их.

   Это НЕ фракции и НЕ ИИ-расы: у них нет технологий, дипломатии и колоний.
   Игрок может изучать, следовать и охотиться; приручения нет.

   Модуль без DOM: используется игрой и тестами.
   ========================================================================== */
(function (root) {
  'use strict';

  const GEN = (typeof module === 'object' && module.exports) ? require('./gen.js') : root.GEN;

  const HOURS_PER_YEAR = 365 * 24;

  const CFG = {
    OCEAN_WORLDS: 100,
    SQUID_GROUPS: 6,
    WHALE_GROUPS: 3,

    ROUTE_YEARS: 2,              // кальмары идут от мира к миру ~2 года
    WHALE_DELAY_YEARS: 1,        // киты отстают на ~год

    SQUID_GEN_YEARS: 20,
    WHALE_GEN_YEARS: 100,
    SQUID_GROWTH: 1.3,           // ×1.3 за поколение
    WHALE_GROWTH: 1.4,           // ×1.4 за поколение
    SQUID_LIFE_YEARS: 20,
    WHALE_LIFE_YEARS: 100,

    SQUID_K: 2,                  // K кальмаров = 2 × (улитки + створчатые)
    WHALE_K: 0.2,                // K китов = 0.2 × кальмары

    EAT_SQUID_YEAR: 0.5,         // сколько корма съедает единица кальмаров за год
    EAT_WHALE_YEAR: 0.2,         // сколько кальмаров съедает кит за год
    REGROW_YEAR: 0.05            // восстановление улиток/створчатых к базе
  };

  function hours(years) { return years * HOURS_PER_YEAR; }

  // Океан на поверхности: именно такие миры заселяют улитки и створчатые.
  function isOcean(p) {
    return !!(p && !p.isDwarf && p.typeKey === 'ocean' && p.surfaceWater
      && p.temperature > 0 && p.temperature < 100);
  }

  function starHexIndex(galaxy, starIdx) {
    let lo = 0, hi = galaxy.nHex - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starIdx < galaxy.starStart[mid]) hi = mid - 1;
      else if (starIdx >= galaxy.starStart[mid + 1]) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  function hexDistance(galaxy, h1, h2) {
    if (h1 < 0 || h2 < 0) return 9999;
    return GEN.hexDistance(h1 % galaxy.cols, (h1 / galaxy.cols) | 0,
      h2 % galaxy.cols, (h2 / galaxy.cols) | 0);
  }

  function empty() {
    return { v: 1, seeded: false, worlds: {}, route: [], squidGroups: [], whaleGroups: [] };
  }

  function pickOceanWorlds(state, rnd) {
    const out = [];
    const seen = {};
    let guard = 0;

    // Быстрый путь: случайные звёзды. Ленивая генерация не материализует всю галактику.
    while (out.length < CFG.OCEAN_WORLDS && guard++ < 200000) {
      const si = rnd.int(state.galaxy.totalStars);
      const star = state.galaxy.getStar(si);
      if (!star.planets.length) continue;
      const p = star.planets[rnd.int(star.planets.length)];
      if (!isOcean(p) || seen[p.id]) continue;
      seen[p.id] = true;
      out.push(p);
    }

    // Страховка: если случайно не набрали — идём по звёздам подряд.
    for (let si = 0; si < state.galaxy.totalStars && out.length < CFG.OCEAN_WORLDS; si++) {
      const star = state.galaxy.getStar(si);
      for (const p of star.planets) {
        if (!isOcean(p) || seen[p.id]) continue;
        seen[p.id] = true;
        out.push(p);
        if (out.length >= CFG.OCEAN_WORLDS) break;
      }
    }
    return out;
  }

  function buildRoute(galaxy, planets, rnd) {
    const left = planets.map(p => ({ id: p.id, hex: starHexIndex(galaxy, p.starIdx) }));
    const route = [];
    if (!left.length) return route;

    let cur = left.splice(rnd.int(left.length), 1)[0];
    route.push(cur.id);
    while (left.length) {
      let best = 0, bestD = Infinity;
      for (let i = 0; i < left.length; i++) {
        const d = hexDistance(galaxy, cur.hex, left[i].hex);
        if (d < bestD) { bestD = d; best = i; }
      }
      cur = left.splice(best, 1)[0];
      route.push(cur.id);
    }
    return route;
  }

  // ---------- заселение ----------
  function seed(state) {
    if (!state.fauna) state.fauna = empty();
    const f = state.fauna;
    if (f.seeded) return f;

    const rnd = GEN.rngFor(state.seed, 'fauna');
    const planets = pickOceanWorlds(state, rnd);

    for (const p of planets) {
      const snails = 40 + rnd.int(160);
      const bivalves = 60 + rnd.int(240);
      f.worlds[p.id] = {
        planetId: p.id,
        snails, bivalves,
        baseSnails: snails, baseBivalves: bivalves,
        dead: false
      };
    }

    f.route = buildRoute(state.galaxy, planets, rnd);

    if (f.route.length) {
      const n = Math.min(CFG.SQUID_GROUPS, f.route.length);
      for (let i = 0; i < n; i++) {
        const idx = Math.floor(i * f.route.length / n);
        f.squidGroups.push({
          id: i + 1,
          pop: 40 + rnd.int(120),
          planetId: f.route[idx],
          routeIdx: idx,
          nextAt: hours(CFG.ROUTE_YEARS),
          memory: {},
          alive: true
        });
      }

      const wCount = Math.min(CFG.WHALE_GROUPS, f.squidGroups.length);
      for (let i = 0; i < wCount; i++) {
        const sg = f.squidGroups[i];
        f.whaleGroups.push({
          id: i + 1,
          pop: 2 + rnd.int(4),
          following: sg.id,
          planetId: sg.planetId,
          nextAt: hours(CFG.WHALE_DELAY_YEARS),
          alive: true
        });
      }
    }

    f.seeded = true;
    return f;
  }

  function findSquid(f, id) {
    for (const g of f.squidGroups) if (g.id === id) return g;
    return null;
  }

  function advanceGroup(state, g) {
    const f = state.fauna;
    if (!f.route.length) return;
    for (let tries = 0; tries < f.route.length; tries++) {
      g.routeIdx = (g.routeIdx + 1) % f.route.length;
      const pid = f.route[g.routeIdx];
      if (g.memory[pid] !== 'bad') { g.planetId = pid; break; }
    }
    g.nextAt = state.t + hours(CFG.ROUTE_YEARS);
  }

  function killWorld(f, w) {
    w.dead = true;
    w.snails = 0;
    w.bivalves = 0;
    for (const g of f.squidGroups) {
      if (g.planetId === w.planetId) g.memory[w.planetId] = 'bad';
    }
  }

  function grow(pop, K, growth, genYears, years) {
    if (!(pop > 0)) return 0;
    if (!(K > 0.01)) return Math.max(0, pop * (1 - Math.min(1, years / genYears)));
    const r = Math.log(growth) / genYears;
    const d = Math.min(0.5, r * years);
    return Math.max(0, Math.min(K * 1.5, pop * (1 + d * (1 - pop / K))));
  }

  // ---------- шаг времени ----------
  function tick(state, dtHours) {
    const f = state.fauna;
    if (!f || !f.seeded || !isFinite(dtHours) || dtHours <= 0) return;
    const years = dtHours / HOURS_PER_YEAR;

    // терраформинг/потеря океана: улитки и створчатые гибнут
    for (const key in f.worlds) {
      const w = f.worlds[key];
      if (w.dead) continue;
      const p = state.galaxy.planetById(w.planetId);
      if (!isOcean(p)) killWorld(f, w);
    }

    // медленное восстановление кормовой базы
    for (const key in f.worlds) {
      const w = f.worlds[key];
      if (w.dead) continue;
      const k = Math.min(1, CFG.REGROW_YEAR * years);
      w.snails += (w.baseSnails - w.snails) * k;
      w.bivalves += (w.baseBivalves - w.bivalves) * k;
    }

    // кальмары: едят, растут, мигрируют по памяти
    for (const g of f.squidGroups) {
      if (!g.alive || g.pop <= 0.5) { g.alive = false; continue; }
      const w = f.worlds[g.planetId];
      if (!w || w.dead) { g.memory[g.planetId] = 'bad'; advanceGroup(state, g); continue; }

      const food = w.snails + w.bivalves;
      if (food < 1) { g.memory[g.planetId] = 'bad'; advanceGroup(state, g); continue; }

      const eat = Math.min(food, g.pop * CFG.EAT_SQUID_YEAR * years);
      w.snails = Math.max(0, w.snails - eat * 0.5);
      w.bivalves = Math.max(0, w.bivalves - eat * 0.5);

      const K = CFG.SQUID_K * (w.snails + w.bivalves);
      g.pop = grow(g.pop, K, CFG.SQUID_GROWTH, CFG.SQUID_GEN_YEARS, years);

      if (state.t >= g.nextAt) advanceGroup(state, g);
    }

    // киты: идут за кальмарами, едят их
    for (const wg of f.whaleGroups) {
      if (!wg.alive || wg.pop <= 0.5) { wg.alive = false; continue; }
      const sg = findSquid(f, wg.following);
      const target = sg ? sg.planetId : null;

      if (target != null && state.t >= wg.nextAt) {
        wg.planetId = target;
        wg.nextAt = state.t + hours(CFG.WHALE_DELAY_YEARS);
      }

      const squidPop = sg ? sg.pop : 0;
      const K = CFG.WHALE_K * squidPop;
      wg.pop = grow(wg.pop, K, CFG.WHALE_GROWTH, CFG.WHALE_GEN_YEARS, years);

      if (sg && sg.pop > 0) {
        sg.pop = Math.max(0, sg.pop - wg.pop * CFG.EAT_WHALE_YEAR * years);
      }
    }
  }

  // ---------- запросы для UI и охоты ----------
  function at(state, planetId) {
    const f = state.fauna;
    if (!f || !f.worlds[planetId]) return null;
    const w = f.worlds[planetId];
    let squids = 0, whales = 0;
    for (const g of f.squidGroups) if (g.alive && g.planetId === planetId) squids += g.pop;
    for (const wg of f.whaleGroups) if (wg.alive && wg.planetId === planetId) whales += wg.pop;
    return { snails: w.snails, bivalves: w.bivalves, squids, whales, dead: w.dead };
  }

  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 1000) return (n / 1000).toFixed(1) + ' тыс.';
    return String(Math.round(n));
  }

  function describe(state, planetId) {
    const a = at(state, planetId);
    if (!a || a.dead) return '';
    const parts = [];
    if (a.snails >= 1) parts.push('улитки ' + fmt(a.snails));
    if (a.bivalves >= 1) parts.push('створчатые ' + fmt(a.bivalves));
    if (a.squids >= 1) parts.push('кальмары ' + fmt(a.squids));
    if (a.whales >= 1) parts.push('киты ' + fmt(a.whales));
    return parts.join(' · ');
  }

  function huntOptions(state, planetId) {
    const a = at(state, planetId);
    if (!a || a.dead) return [];
    const out = [];
    if (a.snails >= 5) out.push({ kind: 'snails', label: 'улитки', count: Math.round(a.snails) });
    if (a.bivalves >= 5) out.push({ kind: 'bivalves', label: 'створчатые', count: Math.round(a.bivalves) });
    if (a.squids >= 2) out.push({ kind: 'squids', label: 'кальмары', count: Math.round(a.squids) });
    if (a.whales >= 1) out.push({ kind: 'whales', label: 'киты', count: Math.round(a.whales) });
    return out;
  }

  function addRes(state, key, amount) {
    if (!(amount > 0)) return;
    if (!state.player.res) state.player.res = {};
    state.player.res[key] = (state.player.res[key] || 0) + amount;
  }

  // Охота: 10% популяции, без репутации; киты дают редкий минерал с шансом.
  function hunt(state, planetId, kind) {
    const f = state.fauna;
    const w = f && f.worlds[planetId];
    if (!w || w.dead) return { ok: false, why: 'Здесь нет фауны' };

    let take = 0;
    const loot = {};

    if (kind === 'snails') {
      take = Math.min(w.snails, Math.max(1, Math.round(w.snails * 0.1)));
      if (take < 1) return { ok: false, why: 'Улиток почти не осталось' };
      w.snails -= take;
      loot.food = Math.max(1, Math.round(take * 0.5));
      loot.stone = Math.max(1, Math.round(take * 0.2));
    } else if (kind === 'bivalves') {
      take = Math.min(w.bivalves, Math.max(1, Math.round(w.bivalves * 0.1)));
      if (take < 1) return { ok: false, why: 'Створчатых почти не осталось' };
      w.bivalves -= take;
      loot.food = Math.max(1, Math.round(take * 0.4));
      loot.stone = Math.max(1, Math.round(take * 0.4));
    } else if (kind === 'squids') {
      const g = f.squidGroups.find(x => x.alive && x.planetId === planetId);
      if (!g || g.pop < 2) return { ok: false, why: 'Кальмаров здесь нет' };
      take = Math.min(g.pop, Math.max(1, Math.round(g.pop * 0.1)));
      g.pop -= take;
      if (g.pop <= 0.5) g.alive = false;
      loot.food = Math.max(1, Math.round(take * 2));
      loot.chitin = Math.max(1, Math.round(take));
    } else if (kind === 'whales') {
      const wg = f.whaleGroups.find(x => x.alive && x.planetId === planetId);
      if (!wg || wg.pop < 1) return { ok: false, why: 'Китов здесь нет' };
      take = 1;
      wg.pop -= take;
      if (wg.pop <= 0.5) wg.alive = false;
      loot.food = 40;
      // Редкий минерал из желудка: примерно каждый второй кит.
      const h = GEN.hashStr(String(state.seed) + ':whale:' + planetId + ':' + take);
      if (h % 100 < 50) loot.whaleMineral = 1;
    } else {
      return { ok: false, why: 'Неизвестная добыча' };
    }

    for (const key in loot) addRes(state, key, loot[key]);
    return { ok: true, kind, take: Math.round(take), loot };
  }

  const API = {
    CFG, HOURS_PER_YEAR,
    seed, tick, at, describe, huntOptions, hunt,
    isOcean
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.FAUNA = API;
})(typeof self !== 'undefined' ? self : this);
