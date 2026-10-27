const D = require('./lua-data/liguang.json');
const out = [];
function walk(o, path) {
  if (!o || typeof o !== 'object') return;
  if (Array.isArray(o)) { o.forEach((v, i) => walk(v, path + '[' + i + ']')); return; }
  for (const [k, v] of Object.entries(o)) {
    if (k === 'ach' || k === 'hist' || k === 'merit' || k === 'flags') out.push(path + '.' + k + '=' + JSON.stringify(v));
    else if (typeof v === 'object') walk(v, path + '.' + k);
  }
}
walk(D.CHAPTERS, 'CH');
walk(D.RANDOM_EVENTS, 'R');
walk(D.CRISIS_EVENTS, 'C');
walk(D.ACTIONS, 'A');
console.log(out.join('\n'));
