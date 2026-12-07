/* Дымовой тест анимации: рисуем кадры на заглушке canvas и проверяем,
   что все сцены отрабатывают без ошибок и анимация сама завершается. */
const assert = require('node:assert/strict');
const path = require('path');

const calls = { arc: 0, fill: 0, fillText: 0, gradient: 0 };

const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get(t, k) {
    if (k === 'createRadialGradient' || k === 'createLinearGradient') {
      return () => { calls.gradient++; return gradient; };
    }
    if (k === 'measureText') return () => ({ width: 40 });
    if (typeof k === 'string' && k in t) return t[k];
    return (...args) => {
      if (k === 'arc') calls.arc++;
      if (k === 'fill') calls.fill++;
      if (k === 'fillText') calls.fillText++;
    };
  },
  set(t, k, v) { t[k] = v; return true; }
});

const canvas = {
  clientWidth: 640,
  clientHeight: 480,
  width: 0,
  height: 0,
  style: {},
  classList: { add() {}, remove() {} },
  addEventListener() {},
  removeEventListener() {},
  getContext() { return ctx; }
};

let rafQueue = [];
let now = 0;

global.window = {
  devicePixelRatio: 1,
  innerWidth: 640,
  innerHeight: 480,
  addEventListener() {},
  removeEventListener() {}
};
global.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
global.cancelAnimationFrame = () => { rafQueue = []; };

const ORIGIN = require('../js/origin-anim.js');
const BIO = require('../js/biosphere.js');

const planet = {
  id: 42, typeKey: 'continental', temperature: 18, atmo: 1,
  deposits: { water: 1, iron: 1 }, moons: []
};
const bio = BIO.forHome(planet, 'anim-smoke');

let done = false;
ORIGIN.play(canvas, planet, bio, () => { done = true; });

// прокручиваем 12 секунд кадров по 100 мс
for (let step = 0; step < 120 && !done; step++) {
  now += 100;
  const q = rafQueue;
  rafQueue = [];
  for (const cb of q) cb(now);
  if (!q.length) break;          // анимация сама остановила кадры
}

// завершение приходит через setTimeout(420)
(async () => {
  await new Promise(r => setTimeout(r, 700));
  assert.ok(done, 'анимация не завершилась за 12 секунд');
  assert.ok(calls.arc > 100, 'почти ничего не нарисовано (arc=' + calls.arc + ')');
  assert.ok(calls.fillText >= 5, 'нет подписей сцен (fillText=' + calls.fillText + ')');
  console.log('OK: анимация отрисована, подписи есть, завершается сама');
})();
