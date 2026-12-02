const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');

const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const used = new Set([...ui.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]));
const missing = [...used].filter(x => !ids.has(x));

const all = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const seen = new Set(), dups = new Set();
all.forEach(x => { if (seen.has(x)) dups.add(x); seen.add(x); });

console.log('ids in html:', ids.size);
console.log('ids used in ui:', used.size);
console.log('missing:', missing.join(', ') || 'none');
console.log('duplicates:', [...dups].join(', ') || 'none');
process.exit(missing.length || dups.size ? 1 : 0);
