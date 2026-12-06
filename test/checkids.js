/* Проверка связки index.html ↔ js/ui.js по id элементов.
   Учитывает не только id из разметки, но и те, что ui.js создаёт сам
   через innerHTML (иначе проверка даёт ложные срабатывания). */
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');

const idAttr = /id\s*=\s*["']([^"']+)["']/g;
const all = [...html.matchAll(idAttr)].map(m => m[1]);
const htmlIds = new Set(all);

const seen = new Set();
const dups = new Set();
for (const id of all) {
  if (seen.has(id)) dups.add(id);
  seen.add(id);
}

// id, которые интерфейс запрашивает у документа
const used = new Set([...ui.matchAll(/\$\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]));
// id, которые интерфейс создаёт сам, вставляя разметку
const created = new Set([...ui.matchAll(idAttr)].map(m => m[1]));

const missing = [...used].filter(id => !htmlIds.has(id) && !created.has(id));

console.log('id в index.html:', htmlIds.size);
console.log('id запрашивает ui.js:', used.size, '(из них создаёт сам:', created.size + ')');
console.log('не найдено:', missing.join(', ') || 'нет');
console.log('дубликаты в html:', [...dups].join(', ') || 'нет');

assert.equal(dups.size, 0, 'В index.html есть повторяющиеся id: ' + [...dups].join(', '));
assert.deepEqual(missing, [], 'ui.js обращается к несуществующим id: ' + missing.join(', '));

console.log('OK: все id на месте');
