/* Проверка логики объектов: планеты, карлики, спутники, звёзды.
   Правило простое: параметры тела не должны противоречить друг другу
   и картинке, которую для него выберет js/planet-art.js.

   Запуск: node test/consistency.js [число звёзд] */
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const GEN = require('../js/gen.js');
const ART = require('../js/planet-art.js');
const BIO = require('../js/biosphere.js');

const SEED = process.argv[2] || 'consistency';
const STARS = Number(process.argv[3] || 1500);

const g = GEN.generate(SEED);

const problems = [];
const stats = {
  planets: 0, dwarfs: 0, moons: 0, stars: 0, withLife: 0,
  byType: new Map(), byArt: new Map(), byAtmo: new Map(), tempBuckets: new Map(), byBio: new Map()
};

function bucket(t) {
  if (t < -100) return '< -100';
  if (t < 0) return '-100…0';
  if (t < 100) return '0…100';
  if (t < 300) return '100…300';
  if (t < 600) return '300…600';
  return '> 600';
}

function bump(map, key) { map.set(key, (map.get(key) || 0) + 1); }

function bad(msg) {
  if (problems.length < 400) problems.push(msg);
}

function checkPlanet(p, star) {
  stats.planets++;
  bump(stats.byType, p.typeKey);
  bump(stats.byArt, ART.artType(p));
  bump(stats.byAtmo, D.ATMOSPHERES[p.atmo] ? D.ATMOSPHERES[p.atmo].key : 'bad:' + p.atmo);
  bump(stats.tempBuckets, bucket(p.temperature));

  // 1. диапазоны полей
  assert.ok(Number.isFinite(p.temperature), 'температура не число: ' + p.id);
  assert.ok(p.temperature >= -230 && p.temperature <= 1200, 'температура вне диапазона: ' + p.name + ' ' + p.temperature);
  assert.ok(p.tempMin <= p.temperature && p.temperature <= p.tempMax, 'tempMin/tempMax не охватывают температуру: ' + p.name);
  assert.ok(p.hab >= 0 && p.hab <= 1, 'пригодность вне 0..1: ' + p.name + ' ' + p.hab);
  assert.ok(p.mass > 0 && p.massLeft >= 0 && p.massLeft <= p.mass, 'масса странная: ' + p.name);
  assert.ok(D.ATMOSPHERES[p.atmo], 'неизвестная атмосфера: ' + p.name);
  for (const [k, v] of Object.entries(p.deposits)) {
    assert.ok(D.RES_BY_KEY[k], 'неизвестный ресурс в залежах: ' + k);
    assert.ok(v >= 0.2 && v <= 1.5, 'запас ресурса вне 0.2..1.5: ' + p.name + ' ' + k + ' ' + v);
  }

  const atmoKey = D.ATMOSPHERES[p.atmo].key;
  const art = ART.artType(p);

  // 2. пригодная атмосфера — только в жидком диапазоне воды
  if (atmoKey === 'breathable' && (p.temperature < 0 || p.temperature > 100)) {
    bad(`«пригодная» атмосфера при ${p.temperature} °C: ${p.name} (${p.typeName})`);
  }

  // 3. пригодность не может быть больше нуля там, где нет условий для жизни
  const habitable = atmoKey === 'breathable' && p.temperature >= 0 && p.temperature <= 100
    && p.typeKey !== 'gasGiant' && p.typeKey !== 'solidGiant' && !p.isDwarf;
  if (p.hab > 0.2 && !habitable) {
    bad(`пригодность ${p.hab.toFixed(2)}, хотя условий нет (${p.temperature} °C, ${atmoKey}): ${p.name} (${p.typeName})`);
  }
  if (p.hab > 0 && !habitable) bad(`пригодность ${p.hab.toFixed(2)} без условий: ${p.name}`);
  if (habitable && p.hab <= 0) bad(`условия есть, а пригодность 0: ${p.name} (${p.typeName})`);

  // 4. картинка соответствует типу и температуре
  if ((p.typeKey === 'gasGiant' || p.typeKey === 'solidGiant') && art !== ART.DIR[p.typeKey]) {
    bad(`гигант нарисован как ${art}: ${p.name}`);
  }
  if (art === 'frozen' && p.temperature > 20) bad(`лёд при ${p.temperature} °C: ${p.name}`);
  if (art === 'lava' && p.temperature < 300) bad(`лава при ${p.temperature} °C: ${p.name}`);
  if ((art === 'ocean' || art === 'continental') && (p.temperature < -20 || p.temperature > 260)) {
    bad(`${art}-планета при ${p.temperature} °C: ${p.name} (${p.typeName})`);
  }
  if (art === 'desert' && p.temperature < -20) bad(`пустыня при ${p.temperature} °C: ${p.name}`);

  // 5. карлики не должны называться океанами/материками и не имеют атмосферы
  if (p.isDwarf) {
    stats.dwarfs++;
    if (p.typeKey === 'ocean' || p.typeKey === 'continental') {
      bad(`карликовая планета с типом «${p.typeName}»: ${p.name}`);
    }
    if (p.atmo !== 0) bad(`у карликовой планеты атмосфера «${atmoKey}»: ${p.name}`);
  }

  // 6. спутники
  for (const m of p.moons) {
    stats.moons++;
    assert.ok(['barren', 'frozen', 'ocean', 'continental', 'lava'].includes(m.typeKey), 'странный тип спутника: ' + m.typeKey);
    if ((m.typeKey === 'ocean' || m.typeKey === 'continental') && (m.temperature < -20 || m.temperature > 100)) {
      bad(`спутник «${m.typeName}» при ${m.temperature} °C у ${p.name}`);
    }
    if (m.typeKey === 'lava' && m.temperature < 200) bad(`лавовый спутник при ${m.temperature} °C у ${p.name}`);
    if (m.typeKey === 'frozen' && m.temperature > 0) bad(`мёрзлый спутник при ${m.temperature} °C у ${p.name}`);
    // атмосфера спутника: только у тел не меньше Луны
    assert.ok([0, 2, 4].includes(m.atmo == null ? 0 : m.atmo), 'неизвестная атмосфера спутника: ' + m.name);
    if (m.sizeMoon < 1.0 && m.atmo) bad(`атмосфера у спутника меньше Луны: ${m.name} (${m.sizeMoon})`);
    if (m.atmo === 4 && !(p.typeKey === 'gasGiant' && m.sizeMoon >= 1.3)) {
      bad(`метановая атмосфера у небольшого спутника: ${m.name}`);
    }
  }

  // 7. биосфера: металл и твёрдые гиганты безжизненны,
  //    газовые гиганты — только вирусы, случайные миры — до 6 уровня
  const bio = BIO.forPlanet(p, SEED);
  bump(stats.byBio, bio.alive ? bio.originName : 'нет жизни');
  if (bio.alive) stats.withLife++;
  if (p.typeKey === 'solidGiant' || p.typeKey === 'metal') {
    if (bio.alive) bad(`жизнь на ${p.typeName}: ${p.name}`);
  } else if (p.typeKey === 'gasGiant') {
    if (bio.alive) {
      if (bio.origin !== 'virus') bad(`на газовом гиганте не вирус: ${p.name} (${bio.origin})`);
      if (bio.stage > 2) bad(`вирусная жизнь выше 2 на газовом гиганте: ${p.name}`);
    }
  } else {
    if (bio.stage > 6) bad(`случайная планета выше 6 уровня: ${p.name} ${bio.stage}`);
    if (bio.origin === 'virus' && bio.stage > 2) bad(`вирусная жизнь выше 2: ${p.name}`);
    if ((bio.origin === 'ice' || bio.origin === 'thaw') && p.temperature > -20) {
      bad(`подлёдная жизнь при ${p.temperature} °C: ${p.name}`);
    }
    if (bio.origin === 'wreck') bad(`крушение корабля как зарождение на случайной планете: ${p.name}`);
    const again = BIO.forPlanet(p, SEED);
    if (JSON.stringify(again) !== JSON.stringify(bio)) bad(`биосфера недетерминирована: ${p.name}`);
  }

  // 8. подземный океан: отдельный слой, может жить параллельно с поверхностью
  const sub = BIO.forSubsurface(p, SEED);
  if (sub) {
    if (p.typeKey === 'gasGiant' || p.typeKey === 'solidGiant' || p.typeKey === 'metal') {
      bad(`подземный океан на ${p.typeName}: ${p.name}`);
    }
    if (sub.layer !== 'subsurface') bad(`у подземной жизни неверный слой: ${p.name}`);
    if (sub.stage < 1 || sub.stage > 6) bad(`подземная жизнь вне 1..6: ${p.name} ${sub.stage}`);
    if (!sub.civilizable) bad(`подземная биосфера не помечена как civilizable: ${p.name}`);
    const againSub = BIO.forSubsurface(p, SEED);
    if (JSON.stringify(againSub) !== JSON.stringify(sub)) bad(`подземная биосфера недетерминирована: ${p.name}`);
  }

  // 9. ледяной мир: вода на поверхности и температура ниже −60 °C
  if (p.typeKey === 'frozen') {
    if (p.temperature > -60) bad(`ледяной мир при ${p.temperature} °C: ${p.name}`);
    if (!p.surfaceWater) bad(`ледяной мир без воды на поверхности: ${p.name}`);
    if (art !== 'frozen') bad(`ледяной мир нарисован как ${art}: ${p.name}`);
  }
}

// --- звёзды ---
for (let i = 0; i < STARS; i++) {
  const st = g.getStar(i);
  stats.stars++;
  const cls = D.STAR_CLASSES[st.classIdx];
  assert.equal(st.temperature, cls.temp, 'температура звезды не совпадает с классом: ' + st.name);

  // цвет должен соответствовать температуре: <4000 — тёплый, >9000 — голубой
  const [r, gg, b] = st.color.match(/\w\w/g).map(h => parseInt(h, 16));
  if (st.temperature <= 4000 && b > r + 40) bad(`звезда ${cls.name} при ${st.temperature} K нарисована голубой (${st.color}): ${st.name}`);
  if (st.temperature >= 9000 && r > b) bad(`звезда ${st.className} при ${st.temperature} K нарисована тёплой (${st.color}): ${st.name}`);

  for (const p of st.planets) checkPlanet(p, st);
  for (const p of st.dwarfs) checkPlanet(p, st);
}

// --- отчёт ---
const pct = (n) => (100 * n / stats.planets).toFixed(1) + '%';
console.log(`\nПроверено: ${stats.stars} звёзд, ${stats.planets} планет, ${stats.dwarfs} карликов, ${stats.moons} спутников\n`);

console.log('типы планет:');
[...stats.byType.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n)}`));

console.log('\nспрайты:');
[...stats.byArt.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n)}`));

console.log('\nатмосферы:');
[...stats.byAtmo.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n)}`));

console.log('\nтемпературы:');
['< -100', '-100…0', '0…100', '100…300', '300…600', '> 600'].forEach(k => {
  const n = stats.tempBuckets.get(k) || 0;
  console.log(`  ${k.padEnd(10)} ${String(n).padStart(6)}  ${pct(n)}`);
});

console.log('\nбиосфера:');
console.log(`  с жизнью: ${stats.withLife} из ${stats.planets} (${pct(stats.withLife)})`);
[...stats.byBio.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  .forEach(([k, n]) => console.log(`  ${String(k).padEnd(26)} ${String(n).padStart(6)}  ${pct(n)}`));

console.log(`\nпротиворечий: ${problems.length}`);
problems.slice(0, 25).forEach(t => console.log('  • ' + t));
if (problems.length > 25) console.log(`  … ещё ${problems.length - 25}`);

if (process.env.CONS_JSON) {
  require('fs').writeFileSync(process.env.CONS_JSON, JSON.stringify({ problems, stats: {
    planets: stats.planets, dwarfs: stats.dwarfs, moons: stats.moons, stars: stats.stars,
    byType: [...stats.byType], byArt: [...stats.byArt], byAtmo: [...stats.byAtmo],
    tempBuckets: [...stats.tempBuckets], byBio: [...stats.byBio], withLife: stats.withLife
  } }, null, 1));
}
assert.equal(problems.length, 0, 'найдены противоречия между параметрами и картинкой');
console.log('\nOK: параметры и картинки согласованы');
