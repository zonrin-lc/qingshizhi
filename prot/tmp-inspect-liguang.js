const D = require('./lua-data/liguang.json');
const dims = ['tupo', 'wuli', 'caixue', 'moulue', 'caifu', 'shengwang', 'quanshi', 'zhengji', 'junxin', 'weiji'];
console.log('=== KEYS ===', Object.keys(D).join(','));
console.log('=== ATTRS ===');
console.log(JSON.stringify(D.ATTRS));
console.log('=== INIT ===', JSON.stringify(D.INIT));
console.log('=== AGE ===', JSON.stringify(D.AGE));
console.log('=== ACTION_RULES ===', JSON.stringify(D.ACTION_RULES));
console.log('=== DIFFICULTY ===', JSON.stringify(D.DIFFICULTY));
console.log('=== SCENARIO ===', JSON.stringify(D.SCENARIO));
console.log('=== HIDDEN ===', JSON.stringify(D.HIDDEN));
console.log('=== PERSIST ===', JSON.stringify(D.PERSIST));
console.log('=== DEV_BANDS ===', JSON.stringify(D.DEV_BANDS));
console.log('=== MERIT_MAP ===', JSON.stringify(D.MERIT_MAP));
console.log('=== CHAPTERS ===');
D.CHAPTERS.forEach((c, i) => {
  console.log(`c${i} ${c.id} ${c.title} age=${c.age} start=${c.start}`);
  (c.events || []).forEach(e => {
    console.log(`  ev ${e.id} ${e.title} dc=${e.dc == null ? '' : e.dc}`);
    (e.options || []).forEach((o, oi) => {
      console.log(`    [${oi}] ${o.t} req=${JSON.stringify(o.req || {})} eff=${JSON.stringify((o.eff && o.eff.attrs) || {})} flags=${JSON.stringify((o.eff && o.eff.flags) || [])} to=${JSON.stringify(o.to)}`);
    });
  });
});
console.log('=== RANDOM_EVENTS ===');
(D.RANDOM_EVENTS || []).forEach(e => {
  console.log(`R ${e.id} ${e.title} ch=${JSON.stringify(e.chapters)} dc=${e.dc == null ? '' : e.dc}`);
  (e.options || []).forEach((o, oi) => {
    console.log(`    [${oi}] ${o.t} req=${JSON.stringify(o.req || {})} eff=${JSON.stringify((o.eff && o.eff.attrs) || {})} to=${JSON.stringify(o.to)}`);
  });
});
console.log('=== CRISIS_EVENTS ===');
console.log(JSON.stringify(D.CRISIS_EVENTS, null, 1));
console.log('=== ENDINGS ===');
Object.entries(D.ENDINGS).forEach(([k, e]) => {
  console.log(k, e.name, 'seal=' + e.seal, 'cuncun=' + e.cuncun, 'nitian=' + e.nitian, 'devMin=' + e.devMin, 'devMax=' + e.devMax, 'ach=' + JSON.stringify(e.ach || []), 'variants=' + Object.keys(e.variants || {}).join('/'));
});
console.log('=== ROUTES ===', JSON.stringify(D.ROUTES || []));
console.log('=== ENDING_RULES ===', JSON.stringify(D.ENDING_RULES || []));
console.log('=== ACHIEVEMENTS ===');
Object.keys(D.ACHIEVEMENTS || {}).forEach(k => console.log(k, D.ACHIEVEMENTS[k].name || D.ACHIEVEMENTS[k]));
console.log('=== ACTIONS ===');
const pool = {};
dims.forEach(k => pool[k] = 0);
const persist = {};
D.ACTIONS.forEach(a => {
  const line = `A ${a.id} ${a.name} type=${a.type} ch=${JSON.stringify(a.chapters)} eff=${JSON.stringify(a.eff && a.eff.attrs)} req=${JSON.stringify(a.req || {})}` + (a.choice ? ' CHOICE=' + JSON.stringify(a.choice) : '');
  console.log(line);
  const effs = a.choice ? (a.choice.options || []).map(o => o.eff || {}) : [a.eff || {}];
  effs.forEach(e => Object.entries(e.attrs || {}).forEach(([k, v]) => { if (pool[k] == null) pool[k] = 0; if (v > 0) pool[k] += v; }));
});
console.log('=== POOLS ===');
Object.keys(pool).forEach(k => console.log(k, 'init=' + D.INIT[k], 'pool=' + pool[k], 'init+pool=' + (D.INIT[k] + pool[k])));
console.log('=== BIANCAI CARDS ===');
D.ACTIONS.forEach(a => { if (JSON.stringify(a).indexOf('biancai') >= 0) console.log(a.id, a.name, JSON.stringify(a.eff && a.eff.attrs)); });
console.log('=== biacai in events ===');
D.CHAPTERS.forEach(c => c.events.forEach(e => e.options.forEach(o => { if (JSON.stringify(o).indexOf('biancai') >= 0) console.log(c.id, e.id, o.t, JSON.stringify(o.eff)); })));
