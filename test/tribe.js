/* Проверка модели племени: население, работы, стройка, исследования,
   разведка недр, медь и сохранение/загрузка.
   Запуск: node test/tribe.js */
const assert = require('node:assert/strict');
const T = require('../js/tribe.js');

function setJobs(s, j) {
  s.jobs = Object.assign({}, j);
  T.normalizeJobs(s);
}

function runUntil(s, cond, maxHours, label) {
  let guard = 0;
  while (!cond() && guard++ < maxHours) T.tick(s, 1);
  assert.ok(cond(), 'не дождались: ' + label + ' (день ' + s.day + ')');
}

// 1. Старт
const s = T.create('test-tribe');
assert.equal(s.pop, 8, 'стартовое население');
assert.equal(T.housingOf(s), 8, 'стартовое жильё');

// 2. Ползунки не превышают население
T.setJob(s, 'food', 99);
let total = 0;
for (const j of T.JOBS) total += s.jobs[j.key] || 0;
assert.ok(total <= s.pop, 'работы не больше населения');

// 3. Сутки без отрицательных ресурсов
setJobs(s, { food: 3, wood: 1, stone: 1, tanner: 1, explore: 2 });
T.tick(s, 24);
for (const k in s.res) assert.ok(s.res[k] >= -1e-6, 'ресурс ушёл в минус: ' + k);
assert.ok(s.res.food > 0, 'еда закончилась за сутки');

// 4. Исследование инструментов
setJobs(s, { food: 3, wood: 1, stone: 1, explore: 2, research: 1 });
assert.ok(T.startResearch(s, 'stoneTools').ok, 'старт исследования инструментов');
runUntil(s, () => !!s.done.stoneTools, 40, 'каменные инструменты');

// 5. Лук и копьё + оружие
setJobs(s, { food: 3, wood: 1, stone: 1, explore: 2, research: 1 });
assert.ok(T.startResearch(s, 'bowSpear').ok, 'старт исследования лука');
runUntil(s, () => !!s.done.bowSpear, 40, 'лук и копьё');

s.masterMode = 'weapons';
setJobs(s, { food: 3, wood: 1, stone: 1, master: 1, explore: 2 });
runUntil(s, () => s.res.weapons >= 4, 30, 'оружие для охотников');
assert.ok(T.jobCap(s, 'hunt') >= 1, 'охотников можно вооружить');

// 6. Охота даёт кожу
setJobs(s, { food: 3, hunt: 1, wood: 1, stone: 1, explore: 2 });
runUntil(s, () => s.res.hide >= 5, 30, 'кожа с охоты');

// 7. Разведка недр находит медь
runUntil(s, () => !!s.flags.copper, 60, 'медь в недрах');
assert.ok(T.ideaVisible(s, 'copperSmelt'), 'идея плавки меди видна');

// 8. Плавка меди, плавильня, освоение
setJobs(s, { food: 3, wood: 1, stone: 1, explore: 2, research: 1 });
assert.ok(T.startResearch(s, 'copperSmelt').ok, 'старт плавки меди');
runUntil(s, () => !!s.done.copperSmelt, 40, 'плавка меди');

assert.ok(T.canBuild(s, 'smelter').ok, 'плавильню можно строить');
assert.ok(T.startBuild(s, 'smelter').ok, 'стройка плавильни началась');
T.setBuildWorkers(s, 3);
runUntil(s, () => !s.build, 60, 'плавильня построена');

setJobs(s, { food: 3, wood: 1, stone: 1, smelter: 1, explore: 1 });
runUntil(s, () => s.smelt.mastery >= 1, 60, 'освоение плавки');
runUntil(s, () => s.res.copper >= 1, 30, 'первая медь');
assert.ok(s.res.scrap > 0, 'во время освоения шёл брак');
assert.ok(s.smelt.mastery >= 1, 'мастерство плавки');
assert.ok(s.day <= 4, 'медь освоена не позже 4-го дня (день ' + s.day + ')');

// 9. Стройка ускоряется людьми, но с убывающей отдачей
const h1 = T.buildHours(s, 'dwelling', 1);
const h2 = T.buildHours(s, 'dwelling', 2);
const h3 = T.buildHours(s, 'dwelling', 3);
const h4 = T.buildHours(s, 'dwelling', 4);
assert.ok(h2 < h1 && h4 < h2, 'больше людей — быстрее');
assert.ok(h1 - h2 > h2 - h3 && h2 - h3 > h3 - h4, 'отдача убывающая');
assert.ok(Math.abs(h2 - h1 / 2) < 0.01, 'двое работают вдвое быстрее');

// 10. Перенаселение и новый дом
const before = T.housingOf(s);
assert.ok(T.startBuild(s, 'dwelling').ok, 'можно строить жилище');
T.setBuildWorkers(s, 2);
runUntil(s, () => !s.build, 40, 'жилище построено');
assert.ok(T.housingOf(s) > before, 'жильё выросло');

// 11. Сохранение и загрузка
const raw = JSON.parse(JSON.stringify(T.serialize(s)));
const s2 = T.deserialize(raw);
assert.equal(s2.pop, s.pop, 'население после загрузки');
assert.equal(s2.done.copperSmelt, true, 'технологии после загрузки');
assert.ok(Math.abs(s2.t - s.t) < 1e-9, 'время после загрузки');
assert.equal(s2.chronicle.length, s.chronicle.length, 'хроника после загрузки');

console.log('OK: племя — население, работы, стройка, исследования, медь, сохранение');
