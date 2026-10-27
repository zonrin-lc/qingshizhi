const D = require('./lua-data/xiangyu.json');
const ids = ['E9', 'E10', 'E11', 'E12', 'E13', 'E15', 'E16', 'E17'];
ids.forEach(id => {
  const e = D.ENDINGS[id];
  console.log('==== ' + id + ' ====');
  console.log(JSON.stringify(e, null, 1));
});
console.log('==== decide options ====');
D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(o => {
  if ((o.to && o.to.decide) || (o.eff && o.eff.flags && o.eff.flags.indexOf('guiyin') >= 0)) {
    console.log(c.id, e.id, JSON.stringify(o));
  }
})));
console.log('==== reqs & magnitudes sample ====');
D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(o => {
  if (o.req && Object.keys(o.req).length) console.log('REQ', e.id, o.t, JSON.stringify(o.req));
})));
console.log('==== action samples ====');
D.ACTIONS.slice(0, 12).forEach(a => console.log(JSON.stringify(a)));
