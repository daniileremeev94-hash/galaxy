/* ==========================================================================
   Языки интерфейса: русский, украинский, белорусский, английский, китайский.
   Пока переводятся меню, HUD и основные кнопки; названия ресурсов и построек
   переводятся отдельным этапом.
   ========================================================================== */
(function (root) {
  'use strict';

  const DICT = {
    ru: {
      play: 'Играть', days: '100 дней', solo: 'Одиночный мир', how: 'Как играть',
      cont: 'Продолжить',
      admin: 'Админ тест', adminSub: 'каждый раз с нуля',
      menuSub: 'космическая стратегия в реальном времени · сезон 100 дней',
      resources: 'Ресурсы', science: 'Наука', advisor: 'Советник', menu: 'Меню',
      planet: 'Родная планета', race: 'Раса', manage: 'Управление', back: '← Назад',
      newgame: 'Новая игра', seed: 'Сид мира', generate: 'Сгенерировать мир',
      env: 'Среда обитания', size: 'Размер', lang: 'Язык'
    },
    uk: {
      play: 'Грати', days: '100 днів', solo: 'Одиночний світ', how: 'Як грати',
      cont: 'Продовжити',
      admin: 'Адмін тест', adminSub: 'кожного разу з нуля',
      menuSub: 'космічна стратегія в реальному часі · сезон 100 днів',
      resources: 'Ресурси', science: 'Наука', advisor: 'Радник', menu: 'Меню',
      planet: 'Рідна планета', race: 'Раса', manage: 'Керування', back: '← Назад',
      newgame: 'Нова гра', seed: 'Сід світу', generate: 'Згенерувати світ',
      env: 'Середовище проживання', size: 'Розмір', lang: 'Мова'
    },
    be: {
      play: 'Гуляць', days: '100 дзён', solo: 'Адзіночны свет', how: 'Як гуляць',
      cont: 'Працягнуць',
      admin: 'Адмін тэст', adminSub: 'кожны раз з нуля',
      menuSub: 'касмічная стратэгія ў рэальным часе · сезон 100 дзён',
      resources: 'Рэсурсы', science: 'Навука', advisor: 'Раднік', menu: 'Меню',
      planet: 'Родная планета', race: 'Раса', manage: 'Кіраванне', back: '← Назад',
      newgame: 'Новая гульня', seed: 'Сід свету', generate: 'Згенераваць свет',
      env: 'Асяроддзе пражывання', size: 'Памер', lang: 'Мова'
    },
    en: {
      play: 'Play', days: '100 days', solo: 'Solo world', how: 'How to play',
      cont: 'Continue',
      admin: 'Admin test', adminSub: 'fresh start every time',
      menuSub: 'real-time space strategy · 100-day season',
      resources: 'Resources', science: 'Science', advisor: 'Advisor', menu: 'Menu',
      planet: 'Home planet', race: 'Race', manage: 'Manage', back: '← Back',
      newgame: 'New game', seed: 'World seed', generate: 'Generate world',
      env: 'Habitat', size: 'Size', lang: 'Language'
    },
    zh: {
      play: '开始游戏', days: '100 天', solo: '单人世界', how: '玩法',
      cont: '继续',
      admin: '管理测试', adminSub: '每次从头开始',
      menuSub: '实时太空策略 · 100 天赛季',
      resources: '资源', science: '科技', advisor: '顾问', menu: '菜单',
      planet: '母星', race: '种族', manage: '管理', back: '← 返回',
      newgame: '新游戏', seed: '世界种子', generate: '生成世界',
      env: '生存环境', size: '体型', lang: '语言'
    }
  };

  const NAMES = { ru: 'Рус', uk: 'Укр', be: 'Бел', en: 'Eng', zh: '中文' };
  const LANGS = ['ru', 'uk', 'be', 'en', 'zh'];
  const KEY = 'hex14400.lang';

  let current = localStorage.getItem(KEY) || 'ru';
  if (!DICT[current]) current = 'ru';

  function t(key) {
    return (DICT[current] && DICT[current][key]) || DICT.ru[key] || key;
  }

  function apply() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      const v = t(k);
      if (v) el.textContent = v;
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const k = el.dataset.i18nTitle;
      const v = t(k);
      if (v) el.title = v;
    });
    document.documentElement.lang = current;
  }

  function set(lang) {
    if (!DICT[lang]) return;
    current = lang;
    localStorage.setItem(KEY, lang);
    apply();
  }

  function renderButtons(container) {
    if (!container) return;
    container.innerHTML = LANGS.map(l =>
      '<button data-lang="' + l + '" class="' + (l === current ? 'on' : '') + '">' + NAMES[l] + '</button>'
    ).join('');
    container.onclick = e => {
      const b = e.target.closest('[data-lang]');
      if (!b) return;
      set(b.dataset.lang);
      renderButtons(container);
    };
  }

  root.I18N = { t, apply, set, renderButtons, get lang() { return current; }, LANGS };
})(typeof window !== 'undefined' ? window : this);
