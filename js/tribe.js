/* ==========================================================================
   Племя: докосмическая эра, планета и поселения.
   - на планете несколько поселений, одно принадлежит игроку;
   - у каждого поселения свои жители, ресурсы, работы и стройка;
   - у каждого племени свои знания: исследования и разведка планеты отдельно;
   - эпоха племени открывает только поверхность и воду, недра — позже;
   - сезоны, события, хроника, перенаселение, голод.
   Чистая логика, без DOM. Работает в браузере и в Node.
   ========================================================================== */
(function (root) {
  'use strict';

  const CFG = {
    VERSION: 6,
    DAY_HOURS: 24,
    SEASON_HOURS: 24,
    MAX_POP: 60,
    MAX_HOUSES: 15,
    MAX_FOUNDED: 2,
    MATURE_HOURS: 48,
    BUILD_BASE: 6,
    BUILD_PENALTY: 0.15,
    FOOD_PER_POP: 0.5,
    WATER_PER_POP: 0.4,
    MASTERY_PER_HOUR: 0.1,
    STARVE_GRACE: 6,       // часов голода до первых смертей
    STARVE_RATE: 0.25      // шанс смерти в час после голода
  };

  // Эпохи идут незаметно: игрок видит только то, что ему доступно сейчас.
  const ERAS = [
    { key: 'tribe',  name: 'Племя',   icon: '🪨', note: 'Поверхность и вода' },
    { key: 'metals', name: 'Металлы', icon: '🟠', note: 'Недра и медь' }
  ];

  // скорости добычи: медленные, чтобы запасы приходилось копить
  const RATES = {
    food: 2.4, meatFromFood: 0.25, water: 4.5, waterWell: 6.5,
    wood: 1.2, stone: 1, huntMeat: 1.3, huntHide: 0.55, fish: 0.9,
    saltDeposit: 0.5, saltWater: 0.12, farm: 1.6
  };

  const SEASONS = [
    { key: 'summer', name: 'Лето', icon: '☀️' },
    { key: 'autumn', name: 'Осень', icon: '🍂' },
    { key: 'winter', name: 'Зима', icon: '❄️' },
    { key: 'spring', name: 'Весна', icon: '🌱' }
  ];

  const RES = {
    plants:  { name: 'Раст. еда',   icon: '🌿', unit: 'ед' },
    meat:    { name: 'Мясо',        icon: '🍖', unit: 'ед' },
    water:   { name: 'Вода',        icon: '💧', unit: 'ед' },
    wood:    { name: 'Дерево',      icon: '🌲', unit: 'ед' },
    stone:   { name: 'Камень',      icon: '⛰', unit: 'ед' },
    salt:    { name: 'Соль',        icon: '🧂', unit: 'ед' },
    hide:    { name: 'Шкура',      icon: '🟫', unit: 'ед' },
    leather: { name: 'Кожа',       icon: '🟤', unit: 'ед' },
    clothes: { name: 'Одежда',     icon: '🧵', unit: 'шт' },
    shoes:   { name: 'Обувь',       icon: '👟', unit: 'пар' },
    weapons: { name: 'Оружие',      icon: '🏹', unit: 'шт' },
    tools:   { name: 'Инструменты', icon: '🪓', unit: 'шт' },
    ore:     { name: 'Самородки',   icon: '🪙', unit: 'ед' },
    copper:  { name: 'Медь',        icon: '🟠', unit: 'ед' },
    coins:   { name: 'Монеты',      icon: '💰', unit: 'шт' },
    fcoins:  { name: 'Чужие монеты', icon: '🪙', unit: 'шт' },
    scrap:   { name: 'Брак',        icon: '🗑', unit: 'ед' },
    dishes:  { name: 'Посуда',      icon: '🏺', unit: 'шт' }
  };

  // Базовые лимиты склада. Склад повышает их в полтора раза за штуку.
  const CAPS = {
    plants: 80, meat: 60, water: 80, wood: 120, stone: 120, salt: 40, hide: 40, leather: 40,
    ore: 120, copper: 60, coins: 1000, fcoins: 1000, scrap: 20, clothes: 40, shoes: 30,
    weapons: 30, tools: 30, dishes: 30
  };

  const JOBS = [
    { key: 'food',     name: 'Собирательство', icon: '🌿', fixed: Infinity },
    { key: 'farm',     name: 'Земледелие',     icon: '🌾', fixed: Infinity, building: 'farm' },
    { key: 'water',    name: 'Вода',           icon: '💧', fixed: Infinity },
    { key: 'salt',     name: 'Соль',           icon: '🧂', fixed: Infinity },
    { key: 'wood',     name: 'Дерево',         icon: '🌲', fixed: Infinity },
    { key: 'stone',    name: 'Камень',         icon: '⛰', fixed: Infinity },
    { key: 'hunt',     name: 'Охота',          icon: '🏹', fixed: Infinity, armed: true },
    { key: 'tanner',   name: 'Кожевник',       icon: '🟫', fixed: 1, building: 'tanner' },
    { key: 'master',   name: 'Мастер',         icon: '🛠', fixed: 1, building: 'workshop' },
    { key: 'explore',  name: 'Разведка',       icon: '🔭', fixed: Infinity },
    { key: 'research', name: 'Исследования',   icon: '📖', fixed: Infinity },
    { key: 'nuggets',  name: 'Самородки',      icon: '🪙', fixed: Infinity },
    { key: 'mine',     name: 'Шахта',          icon: '⛏', fixed: 4, building: 'mine' },
    { key: 'smith',    name: 'Кузнец',         icon: '🔨', fixed: 2, building: 'kuznya' },
    { key: 'smelter',  name: 'Плавка',         icon: '🔥', fixed: 1, building: 'smelter' }
  ];

  const BUILDINGS = {
    dwelling:  { key: 'dwelling',  name: 'Жилище',    icon: '🛖', cost: { wood: 10, stone: 5 },  base: 6,  max: 15, housing: 4 },
    tanner:    { key: 'tanner',    name: 'Кожевня',   icon: '🟫', cost: { wood: 15, stone: 5 },  base: 8,  max: 1 },
    workshop:  { key: 'workshop',  name: 'Мастерская', icon: '🛠', cost: { wood: 20, stone: 10 }, base: 10, max: 1 },
    well:      { key: 'well',      name: 'Колодец',   icon: '💧', cost: { wood: 10, stone: 10 }, base: 6,  max: 1, tech: 'wellDig' },
    farm:      { key: 'farm',      name: 'Поле',      icon: '🌾', cost: { wood: 8, stone: 4 },  base: 5,  max: 3, tech: 'farming' },
    warehouse: { key: 'warehouse', name: 'Склад',     icon: '📦', cost: { wood: 20, stone: 10 }, base: 8,  max: 4, tech: 'storage' },
    smelter:   { key: 'smelter',   name: 'Плавильня', icon: '🔥', cost: { wood: 30, stone: 40 }, base: 10, max: 1, tech: 'copperSmelt' },
    kuznya:    { key: 'kuznya',    name: 'Кузня',     icon: '🔨', cost: { wood: 25, stone: 20, copper: 6 }, base: 10, max: 1, tech: 'copperForging' },
    mine:      { key: 'mine',      name: 'Шахта',     icon: '⛏', cost: { wood: 30, stone: 30 }, base: 10, max: 1, tech: 'mining' }
  };

  // type: tech — знание, work — открывает работу, build — открывает постройку,
  // upgrade — улучшение. needs: ключ идеи или 'water' / 'copper'.
  const IDEAS = {
    stoneTools: {
      key: 'stoneTools', name: 'Каменные инструменты', icon: '🪓', era: 0,
      tier: 0, type: 'work',
      cost: { wood: 10, stone: 10 }, hours: 4,
      desc: 'Мастер делает инструменты: добыча быстрее, но камень иногда ломается.',
      reason: 'Без инструментов добыча медленная'
    },
    bowSpear: {
      key: 'bowSpear', name: 'Лук', icon: '🏹', era: 0,
      tier: 0, type: 'work',
      cost: { wood: 12, stone: 4 }, hours: 5,
      desc: 'Открывает лук у мастера: с луком охота даёт больше мяса. Копьё доступно сразу.',
      reason: 'Копьё бьёт близко, нужен дальний бой'
    },
    tanning: {
      key: 'tanning', name: 'Дубление кожи', icon: '🧵', era: 0,
      tier: 1, type: 'work',
      cost: { hide: 8, wood: 5 }, hours: 4,
      desc: 'Кожевник даёт больше одежды из той же кожи.',
      reason: 'С охоты пошла кожа'
    },
    farming: {
      key: 'farming', name: 'Земледелие', icon: '🌾', era: 0,
      tier: 2, type: 'build', needs: 'stoneTools',
      cost: { wood: 10, stone: 5 }, hours: 5,
      desc: 'Открывает поле: земледельцы выращивают растительную еду. Примитивно, без окультуривания.',
      reason: 'Собирательство не прокормит большое племя'
    },
    storage: {
      key: 'storage', name: 'Склад', icon: '📦', era: 0,
      tier: 1, type: 'build',
      cost: { wood: 12, stone: 6 }, hours: 4,
      desc: 'Открывает склад: лимиты еды, воды, дерева и камня выше в полтора раза за склад.',
      reason: 'Запасы некуда складывать, лимиты малы'
    },
    wellDig: {
      key: 'wellDig', name: 'Колодец', icon: '💧', era: 0,
      tier: 1, type: 'build',
      cost: { wood: 10, stone: 6 }, hours: 4,
      desc: 'Открывает колодец: он даёт воду сам, без водовозов.',
      reason: 'Вода далеко, носить тяжело'
    },
    fishing: {
      key: 'fishing', name: 'Рыболовство', icon: '🐟', era: 0,
      tier: 1, type: 'work', needs: 'water',
      cost: { wood: 10, stone: 5 }, hours: 4,
      desc: 'Работающие на воде ловят рыбу: +1.2 еды в час с человека.',
      reason: 'Река рядом, а рыбу никто не ловит'
    },
    cleanWater: {
      key: 'cleanWater', name: 'Кипячение воды', icon: '🫖', era: 0,
      tier: 1, type: 'upgrade', needs: 'water',
      cost: { wood: 8, stone: 8 }, hours: 4,
      desc: 'Кипячёная вода не несёт заразы: жители меньше болеют и бодрее работают.',
      reason: 'Речная вода грязная, жители хворают'
    },
    nuggets: {
      key: 'nuggets', name: 'Сбор самородков', icon: '🪙', era: 0,
      tier: 1, type: 'work', needs: 'copper',
      cost: { wood: 6 }, hours: 3,
      desc: 'Заметили: в речном песке блестят крупинки меди. Их можно собирать.',
      reason: 'Разведка нашла самородки, но жители проходят мимо'
    },
    netting: {
      key: 'netting', name: 'Плетёные сети', icon: '🕸', era: 0,
      tier: 2, type: 'upgrade', needs: 'fishing',
      cost: { wood: 8, stone: 4 }, hours: 4,
      desc: 'Сети ловят вдвое больше рыбы, чем руки и копья.',
      reason: 'Рыба есть, но ловится мало'
    },
    warmHouses: {
      key: 'warmHouses', name: 'Утепление жилищ', icon: '🔥', era: 0,
      tier: 2, type: 'upgrade', needs: 'tanning',
      cost: { hide: 6, wood: 10 }, hours: 4,
      desc: 'Открывает утепление каждого жилища: дерево и кожа в стены. Тёплыми дома становятся не сами.',
      reason: 'Скоро зима, жилища холодные'
    },
    copperSmelt: {
      key: 'copperSmelt', name: 'Плавка меди', icon: '🟠', era: 0,
      tier: 2, type: 'build', needs: 'nuggets',
      cost: { wood: 25, stone: 20 }, hours: 8,
      desc: 'Открывает плавильню: медь, посуда, путь к сплавам.',
      reason: 'Самородки собраны, пора плавить'
    },
    copperForging: {
      key: 'copperForging', name: 'Ковка меди', icon: '🔨', era: 0,
      tier: 3, type: 'build', needs: 'copperSmelt',
      cost: { copper: 4, wood: 15 }, hours: 6,
      desc: 'Открывает кузню: кузнец делает медные инструменты и оружие.',
      reason: 'Медь плавится, но мягкая — нужна ковка'
    },
    copperWare: {
      key: 'copperWare', name: 'Медная посуда', icon: '🏺', era: 0,
      tier: 4, type: 'upgrade', needs: 'copperForging',
      cost: { copper: 3, wood: 8 }, hours: 4,
      desc: 'Кузнец может делать посуду: лимиты еды и воды выше, жители довольны.',
      reason: 'Жидкое и сыпучее негде хранить'
    },
    settle: {
      key: 'settle', name: 'Расселение', icon: '🏕', era: 0,
      tier: 2, type: 'build',
      cost: { wood: 20, stone: 15 }, hours: 6,
      desc: 'Позволяет основать новое поселение, когда старое заполнено. Всего можно основать два.',
      reason: 'Племя растёт, в одном поселении тесно'
    },
    coins: {
      key: 'coins', name: 'Монеты', icon: '💰', era: 0,
      tier: 4, type: 'upgrade', needs: 'copperForging',
      cost: { copper: 3, wood: 4 }, hours: 4,
      desc: 'Кузнец чеканит монеты. За работу жители получают плату и покупают одежду и обувь.',
      reason: 'Медь есть, но обмен идёт наугад'
    },
    chiefs: {
      key: 'chiefs', name: 'Вожди племени', icon: '👑', era: 0,
      tier: 3, type: 'upgrade', needs: 'settle',
      cost: { wood: 10, hide: 4 }, hours: 5,
      desc: 'Позволяет передавать новые поселения под управление вождя-ИИ.',
      reason: 'Поселений больше, чем рук вождя'
    },
    mining: {
      key: 'mining', name: 'Горное дело', icon: '⛏', era: 1,
      tier: 0, type: 'build', needs: 'copperSmelt',
      cost: { wood: 20, stone: 15 }, hours: 6,
      desc: 'Открывает шахту: шахтёры добывают руду из недр.',
      reason: 'Недра разведаны, но копать нечем'
    },
    bronze: {
      key: 'bronze', name: 'Бронза', icon: '🥉', era: 1,
      tier: 1, type: 'upgrade', needs: 'mining',
      cost: { copper: 8, stone: 6 }, hours: 8,
      desc: 'Сплав меди крепче: инструменты не ломаются, добыча руды выше.',
      reason: 'Медь мягкая, нужен сплав'
    }
  };

  // Этапы изучения планеты. В эпохе племени доступны только поверхность и вода.
  const LAYERS = [
    { key: 'surface', name: 'Поверхность', hours: 8, era: 0,
      reveal: { wood: 30, stone: 30 }, deposit: { copper: 120 },
      note: 'Лес, камни и самородки меди' },
    { key: 'water', name: 'Вода', hours: 10, era: 0,
      reveal: { water: 40 }, water: true,
      note: 'Найдены река и озеро: вода и рыба' },
    { key: 'shallow', name: 'Недра 0.2–20%', hours: 12, era: 1,
      deposit: { copper: 300 }, note: 'Богатая руда под землёй' },
    { key: 'deep', name: 'Глубокие недра 20–80%', hours: 20, era: 1,
      deposit: { copper: 300 }, note: 'Руда глубже' },
    { key: 'core', name: 'Ядро 80–100%', hours: 30, era: 1,
      deposit: { copper: 500 }, note: 'Крупное месторождение в ядре' }
  ];
  const WATER_LAYER = LAYERS.findIndex(l => l.key === 'water');

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const r1 = v => Math.round(v * 100) / 100;

  // Изделия считаем целыми: дробные остатки копятся в буфере поселения.
  // Сверх лимита склада не производим — иначе предметы «пропадали» бы.
  function addWhole(st, key, amount) {
    const cap = resCap(st, key);
    const room = Math.max(0, cap - (st.res[key] || 0));
    const raw = (st.prod && st.prod[key] ? st.prod[key] : 0) + amount;
    const whole = Math.min(Math.floor(raw + 1e-9), room);
    if (!st.prod) st.prod = {};
    st.prod[key] = Math.min(5, raw - whole);
    if (whole > 0) st.res[key] = (st.res[key] || 0) + whole;
    return whole;
  }

  // ---------- местность и территории ----------
  const MAP_N = 48;
  const TERRAIN_COST = { field: 1, forest: 1.8, mountain: 5, water: 9 };

  function hash2(seed, x, y) {
    let h = seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise(seed, x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const s = t => t * t * (3 - 2 * t);
    const u = s(xf), v = s(yf);
    const a = hash2(seed, xi, yi), b = hash2(seed, xi + 1, yi);
    const c = hash2(seed, xi, yi + 1), d = hash2(seed, xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbm(seed, x, y) {
    let sum = 0, amp = 0.55, freq = 1;
    for (let i = 0; i < 3; i++) {
      sum += valueNoise(seed + i * 1013, x * freq, y * freq) * amp;
      freq *= 2.1;
      amp *= 0.5;
    }
    return sum;
  }

  function terrainOf(s) {
    if (s._terrain) return s._terrain;
    const n = MAP_N;
    const grid = new Array(n * n);
    const seed = hash(s.seed + ':terrain');
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = (x + 0.5) / n, v = (y + 0.5) / n;
        const r = Math.hypot(u - 0.5, v - 0.5);
        let h = fbm(seed, u * 4, v * 4);
        h -= Math.max(0, r - 0.4) * 2.4;
        let type = 'field';
        if (h < 0.3) type = 'water';
        else if (h > 0.66) type = 'mountain';
        else if (h > 0.5) type = 'forest';
        else type = 'field';
        grid[y * n + x] = type;
      }
    }
    // под поселениями — суша
    for (const st of settlements(s)) {
      const cx = Math.floor(st.x * n), cy = Math.floor(st.y * n);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= n || y >= n) continue;
          if (grid[y * n + x] === 'water') grid[y * n + x] = 'field';
        }
      }
    }
    s._terrain = { n: n, grid: grid };
    return s._terrain;
  }

  function cellOf(st, n) {
    return {
      x: Math.min(n - 1, Math.max(0, Math.floor(st.x * n))),
      y: Math.min(n - 1, Math.max(0, Math.floor(st.y * n)))
    };
  }

  // взвешенный Вороной: растекаемся от поселений по стоимости земли
  function territoriesOf(s, force) {
    if (s._territories && !force) return s._territories;
    const terr = terrainOf(s);
    const n = terr.n;
    const total = n * n;
    const owner = new Int16Array(total).fill(-1);
    const dist = new Float64Array(total).fill(Infinity);
    const heap = [];

    const push = (i, d) => {
      heap.push([d, i]);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        const t = heap[p]; heap[p] = heap[k]; heap[k] = t;
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = k * 2 + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          const t = heap[m]; heap[m] = heap[k]; heap[k] = t;
          k = m;
        }
      }
      return top;
    };

    for (const st of settlements(s)) {
      const c = cellOf(st, n);
      const i = c.y * n + c.x;
      // сильное поселение перетягивает больше земли
      const strength = totalPop(st) * 0.12 + (housingOf(st) >= 12 ? 2 : 0);
      const start = -strength;
      if (start < dist[i]) {
        dist[i] = start;
        owner[i] = st.owner;
        push(i, start);
      }
    }

    const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (heap.length) {
      const [d, i] = pop();
      if (d > dist[i] + 1e-9) continue;
      const x = i % n, y = (i / n) | 0;
      for (const [dx, dy] of steps) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        const t = terr.grid[j];
        const cost = (TERRAIN_COST[t] || 1) + (hash2(hash(s.seed + ':warp'), nx, ny) - 0.5) * 0.25;
        const nd = d + cost;
        if (nd < dist[j] - 1e-9) {
          dist[j] = nd;
          owner[j] = owner[i];
          push(j, nd);
        }
      }
    }
    s._territories = { n: n, owner: Array.from(owner) };
    return s._territories;
  }

  function territoryOwnerAt(s, x, y) {
    const t = territoriesOf(s);
    const n = t.n;
    const cx = Math.floor(x * n), cy = Math.floor(y * n);
    if (cx < 0 || cy < 0 || cx >= n || cy >= n) return -1;
    return t.owner[cy * n + cx];
  }

  function hash(str) {
    let h = 2166136261;
    str = String(str);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rand(s) {
    s.rndState = (Math.imul(s.rndState, 1664525) + 1013904223) >>> 0;
    return s.rndState / 4294967296;
  }

  function log(s, text, type) {
    s.chronicle.push({ t: s.t, day: s.day, text: text, type: type || 'info' });
    if (s.chronicle.length > 90) s.chronicle.shift();
  }

  // События чужого племени игрок не видит: летопись только о своих.
  function logOwner(s, st, text, type) {
    if (st && st.owner !== 0) return;
    log(s, text, type);
  }

  // ---------- знания племени: у каждого своё ----------
  function makeKnowledge() {
    return { research: null, done: {}, found: {}, deposits: {}, explore: { layer: 0, progress: 0 } };
  }

  function knowledgeOf(s, owner) {
    if (!s.knowledge) s.knowledge = {};
    const id = String(owner == null ? 0 : owner);
    if (!s.knowledge[id]) s.knowledge[id] = makeKnowledge();
    return s.knowledge[id];
  }

  function myKnowledge(s) { return knowledgeOf(s, 0); }

  function knows(s, owner, key) {
    return !!knowledgeOf(s, owner).done[key];
  }

  // слой уже изучен этим племенем
  function layerExplored(kn, idx) {
    return idx >= 0 && kn.explore.layer > idx;
  }

  function ownersOf(s) {
    const out = [];
    for (const st of settlements(s)) if (out.indexOf(st.owner) < 0) out.push(st.owner);
    return out;
  }

  // ---------- отношения ----------
  function relation(s, owner) {
    if (!s.relations || !s.relations[0]) return 50;
    return s.relations[0][owner] == null ? 50 : s.relations[0][owner];
  }

  function changeRelation(s, a, b, delta) {
    if (!s.relations) return;
    if (!s.relations[a]) s.relations[a] = {};
    if (!s.relations[b]) s.relations[b] = {};
    s.relations[a][b] = clamp((s.relations[a][b] == null ? 50 : s.relations[a][b]) + delta, 0, 100);
    s.relations[b][a] = clamp((s.relations[b][a] == null ? 50 : s.relations[b][a]) + delta, 0, 100);
  }

  // ---------- создание ----------
  function baseRes() {
    return { plants: 40, meat: 20, water: 40, wood: 30, stone: 20, salt: 0, hide: 0, leather: 0, clothes: 8, shoes: 0, weapons: 0, tools: 0, ore: 0, copper: 0, coins: 0, fcoins: 0, scrap: 0, dishes: 0 };
  }

  function makeSettlement(id, name, owner, x, y, opts) {
    opts = opts || {};
    return {
      id: id,
      name: name,
      owner: owner,
      x: x,
      y: y,
      pop: opts.pop || 8,
      children: [],
      housing: 0,
      happiness: 60,
      res: Object.assign(baseRes(), opts.res || {}),
      jobs: Object.assign({ food: 0, farm: 0, water: 0, salt: 0, wood: 0, stone: 0, hunt: 0, tanner: 0, master: 0, explore: 0, research: 0, nuggets: 0, mine: 0, smith: 0, smelter: 0 }, opts.jobs || {}),
      buildings: Object.assign({}, opts.buildings || {}),
      build: null,
      insulated: 0,
      toolsIssued: 0,
      bought: { clothes: 0, shoes: 0 },
      marketT: 0,
      smelt: { mastery: 0 },
      tannerMode: 'hide',
      masterMode: 'spear',
      smithMode: 'tools',
      prod: {},            // буфер дробных единиц изделий
      managed: false,      // ИИ управляет поселением (чужие или основанное)
      vector: 'balanced',  // вектор развития для ИИ
      growth: 0,
      hungry: 0,
      aiNext: 0
    };
  }

  function create(seed) {
    const own = makeSettlement(1, 'Наше племя', 0, 0.42, 0.58, {
      pop: 12,
      buildings: { dwelling: 3, tanner: 1, workshop: 1 },
      jobs: { food: 3, water: 2, wood: 1, stone: 1, tanner: 1, explore: 1 }
    });
    const neighbors = [];
    const names = ['Племя Красной реки', 'Лесное племя', 'Племя Серых скал', 'Речное племя', 'Племя Холма'];
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI / 2 + (i + 1) * (Math.PI * 2 / 6);
      neighbors.push(makeSettlement(i + 2, names[i], i + 1,
        0.5 + 0.34 * Math.cos(ang), 0.5 + 0.34 * Math.sin(ang), {
          pop: 6,
          buildings: { dwelling: 2 },
          jobs: { food: 2, water: 1, wood: 1, stone: 1, explore: 1 }
        }));
    }

    const s = {
      v: CFG.VERSION,
      seed: String(seed || 'tribe-' + Date.now()),
      rndState: hash(seed || 'tribe'),
      t: 0,
      day: 1,
      speed: 0,
      season: 0,
      era: 0,
      knowledge: {},
      relations: {},
      aiStyles: { 1: 'hunter', 2: 'farmer', 3: 'builder', 4: 'scholar', 5: 'trader' },
      chronicle: [],
      nextEvent: 9,
      planet: {
        name: 'Планета племени',
        settlements: [own].concat(neighbors)
      }
    };
    for (const st of s.planet.settlements) {
      st.housing = housingOf(st);
      knowledgeOf(s, st.owner);
    }
    // отношения 0..100: сначала все нейтральны
    for (let a = 0; a <= 5; a++) {
      s.relations[a] = {};
      for (let b = 0; b <= 5; b++) s.relations[a][b] = a === b ? 100 : 50;
    }
    log(s, 'Племя основано на планете. Соседей: 5.', 'start');
    return s;
  }

  // ---------- производные величины ----------
  function totalPop(st) { return st.pop + st.children.length; }
  function capitalPop(s) { return totalPop(capital(s)); }
  function seasonOf(s) { return SEASONS[Math.floor(s.t / CFG.SEASON_HOURS) % 4]; }
  function housingOf(st) { return (st.buildings.dwelling || 0) * BUILDINGS.dwelling.housing; }
  function effOf(st) {
    const shoes = ((st.res.shoes || 0) + ((st.bought && st.bought.shoes) || 0)) >= Math.max(1, st.pop) * 0.5 ? 0.05 : 0;
    return 0.7 + (st.happiness / 100) * 0.4 + shoes;
  }
  function resCap(st, key) {
    const base = CAPS[key] || 100;
    let cap = base * (1 + 0.5 * (st.buildings.warehouse || 0));
    // посуда хранит еду и воду: +1 к лимиту за штуку
    if (key === 'plants' || key === 'meat' || key === 'water') cap += Math.min(20, (st.res.dishes || 0));
    return Math.round(cap);
  }
  function storageCap(st) {
    return {
      plants: resCap(st, 'plants'), meat: resCap(st, 'meat'),
      water: resCap(st, 'water'), wood: resCap(st, 'wood'), stone: resCap(st, 'stone')
    };
  }

  function settlements(s) { return s.planet.settlements; }
  function settlement(s, id) {
    return s.planet.settlements.find(x => x.id === id) || null;
  }
  function capital(s) {
    return capitalOf(s, 0);
  }

  function capitalOf(s, owner) {
    return s.planet.settlements.find(x => x.owner === owner) || s.planet.settlements[0];
  }

  function assignedWorkers(st) {
    let sum = 0;
    for (const j of JOBS) sum += st.jobs[j.key] || 0;
    return sum;
  }

  function jobCap(s, st, key) {
    const def = JOBS.find(j => j.key === key);
    if (!def) return 0;
    if (def.building && !(st.buildings[def.building] > 0)) return 0;
    const kn = knowledgeOf(s, st.owner);
    if (def.armed && !kn.done.bowSpear) return 0;
    if (key === 'nuggets' && !kn.done.nuggets) return 0;
    if (key === 'salt' && !kn.found.salt && !layerExplored(kn, WATER_LAYER)) return 0;
    const current = st.jobs[key] || 0;
    const others = Math.max(0, assignedWorkers(st) - current);
    const buildUse = st.build ? (st.build.workers || 0) : 0;
    const freeFor = Math.max(0, st.pop - others - buildUse);
    if (def.fixed !== Infinity) return Math.min(def.fixed, freeFor);
    if (def.armed) return freeFor;
    return freeFor;
  }

  function normalizeJobs(s, st) {
    for (const j of JOBS) {
      const cap = jobCap(s, st, j.key);
      if ((st.jobs[j.key] || 0) > cap) st.jobs[j.key] = cap;
    }
    let total = assignedWorkers(st);
    let guard = 0;
    while (total > st.pop && guard++ < 500) {
      let worst = null;
      for (const j of JOBS) {
        if ((st.jobs[j.key] || 0) <= 0) continue;
        if (!worst || st.jobs[j.key] > st.jobs[worst]) worst = j.key;
      }
      if (!worst) break;
      st.jobs[worst]--;
      total--;
    }
  }

  function setJob(s, sid, key, value) {
    const st = settlement(s, sid);
    if (!st) return 0;
    const cap = jobCap(s, st, key);
    const v = clamp(Math.round(value), 0, cap);
    st.jobs[key] = v;
    normalizeJobs(s, st);
    syncTools(st);
    return st.jobs[key];
  }

  // ---------- стройка ----------
  function canBuild(s, sid, key) {
    const st = settlement(s, sid);
    if (!st) return { ok: false, why: 'Нет поселения' };
    const def = BUILDINGS[key];
    if (!def) return { ok: false, why: 'Неизвестная постройка' };
    if ((st.buildings[key] || 0) >= def.max) return { ok: false, why: 'Достигнут предел' };
    if (key === 'dwelling' && housingOf(st) >= CFG.MAX_POP) {
      return { ok: false, why: 'Планета не прокормит больше' };
    }
    if (def.tech && !knows(s, st.owner, def.tech)) return { ok: false, why: 'Нужна технология' };
    if (st.build) return { ok: false, why: 'Сначала достройте текущее' };
    for (const k in def.cost) {
      if ((st.res[k] || 0) + 1e-9 < def.cost[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + def.cost[k] };
      }
    }
    return { ok: true, def: def };
  }

  function startBuild(s, sid, key) {
    const chk = canBuild(s, sid, key);
    if (!chk.ok) return chk;
    const st = settlement(s, sid);
    const def = chk.def;
    for (const k in def.cost) st.res[k] -= def.cost[k];
    st.build = { key: key, progress: 0, workers: 0 };
    logOwner(s, st, st.name + ': начата стройка — ' + def.name, 'build');
    return { ok: true, def: def };
  }

  function freeWorkers(st) {
    return Math.max(0, st.pop - assignedWorkers(st));
  }

  // инструменты в руках рабочих: дерево, камень, земледелие
  function toolsNeeded(st) {
    return (st.jobs.wood || 0) + (st.jobs.stone || 0) + (st.jobs.farm || 0);
  }

  function syncTools(st) {
    if (st.toolsIssued == null) st.toolsIssued = 0;
    const need = toolsNeeded(st);
    if (need > st.toolsIssued) {
      const take = Math.min(need - st.toolsIssued, Math.floor(st.res.tools || 0));
      st.res.tools -= take;
      st.toolsIssued += take;
    } else if (need < st.toolsIssued) {
      st.res.tools += st.toolsIssued - need;
      st.toolsIssued = need;
    }
  }

  // ---------- утепление жилищ (не волшебство: тратим дерево и кожу) ----------
  const INSULATE_COST = { wood: 4, hide: 2 };

  function canInsulate(s, sid) {
    const st = settlement(s, sid);
    if (!st) return { ok: false, why: 'Нет поселения' };
    if (!knows(s, st.owner, 'warmHouses')) return { ok: false, why: 'Сначала изучите утепление' };
    const homes = st.buildings.dwelling || 0;
    if (homes <= 0) return { ok: false, why: 'Сначала постройте жилище' };
    if ((st.insulated || 0) >= homes) return { ok: false, why: 'Все жилища утеплены' };
    for (const k in INSULATE_COST) {
      if ((st.res[k] || 0) + 1e-9 < INSULATE_COST[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + INSULATE_COST[k] };
      }
    }
    return { ok: true };
  }

  function insulate(s, sid) {
    const chk = canInsulate(s, sid);
    if (!chk.ok) return chk;
    const st = settlement(s, sid);
    for (const k in INSULATE_COST) st.res[k] -= INSULATE_COST[k];
    st.insulated = (st.insulated || 0) + 1;
    logOwner(s, st, st.name + ': утеплено жилище (' + st.insulated + ' из ' + (st.buildings.dwelling || 0) + ').', 'build');
    return { ok: true };
  }

  function setBuildWorkers(s, sid, n) {
    const st = settlement(s, sid);
    if (!st || !st.build) return 0;
    st.build.workers = clamp(Math.round(n), 0, freeWorkers(st));
    normalizeJobs(s, st);
    syncTools(st);
    return st.build.workers;
  }

  function buildHours(key, workers) {
    if (!workers) return Infinity;
    return BUILDINGS[key].base / (workers * (1 + CFG.BUILD_PENALTY * Math.max(0, workers - 2)));
  }

  // ---------- исследования и разведка: у каждого племени свои ----------
  function totalHide(s, owner) {
    let sum = 0;
    for (const st of settlements(s)) if (st.owner === owner) sum += st.res.hide || 0;
    return sum;
  }

  // почему идея ещё закрыта (или '' если открыта)
  function ideaLocked(s, key, owner) {
    const idea = IDEAS[key];
    if (!idea) return 'Неизвестная идея';
    const kn = knowledgeOf(s, owner);
    if (idea.needs === 'copper' && !kn.found.copper) return 'Сначала найдите самородки меди';
    if (idea.needs === 'water' && !layerExplored(kn, WATER_LAYER)) return 'Сначала разведайте воду';
    if (idea.needs && IDEAS[idea.needs] && !kn.done[idea.needs]) {
      return 'Сначала изучите «' + IDEAS[idea.needs].name + '»';
    }
    if (key === 'tanning' && totalHide(s, owner) <= 0) return 'Добудьте кожу на охоте';
    return '';
  }

  function ideaVisible(s, key, owner) {
    owner = owner == null ? 0 : owner;
    const idea = IDEAS[key];
    if (!idea) return false;
    if (!ideaKnown(s, key, owner)) return false;
    const kn = knowledgeOf(s, owner);
    if (kn.done[key] || (kn.research && kn.research.key === key)) return false;
    if ((idea.era || 0) > s.era) return false;
    return !ideaLocked(s, key, owner);
  }

  // известно ли о идее вообще: неизвестное в древе скрыто туманом
  function ideaKnown(s, key, owner) {
    const idea = IDEAS[key];
    if (!idea) return false;
    const kn = knowledgeOf(s, owner);
    if (key === 'settle' && capitalPop(s) < 50) return false;
    if (key === 'chiefs' && !kn.done.settle) return false;
    if (kn.done[key]) return true;
    if (kn.revealed && kn.revealed[key]) return true;
    if (!idea.needs) return true;
    if (idea.needs === 'water') return layerExplored(kn, WATER_LAYER);
    if (idea.needs === 'copper') return !!kn.found.copper;
    if (IDEAS[idea.needs]) return !!kn.done[idea.needs];
    return true;
  }

  // идеи, открытые по пререквизитам (ресурсы не учитываем)
  function availableIdeas(s, owner) {
    owner = owner == null ? 0 : owner;
    const kn = knowledgeOf(s, owner);
    return Object.keys(IDEAS).filter(k =>
      (IDEAS[k].era || 0) <= s.era && !kn.done[k] && !ideaLocked(s, k, owner));
  }

  // состояние карточки в древе: done / busy / open / locked
  function ideaState(s, key, owner) {
    owner = owner == null ? 0 : owner;
    const kn = knowledgeOf(s, owner);
    const idea = IDEAS[key];
    if (!idea) return { state: 'locked', why: 'Неизвестная идея' };
    if (kn.done[key]) return { state: 'done', why: '' };
    if (kn.research && kn.research.key === key) return { state: 'busy', why: '' };
    if ((idea.era || 0) > s.era) return { state: 'locked', why: 'Следующая эпоха' };
    const lock = ideaLocked(s, key, owner);
    if (lock) return { state: 'locked', why: lock };
    if (kn.research) return { state: 'locked', why: 'Идёт другое исследование' };
    const chk = canResearch(s, key, owner);
    if (!chk.ok) return { state: 'open', why: chk.why };
    return { state: 'open', why: '' };
  }

  function canResearch(s, key, owner) {
    owner = owner == null ? 0 : owner;
    const idea = IDEAS[key];
    if (!idea) return { ok: false, why: 'Неизвестная идея' };
    const kn = knowledgeOf(s, owner);
    if (kn.done[key]) return { ok: false, why: 'Уже изучено' };
    if (kn.research) return { ok: false, why: 'Идёт другое исследование' };
    if ((idea.era || 0) > s.era) return { ok: false, why: 'Нужна следующая эпоха' };
    const lock = ideaLocked(s, key, owner);
    if (lock) return { ok: false, why: lock };
    const cap = capitalOf(s, owner);
    const upfront = {};
    for (const k in idea.cost) upfront[k] = idea.cost[k] * 0.25;
    for (const k in upfront) {
      if ((cap.res[k] || 0) + 1e-9 < upfront[k]) {
        return { ok: false, why: 'Не хватает: ' + RES[k].name + ' ' + Math.ceil(upfront[k]) };
      }
    }
    return { ok: true, idea: idea, upfront: upfront };
  }

  function startResearch(s, key, owner) {
    owner = owner == null ? 0 : owner;
    const chk = canResearch(s, key, owner);
    if (!chk.ok) return chk;
    const cap = capitalOf(s, owner);
    const kn = knowledgeOf(s, owner);
    for (const k in chk.upfront) cap.res[k] -= chk.upfront[k];
    kn.research = { key: key, progress: 0, need: chk.idea.hours };
    logOwner(s, cap, cap.name + ': начато исследование — ' + chk.idea.name, 'research');
    return { ok: true, idea: chk.idea };
  }

  function researchersOf(s, owner) {
    owner = owner == null ? 0 : owner;
    let n = 0;
    for (const st of settlements(s)) if (st.owner === owner) n += st.jobs.research || 0;
    return n;
  }

  function explorersOf(s, owner) {
    owner = owner == null ? 0 : owner;
    let n = 0;
    for (const st of settlements(s)) if (st.owner === owner) n += (st.jobs.explore || 0) * effOf(st);
    return n;
  }

  // ---------- ИИ соседних поселений ----------
  function aiBuild(s, st) {
    if (st.build) return;
    const list = [];
    if (totalPop(st) >= housingOf(st)) list.push('dwelling');
    if (!(st.buildings.well > 0) && knows(s, st.owner, 'wellDig')) list.push('well');
    if (!(st.buildings.tanner > 0) && st.res.hide > 0) list.push('tanner');
    if (!(st.buildings.workshop > 0) && knows(s, st.owner, 'bowSpear')) list.push('workshop');
    if (!(st.buildings.smelter > 0) && knows(s, st.owner, 'copperSmelt') && st.res.wood > 30) list.push('smelter');
    if (!(st.buildings.kuznya > 0) && knows(s, st.owner, 'copperForging') && (st.res.copper || 0) > 6) list.push('kuznya');
    if (!(st.buildings.mine > 0) && knows(s, st.owner, 'mining') && totalPop(st) >= 8) list.push('mine');
    if (!(st.buildings.farm > 0) && knows(s, st.owner, 'farming')) list.push('farm');
    if (st.res.wood > resCap(st, 'wood') * 0.85 && (st.buildings.warehouse || 0) < 2) list.push('warehouse');
    for (const key of list) {
      if (canBuild(s, st.id, key).ok) { startBuild(s, st.id, key); return; }
    }
  }

  // ИИ ведёт свои исследования сам
  function aiResearch(s, st) {
    const kn = knowledgeOf(s, st.owner);
    if (kn.research) return true;
    for (const key in IDEAS) {
      if ((IDEAS[key].era || 0) > s.era) continue;
      if (ideaVisible(s, key, st.owner) && canResearch(s, key, st.owner).ok) {
        startResearch(s, key, st.owner);
        return true;
      }
    }
    return false;
  }

  function aiGovern(s, st, dt) {
    if (st.owner === 0 && !st.managed) return;
    if (st.build) st.build.workers = Math.max(0, Math.min(st.build.workers || 0, freeWorkers(st)));

    st.aiNext = (st.aiNext == null ? 0 : st.aiNext) - dt;
    if (st.aiNext > 0) return;
    st.aiNext = 2;

    const eff = effOf(st);
    const eaters = totalPop(st);
    const capF = resCap(st, 'plants') + resCap(st, 'meat');
    const starving = (st.res.plants + st.res.meat) < capF * 0.2 || st.hungry > 0;
    const kn = knowledgeOf(s, st.owner);

    const jobs = {};
    for (const j of JOBS) jobs[j.key] = 0;
    let free = st.pop;
    const take = (k, n) => {
      const v = clamp(Math.round(n), 0, free);
      jobs[k] = v;
      free -= v;
    };

    const foodBase = Math.max(1, Math.ceil((eaters * CFG.FOOD_PER_POP) / (3 * eff)));
    const style = (s.aiStyles && s.aiStyles[st.owner]) || 'farmer';
    take('food', starving ? free : Math.max(1, foodBase + (style === 'farmer' ? 1 : style === 'hunter' || style === 'scholar' ? -1 : 0)));

    if (!starving) {
      const waterNeed = eaters * CFG.WATER_PER_POP;
      take('water', Math.ceil(waterNeed / (4 * eff)));

      // разведка: без неё не найти медь и воду, поэтому в приоритете
      const layer = kn.explore.layer < LAYERS.length ? LAYERS[kn.explore.layer] : null;
      if (layer && layer.era <= s.era && free >= 1) take('explore', 1);

      // стройматериалы важнее науки: без них племя не растёт
      if (free >= 1 && st.res.wood < resCap(st, 'wood')) take('wood', Math.min(free, 1));
      if (free >= 1 && st.res.stone < 60) take('stone', Math.min(free, 1));

      // земледелие: если есть поле и мотыги
      if (free >= 1 && (st.buildings.farm || 0) > 0 && (st.res.hoe || 0) > 0) {
        take('farm', Math.min(free, 2));
      }

      // оружие и охота
      if (kn.done.bowSpear && (st.buildings.workshop || 0) > 0 &&
          st.res.wood > 15 && (st.res.weapons || 0) < 4 && free >= 1) take('master', 1);
      const armed = Math.floor((st.res.weapons || 0) / 2);
      if (armed > 0 && free >= 1) take('hunt', Math.min(2, armed));
      if (st.res.hide > 2 && (st.buildings.tanner || 0) > 0 && free >= 1) {
        // кожевник: сначала одежда, потом обувь
        st.tannerMode = (st.res.clothes || 0) < eaters * 0.6 ? 'clothes' : 'shoes';
        take('tanner', 1);
      }

      // медь: самородки с поверхности и плавка
      if (free >= 2 && kn.done.nuggets && (st.res.ore || 0) < 20 && kn.deposits && kn.deposits.copper > 0) take('nuggets', 1);
      if (free >= 2 && (st.buildings.mine || 0) > 0 && kn.deposits && kn.deposits.copper > 0) take('mine', 1);
      if (free >= 2 && (st.buildings.smelter || 0) > 0 && (st.res.ore || 0) > 4 && st.res.wood > 8) take('smelter', 1);
      if (free >= 2 && (st.buildings.kuznya || 0) > 0 && (st.res.copper || 0) > 1 && st.res.wood > 5) {
        st.smithMode = (st.res.weapons || 0) < 6 ? 'weapons'
          : (st.res.tools || 0) < 6 ? 'tools'
          : (kn.done.coins && (st.res.coins || 0) < 120) ? 'coins' : 'dishes';
        take('smith', 1);
      }

      // знания: своё исследование
      if (free >= 1 && aiResearch(s, st)) take('research', 1);

      aiBuild(s, st);

      // характер племени
      if (style === 'hunter' && free >= 1) {
        if ((st.res.weapons || 0) >= 2) take('hunt', 1);
        else if ((st.buildings.workshop || 0) > 0 && st.res.wood > 10) take('master', 1);
      } else if (style === 'builder' && free >= 1) {
        take('wood', 1);
        if (free >= 1) take('stone', 1);
      } else if (style === 'scholar' && free >= 1) {
        if (aiResearch(s, st)) take('research', 1);
      } else if (style === 'trader' && free >= 1) {
        if ((st.buildings.kuznya || 0) > 0 && (st.res.copper || 0) > 1) take('smith', 1);
        else if ((st.buildings.smelter || 0) > 0 && (st.res.ore || 0) > 2) take('smelter', 1);
      }

      // вектор развития, заданный игроком
      if (st.vector === 'food' && free > 0) take('food', free);
      if (st.vector === 'build' && free > 0) {
        take('wood', Math.min(free, 2));
        if (free > 0) take('stone', Math.min(free, 1));
      }
      if (st.vector === 'science' && free > 0 && aiResearch(s, st)) take('research', 1);

      if (free >= 1 && st.res.wood < resCap(st, 'wood')) take('wood', Math.min(free, 2));
      if (free >= 1 && st.res.stone < 60) take('stone', Math.min(free, 1));
    }

    // на стройку — хотя бы один свободный
    if (st.build && free === 0) {
      for (const k of ['wood', 'stone', 'food']) {
        if (jobs[k] > 1) { jobs[k]--; free++; break; }
      }
    }

    st.jobs = jobs;
    normalizeJobs(s, st);
    if (st.build) st.build.workers = free;
  }

  // ---------- тик ----------
  // ---------- торговля ----------
    const TRADE_PRICE = { plants: 1, meat: 2, water: 1, wood: 1, stone: 1, salt: 3, hide: 1, leather: 2, ore: 2, copper: 3, tools: 4, weapons: 4, clothes: 3, shoes: 3, dishes: 3, coins: 1 };

  function tradeAllowed(s) {
    return knows(s, 0, 'coins') && knows(s, 1, 'coins');
  }

  // dir: 'sell' — мы отдаём ресурс, получаем чужие монеты; 'buy' — наоборот
  // что соседу нужно и что у него лишнее
  function tradeOffers(s, sid) {
    const st = settlement(s, sid);
    if (!st) return { wants: [], sells: [] };
    const me = capital(s);
    const keys = ['plants', 'meat', 'water', 'wood', 'stone', 'salt', 'hide', 'leather', 'copper'];
    const wants = [];
    const sells = [];
    for (const k of keys) {
      if (!RES[k]) continue;
      const cap = resCap(st, k);
      const have = st.res[k] || 0;
      const price = TRADE_PRICE[k] || 2;
      if (have < cap * 0.3 && (st.res.coins || 0) > 0) {
        const qty = Math.min(10, Math.ceil((cap * 0.3 - have) / Math.max(1, price)));
        if (qty > 0 && (me.res[k] || 0) >= qty) {
          wants.push({ key: k, qty: qty, price: qty * price, name: RES[k].name, icon: RES[k].icon });
        }
      } else if (have > cap * 0.7) {
        const qty = Math.min(10, Math.floor(have - cap * 0.6));
        if (qty > 0 && (me.res.fcoins || 0) >= qty * price) {
          sells.push({ key: k, qty: qty, price: qty * price, name: RES[k].name, icon: RES[k].icon });
        }
      }
    }
    return { wants: wants.slice(0, 3), sells: sells.slice(0, 3) };
  }

  function trade(s, sid, key, amount, dir) {
    if (!tradeAllowed(s)) return { ok: false, why: 'Нужны монеты у обоих племён' };
    const st = settlement(s, sid);
    if (!st || st.owner === 0) return { ok: false, why: 'Торгуют только с соседом' };
    const cap = settlement(s, capital(s).id);
    const n = Math.max(1, Math.floor(amount || 1));
    const price = TRADE_PRICE[key] || 2;
    const sum = n * price;
    if (dir === 'sell') {
      if ((cap.res[key] || 0) < n) return { ok: false, why: 'Нечего продавать' };
      if ((st.res[key] || 0) + n > resCap(st, key)) return { ok: false, why: 'У соседа нет места на складе' };
      const otherCoins = Math.floor(st.res.coins || 0);
      if (otherCoins < sum) return { ok: false, why: 'У соседа не хватает монет' };
      cap.res[key] -= n;
      cap.res.fcoins = (cap.res.fcoins || 0) + sum;
      st.res[key] = (st.res[key] || 0) + n;
      st.res.coins -= sum;
      changeRelation(s, 0, st.owner, 2);
      log(s, st.name + ': куплено у нас ' + RES[key].name + ' ×' + n, 'trade');
      return { ok: true };
    }
    if ((cap.res.fcoins || 0) < sum) return { ok: false, why: 'Не хватает чужих монет' };
    if ((st.res[key] || 0) < n) return { ok: false, why: 'У соседа нет такого запаса' };
    if ((cap.res[key] || 0) + n > resCap(cap, key)) return { ok: false, why: 'Склад полон' };
    cap.res.fcoins -= sum;
    cap.res[key] = (cap.res[key] || 0) + n;
    st.res[key] -= n;
    st.res.coins += sum;
    changeRelation(s, 0, st.owner, 2);
    log(s, st.name + ': продано нам ' + RES[key].name + ' ×' + n, 'trade');
    return { ok: true };
  }

  // ---------- слежка за соседом ----------
  function startScout(s, sid) {
    const st = settlement(s, sid);
    if (!st || st.owner === 0) return { ok: false, why: 'Следят только за чужими' };
    if (explorersOf(s, 0) <= 0) return { ok: false, why: 'Нужны разведчики' };
    if (s.scout && s.scout.sid === sid) return { ok: true };
    s.scout = { sid: sid, progress: 0 };
    return { ok: true };
  }

  function stopScout(s) { s.scout = null; }

  function tickScout(s, dt) {
    if (!s.scout) return;
    const st = settlement(s, s.scout.sid);
    if (!st || st.owner === 0) { s.scout = null; return; }
    const n = explorersOf(s, 0);
    if (n <= 0) return;
    s.scout.progress += n * 0.25 * dt;
    if (s.scout.progress < 8) return;
    s.scout.progress = 0;
    const knMe = knowledgeOf(s, 0);
    const knThem = knowledgeOf(s, st.owner);
    const unknown = Object.keys(knThem.done).filter(k => !knMe.done[k] && !(knMe.revealed && knMe.revealed[k]));
    if (!unknown.length) { s.scout = null; return; }
    const key = unknown[Math.floor(rand(s) * unknown.length)];
    knMe.revealed = knMe.revealed || {};
    knMe.revealed[key] = true;
    changeRelation(s, 0, st.owner, -8);
    log(s, 'Разведчики подсмотрели у соседа: ' + (IDEAS[key] ? IDEAS[key].name : key) + '.', 'scout');
  }

  // ---------- основание нового поселения ----------
  function canFound(s, sid) {
    const st = settlement(s, sid);
    if (!st) return { ok: false, why: 'Нет поселения' };
    if (st.owner !== 0) return { ok: false, why: 'Это чужое племя' };
    if (st.managed) return { ok: false, why: 'Этим поселением управляет ИИ' };
    if (!knows(s, 0, 'settle')) return { ok: false, why: 'Сначала изучите «Расселение»' };
    if (capitalPop(s) < 50) return { ok: false, why: 'Сначала 50 жителей в главном поселении' };
    const founded = settlements(s).filter(x => x.owner === 0 && x.managed).length;
    if (founded >= CFG.MAX_FOUNDED) {
      return { ok: false, why: 'Основано уже ' + founded + ' из ' + CFG.MAX_FOUNDED + ' поселений' };
    }
    if (settlements(s).length >= 8) return { ok: false, why: 'На планете уже 8 поселений' };
    if (st.pop < 6) return { ok: false, why: 'Нужно хотя бы 6 жителей' };
    const fill = housingOf(st) > 0 ? totalPop(st) / housingOf(st) : 0;
    if (fill < 0.75) return { ok: false, why: 'Сначала заполните жильё на 75%' };
    return { ok: true };
  }

  function found(s, sid) {
    const chk = canFound(s, sid);
    if (!chk.ok) return chk;
    const st = settlement(s, sid);
    const id = Math.max.apply(null, settlements(s).map(x => x.id)) + 1;
    const idx = settlements(s).length;
    const ang = -Math.PI / 2 + idx * (Math.PI * 2 / 8);
    const settlers = 4;
    st.pop -= settlers;
    const ns = makeSettlement(id, 'Поселение ' + id, 0,
      0.5 + 0.32 * Math.cos(ang), 0.5 + 0.32 * Math.sin(ang), {});
    ns.managed = knows(s, 0, 'chiefs');
    ns.vector = 'balanced';
    ns.pop = settlers;
    ns.buildings = { dwelling: 1 };
    ns.res = baseRes();
    ns.res.plants = 20;
    ns.res.meat = 10;
    ns.res.water = 30; ns.res.wood = 40; ns.res.stone = 20;
    ns.res.hide = 4;
    ns.smelt = { mastery: 0 };
    ns.insulated = 0;
    ns.housing = housingOf(ns);
    s.planet.settlements.push(ns);
    log(s, 'Основано новое поселение: ' + settlers + ' жителей ушли из ' + st.name + '.', 'found');
    return { ok: true, id: id };
  }


  // ---------- эпохи ----------
  function eraGoals(s) {
    const kn = myKnowledge(s);
    const founded = settlements(s).filter(x => x.owner === 0 && x.managed).length;
    let pop = 0;
    for (const st of settlements(s)) if (st.owner === 0) pop += totalPop(st);
    return [
      { key: 'smelt', text: 'Плавка меди', done: !!kn.done.copperSmelt },
      { key: 'forge', text: 'Ковка меди', done: !!kn.done.copperForging },
      { key: 'coins', text: 'Монеты', done: !!kn.done.coins },
      { key: 'settle', text: 'Основать 2 поселения', done: founded >= 2 },
      { key: 'pop', text: '30 жителей на планете', done: pop >= 30 }
    ];
  }

  function eraReady(s) {
    return s.era === 0 && eraGoals(s).every(g => g.done);
  }

  function checkEra(s) {
    if (!eraReady(s)) return false;
    s.era = 1;
    log(s, 'Племя вступило в эпоху Металлов: открылись недра и шахты.', 'era');
    return true;
  }

  function step(s, dt) {
    s.t += dt;
    s.day = Math.floor(s.t / CFG.DAY_HOURS) + 1;
    s.season = Math.floor(s.t / CFG.SEASON_HOURS) % 4;
    const season = SEASONS[s.season];

    for (const st of settlements(s)) {
      if (st.owner !== 0 || st.managed) aiGovern(s, st, dt);
      normalizeJobs(s, st);
      syncTools(st);
      tickSettlement(s, st, dt, season);
    }

    tickResearch(s, dt);
    tickExplore(s, dt);
    tickScout(s, dt);
    tickEvents(s, dt);
    checkEra(s);
  }

  function tickMarket(s, st, dt) {
    const kn = knowledgeOf(s, st.owner);
    if (!kn.done.coins) return;
    st.marketT = (st.marketT || 0) + dt;
    if (st.marketT < 1) return;
    const hours = Math.min(st.marketT, 6);
    st.marketT = 0;
    if (!st.bought) st.bought = { clothes: 0, shoes: 0 };

    // плата за работу
    let workers = 0;
    for (const j of JOBS) {
      if (j.key === 'research' || j.key === 'explore') continue;
      workers += st.jobs[j.key] || 0;
    }
    addWhole(st, 'coins', workers * 0.02 * hours);

    // покупки: сначала одежда, потом обувь
    const pop = totalPop(st);
    let bought = 0;
    while (st.res.coins >= 1 && bought < hours * 2) {
      if ((st.bought.clothes || 0) < pop && st.res.clothes > 0) {
        st.res.coins -= 1;
        st.res.clothes -= 1;
        st.bought.clothes = (st.bought.clothes || 0) + 1;
      } else if ((st.bought.shoes || 0) < Math.ceil(pop * 0.5) && st.res.shoes > 0) {
        st.res.coins -= 1;
        st.res.shoes -= 1;
        st.bought.shoes = (st.bought.shoes || 0) + 1;
      } else {
        break;
      }
      bought++;
    }
  }

  function tickSettlement(s, st, dt, season) {
    const winter = season.key === 'winter';
    const known = key => knows(s, st.owner, key);
    const eff = effOf(st) * (known('cleanWater') ? 1.05 : 1) * (known('bronze') ? 1.05 : 1);
    const need = toolsNeeded(st);
    const supply = need > 0 ? Math.min(1, st.toolsIssued / need) : 1;
    const toolBonus = 1 + 0.25 * supply;
    const hasTools = st.toolsIssued > 0;
    const J = st.jobs;
    const woodBonus = hasTools && st.masterMode === 'axe' ? 1.3 : 1;
    const stoneBonus = hasTools && st.masterMode === 'pick' ? 1.3 : 1;
    const waterPerWorker = (st.buildings.well || 0) > 0 ? RATES.waterWell : RATES.water;

    st.res.plants += (J.food || 0) * RATES.food * eff * (winter ? 0.5 : 1) * toolBonus * dt;
    // земледелие: урожай зависит от инструментов (мотыг) в руках
    if ((J.farm || 0) > 0 && (st.buildings.farm || 0) > 0) {
      st.res.plants += (J.farm || 0) * RATES.farm * eff * (0.3 + 0.7 * supply) * (winter ? 0 : 1) * dt;
    }
    // собирательство даёт и немного живности: яйца, мелкая дичь
    st.res.meat += (J.food || 0) * RATES.meatFromFood * eff * (winter ? 0.5 : 1) * dt;
    st.res.water += (J.water || 0) * waterPerWorker * eff * dt;
    st.res.wood += (J.wood || 0) * RATES.wood * eff * (winter ? 0.8 : 1) * toolBonus * woodBonus * dt;
    st.res.stone += (J.stone || 0) * RATES.stone * eff * toolBonus * stoneBonus * dt;
    if (known('fishing')) st.res.meat += (J.water || 0) * RATES.fish * eff * (known('netting') ? 2 : 1) * dt;

    // соль: залежи на поверхности или выпаривание из воды
    if ((J.salt || 0) > 0) {
      const kn = knowledgeOf(s, st.owner);
      const rate = kn.found.salt ? RATES.saltDeposit : (layerExplored(kn, WATER_LAYER) ? RATES.saltWater : 0);
      st.res.salt += (J.salt || 0) * rate * eff * dt;
    }

    if ((J.hunt || 0) > 0) {
      const total = J.hunt || 0;
      const armed = Math.min(total, Math.floor((st.res.weapons || 0) / 2));
      const unarmed = Math.max(0, total - armed);
      const foodBonus = st.masterMode === 'bow' ? 1.5 : 1;
      const hideBonus = st.masterMode === 'spear' ? 1.8 : 1;
      if (armed > 0) {
        st.res.meat += armed * RATES.huntMeat * foodBonus * eff * dt;
        st.res.hide += armed * RATES.huntHide * hideBonus * eff * dt;
      }
      if (unarmed > 0) {
        // руками и палкой — слабо, но охота доступна сразу
        st.res.meat += unarmed * RATES.huntMeat * 0.33 * eff * dt;
        st.res.hide += unarmed * RATES.huntHide * 0.33 * eff * dt;
      }
    }

    if ((J.tanner || 0) > 0) {
      const n = J.tanner;
      const rate = 0.5 * (known('tanning') ? 1.5 : 1) * (hasTools && st.masterMode === 'knife' ? 1.3 : 1);
      if (st.tannerMode === 'hide') {
        // шкуры → кожа
        const use = Math.min(st.res.hide, n * rate * 1.4 * dt);
        st.res.hide -= use;
        addWhole(st, 'leather', use);
      } else {
        // кожа → одежда или обувь
        const use = Math.min(st.res.leather, n * rate * dt);
        st.res.leather -= use;
        addWhole(st, st.tannerMode === 'shoes' ? 'shoes' : 'clothes', use);
      }
    }

    if ((J.master || 0) > 0) {
      const n = J.master;
      if (st.masterMode === 'hoe' && known('stoneTools')) {
        const wood = Math.min(st.res.wood, n * 0.4 * dt);
        const stone = Math.min(st.res.stone, n * 0.3 * dt);
        st.res.wood -= wood;
        st.res.stone -= stone;
        addWhole(st, 'tools', n * 0.5 * dt * Math.min(1, (wood + stone) / Math.max(1e-6, n * 0.7 * dt)));
      } else if (st.masterMode === 'axe' || st.masterMode === 'pick' || st.masterMode === 'knife') {
        const wood = Math.min(st.res.wood, n * 0.5 * dt);
        const stone = Math.min(st.res.stone, n * 0.4 * dt);
        st.res.wood -= wood;
        st.res.stone -= stone;
        addWhole(st, 'tools', n * 0.6 * dt * Math.min(1, (wood + stone) / Math.max(1e-6, n * 0.9 * dt)) * (known('stoneTools') ? 1.3 : 1));
      } else {
        const wood = Math.min(st.res.wood, n * 0.5 * dt);
        st.res.wood -= wood;
        addWhole(st, 'weapons', n * 0.8 * dt * Math.min(1, wood / Math.max(1e-6, n * 0.5 * dt)));
      }
    }

    if ((J.smith || 0) > 0 && (st.buildings.kuznya || 0) > 0) {
      const n = J.smith;
      const copperUse = Math.min(st.res.copper, n * 0.25 * dt);
      const woodUse = Math.min(st.res.wood, n * 0.1 * dt);
      st.res.copper -= copperUse;
      st.res.wood -= woodUse;
      const ok = copperUse >= n * 0.25 * dt - 1e-9;
      if (ok && st.smithMode === 'dishes' && known('copperWare')) {
        addWhole(st, 'dishes', n * 0.4 * dt);
      } else if (ok && st.smithMode === 'coins' && known('coins')) {
        addWhole(st, 'coins', n * 0.5 * dt);
      } else if (ok && st.smithMode === 'weapons') {
        addWhole(st, 'weapons', n * 0.4 * dt);
      } else if (ok) {
        addWhole(st, 'tools', n * 0.4 * dt);
      }
    }

    if ((J.mine || 0) > 0 && (st.buildings.mine || 0) > 0) {
      const kn = knowledgeOf(s, st.owner);
      const dep = kn.deposits ? (kn.deposits.copper || 0) : 0;
      if (dep > 0) {
        const boost = known('bronze') ? 1.2 : 1;
        const take = Math.min(dep, (J.mine || 0) * 1.2 * eff * boost * dt);
        kn.deposits.copper -= take;
        st.res.ore += take;
      }
    }

    if ((J.nuggets || 0) > 0) {
      const kn = knowledgeOf(s, st.owner);
      const dep = kn.deposits ? (kn.deposits.copper || 0) : 0;
      const n = J.nuggets || 0;
      if (dep > 0) {
        const take = Math.min(dep, n * 1.2 * eff * dt);
        kn.deposits.copper -= take;
        st.res.ore += take;
      } else {
        // река приносит крупинки: медленно, но тупика нет
        st.res.ore += n * 0.15 * eff * dt;
      }
    }

    if ((J.smelter || 0) > 0 && (st.buildings.smelter || 0) > 0) {
      const n = J.smelter;
      const oreUse = Math.min(st.res.ore, n * 0.6 * dt);
      const woodUse = Math.min(st.res.wood, n * 0.4 * dt);
      st.res.ore -= oreUse;
      st.res.wood -= woodUse;
      const fuelOk = woodUse >= n * 0.4 * dt - 1e-9;
      if (fuelOk && oreUse > 0) {
        if (st.smelt.mastery < 1) {
          st.smelt.mastery = Math.min(1, st.smelt.mastery + CFG.MASTERY_PER_HOUR * n * dt);
          st.res.scrap += 0.1 * dt;
          if (st.smelt.mastery >= 1) logOwner(s, st, st.name + ': плавильня освоена, мастер научился плавить медь.', 'smith');
        } else {
          // часть переплавленного идёт в медь, часть — в брак
          st.res.copper += 0.36 * n * dt;
          st.res.scrap += 0.04 * dt;
          // брак не выбрасывают: его переплавляют, меди выходит меньше
          if (st.res.scrap > 0) {
            const back = Math.min(st.res.scrap, n * 0.4 * dt);
            st.res.scrap -= back;
            st.res.copper += back * 0.3;
          }
        }
      }
    }

    // потребление: едим то, что есть; без обоих — голод
    const eaters = totalPop(st);
    let needFood = eaters * CFG.FOOD_PER_POP * dt;
    const fromPlants = Math.min(st.res.plants, needFood);
    st.res.plants -= fromPlants;
    needFood -= fromPlants;
    const fromMeat = Math.min(st.res.meat, needFood);
    st.res.meat -= fromMeat;
    needFood -= fromMeat;
    st.res.water -= eaters * CFG.WATER_PER_POP * dt;
    st.res.salt -= eaters * 0.01 * dt;

    let hungry = needFood > 0.001;
    if (st.res.water < 0) { st.res.water = 0; hungry = true; }
    if (st.res.salt < 0) st.res.salt = 0;
    if (hungry) st.hungry += dt; else st.hungry = Math.max(0, st.hungry - dt * 2);

    // голод убивает быстро
    if (hungry && st.hungry > CFG.STARVE_GRACE && rand(s) < CFG.STARVE_RATE * dt) {
      if (st.pop > 1) {
        st.pop -= 1;
        logOwner(s, st, st.name + ': житель погиб от голода.', 'death');
      }
    }

    // поломка инструментов в руках; бронзовые не ломаются
    if (st.toolsIssued > 0 && !known('bronze') && rand(s) < st.toolsIssued * 0.012 * dt) {
      if ((st.res.tools || 0) >= 1) {
        st.res.tools -= 1;
        logOwner(s, st, st.name + ': инструмент сломался, взяли новый со склада.', 'wear');
      } else {
        st.toolsIssued = Math.max(0, st.toolsIssued - 1);
        logOwner(s, st, st.name + ': инструмент сломался, работать нечем.', 'wear');
      }
    }

    // стройка
    if (st.build) {
      const def = BUILDINGS[st.build.key];
      const n = clamp(st.build.workers, 0, freeWorkers(st));
      if (n > 0) {
        st.build.progress += dt * n * (1 + CFG.BUILD_PENALTY * Math.max(0, n - 2)) / def.base;
        if (st.build.progress >= 1) {
          st.buildings[st.build.key] = (st.buildings[st.build.key] || 0) + 1;
          if (st.build.key === 'dwelling') st.housing = housingOf(st);
          logOwner(s, st, st.name + ': построено — ' + def.name, 'build');
          st.build = null;
        }
      }
    }

    // дети
    if (st.children.length) {
      st.children = st.children.filter(born => {
        if (s.t - born >= CFG.MATURE_HOURS) {
          st.pop += 1;
          logOwner(s, st, st.name + ': ребёнок вырос и стал работником.', 'pop');
          return false;
        }
        return true;
      });
    }

    // прирост; за пределом планеты население не растёт
    const room = housingOf(st) - totalPop(st);
    if (room > 0 && totalPop(st) < CFG.MAX_POP && !hungry && st.happiness >= 45) {
      st.growth += dt * 0.005 * Math.max(1, st.pop);
      if (st.growth >= 1) {
        st.growth = 0;
        st.children.push(s.t);
        logOwner(s, st, st.name + ': родился ребёнок.', 'pop');
      }
    }

    // покупки за монеты
    tickMarket(s, st, dt);

    // счастье
    let target = 55;
    if (st.res.plants + st.res.meat < 5) target -= 25;
    else if (st.res.plants + st.res.meat < 20) target -= 10;
    if (st.res.plants > 0 && st.res.meat > 0) target += 3;
    if ((st.res.salt || 0) >= totalPop(st) * 0.1) target += 5;
    if (st.res.water < 5) target -= 25; else if (st.res.water < 15) target -= 10;
    if (totalPop(st) > housingOf(st)) target -= 15;
    else if (totalPop(st) >= housingOf(st)) target -= 5;
    const clothesHave = (st.res.clothes || 0) + ((st.bought && st.bought.clothes) || 0);
    if (clothesHave < totalPop(st) * 0.5) target -= 8;
    // покупки за монеты: жители одеваются и обуваются
    if (st.bought) target += Math.min(6, (st.bought.clothes || 0) * 0.25 + (st.bought.shoes || 0) * 0.15);
    // холодно зимой, но утеплённые дома греют — за каждое утеплённое жилище
    if (winter) {
      const warm = Math.min(1, (st.insulated || 0) / Math.max(1, st.buildings.dwelling || 0));
      target -= 10 * (1 - warm);
    }
    if (known('cleanWater')) target += 4;
    if ((st.res.shoes || 0) >= totalPop(st) * 0.5) target += 3;
    target += Math.min(6, (st.res.dishes || 0) * 0.3);
    if ((st.buildings.warehouse || 0) > 0) target += Math.min(10, st.buildings.warehouse * 3);
    target = clamp(target, 0, 100);
    st.happiness += (target - st.happiness) * Math.min(1, dt * 0.5);
    st.housing = housingOf(st);

    // лимиты
    for (const k in st.res) {
      const cap = resCap(st, k);
      if (st.res[k] > cap) st.res[k] = cap;
      if (st.res[k] < 0) st.res[k] = 0;
    }
  }

  function tickResearch(s, dt) {
    for (const owner of ownersOf(s)) {
      const kn = knowledgeOf(s, owner);
      if (!kn.research) continue;
      if (researchersOf(s, owner) <= 0) continue;
      const idea = IDEAS[kn.research.key];
      if (!idea) { kn.research = null; continue; }
      const cap = capitalOf(s, owner);
      const perHour = {};
      let canPay = true;
      for (const k in idea.cost) {
        perHour[k] = idea.cost[k] * 0.75 / idea.hours;
        if ((cap.res[k] || 0) < perHour[k] * dt) canPay = false;
      }
      if (!canPay) continue;
      for (const k in perHour) cap.res[k] -= perHour[k] * dt;
      let effSum = 0;
      for (const st of settlements(s)) {
        if (st.owner === owner) effSum += (st.jobs.research || 0) * effOf(st);
      }
      kn.research.progress += effSum * dt;
      if (kn.research.progress >= kn.research.need) {
        kn.done[kn.research.key] = true;
        kn.research = null;
        logOwner(s, cap, cap.name + ': изучено — ' + idea.name + '.', 'research');
      }
    }
  }

  function tickExplore(s, dt) {
    for (const owner of ownersOf(s)) {
      const kn = knowledgeOf(s, owner);
      if (kn.explore.layer >= LAYERS.length) continue;
      const layer = LAYERS[kn.explore.layer];
      if (layer.era > s.era) continue; // недра откроются в следующей эпохе
      if (explorersOf(s, owner) <= 0) continue;
      kn.explore.progress += explorersOf(s, owner) * 0.5 * dt;
      if (kn.explore.progress < layer.hours) continue;
      kn.explore.progress = 0;
      kn.explore.layer++;
      const cap = capitalOf(s, owner);
      if (layer.reveal) {
        for (const k in layer.reveal) cap.res[k] = (cap.res[k] || 0) + layer.reveal[k];
      }
      if (layer.deposit) {
        kn.deposits = kn.deposits || {};
        for (const k in layer.deposit) {
          kn.deposits[k] = (kn.deposits[k] || 0) + layer.deposit[k];
          kn.found[k] = true;
        }
      }
      if (layer.water) kn.found.water = true;
      if (layer.key === 'surface' && rand(s) < 0.5) kn.found.salt = true;
      logOwner(s, cap, cap.name + ': разведка — ' + layer.name + '. ' + layer.note + '.', 'explore');
    }
  }

  function tickEvents(s, dt) {
    s.nextEvent -= dt;
    if (s.nextEvent > 0) return;
    s.nextEvent = 8 + rand(s) * 6;
    const cap = capital(s);
    const r = rand(s);
    if (r < 0.3) {
      if (cap.res.plants + cap.res.meat > 25) {
        cap.res.plants = Math.max(0, cap.res.plants - 10);
        cap.pop += 1;
        log(s, 'Странники попросили еды и остались жить в племени. +1 житель.', 'event');
      } else {
        log(s, 'Странники прошли мимо: еды не хватило, чтобы их принять.', 'event');
      }
    } else if (r < 0.55) {
      const loss = cap.res.plants * 0.2;
      cap.res.plants -= loss;
      log(s, 'Засуха. Потеряно растительной еды: ' + Math.round(loss) + '.', 'event');
    } else if (r < 0.78) {
      cap.res.meat += 20;
      log(s, 'Удачная охота: запас мяса пополнился.', 'event');
    } else {
      if ((cap.res.weapons || 0) >= 2) {
        log(s, 'Хищники подходили к поселению, но охотники их отогнали.', 'event');
      } else {
        cap.res.meat = Math.max(0, cap.res.meat - 10);
        log(s, 'Хищники утащили часть мяса. Нужно оружие.', 'event');
      }
    }
  }

  function tick(s, hours) {
    if (!isFinite(hours) || hours <= 0) return;
    let left = Math.min(hours, 24 * 5);
    let guard = 0;
    while (left > 1e-9 && guard++ < 4000) {
      const dt = Math.min(1, left);
      step(s, dt);
      left -= dt;
    }
  }

  // ---------- сводка для интерфейса ----------
  function timeLabel(t) {
    const h = Math.floor(t % 24);
    const m = Math.floor((t % 1) * 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function settlementSnapshot(s, st) {
    const season = seasonOf(s);
    const winter = season.key === 'winter';
    const eff = effOf(st);
    const J = st.jobs;
    const kn = knowledgeOf(s, st.owner);
    const toolBonus = 1 + 0.25 * Math.min(1, (st.res.tools || 0) / Math.max(1, st.pop));
    const plantsRate = (J.food || 0) * RATES.food * eff * (winter ? 0.5 : 1) * toolBonus
      + (() => {
        const f = J.farm || 0;
        if (f <= 0 || !(st.buildings.farm > 0)) return 0;
        const hoes = Math.min(f, Math.floor(st.res.hoe || 0));
        return (hoes * RATES.farm + (f - hoes) * 0.3) * eff * (winter ? 0 : 1);
      })();
    const meatRate = Math.min(J.hunt || 0, Math.floor((st.res.weapons || 0) / 2)) * RATES.huntMeat * eff * (st.masterMode === 'bow' ? 1.5 : 1)
      + (J.food || 0) * RATES.meatFromFood * eff
      + (kn.done.fishing ? (J.water || 0) * RATES.fish * eff * (kn.done.netting ? 2 : 1) : 0);
    const foodUse = totalPop(st) * CFG.FOOD_PER_POP;
    const waterPerWorker = (st.buildings.well || 0) > 0 ? RATES.waterWell : RATES.water;
    const waterFromJobs = (J.water || 0) * waterPerWorker * eff;
    const waterFromWell = 0;
    const waterUse = totalPop(st) * CFG.WATER_PER_POP;
    const waterRate = waterFromJobs + waterFromWell - waterUse;
    const saltRate = (J.salt || 0) * (kn.found.salt ? RATES.saltDeposit : (layerExplored(kn, WATER_LAYER) ? RATES.saltWater : 0)) * eff - totalPop(st) * 0.01;
    const nextLayer = kn.explore.layer < LAYERS.length ? LAYERS[kn.explore.layer] : null;
    return {
      id: st.id,
      name: st.name,
      owner: st.owner,
      x: st.x,
      y: st.y,
      pop: st.pop,
      children: st.children.length,
      housing: housingOf(st),
      happiness: Math.round(st.happiness),
      eff: Math.round(eff * 100),
      plantsRate: r1(plantsRate),
      meatRate: r1(meatRate),
      foodUse: r1(foodUse),
      saltRate: r1(saltRate),
      waterRate: r1(waterRate),
      waterFromWell: r1(waterFromWell),
      waterFromJobs: r1(waterFromJobs),
      waterPerWorker: waterPerWorker,
      waterUse: r1(waterUse),
      insulated: st.insulated || 0,
      toolsIssued: st.toolsIssued || 0,
      toolsNeed: toolsNeeded(st),
      dwellings: st.buildings.dwelling || 0,
      bought: st.bought || { clothes: 0, shoes: 0 },
      managed: !!st.managed,
      aiStyle: (s.aiStyles && s.aiStyles[st.owner]) || '',
      vector: st.vector || 'balanced',
      build: st.build,
      mastery: st.smelt.mastery,
      tannerMode: st.tannerMode,
      masterMode: st.masterMode,
      smithMode: st.smithMode,
      research: kn.research ? {
        key: kn.research.key,
        name: IDEAS[kn.research.key] ? IDEAS[kn.research.key].name : '',
        progress: kn.research.progress,
        need: kn.research.need
      } : null,
      explore: {
        layer: nextLayer ? nextLayer.name : null,
        progress: nextLayer ? clamp(kn.explore.progress / nextLayer.hours, 0, 1) : 1,
        open: !!nextLayer && nextLayer.era <= s.era
      },
      copper: !!kn.found.copper,
      caps: {
        plants: resCap(st, 'plants'), meat: resCap(st, 'meat'),
        food: resCap(st, 'plants') + resCap(st, 'meat'),
        water: resCap(st, 'water'), salt: resCap(st, 'salt'),
        wood: resCap(st, 'wood'), stone: resCap(st, 'stone'),
        ore: resCap(st, 'ore'), copper: resCap(st, 'copper'),
        coins: resCap(st, 'coins'), fcoins: resCap(st, 'fcoins'),
        hide: resCap(st, 'hide'), leather: resCap(st, 'leather'),
        clothes: resCap(st, 'clothes'), shoes: resCap(st, 'shoes'),
        weapons: resCap(st, 'weapons'), tools: resCap(st, 'tools'),
        dishes: resCap(st, 'dishes'), scrap: resCap(st, 'scrap')
      }
    };
  }

  function snapshot(s, owner) {
    owner = owner == null ? 0 : owner;
    const kn = knowledgeOf(s, owner);
    const season = seasonOf(s);
    const era = ERAS[s.era] || ERAS[0];
    const layer = kn.explore.layer < LAYERS.length ? LAYERS[kn.explore.layer] : null;
    return {
      day: s.day,
      time: timeLabel(s.t),
      season: season,
      seasonName: season.name,
      era: s.era,
      eraName: era.name,
      eraNote: era.note,
      goals: eraGoals(s),
      eraReady: eraReady(s),
      research: kn.research,
      layer: layer,
      layerOpen: !!layer && layer.era <= s.era,
      layerProgress: layer ? clamp(kn.explore.progress / layer.hours, 0, 1) : 1,
      layersOpen: LAYERS.filter(l => l.era <= s.era).length,
      researchers: researchersOf(s, owner),
      explorers: r1(explorersOf(s, owner)),
      copper: !!kn.found.copper,
      water: layerExplored(kn, WATER_LAYER),
      deposits: {
        copper: kn.deposits && kn.deposits.copper ? Math.round(kn.deposits.copper) : 0
      },
      settlements: s.planet.settlements.map(st => settlementSnapshot(s, st))
    };
  }

  function serialize(s) {
    const copy = JSON.parse(JSON.stringify(s));
    delete copy._terrain;
    delete copy._territories;
    return copy;
  }

  function deserialize(raw) {
    if (!raw || raw.v !== CFG.VERSION || !raw.planet || !raw.planet.settlements) return null;
    const s = create(raw.seed);
    s.t = raw.t || 0;
    s.day = raw.day || 1;
    s.speed = raw.speed || 0;
    s.season = raw.season || 0;
    s.era = raw.era || 0;
    s.rndState = raw.rndState || s.rndState;
    s.chronicle = raw.chronicle || [];
    s.nextEvent = raw.nextEvent != null ? raw.nextEvent : 9;
    s.scout = raw.scout || null;
    s.aiStyles = raw.aiStyles || { 1: 'hunter', 2: 'farmer', 3: 'builder', 4: 'scholar', 5: 'trader' };
    s.relations = raw.relations || {};
    if (!s.relations[0]) {
      s.relations = {};
      for (let a = 0; a <= 5; a++) {
        s.relations[a] = {};
        for (let b = 0; b <= 5; b++) s.relations[a][b] = a === b ? 100 : 50;
      }
    }
    s.planet = raw.planet;
    for (const st of s.planet.settlements) {
      st.res = Object.assign(baseRes(), st.res || {});
      st.jobs = Object.assign({ food: 0, farm: 0, water: 0, salt: 0, wood: 0, stone: 0, hunt: 0, tanner: 0, master: 0, explore: 0, research: 0, nuggets: 0, smith: 0, smelter: 0 }, st.jobs || {});
      delete st.jobs.mine;
      st.buildings = st.buildings || {};
      delete st.buildings.mine;
      st.smelt = st.smelt || { mastery: 0 };
      st.tannerMode = st.tannerMode || 'hide';
      st.masterMode = st.masterMode || 'bow';
      st.smithMode = st.smithMode || 'tools';
      st.bought = st.bought || { clothes: 0, shoes: 0 };
      st.marketT = st.marketT || 0;
      st.prod = st.prod || {};
      st.managed = !!st.managed;
      st.vector = st.vector || 'balanced';
      if (st.masterMode === 'weapons') st.masterMode = 'spear';
      if (st.masterMode === 'tools') st.masterMode = 'axe';
      if (st.masterMode === 'bow' && !knows(s, 0, 'bowSpear')) st.masterMode = 'spear';
      st.children = st.children || [];
      st.insulated = Math.min(st.insulated || 0, st.buildings.dwelling || 0);
      st.toolsIssued = st.toolsIssued || 0;
      st.housing = housingOf(st);
      st.hungry = st.hungry || 0;
      st.aiNext = st.aiNext || 0;
    }
    // знания у каждого племени свои
    s.knowledge = {};
    for (const st of s.planet.settlements) knowledgeOf(s, st.owner);
    if (raw.knowledge) {
      for (const id in raw.knowledge) {
        const src = raw.knowledge[id] || {};
        const kn = knowledgeOf(s, id);
        kn.research = src.research || null;
        kn.done = src.done || {};
        kn.found = src.found || {};
        kn.deposits = src.deposits || {};
        kn.explore = src.explore || { layer: 0, progress: 0 };
      }
    }
    for (const st of s.planet.settlements) normalizeJobs(s, st);
    return s;
  }

  const API = {
    CFG, ERAS, SEASONS, RES, CAPS, RATES, JOBS, BUILDINGS, IDEAS, LAYERS,
    MAP_N, TERRAIN_COST, terrainOf, territoriesOf, territoryOwnerAt,
    create, tick, snapshot, settlementSnapshot, serialize, deserialize,
    settlements, settlement, capital, capitalOf,
    knowledgeOf, myKnowledge, knows, layerExplored, ownersOf,
    startScout, stopScout, canFound, found,
    relation, changeRelation,
    eraGoals, eraReady, checkEra,
    setJob, jobCap, normalizeJobs, assignedWorkers, freeWorkers,
    canBuild, startBuild, setBuildWorkers, buildHours,
    canInsulate, insulate, INSULATE_COST,
    toolsNeeded, syncTools,
    ideaVisible, ideaLocked, ideaKnown, availableIdeas, ideaState, canResearch, startResearch,
    tradeAllowed, trade, TRADE_PRICE, tradeOffers,
    totalPop, housingOf, seasonOf, timeLabel, effOf, resCap, storageCap,
    rand, log
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.TRIBE = API;
})(typeof self !== 'undefined' ? self : this);
