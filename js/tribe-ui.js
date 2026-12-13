/* Экран планеты племени: поселения на планете, управление по краям.
   У каждого племени свои исследования и своя разведка планеты. */
(function () {
  'use strict';

  const T = window.TRIBE;
  if (!T) return;

  const $ = id => document.getElementById(id);
  const SAVE_KEY = 'hex14400.tribe.v1';
  const WATER_LAYER = T.LAYERS.findIndex(l => l.key === 'water');

  const SPEEDS = [
    { label: '⏸', title: 'Пауза', v: 0 },
    { label: '60 мин/день', title: 'Обычный темп', v: 24 },
    { label: '6 мин/день', title: 'Быстро', v: 240 },
    { label: '1 мин/день', title: 'Очень быстро', v: 1440 },
    { label: '10 сек/день', title: 'Демо', v: 8640 }
  ];

  let state = null;
  let selectedId = null;
  let rightTab = 'jobs';
  let speed = 1440;
  let opened = false;
  let lastTs = 0;
  let saveTimer = 0;
  let liveAcc = 0;
  let rightSig = '';
  let bottomSig = '';
  let logSig = '';
  let leftSig = '';
  let treeSig = '';
  let scoutSig = '';

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return T.deserialize(JSON.parse(raw));
    } catch (e) { /* ignore */ }
    return null;
  }

  function save() {
    if (!state) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(T.serialize(state))); } catch (e) { /* ignore */ }
  }

  function reset() {
    state = T.create('tribe-' + Math.random().toString(36).slice(2, 8));
    selectedId = T.capital(state).id;
    rightTab = 'jobs';
    leftSig = ''; rightSig = ''; bottomSig = ''; logSig = ''; treeSig = ''; scoutSig = '';
    treeClose(); scoutClose();
    save();
    renderAll();
  }

  function selected() {
    return selectedId == null ? null : T.settlement(state, selectedId);
  }

  function fmtRes(v) {
    if (v <= 0) return '0';
    if (v < 10) return String(Math.round(v * 10) / 10);
    return String(Math.floor(v));
  }

  function hideSum(s) {
    let sum = 0;
    for (const st of s.planet.settlements) if (st.owner === 0) sum += st.res.hide || 0;
    return sum > 0.05 ? 1 : 0;
  }

  // ---------- каркас ----------
  function renderAll() {
    if (!state) return;
    renderSpeeds();
    renderPlanet();
    renderLeft();
    renderRight();
    renderBottom();
    updateLive();
  }

  function renderSpeeds() {
    const box = $('trSpeeds');
    if (!box) return;
    box.innerHTML = SPEEDS.map(sp =>
      '<button class="tr-speed' + (sp.v === speed ? ' on' : '') + '" data-speed="' + sp.v +
      '" title="' + sp.title + '">' + sp.label + '</button>'
    ).join('');
  }

  function renderPlanet() {
    const box = $('trMarkers');
    if (!box) return;
    box.innerHTML = state.planet.settlements.map(st => {
      const sn = T.settlementSnapshot(state, st);
      return '<button class="tr-marker ' + (st.owner === 0 ? 'own' : 'other') +
        (st.id === selectedId ? ' on' : '') + '" data-settle="' + st.id +
        '" style="left:' + (st.x * 100) + '%;top:' + (st.y * 100) + '%">' +
        '<span class="tr-marker-icon">' + (st.owner === 0 ? '🛖' : '⛺') + '</span>' +
        '<span class="tr-marker-name">' + st.name + '</span>' +
        '<span class="tr-marker-pop" id="marker-pop-' + st.id + '">' + sn.pop + '</span>' +
        '</button>';
    }).join('');
    const name = $('trPlanetName');
    if (name) name.textContent = state.planet.name;
    renderTerritories();
  }

  // ---------- территории ----------
  const OWNER_COLORS = ['#56d8ff', '#ffb45a', '#7ddc7a', '#c58cff', '#ff8a8a', '#ffd85a'];

  function ownerColor(o) {
    return OWNER_COLORS[((o % OWNER_COLORS.length) + OWNER_COLORS.length) % OWNER_COLORS.length];
  }

  function buildContours(t, id) {
    const n = t.n;
    const owner = t.owner;
    const inside = (x, y) => x >= 0 && y >= 0 && x < n && y < n && owner[y * n + x] === id;
    const edges = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!inside(x, y)) continue;
        if (!inside(x, y - 1)) edges.push([[x, y], [x + 1, y]]);
        if (!inside(x, y + 1)) edges.push([[x, y + 1], [x + 1, y + 1]]);
        if (!inside(x - 1, y)) edges.push([[x, y], [x, y + 1]]);
        if (!inside(x + 1, y)) edges.push([[x + 1, y], [x + 1, y + 1]]);
      }
    }
    if (!edges.length) return [];
    const key = p => p[0] + ',' + p[1];
    const map = new Map();
    for (const e of edges) {
      const a = key(e[0]), b = key(e[1]);
      if (!map.has(a)) map.set(a, []);
      if (!map.has(b)) map.set(b, []);
      map.get(a).push(b);
      map.get(b).push(a);
    }
    const used = new Set();
    const loops = [];
    for (const e of edges) {
      const start = key(e[0]);
      if (used.has(start)) continue;
      const loop = [];
      let cur = e[0];
      let prev = null;
      let guard = 0;
      while (guard++ < 20000) {
        loop.push(cur);
        const ck = key(cur);
        used.add(ck);
        const nexts = (map.get(ck) || []).filter(k => k !== (prev && key(prev)));
        if (!nexts.length) break;
        const nk = nexts[0];
        const [nx, ny] = nk.split(',').map(Number);
        prev = cur;
        cur = [nx, ny];
        if (key(cur) === start) break;
      }
      if (loop.length > 2) loops.push(loop);
    }
    return loops;
  }

  function chaikin(points, iter) {
    let pts = points;
    for (let k = 0; k < iter; k++) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
        out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
      }
      pts = out;
    }
    return pts;
  }

  function loopPath(loop, n, smooth) {
    const pts = smooth ? chaikin(loop, 3) : loop;
    const scale = 100 / n;
    const off = scale / 2;
    return pts.map((p, i) => {
      const x = (p[0] * scale + off).toFixed(2);
      const y = (p[1] * scale + off).toFixed(2);
      return (i === 0 ? 'M' : 'L') + x + ' ' + y;
    }).join('') + 'Z';
  }

  function renderTerritories() {
    const svg = $('trTerrain');
    if (!svg || !state) return;
    const t = T.territoriesOf(state, true);
    const owners = [];
    for (const o of t.owner) if (o >= 0 && owners.indexOf(o) < 0) owners.push(o);
    let html = '';
    for (const o of owners) {
      const color = ownerColor(o);
      const loops = buildContours(t, o);
      let d = '';
      for (const loop of loops) d += loopPath(loop, t.n, true);
      if (!d) continue;
      html += '<path d="' + d + '" fill="' + color + '" fill-opacity="0.1" fill-rule="evenodd" ' +
        'stroke="' + color + '" stroke-opacity="0.35" stroke-width="0.18"/>';
    }
    svg.innerHTML = html;
  }

  // ---------- левая панель: выбранное поселение ----------
  function renderLeft() {
    const box = $('trLeft');
    if (!box) return;
    const st = selected();
    if (!st) {
      box.innerHTML = '<div class="tr-hint">' +
        '<div class="tr-hint-icon">🪐</div>' +
        '<div>Нажмите на поселение на планете</div>' +
        '<div class="small muted">По краям появятся управление и отчёты.</div>' +
        '</div>';
      return;
    }
    const sn = T.settlementSnapshot(state, st);
    const own = st.owner === 0;
    if (!own) {
      // чужое племя: внутренние дела скрыты, только общие сведения справа
      box.innerHTML = '<div class="tr-hint">' +
        '<div class="tr-hint-icon">👁</div>' +
        '<div>Вы наблюдаете за соседним племенем</div>' +
        '<div class="small muted">Что оно строит, изучает и как распределяет жителей — не видно.</div>' +
        '</div>';
      return;
    }
    let html = '<div class="tr-card">' +
      '<h3>Ваше поселение</h3>' +
      '<div class="tr-settle-name">' + st.name + '</div>' +
      '<div class="tr-row"><span>Население</span><b id="selPop">' + sn.pop + '</b></div>' +
      '<div class="tr-row"><span>Дети</span><b id="selKids">' + sn.children + '</b></div>' +
      '<div class="tr-row"><span>Жильё</span><b id="selHouse">' + sn.housing + '</b></div>' +
      '<div class="tr-row"><span>Счастье</span><b id="selHappy">' + sn.happiness + '</b></div>' +
      '<div class="tr-row"><span>Эффективность</span><b id="selEff">' + sn.eff + '%</b></div>' +
      '</div>';

    const groups = [
      { name: 'Еда', keys: ['plants', 'meat', 'water', 'salt'] },
      { name: 'Материалы', keys: ['wood', 'stone', 'hide', 'leather'] },
      { name: 'Снаряжение', keys: ['clothes', 'shoes', 'weapons', 'tools'] },
      { name: 'Металл и деньги', keys: ['ore', 'copper', 'coins', 'fcoins', 'dishes', 'scrap'] }
    ];
    html += '<div class="tr-card"><h3>Ресурсы</h3>';
    for (const grp of groups) {
      let rows = '';
      for (const k of grp.keys) {
        const def = T.RES[k];
        if (!def) continue;
        const v = st.res[k] || 0;
        const rate = k === 'plants' ? sn.plantsRate : k === 'meat' ? sn.meatRate
          : k === 'salt' ? sn.saltRate : k === 'water' ? sn.waterRate : null;
        const cap = sn.caps[k];
        const always = k === 'plants' || k === 'meat' || k === 'water' || k === 'wood' || k === 'stone';
        let hidden = v <= 0 && !always;
        if (k === 'ore' || k === 'copper') hidden = v <= 0;
        if (k === 'coins') hidden = v <= 0;
        if (hidden) continue;
        let tip = '';
        if (k === 'water') {
          tip = ' title="Работы: +' + sn.waterFromJobs + '/ч (по ' + sn.waterPerWorker +
            '/ч с человека), жители пьют: −' + sn.waterUse + '/ч"';
        } else if (k === 'plants') {
          tip = ' title="Собирательство минус еда жителей"';
        } else if (k === 'meat') {
          tip = ' title="Охота и рыболовство минус еда жителей"';
        } else if (k === 'salt') {
          tip = ' title="Соль тратится понемногу, даёт счастье и ценится в торговле"';
        }
        const rateStr = rate != null
          ? '<span class="tr-rate ' + (rate >= 0 ? 'pos' : 'neg') + '" id="rate-' + k + '"' + tip + '>' +
            (rate >= 0 ? '+' : '') + rate.toFixed(1) + '/ч</span>'
          : '';
        const capStr = cap != null ? '<span class="tr-cap">/' + cap + '</span>' : '';
        rows += '<div class="tr-res" id="res-row-' + k + '">' +
          '<span>' + def.icon + ' ' + def.name + '</span>' +
          '<span><b id="res-' + k + '">' + fmtRes(v) + '</b>' + capStr + rateStr + '</span></div>';
      }
      if (rows) {
        html += '<div class="tr-res-group"><span>' + grp.name + '</span></div>' + rows;
      }
    }
    html += '</div>';

    if (sn.toolsNeed > 0) {
      html += '<div class="small muted tr-tools">🪓 Инструменты в руках: ' + sn.toolsIssued + ' / ' + sn.toolsNeed +
        (sn.toolsIssued < sn.toolsNeed ? ' · часть работает без инструмента' : '') + '</div>';
    }

    if (sn.build) {
      const def = T.BUILDINGS[sn.build.key];
      html += '<div class="tr-card"><h3>Стройка</h3>' +
        '<div class="tr-row"><span>' + def.icon + ' ' + def.name + '</span><b id="leftBuildPct">' +
        Math.round(sn.build.progress * 100) + '%</b></div></div>';
    }

    box.innerHTML = html;
  }

  // ---------- правая панель: управление ----------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRight() {
    const box = $('trRight');
    if (!box) return;
    const st = selected();
    if (!st) { box.innerHTML = ''; return; }

    if (st.owner !== 0 || st.managed) {
      box.innerHTML = renderManaged(st);
      return;
    }

    let html = '<div class="tr-tabs">' +
      '<button class="tr-tab' + (rightTab === 'jobs' ? ' on' : '') + '" data-rtab="jobs">🛠 Работы</button>' +
      '<button class="tr-tab' + (rightTab === 'build' ? ' on' : '') + '" data-rtab="build" id="tabBuild">🏗 Стройка' +
      (st.build ? ' · ' + Math.round(st.build.progress * 100) + '%' : '') + '</button>' +
      '</div>';
    html += rightTab === 'build' ? renderBuildTab(st) : renderJobsTab(st);
    box.innerHTML = html;
  }


  function renderJobsTab(st) {
    const s = state;
    const idle = Math.max(0, T.freeWorkers(st) - (st.build ? st.build.workers : 0));
    let html = '<div class="tr-card"><h3>Работы</h3>' +
      '<div class="tr-free">Свободных: <b id="freeN">' + idle + '</b> из ' + st.pop + '</div>' +
      '<div class="tr-joblist">';

    for (const j of T.JOBS) {
      if (j.key === 'explore' || j.key === 'research') continue; // эти — в нижней панели науки
      if (j.key === 'nuggets' && !T.knows(s, 0, 'nuggets')) continue; // сначала надо догадаться
      if (j.key === 'salt' && T.jobCap(s, st, 'salt') <= 0 && (st.jobs.salt || 0) === 0) continue;
      if (j.building && !(st.buildings[j.building] > 0)) continue;
      const n = st.jobs[j.key] || 0;
      const cap = T.jobCap(s, st, j.key);
      const locked = false;
      const info = jobInfo(s, st, j.key);
      html += '<div class="tr-job' + (locked ? ' locked' : '') + '" title="' + esc(info) + '">' +
        '<span class="tr-job-name">' + j.icon + ' ' + j.name + (locked ? ' 🔒' : '') + '</span>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
        '" data-job="' + j.key + '"' + (locked || cap <= 0 ? ' disabled' : '') + '>' +
        '<b class="tr-job-n" id="job-n-' + j.key + '">' + n + '</b>' +
        '</div>';
    }
    html += '</div>';

    if ((st.buildings.tanner || 0) > 0) {
      html += '<div class="tr-craft">' +
        '<div class="tr-craft-top"><span>🟫 Кожевня</span><b>' + (st.jobs.tanner || 0) + '</b></div>' +
        '<div class="tr-modes">' +
        '<button class="tr-mode' + (st.tannerMode === 'hide' ? ' on' : '') + '" data-tmode="hide" title="Шкуры → кожа">Шкуры</button>' +
        '<button class="tr-mode' + (st.tannerMode === 'clothes' ? ' on' : '') + '" data-tmode="clothes" title="Кожа → одежда: жители довольны">Одежда</button>' +
        '<button class="tr-mode' + (st.tannerMode === 'shoes' ? ' on' : '') + '" data-tmode="shoes" title="Кожа → обувь: +5% эффективности">Обувь</button>' +
        '</div></div>';
    }

      if ((st.buildings.workshop || 0) > 0) {
      const canBow = T.knows(s, 0, 'bowSpear');
      const canTools = T.knows(s, 0, 'stoneTools');
      html += '<div class="tr-craft">' +
        '<div class="tr-craft-top"><span>🛠 Мастерская</span><b>' + (st.jobs.master || 0) + '</b></div>' +
        '<div class="tr-modes">' +
        '<button class="tr-mode' + (st.masterMode === 'spear' ? ' on' : '') + '" data-mode="spear" title="Копьё: охота даёт больше кожи">Копьё</button>' +
        '<button class="tr-mode' + (st.masterMode === 'bow' ? ' on' : '') + '" data-mode="bow"' +
        (canBow ? ' title="Лук: охота даёт +50% мяса"' : ' disabled title="Сначала изучите лук"') + '>Лук</button>' +
        '</div><div class="tr-modes">' +
        '<button class="tr-mode' + (st.masterMode === 'hoe' ? ' on' : '') + '" data-mode="hoe"' +
        (canTools ? ' title="Мотыга: инструмент для поля"' : ' disabled title="Сначала изучите каменные инструменты"') + '>Мотыга</button>' +
        '<button class="tr-mode' + (st.masterMode === 'axe' ? ' on' : '') + '" data-mode="axe"' +
        (canTools ? ' title="Топор: +30% дерева"' : ' disabled title="Сначала изучите каменные инструменты"') + '>Топор</button>' +
        '<button class="tr-mode' + (st.masterMode === 'pick' ? ' on' : '') + '" data-mode="pick"' +
        (canTools ? ' title="Кирка: +30% камня"' : ' disabled title="Сначала изучите каменные инструменты"') + '>Кирка</button>' +
        '<button class="tr-mode' + (st.masterMode === 'knife' ? ' on' : '') + '" data-mode="knife"' +
        (canTools ? ' title="Нож: +30% кожевнику"' : ' disabled title="Сначала изучите каменные инструменты"') + '>Нож</button>' +
        '</div></div>';
    }

    if ((st.buildings.kuznya || 0) > 0) {
      const canWare = T.knows(s, 0, 'copperWare');
      const canCoins = T.knows(s, 0, 'coins');
      html += '<div class="tr-craft">' +
        '<div class="tr-craft-top"><span>🔨 Кузня</span><b>' + (st.jobs.smith || 0) + '</b></div>' +
        '<div class="tr-modes">' +
        '<button class="tr-mode' + (st.smithMode === 'tools' ? ' on' : '') + '" data-smode="tools" title="Медные инструменты: прочнее камня">Инструменты</button>' +
        '<button class="tr-mode' + (st.smithMode === 'weapons' ? ' on' : '') + '" data-smode="weapons" title="Медное оружие">Оружие</button>' +
        '<button class="tr-mode' + (st.smithMode === 'coins' ? ' on' : '') + '" data-smode="coins"' +
        (canCoins ? ' title="Монеты: жители получают плату и покупают одежду"' : ' disabled title="Сначала изучите монеты"') +
        '>Монеты</button>' +
        '<button class="tr-mode' + (st.smithMode === 'dishes' ? ' on' : '') + '" data-smode="dishes"' +
        (canWare ? ' title="Посуда: +1 к лимитам еды и воды за штуку"' : ' disabled title="Сначала изучите медную посуду"') +
        '>Посуда</button>' +
        '</div></div>';
    }

    if ((st.buildings.smelter || 0) > 0) {
      if (st.smelt.mastery >= 1) {
        html += '<div class="tr-row tr-smelt-done"><span>🔥 Плавильня</span><b>освоена</b></div>';
      } else {
        html += '<div class="tr-smelt">' +
          '<div class="tr-row"><span>🔥 Плавильня</span><b id="smeltPct">' +
          Math.round(st.smelt.mastery * 100) + '%</b></div>' +
          '<div class="tr-bar"><i id="smeltBar" style="width:' + (st.smelt.mastery * 100) + '%"></i></div>' +
          '<div class="small muted" id="smeltInfo">Мастер учится: самородки и дерево уходят, медь пока не выходит.</div>' +
          '</div>';
      }
    }

    html += '</div>';
    return html;
  }

  function renderBuildTab(st) {
    const s = state;
    let html = '<div class="tr-card"><h3>Стройка</h3>';
    if (st.build) {
      const def = T.BUILDINGS[st.build.key];
      const free = T.freeWorkers(st);
      html += '<div class="tr-row"><span>' + def.icon + ' ' + def.name + '</span>' +
        '<b id="buildPct">' + Math.round(st.build.progress * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="buildBar" style="width:' + (st.build.progress * 100) + '%"></i></div>' +
        '<div class="tr-job-top" style="margin-top:8px"><span>Людей на стройке</span><b id="buildWorkersN">' +
        st.build.workers + '</b></div>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(1, free) + '" step="1" value="' +
        Math.min(st.build.workers, free) + '" data-build="1">' +
        '<div class="small muted" id="buildEta">' + buildEta(st) + '</div>';
    } else {
      for (const key in T.BUILDINGS) {
        const def = T.BUILDINGS[key];
        const count = st.buildings[key] || 0;
        const known = !def.tech || T.knows(s, 0, def.tech);
        if (!known && count === 0) continue; // о постройке ещё не знаем
        if (count >= def.max) {
          html += '<div class="tr-build-row tr-build-done">' +
            '<div class="tr-build-main"><div class="tr-build-name">' + def.icon + ' ' + def.name + '</div></div>' +
            '<span class="tr-count">' + count + ' / ' + def.max + '</span>' +
            '</div>';
          continue;
        }
        const chk = T.canBuild(s, st.id, key);
        const cost = Object.keys(def.cost).map(k => T.RES[k].icon + ' ' + def.cost[k]).join(' ');
        const hard = !chk.ok && !/^Не хватает/.test(chk.why);
        html += '<div class="tr-build-row">' +
          '<div class="tr-build-main">' +
          '<div class="tr-build-name">' + def.icon + ' ' + def.name + '</div>' +
          '<div class="small muted">' + cost + ' · ' + T.buildHours(key, 1).toFixed(0) + ' ч (1 чел.)</div>' +
          (hard ? '<div class="tr-lock">' + esc(chk.why) + '</div>' : '') +
          '</div>' +
          '<span class="tr-count">' + count + '</span>' +
          '<button class="tr-btn' + (chk.ok ? ' primary' : '') + '" data-build-start="' + key + '"' +
          (chk.ok ? '' : ' disabled title="' + esc(chk.why) + '"') + '>+</button>' +
          '</div>';
      }
      if ((st.buildings.dwelling || 0) > 0 && T.knows(s, 0, 'warmHouses')) {
        const chk = T.canInsulate(s, st.id);
        const cost = Object.keys(T.INSULATE_COST).map(k => T.RES[k].icon + ' ' + T.INSULATE_COST[k]).join(' ');
        html += '<div class="tr-insulate">' +
          '<div class="tr-build-main">' +
          '<div class="tr-build-name">🔥 Утеплить жилище</div>' +
          '<div class="small muted">' + cost + ' · тёплые дома не появляются сами</div>' +
          (chk.ok ? '' : '<div class="tr-lock">' + esc(chk.why) + '</div>') +
          '</div>' +
          '<span class="tr-count">' + (st.insulated || 0) + ' / ' + (st.buildings.dwelling || 0) + '</span>' +
          '<button class="tr-btn" data-insulate="1"' + (chk.ok ? '' : ' disabled title="' + esc(chk.why) + '"') + '>+</button>' +
          '</div>';
      }
      if (T.knows(s, 0, 'settle')) {
        const fchk = T.canFound(s, st.id);
        const foundedCount = T.settlements(s).filter(x => x.owner === 0 && x.managed).length;
        html += '<div class="tr-insulate tr-found">' +
          '<div class="tr-build-main">' +
          '<div class="tr-build-name">🏕 Основать поселение · ' + foundedCount + ' / ' + T.CFG.MAX_FOUNDED + '</div>' +
          '<div class="small muted">Нужно 6 жителей и жильё на 75%' +
          (T.knows(s, 0, 'chiefs') ? ' · вождь возьмёт управление' : ' · управлять будете вы') + '</div>' +
          (fchk.ok ? '' : '<div class="tr-lock">' + esc(fchk.why) + '</div>') +
          '</div>' +
          '<button class="tr-btn" data-found="1"' + (fchk.ok ? '' : ' disabled title="' + esc(fchk.why) + '"') + '>+</button>' +
          '</div>';
      }
      if (!st.managed && T.knows(s, 0, 'chiefs')) {
        html += '<div class="tr-insulate">' +
          '<div class="tr-build-main">' +
          '<div class="tr-build-name">👑 Передать вождю</div>' +
          '<div class="small muted">Дальше поселением управляет ИИ, вы задаёте вектор</div>' +
          '</div>' +
          '<button class="tr-btn" data-manage="1">→</button>' +
          '</div>';
      }
    }
    html += '</div>';
    return html;
  }

  const VECTORS = [
    { key: 'balanced', label: 'Баланс', icon: '⚖' },
    { key: 'food', label: 'Еда', icon: '🍖' },
    { key: 'build', label: 'Стройка', icon: '🧱' },
    { key: 'science', label: 'Наука', icon: '📖' }
  ];

  const STYLE_NAMES = { hunter: 'Охотники', farmer: 'Земледельцы', builder: 'Строители', scholar: 'Книжники', trader: 'Торговцы' };

  function renderManaged(st) {
    const own = st.owner === 0;
    const sn = T.settlementSnapshot(state, st);
    let html = '<div class="tr-card"><h3>' + st.name + (own ? ' · под ИИ' : '') + '</h3>' +
      '<div class="small muted">' + (own
        ? 'Поселением управляет ИИ. Вы задаёте вектор развития и смотрите.'
        : 'Живёт своей жизнью. Видно только общее.') + '</div>' +
      '<div class="tr-row"><span>Население</span><b id="obsPop">' + st.pop + '</b></div>' +
      '<div class="tr-row"><span>Жильё</span><b id="obsHouse">' + T.housingOf(st) + '</b></div>' +
      '<div class="tr-row"><span>Счастье</span><b>' + sn.happiness + '</b></div>' +
      (!own && sn.aiStyle ? '<div class="tr-row"><span>Нрав</span><b>' + (STYLE_NAMES[sn.aiStyle] || sn.aiStyle) + '</b></div>' : '') +
      '</div>';

    if (!own) {
      const rel = T.relation(state, st.owner);
      html += '<div class="tr-card"><h3>Отношение</h3>' +
        '<div class="tr-row"><span>' + st.name + ' к вам</span><b>' + rel + ' / 100</b></div>' +
        '<div class="tr-bar"><i style="width:' + rel + '%"></i></div>' +
        '<div class="small muted">Растёт от торговли, падает от слежки и набегов.</div></div>';
    }

    if (own) {
      html += '<div class="tr-card"><h3>Вектор развития</h3>' +
        '<div class="tr-modes tr-vectors">' + VECTORS.map(v =>
          '<button class="tr-mode' + (st.vector === v.key ? ' on' : '') + '" data-vector="' + v.key + '">' +
          v.icon + ' ' + v.label + '</button>').join('') + '</div>' +
        '<div class="small muted">ИИ сам решает, как этого достичь.</div></div>';
      return html;
    }

    // торговля с соседом
    html += '<div class="tr-card"><h3>Торговля</h3>';
    if (T.tradeAllowed(state)) {
      const f = Math.floor(st.res.coins || 0);
      const mine = Math.floor(T.capital(state).res.fcoins || 0);
      html += '<div class="small muted">У соседа монет: <b>' + f + '</b> · у вас чужих монет: <b>' + mine + '</b></div>';
      const off = T.tradeOffers(state, st.id);
      if (off.wants.length) {
        html += '<div class="tr-trade-head">Соседу нужно — продайте</div>';
        html += off.wants.map(o => '<button class="tr-btn tr-trade" data-trade="sell:' + o.key + ':' + o.qty + '">' +
          o.icon + ' ' + o.qty + ' ' + o.name + ' → <b>' + o.price + '</b> 💰</button>').join('');
      }
      if (off.sells.length) {
        html += '<div class="tr-trade-head">Сосед продаёт — купите</div>';
        html += off.sells.map(o => '<button class="tr-btn tr-trade" data-trade="buy:' + o.key + ':' + o.qty + '">' +
          o.icon + ' ' + o.qty + ' ' + o.name + ' ← <b>' + o.price + '</b> 🪙</button>').join('');
      }
      if (!off.wants.length && !off.sells.length) {
        html += '<div class="small muted">Соседу пока нечего предложить: запасы в норме или не хватает монет.</div>';
      }
    } else {
      html += '<div class="small muted">Откроется, когда оба племени освоят монеты. До монет вещи передаются даром.</div>';
    }
    html += '</div>';

    // слежка разведчиков
    const scouting = state.scout && state.scout.sid === st.id;
    html += '<div class="tr-card"><h3>Разведка соседа</h3>' +
      '<div class="small muted">Разведчики могут подсмотреть технологии соседа.</div>' +
      (scouting
        ? '<div class="tr-row"><span>Прогресс</span><b>' + Math.round(state.scout.progress / 8 * 100) + '%</b></div>' +
          '<div class="tr-bar"><i style="width:' + Math.min(100, state.scout.progress / 8 * 100) + '%"></i></div>' +
          '<button class="tr-btn" data-scout="stop">Прекратить</button>'
        : '<button class="tr-btn" data-scout="start">Следить</button>') +
      '</div>';
    return html;
  }

  function jobInfo(s, st, key) {
    switch (key) {
      case 'food': return '🌿 до 2/ч еды и 0.2/ч мяса с человека (зимой меньше)';
      case 'salt': return '🧂 залежи 0.5/ч, выпаривание из воды 0.12/ч';
      case 'water': {
        const well = (st.buildings.well || 0) > 0 ? ' · колодец: 6/ч с человека' : ' · колодец ускорит';
        return '💧 до 4/ч с человека' + well;
      }
      case 'wood': return '🌲 до 1.2/ч с человека';
      case 'stone': return '⛰ до 1/ч с человека';
      case 'hunt': {
        const armed = T.knows(s, 0, 'bowSpear') ? 'лук/копьё' : 'копьё';
        return '🏹 охота доступна сразу · с оружием (' + armed + ') сильнее';
      }
      case 'tanner': {
        const m = { hide: 'шкуры → кожа', clothes: 'кожа → одежда', shoes: 'кожа → обувь' }[st.tannerMode] || '';
        return '🟫 ' + m + (T.knows(s, 0, 'tanning') ? ' · дубление: +50%' : '') +
          (st.masterMode === 'knife' && (st.res.tools || 0) > 0 ? ' · нож: +30%' : '');
      }
      case 'farm': return '🌾 поле: до 1.6 еды с человека, нужны инструменты (зимой 0)';
      case 'hoe': return '🪏 мотыга = каменный инструмент · дерево + камень';
      case 'master': {
        const m = {
          bow: '🏹 лук: охота +50% мяса',
          spear: '🏹 копьё: охота +80% кожи',
          axe: '🪓 топор: +30% дерева',
          pick: '⛏ кирка: +30% камня',
          knife: '🔪 нож: +30% кожевнику',
          hoe: '🪏 мотыга для поля'
        }[st.masterMode] || '';
        return m + (st.masterMode === 'spear' || st.masterMode === 'bow' || st.masterMode === 'hoe'
          ? ' (дерево)' : ' (дерево + камень)');
      }
      case 'smith': {
        const m = { tools: 'медные инструменты', weapons: 'медное оружие', coins: 'монеты', dishes: 'медная посуда' }[st.smithMode] || '';
        return '🔨 ' + m + ' · медь + дерево';
      }
      case 'explore': return '🔭 открывает поверхность и воду · ваше племя';
      case 'research': return '📖 время на изучение · ваше племя';
      case 'nuggets': {
        const kn = T.knowledgeOf(s, 0);
        const left = kn.deposits && kn.deposits.copper ? Math.round(kn.deposits.copper) : 0;
        return '🪙 1.2 самородков/ч с человека · осталось: ' + left;
      }
      case 'smelter': return '🔥 самородки + дерево → медь';
      default: return '';
    }
  }

  function buildEta(st) {
    if (!st.build) return '';
    if (!st.build.workers) return 'Стройка стоит: назначьте людей.';
    const total = T.buildHours(st.build.key, st.build.workers);
    const left = (1 - st.build.progress) * total;
    return 'Осталось ~' + left.toFixed(1) + ' ч';
  }

  // ---------- древо знаний ----------
  function treeOpen() {
    const box = $('trTree');
    if (!box) return;
    box.classList.remove('hidden');
    renderTree();
  }

  function treeClose() {
    const box = $('trTree');
    if (box) box.classList.add('hidden');
  }

  function renderTree() {
    const body = $('trTreeBody');
    if (!body || !state) return;
    const s = state;
    const kn = T.myKnowledge(s);
    const era = T.snapshot(s).eraName;
    setText('trTreeEra', era);

    const byTier = {};
    for (const key of Object.keys(T.IDEAS)) {
      const idea = T.IDEAS[key];
      if ((idea.era || 0) > s.era) continue;
      const t = idea.tier || 0;
      (byTier[t] = byTier[t] || []).push(key);
    }
    const tiers = Object.keys(byTier).map(Number).sort((a, b) => a - b);
    const tierNames = ['Основы', 'Развитие', 'Мастерство', 'Ремесло', 'Быт', 'Обмен'];
    let html = '';
    const sn = T.snapshot(s);
    const goalsBox = $('trTreeGoals');
    if (goalsBox) {
      if (s.era === 0) {
        const goals = sn.goals || [];
        const done = goals.filter(g => g.done).length;
        goalsBox.innerHTML = '<span class="tr-goals-head">Цель эпохи ' + done + '/' + goals.length + '</span>' +
          goals.map(g => '<span class="tr-goal' + (g.done ? ' on' : '') + '">' +
            (g.done ? '✓' : '○') + ' ' + esc(g.text) + '</span>').join('');
      } else {
        goalsBox.innerHTML = '<span class="tr-goals-head">Эпоха: ' + sn.eraName + '</span>';
      }
    }
    for (const t of tiers) {
      html += '<div class="rt-col" data-tier="' + t + '">' +
        '<div class="rt-col-head">' + (tierNames[t] || ('Ярус ' + (t + 1))) + '</div>';
      for (const key of byTier[t]) {
        const idea = T.IDEAS[key];
        const st = T.ideaState(s, key, 0);
        const known = T.ideaKnown(s, key, 0) || st.state === 'done';
        if (!known) {
          html += '<div class="rt-node state-fog" title="Скрыто туманом: сначала развейте предыдущие знания">' +
            '<span class="rt-ico">❓</span>' +
            '<span class="rt-text"><b>???</b><span class="rt-meta">неизвестно</span></span></div>';
          continue;
        }
        const cost = Object.keys(idea.cost).map(k => T.RES[k].icon + Math.ceil(idea.cost[k])).join(' ');
        const cls = 'rt-node type-' + (idea.type || 'tech') + ' state-' + st.state;
        html += '<button class="' + cls + '" data-idea="' + key + '" title="' + esc(idea.desc + ' · ' + idea.reason) + '">' +
          '<span class="rt-ico">' + idea.icon + '</span>' +
          '<span class="rt-text"><b>' + idea.name + '</b>' +
          '<span class="rt-meta">' + cost + ' · ' + idea.hours + ' ч</span></span>' +
          '<span class="rt-state">' +
          (st.state === 'done' ? '✓' : st.state === 'busy' ? '…' : st.state === 'locked' ? '🔒' : '') +
          '</span></button>';
        if (st.state === 'busy') {
          const pct = Math.round(kn.research.progress / kn.research.need * 100);
          html += '<div class="rt-progress"><i style="width:' + pct + '%"></i></div>';
        }
        if (st.state === 'locked' && st.why) {
          html += '<div class="rt-why">' + esc(st.why) + '</div>';
        }
      }
      html += '</div>';
    }
    body.innerHTML = html;

    const avail = T.availableIdeas(s, 0);
    if (kn.research) {
      const idea = T.IDEAS[kn.research.key];
      setText('trTreeFoot', 'Идёт исследование: ' + idea.name + ' · ' +
        Math.round(kn.research.progress / kn.research.need * 100) + '%' +
        (T.snapshot(s).researchers > 0 ? '' : ' · назначьте исследователей'));
    } else {
      setText('trTreeFoot', avail.length
        ? 'Можно начать: ' + avail.length + '. Нажмите карточку, чтобы исследовать.'
        : 'Новых идей пока нет.');
    }

    drawTreeLinks();
    setTimeout(drawTreeLinks, 0);
  }

  function drawTreeLinks() {
    const body = $('trTreeBody');
    const svg = $('trTreeLinks');
    const canvas = $('trTreeCanvas');
    if (!body || !svg || !canvas || body.closest('.hidden')) return;
    const base = canvas.getBoundingClientRect();
    const w = canvas.scrollWidth;
    const h = canvas.scrollHeight;
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    let paths = '';
    for (const key of Object.keys(T.IDEAS)) {
      const idea = T.IDEAS[key];
      if (!idea.needs || !T.IDEAS[idea.needs]) continue;
      const from = body.querySelector('[data-idea="' + idea.needs + '"]');
      const to = body.querySelector('[data-idea="' + key + '"]');
      if (!from || !to) continue;
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const x1 = a.right - base.left;
      const y1 = a.top + a.height / 2 - base.top;
      const x2 = b.left - base.left;
      const y2 = b.top + b.height / 2 - base.top;
      const mid = Math.max(14, Math.abs(x2 - x1) * 0.45);
      paths += '<path d="M' + x1 + ' ' + y1 + ' C' + (x1 + mid) + ' ' + y1 + ' ' +
        (x2 - mid) + ' ' + y2 + ' ' + x2 + ' ' + y2 + '"/>';
    }
    svg.innerHTML = paths;
  }

  // ---------- разведка ----------
  function scoutOpen() {
    const box = $('trScout');
    if (!box) return;
    box.classList.remove('hidden');
    renderScout();
  }

  function scoutClose() {
    const box = $('trScout');
    if (box) box.classList.add('hidden');
  }

  function renderScout() {
    const box = $('trScoutBody');
    if (!box || !state) return;
    const s = state;
    const sn = T.snapshot(s);
    const cap = T.capital(s);
    const kn = T.myKnowledge(s);
    const n = cap.jobs.explore || 0;
    const capN = T.jobCap(s, cap, 'explore');
    const layer = sn.layer;
    const waterNext = layer && layer.key === 'water';
    const scouting = !!s.scout;
    const scoutTarget = scouting ? T.settlement(s, s.scout.sid) : null;

    let html = '<div class="tr-card"><h3>Разведчики · одна полоса на планету</h3>' +
      '<div class="tr-sci tr-sci-one">' +
      '<span class="tr-sci-label">🔭 Разведчики</span>' +
      '<input class="tr-slider" type="range" min="0" max="' + Math.max(capN, n) + '" step="1" value="' + n +
      '" data-job="explore">' +
      '<b id="job-n-explore">' + n + '</b>' +
      '<span class="tr-sci-total">всего ' + sn.explorers + '</span></div>' +
      '<div class="small muted">Сюда идут разведчики из всех ваших поселений, включая поселения под ИИ.</div>' +
      '</div>';

    html += '<div class="tr-card"><h3>Задачи</h3>';

    html += '<div class="tr-task">' +
      '<div class="tr-task-main"><b>🗺 Исследовать местность</b>' +
      '<div class="small muted">' + (layer && layer.era <= s.era
        ? layer.name + ' · ' + Math.round(sn.layerProgress * 100) + '%'
        : 'Планета изучена') + '</div></div>' +
      '<span class="tr-task-state' + (scouting ? '' : ' on') + '">' + (scouting ? '—' : 'идёт') + '</span>' +
      '</div>';

    html += '<div class="tr-task">' +
      '<div class="tr-task-main"><b>💧 Исследовать водоёмы</b>' +
      '<div class="small muted">' + (waterNext
        ? 'Следующий этап: река и озеро'
        : (kn.found.water ? 'Вода уже разведана' : 'Сначала изучите местность до воды')) + '</div></div>' +
      '<span class="tr-task-state' + (waterNext ? ' on' : '') + '">' + (waterNext ? 'доступно' : '—') + '</span>' +
      '</div>';

    const firstOther = T.settlements(s).find(x => x.owner !== 0);
    const scoutPick = scoutTarget || firstOther;
    html += '<div class="tr-task">' +
      '<div class="tr-task-main"><b>👁 Следить за соседом</b>' +
      '<div class="small muted">' + (scoutTarget
        ? scoutTarget.name + ' · ' + Math.round(s.scout.progress / 8 * 100) + '%'
        : (firstOther ? 'Подсмотреть технологии соседа' : 'Соседей нет')) + '</div>' +
      (scouting ? '<div class="tr-bar"><i style="width:' + Math.min(100, s.scout.progress / 8 * 100) + '%"></i></div>' : '') +
      '</div>' +
      (scouting
        ? '<button class="tr-btn" data-scout="stop">Стоп</button>'
        : '<button class="tr-btn" data-scout="start" data-scout-id="' + (scoutPick ? scoutPick.id : '') + '"' +
          (scoutPick ? '' : ' disabled') + '>Следить</button>') +
      '</div>';

    html += '</div>';
    box.innerHTML = html;
  }

  // ---------- подсказка «что дальше» ----------
  function nextHint(s) {
    const kn = T.myKnowledge(s);
    const st = T.capital(s);
    if (!st) return '';
    const sn = T.snapshot(s);
    if (sn.eraReady) return 'Цель эпохи выполнена: скоро племя вступит в эпоху Металлов.';
    if (!kn.done.mining && sn.era >= 1) {
      return 'Совет: изучите «Горное дело» — откроется шахта.';
    }
    if (!(st.buildings.well > 0) && kn.done.wellDig && T.canBuild(s, st.id, 'well').ok) {
      return 'Совет: постройте колодец — водовозы будут приносить больше воды.';
    }
    if (T.canFound(s, st.id).ok) {
      return 'Совет: жильё заполнено — можно основать новое поселение.';
    }
    if (!kn.done.coins && kn.done.copperForging && (st.res.copper || 0) >= 1) {
      return 'Совет: изучите «Монеты» — кузнец начнёт чеканить плату жителям.';
    }
    if (!kn.done.copperForging && kn.done.copperSmelt && (st.res.copper || 0) >= 1) {
      return 'Совет: изучите «Ковку меди» — откроется кузня.';
    }
    if (kn.done.nuggets && (st.res.ore || 0) > 0 && !kn.done.copperSmelt) {
      return 'Совет: самородки есть — изучите «Плавку меди».';
    }
    if (!kn.done.settle && totalHomes(st) >= 8) {
      return 'Совет: изучите «Расселение», чтобы основывать новые поселения.';
    }
    if (!kn.done.storage && (st.res.wood || 0) > 20) {
      return 'Совет: изучите «Склад» — лимиты запасов вырастут.';
    }
    return '';
  }

  function totalHomes(st) {
    return st.buildings ? (st.buildings.dwelling || 0) : 0;
  }

  // ---------- нижняя панель: исследования и хроника ----------
  function researchStalled(s) {
    const kn = T.myKnowledge(s);
    if (!kn.research) return false;
    const idea = T.IDEAS[kn.research.key];
    const cap = T.capital(s);
    for (const k in idea.cost) {
      const perHour = idea.cost[k] * 0.75 / idea.hours;
      if ((cap.res[k] || 0) + 1e-9 < perHour) return true;
    }
    return false;
  }

  function researchStatus(s) {
    if (!T.myKnowledge(s).research) return { text: '', cls: '' };
    if (T.snapshot(s).researchers <= 0) return { text: 'назначьте исследователей', cls: 'warn' };
    if (researchStalled(s)) return { text: 'не хватает ресурсов', cls: 'warn' };
    return { text: 'идёт работа', cls: 'ok' };
  }

  function renderBottom() {
    const box = $('trBottom');
    if (!box) return;
    const s = state;
    const kn = T.myKnowledge(s);
    const sn = T.snapshot(s);
    const sel = selected();
    const sci = sel && sel.owner === 0 ? sel : T.capital(s);
    const goals = sn.goals || [];
    const goalsDone = goals.filter(g => g.done).length;
    let html = '<div class="tr-card tr-research">' +
      '<h3>Исследования · вашего племени</h3>' +
      '<div class="tr-era">Эпоха: ' + sn.eraName + ' · ' + sn.eraNote.toLowerCase() +
      (s.era === 0 ? ' · цель ' + goalsDone + '/' + goals.length : '') + '</div>' +
      scienceRow(sci);

    if (s.era === 0) {
      const next = goals.find(g => !g.done);
      if (next) {
        html += '<div class="tr-hintline" style="margin:0 0 4px">Следующая цель: ' + esc(next.text) + '</div>';
      }
    }

    html += '<div class="tr-layer">' +
      '<div class="tr-row"><span>Разведка планеты · ваше племя</span><b id="layerPct">0%</b></div>' +
      '<div class="tr-bar"><i id="layerBar" style="width:0%"></i></div>' +
      '<div class="small muted" id="layerInfo"></div>' +
      '<div class="tr-notes"><span id="waterInfo"></span><span id="saltInfo"></span><span id="depositInfo"></span></div></div>';

    if (kn.research) {
      const idea = T.IDEAS[kn.research.key];
      const st = researchStatus(s);
      html += '<div class="tr-row" style="margin-top:8px"><span>' + idea.icon + ' ' + idea.name + '</span>' +
        '<b id="resPct">' + Math.round(kn.research.progress / kn.research.need * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="resBar" style="width:' + (kn.research.progress / kn.research.need * 100) + '%"></i></div>' +
        '<div class="small muted" style="margin-top:6px">Исследователи: <b id="researchersN">' +
        sn.researchers + '</b> · <span id="resStatus" class="tr-status ' + st.cls + '">' +
        st.text + '</span></div>';
    } else {
      html += '<div class="tr-row" style="margin-top:8px"><span class="muted">Исследование не выбрано — откройте древо знаний</span></div>';
    }

    const avail = T.availableIdeas(s, 0);
    html += '<div class="tr-tree-cta">' +
      '<button class="tr-btn primary tr-tree-open" id="trOpenTree">🌳 Древо знаний</button>' +
      '<button class="tr-btn tr-scout-open" id="trOpenScout">🔭 Разведка</button>' +
      '<span class="small muted" id="treeAvail">' +
      (kn.research ? 'идёт работа' : (avail.length ? 'доступно идей: ' + avail.length : 'новых идей нет')) +
      '</span></div>';

    html += '<div class="tr-hintline" id="nextHint">' + esc(nextHint(s)) + '</div>';

    html += '</div>';

    html += '<div class="tr-card tr-chronicle"><h3>Хроника</h3>' +
      '<div class="tr-log" id="trLogBox">' +
      s.chronicle.slice(-14).reverse().map(c =>
        '<div class="tr-log-item"><span>' + c.day + ' дн.</span> ' + c.text + '</div>').join('') +
      '</div></div>';

    box.innerHTML = html;
    updateLayer();
  }

  function scienceRow(st) {
    const n = st.jobs.research || 0;
    const cap = T.jobCap(state, st, 'research');
    const total = T.snapshot(state).researchers;
    return '<div class="tr-sci tr-sci-one">' +
      '<span class="tr-sci-label" title="' + esc(jobInfo(state, st, 'research')) + '">📖 Исследователи</span>' +
      '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
      '" data-job="research">' +
      '<b id="job-n-research">' + n + '</b>' +
      '<span class="tr-sci-total">всего ' + total + '</span>' +
      '</div>';
  }

  function updateLayer() {
    const s = state;
    const sn = T.snapshot(s);
    const kn = T.myKnowledge(s);
    if (!sn.layer) {
      setText('layerPct', '100%');
      setWidth('layerBar', 100);
      setText('layerInfo', 'Планета изучена полностью.');
    } else if (!sn.layerOpen) {
      setText('layerPct', '100%');
      setWidth('layerBar', 100);
      setText('layerInfo', 'Поверхность и вода изучены. Глубже — в следующей эпохе.');
    } else {
      setText('layerPct', Math.round(sn.layerProgress * 100) + '%');
      setWidth('layerBar', sn.layerProgress * 100);
      setText('layerInfo', sn.layer.name + ' · ' + sn.layer.hours + ' ч · этап ' +
        (kn.explore.layer + 1) + ' / ' + sn.layersOpen);
    }
    if (kn.explore.layer > WATER_LAYER) setText('waterInfo', '💧 Вода разведана: река, озеро и рыба.');
    else if (kn.explore.layer === WATER_LAYER) setText('waterInfo', '💧 Ищем воду: река и озеро.');
    else setText('waterInfo', '💧 Вода ещё не разведана.');
    setText('saltInfo', kn.found.salt ? '🧂 Залежи соли на поверхности.' : (kn.found.water ? '🧂 Соль выпариваем из воды — медленно.' : '🧂 Соль ещё не найдена.'));
    if (sn.copper) {
      setText('depositInfo', sn.deposits.copper > 0
        ? '🪙 Самородки меди: ' + sn.deposits.copper
        : '🪙 Запас выработан — река приносит крупинки медленно.');
    } else {
      setText('depositInfo', '🪙 Медь ещё не найдена.');
    }
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }
  function setWidth(id, pct) {
    const el = $(id);
    if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
  }

  // ---------- живое обновление ----------
  function updateLive() {
    if (!state) return;
    const s = state;
    const sn = T.snapshot(s);

    setText('trDay', 'День ' + sn.day);
    setText('trClock', sn.time);
    setText('trSeason', sn.season.icon + ' ' + sn.season.name);

    for (const it of s.planet.settlements) {
      setText('marker-pop-' + it.id, it.pop);
    }

    const st = selected();
    const capSn = T.settlementSnapshot(s, T.capital(s));
    setText('trHappy', '☺ ' + (st ? T.settlementSnapshot(s, st).happiness : capSn.happiness));

    if (st) {
      const ss = T.settlementSnapshot(s, st);
      setText('selPop', ss.pop);
      setText('selKids', ss.children);
      setText('selHouse', ss.housing);
      setText('selHappy', ss.happiness);
      setText('selEff', ss.eff + '%');
      for (const k in T.RES) {
        const v = st.res[k] || 0;
        setText('res-' + k, fmtRes(v));
        const row = $('res-row-' + k);
        if (row && row.style.display === 'none') row.style.display = '';
      }
      setText('rate-plants', (ss.plantsRate >= 0 ? '+' : '') + ss.plantsRate.toFixed(1) + '/ч');
      setText('rate-meat', (ss.meatRate >= 0 ? '+' : '') + ss.meatRate.toFixed(1) + '/ч');
      setText('rate-salt', (ss.saltRate >= 0 ? '+' : '') + ss.saltRate.toFixed(1) + '/ч');
      setText('rate-water', (ss.waterRate >= 0 ? '+' : '') + ss.waterRate.toFixed(1) + '/ч');
      const rp = $('rate-plants'), rm = $('rate-meat'), rs = $('rate-salt'), rw = $('rate-water');
      if (rp) rp.className = 'tr-rate ' + (ss.plantsRate >= 0 ? 'pos' : 'neg');
      if (rm) rm.className = 'tr-rate ' + (ss.meatRate >= 0 ? 'pos' : 'neg');
      if (rs) rs.className = 'tr-rate ' + (ss.saltRate >= 0 ? 'pos' : 'neg');
      if (rw) {
        rw.className = 'tr-rate ' + (ss.waterRate >= 0 ? 'pos' : 'neg');
        rw.title = 'Работы: +' + ss.waterFromJobs + '/ч (по ' + ss.waterPerWorker +
          '/ч с человека), жители пьют: −' + ss.waterUse + '/ч';
      }
      if (ss.build) setText('leftBuildPct', Math.round(ss.build.progress * 100) + '%');

      if (st.owner === 0) {
        for (const j of T.JOBS) {
          setText('job-n-' + j.key, st.jobs[j.key] || 0);
          const input = document.querySelector('[data-job="' + j.key + '"]');
          if (input && document.activeElement !== input) {
            const cap = T.jobCap(s, st, j.key);
            input.max = Math.max(cap, st.jobs[j.key] || 0);
            input.value = st.jobs[j.key] || 0;
            input.disabled = cap <= 0 && (st.jobs[j.key] || 0) === 0;
          }
        }
        setText('obsPop', st.pop);
        setText('obsHouse', T.housingOf(st));
        if (st.build) {
          setText('buildPct', Math.round(st.build.progress * 100) + '%');
          setWidth('buildBar', st.build.progress * 100);
          setText('buildEta', buildEta(st));
          setText('buildWorkersN', st.build.workers);
          const bi = document.querySelector('[data-build="1"]');
          if (bi && document.activeElement !== bi) {
            bi.max = Math.max(1, T.freeWorkers(st));
            bi.value = Math.min(st.build.workers, T.freeWorkers(st));
          }
        }
        setText('tabBuild', '🏗 Стройка' + (st.build ? ' · ' + Math.round(st.build.progress * 100) + '%' : ''));
        setText('freeN', Math.max(0, T.freeWorkers(st) - (st.build ? st.build.workers : 0)));
        if ((st.buildings.smelter || 0) > 0) {
          setText('smeltPct', Math.round(st.smelt.mastery * 100) + '%');
          setWidth('smeltBar', st.smelt.mastery * 100);
          setText('smeltInfo', st.smelt.mastery < 1
            ? 'Мастер учится: самородки и дерево уходят, медь пока не выходит.'
            : 'Плавит медь: нужен работник «Плавка».');
        }
      } else {
        setText('obsPop', st.pop);
        setText('obsHouse', T.housingOf(st));
      }
    }

    // знания выбранного племени (значения вписывает renderObserve)
    if (st && st.owner !== 0) {
      // у соседа знаний не показываем
    }

    // исследования игрока
    const kn = T.myKnowledge(s);
    if (kn.research) {
      setText('resPct', Math.round(kn.research.progress / kn.research.need * 100) + '%');
      setWidth('resBar', kn.research.progress / kn.research.need * 100);
      const rst = researchStatus(s);
      setText('resStatus', rst.text);
      const rse = $('resStatus');
      if (rse) rse.className = 'tr-status ' + rst.cls;
    }
    setText('researchersN', sn.researchers);
    setText('nextHint', nextHint(s));
    updateLayer();

    // структурные изменения
    const lSig = [selectedId, st && st.build ? st.build.key : '-',
      st ? JSON.stringify(st.buildings) : '-',
      st ? (st.toolsIssued || 0) : '-', st ? T.toolsNeeded(st) : '-',
      st ? ['ore', 'copper', 'coins', 'fcoins', 'dishes', 'salt', 'leather', 'shoes', 'tools']
        .map(k => (st.res[k] || 0) > 0 ? 1 : 0).join('') : ''].join('|');
    if (lSig !== leftSig) { leftSig = lSig; renderLeft(); }

    const rSig = [selectedId, rightTab, st && st.build ? st.build.key : '-',
      st ? JSON.stringify(st.buildings) : '-', st && st.owner === 0 ? st.masterMode : '-',
      st && st.owner === 0 ? st.tannerMode + st.smithMode : '-',
      
      Object.keys(st ? T.knowledgeOf(s, st.owner).done : kn.done).sort().join(','), st ? st.pop : '-',
      st && st.smelt.mastery >= 1 ? 1 : 0, st ? (st.insulated || 0) : '-'];
    if (st && (st.owner !== 0 || st.managed)) {
      rSig.push(st.pop, T.housingOf(st), Math.round(st.happiness / 5),
        st.vector || '-', Math.floor((st.res.coins || 0) / 5),
        s.scout ? s.scout.sid + ':' + Math.round(s.scout.progress * 2) : '-',
        Math.floor((T.capital(s).res.fcoins || 0) / 5));
    } else if (st && rightTab === 'build' && !st.build) {
      rSig.push(Object.keys(T.BUILDINGS).map(k => T.canBuild(s, st.id, k).ok ? 1 : 0).join(''));
    }
    const rKey = rSig.join('|');
    if (rKey !== rightSig) { rightSig = rKey; renderRight(); }

    const bSig = [selectedId, s.era, kn.research ? kn.research.key : '-', Object.keys(kn.done).sort().join(','),
      kn.explore.layer, kn.found.copper ? 1 : 0, hideSum(s),
      Object.keys(T.IDEAS).filter(k => T.ideaLocked(s, k, 0)).join(',')].join('|');
    if (bSig !== bottomSig) { bottomSig = bSig; renderBottom(); }

    // древо знаний: перерисовываем при изменениях, пока оно открыто
    const treeEl = $('trTree');
    if (treeEl && !treeEl.classList.contains('hidden')) {
      const tSig = [kn.research ? kn.research.key + ':' + Math.floor(kn.research.progress * 20) : '-',
        Object.keys(kn.done).sort().join(','), kn.found.copper ? 1 : 0,
        kn.found.water ? 1 : 0, s.era, s.day].join('|');
      if (tSig !== treeSig) { treeSig = tSig; renderTree(); }
    }

    const scoutEl = $('trScout');
    if (scoutEl && !scoutEl.classList.contains('hidden')) {
      const scSig = [kn.explore.layer, Math.round(sn.layerProgress * 20), sn.explorers,
        s.scout ? s.scout.sid + ':' + Math.round(s.scout.progress * 3) : '-'].join('|');
      if (scSig !== scoutSig) { scoutSig = scSig; renderScout(); }
    }

    const logKey = s.chronicle.length + ':' + (s.chronicle[s.chronicle.length - 1] || {}).text;
    if (logKey !== logSig) {
      logSig = logKey;
      const box = $('trLogBox');
      if (box) {
        box.innerHTML = s.chronicle.slice(-14).reverse()
          .map(c => '<div class="tr-log-item"><span>' + c.day + ' дн.</span> ' + c.text + '</div>').join('');
      }
    }
  }

  // ---------- действия ----------
  function bind() {
    const root = $('tribe');
    if (!root) return;

    root.addEventListener('input', e => {
      const st = selected();
      if (!st || st.owner !== 0) return;
      const job = e.target.getAttribute('data-job');
      if (job) {
        const cap = T.jobCap(state, st, job);
        const v = Math.max(0, Math.min(cap, Math.round(Number(e.target.value))));
        T.setJob(state, st.id, job, v);
        e.target.value = st.jobs[job];
        updateLive();
        return;
      }
      if (e.target.getAttribute('data-build')) {
        T.setBuildWorkers(state, st.id, Number(e.target.value));
        updateLive();
      }
    });

    root.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.id === 'trClose') { close(); return; }
      if (t.id === 'trReset') { if (window.confirm('Начать планету заново?')) reset(); return; }
      if (t.id === 'trOpenTree') { treeOpen(); return; }
      if (t.id === 'trTreeClose') { treeClose(); return; }
      if (t.id === 'trOpenScout') { scoutOpen(); return; }
      if (t.id === 'trScoutClose') { scoutClose(); return; }

      const ik = t.getAttribute('data-idea');
      if (ik) {
        const st0 = T.ideaState(state, ik, 0);
        if (st0.state === 'done' || st0.state === 'busy') return;
        const r = T.startResearch(state, ik, 0);
        if (!r.ok) { toast(r.why); return; }
        const tree = $('trTree');
        if (tree) renderTree();
        bottomSig = '';
        renderBottom();
        updateLive();
        if (T.snapshot(state).researchers <= 0) {
          toast('Идея принята. Назначьте исследователей внизу слева.');
        }
        return;
      }

      const sid = t.getAttribute('data-settle');
      if (sid) {
        selectedId = Number(sid);
        rightSig = ''; bottomSig = '';
        renderPlanet(); renderLeft(); renderRight(); updateLive();
        return;
      }
      const rt = t.getAttribute('data-rtab');
      if (rt) { rightTab = rt; rightSig = ''; renderRight(); updateLive(); return; }
      const sp = t.getAttribute('data-speed');
      if (sp != null) {
        speed = Number(sp);
        renderSpeeds();
        if (speed === 0) save();
        return;
      }

      const st = selected();
      if (!st) return;

      // торговля и слежка доступны и при выбранном чужом поселении
      const tradeAttr = t.getAttribute('data-trade');
      if (tradeAttr) {
        const p = tradeAttr.split(':');
        const r = T.trade(state, st.id, p[1], Number(p[2]), p[0]);
        if (!r.ok) toast(r.why);
        else { toast('Сделка совершена.'); rightSig = ''; renderRight(); leftSig = ''; renderLeft(); updateLive(); }
        return;
      }
      const scout = t.getAttribute('data-scout');
      if (scout) {
        if (scout === 'start') {
          const scoutId = Number(t.getAttribute('data-scout-id')) || st.id;
          const r = T.startScout(state, scoutId);
          if (!r.ok) toast(r.why);
        } else {
          T.stopScout(state);
        }
        if ($('trScout') && !$('trScout').classList.contains('hidden')) renderScout();
        rightSig = ''; renderRight(); updateLive();
        return;
      }
      const vector = t.getAttribute('data-vector');
      if (vector) { st.vector = vector; rightSig = ''; renderRight(); updateLive(); return; }

      if (st.owner !== 0) return;

      const mode = t.getAttribute('data-mode');
      if (mode) { st.masterMode = mode; rightSig = ''; renderRight(); updateLive(); return; }
      const tmode = t.getAttribute('data-tmode');
      if (tmode) { st.tannerMode = tmode; rightSig = ''; renderRight(); updateLive(); return; }
      const smode = t.getAttribute('data-smode');
      if (smode) { st.smithMode = smode; rightSig = ''; renderRight(); updateLive(); return; }

      const bs = t.getAttribute('data-build-start');
      if (bs) {
        const r = T.startBuild(state, st.id, bs);
        if (!r.ok) toast(r.why);
        else {
          rightTab = 'build';
          rightSig = ''; renderRight(); renderLeft(); updateLive();
        }
        return;
      }
      if (t.getAttribute('data-insulate')) {
        const r = T.insulate(state, st.id);
        if (!r.ok) toast(r.why);
        else { rightSig = ''; renderRight(); leftSig = ''; renderLeft(); updateLive(); }
        return;
      }
      if (t.getAttribute('data-found')) {
        const r = T.found(state, st.id);
        if (!r.ok) toast(r.why);
        else {
          selectedId = r.id;
          leftSig = ''; rightSig = ''; bottomSig = '';
          renderPlanet(); renderLeft(); renderRight(); updateLive();
          toast(r.managed ? 'Поселение основано. Им управляет вождь.' : 'Поселение основано. Управляйте им вручную.');
        }
        return;
      }
      if (t.getAttribute('data-manage')) {
        st.managed = true;
        rightSig = ''; renderRight(); renderLeft(); updateLive();
        toast('Поселение передано вождю.');
        return;
      }
      const rk = t.getAttribute('data-research');
      if (rk) {
        const r = T.startResearch(state, rk);
        if (!r.ok) toast(r.why);
        else {
          bottomSig = ''; renderBottom(); updateLive();
          if (T.snapshot(state).researchers <= 0) toast('Идея принята. Назначьте исследователей в панели работ.');
        }
        return;
      }
    });
  }

  function toast(text) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ---------- цикл ----------
  function frame(ts) {
    if (!opened) return;
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.5) dt = 0.5;
    if (speed > 0) {
      T.tick(state, dt * speed / 3600);
      liveAcc += dt;
      saveTimer += dt;
      if (liveAcc >= 0.15) { liveAcc = 0; updateLive(); }
      if (saveTimer > 5) { saveTimer = 0; save(); }
    }
  }

  function open() {
    if (!state) state = load();
    if (!state) state = T.create('tribe-' + Math.random().toString(36).slice(2, 8));
    if (selectedId == null || !T.settlement(state, selectedId)) {
      selectedId = T.capital(state).id;
    }
    opened = true;
    lastTs = 0;
    liveAcc = 0;
    $('tribe').classList.remove('hidden');
    renderAll();
    requestAnimationFrame(frame);
  }

  function close() {
    opened = false;
    save();
    treeClose();
    scoutClose();
    $('tribe').classList.add('hidden');
  }

  function init() {
    if (!$('tribe')) return;
    bind();
    const btn = $('menuTribe');
    if (btn) btn.onclick = open;
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    window.addEventListener('resize', () => { if ($('trTree') && !$('trTree').classList.contains('hidden')) drawTreeLinks(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if ($('trScout') && !$('trScout').classList.contains('hidden')) { scoutClose(); return; }
      if ($('trTree') && !$('trTree').classList.contains('hidden')) treeClose();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.TRIBE_UI = { open: open, close: close, state: () => state };
})();
