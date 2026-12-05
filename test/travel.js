/* Тесты движка полётов: маршруты, топливо, чёрные дыры, дрейф, обломки. */
const D = require('../js/data.js');
const GEN = require('../js/gen.js');
const GM = require('../js/game.js');
const TR = require('../js/travel.js');

let failed = 0;
function ok(cond, name) {
  if (cond) { console.log('OK  ' + name); }
  else { failed++; console.log('FAIL ' + name); }
}

function makeState(seed) {
  const s = GM.createGame(seed || 'travel-test');
  GM.startGame(s, { bots: 0 });
  const home = GM.planetOf(s, s.player.homePlanet);
  const col = s.colonies.get(home.id);
  col.buildings.spaceport = 1;
  col.buildings.shipyard = 1;
  s.player.res.jetFuel = 5000;
  s.player.res.food = 5000;
  s.player.res.water = 5000;
  return { s, home, col };
}

function findStarInHex(galaxy, hex, skipIdx) {
  const list = galaxy.hexStarsList(hex);
  for (const idx of list) {
    if (idx === skipIdx) continue;
    const star = galaxy.getStar(idx);
    if (star.planets.length || star.dwarfs.length) return star;
  }
  return null;
}

function secondBody(star, homeId) {
  return star.planets.find(p => p.id !== homeId) || star.dwarfs[0] || null;
}

function farStarHex(galaxy) {
  for (let i = galaxy.nHex - 1; i >= 0; i--) {
    if (galaxy.kind[i] === 0 && galaxy.hexStars[i]) return i;
  }
  return -1;
}

function anyTarget(s, home) {
  const star = s.galaxy.getStar(home.starIdx);
  const b = secondBody(star, home.id);
  if (b) return b;
  const hex = TR.hexOfStar(s.galaxy, home.starIdx);
  const nbs = GEN.neighbors(hex % s.galaxy.cols, (hex / s.galaxy.cols) | 0, s.galaxy.cols, s.galaxy.rows);
  for (const h of nbs) {
    const st = findStarInHex(s.galaxy, h, -1);
    if (!st) continue;
    if (st.planets.length) return st.planets[0];
    if (st.dwarfs.length) return st.dwarfs[0];
  }
  return null;
}

function findOrbitPair(galaxy) {
  for (let hex = 0; hex < galaxy.nHex; hex++) {
    for (const starIdx of galaxy.hexStarsList(hex)) {
      const st = galaxy.getStar(starIdx);
      const bodies = st.planets.concat(st.dwarfs);
      if (bodies.length >= 2) return { a: bodies[0], b: bodies[1] };
    }
  }
  return null;
}

function addFakeColony(s, planet) {
  const col = {
    planetId: planet.id, owner: 0, pop: 1000, happiness: 60,
    buildings: { habitat: 1, spaceport: 1, shipyard: 1 },
    queue: [], recipe: 'steel', founded: 1, massLeft: planet.massLeft
  };
  s.colonies.set(planet.id, col);
  s.owners.set(planet.id, 0);
  if (!s.byOwner.has(0)) s.byOwner.set(0, []);
  s.byOwner.get(0).push(col);
  return col;
}

// ---------- 1. Орбитальный полёт в одной системе ----------
{
  const s = GM.createGame('travel-orbit');
  s.player.res.jetFuel = 5000;
  s.player.res.food = 5000;
  s.player.res.water = 5000;
  const pair = findOrbitPair(s.galaxy);
  ok(!!pair, 'найдена звезда с двумя телами');
  if (pair) {
    addFakeColony(s, pair.a);
    const plan = TR.planRoute(s, {
      owner: 0, hull: 'scout', fromPlanetId: pair.a.id, toPlanetId: pair.b.id, mission: 'move'
    });
    ok(plan.ok, 'маршрут планета→планета построен');
    ok(plan.ok && plan.legs.some(l => l.scale === 'orbit'), 'в маршруте есть орбитальный участок');
    ok(plan.ok && !plan.legs.some(l => l.scale === 'galaxy'), 'без выхода на глобальную карту');
  }
}

// ---------- 2. Межгексовый маршрут и обход ЧД ----------
{
  const { s, home } = makeState('travel-hex');
  const homeHex = TR.hexOfStar(s.galaxy, home.starIdx);
  const nbs = GEN.neighbors(homeHex % s.galaxy.cols, (homeHex / s.galaxy.cols) | 0, s.galaxy.cols, s.galaxy.rows);
  let target = null;
  for (const h of nbs) {
    const st = findStarInHex(s.galaxy, h, home.starIdx);
    if (st && st.planets.length) { target = st.planets[0]; break; }
  }
  ok(!!target, 'есть цель в соседнем гексе');
  if (target) {
    const plan = TR.planRoute(s, {
      owner: 0, hull: 'colony', fromPlanetId: home.id, toPlanetId: target.id, mission: 'colonize'
    });
    ok(plan.ok, 'межгексовый маршрут построен');
    if (plan.ok) {
      const gl = plan.legs.filter(l => l.scale === 'galaxy');
      ok(gl.length > 0, 'есть межгексовые шаги');
      ok(gl.every(l => {
        const ring = s.galaxy.kind[l.hex] === 3 ? s.galaxy.bhRing[l.hex] : 3;
        return ring >= 3;
      }), 'маршрут не заходит в кольца 1–2 ЧД');
    }
  }
}

// ---------- 3. Запуск: порт и атмосферный корпус ----------
{
  const { s, home, col } = makeState('travel-launch');
  const star = s.galaxy.getStar(home.starIdx);
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для теста порта');
  if (target) {
    col.buildings.spaceport = 0;
    const bad = TR.launch(s, {
      owner: 0, hull: 'transport', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    ok(!bad.ok, 'транспорт без порта не взлетает');
    const good = TR.launch(s, {
      owner: 0, hull: 'scout', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    ok(good.ok, 'разведчик взлетает без порта');
    if (good.ok) ok(good.fleet.fuel > 0, 'у флота есть топливо');
  }
}

// ---------- 4. Время, топливо и прибытие ----------
{
  const { s, home, col } = makeState('travel-advance');
  col.buildings.spaceport = 1;
  const star = s.galaxy.getStar(home.starIdx);
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для теста времени');
  if (target) {
    const res = TR.launch(s, {
      owner: 0, hull: 'scout', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    ok(res.ok, 'флот запущен');
    if (res.ok) {
      const f = res.fleet;
      const fuel0 = f.fuel;
      for (let i = 0; i < 200 && !f.done && !f.dead; i++) TR.advance(s, 1);
      ok(f.done || f.dead, 'полёт завершился');
      ok(s.travelEvents.some(e => e.type === 'arrived'), 'событие прибытия есть');
      ok(f.fuel < fuel0, 'топливо израсходовано');
      ok(f.condition < 100 && f.condition > 0, 'прочность немного снизилась');
    }
  }
}

// ---------- 5. Дрейф и обломки ----------
{
  const { s, home, col } = makeState('travel-drift');
  col.buildings.spaceport = 1;
  const star = s.galaxy.getStar(home.starIdx);
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для теста дрейфа');
  if (target) {
    const res = TR.launch(s, {
      owner: 0, hull: 'scout', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    if (res.ok) {
      const f = res.fleet;
      f.fuel = 0;
      f.stranded = true;
      const c0 = f.condition;
      TR.advance(s, 1);
      ok(f.condition < c0, 'в дрейфе прочность падает');
      f.condition = 0.1;
      TR.advance(s, 1);
      ok(s.wrecks.length === 1, 'появились обломки');
      const w = s.wrecks[0];
      ok(w.salvageOnly === false, 'окно ремонта ещё открыто');
      const got = TR.salvage(s, w.id);
      ok(got.ok && got.steel > 0, 'обломки разобраны на ресурсы');
      ok(w.salvaged === true, 'обломки помечены разобранными');
    }
  }
}

// ---------- 6. Боты летают без порта и топлива ----------
{
  const { s, home } = makeState('travel-bots');
  const star = s.galaxy.getStar(home.starIdx);
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для теста ботов');
  if (target) {
    const res = TR.launch(s, {
      owner: 7, hull: 'colony', fromPlanetId: home.id, toPlanetId: target.id, mission: 'colonize'
    });
    ok(res.ok, 'абстрактный флот бота запущен');
    if (res.ok) {
      const f = res.fleet;
      ok(f.abstract === true, 'флот помечен абстрактным');
      const fuel0 = f.fuel;
      for (let i = 0; i < 300 && !f.done && !f.dead; i++) TR.advance(s, 1);
      ok(f.done || f.dead, 'флот бота завершил полёт');
      ok(f.fuel === fuel0, 'абстрактный флот не тратит топливо');
    }
  }
}

// ---------- 7. Сохранение и загрузка ----------
{
  const { s, home, col } = makeState('travel-save');
  col.buildings.spaceport = 1;
  const star = s.galaxy.getStar(home.starIdx);
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для теста сейва');
  if (target) {
    const res = TR.launch(s, {
      owner: 0, hull: 'scout', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    if (res.ok) {
      const save = JSON.parse(JSON.stringify(GM.serialize(s)));
      const s2 = GM.deserialize(save);
      ok(!!s2, 'сейв v3 загружается');
      ok(s2 && s2.fleets.length === 1, 'флот восстановлен из сейва');
      ok(s2 && s2.fleets[0].legs.length > 0, 'маршрут флота восстановлен');
    }
  }
}

// ---------- 8. Дальний маршрут: нужен запас топлива или дозаправка ----------
{
  const { s, home } = makeState('travel-long');
  const homeHex = TR.hexOfStar(s.galaxy, home.starIdx);
  let farHex = -1, bestD = 0;
  for (let i = 0; i < s.galaxy.nHex; i++) {
    if (s.galaxy.kind[i] !== 0 || !s.galaxy.hexStars[i]) continue;
    const d = TR.hexDistance(s.galaxy, homeHex, i);
    if (d > bestD) { bestD = d; farHex = i; }
  }
  let target = null;
  if (farHex >= 0) {
    const list = s.galaxy.hexStarsList(farHex);
    for (const idx of list) {
      const st = s.galaxy.getStar(idx);
      if (st.planets.length) { target = st.planets[0]; break; }
    }
  }
  ok(!!target, 'есть дальняя цель');
  if (target) {
    const plan = TR.planRoute(s, {
      owner: 0, hull: 'colony', fromPlanetId: home.id, toPlanetId: target.id, mission: 'colonize'
    });
    if (!plan.ok) {
      ok(/топлив|космопорт/i.test(plan.why), 'дальний маршрут требует топлива/порта');
    } else {
      ok(plan.legs.some(l => l.scale === 'refuel'), 'дальний маршрут содержит дозаправку');
    }
  }
}

// ---------- 9. Дозаправка на маршруте ----------
{
  const s = GM.createGame('travel-refuel');
  const hull = TR.HULLS.transport;
  const legs = [
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 0, canRefuel: true },
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 1 },
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 2 }
  ];
  const res = TR._insertRefuels(s, { owner: 0 }, legs, hull);
  ok(res.ok, 'дозаправка на маршруте построена');
  ok(legs.filter(l => l.scale === 'refuel').length === 1, 'вставлена одна дозаправка');

  const legs2 = [
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 0 },
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 1 },
    { scale: 'galaxy', dur: 1, fuel: 40, hex: 2 }
  ];
  const res2 = TR._insertRefuels(s, { owner: 0 }, legs2, hull);
  ok(!res2.ok && /топлив/i.test(res2.why), 'без порта дальний маршрут отклонён');
}

// ---------- 10. Чёрные дыры ----------
{
  const s = GM.createGame('travel-bh');
  let starIdx = -1, starHex = -1;
  for (let i = 0; i < s.galaxy.nHex; i++) {
    if (s.galaxy.kind[i] === 0 && s.galaxy.hexStars[i]) {
      starHex = i;
      starIdx = s.galaxy.hexStarsList(i)[0];
      break;
    }
  }
  ok(starIdx >= 0, 'есть звезда для цели');
  function findBH(ring) {
    for (let i = 0; i < s.galaxy.nHex; i++) {
      if (s.galaxy.kind[i] === 3 && s.galaxy.bhRing[i] === ring) return i;
    }
    return -1;
  }
  function shell(hex, fuel) {
    return {
      id: 900 + hex, owner: 0, hull: 'scout', mission: 'move',
      fromPlanetId: null, toPlanetId: null, toStarIdx: starIdx,
      toHex: starHex, originHex: null,
      legs: [{ scale: 'galaxy', dur: 1, fuel: 0, hex }], leg: 0, legT: 0,
      fuel, condition: 100, crew: 4, cargo: {},
      supplies: { food: 100, water: 100 }, starveT: 0,
      pushThrough: false, abstract: false, docked: false,
      stranded: false, done: false, dead: false,
      pos: { scale: 'galaxy', hex }
    };
  }

  const r2 = findBH(2);
  ok(r2 >= 0, 'есть гекс кольца 2');
  if (r2 >= 0) {
    s.travelEvents.length = 0;
    s.fleets = [shell(r2, 30)];
    TR.advance(s, 1);
    ok(s.travelEvents.some(e => e.type === 'escaped'), 'кольцо 2: флот вырвался');

    s.travelEvents.length = 0;
    s.fleets = [shell(r2, 1)];
    TR.advance(s, 1);
    ok(s.travelEvents.some(e => e.type === 'wreck'), 'кольцо 2 без топлива: гибель');
  }

  const r1 = findBH(1);
  ok(r1 >= 0, 'есть гекс кольца 1');
  if (r1 >= 0) {
    s.travelEvents.length = 0;
    s.fleets = [shell(r1, 30)];
    TR.advance(s, 1);
    ok(s.travelEvents.some(e => e.type === 'wreck'), 'кольцо 1: гибель');
  }
}

// ---------- 11. Интеграция с игрой ----------
{
  const s = GM.createGame('travel-game');
  GM.startGame(s, { bots: 50 });
  let botLaunches = 0;
  const orig = TR.launch;
  TR.launch = function (st, spec) {
    const r = orig(st, spec);
    if (r.ok && spec.owner > 0) botLaunches++;
    return r;
  };
  GM.advance(s, 600);
  TR.launch = orig;
  ok(botLaunches > 0, 'боты запускают флоты');
  ok(Array.isArray(s.fleets), 'флоты живут в состоянии игры');
}

{
  const { s, home, col } = makeState('travel-game-arrive');
  col.buildings.spaceport = 1;
  const target = anyTarget(s, home);
  ok(!!target, 'есть цель для прибытия');
  if (target) {
    const res = TR.launch(s, {
      owner: 0, hull: 'scout', fromPlanetId: home.id, toPlanetId: target.id, mission: 'move'
    });
    ok(res.ok, 'флот игрока запущен');
    GM.advance(s, 200);
    ok(s.fleets.length === 0, 'прибывший флот убран из списка');
    ok(s.log.some(l => l.text && l.text.indexOf('Флот прибыл') >= 0), 'прибытие попало в лог');
  }
}

// ---------- 12. Демо-флоты ----------
{
  const s = GM.createGame('travel-demo');
  const hex = 1000;
  const fleets = TR.spawnDemoFleets(s, hex, 3);
  ok(fleets.length === 3, 'создано три демо-флота');
  ok(fleets.every(f => f.pos.scale === 'local' && f.pos.hex === hex), 'демо-флоты в мини-сетке гекса');
  TR.advance(s, 2);
  ok(fleets.every(f => !f.done && !f.dead), 'демо-флоты двигаются по кругу и не исчезают');
  const again = TR.spawnDemoFleets(s, hex, 2);
  ok(s.fleets.filter(f => f.mission === 'demo').length === 2, 'повторный запуск заменяет демо-флоты');
  ok(again.length === 2, 'можно создать меньше демо-флотов');
}

console.log(failed ? '\nПровалено: ' + failed : '\nВсе тесты полётов пройдены');
process.exit(failed ? 1 : 0);
