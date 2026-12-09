/* Экран планеты племени: поселения на планете, управление по краям.
   Исследования и разведка недр — общие для планеты. */
(function () {
  'use strict';

  const T = window.TRIBE;
  if (!T) return;

  const $ = id => document.getElementById(id);
  const SAVE_KEY = 'hex14400.tribe.v1';

  const SPEEDS = [
    { label: '⏸', title: 'Пауза', v: 0 },
    { label: '60 мин/день', title: 'Обычный темп', v: 24 },
    { label: '6 мин/день', title: 'Быстро', v: 240 },
    { label: '1 мин/день', title: 'Очень быстро', v: 1440 },
    { label: '10 сек/день', title: 'Демо', v: 8640 }
  ];

  let state = null;
  let selectedId = null;
  let speed = 1440;
  let opened = false;
  let lastTs = 0;
  let saveTimer = 0;
  let rightSig = '';
  let bottomSig = '';
  let logSig = '';
  let leftSig = '';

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
    selectedId = null;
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
    const box = $('trPlanet');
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
    let html = '<div class="tr-card">' +
      '<h3>' + (own ? 'Ваше поселение' : 'Чужое поселение · ИИ') + '</h3>' +
      '<div class="tr-settle-name">' + st.name + '</div>' +
      '<div class="tr-row"><span>Население</span><b id="selPop">' + sn.pop + '</b></div>' +
      '<div class="tr-row"><span>Дети</span><b id="selKids">' + sn.children + '</b></div>' +
      '<div class="tr-row"><span>Жильё</span><b id="selHouse">' + sn.housing + '</b></div>' +
      '<div class="tr-row"><span>Счастье</span><b id="selHappy">' + sn.happiness + '</b></div>' +
      '<div class="tr-row"><span>Эффективность</span><b id="selEff">' + sn.eff + '%</b></div>' +
      '</div>';

    html += '<div class="tr-card"><h3>Ресурсы</h3>';
    for (const k in T.RES) {
      const def = T.RES[k];
      const v = st.res[k] || 0;
      const rate = k === 'food' ? sn.foodRate : k === 'water' ? sn.waterRate : null;
      const cap = sn.caps[k];
      const show = v >= 0.05 || rate != null;
      const rateStr = rate != null
        ? '<span class="tr-rate ' + (rate >= 0 ? 'pos' : 'neg') + '" id="rate-' + k + '">' +
          (rate >= 0 ? '+' : '') + rate.toFixed(1) + '/ч</span>'
        : '';
      const capStr = cap != null ? '<span class="tr-cap">/' + cap + '</span>' : '';
      html += '<div class="tr-res" id="res-row-' + k + '"' + (show ? '' : ' style="display:none"') + '>' +
        '<span>' + def.icon + ' ' + def.name + '</span>' +
        '<span><b id="res-' + k + '">' + fmtRes(v) + '</b>' + capStr + rateStr + '</span></div>';
    }
    html += '</div>';

    if (sn.build) {
      const def = T.BUILDINGS[sn.build.key];
      html += '<div class="tr-card"><h3>Стройка</h3>' +
        '<div class="tr-row"><span>' + def.icon + ' ' + def.name + '</span><b id="leftBuildPct">' +
        Math.round(sn.build.progress * 100) + '%</b></div></div>';
    }

    box.innerHTML = html;
  }

  // ---------- правая панель: управление ----------
  function renderRight() {
    const box = $('trRight');
    if (!box) return;
    const st = selected();
    if (!st) { box.innerHTML = ''; return; }
    if (st.owner !== 0) {
      box.innerHTML = '<div class="tr-card"><h3>Управление</h3>' +
        '<div class="small muted">Поселением управляет ИИ. Можно только наблюдать: он сам решает, ' +
        'что строить и чем занимать жителей.</div></div>';
      return;
    }

    const s = state;
    let html = '<div class="tr-card"><h3>Работы</h3>' +
      '<div class="small muted" style="margin-bottom:6px">Сколько жителей чем занято.</div>';
    for (const j of T.JOBS) {
      const n = st.jobs[j.key] || 0;
      const cap = T.jobCap(st, j.key);
      const locked = cap <= 0 && n === 0;
      html += '<div class="tr-job' + (locked ? ' locked' : '') + '">' +
        '<div class="tr-job-top"><span>' + j.icon + ' ' + j.name + '</span>' +
        '<b id="job-n-' + j.key + '">' + n + '</b></div>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
        '" data-job="' + j.key + '"' + (locked ? ' disabled' : '') + '>' +
        '<div class="tr-io" id="job-io-' + j.key + '">' + jobInfo(s, st, j.key) + '</div>' +
        '</div>';
    }
    html += '</div>';

    html += '<div class="tr-card"><h3>Мастерская</h3><div class="tr-modes">' +
      '<button class="tr-mode' + (st.masterMode === 'weapons' ? ' on' : '') + '" data-mode="weapons">Оружие</button>' +
      '<button class="tr-mode' + (st.masterMode === 'tools' ? ' on' : '') + '" data-mode="tools"' +
      (s.done.stoneTools ? '' : ' disabled title="Сначала изучите каменные инструменты"') + '>Инструменты</button>' +
      '</div><div class="small muted">' + (st.masterMode === 'tools'
        ? '1.5 инструмента в час. Каменные могут ломаться.'
        : '2 оружия в час. Охотнику нужно 2 оружия.') + '</div></div>';

    // стройка
    html += '<div class="tr-card"><h3>Стройка</h3>';
    if (st.build) {
      const def = T.BUILDINGS[st.build.key];
      const free = T.freeWorkers(st);
      html += '<div class="tr-row"><span>' + def.icon + ' ' + def.name + '</span>' +
        '<b id="buildPct">' + Math.round(st.build.progress * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="buildBar" style="width:' + (st.build.progress * 100) + '%"></i></div>' +
        '<div class="tr-job-top" style="margin-top:8px"><span>Людей на стройке</span><b id="buildWorkersN">' + st.build.workers + '</b></div>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(1, free) + '" step="1" value="' +
        Math.min(st.build.workers, free) + '" data-build="1">' +
        '<div class="small muted" id="buildEta">' + buildEta(st) + '</div>';
    } else {
      for (const key in T.BUILDINGS) {
        const def = T.BUILDINGS[key];
        const chk = T.canBuild(s, st.id, key);
        const cost = Object.keys(def.cost).map(k => T.RES[k].icon + ' ' + def.cost[k]).join(' ');
        html += '<div class="tr-build-row">' +
          '<span class="tr-build-name">' + def.icon + ' ' + def.name +
          '<div class="small muted">' + cost + ' · ' + T.buildHours(key, 1).toFixed(0) + ' ч (1 чел.)</div></span>' +
          '<span class="tr-count">' + (st.buildings[key] || 0) + '</span>' +
          '<button class="tr-btn' + (chk.ok ? ' primary' : '') + '" data-build-start="' + key + '"' +
          (chk.ok ? '' : ' disabled title="' + chk.why + '"') + '>+</button>' +
          '</div>';
      }
    }
    html += '</div>';

    if ((st.buildings.smelter || 0) > 0) {
      html += '<div class="tr-card"><h3>Плавильня</h3>' +
        '<div class="tr-row"><span>Освоение</span><b id="smeltPct">' + Math.round(st.smelt.mastery * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="smeltBar" style="width:' + (st.smelt.mastery * 100) + '%"></i></div>' +
        '<div class="small muted" id="smeltInfo" style="margin-top:6px">' + (st.smelt.mastery < 1
          ? 'Мастер учится: руда и дерево уходят, медь пока не выходит.'
          : 'Плавит медь: нужен работник «Плавка».') + '</div></div>';
    }

    box.innerHTML = html;
  }

  function jobInfo(s, st, key) {
    switch (key) {
      case 'food': return '🍖 до 3/ч с человека (зимой меньше)';
      case 'water': return '💧 до 4/ч с человека' + ((st.buildings.well || 0) > 0 ? ' + колодец' : '');
      case 'wood': return '🌲 до 2/ч с человека';
      case 'stone': return '⛰ до 1.5/ч с человека';
      case 'hunt':
        if (!s.done.bowSpear) return '🔒 нужны «Лук и копьё»';
        return '🏹 2 оружия на охотника · 🍖 + 🟫';
      case 'tanner': return '🟫 кожа → 🧵 одежда' + (s.done.tanning ? ' (дубление: +50%)' : '');
      case 'master': return st.masterMode === 'tools' ? '🪓 инструменты (дерево + камень)' : '🏹 оружие (дерево)';
      case 'explore': return '🔭 открывает слои недр (общее)';
      case 'research': return '📖 время на изучение (общее)';
      case 'mine': return '⛏ 1.2 руды/ч с человека · месторождение: ' +
        (state.deposits && state.deposits.copper ? Math.round(state.deposits.copper.amount) : 0);
      case 'smelter': return '🔥 руда + дерево → медь';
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

  // ---------- нижняя панель: исследования и хроника ----------
  function renderBottom() {
    const box = $('trBottom');
    if (!box) return;
    const s = state;
    let html = '<div class="tr-card tr-research"><h3>Исследования · общие для планеты</h3>';

    if (s.research) {
      const idea = T.IDEAS[s.research.key];
      html += '<div class="tr-row"><span>' + idea.icon + ' ' + idea.name + '</span>' +
        '<b id="resPct">' + Math.round(s.research.progress / s.research.need * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="resBar" style="width:' + (s.research.progress / s.research.need * 100) + '%"></i></div>' +
        '<div class="small muted" style="margin-top:6px">Исследователи: <b id="researchersN">' +
        T.snapshot(s).researchers + '</b> · <span id="resStatus">' +
        (T.snapshot(s).researchers ? 'идёт работа' : 'назначьте исследователей в поселении') + '</span></div>';
    } else {
      const list = Object.keys(T.IDEAS).filter(k => T.ideaVisible(s, k));
      if (!list.length) html += '<div class="small muted">Новых идей пока нет.</div>';
      for (const key of list) {
        const idea = T.IDEAS[key];
        const chk = T.canResearch(s, key);
        const cost = Object.keys(idea.cost).map(k => T.RES[k].icon + ' ' + Math.ceil(idea.cost[k])).join(' ');
        html += '<div class="tr-idea">' +
          '<div class="tr-idea-top"><b>' + idea.icon + ' ' + idea.name + '</b></div>' +
          '<div class="small muted">' + idea.desc + '</div>' +
          '<div class="tr-idea-reason">Почему: ' + idea.reason + '</div>' +
          '<div class="tr-idea-foot"><span class="small muted">' + cost + ' · ' + idea.hours + ' ч</span>' +
          '<button class="tr-btn' + (chk.ok ? ' primary' : '') + '" data-research="' + key + '"' +
          (chk.ok ? '' : ' disabled title="' + chk.why + '"') + '>Исследовать</button></div>' +
          '</div>';
      }
    }

    html += '<div class="tr-layer">' +
      '<div class="tr-row"><span>Разведка недр · общая</span><b id="layerPct">0%</b></div>' +
      '<div class="tr-bar"><i id="layerBar" style="width:0%"></i></div>' +
      '<div class="small muted" id="layerInfo"></div>' +
      '<div class="small muted" id="depositInfo"></div></div>';

    html += '</div>';

    html += '<div class="tr-card tr-chronicle"><h3>Хроника</h3>' +
      '<div class="tr-log" id="trLogBox">' +
      s.chronicle.slice(-14).reverse().map(c =>
        '<div class="tr-log-item"><span>' + c.day + ' дн.</span> ' + c.text + '</div>').join('') +
      '</div></div>';

    box.innerHTML = html;
    updateLayer();
  }

  function updateLayer() {
    const s = state;
    const sn = T.snapshot(s);
    if (!sn.layer) {
      setText('layerPct', '100%');
      setWidth('layerBar', 100);
      setText('layerInfo', 'Все слои разведаны.');
    } else {
      setText('layerPct', Math.round(sn.layerProgress * 100) + '%');
      setWidth('layerBar', sn.layerProgress * 100);
      setText('layerInfo', sn.layer.name + ' · ' + sn.layer.hours + ' ч работы разведчиков · ' +
        (s.explore.layer + 1) + ' / ' + T.LAYERS.length);
    }
    if (sn.deposits.copper > 0) setText('depositInfo', 'Медное месторождение: ' + sn.deposits.copper);
    else if (s.flags.copper) setText('depositInfo', 'Медное месторождение выработано.');
    else setText('depositInfo', 'Медь ещё не найдена.');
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

    for (const st of s.planet.settlements) {
      setText('marker-pop-' + st.id, st.pop);
    }

    const st = selected();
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
        const rate = k === 'food' ? ss.foodRate : k === 'water' ? ss.waterRate : null;
        const row = $('res-row-' + k);
        if (row) row.style.display = (v >= 0.05 || rate != null) ? '' : 'none';
      }
      setText('rate-food', (ss.foodRate >= 0 ? '+' : '') + ss.foodRate.toFixed(1) + '/ч');
      setText('rate-water', (ss.waterRate >= 0 ? '+' : '') + ss.waterRate.toFixed(1) + '/ч');
      const rf = $('rate-food'), rw = $('rate-water');
      if (rf) rf.className = 'tr-rate ' + (ss.foodRate >= 0 ? 'pos' : 'neg');
      if (rw) rw.className = 'tr-rate ' + (ss.waterRate >= 0 ? 'pos' : 'neg');
      if (ss.build) setText('leftBuildPct', Math.round(ss.build.progress * 100) + '%');

      if (st.owner === 0) {
        for (const j of T.JOBS) {
          setText('job-n-' + j.key, st.jobs[j.key] || 0);
          setText('job-io-' + j.key, jobInfo(s, st, j.key));
          const input = document.querySelector('[data-job="' + j.key + '"]');
          if (input && document.activeElement !== input) {
            const cap = T.jobCap(st, j.key);
            input.max = Math.max(cap, st.jobs[j.key] || 0);
            input.value = st.jobs[j.key] || 0;
            input.disabled = cap <= 0 && (st.jobs[j.key] || 0) === 0;
          }
        }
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
        if ((st.buildings.smelter || 0) > 0) {
          setText('smeltPct', Math.round(st.smelt.mastery * 100) + '%');
          setWidth('smeltBar', st.smelt.mastery * 100);
          setText('smeltInfo', st.smelt.mastery < 1
            ? 'Мастер учится: руда и дерево уходят, медь пока не выходит.'
            : 'Плавит медь: нужен работник «Плавка».');
        }
      }
    }

    // исследования
    if (s.research) {
      setText('resPct', Math.round(s.research.progress / s.research.need * 100) + '%');
      setWidth('resBar', s.research.progress / s.research.need * 100);
    }
    setText('researchersN', sn.researchers);
    setText('resStatus', sn.researchers ? 'идёт работа' : 'назначьте исследователей в поселении');
    updateLayer();

    // структурные изменения
    const lSig = [selectedId, st && st.build ? st.build.key : '-',
      st ? (st.buildings.warehouse || 0) : 0].join('|');
    if (lSig !== leftSig) { leftSig = lSig; renderLeft(); }

    const rSig = [selectedId, st && st.build ? st.build.key : '-', Object.keys(s.done).sort().join(','),
      st ? st.masterMode : '-', st && st.buildings.smelter ? 1 : 0].join('|');
    if (rSig !== rightSig) { rightSig = rSig; renderRight(); }

    const bSig = [s.research ? s.research.key : '-', Object.keys(s.done).sort().join(','),
      s.explore.layer, s.flags.copper ? 1 : 0, hideSum(s),
      Object.keys(T.IDEAS).filter(k => T.ideaVisible(s, k)).join(',')].join('|');
    if (bSig !== bottomSig) { bottomSig = bSig; renderBottom(); }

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
        const cap = T.jobCap(st, job);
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

      const sid = t.getAttribute('data-settle');
      if (sid) {
        selectedId = Number(sid);
        rightSig = ''; bottomSig = '';
        renderPlanet(); renderLeft(); renderRight(); updateLive();
        return;
      }
      const sp = t.getAttribute('data-speed');
      if (sp != null) { speed = Number(sp); renderSpeeds(); return; }

      const st = selected();
      if (!st || st.owner !== 0) return;

      const mode = t.getAttribute('data-mode');
      if (mode) { st.masterMode = mode; renderRight(); updateLive(); return; }

      const bs = t.getAttribute('data-build-start');
      if (bs) {
        const r = T.startBuild(state, st.id, bs);
        if (!r.ok) toast(r.why);
        else { rightSig = ''; renderRight(); renderLeft(); updateLive(); }
        return;
      }
      const rk = t.getAttribute('data-research');
      if (rk) {
        const r = T.startResearch(state, rk);
        if (!r.ok) toast(r.why);
        else { bottomSig = ''; renderBottom(); updateLive(); }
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
      saveTimer += dt;
      if (saveTimer > 5) { saveTimer = 0; save(); }
    }
    updateLive();
  }

  function open() {
    if (!state) state = load();
    if (!state) state = T.create('tribe-' + Math.random().toString(36).slice(2, 8));
    opened = true;
    lastTs = 0;
    $('tribe').classList.remove('hidden');
    renderAll();
    requestAnimationFrame(frame);
  }

  function close() {
    opened = false;
    save();
    $('tribe').classList.add('hidden');
  }

  function init() {
    if (!$('tribe')) return;
    bind();
    const btn = $('menuTribe');
    if (btn) btn.onclick = open;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.TRIBE_UI = { open: open, close: close, state: () => state };
})();
