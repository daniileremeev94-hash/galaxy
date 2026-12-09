/* ==========================================================================
   Данные игры: ресурсы, постройки, технологии, параметры мира.
   Файл не трогает DOM — его можно использовать и на сервере.
   ========================================================================== */
(function (root) {
  'use strict';

  const CONFIG = {
    HEX_W: 120,
    HEX_H: 120,
    BH_COUNT: 5,
    NEBULAE: 576,
    METEORS: 432,
    STARS: 32000,
    PLANETS: 235000,
    DWARFS: 30000,
    DAY_HOURS: 24,
    START_DAY: 1,
    SAVE_KEY: 'hex14400.save.v2',
    AUTOSAVE_SEC: 20,
    SPEEDS: [0, 1, 60, 600, 3600],
    MAX_POP_PER_HABITAT: 1200,
    WORKER_SHARE: 0.5,          // доля трудоспособных
    TAX_PER_POP_HOUR: 0.002,    // денег с человека в час
    FOOD_PER_POP_HOUR: 0.0009,  // тонн еды на человека в час
    WATER_PER_POP_HOUR: 0.0012
  };

  // ---------- Ресурсы ----------
  const CATS = [
    { key: 'raw', name: 'Сырьё' },
    { key: 'food', name: 'Продовольствие' },
    { key: 'materials', name: 'Материалы' },
    { key: 'energy', name: 'Энергия и топливо' },
    { key: 'finance', name: 'Финансы' }
  ];

  const RESOURCES = [
    { key: 'water',      name: 'Вода',               cat: 'raw', icon: '💧', unit: 'т' },
    { key: 'wood',       name: 'Дерево',             cat: 'raw', icon: '🌲', unit: 'т' },
    { key: 'coal',       name: 'Уголь',              cat: 'raw', icon: '⬛', unit: 'т' },
    { key: 'oil',        name: 'Нефть',              cat: 'raw', icon: '🛢', unit: 'т' },
    { key: 'iron',       name: 'Железо',             cat: 'raw', icon: '⛓', unit: 'т' },
    { key: 'stone',      name: 'Камень',             cat: 'raw', icon: '⛰', unit: 'т' },
    { key: 'sand',       name: 'Песок',              cat: 'raw', icon: '🏖', unit: 'т' },
    { key: 'sulfur',     name: 'Сера',               cat: 'raw', icon: '🧪', unit: 'т' },
    { key: 'copper',     name: 'Медь',               cat: 'raw', icon: '🟠', unit: 'т' },
    { key: 'zinc',       name: 'Цинк',               cat: 'raw', icon: '⚙️', unit: 'т' },
    { key: 'lead',       name: 'Свинец',             cat: 'raw', icon: '🔩', unit: 'т' },
    { key: 'aluminum',   name: 'Алюминий',           cat: 'raw', icon: '🥫', unit: 'т' },
    { key: 'tungsten',   name: 'Вольфрам',           cat: 'raw', icon: '🔧', unit: 'т' },
    { key: 'silver',     name: 'Серебро',            cat: 'raw', icon: '⚪', unit: 'т' },
    { key: 'gold',       name: 'Золото',             cat: 'raw', icon: '🟡', unit: 'т' },
    { key: 'uranium',    name: 'Уран',               cat: 'raw', icon: '☢️', unit: 'т' },
    { key: 'hydrogen',   name: 'Водород',            cat: 'raw', icon: '💠', unit: 'т' },
    { key: 'oxygen',     name: 'Кислород',           cat: 'raw', icon: '💨', unit: 'т' },
    { key: 'diamonds',   name: 'Алмазы',             cat: 'raw', icon: '💎', unit: 'т' },

    { key: 'food',       name: 'Еда',                cat: 'food', icon: '🍖', unit: 'т' },

    { key: 'cloth',      name: 'Ткань',              cat: 'materials', icon: '🧵', unit: 'т' },
    { key: 'steel',      name: 'Сталь',              cat: 'materials', icon: '🔩', unit: 'т' },
    { key: 'castIron',   name: 'Чугун',              cat: 'materials', icon: '🧱', unit: 'т' },
    { key: 'alloys',     name: 'Сплавы',             cat: 'materials', icon: '🛠', unit: 'т' },
    { key: 'titanium',   name: 'Титан',              cat: 'materials', icon: '⚡', unit: 'т' },
    // Трофеи космической фауны. Название и применение минерала уточним позже.
    { key: 'chitin',     name: 'Хитин',              cat: 'materials', icon: '🦑', unit: 'т' },
    { key: 'whaleMineral', name: 'Минерал китов',     cat: 'materials', icon: '💠', unit: 'кг' },

    { key: 'electricity', name: 'Электричество',     cat: 'energy', icon: '⚡', unit: 'МВт·ч' },
    { key: 'gasoline',   name: 'Бензин',             cat: 'energy', icon: '⛽', unit: 'т' },
    { key: 'diesel',     name: 'Дизель',             cat: 'energy', icon: '🛢', unit: 'т' },
    { key: 'solar',      name: 'Солярка',            cat: 'energy', icon: '🌞', unit: 'т' },
    { key: 'jetFuel',    name: 'Реактивное топливо', cat: 'energy', icon: '🚀', unit: 'т' },

    { key: 'money',      name: 'Деньги',             cat: 'finance', icon: '💰', unit: '' },
    { key: 'goldReserve', name: 'Золотой резерв',    cat: 'finance', icon: '🏦', unit: 'т' },
    { key: 'diamondReserve', name: 'Алмазный резерв', cat: 'finance', icon: '💎', unit: 'т' },
    { key: 'bonds',      name: 'Облигации',          cat: 'finance', icon: '📜', unit: '' },
    { key: 'stocks',     name: 'Акции',              cat: 'finance', icon: '📈', unit: '' }
  ];

  const RES_BY_KEY = {};
  RESOURCES.forEach(r => { RES_BY_KEY[r.key] = r; });

  // ---------- Постройки ----------
  const BUILDINGS = {
    habitat: {
      key: 'habitat', name: 'Хижина', icon: '🛖',
      desc: 'Простое жильё для племени. 600 человек.',
      cost: { wood: 25, stone: 15 }, time: 5, jobs: 0, power: 0, housing: 600
    },
    mine: {
      key: 'mine', name: 'Собиратели', icon: '⛏',
      desc: 'Добывают камень, дерево и руду из недр.',
      cost: { wood: 20, stone: 10 }, time: 4, jobs: 120, power: 0, extract: 100
    },
    drill: {
      key: 'drill', name: 'Буровая', icon: '🛢',
      desc: 'Качает нефть. Нужны залежи нефти.',
      cost: { steel: 25, stone: 15 }, time: 6, jobs: 120, power: 0, out: { oil: 40 }
    },
    well: {
      key: 'well', name: 'Колодец', icon: '💧',
      desc: 'Даёт воду племени.',
      cost: { wood: 15, stone: 5 }, time: 3, jobs: 40, power: 0, out: { water: 40 }
    },
    farm: {
      key: 'farm', name: 'Поле', icon: '🌾',
      desc: 'Выращивает еду, потребляет воду.',
      cost: { wood: 20 }, time: 4, jobs: 80, power: 0, in: { water: 6 }, out: { food: 30 }
    },
    sawmill: {
      key: 'sawmill', name: 'Лесопилка', icon: '🌲',
      desc: 'Заготавливает дерево.',
      cost: { wood: 10, stone: 10 }, time: 4, jobs: 60, power: 0, out: { wood: 40 }
    },
    power: {
      key: 'power', name: 'Электростанция', icon: '🔌',
      desc: 'Сжигает уголь, даёт 150 МВт·ч.',
      cost: { stone: 50, steel: 20 }, time: 8, jobs: 80, power: 0, fuel: { coal: 4 }, gen: 150, tech: 'electricity'
    },
    factory: {
      key: 'factory', name: 'Завод', icon: '🏭',
      desc: 'Перерабатывает сырьё. Нужна металлургия.',
      cost: { steel: 40, stone: 30 }, time: 10, jobs: 200, power: 15, recipe: 'steel', tech: 'metallurgy'
    },
    refinery: {
      key: 'refinery', name: 'Нефтезавод', icon: '⛽',
      desc: 'Делает дизель из нефти.',
      cost: { steel: 45, stone: 20 }, time: 10, jobs: 150, power: 12, recipe: 'fuel', tech: 'metallurgy'
    },
    lab: {
      key: 'lab', name: 'Хижина знаний', icon: '🔬',
      desc: 'Собирает знания племени.',
      cost: { wood: 40, stone: 25 }, time: 6, jobs: 60, power: 0, research: 10
    },
    spaceport: {
      key: 'spaceport', name: 'Космопорт', icon: '🚀',
      desc: 'Нужен для полётов и колонизации. Требует технологию.',
      cost: { steel: 200, stone: 80, wood: 60 }, time: 24, jobs: 150, power: 25, tech: 'orbital'
    },
    warehouse: {
      key: 'warehouse', name: 'Амбар', icon: '📦',
      desc: 'Увеличивает лимит хранения.',
      cost: { wood: 20, stone: 10 }, time: 3, jobs: 20, power: 0, storage: 4000, tech: 'trade'
    }
  };

  // ---------- Рецепты заводов ----------
  const RECIPES = {
    steel:    { name: 'Сталь',    in: { iron: 4, coal: 2 },      out: { steel: 3 } },
    alloys:   { name: 'Сплавы',   in: { copper: 3, zinc: 2 },    out: { alloys: 2 } },
    titanium: { name: 'Титан',    in: { iron: 3, sulfur: 2 },    out: { titanium: 1 } },
    cloth:    { name: 'Ткань',    in: { wood: 3 },               out: { cloth: 2 } },
    fuel:     { name: 'Дизель',   in: { oil: 5 },                out: { diesel: 3 } }
  };

  // ---------- Технологии ----------
  const TECHS = [
    { key: 'writing',    name: 'Письменность',        cost: 150,  desc: 'Позволяет вести учёт и строить хижины знаний быстрее.' },
    { key: 'trade',      name: 'Торговля',            cost: 300,  desc: 'Открывает деньги, амбары и обмен.' },
    { key: 'metallurgy', name: 'Металлургия',         cost: 600,  desc: 'Заводы, сталь, нефтезаводы.' },
    { key: 'electricity',name: 'Электричество',       cost: 900, desc: 'Электростанции и энергия.' },
    { key: 'orbital',    name: 'Орбитальные полёты',  cost: 2200, desc: 'Открывает космопорт и спутники.' },
    { key: 'colony',     name: 'Колонизация',         cost: 1800, desc: 'Позволяет основывать колонии.' },
    { key: 'industry',   name: 'Промышленный рост',   cost: 2000, desc: '+25% к производству заводов.' },
    { key: 'mining',     name: 'Глубинная добыча',    cost: 1500, desc: '+30% к добыче.' },
    { key: 'gravgen',    name: 'Гравитационные генераторы', cost: 8000, desc: 'Энергия из чёрных дыр, Кольцо 3.' }
  ];

  // ---------- Типы планет ----------
  const PLANET_TYPES = [
    { key: 'desert',      name: 'Пустыня',              giant: false, hab: 0.45, mass: [2e8, 9e8] },
    { key: 'continental', name: 'Материки и океаны',    giant: false, hab: 1.00, mass: [3e8, 1.2e9] },
    { key: 'ocean',       name: 'Океан',                giant: false, hab: 0.75, mass: [3e8, 1e9] },
    { key: 'metal',       name: 'Из руд и металлов',    giant: false, hab: 0.30, mass: [4e8, 1.5e9] },
    { key: 'gasGiant',    name: 'Газовый гигант',       giant: true,  hab: 0.05, mass: [5e9, 2e10] },
    { key: 'solidGiant',  name: 'Гигант из твёрдых веществ', giant: true, hab: 0.15, mass: [3e9, 1e10] },
    // ледяной мир: много воды на поверхности, но температура ниже −60 °C.
    // Появляется не отдельной квотой, а превращением замёрзших океанов/материков.
    { key: 'frozen',      name: 'Ледяной мир',          giant: false, hab: 0.20, mass: [3e8, 1.2e9] }
  ];

  // ---------- Атмосферы ----------
  const ATMOSPHERES = [
    { key: 'none',       name: 'Нет атмосферы',          mix: '—',                          ok: false },
    { key: 'breathable', name: 'Пригодная для жизни',    mix: 'N₂ 78% · O₂ 21% · Ar 1%',    ok: true  },
    { key: 'thin',       name: 'Разреженная',            mix: 'CO₂ 96% · N₂ 3%',            ok: false },
    { key: 'toxic',      name: 'Токсичная',              mix: 'CO₂ · SO₂ · CH₄',            ok: false },
    { key: 'methane',    name: 'Метановая',              mix: 'CH₄ 70% · H₂ 25%',           ok: false },
    { key: 'hydrogen',   name: 'Водородная',             mix: 'H₂ 85% · He 12%',            ok: false }
  ];

  // ---------- Классы звёзд ----------
  const STAR_CLASSES = [
    { key: 'whiteDwarf',  name: 'Белый карлик',     color: '#dceeff', temp: 12000, lum: 0.01 },
    { key: 'redDwarf',    name: 'Красный карлик',   color: '#ff7a5c', temp: 3200,  lum: 0.05 },
    { key: 'yellowDwarf', name: 'Жёлтый карлик',    color: '#ffd76a', temp: 5800,  lum: 1.0 },
    { key: 'orangeDwarf', name: 'Оранжевый карлик', color: '#ffab5c', temp: 4500,  lum: 0.4 },
    { key: 'giant',       name: 'Гигант',           color: '#ffcf8a', temp: 4500,  lum: 50 },
    { key: 'subgiant',    name: 'Субгигант',        color: '#ffe6b8', temp: 5200,  lum: 5 },
    { key: 'supergiant',  name: 'Сверхгигант',      color: '#9fdcff', temp: 15000, lum: 300 },
    { key: 'hypergiant',  name: 'Гипергигант',      color: '#c7b3ff', temp: 22000, lum: 800 }
  ];

  // ---------- Расы ----------
  // Модификаторы перемножаются: производство, наука, рост, скорость стройки,
  // цена колонизации по типу планеты.
  const RACE_ENVS = [
    {
      key: 'land', name: 'Сухопутные', icon: '🏔',
      desc: 'Живут на поверхности твёрдых планет. Строят дороги, шахты и города.',
      mods: { production: 1.10, science: 1.0, growth: 1.0, build: 1.05, colonize: { ocean: 0.8, gasGiant: 0.8 } },
      plus: '+10% производство, +5% скорость стройки',
      minus: '−20% к колонизации водных и газовых миров'
    },
    {
      key: 'water', name: 'Водные', icon: '🌊',
      desc: 'Океаны, моря, подлёдные воды. Подводные купола и плавучие города.',
      mods: { production: 1.05, science: 0.90, growth: 1.0, build: 1.0, colonize: { ocean: 1.10, continental: 1.05, desert: 0.9 } },
      plus: '+15% добыча в океанах, +10% колонизация водных миров',
      minus: '−15% скорость на суше, −10% наука'
    },
    {
      key: 'flying', name: 'Летающие', icon: '🕊',
      desc: 'Атмосфера планет. Воздушные платформы и вертикальные города.',
      mods: { production: 0.90, science: 0.90, growth: 1.0, build: 1.0, colonize: { gasGiant: 1.15 }, scout: 1.20 },
      plus: '+20% разведка, +15% колонизация газовых гигантов',
      minus: '−10% наука, −10% производство'
    },
    {
      key: 'hybrid', name: 'Гибриды', icon: '🧬',
      desc: 'Две среды обитания. Универсалы, но дороже в содержании.',
      mods: { production: 1.0, science: 1.15, growth: 1.0, build: 1.0, colonize: {}, scout: 1.20 },
      plus: '+15% наука и дипломатия, +20% разведка',
      minus: '−10% урон, +10% получаемый урон'
    }
  ];

  const RACE_SIZES = [
    {
      key: 'small', name: 'Малые', size: '20–50 см, 10–30 кг',
      mods: { production: 1.0, science: 0.85, growth: 1.20, build: 1.0, army: 1.10, stealth: 1.15, cargo: 0.90 },
      plus: '+20% рост, +15% скрытность, +10% армия',
      minus: '−15% наука, −10% ближний бой, −10% грузы'
    },
    {
      key: 'medium', name: 'Средние', size: '50 см – 2 м, 30–150 кг',
      mods: { production: 1.0, science: 1.10, growth: 1.0, build: 1.0, stealth: 1.0 },
      plus: '+10% наука, без штрафов',
      minus: 'нет'
    },
    {
      key: 'large', name: 'Крупные', size: '2–3 м, 150–250 кг',
      mods: { production: 1.10, science: 0.85, growth: 0.90, build: 1.0, army: 1.0, melee: 1.20, stealth: 0.90 },
      plus: '+20% ближний бой, +15% выносливость, +10% производство',
      minus: '−15% наука, −10% рост, −10% скрытность'
    }
  ];

  const KIND = { STAR: 0, NEBULA: 1, METEOR: 2, BLACKHOLE: 3 };
  const KIND_NAME = { 0: 'Звёздный гекс', 1: 'Туманность', 2: 'Метеоритное поле', 3: 'Чёрная дыра' };

  const DATA = {
    CONFIG, CATS, RESOURCES, RES_BY_KEY,
    BUILDINGS, RECIPES, TECHS, PLANET_TYPES, ATMOSPHERES, STAR_CLASSES, KIND, KIND_NAME,
    RACE_ENVS, RACE_SIZES
  };

  if (typeof module === 'object' && module.exports) module.exports = DATA;
  else root.DATA = DATA;
})(typeof self !== 'undefined' ? self : this);

