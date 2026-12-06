/* Симуляция «игрок играет по простым правилам»: проверяем, что за две недели
   экономика не ломается, исследования идут, колонии основываются.
   Поведение детерминировано: Math.random заменён на seeded-PRNG,
   поэтому один и тот же запуск даёт один и тот же результат. */
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const GEN = require('../js/gen.js');
const GM = require('../js/game.js');

const seed = process.argv[2] || 'sim-seed';

// --- детерминированный ГПСЧ вместо Math.random ---
let rs = GEN.hashStr(seed) >>> 0;
function rand() {
  rs = (rs + 0x6D2B79F5) >>> 0;
  let t = rs;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
Math.random = rand;

const warnings = [];
function warn(msg) { warnings.push(msg); console.log('  ! ' + msg); }

const state = GM.createGame(seed);
GM.startGame(state, { bots: 100 });

function playerColony() { return GM.playerColonies(state)[0]; }
function net() { return GM.netRates(state); }

function tryBuild() {
  const col = playerColony();
  if (!col || col.queue.length) return;
  const b = col.buildings;
  const n = net();
  const housing = GM.housingOf(col);
  const wants = [];

  if (col.pop > housing * 0.85) wants.push('habitat');
  if ((n.electricity || 0) < 6 && (b.power || 0) < 6) wants.push('power');
  if ((n.food || 0) < 8 && (b.farm || 0) < 5) wants.push('farm');
  if ((n.water || 0) < 6 && (b.well || 0) < 5) wants.push('well');
  if ((b.mine || 0) < 3) wants.push('mine');
  if ((b.lab || 0) < 4) wants.push('lab');
  if ((b.factory || 0) < 2) wants.push('factory');
  if ((b.sawmill || 0) < 1) wants.push('sawmill');
  if ((b.warehouse || 0) < 2) wants.push('warehouse');
  if (GM.hasTech(state, 'orbital') && (b.spaceport || 0) < 1) wants.push('spaceport');
  if ((b.mine || 0) < 6) wants.push('mine');
  if ((b.lab || 0) < 7) wants.push('lab');

  for (const want of wants) {
    const r = GM.build(state, col, want);
    if (r.ok) return true;
  }
  return false;
}

const techOrder = ['writing', 'trade', 'metallurgy', 'electricity', 'orbital', 'colony'];
const techDay = {};

function tryTech() {
  for (const key of techOrder) {
    if (state.player.techs[key]) continue;
    const t = D.TECHS.find(x => x.key === key);
    if (state.player.research >= t.cost) {
      GM.buyTech(state, key);
      techDay[key] = state.day;
      console.log('  день ' + state.day.toFixed(1) + ': изучено «' + t.name + '»');
      return true;
    }
    return false;
  }
}

function windowNeighbors(hex) {
  const g = state.galaxy;
  return GEN.neighbors(hex % g.cols, (hex / g.cols) | 0, g.cols, g.rows);
}

function freePlanetNear() {
  const home = GM.planetOf(state, playerColony().planetId);
  const galaxy = state.galaxy;
  const hex = GM.starHexIndex(galaxy, home.starIdx);
  const seen = new Set([hex]);
  let frontier = [hex];
  for (let depth = 0; depth < 4; depth++) {
    const next = [];
    for (const h of frontier) {
      for (const nb of windowNeighbors(h)) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        next.push(nb);
        for (const si of galaxy.hexStarsList(nb)) {
          const star = galaxy.getStar(si);
          for (const p of star.planets) {
            if (!state.owners.has(p.id) && GM.habitableForRace(state.player.race, p)) return p;
          }
        }
      }
    }
    frontier = next;
  }
  return null;
}

let expeditions = 0;
let noTarget = 0;
const refuse = {};
const HOURS = 24 * 14;
for (let hour = 1; hour <= HOURS; hour++) {
  GM.advance(state, 1);
  tryTech();
  tryBuild();
  if (GM.hasTech(state, 'colony') && Math.random() < 0.25) {
    const p = freePlanetNear();
    if (!p) {
      noTarget++;
    } else {
      const r = GM.colonize(state, p);
      if (r.ok) {
        expeditions++;
        console.log('  день ' + state.day.toFixed(1) + ': экспедиция к ' + p.name + ', ' + r.hours.toFixed(1) + ' ч');
      } else {
        refuse[r.why] = (refuse[r.why] || 0) + 1;
      }
    }
  }
}

// ---------- итоги и проверки ----------
const st = GM.playerStats(state);
const res = state.player.res;

console.log('\nИтог через 14 дней:');
console.log('  очки', st.score, '| колоний', st.cols, '| население', Math.round(st.pop));
console.log('  исследования', Math.round(state.player.research), '| деньги', Math.round(res.money));
console.log('  постройки:', GM.playerColonies(state).map(c => JSON.stringify(c.buildings)).join('; '));
console.log('  экспедиций:', expeditions, '| советы:', state.advice.length);
state.advice.slice(0, 3).forEach(a => console.log('   -', a.text));

assert.equal(state.t, HOURS, 'симуляция прошла не то число часов');
for (const [key, val] of Object.entries(res)) {
  assert.ok(Number.isFinite(val), `ресурс ${key} стал нечислом`);
  assert.ok(val >= 0, `ресурс ${key} ушёл в минус: ${val}`);
}
for (const col of state.colonies.values()) {
  assert.ok(Number.isFinite(col.pop), `население колонии ${col.planetId} стало нечислом`);
  assert.ok(col.pop >= 0, `население колонии ${col.planetId} ушло в минус`);
}
assert.ok(st.pop > 0, 'население игрока обнулилось');
assert.ok(st.cols >= 1, 'у игрока не осталось колоний');
assert.ok(state.player.research > 0, 'исследования не идут');
assert.ok(GM.hasTech(state, 'orbital'), 'за 14 дней не изучены орбитальные полёты');

// цели баланса из шапки файла и README — пока предупреждения, а не падение
if (!techDay.orbital || techDay.orbital > 8) warn('цель «космос к 8-му дню» не достигнута');
if (!techDay.colony || techDay.colony > 13) warn('цель «колонизация к 12–13-му дню» не достигнута');
if (techDay.colony && expeditions === 0) {
  const top = Object.entries(refuse).sort((a, b) => b[1] - a[1])[0];
  warn('колонизация изучена, но ни одной экспедиции не отправлено'
    + ' (без цели: ' + noTarget + ', отказов: ' + (top ? top[1] + ' — «' + top[0] + '»' : 0) + ')');
}

// подозрительный совет: игрок давно не «племя»
const home = GM.playerColonies(state)[0];
if (home && home.buildings.lab && state.advice.some(a => /Племя только начинает/.test(a.text))) {
  warn('советник пишет «Племя только начинает», хотя у игрока уже есть лаборатории');
}

console.log('\nOK: симуляция завершена, состояние цело');
