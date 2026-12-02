/* Симуляция «игрок играет по простым правилам»: проверяем, реально ли
   выйти в космос на 8-й день и основать колонию на 11-й. */
const D = require('../js/data.js');
const GM = require('../js/game.js');

const seed = process.argv[2] || 'test-seed';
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
function tryTech() {
  for (const key of techOrder) {
    if (state.player.techs[key]) continue;
    const t = D.TECHS.find(x => x.key === key);
    if (state.player.research >= t.cost) {
      GM.buyTech(state, key);
      console.log('  день ' + state.day.toFixed(1) + ': изучено «' + t.name + '»');
      return true;
    }
    return false;
  }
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
            if (!state.owners.has(p.id) && p.hab >= 0.45) return p;
          }
        }
      }
    }
    frontier = next;
  }
  return null;
}

function windowNeighbors(hex) {
  const g = state.galaxy;
  const nx = require('../js/gen.js').neighbors(hex % g.cols, (hex / g.cols) | 0, g.cols, g.rows);
  return nx;
}

const events = [];
for (let hour = 1; hour <= 24 * 14; hour++) {
  GM.advance(state, 1);
  tryTech();
  tryBuild();
  if (GM.hasTech(state, 'colony') && Math.random() < 0.25) {
    const p = freePlanetNear();
    if (p) {
      const r = GM.colonize(state, p);
      if (r.ok) {
        console.log('  день ' + state.day.toFixed(1) + ': экспедиция к ' + p.name + ', ' + r.hours.toFixed(1) + ' ч');
        events.push(['colony', state.day]);
      }
    }
  }
}

const st = GM.playerStats(state);
const res = state.player.res;
console.log('\nИтог через 14 дней:');
console.log('  очки', st.score, '| колоний', st.cols, '| население', Math.round(st.pop));
console.log('  исследования', Math.round(state.player.research), '| деньги', Math.round(res.money));
console.log('  постройки:', GM.playerColonies(state).map(c => JSON.stringify(c.buildings)).join('; '));
console.log('  советы:', state.advice.length);
state.advice.slice(0, 3).forEach(a => console.log('   -', a.text));
