/* Проверка генерации и экономики без браузера. */
const D = require('../js/data.js');
const GEN = require('../js/gen.js');
const GM = require('../js/game.js');

const seed = process.argv[2] || 'test-seed';
const t0 = Date.now();
const g = GEN.generate(seed);
console.log('генерация:', Date.now() - t0, 'мс');

let stars = 0, planets = 0, dwarfs = 0;
for (let i = 0; i < g.totalStars; i++) {
  stars++;
  planets += g.planetsPerStar[i];
  dwarfs += g.dwarfsPerStar[i];
}
console.log('гексов:', g.nHex, 'звёздных:', g.starHexes, 'звёзд:', stars);
console.log('планет:', planets, 'карликов:', dwarfs);

// чёрные дыры
const bh = {};
for (let i = 0; i < g.nHex; i++) if (g.kind[i] === 3) bh[g.bhIndex[i] + ':' + g.bhRing[i]] = (bh[g.bhIndex[i] + ':' + g.bhRing[i]] || 0) + 1;
const cores = Object.keys(bh).filter(k => k.endsWith(':0')).length;
console.log('чёрных дыр:', cores, 'гексов в зонах:', Object.values(bh).reduce((a, b) => a + b, 0));

// игра
const state = GM.createGame(seed);
GM.startGame(state, { bots: 100 });
console.log('колоний на старте:', state.colonies.size, '(игрок + 100 ботов)');

for (let d = 0; d < 4; d++) {
  GM.advance(state, 24);
  const st = GM.playerStats(state);
  const res = state.player.res;
  console.log('день', state.day,
    '| очки', st.score,
    '| колоний', st.cols,
    '| населения', Math.round(st.pop),
    '| еда', Math.round(res.food),
    '| вода', Math.round(res.water),
    '| энергия', Math.round(res.electricity),
    '| сталь', Math.round(res.steel),
    '| деньги', Math.round(res.money));
}

const st = GM.playerStats(state);
console.log('итог: колоний', st.cols, 'население', Math.round(st.pop), 'очки', st.score);
console.log('советы:', state.advice.length, 'записей');
state.advice.slice(0, 5).forEach(a => console.log('  -', a.text));
