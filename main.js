// ===== Каркас v3: компактный интерфейс =====

const state = {
  turn: 1,
  supply: 'норма',
  satisfaction: 'довольны',
  shortage: 'нет',
  stability: 'стабильно',
  development: 'рост',
  influence: 'изоляция'
};

const PARAM_LABELS = {
  supply: 'Снабжение',
  satisfaction: 'Удовлетворённость',
  shortage: 'Нехватка',
  stability: 'Стабильность',
  development: 'Развитие',
  influence: 'Влияние'
};

const els = {
  nextTurn: document.getElementById('nextTurn'),
  raceBtn: document.getElementById('raceBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  log: document.getElementById('log'),
  paramDropdown: document.getElementById('paramDropdown'),
  ddTitle: document.getElementById('ddTitle'),
  ddBody: document.getElementById('ddBody'),
  buildBtn: document.getElementById('buildBtn'),
  buildDropdown: document.getElementById('buildDropdown'),
  eventBtn: document.getElementById('eventBtn'),
  eventDropdown: document.getElementById('eventDropdown')
};

// ---- Дропдауны ----
function closeAll() {
  els.paramDropdown.classList.add('hidden');
  els.buildDropdown.classList.add('hidden');
  els.eventDropdown.classList.add('hidden');
}

document.querySelectorAll('.param-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const key = btn.dataset.param;
    const isOpen = !els.paramDropdown.classList.contains('hidden') &&
                   els.ddTitle.dataset.key === key;

    closeAll();

    if (isOpen) return; // повторное нажатие закрывает

    els.ddTitle.dataset.key = key;
    els.ddTitle.textContent = PARAM_LABELS[key];
    els.ddBody.innerHTML = `<div>Статус: <b>${state[key]}</b></div>
                            <div style="color:#6a6aaa;margin-top:4px;font-size:11px">Подробности — в разработке</div>`;
    els.paramDropdown.classList.remove('hidden');
  });
});

els.buildBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const wasHidden = els.buildDropdown.classList.contains('hidden');
  closeAll();
  if (wasHidden) els.buildDropdown.classList.remove('hidden');
});

els.eventBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const wasHidden = els.eventDropdown.classList.contains('hidden');
  closeAll();
  if (wasHidden) els.eventDropdown.classList.remove('hidden');
});

// Клик мимо — закрыть
document.addEventListener('click', () => closeAll());
[els.paramDropdown, els.buildDropdown, els.eventDropdown].forEach(p => {
  p.addEventListener('click', e => e.stopPropagation());
});

// ---- Полный экран ----
els.fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

// ---- Следующий ход ----
els.nextTurn.addEventListener('click', () => {
  state.turn++;
  const supplies = ['избыток','норма','норма','нехватка'];
  const moods = ['довольны','нейтральны','нейтральны','недовольны'];
  state.supply = supplies[Math.floor(Math.random()*supplies.length)];
  state.satisfaction = moods[Math.floor(Math.random()*moods.length)];
  log(`Ход ${state.turn}. Снабжение: ${state.supply}, настроение: ${state.satisfaction}`);
});

els.raceBtn.addEventListener('click', () => log('Карточка расы — в разработке'));

function log(msg) {
  els.log.textContent = msg;
  console.log('[LOG]', msg);
}

log('Игра запущена. Ход в правом нижнем углу.');