/* Проверка модели племени: планета, поселения, работы, стройка, исследования,
   разведка недр, медь, голод и сохранение/загрузка.
   Запуск: node test/tribe.js */
const assert = require('node:assert/strict');
const T = require('../js/tribe.js');

function own(s) { return T.settlement(s, 1); }

function setJobs(s, j) {
  const st = own(s);
  st.jobs = Object.assign({}, j);
  T.normalizeJobs(s, st);
}

function runUntil(s, cond, maxHours, label) {
  let guard = 0;
  while (!cond() && guard++ < maxHours) T.tick(s, 1);
  assert.ok(cond(), 'не дождались: ' + label + ' (день ' + s.day + ')');
}

// 1. Старт: планета и два поселения
const s = T.create('test-tribe');
assert.equal(T.settlements(s).length, 2, 'на планете два поселения');
assert.equal(own(s).owner, 0, 'первое поселение игрока');
assert.equal(own(s).pop, 8, 'стартовое население');
assert.equal(T.housingOf(own(s)), 8, 'стартовое жильё');

// 2. Ползунки не превышают население
T.setJob(s, 1, 'food', 99);
let total = 0;
for (const j of T.JOBS) total += own(s).jobs[j.key] || 0;
assert.ok(total <= own(s).pop, 'работы не больше населения');

// 3. Сутки без отрицательных ресурсов
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, tanner: 1, explore: 1 });
T.tick(s, 24);
for (const k in own(s).res) assert.ok(own(s).res[k] >= -1e-6, 'ресурс ушёл в минус: ' + k);
assert.ok(own(s).res.food > 0, 'еда закончилась за сутки');
assert.ok(own(s).res.water > 0, 'вода закончилась за сутки');

// 4. Исследование инструментов (общее для планеты)
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'stoneTools').ok, 'старт исследования инструментов');
runUntil(s, () => !!s.done.stoneTools, 40, 'каменные инструменты');

// 5. Лук и копьё + оружие
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'bowSpear').ok, 'старт исследования лука');
runUntil(s, () => !!s.done.bowSpear, 40, 'лук и копьё');

own(s).masterMode = 'weapons';
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, master: 1, explore: 1 });
runUntil(s, () => own(s).res.weapons >= 4, 30, 'оружие для охотников');
assert.ok(T.jobCap(own(s), 'hunt') >= 1, 'охотников можно вооружить');

// 6. Охота даёт кожу
setJobs(s, { food: 3, water: 1, hunt: 1, wood: 1, stone: 1, explore: 1 });
runUntil(s, () => own(s).res.hide >= 5, 30, 'кожа с охоты');

// 7. Разведка недр находит медь
runUntil(s, () => !!s.flags.copper, 60, 'медь в недрах');
assert.ok(T.ideaVisible(s, 'copperSmelt'), 'идея плавки меди видна');

// 8. Плавка меди, шахта, плавильня, освоение
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'copperSmelt').ok, 'старт плавки меди');
runUntil(s, () => !!s.done.copperSmelt, 40, 'плавка меди');

// добыча руды из месторождения
assert.ok(T.canBuild(s, 1, 'mine').ok, 'шахту можно строить');
assert.ok(T.startBuild(s, 1, 'mine').ok, 'стройка шахты началась');
T.setBuildWorkers(s, 1, 2);
runUntil(s, () => !own(s).build, 60, 'шахта построена');

const depBefore = s.deposits.copper.amount;
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, mine: 2 });
runUntil(s, () => own(s).res.ore >= 6, 60, 'добыча руды');
assert.ok(s.flags.mined, 'руда добыта');
assert.ok(s.deposits.copper.amount < depBefore, 'месторождение уменьшилось');

assert.ok(T.canBuild(s, 1, 'smelter').ok, 'плавильню можно строить');
assert.ok(T.startBuild(s, 1, 'smelter').ok, 'стройка плавильни началась');
T.setBuildWorkers(s, 1, 3);
runUntil(s, () => !own(s).build, 60, 'плавильня построена');

setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, mine: 1, smelter: 1 });
runUntil(s, () => own(s).smelt.mastery >= 1, 60, 'освоение плавки');
runUntil(s, () => own(s).res.copper >= 1, 30, 'первая медь');
assert.ok(own(s).res.scrap > 0, 'во время освоения шёл брак');
assert.ok(s.day <= 5, 'медь освоена не позже 5-го дня (день ' + s.day + ')');

// 9. Стройка ускоряется людьми, но с убывающей отдачей
const h1 = T.buildHours('dwelling', 1);
const h2 = T.buildHours('dwelling', 2);
const h3 = T.buildHours('dwelling', 3);
const h4 = T.buildHours('dwelling', 4);
assert.ok(h2 < h1 && h4 < h2, 'больше людей — быстрее');
assert.ok(h1 - h2 > h2 - h3 && h2 - h3 > h3 - h4, 'отдача убывающая');
assert.ok(Math.abs(h2 - h1 / 2) < 0.01, 'двое работают вдвое быстрее');

// 10. Перенаселение и новый дом
const before = T.housingOf(own(s));
assert.ok(T.startBuild(s, 1, 'dwelling').ok, 'можно строить жилище');
T.setBuildWorkers(s, 1, 2);
runUntil(s, () => !own(s).build, 40, 'жилище построено');
assert.ok(T.housingOf(own(s)) > before, 'жильё выросло');

// 11. Лимиты ресурсов жёсткие
assert.ok(T.resCap(own(s), 'food') <= 60 * (1 + 0.5 * (own(s).buildings.warehouse || 0)) + 1e-9,
  'лимит еды не раздувается');
T.tick(s, 24 * 3);
assert.ok(own(s).res.food <= T.resCap(own(s), 'food') + 1e-6, 'еда не выше лимита');

// 12. Голод убивает быстро
const hungry = T.create('starve');
const hst = T.settlement(hungry, 1);
hst.res.food = 0;
hst.res.water = 0;
for (const j of T.JOBS) hst.jobs[j.key] = 0;
const popBefore = hst.pop;
T.tick(hungry, 24);
assert.ok(hst.pop < popBefore, 'за сутки голода население сократилось');

// 13. ИИ соседнего поселения живёт и развивается
const ai = T.create('ai-test');
T.tick(ai, 24 * 4);
const nb = T.settlement(ai, 2);
let nj = 0;
for (const j of T.JOBS) nj += nb.jobs[j.key] || 0;
assert.ok(nb.pop > 0, 'сосед жив');
assert.ok(nj > 0, 'ИИ распределяет работы');
assert.ok(nb.res.food > 0, 'ИИ не морит голодом');
assert.ok((nb.buildings.dwelling || 0) >= 3, 'ИИ построил новое жильё (жилищ: ' + (nb.buildings.dwelling || 0) + ')');
assert.ok(T.settlement(ai, 1).res.food > 0, 'ваше племя не пострадало от ИИ');

// 14. Работы требуют постройки: кожевник — кожевню, мастер — мастерскую
const need = T.create('job-req');
const nst = T.settlement(need, 1);
nst.buildings.tanner = 0;
nst.buildings.workshop = 0;
assert.equal(T.jobCap(nst, 'tanner'), 0, 'без кожевни кожевник не нужен');
assert.equal(T.jobCap(nst, 'master'), 0, 'без мастерской мастер не работает');
T.setJob(need, 1, 'tanner', 1);
assert.equal(nst.jobs.tanner, 0, 'кожевника нельзя назначить без кожевни');

// 15. Стройка и работы не занимают одного человека дважды
const book = T.create('build-book');
const bst = T.settlement(book, 1);
for (const j of T.JOBS) bst.jobs[j.key] = 0;
bst.jobs.food = 7;
assert.ok(T.startBuild(book, 1, 'warehouse').ok, 'стройка склада началась');
T.setBuildWorkers(book, 1, 1);
assert.equal(bst.build.workers, 1, 'на стройке один человек');
T.setJob(book, 1, 'food', 8);
let booked = bst.build.workers;
for (const j of T.JOBS) booked += bst.jobs[j.key] || 0;
assert.ok(booked <= bst.pop, 'люди не задвоены: занято ' + booked + ' из ' + bst.pop);
assert.equal(bst.jobs.food, 7, 'свободный человек остаётся на стройке');

// 16. Загрузка нормализует перегруженные работы
const over = T.serialize(T.create('over-jobs'));
over.planet.settlements[0].jobs.food = 99;
const overS = T.deserialize(over);
let overTotal = 0;
for (const j of T.JOBS) overTotal += T.settlement(overS, 1).jobs[j.key] || 0;
assert.ok(overTotal <= T.settlement(overS, 1).pop, 'после загрузки работы не больше населения');

// 17. Сохранение и загрузка
const raw = JSON.parse(JSON.stringify(T.serialize(s)));
const s2 = T.deserialize(raw);
assert.ok(s2, 'состояние загрузилось');
assert.equal(T.settlements(s2).length, 2, 'поселения после загрузки');
assert.equal(T.settlement(s2, 1).pop, own(s).pop, 'население после загрузки');
assert.equal(s2.done.copperSmelt, true, 'технологии после загрузки');
assert.ok(Math.abs(s2.t - s.t) < 1e-9, 'время после загрузки');
assert.equal(s2.chronicle.length, s.chronicle.length, 'хроника после загрузки');

console.log('OK: племя — планета, поселения, ИИ соседа, шахта и руда, работа, стройка, исследования, медь, голод, сохранение');
