/* 华佗剧本《青囊之书》v3.0 自动化验证。运行：node test-huatuo.js */
const D = require('./lua-data/huatuo.json');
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
  while (g.phase !== 'ending' && guard++ < 700) {
    if (hook) hook(g);
    g.attrs.weiji = Math.min(g.attrs.weiji, 55);
    // 史实线部分选项带财富成本，测试只验叙事分支，故把财富垫到可支付
    g.attrs.caifu = Math.min(80, Math.max(g.attrs.caifu, 40));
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
      g.endEventChoose(idx);
      continue;
    }
    if (g.phase === 'event') {
      const ev = g.findEvent(g.eventId);
      const opts = g.getOptions();
      const idx = pickIndex(ev.options, script[ev.id], opts);
      if (idx == null) throw new Error('事件 ' + ev.id + ' 没有可用选择');
      g.choose(idx);
      continue;
    }
    if (g.phase === 'choice') { g.chooseCardOption(0); continue; }
    if (g.phase === 'settle') { g.proceed(); continue; }
    throw new Error('未知阶段 ' + g.phase);
  }
  if (g.phase !== 'ending') throw new Error('未能到达结局');
  return { g };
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

const HIST = {
  '0-1': 0, '0-2': 0, '0-3': 0,
  '1-1': 0, '1-2': 0, '1-3': 0, '1-4': 0,
  '2-1': 0, '2-2': 0, '2-3': 0, '2-4': 0,
  '3-1': 0, '3-2': 0, '3-3': 0, '3-4': 0,
  '4-1': 0, '4-2': 0, '4-3': 0, '4-4': 0,
  '5-1': 0, '5-2': 0, '5-3': 0
};

/* ---------- 1. 史实线 → E1 ---------- */
{
  const { g } = play('normal', HIST);
  const achs = ['jingtong', 'cipi', 'chendeng', 'huaihu', 'poufu', 'mafei', 'wuqin', 'shiyi', 'zhenge', 'zihui', 'xunyu', 'qingnang'];
  const miss = achs.filter(a => g.ach.indexOf(a) < 0);
  expect('史实线', g, 'E1');
  if (miss.length === 0) ok('史实线成就 ' + achs.length + ' 项全收');
  else bad('史实线缺成就', miss.join('、'));
}

/* ---------- 2. 受辟入仕 → E2 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '0-2': 1 }));
  expect('受辟入仕·郡府之吏', g, 'E2', 'yuanli');
}

/* ---------- 3. 夜遁南走 → E3 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '3-1': 2, '3-1b': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '3-1b') { g.attrs.moulue = 60; g.attrs.weiji = 10; }
  });
  expect('夜遁南走·南渡医隐', g, 'E3');
}

/* ---------- 4. 夜遁不成 → E8/dunwang ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '3-1': 2, '3-1b': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '3-1b') { g.attrs.moulue = 30; g.attrs.weiji = 10; }
  });
  expect('夜遁不成·遁亡', g, 'E8', 'dunwang');
}

/* ---------- 5. 5-4 分科立署 → E4；进策 → E6 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  g.flags.zhushu = true; g.attrs.zhengji = 20;
  const ev = D.CHAPTERS[5].events.find(e => e.id === '5-4');
  const r1 = g.resolveTo(ev.options[0].to, ev.options[0]);
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start(); g2.beginEvents();
  g2.attrs.caixue = 60; g2.attrs.junxin = 50;
  const r2 = g2.resolveTo(ev.options[1].to, ev.options[1]);
  if (r1.type === 'ending' && r1.ending === 'E4' && r2.type === 'ending' && r2.ending === 'E6') ok('5-4 分科立署 → E4；进医官策 → E6');
  else bad('5-4 结局分支异常', JSON.stringify([r1, r2]));
}

/* ---------- 6. 5-3 献书 → E5；求转为议郎 → E6；授弟子 → E7 ---------- */
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 2 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.junxin = 60; g.attrs.quanshi = 30; g.zg = 0; }
  });
  expect('献书求为议郎·不得', g, 'E5');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '3-3': 1, '5-3': 3 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '3-3') { g.attrs.moulue = 60; g.attrs.quanshi = 30; }
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.caixue = 70; g.attrs.shengwang = 70; }
  });
  expect('求转为议郎·医官策', g, 'E6');
}
{
  const { g } = play('normal', Object.assign({}, HIST, { '5-3': 1 }), rngHigh, g => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.attrs.shengwang = 70; g.attrs.caixue = 70; }
  });
  expect('授弟子青囊 → E7', g, 'E7');
}

/* ---------- 7. 危机与死亡兜底 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start();
  g.attrs.weiji = 95;
  const pick = g._matchEndingRule();
  if (pick && pick.ending === 'E8' && pick.variant === 'kaosi') ok('危机 ≥90 兜底 → E8/kaosi「考竟」');
  else bad('危机兜底异常', JSON.stringify(pick));
}
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start();
  g.attrs.tupo = 0;
  const d1 = g.checkDeath();
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start();
  g2.attrs.weiji = 100; g2.zg = 0;
  const d2 = g2.checkDeath();
  const g3 = mkGame('normal', rngHigh);
  g3.randomOn = false; g3.start();
  g3.attrs.weiji = 100; g3.zg = 70;
  const d3 = g3.checkDeath();
  const good = d1 && d1.ending === 'E8' && d1.variant === 'baobing'
    && d2 && d2.ending === 'E8' && d2.variant === 'cike'
    && d3 && d3.ending === 'E8' && d3.variant === 'zuzhu';
  if (good) ok('死亡兜底：病亡/行刺/阻住 三变体');
  else bad('死亡兜底异常', JSON.stringify([d1, d2, d3]));
}

/* ---------- 8. 十维契约 ---------- */
{
  const TARGET = { tupo: 35, wuli: 55, caixue: 32, moulue: 48, shengwang: 60, quanshi: 75, zhengji: 80, junxin: 65 };
  const pool = {}; Object.keys(TARGET).forEach(k => pool[k] = 0);
  D.ACTIONS.filter(a => !a.choice).forEach(a => {
    for (const [k, v] of Object.entries((a.eff && a.eff.attrs) || {})) if (v > 0) pool[k] = (pool[k] || 0) + v;
  });
  const attrOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.filter(a => a.k !== 'weiji').every(a => a.max === 80)
    && D.ATTRS.find(a => a.k === 'weiji').max === 100;
  const initOk = !('biancai' in D.INIT) && Object.keys(TARGET).every(k => D.INIT[k] + pool[k] === 80 && pool[k] === TARGET[k]);
  const namesOk = D.ATTR_NAMES.caixue === '学识' && D.ATTR_NAMES.moulue === '韬略'
    && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '病家之信';
  if (attrOk && initOk && namesOk) ok('十维契约：10 维（无辩才）、九维上限 80、危机 100、每维初始+池=80（' + Object.keys(TARGET).map(k => pool[k]).join('/') + '）');
  else bad('十维契约异常', JSON.stringify({ attrOk, initOk, namesOk, pool }));
}

/* ---------- 9. 行动池卫生 ---------- */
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
        if (o.eff && o.eff.dev) bads.push(a.id + '#' + oi + ' dev');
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
  for (let ci = 0; ci < 6; ci++) pools.push(D.ACTIONS.filter(a => (a.chapters || [0, 5])[0] <= ci && ci <= (a.chapters || [0, 5])[1]).length);
  const expectPools = [19, 27, 28, 27, 26, 20];
  if (D.ACTIONS.length === 84 && bads.length === 0 && pools.every((n, i) => n === expectPools[i])) {
    ok('84 个行动数据卫生：九维 ±2~±6、危机 ±1~±5；每章池 ' + pools.join('/'));
  } else bad('行动数据卫生异常', bads.slice(0, 6).join('；') || ('池 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length));
}

/* ---------- 10. 事件幅度带 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const bads = [];
  const evs = [];
  D.CHAPTERS.forEach(c => c.events.forEach(e => evs.push(e)));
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

/* ---------- 11. 八维门槛供给 ≥5 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const supply = {};
  DIMS.forEach(k => supply[k] = 0);
  const cnt = o => Object.keys(o.req || {}).forEach(k => { if (supply[k] != null) supply[k]++; });
  D.CHAPTERS.forEach(c => c.events.forEach(e => e.options.forEach(cnt)));
  (D.RANDOM_EVENTS || []).forEach(e => e.options.forEach(cnt));
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => e.options.forEach(cnt)));
  D.ACTIONS.forEach(cnt);
  const short = DIMS.filter(k => supply[k] < 5);
  if (short.length === 0) ok('八维门槛供给 ≥5（' + DIMS.map(k => k + '=' + supply[k]).join(' ') + '）');
  else bad('门槛供给不足', short.map(k => k + '=' + supply[k]).join('、'));
}

/* ---------- 12. 门槛档位白名单 ---------- */
{
  const VALID = {
    tupo: [54, 63, 71, 77], wuli: [39, 53, 66, 75], caixue: [56, 64, 72, 77], moulue: [44, 56, 68, 75],
    shengwang: [35, 50, 65, 74], quanshi: [24, 43, 61], zhengji: [20, 40, 60], junxin: [31, 48, 64, 74]
  };
  const bads = [];
  const check = (r, where) => { for (const [k, v] of Object.entries(r || {})) if (VALID[k] && VALID[k].indexOf(v) < 0) bads.push(where + ':' + k + '=' + v); };
  const scan = ev => (ev.options || []).forEach(o => {
    check(o.req, ev.id);
    if (Array.isArray(o.to)) o.to.forEach(t => check(t.if, ev.id + ':if'));
    else if (o.to && o.to.if) check(o.to.if, ev.id + ':if');
  });
  D.CHAPTERS.forEach(c => c.events.forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(scan));
  D.ACTIONS.forEach(a => check(a.req, a.id));
  if (bads.length === 0) ok('门槛档位白名单：全部 req/if 落在 T1–T3 档值');
  else bad('门槛越档', bads.slice(0, 8).join('；'));
}

/* ---------- 13. 政绩经济 ---------- */
{
  const zj = {};
  D.ACTIONS.forEach(a => { if (!a.choice && a.eff && a.eff.attrs && a.eff.attrs.zhengji) zj[a.id] = a.eff.attrs.zhengji; });
  let sum = 0; Object.values(zj).forEach(v => { if (v > 0) sum += v; });
  const events = [];
  D.CHAPTERS.forEach(c => c.events.forEach(e => (e.options || []).forEach(o => { if (o.eff && o.eff.attrs && o.eff.attrs.zhengji) events.push(e.id); })));
  const refs = [];
  const scan = e => (e.options || []).forEach(o => {
    if (o.req && o.req.zhengji != null) refs.push(1);
    if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if && t.if.zhengji != null) refs.push(1); });
  });
  D.CHAPTERS.forEach(c => c.events.forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  D.ACTIONS.forEach(a => { if (a.req && a.req.zhengji != null) refs.push(1); });
  const good = Object.keys(zj).length >= 15 && sum === 80 && events.length >= 2 && refs.length >= 5;
  if (good) ok('政绩经济：' + Object.keys(zj).length + ' 张增益卡合计 80，事件侧 ' + events.length + ' 源，门槛引用 ' + refs.length + ' 处');
  else bad('政绩经济异常', JSON.stringify({ cards: Object.keys(zj).length, sum, events: events.length, refs: refs.length }));
}

/* ---------- 14. 疾病闭环 ---------- */
{
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'HT-ACT-8' }];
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

/* ---------- 15. 无收益递减 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], counts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'HT-ACT-4' }];
    const r = g.playCard(1);
    counts.push(r.useCount);
    deltas.push(['tupo', 'weiji'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'HT-ACT-4' }];
  const o = g.getOffer()[1];
  if (counts.join(',') === '1,2,3' && deltas.every(d => d === '3/-1') && o.diminishing === false) ok('无递减：HT-ACT-4 连用 3 次收益恒为 体魄+3/危机-1');
  else bad('无递减异常', JSON.stringify({ counts, deltas, dim: o.diminishing }));
}

/* ---------- 16. 年龄与寿元 ---------- */
{
  const ages = D.CHAPTERS.map(c => c.age);
  const decay = [0, 0, -1, -2, -3, -3];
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

/* ---------- 17. 六路线 → E9–E14 ---------- */
{
  const base = { tupo: 45, wuli: 25, caixue: 48, moulue: 32, caifu: 25, shengwang: 20, quanshi: 5, zhengji: 0, junxin: 15, weiji: 8 };
  function run(over, dev, opt) {
    const script = Object.assign({}, HIST, { '5-3': opt });
    return play('normal', script, rngHigh, g => {
      if (g.phase === 'event' && g.eventId === '5-3') {
        Object.keys(g.attrs).forEach(k => { if (base[k] != null) g.attrs[k] = base[k]; });
        Object.assign(g.attrs, over);
        g.dev = dev;
      }
    }).g;
  }
  const cases = [
    ['神医 → E9', { shengwang: 70, zhengji: 60 }, 'E9'],
    ['太医 → E10', { junxin: 70, quanshi: 50 }, 'E10'],
    ['医官 → E11', { zhengji: 60, caixue: 70 }, 'E11'],
    ['隐医 → E12', { caixue: 75, tupo: 65 }, 'E12'],
    ['游医 → E13', { shengwang: 70, wuli: 60 }, 'E13'],
    ['药商 → E14', { moulue: 60, caifu: 70 }, 'E14']
  ];
  const bads = [];
  cases.forEach(([label, over, want]) => {
    const g = run(over, 50, 4);
    if (!(g.ending && g.ending.id === want)) bads.push(label + ' 实际 ' + (g.ending && g.ending.id));
  });
  if (bads.length === 0) ok('六路线 → E9–E14：神医/太医/医官/隐医/游医/药商（5-3「功过任后人评说」decide，dev≥46）');
  else bad('路线结局异常', bads.join('；'));

  const sealCases = [
    ['归隐/隐医 → E15', { caixue: 75, tupo: 65 }, 'E15'],
    ['江湖/游医 → E16', { shengwang: 70, wuli: 60 }, 'E16'],
    ['富家/药商 → E17', { moulue: 60, caifu: 70 }, 'E17'],
    ['无路线 → E1', {}, 'E1']
  ];
  const bads2 = [];
  sealCases.forEach(([label, over, want]) => {
    const g = run(over, 0, 5);
    if (!(g.ending && g.ending.id === want)) bads2.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
  });
  if (bads2.length === 0) ok('三印 decide 出口：归隐/隐医→E15、江湖/游医→E16、富家/药商→E17、路线不符→E1 兜底');
  else bad('三印结局异常', bads2.join('；'));
}

/* ---------- 18. 结局与规则结构 ---------- */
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

/* ---------- 19. 抉择卡生效 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const q0 = g.attrs.junxin, s0 = g.attrs.shengwang, t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'choice', id: 'HT-ACT-65' }];
  g.playCard(1);
  g.chooseCardOption(0);
  const b1 = g.attrs.junxin === q0 + 6 && g.attrs.shengwang === s0 + 4 && g.attrs.tupo === t0 - 3;
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start(); g2.beginEvents();
  const j1 = g2.attrs.junxin, w1 = g2.attrs.weiji;
  g2.offer = [{ type: 'key' }, { type: 'choice', id: 'HT-ACT-65' }];
  g2.playCard(1);
  g2.chooseCardOption(1);
  const b2 = g2.attrs.junxin === j1 - 4 && g2.attrs.weiji === w1 + 2;
  if (b1 && b2) ok('抉择卡：HT-ACT-65 仓舒之疾（悉心诊治 病家之信+6/声望+4/体魄-3；辞以非小儿医 病家之信-4/危机+2）');
  else bad('抉择卡异常', JSON.stringify({ b1, b2 }));
}

/* ---------- 20. 门槛软闸 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  // HT-ACT-57「槛中五禽」是下狱章专属(req.flag=xiayu):数据侧 2026-11-02 补旗,探针须先立旗
  g.flags.xiayu = true;
  const bads = [];
  function probe(tupo) {
    g.attrs.tupo = tupo;
    g.offer = [{ type: 'key' }, { type: 'action', id: 'HT-ACT-57' }];
    return g.getOffer()[1];
  }
  const low = probe(62), high = probe(63);
  if (!(low.risky && low.risky.rate === 70 && !high.risky && !high.locked)) bads.push(JSON.stringify({ low: low.risky, high: high.risky, hl: high.locked }));
  if (bads.length === 0) ok('门槛软闸：体魄 62→险招 70%，体魄 63→直选，无锁定');
  else bad('门槛软闸异常', bads.join('；'));
}

/* ---------- 21. 词条、关键节点与隐藏值 ---------- */
{
  const s = JSON.stringify(D.CHAPTERS) + JSON.stringify(D.RANDOM_EVENTS) + JSON.stringify(D.CRISIS_EVENTS) + JSON.stringify(D.ACTIONS);
  const marks = [...new Set([...s.matchAll(/⟦(.+?)⟧/g)].map(m => m[1]))];
  const missing = marks.filter(t => !D.GLOSSARY[t]);
  const keys = Object.keys(D.KEY_NODE_NAMES).length;
  const hid = D.HIDDEN && D.HIDDEN.init === 10 && D.HIDDEN.name === '曹公之忍' && D.HIDDEN.showFrom === 3 && D.HIDDEN.words.length === 4;
  if (missing.length === 0 && Object.keys(D.GLOSSARY).length >= 18 && keys === 6 && hid) {
    ok('百科词条：' + marks.length + ' 种标记有定义，词条库 ' + Object.keys(D.GLOSSARY).length + ' 条；关键节点 6 处；曹公之忍隐藏值');
  } else bad('词条/关键节点异常', JSON.stringify({ missing: missing.slice(0, 5), gloss: Object.keys(D.GLOSSARY).length, keys, hid }));
}

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);
