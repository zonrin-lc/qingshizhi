/* 东方朔剧本《滑稽之局》v3.0 自动化验证。运行：node test-dongfangshuo.js
 * 结构口径与 test-huoqubing.js / test-liuche.js / test-liguang.js 一致。 */
const D = require('./lua-data/dongfangshuo.json');
const E = require('./engine.js');

const rngHigh = () => 0.99;
const ILL_NEVER = () => 0.99;
function illSeq(vals) { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; }
function mkGame(diffKey, rng, streams) {
  return new E.Game(D, diffKey, rng, Object.assign({ ill: ILL_NEVER, risk: () => 0.01 }, streams));
}
function pickIndex(options, want, wrapped) {
  if (want == null) {
    if (wrapped) { for (let i = 0; i < wrapped.length; i++) if (!wrapped[i].locked) return i; return null; }
    return 0;
  }
  if (typeof want === 'number') return want;
  for (let i = 0; i < options.length; i++) {
    const t = options[i].t || options[i].opt && options[i].opt.t;
    if (t && t.indexOf(want) >= 0) {
      if (wrapped && wrapped[i].locked) return null;
      return i;
    }
  }
  return null;
}
function play(diffKey, script, rng, hook) {
  const g = mkGame(diffKey, rng || rngHigh);
  g.randomOn = false;
  g.start();
  let guard = 0;
  const trace = [];
  while (g.phase !== 'ending' && guard++ < 600) {
    if (hook) hook(g);
    g.attrs.weiji = Math.min(g.attrs.weiji, 55);
    if (g.phase === 'intro') { g.beginEvents(); continue; }
    if (g.phase === 'round') {
      const offer = g.getOffer();
      const keyId = offer[0].eventId;
      if (script[keyId] != null) { g.playCard(0); continue; }
      let ai = -1;
      for (let i = 1; i < offer.length; i++) if (!offer[i].locked && !offer[i].risky && !offer[i].choice && offer[i].usedCount === 0) { ai = i; break; }
      if (ai < 0) for (let i = 1; i < offer.length; i++) if (!offer[i].locked && !offer[i].risky && !offer[i].choice) { ai = i; break; }
      if (ai < 0) ai = 0;
      const r = g.playCard(ai);
      if (!r) { g.playCard(0); continue; }
      continue;
    }
    if (g.phase === 'correction') { g.correctionContinue(); continue; }
    if (g.phase === 'summary') { g.proceedSummary(); continue; }
    if (g.phase === 'endEvent') {
      const ev = g.currentEndEvent;
      const idx = pickIndex(ev.options, script[ev.id] != null ? script[ev.id] : 0);
      trace.push([ev.id, ev.options[idx].t, g.dev]);
      g.endEventChoose(idx);
      continue;
    }
    if (g.phase === 'event') {
      const ev = g.findEvent(g.eventId);
      const opts = g.getOptions();
      const idx = pickIndex(ev.options, script[ev.id], opts);
      if (idx == null) throw new Error('事件 ' + ev.id + ' 没有可用选择（script 未指定或全部锁定）');
      trace.push([ev.id, ev.options[idx].t, g.dev]);
      g.choose(idx);
      continue;
    }
    if (g.phase === 'choice') { g.chooseCardOption(0); continue; }
    if (g.phase === 'settle') { g.proceed(); continue; }
    throw new Error('未知阶段 ' + g.phase);
  }
  if (g.phase !== 'ending') throw new Error('未能在限定步数内到达结局');
  return { g, trace };
}

let pass = 0, fail = 0;
function ok(n) { pass++; console.log('✔ ' + n); }
function bad(n, d) { fail++; console.log('✘ ' + n + (d ? '：' + d : '')); }
function expect(name, g, wantId, wantVariant) {
  const e = g.ending;
  const good = e && e.id === wantId && (wantVariant === undefined || e.variant === wantVariant);
  if (good) ok(name + ' → ' + e.id + (e.variant ? '/' + e.variant : '') + '「' + e.name + '」 偏离 ' + g.dev);
  else bad(name, '期望 ' + wantId + '/' + (wantVariant || '-') + '，实际 ' + (e && (e.id + '/' + e.variant + '「' + e.name + '」')));
}
function has(g, ach) { return g.ach.includes(ach); }

const HIST = {
  '0-1': 0, '0-2': 0, '0-3': 0,
  '1-1': 0, '1-2': 0, '1-3': 0,
  '2-1': 0, '2-2': 0, '2-3': 0,
  '3-1': 0, '3-2': 0, '3-3': 0, '3-4': 0,
  '4-1': 0, '4-2': 0, '4-3': 0, '4-4': 0,
  '5-1': 0, '5-2': 0, '5-3': 0
};

/* ---------- 1. 史实线 → E1 青蝇之谏 ---------- */
{
  const { g } = play('normal', HIST);
  const achs = ['sanqian', 'zhuru', 'shefu', 'yinyu', 'yinma', 'jianlin', 'xuanshi', 'gerou', 'shangshou', 'dakenan'];
  const miss = achs.filter(a => !has(g, a));
  expect('史实线', g, 'E1');
  if (miss.length === 0) ok('史实线成就：' + achs.length + ' 项全收');
  else bad('史实线缺成就', miss.join('、'));
}

/* ---------- 2. 薄禄之臣不如归去 → E2 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '0-3': 2 }));
  expect('金马初对·不如归去', g, 'E2');
}

/* ---------- 3. 上书求归 → E3 / E2 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-4': 2 }));
  expect('上书求归·免为庶人', g, 'E3');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-3': 3, '4-4': 2 }));
  expect('上书求归·未得免', g, 'E2');
}

/* ---------- 4. 含笑而罢 → E2/dake、E3、E4、E5 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-3': 3, '5-3': 2 }));
  expect('含笑而罢·答客难', g, 'E2', 'dake');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 2 }));
  expect('含笑而罢·免为庶人', g, 'E3');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-3': 3, '5-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') g.dev = 50;
  });
  expect('含笑而罢·改流', g, 'E4');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-2': 1, '4-3': 3, '5-3': 2 }));
  expect('含笑而罢·金马遗老', g, 'E5');
}

/* ---------- 5. 强起伏阙 → E6 / E7 / E4 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.zhengji = 40; g.attrs.quanshi = 42; g.attrs.tupo = 49; g.dev = 50; }
  });
  expect('强起伏阙·位列股肱', g, 'E6');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.zhengji = 40; g.attrs.quanshi = 15; g.attrs.tupo = 49; g.dev = 50; }
  });
  expect('强起伏阙·一言回天', g, 'E7');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.zhengji = 40; g.attrs.tupo = 49; g.dev = 0; }
  });
  expect('强起伏阙·太中大夫', g, 'E4');
}

/* ---------- 6. 抗章自辩 → E8/qishi 与回流 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '4-3') { g.attrs.moulue = 58; g.attrs.junxin = 15; }
  });
  expect('抗章自辩·下狱', g, 'E8', 'qishi');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '4-3') { g.attrs.moulue = 58; g.attrs.junxin = 31; }
  });
  expect('抗章自辩·帝宥', g, 'E1');
}

/* ---------- 7. 十维契约 ---------- */
{
  const TARGET = { tupo: 42, wuli: 55, caixue: 35, moulue: 45, shengwang: 62, quanshi: 77, zhengji: 80, junxin: 65 };
  const pool = {}; Object.keys(TARGET).forEach(k => pool[k] = 0);
  D.ACTIONS.filter(a => !a.choice).forEach(a => {
    for (const [k, v] of Object.entries((a.eff && a.eff.attrs) || {})) if (v > 0) pool[k] = (pool[k] || 0) + v;
  });
  const attrOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.filter(a => a.k !== 'weiji').every(a => a.max === 80)
    && D.ATTRS.find(a => a.k === 'weiji').max === 100;
  const initOk = !('biancai' in D.INIT) && Object.keys(TARGET).every(k => D.INIT[k] + pool[k] === 80 && pool[k] === TARGET[k]);
  const namesOk = D.ATTR_NAMES.caixue === '学识' && D.ATTR_NAMES.moulue === '韬略'
    && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '帝心';
  if (attrOk && initOk && namesOk) ok('十维契约：10 维（无辩才）、九维上限 80、危机 100、每维初始+池=80（' + Object.keys(TARGET).map(k => pool[k]).join('/') + '）');
  else bad('十维契约异常', JSON.stringify({ attrOk, initOk, namesOk, pool }));
}

/* ---------- 8. 行动池卫生 ---------- */
{
  const bads = [];
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  D.ACTIONS.forEach(a => {
    if (a.choice) {
      (a.choice.options || []).forEach((o, oi) => {
        Object.keys((o.eff && o.eff.attrs) || {}).forEach(k => {
          const v = o.eff.attrs[k]; if (!v) return;
          if (k === 'caifu') { if (v < 0 && [-3, -8, -15, -30].indexOf(v) < 0) bads.push(a.id + '#' + oi + ' caifu=' + v); if (v > 0 && (v < 2 || v > 8)) bads.push(a.id + '#' + oi + ' caifu+' + v); }
          else if (k === 'weiji') { if (Math.abs(v) < 1 || Math.abs(v) > 5) bads.push(a.id + '#' + oi + ' weiji=' + v); }
          else if (DIMS.indexOf(k) >= 0) { if (Math.abs(v) < 2 || Math.abs(v) > 6) bads.push(a.id + '#' + oi + ' ' + k + '=' + v); }
          else bads.push(a.id + ' 未知维度 ' + k);
        });
      });
      return;
    }
    const eff = a.eff || {};
    Object.keys(eff.attrs || {}).forEach(k => {
      const v = eff.attrs[k]; if (!v) return;
      if (k === 'caifu') { if (v < 0 && [-3, -8, -15, -30].indexOf(v) < 0) bads.push(a.id + ' caifu=' + v); if (v > 0 && (v < 2 || v > 8)) bads.push(a.id + ' caifu+' + v); }
      else if (k === 'weiji') { if (Math.abs(v) < 1 || Math.abs(v) > 5) bads.push(a.id + ' weiji=' + v); }
      else if (DIMS.indexOf(k) >= 0) { if (Math.abs(v) < 2 || Math.abs(v) > 6) bads.push(a.id + ' ' + k + '=' + v); }
      else bads.push(a.id + ' 未知维度 ' + k);
    });
    if (eff.zg || eff.hist || eff.merit || eff.ach || eff.rmflags || eff.flags) bads.push(a.id + ' 干扰结局树字段');
    if (eff.dev) bads.push(a.id + ' dev');
  });
  const pools = [];
  for (let ci = 0; ci <= 5; ci++) pools.push(D.ACTIONS.filter(a => (a.chapters || [0, 5])[0] <= ci && ci <= (a.chapters || [0, 5])[1]).length);
  const expectPools = [20, 23, 26, 22, 22, 18];
  if (D.ACTIONS.length === 82 && bads.length === 0 && pools.every((n, i) => n === expectPools[i])) {
    ok('82 个行动数据卫生：九维 ±2~±6、危机 ±1~±5、财富 ±3/8/15/30 或 +2~8；每章池 ' + pools.join('/'));
  } else bad('行动数据卫生异常', bads.slice(0, 6).join('；') || ('池 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length));
}

/* ---------- 9. 事件幅度带 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const bads = [];
  const evs = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
  (D.RANDOM_EVENTS || []).forEach(e => evs.push(e));
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
  evs.forEach(e => (e.options || []).forEach((o, oi) => {
    const at = (o.eff && o.eff.attrs) || {};
    for (const [k, v] of Object.entries(at)) {
      if (!v) continue;
      if (k === 'caifu') { if (v < 0 && [-3, -8, -15, -30].indexOf(v) < 0) bads.push(e.id + '#' + oi + ' caifu=' + v); }
      else if (k === 'weiji') { if (Math.abs(v) < 4 || Math.abs(v) > 30) bads.push(e.id + '#' + oi + ' weiji=' + v); }
      else if (DIMS.indexOf(k) >= 0) { if (Math.abs(v) < 4 || Math.abs(v) > 18) bads.push(e.id + '#' + oi + ' ' + k + '=' + v); }
      else bads.push(e.id + '#' + oi + ' 未知维度 ' + k);
    }
    if ('biancai' in at) bads.push(e.id + '#biancai');
  }));
  if (bads.length === 0) ok('事件幅度带：九维 ±4~±18、危机 ±4~±30（' + evs.length + ' 个事件）');
  else bad('事件幅度越界', bads.slice(0, 6).join('；'));
}

/* ---------- 10. 八维门槛供给 ≥5 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const supply = {};
  DIMS.forEach(k => supply[k] = 0);
  const cnt = o => Object.keys(o.req || {}).forEach(k => { if (supply[k] != null) supply[k]++; });
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(cnt)));
  (D.RANDOM_EVENTS || []).forEach(e => (e.options || []).forEach(cnt));
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => (e.options || []).forEach(cnt)));
  D.ACTIONS.forEach(cnt);
  const short = DIMS.filter(k => (supply[k] || 0) < 5);
  if (short.length === 0) ok('八维门槛供给 ≥5（' + DIMS.map(k => k + '=' + supply[k]).join(' ') + '）');
  else bad('门槛供给不足', short.map(k => k + '=' + (supply[k] || 0)).join('、'));
}

/* ---------- 11. 门槛档位白名单 ---------- */
{
  const VALID = {
    tupo: [49, 59, 70, 76], wuli: [39, 53, 66, 75], caixue: [54, 63, 71, 77], moulue: [46, 58, 69, 76],
    shengwang: [34, 49, 65, 74], quanshi: [22, 42, 61], zhengji: [20, 40, 60], junxin: [31, 48, 64, 74]
  };
  const bads = [];
  const check = (r, where) => {
    for (const [k, v] of Object.entries(r || {})) if (VALID[k] && VALID[k].indexOf(v) < 0) bads.push(where + ':' + k + '=' + v);
  };
  const scan = ev => (ev.options || []).forEach(o => {
    check(o.req, ev.id);
    if (Array.isArray(o.to)) o.to.forEach(t => check(t.if, ev.id + ':if'));
    else if (o.to && o.to.if) check(o.to.if, ev.id + ':if');
  });
  D.CHAPTERS.forEach(c => (c.events || []).forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(scan));
  D.ACTIONS.forEach(a => check(a.req, a.id));
  if (bads.length === 0) ok('门槛档位白名单：全部 req/if 落在 T1–T3 档值');
  else bad('门槛越档', bads.slice(0, 8).join('；'));
}

/* ---------- 12. 政绩经济 ---------- */
{
  const zj = {};
  D.ACTIONS.forEach(a => { if (!a.choice && a.eff && a.eff.attrs && a.eff.attrs.zhengji) zj[a.id] = a.eff.attrs.zhengji; });
  let sum = 0; Object.values(zj).forEach(v => { if (v > 0) sum += v; });
  const events = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(o => { if (o.eff && o.eff.attrs && o.eff.attrs.zhengji) events.push(e.id + ':' + o.eff.attrs.zhengji); })));
  const refs = [];
  const scan = e => (e.options || []).forEach(o => {
    if (o.req && o.req.zhengji != null) refs.push(o.req.zhengji);
    if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if && t.if.zhengji != null) refs.push(t.if.zhengji); });
  });
  D.CHAPTERS.forEach(c => (c.events || []).forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  D.ACTIONS.forEach(a => { if (a.req && a.req.zhengji != null) refs.push(a.req.zhengji); });
  const good = Object.keys(zj).length >= 15 && sum === 80 && events.length >= 2 && refs.length >= 5;
  if (good) ok('政绩经济：' + Object.keys(zj).length + ' 张增益卡合计 80，事件侧 ' + events.length + ' 源，门槛引用 ' + refs.length + ' 处');
  else bad('政绩经济异常', JSON.stringify({ cards: Object.keys(zj).length, sum, events: events.length, refs: refs.length }));
}

/* ---------- 13. 疾病闭环 ---------- */
{
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'DFS-ACT-1' }];
  const r1 = g.playCard(1);
  const onset = g.ill && g.ill.type === 'major' && g.attrs.tupo === t0 - 5
    && r1.changes.some(c => c.k === 'tupo' && c.delta === -5 && c.note && c.note.indexOf('沉疴') >= 0);
  const offer = g.getOffer();
  const ci = offer.findIndex(o => o.action && o.action.id === '__cure__');
  const c0 = g.attrs.caifu, t1 = g.attrs.tupo, rl0 = g.keyRoundsLeft;
  const r2 = ci > 0 ? g.playCard(ci) : null;
  const cured = ci > 0 && r2 && g.ill === null && g.attrs.caifu === c0 - 3 && g.attrs.tupo === t1 + 5 && g.keyRoundsLeft === rl0 - 1;
  if (onset && cured) ok('疾病闭环：大病 onset → 求医问药 → 治愈');
  else bad('疾病闭环异常', JSON.stringify({ onset, cured, ill: g.ill }));
}

/* ---------- 14. 无收益递减 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], counts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'DFS-ACT-1' }];
    const r = g.playCard(1);
    counts.push(r.useCount);
    deltas.push(['caixue', 'shengwang'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'DFS-ACT-1' }];
  const o = g.getOffer()[1];
  if (counts.join(',') === '1,2,3' && deltas.every(d => d === '3/2') && o.diminishing === false) ok('无递减：DFS-ACT-1 连用 3 次收益恒为 学识+3/声望+2');
  else bad('无递减异常', JSON.stringify({ counts, deltas, dim: o.diminishing }));
}

/* ---------- 15. 年龄与寿元 ---------- */
{
  const ages = D.CHAPTERS.map(c => c.age);
  const decay = [0, 0, 0, -1, -2, -3];
  const bads = [];
  for (let ci = 0; ci < ages.length; ci++) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start();
    const t0 = g.attrs.tupo;
    g.enterChapter(ci);
    const note = g.introNotes.some(n => n.indexOf('春秋渐高') >= 0);
    if (g.age !== ages[ci] || g.attrs.tupo - t0 !== decay[ci] || note !== (decay[ci] !== 0)) {
      bads.push('c' + ci + '=' + g.age + '/' + (g.attrs.tupo - t0) + (note ? '/有注' : '/无注'));
    }
  }
  if (bads.length === 0) ok('章首定龄 ' + ages.join('/') + '，体魄衰减 ' + decay.join('/'));
  else bad('年龄衰减异常', bads.join('、'));
}

/* ---------- 16. 六路线 → E9–E14（5-3 decide，dev≥46） ---------- */
{
  const base = { tupo: 38, wuli: 25, caixue: 45, moulue: 35, shengwang: 18, quanshi: 3, zhengji: 0, junxin: 15, caifu: 8, weiji: 10 };
  function run(over, dev, optLabel) {
    const script = Object.assign({}, HIST, { '5-3': optLabel });
    return play('normal', script, rngHigh, g => {
      if (g.phase === 'event' && g.eventId === '5-3') {
        Object.keys(g.attrs).forEach(k => { if (base[k] != null) g.attrs[k] = base[k]; });
        Object.assign(g.attrs, over);
        g.dev = dev;
      }
    }).g;
  }
  const idx3 = 3, idx4 = 4;
  const cases = [
    ['谋主 → E9', { moulue: 69 }, 'E9'],
    ['名士 → E10', { shengwang: 65, caixue: 63 }, 'E10'],
    ['循吏 → E11', { zhengji: 60, junxin: 48 }, 'E11'],
    ['权臣 → E12', { quanshi: 61, moulue: 58 }, 'E12'],
    ['游侠 → E13', { wuli: 53, shengwang: 65, quanshi: 3 }, 'E13'],
    ['商贾 → E14', { moulue: 58, caifu: 58 }, 'E14']
  ];
  const bads = [];
  cases.forEach(([label, over, wantId]) => {
    const g = run(over, 50, idx3);
    if (!(g.ending && g.ending.id === wantId)) bads.push(label + ' 实际 ' + (g.ending && g.ending.id));
  });
  if (bads.length === 0) ok('六路线 → E9–E14：谋主/名士/循吏/权臣/游侠/商贾（5-3「功过任后人评说」decide，dev≥46）');
  else bad('路线结局异常', bads.join('；'));

  const sealCases = [
    ['归隐/名士 → E15', { shengwang: 65, caixue: 63 }, 'E15'],
    ['江湖/游侠 → E16', { wuli: 53, shengwang: 65, quanshi: 3 }, 'E16'],
    ['富家/商贾 → E17', { moulue: 58, caifu: 58 }, 'E17'],
    ['无路线 → E1', {}, 'E1']
  ];
  const bads2 = [];
  sealCases.forEach(([label, over, wantId]) => {
    const g = run(over, 0, idx4);
    if (!(g.ending && g.ending.id === wantId)) bads2.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
  });
  if (bads2.length === 0) ok('三印 decide 出口：归隐/名士→E15、江湖/游侠→E16、富家/商贾→E17、路线不符→E1 兜底');
  else bad('三印结局异常', bads2.join('；'));
}

/* ---------- 17. 结局与规则结构 ---------- */
{
  const ids = Object.keys(D.ENDINGS);
  const want = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12', 'E13', 'E14', 'E15', 'E16', 'E17'];
  const fieldsOk = ids.join(',') === want.join(',') && Object.values(D.ENDINGS).every(e => e.name && e.brief && e.zhuan && e.seal);
  const achBad = [];
  Object.values(D.ENDINGS).forEach(e => (e.ach || []).forEach(a => { if (!D.ACHIEVEMENTS[a]) achBad.push(a); }));
  const sealOk = D.ENDINGS.E15.seal === '归隐' && D.ENDINGS.E16.seal === '江湖' && D.ENDINGS.E17.seal === '富家';
  const ruleOk = D.ROUTES.length === 6 && D.ENDING_RULES.length === 10;
  if (fieldsOk && achBad.length === 0 && sealOk && ruleOk) ok('17 结局（E1–E17）+ 6 路线 + 10 规则，三印归隐/江湖/富家');
  else bad('结局结构异常', JSON.stringify({ fieldsOk, achBad, sealOk, ruleOk }));
}

/* ---------- 18. 抉择卡生效 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const m0 = g.attrs.moulue, s0 = g.attrs.shengwang;
  g.offer = [{ type: 'key' }, { type: 'choice', id: 'DFS-ACT-17' }];
  g.playCard(1);
  g.chooseCardOption(0);
  const branchOk = g.attrs.moulue === m0 + 3 && g.attrs.shengwang === s0 + 3;
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start(); g2.beginEvents();
  const s1 = g2.attrs.shengwang, w0 = g2.attrs.weiji;
  g2.offer = [{ type: 'key' }, { type: 'choice', id: 'DFS-ACT-17' }];
  g2.playCard(1);
  g2.chooseCardOption(2);
  const branch2 = g2.attrs.shengwang === s1 - 2 && g2.attrs.weiji === w0 - 2;
  if (branchOk && branch2) ok('抉择卡：DFS-ACT-17 以经破律（韬略+3/声望+3）、让他赢（声望-2/危机-2）');
  else bad('抉择卡异常', JSON.stringify({ branchOk, branch2 }));
}

/* ---------- 19. 门槛软闸 ---------- */
{
  const bads = [];
  function gate(ci, evId, label, key, v, fill) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(ci); g.eventId = evId;
    Object.assign(g.attrs, fill || {});
    g.attrs[key] = v - 1;
    g.beginRounds(); g.playCard(0);
    const low = g.getOptions().find(o => o.opt.t.indexOf(label) >= 0);
    g.attrs[key] = v;
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf(label) >= 0);
    const high = g.getOptions()[idx];
    const okLow = low && !low.locked && low.risky && low.risky.rate === 70;
    const okHigh = high && !high.locked && !high.risky;
    if (!(okLow && okHigh)) bads.push(evId + '/' + label + ' ' + JSON.stringify({ low: low && !!low.risky, high: high && !!high.risky }));
  }
  gate(3, '3-1', '端坐待诏', 'tupo', 49);
  gate(2, '2-1', '讲一个猎户夜猎遇虎的故事', 'moulue', 46);
  gate(4, '4-3', '抗章自辩', 'moulue', 58);
  gate(4, '4-4', '四出交游', 'quanshi', 22);
  if (bads.length === 0) ok('门槛软闸：体魄 48/49、韬略 45/46、韬略 57/58、权势 21/22 均「险招 70% ↔ 直选」，无锁定');
  else bad('门槛软闸异常', bads.join('；'));
}

/* ---------- 20. 词条完整性 ---------- */
{
  const s = JSON.stringify(D.CHAPTERS) + JSON.stringify(D.RANDOM_EVENTS) + JSON.stringify(D.CRISIS_EVENTS) + JSON.stringify(D.ACTIONS);
  const marks = [...new Set([...s.matchAll(/⟦(.+?)⟧/g)].map(m => m[1]))];
  const missing = marks.filter(t => !D.GLOSSARY[t]);
  if (missing.length === 0 && Object.keys(D.GLOSSARY).length >= 18) ok('百科词条：' + marks.length + ' 种标记有定义，词条库 ' + Object.keys(D.GLOSSARY).length + ' 条');
  else bad('词条缺定义', missing.join('、'));
}

/* ---------- 21. 圣心与关键节点 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.start();
  const zgOk = g.zg === 30 && g.zgWord() === '圣心难测';
  const keys = Object.keys(D.KEY_NODE_NAMES).length;
  if (zgOk && keys === 6) ok('圣心：初始 30「圣心难测」，关键节点 ' + keys + ' 处');
  else bad('圣心/关键节点异常', JSON.stringify({ zg: g.zg, word: g.zgWord(), keys }));
}

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);
