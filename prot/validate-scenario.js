/* 通用剧本校验器：任意 prot/lua-data/<key>.json 一把梭。
 *
 * 用途：新剧本（汉七本等）没有专属 test-*.js 时的自检门槛。两类检查：
 *   1. 静态校验（对齐 test-keys.js 口径，但直接吃 JSON，不走 *-data.js）：
 *      条件键词表 / 选项 to 路由目标 / 死 flag / 印章五值 / 属性键 / 结局引用 /
 *      成就引用 / 词条闭合 / 章 id 与年龄档卫生。
 *   2. 冒烟对局（对齐 test-sim.js 的驱动）：hist/random/first 三策略 × 若干 seed
 *      × 随机际遇开关两种，全部必须在限定步数内到达 ending 相位且不抛异常。
 *
 * 用法: node validate-scenario.js <key> [--games 12]
 * 退出码: 0 = 通过; 1 = 有问题(明细打在 stdout)。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('./engine.js');

const key = process.argv[2];
if (!key) { console.error('用法: node validate-scenario.js <key> [--games N]'); process.exit(2); }
const gi = process.argv.indexOf('--games');
const GAMES = gi >= 0 ? parseInt(process.argv[gi + 1], 10) : 12;

const file = path.join(__dirname, 'lua-data', key + '.json');
if (!fs.existsSync(file)) { console.error('找不到 ' + file); process.exit(2); }
const D = JSON.parse(fs.readFileSync(file, 'utf8'));

let fails = 0;
let warns = 0;
const bad = (msg) => { fails++; console.log('  ✗ ' + msg); };
const warn = (msg) => { warns++; console.log('  ! ' + msg); };
const ok = (msg) => console.log('  ✓ ' + msg);

/* ---------- 静态校验 ---------- */
console.log('—— 静态校验 ——');

const KNOWN = new Set(['flag', 'notflag', 'anyflag', 'weijiMax', 'quanshiMax', 'junxinMax',
  'zgMax', 'junxinMaxSeen', 'minChapter', 'devMin', 'devMax']);
const attrKeys = Object.keys(D.ATTR_NAMES || {});
if (attrKeys.length !== 11) bad('ATTR_NAMES 应为 11 维,实际 ' + attrKeys.length);
for (const k of ['INIT', 'ATTR_NAMES']) {
  const ks = Object.keys(D[k] || {});
  if (JSON.stringify(ks.sort()) !== JSON.stringify([...attrKeys].sort())) bad(k + ' 键集与 ATTR_NAMES 不一致');
}
if ((D.ATTRS || []).length !== 11) bad('ATTRS 应为 11 条(含 words 状态词)');
for (const a of D.ATTRS || []) {
  if (!Array.isArray(a.words) || a.words.length < 3) bad('ATTRS.' + a.k + ' words 至少 3 档');
}

function scanCond(cond, where) {
  if (!cond || typeof cond !== 'object') return;
  for (const k of Object.keys(cond)) {
    if (!KNOWN.has(k) && !D.ATTR_NAMES[k]) bad(where + ' 未知条件键 req.' + k);
  }
}

const allIds = new Set();
(D.CHAPTERS || []).forEach((ch) => (ch.events || []).forEach((e) => {
  if (allIds.has(e.id)) bad('事件 id 重复: ' + e.id);
  allIds.add(e.id);
}));
(D.RANDOM_EVENTS || []).forEach((e) => { if (allIds.has(e.id)) bad('事件 id 重复: ' + e.id); allIds.add(e.id); });
const ce = D.CRISIS_EVENTS || {};
[ce.death, ce.qingsuan].forEach((e) => { if (e) allIds.add(e.id); });
(ce.plots || []).forEach((e) => allIds.add(e.id));
allIds.add('BACKLASH');

function scanOpts(list, where) {
  (list || []).forEach((ev) => (ev.options || []).forEach((o, i) => {
    const w = where + '/' + ev.id + '[' + i + ']';
    scanCond(o.req, w);
    (o.reqAdjust || []).forEach((ra, j) => scanCond(ra.if, w + '.reqAdjust[' + j + ']'));
    if (o.eff) (o.eff.condAttrs || []).forEach((ca, j) => scanCond(ca.if, w + '.condAttrs[' + j + ']'));
    if (o.eff && o.eff.attrs) for (const k of Object.keys(o.eff.attrs)) if (!D.ATTR_NAMES[k]) bad(w + ' eff.attrs 未知属性 ' + k);
    if (o.eff && o.eff.ach) {
      const aid = typeof o.eff.ach === 'string' ? o.eff.ach : o.eff.ach.id;
      if (!((D.ACHIEVEMENTS || {})[aid])) bad(w + ' 引用了不存在的成就 ' + aid);
    }
    if (o.to) (Array.isArray(o.to) ? o.to : [o.to]).forEach((t, j) => {
      const to = (t && typeof t === 'object') ? t : { to: t };
      if (to.if) scanCond(to.if, w + '.to[' + j + ']');
      if (to.ending && !(D.ENDINGS || {})[to.ending]) bad(w + ' 结局不存在: ' + to.ending);
      if (typeof t === 'string' && t !== 'NEXT' && t !== 'RETURN' && !allIds.has(t)) bad(w + ' to 指向不存在的事件: ' + t);
    });
  }));
}

(D.CHAPTERS || []).forEach((ch, ci) => {
  if (ch.id !== 'c' + ci) bad('章 ' + ci + ' id 应为 c' + ci + ',实际 ' + ch.id);
  (ch.mutations || []).forEach((m, i) => scanCond(m.if, 'ch' + ci + '.mutations[' + i + ']'));
  (ch.startAlt || []).forEach((s, i) => scanCond(s.if, 'ch' + ci + '.startAlt[' + i + ']'));
  scanOpts(ch.events, 'ch' + ci + '.events');
  (ch.endEvents || []).forEach((ev) => { if (ev.if) scanCond(ev.if, 'ch' + ci + '.endEvents/' + ev.id); scanOpts([ev], 'ch' + ci + '.endEvents'); });
});
(D.RANDOM_EVENTS || []).forEach((e) => {
  if (!Array.isArray(e.chapters) || e.chapters.length !== 2) bad('RANDOM_EVENTS/' + e.id + ' chapters 应为 [起,止]');
});
scanOpts(D.RANDOM_EVENTS, 'RANDOM_EVENTS');
[ce.death, ce.qingsuan].concat(ce.plots || []).filter(Boolean).forEach((ev) => scanOpts([ev], 'CRISIS_EVENTS'));
(D.CORRECTIONS || []).forEach((c) => (c.options || []).forEach((o, i) => scanCond(o.req, 'CORRECTIONS/' + c.title + '[' + i + ']')));

// 死 flag:req 里声明但全剧本无任何置位来源
// (2026-11-26 修:引擎置位 flag 有三条通路——engine.js mutations 的 flag 字符串、
//  enterEffects[].setFlags 数组、选项 eff.flags 数组;collectSet 原先只收后两种里的
//  flags/flag,漏了 setFlags,导致李斯本 n2_attack 这类只经 setFlags 置位的 flag
//  被误判为死 flag。原先的 declared/walk 死代码(喂的是 {req:0} 占位数组、集合从未
//  被读取)一并删除。)
const condKeys = [];
const collectConds = (v) => {
  if (Array.isArray(v)) return v.forEach(collectConds);
  if (v && typeof v === 'object') {
    if (v.req) condKeys.push(v.req);
    if (v.if) condKeys.push(v.if);
    Object.values(v).forEach(collectConds);
  }
};
collectConds(D.CHAPTERS); collectConds(D.RANDOM_EVENTS); collectConds(D.CRISIS_EVENTS); collectConds(D.ACTIONS);
const needFlags = new Set();
condKeys.forEach((c) => {
  if (typeof c.flag === 'string') needFlags.add(c.flag);
  if (typeof c.notflag === 'string') needFlags.add(c.notflag);
  if (Array.isArray(c.anyflag)) c.anyflag.forEach((f) => needFlags.add(f));
});
const setFlags = new Set();
const collectSet = (v) => {
  if (Array.isArray(v)) return v.forEach(collectSet);
  if (v && typeof v === 'object') {
    if (Array.isArray(v.flags)) v.flags.forEach((f) => setFlags.add(f));
    if (Array.isArray(v.setFlags)) v.setFlags.forEach((f) => setFlags.add(f));   // enterEffects 置位通路
    if (typeof v.flag === 'string' && v.if !== undefined) setFlags.add(v.flag); // mutations 置位
    Object.values(v).forEach(collectSet);
  }
};
collectSet(D.CHAPTERS); collectSet(D.RANDOM_EVENTS); collectSet(D.CRISIS_EVENTS); collectSet(D.CORRECTIONS);
needFlags.forEach((f) => { if (!setFlags.has(f)) warn('flag "' + f + '" 有条件引用但找不到置位来源(死 flag?)'); });

// 印章五值
const SEALS = new Set(['循史', '苟活', '稳健', '逆天', '败局']);
Object.entries(D.ENDINGS || {}).forEach(([eid, e]) => {
  if (!SEALS.has(e.seal)) bad('结局 ' + eid + ' 印章不在五值词表: ' + e.seal);
  if (!e.zhuan) warn('结局 ' + eid + ' 缺史传(zhuan)');
  if (!e.brief) warn('结局 ' + eid + ' 缺图鉴一句话(brief)');
  Object.entries(e.variants || {}).forEach(([vid, v]) => { if (!v.name) bad('结局 ' + eid + ' 变体 ' + vid + ' 缺 name'); });
});

// 结局八格结构
const EIDS = Object.keys(D.ENDINGS || {});
if (EIDS.length !== 8) bad('ENDINGS 应为 E1-E8 八格,实际 ' + EIDS.length);
const EXPECT_SEAL = { E1: '循史', E2: '苟活', E3: '苟活', E4: '稳健', E5: '稳健', E6: '逆天', E7: '逆天', E8: '败局' };
EIDS.forEach((eid) => {
  if (EXPECT_SEAL[eid] && D.ENDINGS[eid].seal !== EXPECT_SEAL[eid]) warn('结局 ' + eid + ' 印章惯例为 ' + EXPECT_SEAL[eid] + ',实际 ' + D.ENDINGS[eid].seal);
});
if (D.ILLNESS && D.ILLNESS.death && !(D.ENDINGS || {})[D.ILLNESS.death.ending]) bad('ILLNESS.death.ending 指向不存在的结局');

// KEY_NODE_NAMES 指向存在的关键事件
Object.keys(D.KEY_NODE_NAMES || {}).forEach((nid) => {
  if (!allIds.has(nid)) bad('KEY_NODE_NAMES 指向不存在的事件: ' + nid);
});

// 词条 ⟦⟧ 引用 GLOSSARY
const GLOSS = D.GLOSSARY || {};
const termRe = /⟦([^⟧]+)⟧/g;
let glossMiss = 0;
const scanText = (t, where) => {
  if (typeof t !== 'string') return;
  let m;
  while ((m = termRe.exec(t))) {
    if (!GLOSS[m[1]]) { glossMiss++; if (glossMiss <= 8) warn('词条「' + m[1] + '」不在 GLOSSARY (' + where + ')'); }
  }
};
const walkText = (v, where) => {
  if (typeof v === 'string') return scanText(v, where);
  if (Array.isArray(v)) return v.forEach((x) => walkText(x, where));
  if (v && typeof v === 'object') Object.entries(v).forEach(([kk, x]) => { if (kk !== 'GLOSSARY') walkText(x, where); });
};
walkText(D.CHAPTERS, 'CHAPTERS'); walkText(D.RANDOM_EVENTS, 'RANDOM_EVENTS'); walkText(D.CORRECTIONS, 'CORRECTIONS');
if (glossMiss > 8) warn('…另有 ' + (glossMiss - 8) + ' 个词条未收录');

// 行动卡
const actIds = new Set();
(D.ACTIONS || []).forEach((a) => {
  if (actIds.has(a.id)) bad('行动卡 id 重复: ' + a.id);
  actIds.add(a.id);
  if (!['进取', '守成', '兑换', '保身', '抉择'].includes(a.type)) bad('行动卡 ' + a.id + ' type 非法: ' + a.type);
  if (!Array.isArray(a.chapters) || a.chapters.length !== 2) bad('行动卡 ' + a.id + ' chapters 应为 [起,止]');
  if (a.req) scanCond(a.req, 'ACTIONS/' + a.id);
  if (a.eff && a.eff.attrs) for (const k of Object.keys(a.eff.attrs)) if (!D.ATTR_NAMES[k]) bad('ACTIONS/' + a.id + ' eff.attrs 未知属性 ' + k);
});

// 修正带覆盖:微澜/改流/逆天三段位各至少一条
const bands = [[21, 45], [46, 70], [71, 100]];
bands.forEach(([lo, hi]) => {
  const hit = (D.CORRECTIONS || []).some((c) => c.minDev <= lo && c.maxDev >= lo);
  if (!hit) warn('历史修正缺少覆盖偏离 ' + lo + '-' + hi + ' 段的条目');
});

/* ---------- 引擎加载 ---------- */
console.log('—— 引擎加载 ——');
for (const dk of ['story', 'normal', 'hardcore']) {
  try {
    const g = new E.Game(D, dk, () => 0.99, { ill: () => 0.99 });
    g.randomOn = false;
    g.start();
    ok('难度 ' + dk + ' 构造+start 通过');
  } catch (e) {
    bad('难度 ' + dk + ' 加载失败: ' + e.message);
  }
}

/* ---------- 冒烟对局 ---------- */
console.log('—— 冒烟对局(' + GAMES + ' 局/策略) ——');
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playOne(policy, seed, randomOn) {
  const rng = mulberry32(seed);
  const g = new E.Game(D, 'normal', rng, { ill: () => 0.99 });
  g.randomOn = randomOn;
  g.start();
  let guard = 0;
  const pick = (opts) => {
    const open = [];
    opts.forEach((o, i) => { if (!o.locked) open.push(i); });
    if (!open.length) return null;
    if (policy === 'first') return open[0];
    if (policy === 'hist') {
      for (const i of open) { const o = opts[i]; if (o.opt ? o.opt.hist : o.hist) return i; }
      return open[0];
    }
    return open[Math.floor(rng() * open.length)];
  };
  while (g.phase !== 'ending' && guard++ < 500) {
    if (g.phase === 'intro') { g.beginEvents(); continue; }
    if (g.phase === 'round') {
      const offer = g.getOffer();
      const openActs = [];
      offer.forEach((o, i) => { if (i > 0 && !o.locked && !o.risky) openActs.push(i); });
      let ai;
      if (policy === 'hist' || !openActs.length) ai = 0; //  hist 流优先推主线关键卡
      else if (policy === 'first') ai = openActs[0];
      else ai = openActs[Math.floor(rng() * openActs.length)];
      const r = g.playCard(ai);
      if (!r) g.playCard(0);
      continue;
    }
    if (g.phase === 'event') {
      const opts = g.getOptions();
      const i = pick(opts);
      if (i == null) throw new Error('事件 ' + g.eventId + ' 全部锁定');
      g.choose(i);
      continue;
    }
    if (g.phase === 'choice') {
      const v = g.getChoiceCard();
      const open = [];
      v.options.forEach((o, i) => { if (!o.locked) open.push(i); });
      g.chooseCardOption(open.length ? open[Math.floor(rng() * open.length)] : 0);
      continue;
    }
    if (g.phase === 'correction') { g.correctionContinue(); continue; }
    if (g.phase === 'summary') { g.proceedSummary(); continue; }
    if (g.phase === 'endEvent') {
      const ev = g.currentEndEvent;
      const open = [];
      ev.options.forEach((o, i) => { if (!o.locked) open.push(i); });
      if (!open.length) throw new Error('章末事件 ' + ev.id + ' 全部锁定');
      g.endEventChoose(open[Math.floor(rng() * open.length)]);
      continue;
    }
    if (g.phase === 'settle') { g.proceed(); continue; }
    throw new Error('未知阶段 ' + g.phase);
  }
  if (g.phase !== 'ending') throw new Error('500 步内未到达结局');
  return g.ending;
}

let smokeFail = 0;
for (const policy of ['hist', 'first', 'random']) {
  const endings = new Set();
  let err = null;
  for (let i = 0; i < GAMES; i++) {
    try {
      const e = playOne(policy, 1000 + i * 97, i % 2 === 0);
      if (e && e.id) endings.add(e.id + (e.variant ? '/' + e.variant : ''));
    } catch (ex) {
      err = ex;
      smokeFail++;
      if (smokeFail <= 3) bad('策略 ' + policy + ' 第 ' + i + ' 局异常: ' + ex.message);
    }
  }
  if (!err) ok('策略 ' + policy + ' ' + GAMES + ' 局全部到达结局,结局分布: ' + [...endings].join(' '));
}

console.log('');
if (fails) { console.log('✗ ' + fails + ' 处错误, ' + warns + ' 处警告'); process.exit(1); }
console.log('✓ 静态/加载/冒烟全部通过(' + warns + ' 处警告)');
process.exit(0);
