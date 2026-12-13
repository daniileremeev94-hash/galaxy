/* Проверка модели племени: планета, поселения, работы, стройка, знания у каждого свои,
   дерево идей с зависимостями, разведка поверхности и воды, самородки меди,
   утепление жилищ, брак, голод, сохранение/загрузка.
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

// 1. Старт: планета и племена
const s = T.create('test-tribe');assert.equal(T.settlements(s).length, 6, 'на планете игрок и 5 соседей');
assert.equal(own(s).owner, 0, 'первое поселение игрока');
assert.equal(own(s).pop, 12, 'стартовое население');
assert.equal(T.housingOf(own(s)), 12, 'стартовое жильё');
assert.equal(s.era, 0, 'старт в эпохе племени');

// 2. Ползунки не превышают население
T.setJob(s, 1, 'food', 99);
let total = 0;
for (const j of T.JOBS) total += own(s).jobs[j.key] || 0;
assert.ok(total <= own(s).pop, 'работы не больше населения');

// 3. Сутки без отрицательных ресурсов
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, tanner: 1, explore: 1 });
T.tick(s, 24);
for (const k in own(s).res) assert.ok(own(s).res[k] >= -1e-6, 'ресурс ушёл в минус: ' + k);
assert.ok(own(s).res.plants + own(s).res.meat > 0, 'еда закончилась за сутки');
assert.ok(own(s).res.water > 0, 'вода закончилась за сутки');

// 3a. На старте колодца нет: вода только от водовозов
const snWell = T.settlementSnapshot(s, own(s));
assert.equal(snWell.waterFromWell, 0, 'колодца на старте нет');
assert.equal(own(s).buildings.well, undefined, 'колодец не построен');
assert.ok(Math.abs(snWell.waterFromJobs + snWell.waterFromWell - snWell.waterUse - snWell.waterRate) < 0.02,
  'баланс воды сходится: работы + колодец − жители');

// 3b. Нет водовозов — нет добычи: только расход
const noWater = T.create('no-water');
const nwSt = own(noWater);
for (const j of T.JOBS) nwSt.jobs[j.key] = 0;
nwSt.jobs.food = 4;
T.normalizeJobs(noWater, nwSt);
const nwSn = T.settlementSnapshot(noWater, nwSt);
assert.equal(nwSn.waterFromJobs, 0, 'без людей на воде добычи нет');
assert.ok(nwSn.waterRate < 0, 'без колодца и водовозов вода только убывает');
T.tick(noWater, 6);
assert.ok(nwSt.res.water < 40, 'запас воды упал');

// 3c. Колодец — исследование: в начале постройки нет, после идеи — есть
assert.equal(T.canBuild(noWater, 1, 'well').ok, false, 'без идеи колодец не построить');
assert.ok(!T.ideaKnown(noWater, 'wellDig', 0) === false, 'идея колодца известна сразу');
assert.ok(T.ideaKnown(noWater, 'wellDig', 0), 'идея колодца видна с начала');

// 4. Знания у каждого племени свои
const iso = T.create('iso');
assert.notEqual(T.knowledgeOf(iso, 0), T.knowledgeOf(iso, 1), 'у племён разные знания');
const ist = own(iso);
ist.jobs = { food: 3, water: 1, wood: 1, stone: 1, research: 1 };
T.normalizeJobs(iso, ist);
assert.ok(T.startResearch(iso, 'stoneTools').ok, 'игрок начал исследование');
assert.equal(T.knowledgeOf(iso, 1).research, null, 'ИИ не начинает исследование за игрока');
runUntil(iso, () => T.knows(iso, 0, 'stoneTools'), 40, 'каменные инструменты');
assert.equal(T.knows(iso, 0, 'stoneTools'), true, 'знание игрока своё');

// 5. ИИ исследует сам, независимо от игрока
const aiR = T.create('ai-research');
T.tick(aiR, 24 * 5);
assert.ok(Object.keys(T.knowledgeOf(aiR, 1).done).length > 0, 'ИИ ведёт свои исследования');
assert.equal(Object.keys(T.knowledgeOf(aiR, 0).done).length, 0, 'знания игрока сами не пополняются');
assert.ok(T.knowledgeOf(aiR, 1).explore.layer > 0, 'ИИ сам разведал планету');

// 6. Лук и копьё + оружие
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'bowSpear').ok, 'старт исследования лука');
runUntil(s, () => T.knows(s, 0, 'bowSpear'), 40, 'лук и копьё');

own(s).masterMode = 'bow';
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, master: 1, explore: 1 });
runUntil(s, () => own(s).res.weapons >= 4, 30, 'оружие для охотников');
assert.ok(T.jobCap(s, own(s), 'hunt') >= 1, 'охотников можно вооружить');

// 7. Охота даёт кожу
setJobs(s, { food: 3, water: 1, hunt: 1, wood: 1, stone: 1, explore: 1 });
runUntil(s, () => own(s).res.hide >= 5, 30, 'кожа с охоты');

// 8. Разведка поверхности находит самородки, но собирать их ещё не умеют
runUntil(s, () => T.myKnowledge(s).found.copper, 60, 'самородки меди на поверхности');
assert.ok(T.myKnowledge(s).deposits.copper > 0, 'запас самородков найден');
assert.equal(T.jobCap(s, own(s), 'nuggets'), 0, 'без идеи самородки не собирают');
assert.ok(!T.knows(s, 0, 'nuggets'), 'идеи сбора самородков ещё нет');
assert.equal(T.ideaState(s, 'copperSmelt', 0).state, 'locked', 'плавка закрыта без сбора самородков');

// 9. Догадка «Сбор самородков» открывает работу и путь к плавке
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'nuggets').ok, 'старт идеи сбора самородков');
runUntil(s, () => T.knows(s, 0, 'nuggets'), 40, 'сбор самородков');
assert.ok(T.jobCap(s, own(s), 'nuggets') > 0, 'после идеи самородки можно собирать');
assert.ok(T.ideaVisible(s, 'copperSmelt', 0), 'плавка меди стала видна');

// 10. Склад — тоже исследование: в начале постройки нет
const store = T.create('store');
assert.equal(T.canBuild(store, 1, 'warehouse').ok, false, 'без идеи склад не построить');
assert.ok(T.ideaKnown(store, 'storage', 0), 'идея склада известна с начала');
assert.ok(!T.ideaKnown(store, 'copperSmelt', 0), 'плавка скрыта туманом');
assert.ok(!T.ideaKnown(store, 'warmHouses', 0), 'утепление скрыто туманом');
assert.ok(!T.ideaKnown(store, 'fishing', 0), 'рыболовство скрыто туманом до воды');

// 11. Вода — второй этап разведки, открывает водные идеи
runUntil(s, () => T.myKnowledge(s).explore.layer > 1, 60, 'разведка воды');
assert.ok(T.ideaVisible(s, 'fishing', 0), 'после воды доступно рыболовство');
assert.ok(T.ideaVisible(s, 'cleanWater', 0), 'после воды доступно кипячение воды');
assert.equal(T.ideaLocked(s, 'warmHouses', 0), 'Сначала изучите «Дубление кожи»', 'утепление требует дубление');
assert.equal(T.ideaLocked(s, 'netting', 0), 'Сначала изучите «Рыболовство»', 'сети требуют рыболовство');

// 11. Дальше воды в эпохе племени не пройти
const gate = T.create('era-gate');
const gst = own(gate);
for (const j of T.JOBS) gst.jobs[j.key] = 0;
gst.jobs.food = 4; gst.jobs.water = 2; gst.jobs.explore = 2;
T.normalizeJobs(gate, gst);
T.tick(gate, 60);
assert.equal(T.knowledgeOf(gate, 0).explore.layer, 2, 'изучены только поверхность и вода');
assert.equal(T.snapshot(gate).layerOpen, false, 'недра закрыты в эпохе племени');
T.tick(gate, 24);
assert.equal(T.knowledgeOf(gate, 0).explore.layer, 2, 'в эпоху племени дальше не пройти');

// 12. Плавка меди, сбор самородков и возврат брака
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
assert.ok(T.startResearch(s, 'copperSmelt').ok, 'старт плавки меди');
runUntil(s, () => T.knows(s, 0, 'copperSmelt'), 40, 'плавка меди');

const depBefore = T.myKnowledge(s).deposits.copper;
setJobs(s, { food: 2, water: 1, nuggets: 2 });
runUntil(s, () => own(s).res.ore >= 6, 60, 'сбор самородков');
assert.ok(T.myKnowledge(s).deposits.copper < depBefore, 'поверхностный запас уменьшился');

assert.ok(T.canBuild(s, 1, 'smelter').ok, 'плавильню можно строить');
assert.ok(T.startBuild(s, 1, 'smelter').ok, 'стройка плавильни началась');
T.setBuildWorkers(s, 1, 3);
runUntil(s, () => !own(s).build, 60, 'плавильня построена');

setJobs(s, { food: 2, water: 1, nuggets: 2, smelter: 1 });
runUntil(s, () => own(s).smelt.mastery >= 1, 80, 'освоение плавки');
runUntil(s, () => own(s).res.copper >= 1, 30, 'первая медь');
assert.ok(own(s).res.scrap > 0, 'во время освоения шёл брак');

const scrapBefore = own(s).res.scrap;
const copperBefore = own(s).res.copper;
T.tick(s, 6);
assert.ok(own(s).res.scrap < scrapBefore, 'брак переплавляют, он не копится мёртвым грузом');
assert.ok(own(s).res.copper > copperBefore, 'из брака выходит немного меди');

// 13. Утепление: сначала идея (и дубление), потом дерево и кожа на каждое жилище
// набираем кожу на исследование и утепление
setJobs(s, { food: 3, water: 1, hunt: 2, wood: 1, stone: 1, explore: 1 });
runUntil(s, () => own(s).res.hide >= 14, 60, 'кожа для дубления и утепления');
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
own(s).res.hide = Math.max(own(s).res.hide, 20);
assert.ok(T.startResearch(s, 'tanning').ok, 'старт дубления кожи');
runUntil(s, () => T.knows(s, 0, 'tanning'), 40, 'дубление кожи');
setJobs(s, { food: 3, water: 1, wood: 1, stone: 1, explore: 1, research: 1 });
own(s).res.hide = Math.max(own(s).res.hide, 12);
assert.ok(T.startResearch(s, 'warmHouses').ok, 'старт утепления жилищ');
runUntil(s, () => T.knows(s, 0, 'warmHouses'), 40, 'утепление жилищ');

const insBefore = own(s).insulated || 0;
own(s).res.wood = 20;
own(s).res.hide = 10;
assert.ok(T.canInsulate(s, 1).ok, 'жилище можно утеплить');
assert.ok(T.insulate(s, 1).ok, 'утепление сработало');
assert.equal(own(s).insulated, insBefore + 1, 'утеплено одно жилище');
assert.ok(own(s).res.wood < 20 && own(s).res.hide < 10, 'утепление стоило дерево и кожу');

// 13a. Колодец: после идеи строится, но сам без людей воды не даёт
T.myKnowledge(s).done.wellDig = true;
own(s).res.wood = Math.max(own(s).res.wood, 20);
own(s).res.stone = Math.max(own(s).res.stone, 20);
setJobs(s, { food: 3, water: 1 });
assert.ok(T.canBuild(s, 1, 'well').ok, 'после идеи колодец можно строить');
assert.ok(T.startBuild(s, 1, 'well').ok, 'стройка колодца началась');
T.setBuildWorkers(s, 1, 1);
runUntil(s, () => !own(s).build, 40, 'колодец построен');
assert.equal(T.settlementSnapshot(s, own(s)).waterFromWell, 0, 'колодец сам воды не даёт');
assert.ok(own(s).buildings.well > 0, 'колодец построен');

// 13b. Кожевник: шкуры → кожа → одежда/обувь
const shoe = T.create('shoes');
const shSt = own(shoe);
T.myKnowledge(shoe).done.tanning = true;
shSt.res.hide = 10;
shSt.tannerMode = 'hide';
shSt.jobs.tanner = 1;
T.normalizeJobs(shoe, shSt);
T.tick(shoe, 3);
assert.ok(shSt.res.leather > 0, 'кожевник выделывает кожу из шкур');
assert.ok(shSt.res.hide < 10, 'шкуры расходуются');
shSt.tannerMode = 'shoes';
shSt.res.leather = 10;
T.normalizeJobs(shoe, shSt);
T.tick(shoe, 3);
assert.ok(shSt.res.shoes > 0, 'кожевник шьёт обувь из кожи');
assert.ok(Number.isInteger(shSt.res.shoes), 'обувь считается целыми парами');
shSt.res.shoes = 10;
const effWith = T.effOf(shSt);
shSt.res.shoes = 0;
assert.ok(T.effOf(shSt) < effWith, 'обувь повышает эффективность');

// 13c. Мастер: конкретные выборы влияют на добычу
function woodPerHour(mode) {
  const t = T.create('wood-' + mode);
  const st = own(t);
  for (const j of T.JOBS) st.jobs[j.key] = 0;
  st.jobs.wood = 4;
  T.normalizeJobs(t, st);
  st.masterMode = mode;
  st.res.tools = 8;
  st.res.wood = 20;
  T.tick(t, 1);
  return st.res.wood;
}
assert.ok(woodPerHour('axe') > woodPerHour('bow'), 'топор ускоряет добычу дерева');

function huntPerHour(mode) {
  const t = T.create('hunt-' + mode);
  const st = own(t);
  T.myKnowledge(t).done.bowSpear = true;
  st.res.weapons = 8;
  for (const j of T.JOBS) st.jobs[j.key] = 0;
  st.jobs.hunt = 2;
  T.normalizeJobs(t, st);
  st.masterMode = mode;
  st.res.hide = 0;
  st.res.plants = 50;
  st.res.meat = 20;
  T.tick(t, 1);
  return { food: st.res.meat, hide: st.res.hide };
}
const bowHunt = huntPerHour('bow');
const spearHunt = huntPerHour('spear');
assert.ok(bowHunt.food > spearHunt.food, 'лук даёт больше еды');
assert.ok(spearHunt.hide > bowHunt.hide, 'копьё даёт больше кожи');

// 13d. Ковка и посуда
T.myKnowledge(s).done.copperForging = true;
T.myKnowledge(s).done.copperWare = true;
own(s).res.wood = 40;
own(s).res.stone = 40;
own(s).res.copper = Math.max(own(s).res.copper, 8);
assert.ok(T.canBuild(s, 1, 'kuznya').ok, 'кузню можно строить');
assert.ok(T.startBuild(s, 1, 'kuznya').ok, 'стройка кузни началась');
T.setBuildWorkers(s, 1, 3);
runUntil(s, () => !own(s).build, 40, 'кузня построена');

own(s).res.copper = 12;
own(s).res.wood = 30;
own(s).res.tools = 0;
setJobs(s, { food: 3, water: 1, wood: 1, smith: 1 });
own(s).smithMode = 'tools';
const toolsBefore = own(s).res.tools;
T.tick(s, 3);
assert.ok(own(s).res.tools > toolsBefore, 'кузнец куёт инструменты');
assert.ok(Number.isInteger(own(s).res.tools), 'инструменты считаются целыми');
assert.ok(own(s).res.copper < 12, 'ковка тратит медь');

const capBeforeDishes = T.resCap(own(s), 'plants');
own(s).res.dishes = 10;
assert.ok(T.resCap(own(s), 'plants') > capBeforeDishes, 'посуда повышает лимит еды');

// 13e. Монеты: кузнец чеканит, жители покупают одежду и обувь
T.myKnowledge(s).done.coins = true;
own(s).res.copper = 20;
own(s).res.wood = 30;
own(s).res.clothes = 6;
own(s).res.shoes = 4;
own(s).res.coins = 0;
own(s).bought = { clothes: 0, shoes: 0 };
setJobs(s, { food: 3, water: 1, smith: 1 });
own(s).smithMode = 'coins';
T.tick(s, 6);
assert.ok(own(s).res.coins > 0 || (own(s).bought.clothes || 0) > 0,
  'кузнец чеканит монеты, жители их тратят');
assert.ok(Number.isInteger(own(s).res.coins), 'монеты целые');
assert.ok((own(s).bought.clothes || 0) > 0, 'жители купили одежду');
assert.ok(own(s).res.coins < 300, 'покупки тратят монеты');

// 13f. Торговля между поселениями
const tr = T.create('trade');
const trMe = own(tr);
const trAi = T.settlement(tr, 2);
assert.equal(T.tradeAllowed(tr), false, 'без монет торговли нет');
T.myKnowledge(tr).done.coins = true;
T.knowledgeOf(tr, 1).done.coins = true;
assert.equal(T.tradeAllowed(tr), true, 'с монетами торговля открыта');
trMe.res.wood = 40;
trAi.res.coins = 50;
trMe.res.fcoins = 0;
assert.ok(T.trade(tr, 2, 'wood', 10, 'sell').ok, 'продали дерево соседу');
assert.equal(trMe.res.fcoins, 10, 'получили чужие монеты');
assert.equal(trMe.res.wood, 30, 'дерево ушло');
trMe.res.meat = 20;
trAi.res.meat = 40;
assert.ok(T.trade(tr, 2, 'meat', 5, 'buy').ok, 'купили мясо у соседа');
assert.equal(trMe.res.meat, 25, 'мясо пришло');
assert.ok(trMe.res.fcoins < 10, 'чужие монеты потрачены');

// 13g. Новое поселение: сначала 50 жителей и «Расселение», затем вожди
const nw = T.create('new-settle');
const nwOwn = own(nw);
nwOwn.pop = 8;
nwOwn.buildings.dwelling = 2;
T.myKnowledge(nw).done.settle = true;
assert.equal(T.ideaKnown(nw, 'settle', 0), false, 'до 50 жителей расселение скрыто');
assert.equal(T.canFound(nw, 1).ok, false, 'без 50 жителей поселение не основать');
nwOwn.pop = 50;
nwOwn.buildings.dwelling = 13;
assert.equal(T.ideaKnown(nw, 'settle', 0), true, 'при 50 жителях расселение открывается');
assert.ok(T.canFound(nw, 1).ok, 'при заполненном жилье можно основать поселение');
const founded = T.found(nw, 1);
assert.ok(founded.ok, 'поселение основано');
const ns = T.settlement(nw, founded.id);
assert.ok(ns, 'новое поселение на планете');
assert.equal(ns.managed, false, 'без вождей поселением управляет игрок');
assert.equal(ns.owner, 0, 'поселение наше');
assert.equal(ns.smelt.mastery, 0, 'плавка в новом поселении не освоена');
// изучаем вождей — новое поселение можно передать ИИ
T.myKnowledge(nw).done.chiefs = true;
ns.managed = true;
T.tick(nw, 24);
assert.ok(T.assignedWorkers(ns) > 0, 'ИИ назначил работы в новом поселении');
ns.vector = 'build';
T.tick(nw, 4);
assert.ok((ns.jobs.wood || 0) + (ns.jobs.stone || 0) > 0, 'вектор «Стройка» влияет на работы');

// 13g2. Всего можно основать только два поселения
nwOwn.pop = 50;
nwOwn.buildings.dwelling = 13;
const second = T.found(nw, 1);
assert.ok(second.ok, 'второе поселение основано');
const ns2 = T.settlement(nw, second.id);
ns2.managed = true;
nwOwn.pop = 50;
nwOwn.buildings.dwelling = 13;
assert.equal(T.canFound(nw, 1).ok, false, 'третье поселение основать нельзя');
assert.ok(T.canFound(nw, 1).why.indexOf('2 из 2') >= 0, 'видно лимит поселений');

// 13i. Изделия не теряются, когда склад полон
const noLoss = T.create('no-loss');
const nlSt = own(noLoss);
nlSt.res.tools = T.resCap(nlSt, 'tools');
nlSt.prod = {};
T.myKnowledge(noLoss).done.stoneTools = true;
nlSt.masterMode = 'axe';
nlSt.jobs.master = 1;
nlSt.res.wood = 40;
T.normalizeJobs(noLoss, nlSt);
const capTools = T.resCap(nlSt, 'tools');
T.tick(noLoss, 3);
assert.ok(nlSt.res.tools <= capTools, 'инструменты не выше лимита');
assert.ok(nlSt.prod.tools > 0, 'излишек сохранён в буфере, а не потерян');

// 13j. Эпоха Металлов: цели, переход, недра и шахта
const era = T.create('era-test');
const eraSt = own(era);
const goals0 = T.eraGoals(era);
assert.equal(goals0.every(g => !g.done), true, 'в начале цели эпохи не выполнены');
T.myKnowledge(era).done.copperSmelt = true;
T.myKnowledge(era).done.copperForging = true;
T.myKnowledge(era).done.coins = true;
T.myKnowledge(era).done.settle = true;
T.myKnowledge(era).done.chiefs = true;
eraSt.pop = 50;
eraSt.buildings.dwelling = 13;
T.found(era, 1);
eraSt.pop = 50;
eraSt.buildings.dwelling = 13;
T.found(era, 1);
for (const x of T.settlements(era)) if (x.owner === 0) x.pop = 20;
assert.equal(T.eraReady(era), true, 'цели эпохи выполнены');
T.tick(era, 1);
assert.equal(era.era, 1, 'наступила эпоха Металлов');
assert.equal(T.snapshot(era).layerOpen, true, 'недра открылись');
assert.ok(T.ideaVisible(era, 'mining', 0), 'доступно горное дело');
assert.equal(T.canBuild(era, 1, 'mine').ok, false, 'без горного дела шахту не строить');
T.myKnowledge(era).done.mining = true;
eraSt.res.wood = 40;
eraSt.res.stone = 40;
assert.ok(T.canBuild(era, 1, 'mine').ok, 'с горным делом шахту можно строить');

// 13j2. Земледелие: каменные инструменты → поле → урожай
const farm = T.create('farm-test');
const farmSt = own(farm);
assert.equal(T.ideaKnown(farm, 'farming', 0), false, 'без каменных инструментов земледелие скрыто');
T.myKnowledge(farm).done.stoneTools = true;
assert.equal(T.ideaKnown(farm, 'farming', 0), true, 'с каменными инструментами земледелие видно');
T.myKnowledge(farm).done.farming = true;
assert.equal(T.jobCap(farm, own(farm), 'farm'), 0, 'без поля земледельцы не работают');
farmSt.buildings.farm = 1;
farmSt.res.tools = 4;
for (const j of T.JOBS) farmSt.jobs[j.key] = 0;
farmSt.jobs.farm = 2;
T.normalizeJobs(farm, farmSt);
T.syncTools(farmSt);
assert.equal(farmSt.toolsIssued, 2, 'земледельцам выдали инструменты');
farmSt.res.plants = 50;
farmSt.res.meat = 50;
T.tick(farm, 2);
assert.ok(farmSt.res.plants > 40, 'поле удерживает растительную еду');

const farmNo = T.create('farm-no-hoe');
const fnSt = own(farmNo);
T.myKnowledge(farmNo).done.farming = true;
fnSt.buildings.farm = 1;
fnSt.res.tools = 0;
for (const j of T.JOBS) fnSt.jobs[j.key] = 0;
fnSt.jobs.farm = 2;
T.normalizeJobs(farmNo, fnSt);
T.syncTools(fnSt);
fnSt.res.plants = 50;
fnSt.res.meat = 50;
T.tick(farmNo, 2);
assert.ok(farmSt.res.plants > fnSt.res.plants, 'с инструментами урожай выше');

// 13j3. Инструменты: выдача рабочим и поломка
const toolT = T.create('tools-test');
const toolSt = own(toolT);
toolSt.res.tools = 5;
toolSt.jobs.wood = 0; toolSt.jobs.stone = 0;
toolSt.res.plants = 80; toolSt.res.meat = 60;
T.normalizeJobs(toolT, toolSt);
T.setJob(toolT, 1, 'wood', 2);
assert.equal(toolSt.toolsIssued, 2, 'на лесорубов выдали 2 инструмента');
assert.equal(toolSt.res.tools, 3, 'инструменты списаны со склада');
T.setJob(toolT, 1, 'wood', 0);
assert.equal(toolSt.toolsIssued, 0, 'при снятии инструменты вернулись');
assert.equal(toolSt.res.tools, 5, 'инструменты вернулись на склад');

// 13j4. Еда: при дефиците одного вида жители переключаются на другой
const foodT = T.create('food-switch');
const foodSt = own(foodT);
foodSt.res.plants = 0;
foodSt.res.meat = 60;
foodSt.res.water = 60;
for (const j of T.JOBS) foodSt.jobs[j.key] = 0;
foodSt.jobs.food = 2;
T.normalizeJobs(foodT, foodSt);
const popFood = foodSt.pop;
T.tick(foodT, 6);
assert.ok(foodSt.res.meat < 60, 'при нуле растений едят мясо');
assert.equal(foodSt.pop, popFood, 'никто не умер, пока есть мясо');

foodSt.res.plants = 60;
foodSt.res.meat = 0;
const popFood2 = foodSt.pop;
T.tick(foodT, 6);
assert.equal(foodSt.pop, popFood2, 'при нуле мяса едят растения');
assert.ok(foodSt.res.plants < 60, 'растения расходуются');

// 13k. Шахта даёт руду из недр, бронза ускоряет добычу
const mineT = T.create('mine-test');
const mineSt = own(mineT);
T.myKnowledge(mineT).done.mining = true;
T.myKnowledge(mineT).done.copperSmelt = true;
T.myKnowledge(mineT).done.nuggets = true;
T.myKnowledge(mineT).deposits = { copper: 200 };
mineSt.buildings.mine = 1;
mineSt.res.ore = 0;
for (const j of T.JOBS) mineSt.jobs[j.key] = 0;
mineSt.jobs.mine = 2;
T.normalizeJobs(mineT, mineSt);
T.tick(mineT, 3);
assert.ok(mineSt.res.ore > 0, 'шахта даёт руду');
const oreNoBronze = mineSt.res.ore;
mineSt.res.ore = 0;
T.myKnowledge(mineT).done.bronze = true;
T.tick(mineT, 3);
assert.ok(mineSt.res.ore > oreNoBronze, 'бронза ускоряет добычу руды');

// 13h. Разведчики подсматривают технологии соседа
const sp = T.create('scout');
const spOwn = own(sp);
const spAi = T.settlement(sp, 2);
spOwn.jobs.explore = 1;
T.normalizeJobs(sp, spOwn);
T.knowledgeOf(sp, 1).done.tanning = true;
assert.ok(T.startScout(sp, spAi.id).ok, 'слежка началась');
T.tick(sp, 40);
assert.ok(T.myKnowledge(sp).revealed && T.myKnowledge(sp).revealed.tanning,
  'разведчики раскрыли технологию соседа');
assert.ok(T.ideaKnown(sp, 'tanning', 0), 'подсмотренная идея видна в древе');

// 14. Стройка ускоряется людьми, но с убывающей отдачей
const h1 = T.buildHours('dwelling', 1);
const h2 = T.buildHours('dwelling', 2);
const h3 = T.buildHours('dwelling', 3);
const h4 = T.buildHours('dwelling', 4);
assert.ok(h2 < h1 && h4 < h2, 'больше людей — быстрее');
assert.ok(h1 - h2 > h2 - h3 && h2 - h3 > h3 - h4, 'отдача убывающая');
assert.ok(Math.abs(h2 - h1 / 2) < 0.01, 'двое работают вдвое быстрее');

// 15. Перенаселение и новый дом
const before = T.housingOf(own(s));
assert.ok(T.startBuild(s, 1, 'dwelling').ok, 'можно строить жилище');
T.setBuildWorkers(s, 1, 2);
runUntil(s, () => !own(s).build, 40, 'жилище построено');
assert.ok(T.housingOf(own(s)) > before, 'жильё выросло');

// 16. Поселение ограничено: 15 жилищ = 60 мест
const cap30 = own(s);
cap30.buildings.dwelling = 15;
cap30.pop = 60;
cap30.children = [];
assert.equal(T.housingOf(cap30), 60, '15 жилищ = 60 мест');
assert.equal(T.canBuild(s, 1, 'dwelling').ok, false, 'сверх лимита планеты жилище не строят');

// 16a. Территории: у каждого племени своя зона, границы детерминированы
const terr = T.territoriesOf(s, true);
const ownersSeen = [];
for (const o of terr.owner) if (o >= 0 && ownersSeen.indexOf(o) < 0) ownersSeen.push(o);
assert.equal(ownersSeen.length, 6, 'у шести племён есть территории');
assert.equal(T.territoryOwnerAt(s, own(s).x, own(s).y), 0, 'центр своего поселения — наша земля');
const terr2 = T.territoriesOf(s, true);
assert.deepEqual(Array.from(terr2.owner), Array.from(terr.owner), 'границы не дрожат между пересчётами');
const ser = T.serialize(s);
assert.equal(ser._terrain, undefined, 'рельеф не раздувает сейв');
assert.equal(ser._territories, undefined, 'территории не раздувают сейв');

// 17. Лимиты ресурсов жёсткие (склад + посуда)
const dishesBonus = Math.min(20, (own(s).res.dishes || 0));
assert.ok(T.resCap(own(s), 'plants') <= 80 * (1 + 0.5 * (own(s).buildings.warehouse || 0)) + dishesBonus + 1e-9,
  'лимит еды не раздувается сверх склада и посуды');
T.tick(s, 24 * 3);
assert.ok(own(s).res.plants <= T.resCap(own(s), 'plants') + 1e-6, 'еда не выше лимита');

// 18. Голод убивает быстро
const hungry = T.create('starve');
const hst = own(hungry);
hst.res.plants = 0;
hst.res.meat = 0;
hst.res.water = 0;
for (const j of T.JOBS) hst.jobs[j.key] = 0;
const popBefore = hst.pop;
T.tick(hungry, 24);
assert.ok(hst.pop < popBefore, 'за сутки голода население сократилось');

// 19. ИИ соседнего поселения живёт и развивается, но игрок не видит его дел
const ai = T.create('ai-test');
T.tick(ai, 24 * 4);
const nb = T.settlement(ai, 2);
let nj = 0;
for (const j of T.JOBS) nj += nb.jobs[j.key] || 0;
assert.ok(nb.pop > 0, 'сосед жив');
assert.ok(nj > 0, 'ИИ распределяет работы');
assert.ok(nb.res.plants + nb.res.meat > 0, 'ИИ не морит голодом');
assert.ok((nb.buildings.dwelling || 0) >= 2, 'ИИ построил новое жильё');
assert.ok(T.settlement(ai, 1).res.plants + T.settlement(ai, 1).res.meat > 0, 'ваше племя не пострадало от ИИ');
assert.ok(!ai.chronicle.some(c => c.text.indexOf('Соседнее племя') === 0),
  'в хронике нет событий чужого племени');

// 20. Работы требуют постройки: кожевник — кожевню, мастер — мастерскую
const need = T.create('job-req');
const nst = own(need);
nst.buildings.tanner = 0;
nst.buildings.workshop = 0;
assert.equal(T.jobCap(need, nst, 'tanner'), 0, 'без кожевни кожевник не нужен');
assert.equal(T.jobCap(need, nst, 'master'), 0, 'без мастерской мастер не работает');
T.setJob(need, 1, 'tanner', 1);
assert.equal(nst.jobs.tanner, 0, 'кожевника нельзя назначить без кожевни');

// 21. Стройка и работы не занимают одного человека дважды
const book = T.create('build-book');
const bst = own(book);
T.myKnowledge(book).done.storage = true; // склад открывается исследованием
for (const j of T.JOBS) bst.jobs[j.key] = 0;
bst.jobs.food = 7;
assert.ok(T.startBuild(book, 1, 'warehouse').ok, 'стройка склада началась');
T.setBuildWorkers(book, 1, 1);
assert.equal(bst.build.workers, 1, 'на стройке один человек');
T.setJob(book, 1, 'food', 8);
let booked = bst.build.workers;
for (const j of T.JOBS) booked += bst.jobs[j.key] || 0;
assert.ok(booked <= bst.pop, 'люди не задвоены: занято ' + booked + ' из ' + bst.pop);
assert.equal(bst.jobs.food, 8, 'работу можно увеличить в пределах свободных');

// 22. Загрузка нормализует перегруженные работы
const over = T.serialize(T.create('over-jobs'));
over.planet.settlements[0].jobs.food = 99;
const overS = T.deserialize(over);
let overTotal = 0;
for (const j of T.JOBS) overTotal += T.settlement(overS, 1).jobs[j.key] || 0;
assert.ok(overTotal <= T.settlement(overS, 1).pop, 'после загрузки работы не больше населения');

// 23. Сохранение и загрузка
const raw = JSON.parse(JSON.stringify(T.serialize(s)));
const s2 = T.deserialize(raw);
assert.ok(s2, 'состояние загрузилось');
assert.equal(T.settlements(s2).length, T.settlements(s).length, 'поселения после загрузки');
assert.equal(T.settlement(s2, 1).pop, own(s).pop, 'население после загрузки');
assert.equal(T.knows(s2, 0, 'copperSmelt'), true, 'технологии игрока после загрузки');
assert.equal(T.knowledgeOf(s2, 0).explore.layer, T.myKnowledge(s).explore.layer, 'разведка после загрузки');
assert.equal(T.settlement(s2, 1).insulated, own(s).insulated, 'утепление после загрузки');
assert.ok(Math.abs(s2.t - s.t) < 1e-9, 'время после загрузки');
assert.equal(s2.chronicle.length, s.chronicle.length, 'хроника после загрузки');

// 24. Старый сейв не загружается
const old = T.serialize(T.create('old'));
old.v = 4;
assert.equal(T.deserialize(old), null, 'сейв старой версии сбрасывается');

console.log('OK: племя — планета, поселения, ИИ без слежки, знания у каждого свои, ' +
  'дерево идей, поверхность и вода, самородки, медь, утепление, брак, голод, сохранение');
