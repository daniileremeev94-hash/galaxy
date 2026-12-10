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
    leftSig = ''; rightSig = ''; bottomSig = ''; logSig = '';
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

    if (st.owner !== 0) {
      box.innerHTML = renderObserve(st);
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
      if (j.building && !(st.buildings[j.building] > 0)) continue;
      const n = st.jobs[j.key] || 0;
      const cap = T.jobCap(s, st, j.key);
      const locked = (j.key === 'hunt' && !T.knows(s, 0, 'bowSpear')) ||
        (j.key === 'nuggets' && !T.knowledgeOf(s, 0).found.copper);
      const info = jobInfo(s, st, j.key);
      html += '<div class="tr-job' + (locked ? ' locked' : '') + '" title="' + esc(info) + '">' +
        '<span class="tr-job-name">' + j.icon + ' ' + j.name + (locked ? ' 🔒' : '') + '</span>' +
        '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
        '" data-job="' + j.key + '"' + (locked || cap <= 0 ? ' disabled' : '') + '>' +
        '<b class="tr-job-n" id="job-n-' + j.key + '">' + n + '</b>' +
        '</div>';
    }
    html += '</div>';

    if ((st.buildings.workshop || 0) > 0) {
      html += '<div class="tr-craft">' +
        '<div class="tr-craft-top"><span>🛠 Мастерская</span><b>' + (st.jobs.master || 0) + '</b></div>' +
        '<div class="tr-modes">' +
        '<button class="tr-mode' + (st.masterMode === 'weapons' ? ' on' : '') + '" data-mode="weapons" title="2 оружия в час">Оружие</button>' +
        '<button class="tr-mode' + (st.masterMode === 'tools' ? ' on' : '') + '" data-mode="tools"' +
        (T.knows(s, 0, 'stoneTools') ? ' title="1.5 инструмента в час"' : ' disabled title="Сначала изучите каменные инструменты"') +
        '>Инструменты</button>' +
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
    }
    html += '</div>';
    return html;
  }

  function renderObserve(st) {
    let html = '<div class="tr-card"><h3>' + st.name + ' · ИИ</h3>' +
      '<div class="tr-row"><span>Население</span><b id="obsPop">' + st.pop + '</b></div>' +
      '<div class="tr-row"><span>Жильё</span><b id="obsHouse">' + T.housingOf(st) + '</b></div>' +
      '<div class="tr-row"><span>Счастье</span><b>' + Math.round(st.happiness) + '</b></div>' +
      '</div>';

    html += '<div class="tr-card"><h3>Чем заняты</h3><div class="tr-chips">' + jobChips(st) + '</div>';
    if (st.build) {
      html += '<div class="tr-row" style="margin-top:8px"><span>' + T.BUILDINGS[st.build.key].icon + ' ' +
        T.BUILDINGS[st.build.key].name + '</span><b>' + Math.round(st.build.progress * 100) + '%</b></div>' +
        '<div class="tr-bar"><i style="width:' + (st.build.progress * 100) + '%"></i></div>';
    }
    html += '<h3 style="margin-top:10px">Постройки</h3><div class="tr-chips">' + buildingChips(st) + '</div>';
    html += '</div>';

    const ka = T.knowledgeOf(state, st.owner);
    const knRes = ka.research && T.IDEAS[ka.research.key]
      ? T.IDEAS[ka.research.key].icon + ' ' + T.IDEAS[ka.research.key].name + ' · ' +
        Math.round(ka.research.progress / ka.research.need * 100) + '%'
      : '—';
    const nl = ka.explore.layer < T.LAYERS.length ? T.LAYERS[ka.explore.layer] : null;
    const knLayer = nl
      ? nl.name + ' · ' + Math.round(ka.explore.progress / nl.hours * 100) + '%' +
        (nl.era > state.era ? ' (позже)' : '')
      : 'планета изучена';
    const known = Object.keys(ka.done).map(k => T.IDEAS[k]
      ? '<span title="' + esc(T.IDEAS[k].name) + '">' + T.IDEAS[k].icon + '</span>'
      : k);
    html += '<div class="tr-card"><h3>Знания племени</h3>' +
      '<div class="tr-row"><span>Изучает</span><b id="obsRes">' + knRes + '</b></div>' +
      '<div class="tr-row"><span>Разведка</span><b id="obsLayer">' + knLayer + '</b></div>' +
      '<div class="small muted" id="obsKnown">' +
      (known.length ? 'Знает: ' + known.join(' ') : 'Пока ничего не изучено.') + '</div></div>';
    return html;
  }

  function jobChips(st) {
    let out = '';
    for (const j of T.JOBS) {
      const n = st.jobs[j.key] || 0;
      if (n > 0) out += '<span class="tr-chip">' + j.icon + ' ' + n + '</span>';
    }
    return out || '<span class="small muted">никто не назначен</span>';
  }

  function buildingChips(st) {
    let out = '';
    for (const key in st.buildings) {
      const n = st.buildings[key] || 0;
      if (n > 0) out += '<span class="tr-chip">' + T.BUILDINGS[key].icon + ' ' + n + '</span>';
    }
    return out || '<span class="small muted">построек нет</span>';
  }

  function jobInfo(s, st, key) {
    switch (key) {
      case 'food': return '🍖 до 3/ч с человека (зимой меньше)';
      case 'water': return '💧 до 4/ч с человека' + ((st.buildings.well || 0) > 0 ? ' + колодец' : '');
      case 'wood': return '🌲 до 2/ч с человека';
      case 'stone': return '⛰ до 1.5/ч с человека';
      case 'hunt':
        if (!T.knows(s, 0, 'bowSpear')) return '🔒 нужны «Лук и копьё»';
        return '🏹 2 оружия на охотника · 🍖 + 🟫';
      case 'tanner': return '🟫 кожа → 🧵 одежда' + (T.knows(s, 0, 'tanning') ? ' (дубление: +50%)' : '');
      case 'master': return st.masterMode === 'tools' ? '🪓 инструменты (дерево + камень)' : '🏹 оружие (дерево)';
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
    let html = '<div class="tr-card tr-research">' +
      '<h3>Исследования · вашего племени</h3>' +
      '<div class="tr-era">Эпоха: ' + sn.eraName + ' · ' + sn.eraNote.toLowerCase() + '</div>' +
      scienceRow(sci);

    html += '<div class="tr-layer">' +
      '<div class="tr-row"><span>Разведка планеты · ваше племя</span><b id="layerPct">0%</b></div>' +
      '<div class="tr-bar"><i id="layerBar" style="width:0%"></i></div>' +
      '<div class="small muted" id="layerInfo"></div>' +
      '<div class="tr-notes"><span id="waterInfo"></span><span id="depositInfo"></span></div></div>';

    if (kn.research) {
      const idea = T.IDEAS[kn.research.key];
      const st = researchStatus(s);
      html += '<div class="tr-row"><span>' + idea.icon + ' ' + idea.name + '</span>' +
        '<b id="resPct">' + Math.round(kn.research.progress / kn.research.need * 100) + '%</b></div>' +
        '<div class="tr-bar"><i id="resBar" style="width:' + (kn.research.progress / kn.research.need * 100) + '%"></i></div>' +
        '<div class="small muted" style="margin-top:6px">Исследователи: <b id="researchersN">' +
        sn.researchers + '</b> · <span id="resStatus" class="tr-status ' + st.cls + '">' +
        st.text + '</span></div>';
    } else {
      const list = Object.keys(T.IDEAS).filter(k => (T.IDEAS[k].era || 0) <= s.era && !kn.done[k]);
      const openKeys = [], locked = [];
      for (const key of list) {
        const lock = T.ideaLocked(s, key, 0);
        if (lock) locked.push({ key: key, lock: lock });
        else openKeys.push(key);
      }
      if (!openKeys.length) html += '<div class="small muted">Все доступные идеи изучены.</div>';
      html += '<div class="tr-ideas">';
      for (const key of openKeys) {
        const idea = T.IDEAS[key];
        const chk = T.canResearch(s, key, 0);
        const cost = Object.keys(idea.cost).map(k => T.RES[k].icon + ' ' + Math.ceil(idea.cost[k])).join(' ');
        html += '<div class="tr-idea">' +
          '<div class="tr-idea-top"><b>' + idea.icon + ' ' + idea.name + '</b></div>' +
          '<div class="small muted">' + idea.desc + '</div>' +
          '<div class="tr-idea-reason">Почему: ' + idea.reason + '</div>' +
          '<div class="tr-idea-foot"><span class="small muted">' + cost + ' · ' + idea.hours + ' ч</span>' +
          '<button class="tr-btn' + (chk.ok ? ' primary' : '') + '" data-research="' + key + '"' +
          (chk.ok ? '' : ' disabled title="' + esc(chk.why) + '"') + '>Исследовать</button></div>' +
          '</div>';
      }
      html += '</div>';
      if (locked.length) {
        html += '<div class="tr-locked">' + locked.map(it =>
          '<div class="tr-locked-row"><span>' + T.IDEAS[it.key].icon + ' ' + T.IDEAS[it.key].name +
          '</span><span>🔒 ' + esc(it.lock) + '</span></div>').join('') + '</div>';
      }
    }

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
    return '<div class="tr-sci">' +
      scienceSlider(st, 'research', '📖 Исследователи') +
      scienceSlider(st, 'explore', '🔭 Разведчики') +
      '</div>';
  }

  function scienceSlider(st, key, label) {
    const n = st.jobs[key] || 0;
    const cap = T.jobCap(state, st, key);
    return '<span class="tr-sci-label" title="' + esc(jobInfo(state, st, key)) + '">' + label + '</span>' +
      '<input class="tr-slider" type="range" min="0" max="' + Math.max(cap, n) + '" step="1" value="' + n +
      '" data-job="' + key + '">' +
      '<b id="job-n-' + key + '">' + n + '</b>';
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
    if (sn.copper) {
      setText('depositInfo', sn.deposits.copper > 0
        ? '🪙 Самородки меди: ' + sn.deposits.copper
        : '🪙 Самородки меди выработаны.');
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
      const ka = T.knowledgeOf(s, st.owner);
      const known = Object.keys(ka.done).map(k => T.IDEAS[k] ? T.IDEAS[k].icon : k);
      setText('obsKnown', known.length ? 'Знает: ' + known.join(' ') : 'Пока ничего не изучено.');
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
    updateLayer();

    // структурные изменения
    const lSig = [selectedId, st && st.build ? st.build.key : '-',
      st ? JSON.stringify(st.buildings) : '-'].join('|');
    if (lSig !== leftSig) { leftSig = lSig; renderLeft(); }

    const rSig = [selectedId, rightTab, st && st.build ? st.build.key : '-',
      st ? JSON.stringify(st.buildings) : '-', st && st.owner === 0 ? st.masterMode : '-',
      Object.keys(st ? T.knowledgeOf(s, st.owner).done : kn.done).sort().join(','), st ? st.pop : '-',
      st && st.smelt.mastery >= 1 ? 1 : 0];
    if (st && st.owner !== 0) {
      const ka = T.knowledgeOf(s, st.owner);
      const nl = ka.explore.layer < T.LAYERS.length ? T.LAYERS[ka.explore.layer] : null;
      rSig.push(Object.values(st.jobs).join(','), st.build ? Math.round(st.build.progress * 20) : '-',
        ka.research ? ka.research.key + Math.round(ka.research.progress * 10) : '-',
        Object.keys(ka.done).sort().join(','),
        nl ? nl.key + Math.round(ka.explore.progress / nl.hours * 20) : 'all');
    } else if (st && rightTab === 'build' && !st.build) {
      rSig.push(Object.keys(T.BUILDINGS).map(k => T.canBuild(s, st.id, k).ok ? 1 : 0).join(''));
    }
    const rKey = rSig.join('|');
    if (rKey !== rightSig) { rightSig = rKey; renderRight(); }

    const bSig = [selectedId, kn.research ? kn.research.key : '-', Object.keys(kn.done).sort().join(','),
      kn.explore.layer, kn.found.copper ? 1 : 0, hideSum(s),
      Object.keys(T.IDEAS).filter(k => T.ideaLocked(s, k, 0)).join(',')].join('|');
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
      if (!st || st.owner !== 0) return;

      const mode = t.getAttribute('data-mode');
      if (mode) { st.masterMode = mode; renderRight(); updateLive(); return; }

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
    $('tribe').classList.add('hidden');
  }

  function init() {
    if (!$('tribe')) return;
    bind();
    const btn = $('menuTribe');
    if (btn) btn.onclick = open;
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.TRIBE_UI = { open: open, close: close, state: () => state };
})();
