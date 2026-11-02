/* 李广剧本《飞将军》v3.0 自动化验证。运行：node test-liguang.js
 * 结构口径与 test-xiangyu.js / test-hanxin.js / test-chensheng.js 一致。 */
const D = require('./lua-data/liguang.json');
const E = require('./engine.js');

const rngHigh = () => 0.99;
const rngLow = () => 0.01;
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
function play(diffKey, script, rng, endScript, hook) {
  const g = mkGame(diffKey, rng || rngHigh);
  g.randomOn = false;
  g.start();
  let guard = 0;
  const trace = [];
  while (g.phase !== 'ending' && guard++ < 500) {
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
      if (r.kind === 'action' && r.forcedKey) trace.push([keyId, '（倒计时归零·强制抉择）', g.dev]);
      continue;
    }
    if (g.phase === 'correction') { trace.push(['修正', g.correction.title, g.dev]); g.correctionContinue(); continue; }
    if (g.phase === 'summary') { g.proceedSummary(); continue; }
    if (g.phase === 'endEvent') {
      const ev = g.currentEndEvent;
      const idx = pickIndex(ev.options, script[ev.id] != null ? script[ev.id] : (endScript && endScript[ev.id]));
      if (idx == null) throw new Error('章末事件 ' + ev.id + ' 没有可用选择');
      trace.push([ev.id, ev.options[idx].t, g.dev]);
      g.endEventChoose(idx);
      continue;
    }
    if (g.phase === 'event') {
      const ev = g.findEvent(g.eventId);
      const opts = g.getOptions();
      let idx = pickIndex(ev.options, script[ev.id], opts);
      if (idx == null) throw new Error('事件 ' + ev.id + ' 没有可用选择（script 未指定或全部锁定）');
      trace.push([ev.id, ev.options[idx].t, g.dev]);
      g.choose(idx);
      continue;
    }
    if (g.phase === 'choice') {
      const v = g.getChoiceCard();
      trace.push([v.id, v.options[0].t, g.dev]);
      g.chooseCardOption(0);
      continue;
    }
    if (g.phase === 'settle') { g.proceed(); continue; }
    throw new Error('未知阶段 ' + g.phase);
  }
  if (g.phase !== 'ending') throw new Error('未能在限定步数内到达结局');
  return { g, trace };
}
function driveTo(stopId, picks) {
  const g = mkGame('normal', rngHigh, { corr: rngHigh });
  g.randomOn = false;
  g.start();
  let guard = 0;
  while (guard++ < 300) {
    if (g.phase === 'event' && g.eventId === stopId) return g;
    g.attrs.weiji = Math.min(g.attrs.weiji, 55);
    if (g.phase === 'intro') { g.beginEvents(); continue; }
    if (g.phase === 'round') { g.playCard(0); continue; }
    if (g.phase === 'summary') { g.proceedSummary(); continue; }
    if (g.phase === 'event') {
      const opts = g.getOptions();
      let i = picks && picks[g.eventId];
      if (i == null) { for (let k = 0; k < opts.length; k++) if (!opts[k].locked) { i = k; break; } }
      if (i == null) throw new Error('事件 ' + g.eventId + ' 全部锁定');
      g.choose(i);
      continue;
    }
    if (g.phase === 'settle') { g.proceed(); continue; }
    throw new Error('driveTo 遇意外阶段 ' + g.phase + '（' + g.eventId + '）');
  }
  throw new Error('driveTo 未能在限定步数内到达 ' + stopId);
}

let pass = 0, fail = 0;
function ok(name) { pass++; console.log('✔ ' + name); }
function bad(name, detail) { fail++; console.log('✘ ' + name + (detail ? '：' + detail : '')); }
function expect(name, g, wantId, wantVariant) {
  const e = g.ending;
  const good = e && e.id === wantId && (wantVariant === undefined || e.variant === wantVariant);
  if (good) ok(name + ' → ' + e.id + (e.variant ? '/' + e.variant : '') + '「' + e.name + '」 偏离 ' + g.dev);
  else bad(name, '期望 ' + wantId + '/' + (wantVariant || '-') + '，实际 ' + (e && (e.id + '/' + e.variant + '「' + e.name + '」')));
}
function has(g, ach) { return g.ach.includes(ach); }

/* ---------- 1. 史实线 → E1 引刀自刭 ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '固辞不得', '5-2': '担罪于身', '5-3': '引刀自刭'
  });
  expect('史实线', g, 'E1');
  if (g.dev <= 45) ok('史实线偏离 ≤45（实际 ' + g.dev + '）'); else bad('史实线偏离应≤45', '实际 ' + g.dev);
  const need = ['liangjia', 'wenditan', 'duoqi', 'liangyin', 'quehu', 'moyu', 'nangui', 'baling', 'feijiang', 'shiji', 'daobi'];
  const miss = need.filter(a => !has(g, a));
  if (miss.length === 0) ok('史实线成就 11 枚全部解锁');
  else bad('史实线缺成就', miss.join('、'));
}

/* ---------- 2. 归田线 → E2 蓝田归田（4-2 拜表辞谢，三印皆不匹配） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '拜表辞谢'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '4-2') {
      Object.assign(g.attrs, { shengwang: 31, caixue: 39, wuli: 54, tupo: 54, quanshi: 10, moulue: 43, caifu: 20 });
    }
  });
  expect('归田线（4-2 挂冠）', g, 'E2');
}

/* ---------- 3. 对簿线 → E3 对簿余生（5-3 且忍之，偏离不足） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '固辞不得', '5-2': '担罪于身', '5-3': '且忍之'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.dev = 0; g.attrs.junxin = 12; }
  });
  expect('对簿线', g, 'E3');
}

/* ---------- 4. 南归线 → E4 拥将南归（5-3 麾下夺刀，信任 T3 + 声望 T3） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '固辞不得', '5-2': '担罪于身', '5-3': '麾下夺刀'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '5-3') { g.dev = 21; g.attrs.junxin = 63; g.attrs.shengwang = 64; }
  });
  expect('南归线', g, 'E4');
}

/* ---------- 5. 东路全师 → E5（5-1 预筹向导 → 5-2b 功成身退） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '领令东行', '5-2b': '功成不言'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '5-1') { g.attrs.moulue = 43; g.attrs.caifu = 20; }
  });
  expect('东路全师线', g, 'E5');
}

/* ---------- 6. 逆天线 → E6 封侯（5-2c 直捣中坚，侯运未至） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '抗表固争', '5-2c': '直捣中坚'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '5-1') g.attrs.shengwang = 64;
    if (g.phase === 'event' && g.eventId === '5-2c') { g.dev = 46; g.attrs.wuli = 75; g.zg = 20; }
  });
  expect('逆天线（封侯）', g, 'E6');
}

/* ---------- 7. 逆天线 → E7 难封（5-2c 直捣中坚，侯运已至） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '佯死夺骑', '3-3': '归隐蓝田',
    '4-1': '隐忍止宿', '4-2': '至军而斩之', '4-3': '坐镇数年', '4-4': '圆阵死战', '4-5': '默然受之',
    '5-1': '抗表固争', '5-2c': '直捣中坚'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '5-1') g.attrs.shengwang = 64;
    if (g.phase === 'event' && g.eventId === '5-2c') { g.dev = 46; g.attrs.wuli = 75; g.zg = 60; }
  });
  expect('逆天线（难封）', g, 'E7');
}

/* ---------- 8a. 失败线 → E8 战没（3-2 死战不降，体魄不足） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '死战不降'
  }, undefined, undefined, (g) => {
    if (g.phase === 'event' && g.eventId === '3-2') g.attrs.tupo = 45;
  });
  expect('失败线（战没）', g, 'E8', 'zhanmo');
}

/* ---------- 8b. 失败线 → E8 俘没（3-2 力竭被擒） ---------- */
{
  const { g } = play('normal', {
    '0-1': '冲锋陷阵', '0-2': '顿首拜谢', '0-3': '白日侍值',
    '1-1': '遵令坚壁', '1-2': '先登夺旗', '1-3': '受印',
    '2-1': '受诏徙上郡', '2-2': '解鞍纵马', '2-3': '置之庭中', '2-4': '治军简易',
    '3-1': '随众罢兵', '3-2': '力竭被擒'
  });
  expect('失败线（俘没）', g, 'E8', 'fumo');
}

/* ---------- 8c. 失败线 → E8 对簿（5-2 抗不受簿，危机 60） ---------- */
{
  const g = driveTo('5-2', {});
  g.attrs.weiji = 60;
  const idx = g.getOptions().findIndex(o => o.opt.t.indexOf('抗不受簿') >= 0);
  g.choose(idx);
  g.proceed();
  expect('失败线（对簿）', g, 'E8', 'duibi');
}

/* ---------- 9. 病亡 → E8/baobing 病殁军中 ---------- */
{
  const gd = mkGame('normal', rngHigh);
  gd.randomOn = false; gd.start(); gd.beginEvents();
  gd.ill = { type: 'major' }; gd.attrs.tupo = 1;
  gd.offer = [{ type: 'key' }, { type: 'action', id: 'LG-ACT-17' }];
  const rd = gd.playCard(1);
  gd.proceed();
  if (rd && rd.forcedEnding && gd.ending && gd.ending.id === 'E8' && gd.ending.variant === 'baobing') ok('病亡 → E8/baobing「' + gd.ending.name + '」');
  else bad('病亡异常', JSON.stringify({ forced: rd && rd.forcedEnding, end: gd.ending && (gd.ending.id + '/' + gd.ending.variant) }));
}

/* ---------- 10. 十维契约：删辩才、上限 80/100、初始+池=80 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const TARGET = { tupo: 35, wuli: 35, caixue: 55, moulue: 50, shengwang: 65, quanshi: 75, zhengji: 80, junxin: 68 };
  const pool = {}; DIMS.forEach(k => pool[k] = 0);
  D.ACTIONS.filter(a => !a.choice).forEach(a => {
    for (const [k, v] of Object.entries((a.eff && a.eff.attrs) || {})) if (v > 0) pool[k] = (pool[k] || 0) + v;
  });
  const attrOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.filter(a => a.k !== 'weiji').every(a => a.max === 80)
    && D.ATTRS.find(a => a.k === 'weiji').max === 100;
  const initOk = !('biancai' in D.INIT) && DIMS.every(k => D.INIT[k] + pool[k] === 80) && pool.wuli === TARGET.wuli;
  const namesOk = D.ATTR_NAMES.caixue === '学识' && D.ATTR_NAMES.moulue === '韬略'
    && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '主上知遇';
  if (attrOk && initOk && namesOk) ok('十维契约：10 维（无辩才）、九维上限 80、危机 100、每维初始+池=80（' + DIMS.map(k => pool[k]).join('/') + '）');
  else bad('十维契约异常', JSON.stringify({ attrOk, initOk, namesOk, pool }));
}

/* ---------- 11. 行动池卫生：93 卡、九维 ±2~±6、危机 ±1~±5、财富三档 ---------- */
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
  const expectPools = [17, 26, 37, 42, 41, 41];
  if (D.ACTIONS.length === 93 && bads.length === 0 && pools.every((n, i) => n === expectPools[i])) {
    ok('93 个行动数据卫生：九维 ±2~±6、危机 ±1~±5、财富 ±3/8/15/30 或 +2~8；每章池 ' + pools.join('/'));
  } else bad('行动数据卫生异常', bads.slice(0, 6).join('；') || ('池 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length));
}

/* ---------- 12. 事件幅度带：九维 ±4~±18、危机 ±4~±30 ---------- */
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

/* ---------- 13. 八维门槛供给 ≥5 ---------- */
{
  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const supply = {};
  const cnt = o => Object.keys(o.req || {}).forEach(k => supply[k] = (supply[k] || 0) + 1);
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => (e.options || []).forEach(cnt)));
  (D.RANDOM_EVENTS || []).forEach(e => (e.options || []).forEach(cnt));
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => (e.options || []).forEach(cnt)));
  D.ACTIONS.forEach(cnt);
  const short = DIMS.filter(k => (supply[k] || 0) < 5);
  if (short.length === 0) ok('八维门槛供给 ≥5（' + DIMS.map(k => k + '=' + supply[k]).join(' ') + '）');
  else bad('门槛供给不足', short.map(k => k + '=' + (supply[k] || 0)).join('、'));
}

/* ---------- 14. 门槛档位白名单 ---------- */
{
  const VALID = { tupo: [54, 63, 71], wuli: [54, 63, 71], caixue: [39, 53, 66], moulue: [43, 55, 68], shengwang: [31, 48, 64], quanshi: [24, 43, 61], zhengji: [20, 40, 60], junxin: [29, 46, 63] };
  const bads = [];
  const scan = ev => (ev.options || []).forEach(o => {
    for (const [k, v] of Object.entries(o.req || {})) {
      if (VALID[k] && VALID[k].indexOf(v) < 0) bads.push(ev.id + ':' + k + '=' + v);
    }
    if (Array.isArray(o.to)) o.to.forEach(t => {
      for (const [k, v] of Object.entries(t.if || {})) {
        if (VALID[k] && VALID[k].indexOf(v) < 0) bads.push(ev.id + ':if:' + k + '=' + v);
      }
    });
  });
  D.CHAPTERS.forEach(c => (c.events || []).forEach(scan));
  (D.RANDOM_EVENTS || []).forEach(scan);
  Object.values(D.CRISIS_EVENTS || {}).forEach(v => (Array.isArray(v) ? v : [v]).forEach(scan));
  if (bads.length === 0) ok('门槛档位白名单：全部 req/if 落在 T1–T3 档值');
  else bad('门槛越档', bads.slice(0, 8).join('；'));
}

/* ---------- 15. 政绩经济 ---------- */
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
  const good = Object.keys(zj).length >= 16 && sum === 80 && events.length >= 2 && refs.length >= 5;
  if (good) ok('政绩经济：' + Object.keys(zj).length + ' 张增益卡合计 80，事件侧 ' + events.length + ' 源，门槛引用 ' + refs.length + ' 处');
  else bad('政绩经济异常', JSON.stringify({ cards: Object.keys(zj).length, sum, events: events.length, refs: refs.length }));
}

/* ---------- 16. 疾病闭环（cost 3 / heal 5） ---------- */
{
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'LG-ACT-17' }];
  const r1 = g.playCard(1);
  const onset = g.ill && g.ill.type === 'major' && g.attrs.tupo === t0 - 5
    && r1.changes.some(c => c.k === 'tupo' && c.delta === -5 && c.note && c.note.indexOf('沉疴') >= 0)
    && r1.changes.some(c => c.k === 'weiji' && c.delta === 3 && c.note);
  const offer = g.getOffer();
  const ci = offer.findIndex(o => o.action && o.action.id === '__cure__');
  const c0 = g.attrs.caifu, t1 = g.attrs.tupo, rl0 = g.keyRoundsLeft;
  const r2 = ci > 0 ? g.playCard(ci) : null;
  const cured = ci > 0 && r2 && g.ill === null && g.attrs.caifu === c0 - 3 && g.attrs.tupo === t1 + 5 && g.keyRoundsLeft === rl0 - 1;
  if (onset && cured) ok('疾病闭环：大病 onset → 求医问药 → 治愈');
  else bad('疾病闭环异常', JSON.stringify({ onset, cured, ill: g.ill }));
}

/* ---------- 17. 无收益递减 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], counts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'LG-ACT-17' }];
    const r = g.playCard(1);
    counts.push(r.useCount);
    deltas.push(['moulue', 'caixue'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'LG-ACT-17' }];
  const o = g.getOffer()[1];
  if (counts.join(',') === '1,2,3' && deltas.every(d => d === '2/2') && o.diminishing === false) ok('无递减：LG-ACT-17 连用 3 次收益恒为 韬略+2/学识+2');
  else bad('无递减异常', JSON.stringify({ counts, deltas, dim: o.diminishing }));
}

/* ---------- 18. 年龄与寿元 ---------- */
{
  const ages = [16, 30, 34, 55, 58, 65];
  const decay = [0, 0, 0, -2, -3, -3];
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

/* ---------- 19. 侯运隐藏值 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.start();
  const ok0 = g.zg === 20 && g.zgWord() === '犹有可图';
  g.zg = 55;
  if (ok0 && g.zgWord() === '天意难回') ok('侯运：初始 20「犹有可图」，55「天意难回」');
  else bad('侯运映射异常', g.zg + '/' + g.zgWord());
}

/* ---------- 20. 六路线 → E9–E13（5-3 解甲归田 decide，dev≥46） ---------- */
{
  function makeDecide(evId, chapter, attrs, dev) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(chapter); g.eventId = evId;
    Object.assign(g.attrs, attrs);
    g.dev = dev;
    g.beginRounds(); g.playCard(0);
    return g;
  }
  function pickDecide(g, label) {
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf(label) >= 0);
    if (idx < 0) throw new Error('decide 选项不存在：' + label);
    const r = g.choose(idx);
    if (!r) throw new Error('decide 选项不可选：' + label);
    g.proceed();
    return g;
  }
  const base = { tupo: 54, wuli: 54, caixue: 39, moulue: 43, shengwang: 31, quanshi: 20, zhengji: 20, junxin: 29, caifu: 20 };
  const cases = [
    ['猛将 → E9', { wuli: 71, tupo: 63 }, 'E9'],
    ['名将 → E10', { wuli: 71, moulue: 55 }, 'E10'],
    ['名士 → E11', { shengwang: 64, caixue: 53 }, 'E11'],
    ['权臣 → E12', { quanshi: 61, moulue: 55 }, 'E12'],
    ['游侠 → E13', { wuli: 63, shengwang: 64, quanshi: 10 }, 'E13'],
    ['商贾 → E13/taozhu', { moulue: 55, caifu: 58 }, 'E13', 'taozhu']
  ];
  const bads = [];
  cases.forEach(([label, over, wantId, wantVar]) => {
    const g = makeDecide('5-3', 5, Object.assign({}, base, over), 46);
    pickDecide(g, '解甲归田');
    if (!(g.ending && g.ending.id === wantId && (wantVar === undefined ? !g.ending.variant : g.ending.variant === wantVar))) {
      bads.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
    }
  });
  if (bads.length === 0) ok('六路线 → E9–E13：猛将/名将/名士/权臣/游侠/商贾（5-3「解甲归田」decide，dev≥46）');
  else bad('路线结局异常', bads.join('；'));
}

/* ---------- 21. 三印 → E15–E17（4-2 拜表辞谢） ---------- */
{
  function makeSeal(attrs) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(4); g.eventId = '4-2';
    Object.assign(g.attrs, attrs);
    g.dev = 0;
    g.beginRounds(); g.playCard(0);
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf('拜表辞谢') >= 0);
    g.choose(idx);
    g.proceed();
    return g;
  }
  const base = { tupo: 54, wuli: 54, caixue: 39, moulue: 43, shengwang: 31, quanshi: 20, zhengji: 20, junxin: 29, caifu: 20 };
  const cases = [
    ['归隐/名士 → E15', { shengwang: 64, caixue: 53 }, 'E15'],
    ['江湖/游侠 → E16', { wuli: 63, shengwang: 64, quanshi: 10 }, 'E16'],
    ['富家/商贾 → E17', { moulue: 55, caifu: 58 }, 'E17'],
    ['无路线 → E2', {}, 'E2']
  ];
  const bads = [];
  cases.forEach(([label, over, wantId]) => {
    const g = makeSeal(Object.assign({}, base, over));
    if (!(g.ending && g.ending.id === wantId)) bads.push(label + ' 实际 ' + (g.ending && g.ending.id));
  });
  if (bads.length === 0) ok('三印 decide 出口：归隐/名士→E15、江湖/游侠→E16、富家/商贾→E17、路线不符→E2 兜底');
  else bad('三印结局异常', bads.join('；'));
}

/* ---------- 22. 结局与规则结构 ---------- */
{
  const ids = Object.keys(D.ENDINGS);
  const want = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12', 'E13', 'E15', 'E16', 'E17'];
  const fieldsOk = ids.join(',') === want.join(',') && Object.values(D.ENDINGS).every(e => e.name && e.brief && e.zhuan && e.seal);
  const achBad = [];
  Object.values(D.ENDINGS).forEach(e => (e.ach || []).forEach(a => { if (!D.ACHIEVEMENTS[a]) achBad.push(a); }));
  const sealOk = D.ENDINGS.E15.seal === '归隐' && D.ENDINGS.E16.seal === '江湖' && D.ENDINGS.E17.seal === '富家';
  const ruleOk = D.ROUTES.length === 6 && D.ENDING_RULES.length === 10;
  if (fieldsOk && achBad.length === 0 && sealOk && ruleOk) ok('16 结局（E1–E13/E15–E17）+ 6 路线 + 10 规则，三印归隐/江湖/富家');
  else bad('结局结构异常', JSON.stringify({ fieldsOk, achBad, sealOk, ruleOk }));
}

/* ---------- 23. 抉择卡生效 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const m0 = g.attrs.moulue, w0 = g.attrs.weiji;
  g.offer = [{ type: 'key' }, { type: 'choice', id: 'LG-ACT-67' }];
  g.playCard(1);
  g.chooseCardOption(0);
  const flagOk = !!g.flags.xiangdao && g.attrs.moulue === m0 + 2 && g.attrs.weiji === w0 - 2;
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start(); g2.beginEvents();
  const s0 = g2.attrs.shengwang, j0 = g2.attrs.junxin, d0 = g2.dev;
  g2.offer = [{ type: 'key' }, { type: 'choice', id: 'LG-ACT-24' }];
  g2.playCard(1);
  g2.chooseCardOption(1);
  const branchOk = g2.attrs.shengwang === s0 - 2 && g2.attrs.junxin === j0 + 4 && g2.dev === d0 + 3;
  if (flagOk && branchOk) ok('抉择卡：LG-ACT-67 设 xiangdao 旗标、LG-ACT-24 让功加偏离');
  else bad('抉择卡异常', JSON.stringify({ flagOk, branchOk }));
}

/* ---------- 24. 门槛软闸 + 免疫锁定（三处） ---------- */
{
  const bads = [];
  function gate(ci, evId, label, key, v, wantNextType) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(ci); g.eventId = evId;
    g.attrs[key] = v - 1;
    g.beginRounds(); g.playCard(0);
    const low = g.getOptions().find(o => o.opt.t.indexOf(label) >= 0);
    g.attrs[key] = v;
    const idx = g.getOptions().findIndex(o => o.opt.t.indexOf(label) >= 0);
    const high = g.getOptions()[idx];
    const okLow = low && !low.locked && low.risky && low.risky.rate === 70;
    const okHigh = high && !high.locked && !high.risky;
    if (!(okLow && okHigh)) bads.push(evId + '/' + label + ' ' + JSON.stringify({ low: low && !!low.risky, high: high && !!high.risky }));
    return { g, idx };
  }
  gate(4, '4-3', '屯田实塞', 'zhengji', 20);
  gate(5, '5-2c', '缠斗待援', 'moulue', 55);
  gate(5, '5-3', '麾下夺刀', 'junxin', 63);
  if (bads.length === 0) ok('门槛软闸：政绩 19/20、韬略 54/55、信任 62/63 均「险招 70% ↔ 直选」，无锁定');
  else bad('门槛软闸异常', bads.join('；'));
}

/* ---------- 25. 词条完整性 ---------- */
{
  const s = JSON.stringify(D.CHAPTERS) + JSON.stringify(D.RANDOM_EVENTS) + JSON.stringify(D.CRISIS_EVENTS) + JSON.stringify(D.ACTIONS);
  const marks = [...new Set([...s.matchAll(/⟦(.+?)⟧/g)].map(m => m[1]))];
  const missing = marks.filter(t => !D.GLOSSARY[t]);
  if (missing.length === 0 && Object.keys(D.GLOSSARY).length >= 18) ok('百科词条：' + marks.length + ' 种标记有定义，词条库 ' + Object.keys(D.GLOSSARY).length + ' 条');
  else bad('词条缺定义', missing.join('、'));
}

console.log('\n' + (fail === 0 ? '全部通过' : '存在失败') + '：pass=' + pass + ' fail=' + fail);
process.exit(fail === 0 ? 0 : 1);
