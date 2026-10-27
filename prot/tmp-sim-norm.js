const D = JSON.parse(JSON.stringify(require('./lua-data/liguang.json')));
const NINE = ['tupo','wuli','caixue','moulue','shengwang','quanshi','zhengji','junxin'];
function clampMag(v, min, max) { if (!v) return v; return v > 0 ? Math.max(min, Math.min(max, v)) : Math.min(-min, Math.max(-max, v)); }
function normCaifu(v) {
  if (v < 0) { if (v >= -3) return -3; if (v >= -10) return -8; if (v >= -20) return -15; return -30; }
  if (v > 0) return Math.max(2, Math.min(8, v));
  return v;
}
function mergeAttrs(attrs, card) {
  const out = {};
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'biancai') { out.moulue = (out.moulue || 0) + (card ? Math.max(2, Math.round(v * 0.6)) : Math.max(4, Math.round(v * 0.6))); continue; }
    if (k === 'caifu') { out.caifu = normCaifu(v); continue; }
    if (k === 'weiji') { out.weiji = clampMag(v, 1, 5); continue; }
    if (NINE.includes(k)) { out[k] = clampMag(v, 2, 6); continue; }
    out[k] = v;
  }
  return out;
}
function mergeEventAttrs(attrs) {
  const out = {};
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'biancai') { out.moulue = (out.moulue || 0) + Math.max(4, Math.round(v * 0.6)); continue; }
    if (k === 'caifu') { out.caifu = normCaifu(v); continue; }
    if (k === 'weiji') { out.weiji = clampMag(v, 4, 30); continue; }
    if (NINE.includes(k)) { out[k] = clampMag(v, 4, 18); continue; }
    out[k] = v;
  }
  return out;
}
D.ACTIONS.forEach(a => {
  if (a.choice) { (a.choice.options || []).forEach(o => { if (o.eff) o.eff.attrs = mergeAttrs(o.eff.attrs, true); }); }
  else if (a.eff) a.eff.attrs = mergeAttrs(a.eff.attrs, true);
});
const evs = [];
D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
(D.RANDOM_EVENTS || []).forEach(e => evs.push(e));
Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
evs.forEach(e => (e.options || []).forEach(o => { if (o.eff) o.eff.attrs = mergeEventAttrs(o.eff.attrs); }));
const pool = {}; NINE.forEach(k => pool[k] = 0);
D.ACTIONS.filter(a => !a.choice).forEach(a => Object.entries((a.eff && a.eff.attrs) || {}).forEach(([k, v]) => { if (v > 0) pool[k] = (pool[k] || 0) + v; }));
console.log('INIT', JSON.stringify(D.INIT));
NINE.forEach(k => console.log(k, 'init=' + D.INIT[k], 'pool=' + pool[k], 'need=' + (80 - D.INIT[k] - pool[k]), 'T1=' + Math.round(D.INIT[k] + (80-D.INIT[k])*0.25), 'T2=' + Math.round(D.INIT[k] + (80-D.INIT[k])*0.5), 'T3=' + Math.round(D.INIT[k] + (80-D.INIT[k])*0.75), 'T4=' + Math.round(D.INIT[k] + (80-D.INIT[k])*0.9)));
console.log('cards', D.ACTIONS.length);
