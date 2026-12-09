/* Экран племени: слайдеры работ, стройка, исследования, хроника.
   Открывается из главного меню. Состояние хранится отдельно от империи. */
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
  let speed = 1440;
  let opened = false;
  let lastTs = 0;
  let saveTimer = 0;
  let sideSig = '';
  let exploreSig = '';
  let lastLogSig = '';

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
    save();
    renderAll();
  }

  // ---------- отрисовка ----------
  function renderAll() {
    if (!state) return;
    renderSpeeds();
    renderStats();
    renderJobs();
    sideSig = '';
    renderSide(true);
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

  function renderStats() {
    const box = $('trStats');
    if (!box) return;
    const s = state;
    const sn = T.snapshot(s);
    let html = '<div class="tr-card">' +
      '<h3>Поселение</h3>' +
      '<div class="tr-row"><span>Население</span><b id="stPop">' + sn.pop + '</b></div>' +
      '<div class="tr-row"><span>Дети</span><b id="stKids">' + sn.children + '</b></div>' +
      '<div class="tr-row"><span>Жильё</span><b id="stHouse">' + sn.housing + '</b></div>' +
      '<div class="tr-row"><span>Счастье</span><b id="stHappy">' + sn.happiness + '</b></div>' +
      '<div class="tr-row"><span>Эффективность</span><b id="stEff">' + sn.eff + '%</b></div>' +
      '</div>';

    html += '<div class="tr-card"><h3>Ресурсы</h3>';
    for (const k in T.RES) {
      const def = T.RES[k];
      const v = s.res[k] || 0;
      const rate = k === 'food' ? sn.foodRate : k === 'water' ? sn.waterRate : null;
      const show = v >= 0.05 || rate != null;
      const rateStr = rate != null
        ? '<span class="tr-rate ' + (rate >= 0 ? 'pos' : 'neg') + '" id="rate-' + k + '">' +
          (rate >= 0 ? '+' : '') + rate.toFixed(1) + '/ч</span>'
        : '';
      html += '<div class="tr-res" id="res-row-' + k + '"' + (show ? '' : ' style="display:none"') + '>' +
        '<span>' + def.icon + ' ' + def.name + '</span>' +
        '<span><b id="res-' + k + '">' + fmtRes(v) + '</b>' + rateStr + '</span></div>';
    }
    html += '</div>';

    html += '<div class="tr-card"><h3>Разведка недр</h3>' +
      '<div id="exploreBox"></div></div>';

    box.innerHTML = html;
    renderExplore();
  }

  function renderExplore() {
    const box = $('exploreBox');
    if (!box) return;
    const s = state;
    const sn = T.snapshot(s);
    if (!sn.layer) {
      box.innerHTML = '<div class="small muted">Все слои разведаны.</div>';
      return;
    }
    box.innerHTML =
      '<div class="tr-row"><span>' + sn.layer.name + '</span><b id="layerPct">' +
      Math.round(sn.layerProgress * 100) + '%</b></div>' +
      '<div class="tr-bar"><i id="layerBar" style="width:' + (sn.layerProgress * 100) + '%"></i></div>' +
      '<div class="small muted" style="margin-top:6px">' + sn.layer.hours + ' ч работы разведчиков. ' +
      ((s.explore.layer + 1) + ' / ' + T.LAYERS.length) + '</div>';
  }
  function renderJobs() {
    const box = $('trJobs');
    if (!box) return;
    const s = state;
    let html = '<div class="tr-card"><h3>Работы</h3>' +
      '<div class="small muted" style="margin-bottom:8px">Ползунки: сколько жителей чем занято.</div>';
    for (const j of T.JOBS) {
      const n = s.jobs[j.key] || 0;
      const cap = T.jobCap(s, j.key);
      const locked = cap <= 0 && n === 0;
      html += '<div class="tr-job' + (locked ? ' locked' : '') + '">' +
        '<div class="tr-job-top"><span>' + j.icon + ' ' + j.name + '</span>' +
        '<b id="job-n-' + j.key + '">' + n + '</b></div>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
        '" data-job="' + j.key + '"' + (locked ? ' disabled' : '') + '>' +
        '<div class="tr-io" id="job-io-' + j.key + '">' + jobInfo(s, j.key) + '</div>' +
        '</div>';
    }
    html += '</div>';

    // мастер: режим
    html += '<div class="tr-card"><h3>Мастерская</h3>' +
      '<div class="tr-modes">' +
      '<button class="tr-mode' + (s.masterMode === 'weapons' ? ' on' : '') + '" data-mode="weapons">Оружие</button>' +
      '<button class="tr-mode' + (s.masterMode === 'tools' ? ' on' : '') + '" data-mode="tools"' +
      (s.done.stoneTools ? '' : ' disabled title="Сначала изучите каменные инструменты"') + '>Инструменты</button>' +
      '</div>' +
      '<div class="small muted" id="masterInfo">' + masterInfo(s) + '</div>' +
      '</div>';

    box.innerHTML = html;
  }

  function jobInfo(s, key) {
    switch (key) {
      case 'food': return '🍖 до 3/ч с человека (зимой меньше)';
      case 'wood': return '🌲 до 2/ч с человека';
      case 'stone': return '⛰ до 1.5/ч с человека';
      case 'hunt':
        if (!s.done.bowSpear) return '🔒 нужны «Лук и копьё»';
        return '🏹 2 оружия на охотника · 🍖 + 🟫';
      case 'tanner': return '🟫 кожа → 🧵 одежда' + (s.done.tanning ? ' (дубление: +50%)' : '');
      case 'master': return s.masterMode === 'tools' ? '🪓 инструменты (дерево + камень)' : '🏹 оружие (дерево)';
      case 'explore': return '🔭 открывает слои недр';
      case 'research': return '📖 время на изучение идей';
      case 'smelter': return '🔥 руда + дерево → медь (после освоения)';
      default: return '';
    }
  }

  function masterInfo(s) {
    if (s.masterMode === 'tools' && !s.done.stoneTools) return 'Инструменты ещё не изучены.';
    return s.masterMode === 'tools'
      ? 'Делает 1.5 инструмента в час. Каменные могут ломаться.'
      : 'Делает 2 оружия в час. Охотнику нужно 2 оружия.';
  }

  function renderSide(force) {
    const sig = [
      state.build ? state.build.key : '-',
      state.research ? state.research.key : '-',
      Object.keys(state.done).sort().join(','),
      state.explore.layer
    ].join('|');
    if (!force && sig === sideSig) { updateBars(); return; }
    sideSig = sig;

    const box = $('trSide');
    if (!box) return;
    const s = state;
    let html = '';

    // стройка
    html += '<div class="tr-card"><h3>Стройка</h3>';
    if (s.build) {
      const def = T.BUILDINGS[s.build.key];
      html += '<div class="tr-row"><span>' + def.icon + ' ' + def.name + '</span>' +
        '<b id="buildPct">' + Math.round(s.build.progress * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="buildBar" style="width:' + (s.build.progress * 100) + '%"></i></div>' +
        '<div class="tr-job-top" style="margin-top:8px"><span>Людей на стройке</span><b id="buildWorkersN">' + s.build.workers + '</b></div>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(1, freeWorkers(s)) + '" step="1" value="' +
        Math.min(s.build.workers, freeWorkers(s)) + '" data-build="1">' +
        '<div class="small muted" id="buildEta">' + buildEta(s) + '</div>';
    } else {
      html += '<div class="build-list">';
      for (const key in T.BUILDINGS) {
        const def = T.BUILDINGS[key];
        const chk = T.canBuild(s, key);
        const cost = Object.keys(def.cost).map(k => T.RES[k].icon + ' ' + def.cost[k]).join(' ');
        html += '<div class="tr-build-row">' +
          '<span class="tr-build-name">' + def.icon + ' ' + def.name +
          '<div class="small muted">' + cost + ' · ' + T.buildHours(s, key, 1).toFixed(0) + ' ч (1 чел.)</div></span>' +
          '<span class="tr-count">' + (s.buildings[key] || 0) + '</span>' +
          '<button class="tr-btn' + (chk.ok ? ' primary' : '') + '" data-build-start="' + key + '"' +
          (chk.ok ? '' : ' disabled title="' + chk.why + '"') + '>+</button>' +
          '</div>';
      }
      html += '</div>';
    }
    html += '</div>';

    // исследования
    html += '<div class="tr-card"><h3>Исследования</h3>';
    if (s.research) {
      const idea = T.IDEAS[s.research.key];
      html += '<div class="tr-row"><span>' + idea.icon + ' ' + idea.name + '</span>' +
        '<b id="resPct">' + Math.round(s.research.progress / s.research.need * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="resBar" style="width:' + (s.research.progress / s.research.need * 100) + '%"></i></div>' +
        '<div class="small muted" style="margin-top:6px">Исследователи: ' + (s.jobs.research || 0) +
        ' · ' + (s.jobs.research ? 'идёт работа' : 'назначьте исследователей') + '</div>';
    } else {
      const list = Object.keys(T.IDEAS).filter(k => T.ideaVisible(s, k));
      if (!list.length) {
        html += '<div class="small muted">Новых идей пока нет. Развивайте поселение.</div>';
      }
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
      html += '<div class="small muted" style="margin-top:6px">Сразу тратится 25% стоимости, остальное — по ходу.</div>';
    }
    html += '</div>';

    // плавильня
    if ((s.buildings.smelter || 0) > 0) {
      html += '<div class="tr-card"><h3>Плавильня</h3>' +
        '<div class="tr-row"><span>Освоение</span><b id="smeltPct">' + Math.round(s.smelt.mastery * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="smeltBar" style="width:' + (s.smelt.mastery * 100) + '%"></i></div>' +
        '<div class="small muted" id="smeltInfo" style="margin-top:6px">' +
        (s.smelt.mastery < 1
          ? 'Мастер учится: руда и дерево уходят, медь пока не выходит.'
          : 'Плавит медь: нужен работник «Плавка».') + '</div></div>';
    }

    // хроника
    const tail = s.chronicle.slice(-14).reverse();
    html += '<div class="tr-card"><h3>Хроника</h3><div class="tr-log" id="trLogBox">' +
      tail.map(c => '<div class="tr-log-item"><span>' + c.day + ' дн.</span> ' + c.text + '</div>').join('') +
      '</div></div>';

    box.innerHTML = html;
    updateBars();
  }

  function assigned(s) {
    let sum = 0;
    for (const j of T.JOBS) sum += s.jobs[j.key] || 0;
    return sum;
  }

  function freeWorkers(s) {
    return Math.max(0, s.pop - assigned(s));
  }

  function buildEta(s) {
    if (!s.build) return '';
    if (!s.build.workers) return 'Стройка стоит: назначьте людей.';
    const total = T.buildHours(s, s.build.key, s.build.workers);
    const left = (1 - s.build.progress) * total;
    return 'Осталось ~' + left.toFixed(1) + ' ч';
  }

  function updateBars() {
    const s = state;
    if (s.build) {
      const p = Math.round(s.build.progress * 100);
      setText('buildPct', p + '%');
      setWidth('buildBar', p);
      setText('buildEta', buildEta(s));
      setText('buildWorkersN', s.build.workers);
    }
    if (s.research) {
      const p = Math.round(s.research.progress / s.research.need * 100);
      setText('resPct', p + '%');
      setWidth('resBar', p);
    }
  }

  function fmtRes(v) {
    if (v <= 0) return '0';
    if (v < 10) return String(Math.round(v * 10) / 10);
    return String(Math.floor(v));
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
    setText('trHappy', '☺ ' + sn.happiness);

    setText('stPop', sn.pop);
    setText('stKids', sn.children);
    setText('stHouse', sn.housing);
    setText('stHappy', sn.happiness);
    setText('stEff', sn.eff + '%');

    for (const k in T.RES) {
      const v = s.res[k] || 0;
      setText('res-' + k, fmtRes(v));
      const rate = k === 'food' ? sn.foodRate : k === 'water' ? sn.waterRate : null;
      const row = $('res-row-' + k);
      if (row) row.style.display = (v >= 0.05 || rate != null) ? '' : 'none';
    }
    setText('rate-food', (sn.foodRate >= 0 ? '+' : '') + sn.foodRate.toFixed(1) + '/ч');
    setText('rate-water', (sn.waterRate >= 0 ? '+' : '') + sn.waterRate.toFixed(1) + '/ч');
    const rf = $('rate-food'), rw = $('rate-water');
    if (rf) rf.className = 'tr-rate ' + (sn.foodRate >= 0 ? 'pos' : 'neg');
    if (rw) rw.className = 'tr-rate ' + (sn.waterRate >= 0 ? 'pos' : 'neg');

    for (const j of T.JOBS) {
      setText('job-n-' + j.key, s.jobs[j.key] || 0);
      setText('job-io-' + j.key, jobInfo(s, j.key));
      const input = document.querySelector('[data-job="' + j.key + '"]');
      if (input && document.activeElement !== input) {
        const cap = T.jobCap(s, j.key);
        input.max = Math.max(cap, s.jobs[j.key] || 0);
        input.value = s.jobs[j.key] || 0;
        input.disabled = cap <= 0 && (s.jobs[j.key] || 0) === 0;
      }
    }

    const bi = document.querySelector('[data-build="1"]');
    if (bi && document.activeElement !== bi) {
      bi.max = Math.max(1, freeWorkers(s));
      bi.value = Math.min(s.build ? s.build.workers : 0, freeWorkers(s));
    }

    const esig = s.explore.layer + ':' + (sn.layer ? 1 : 0);
    if (esig !== exploreSig) { exploreSig = esig; renderExplore(); }
    setText('layerPct', Math.round(sn.layerProgress * 100) + '%');
    setWidth('layerBar', sn.layerProgress * 100);

    // плавильня
    if ((s.buildings.smelter || 0) > 0) {
      setText('smeltPct', Math.round(s.smelt.mastery * 100) + '%');
      setWidth('smeltBar', s.smelt.mastery * 100);
      setText('smeltInfo', s.smelt.mastery < 1
        ? 'Мастер учится: руда и дерево уходят, медь пока не выходит.'
        : 'Плавит медь: нужен работник «Плавка».');
    }

    // хроника
    const logSig = s.chronicle.length + ':' + (s.chronicle[s.chronicle.length - 1] || {}).text;
    if (logSig !== lastLogSig) {
      lastLogSig = logSig;
      const box = $('trLogBox');
      if (box) {
        box.innerHTML = s.chronicle.slice(-14).reverse()
          .map(c => '<div class="tr-log-item"><span>' + c.day + ' дн.</span> ' + c.text + '</div>').join('');
      }
    }

    // структурные изменения
    renderSide(false);
    updateBars();
  }

  // ---------- действия ----------
  function bind() {
    const root = $('tribe');
    if (!root) return;

    root.addEventListener('input', e => {
      const job = e.target.getAttribute('data-job');
      if (job) {
        const cap = T.jobCap(state, job);
        const v = Math.max(0, Math.min(cap, Math.round(Number(e.target.value))));
        T.setJob(state, job, v);
        e.target.value = state.jobs[job];
        updateLive();
        return;
      }
      if (e.target.getAttribute('data-build')) {
        T.setBuildWorkers(state, Number(e.target.value));
        updateLive();
      }
    });

    root.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.id === 'trClose') { close(); return; }
      if (t.id === 'trReset') { if (window.confirm('Начать племя заново?')) reset(); return; }
      const sp = t.getAttribute('data-speed');
      if (sp != null) { speed = Number(sp); renderSpeeds(); return; }
      const mode = t.getAttribute('data-mode');
      if (mode) { state.masterMode = mode; renderJobs(); updateLive(); return; }
      const bs = t.getAttribute('data-build-start');
      if (bs) {
        const r = T.startBuild(state, bs);
        if (!r.ok) toast(r.why); else { renderSide(true); updateLive(); }
        return;
      }
      const rk = t.getAttribute('data-research');
      if (rk) {
        const r = T.startResearch(state, rk);
        if (!r.ok) toast(r.why); else { renderSide(true); updateLive(); }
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
