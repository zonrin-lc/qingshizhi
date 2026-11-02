/* 霍去病剧本《冠军之局》v3.0 自动化验证。运行：node test-huoqubing.js
 * 结构口径与 test-liguang.js / test-liuche.js 一致。 */
const D = require('./lua-data/huoqubing.json');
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
  '2-1': 0, '2-2': 0, '2-2b': 1, '2-3': 0,
  '3-1': 0, '3-2': 0, '3-3': 0,
  '4-1': 0, '4-2': 0, '4-3': 0,
  '5-1': 0, '5-2': 0, '5-3': 0,
  '6-1': 0, '6-2': 0, '6-3': 0
};

/* ---------- 1. 史实线 → E1 祁连之冢 ---------- */
{
  const { g } = play('normal', HIST);
  const achs = ['rujian', 'fanglve', 'babai', 'guanjun', 'yanzhi', 'shoujiang', 'langju', 'hanhai', 'ligang', 'qilian'];
  const miss = achs.filter(a => !has(g, a));
  expect('史实线', g, 'E1', 'xuanjia');
  if (miss.length === 0) ok('史实线成就：' + achs.length + ' 项全收');
  else bad('史实线缺成就', miss.join('、'));
}

/* ---------- 2. 留平阳喂马 → E2 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '0-3': 1 }));
  expect('辞母留平阳', g, 'E2', 'jiuzheng');
}

/* ---------- 3. 辞兵归第 → E3 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') g.attrs.tupo = 56;
  });
  expect('辞兵归第·汤药', g, 'E3', 'tangquan');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') g.attrs.tupo = 55;
  });
  expect('辞兵归第·归第', g, 'E3', 'guidi');
}

/* ---------- 4. 退就国 → E5 / E4 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') g.attrs.junxin = 64;
  });
  expect('退就国·留府', g, 'E5');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') g.attrs.junxin = 63;
  });
  expect('退就国·茂陵', g, 'E4');
}

/* ---------- 5. 逆天改命 → E7 / E8 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 3 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') { g.dev = 20; g.attrs.tupo = 64; g.attrs.moulue = 58; }
  });
  expect('逆天改命·得医', g, 'E7');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '6-3': 3 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '6-3') { g.dev = 10; g.attrs.tupo = 57; g.attrs.moulue = 58; }
  });
  expect('逆天改命·暴病', g, 'E8', 'baobing');
}

/* ---------- 6. 沙碛被围 → E8 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '1-3': 2, '2-2': 2, '2-2b': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '2-2') g.attrs.wuli = 58;
  });
  expect('沙碛坐毙', g, 'E8');
}

/* ---------- 7. 纵其自溃 → E8/shoujiang ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '4-2': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '4-2') g.attrs.wuli = 58;
  });
  expect('受降失手', g, 'E8', 'shoujiang');
}

/* ---------- 8. 封山不回军 → E6 / E8/longsha ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.wuli = 73; g.attrs.quanshi = 41; }
  });
  expect('直捣龙城', g, 'E6');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.wuli = 65; g.attrs.quanshi = 40; }
  });
  expect('龙沙埋骨', g, 'E8', 'longsha');
}

/* ---------- 9. 十维契约 ---------- */
{
  const TARGET = { tupo: 32, wuli: 30, caixue: 58, moulue: 45, shengwang: 74, quanshi: 78, zhengji: 80, junxin: 65 };
  const pool = {}; Object.keys(TARGET).forEach(k => pool[k] = 0);
  D.ACTIONS.filter(a => !a.choice).forEach(a => {
    for (const [k, v] of Object.entries((a.eff && a.eff.attrs) || {})) if (v > 0) pool[k] = (pool[k] || 0) + v;
  });
  const attrOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.filter(a => a.k !== 'weiji').every(a => a.max === 80)
    && D.ATTRS.find(a => a.k === 'weiji').max === 100;
  const initOk = !('biancai' in D.INIT) && Object.keys(TARGET).every(k => D.INIT[k] + pool[k] === 80 && pool[k] === TARGET[k]);
  const namesOk = D.ATTR_NAMES.caixue === '学识' && D.ATTR_NAMES.moulue === '韬略'
    && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '武帝信重';
  if (attrOk && initOk && namesOk) ok('十维契约：10 维（无辩才）、九维上限 80、危机 100、每维初始+池=80（' + Object.keys(TARGET).map(k => pool[k]).join('/') + '）');
  else bad('十维契约异常', JSON.stringify({ attrOk, initOk, namesOk, pool }));
}

/* ---------- 10. 行动池卫生 ---------- */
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
  for (let ci = 0; ci <= 6; ci++) pools.push(D.ACTIONS.filter(a => (a.chapters || [0, 6])[0] <= ci && ci <= (a.chapters || [0, 6])[1]).length);
  const expectPools = [12, 20, 27, 36, 48, 55, 48];
  if (D.ACTIONS.length === 84 && bads.length === 0 && pools.every((n, i) => n === expectPools[i])) {
    ok('84 个行动数据卫生：九维 ±2~±6、危机 ±1~±5、财富 ±3/8/15/30 或 +2~8；每章池 ' + pools.join('/'));
  } else bad('行动数据卫生异常', bads.slice(0, 6).join('；') || ('池 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length));
}

/* ---------- 11. 事件幅度带 ---------- */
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

/* ---------- 12. 八维门槛供给 ≥5 ---------- */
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

/* ---------- 13. 门槛档位白名单 ---------- */
{
  const VALID = {
    tupo: [56, 64, 72], wuli: [58, 65, 73], caixue: [37, 51, 66], moulue: [46, 58, 69],
    shengwang: [25, 43, 62], quanshi: [22, 41, 61], zhengji: [20, 40, 60], junxin: [31, 48, 64]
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

/* ---------- 14. 政绩经济 ---------- */
{
  const zj = {};
  D.ACTIONS.forEach(a => { if (!a.choice && a.eff && a.eff.attrs && a.eff.attrs.zhengji) zj[a.id] = a.eff.attrs.zhengji; });
  let sum = 0; Object.values(zj).forEach(v => { if (v > 0) sum += v; });
  const events = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(o => { if (o.eff && o.eff.attrs && o.eff.attrs.zhengji) events.push(e.id + ':' + o.eff.attrs.zhengji); })));
  const refs = [];
  const scan = e => (e.options || []).forEach(o => { if (o.req && o.req.zhengji != null) refs.push(o.req.zhengji); if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if && t.if.zhengji != null) refs.push(t.if.zhengji); }); });
  D.CHAPTERS.forEach(c => (c.events || []).forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  D.ACTIONS.forEach(a => { if (a.req && a.req.zhengji != null) refs.push(a.req.zhengji); });
  const good = Object.keys(zj).length >= 15 && sum === 80 && events.length >= 2 && refs.length >= 5;
  if (good) ok('政绩经济：' + Object.keys(zj).length + ' 张增益卡合计 80，事件侧 ' + events.length + ' 源，门槛引用 ' + refs.length + ' 处');
  else bad('政绩经济异常', JSON.stringify({ cards: Object.keys(zj).length, sum, events: events.length, refs: refs.length }));
}

/* ---------- 15. 疾病闭环 ---------- */
{
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'HQB-ACT-2' }];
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

/* ---------- 16. 无收益递减 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], counts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'HQB-ACT-1' }];
    const r = g.playCard(1);
    counts.push(r.useCount);
    deltas.push(['wuli', 'tupo'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'HQB-ACT-1' }];
  const o = g.getOffer()[1];
  if (counts.join(',') === '1,2,3' && deltas.every(d => d === '4/2') && o.diminishing === false) ok('无递减：HQB-ACT-1 连用 3 次收益恒为 武力+4/体魄+2');
  else bad('无递减异常', JSON.stringify({ counts, deltas, dim: o.diminishing }));
}

/* ---------- 17. 年龄与寿元 ---------- */
{
  const ages = D.CHAPTERS.map(c => c.age);
  const decay = [0, 0, -1, -2, -2, -2, -3];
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

/* ---------- 18. 六路线 → E9–E14（6-3 decide，dev≥46） ---------- */
{
  function makeDecide(attrs, dev) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(6); g.eventId = '6-3';
    Object.assign(g.attrs, attrs);
    g.dev = dev;
    g.beginRounds(); g.playCard(0);
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf('功过任后人评说') >= 0);
    if (idx < 0) throw new Error('decide 选项不存在');
    g.choose(idx);
    g.proceed();
    return g;
  }
  const base = { tupo: 45, wuli: 50, caixue: 22, moulue: 35, shengwang: 30, quanshi: 18, zhengji: 5, junxin: 15, caifu: 8 };
  const cases = [
    ['猛将 → E9', { wuli: 73, tupo: 64 }, 'E9'],
    ['名将 → E10', { wuli: 73, moulue: 69 }, 'E10'],
    ['名士 → E11', { shengwang: 62, caixue: 66 }, 'E11'],
    ['权臣 → E12', { quanshi: 61, moulue: 69, shengwang: 10 }, 'E12'],
    ['游侠 → E13', { wuli: 65, shengwang: 62, quanshi: 10 }, 'E13'],
    ['商贾 → E14', { moulue: 58, caifu: 58 }, 'E14']
  ];
  const bads = [];
  cases.forEach(([label, over, wantId]) => {
    const g = makeDecide(Object.assign({}, base, over), 50);
    if (!(g.ending && g.ending.id === wantId)) bads.push(label + ' 实际 ' + (g.ending && g.ending.id));
  });
  if (bads.length === 0) ok('六路线 → E9–E14：猛将/名将/名士/权臣/游侠/商贾（6-3「功过任后人评说」decide，dev≥46）');
  else bad('路线结局异常', bads.join('；'));
}

/* ---------- 19. 三印 → E15–E17（6-3 解印而去） ---------- */
{
  function makeSeal(attrs) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(6); g.eventId = '6-3';
    Object.assign(g.attrs, attrs);
    g.dev = 0;
    g.beginRounds(); g.playCard(0);
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf('封狼居胥之后，解印而去') >= 0);
    if (idx < 0) throw new Error('三印选项不存在');
    g.choose(idx);
    g.proceed();
    return g;
  }
  const base = { tupo: 45, wuli: 50, caixue: 22, moulue: 35, shengwang: 30, quanshi: 18, zhengji: 5, junxin: 15, caifu: 8 };
  const cases = [
    ['归隐/名士 → E15', { caixue: 66, shengwang: 62 }, 'E15'],
    ['江湖/游侠 → E16', { wuli: 65, shengwang: 62, quanshi: 10 }, 'E16'],
    ['富家/商贾 → E17', { moulue: 58, caifu: 58 }, 'E17'],
    ['无路线 → E1', {}, 'E1']
  ];
  const bads = [];
  cases.forEach(([label, over, wantId]) => {
    const g = makeSeal(Object.assign({}, base, over));
    if (!(g.ending && g.ending.id === wantId)) bads.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
  });
  if (bads.length === 0) ok('三印 decide 出口：归隐/名士→E15、江湖/游侠→E16、富家/商贾→E17、路线不符→E1 兜底');
  else bad('三印结局异常', bads.join('；'));
}

/* ---------- 20. 结局与规则结构 ---------- */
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

/* ---------- 21. 抉择卡生效 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const s0 = g.attrs.shengwang, q0 = g.attrs.quanshi, c0 = g.attrs.caifu;
  g.offer = [{ type: 'key' }, { type: 'choice', id: 'HQB-ACT-64' }];
  g.playCard(1);
  g.chooseCardOption(0);
  const branchOk = g.attrs.shengwang === s0 + 5 && g.attrs.quanshi === q0 + 3 && g.attrs.caifu === c0 - 3;
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start(); g2.beginEvents();
  const w0 = g2.attrs.weiji;
  g2.offer = [{ type: 'key' }, { type: 'choice', id: 'HQB-ACT-65' }];
  g2.playCard(1);
  g2.chooseCardOption(1);
  const branch2 = g2.attrs.moulue === 35 + 4 && g2.attrs.weiji === w0 - 1;
  if (branchOk && branch2) ok('抉择卡：HQB-ACT-64 认父（声望+5/权势+3/财富-3），HQB-ACT-65 默然受之（韬略+4/危机-1）');
  else bad('抉择卡异常', JSON.stringify({ branchOk, branch2 }));
}

/* ---------- 22. 门槛软闸 ---------- */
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
  gate(2, '2-2b', '聚骑死战', 'wuli', 65);
  gate(4, '4-2', '陈兵岸上', 'moulue', 46);
  gate(1, '1-3', '夜读斥候军报', 'caixue', 37);
  gate(2, '2-3', '拜受侯印', 'zhengji', 20);
  if (bads.length === 0) ok('门槛软闸：武力 64/65、韬略 45/46、学识 36/37、政绩 19/20 均「险招 70% ↔ 直选」，无锁定');
  else bad('门槛软闸异常', bads.join('；'));
}

/* ---------- 23. 词条完整性 ---------- */
{
  const s = JSON.stringify(D.CHAPTERS) + JSON.stringify(D.RANDOM_EVENTS) + JSON.stringify(D.CRISIS_EVENTS) + JSON.stringify(D.ACTIONS);
  const marks = [...new Set([...s.matchAll(/⟦(.+?)⟧/g)].map(m => m[1]))];
  const missing = marks.filter(t => !D.GLOSSARY[t]);
  if (missing.length === 0 && Object.keys(D.GLOSSARY).length >= 18) ok('百科词条：' + marks.length + ' 种标记有定义，词条库 ' + Object.keys(D.GLOSSARY).length + ' 条');
  else bad('词条缺定义', missing.join('、'));
}

/* ---------- 24. 圣眷与关键节点 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.start();
  const zgOk = g.zg === 25 && g.zgWord() === '圣眷方新';
  const keys = Object.keys(D.KEY_NODE_NAMES).length;
  if (zgOk && keys === 6) ok('圣眷：初始 25「圣眷方新」，关键节点 ' + keys + ' 处');
  else bad('圣眷/关键节点异常', JSON.stringify({ zg: g.zg, word: g.zgWord(), keys }));
}

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);
