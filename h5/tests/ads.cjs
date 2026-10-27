/**
 * 激励视频广告链路(2026-10-25 接入,?admock=1 本机假广告驱动)。
 *
 * 覆盖两条全链路(点位其余部分由引擎 Node 冒烟与本套共用代码路径背书):
 *   A. 免死续命(点位1):危机满格致死 → 拦截弹「观 碟 续 命」→ 看完假广告回章首,
 *      不计回溯次数、不衰减 coef;续命用尽后再致死 → 真死进结局。
 *   B. 追加回溯(点位2):普通难度配额(1 次/章)用尽后点「回溯」→ 弹「观 碟 回 溯」→
 *      看完假广告本章 +1 次;再用尽后不再弹。
 *
 * ?admock=1 只在 127.0.0.1/localhost 生效(见 src/game/ads.ts),本测试经
 * harness 的 opts.query 注入,serve() 正好绑在 127.0.0.1 上。
 *
 * 判死走 weiji(危机 ≥ 100,普通难度 lethal:true):页内直接写 g.attrs.weiji=100
 * 再出一张行动卡,checkDeath 必触发 —— 与玩家打到满危机是同一个入口。
 */
'use strict';

const { withPage, report } = require('./lib/harness.cjs');

/* ---------- 公共页内小件 ---------- */
const COMMON = `
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const g = window.__QS__.game;
  const skipReveal = () => {
    if (window.__QS__.session && window.__QS__.session.isRevealing) {
      q('.stage__main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      return true;
    }
    return false;
  };
  const ovTitle = () => {
    const o = q('.overlay');
    if (!o || o.hidden) return null;
    return (o.querySelector('.overlay__title') || {}).textContent || '';
  };
  // 出一张普通行动卡(跳过关键事件提示条/抉择/蓄势/被锁的卡):结算序列走完会进 route()
  const playActionCard = () => {
    const offer = g.getOffer();
    for (let i = 0; i < offer.length; i++) {
      const e = offer[i];
      if (!e || e.type === 'key') continue;
      if (((e.action && e.action.type) || '') === '抉择') continue;
      const c = q('.stage__foot .card--action[data-offer-idx="' + i + '"]');
      if (c && c.getAttribute('role') === 'button') { c.click(); return true; }
    }
    return false;
  };
  // 致死触发专用:蓄势卡(playXushi 的 changes 为空、不动危机,checkDeath 必按当前值判)。
  // 普通行动卡可能把危机打下 100,致死判定就落空。
  // 发牌有 520ms 延迟(renderRound 的 deal 定时器),进 round 当刻卡可能还没落地,得等。
  const clickXushi = async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 8000) {
      if (g.phase !== 'round') return false;
      const c = q('.stage__foot .card--action.t-xu[role="button"]');
      if (c) { c.click(); return true; }
      await sleep(120);
    }
    return false;
  };
  // 等 overlay 标题出现(结算动画 + 渐显期间顺带跳过)
  const waitOverlayTitle = async (want, ms) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      skipReveal();
      const t = ovTitle();
      if (t && t.includes(want)) return t;
      await sleep(120);
    }
    return null;
  };
  // 等相位(渐显顺带跳过)
  const waitPhase = async (want, ms) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      skipReveal();
      if (g.phase === want) return true;
      await sleep(120);
    }
    return false;
  };
  // 章首 → 回合:跳渐显 + 点 dock「继 续」;途中可能撞进际遇/抉择/章末浮层,
  // 一律按真实玩家操作步进,直到回到 round(或提前撞上死亡拦截/结局,交外层处理)
  const introToRound = async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 25000) {
      skipReveal();
      if (g.phase === 'round' || g.pendingDeath) return true;
      if (g.phase === 'ending') return false;
      const ov = q('.overlay');
      if (ov && !ov.hidden) {
        const ob = ov.querySelector('.btn--primary');
        if (ob) { ob.click(); await sleep(150); continue; }
      }
      const tap = q('.stage__main .card--tappable') || q('.stage__foot .card--tappable');
      if (tap) { tap.click(); await sleep(200); continue; }
      const b = q('.stage__main .dock .btn--primary') || q('.stage__main .btn--primary') || q('.stage__foot .btn--primary');
      if (b) { b.click(); await sleep(200); continue; }
      await sleep(150);
    }
    return g.phase === 'round';
  };
`;

/* ---------- 流程 A:免死续命 ---------- */
const PROBE_REVIVE = `(async () => {
${COMMON}
  const log = [];
  const snap = tag => log.push({ tag, phase: g.phase, weiji: g.attrs.weiji,
    revive: g._ads ? g._ads.revive : -1, bt: g.backtracksThisChapter, coef: g.coef,
    ending: g.ending ? g.ending.id : null, pending: !!g.pendingDeath, xushi: g.xushi,
    hook: typeof g.onDeathIntercept, hookVal: (typeof g.onDeathIntercept === 'function') ? g.onDeathIntercept() : null,
    snapOk: !!g.snapshot });

  if (!(await introToRound())) return { fail: '没进到 round(phase=' + g.phase + ')', log };
  snap('进回合');

  // 危机拉满 → 蓄势触发 checkDeath → 死亡拦截 → 续命弹窗
  g.attrs.weiji = 100;
  const clicked = await clickXushi();
  if (!clicked) return { fail: '蓄势卡不可点', log };
  await sleep(400);
  snap('蓄势后');
  const t1 = await waitOverlayTitle('命', 12000);
  const ovBtns = qa('.overlay .btn').map(b => (b.textContent || '').trim());
  snap('续命弹窗');

  // 看假广告(mock ~3s)→ reviveByAd → 回章首
  const okBtn = qa('.overlay .btn--primary')[0];
  if (okBtn) okBtn.click();
  const revived = await waitPhase('intro', 9000);
  snap('续命后');

  // 续命用尽:再致死一次 → 应真死进结局(不再有弹窗)
  if (revived) await introToRound();
  g.attrs.weiji = 100;
  await clickXushi();
  const dead = await waitPhase('ending', 15000);
  snap('再致死');

  // 点位5(结算加成)已于 2026-10-26 随总分展示一起移除:
  // 结局页不应再出现「观碟添彩」入口,也不应再有评分/总分行
  await sleep(600);
  const boostGone = !qa('.overlay .btn--ghost').some(b => ((b.textContent || '').replace(/\\s+/g, '')).includes('添彩'));
  const scoreGone = !q('.overlay .score');

  return { log, t1, ovBtns, revived, dead, boostGone, scoreGone };
})()`;

/* ---------- 流程 B:追加回溯 ---------- */
const PROBE_BT = `(async () => {
${COMMON}
  const log = [];
  const snap = tag => log.push({ tag, phase: g.phase, bt: g.backtracksThisChapter,
    coef: g.coef, btAd: g._ads ? g._ads.bt[String(g.chapterIdx)] : -1,
    can: g.canBacktrack(), canAd: g.canBacktrackAd() });

  if (!(await introToRound())) return { fail: '没进到 round(phase=' + g.phase + ')', log };
  snap('进回合');

  // 第一次:普通回溯(走原确认框,不含广告)
  q('.backbtn').click(); await sleep(150);
  const firstTitle = ovTitle();
  const firstBtns = qa('.overlay .btn').map(b => (b.textContent || '').trim());
  const ok1 = q('.overlay .btn--primary'); if (ok1) ok1.click();
  await waitPhase('intro', 6000);
  snap('普通回溯后');

  // 第二次:配额已尽 → 广告追加弹窗
  q('.backbtn').click(); await sleep(150);
  const adTitle = ovTitle();
  const adBtns = qa('.overlay .btn').map(b => (b.textContent || '').trim());
  snap('追加回溯弹窗');
  const ok2 = q('.overlay .btn--primary'); if (ok2) ok2.click();
  // 假广告 ~3s;期间按钮应被禁连点
  await sleep(400);
  const duringDisabled = q('.overlay .btn--primary') ? q('.overlay .btn--primary').disabled : null;
  // 等回溯真正落定(相位本就在 intro,等的是计数 +1)
  const t0 = performance.now();
  let done = false;
  while (performance.now() - t0 < 9000) {
    skipReveal();
    if (g.backtracksThisChapter === 2) { done = true; break; }
    await sleep(120);
  }
  snap('追加回溯后');

  // 第三次:本章追加额度也用尽 → 点了不再弹
  q('.backbtn').click(); await sleep(150);
  const thirdTitle = ovTitle();
  snap('第三次点击');

  return { log, firstTitle, firstBtns, adTitle, adBtns, duringDisabled, done, thirdTitle };
})()`;

/* ---------- 流程 C:提前开卷(点位6,选剧本页借卷) ---------- */
const PROBE_UNLOCK = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  // 主菜单 → 选择页
  q('.menu__item--start').click(); await sleep(700);
  const cards = qa('.scard2');
  // 第二本(荆轲):本 profile 里李斯只解锁了 1 个结局(E8),开卷条件(3 个不同结局)不满足 → 必锁
  const target = cards[1];
  const name = (target.textContent || '').replace(/\\s+/g, '');
  target.click(); await sleep(400);
  q('.selenter').click(); await sleep(400);
  const ov = q('.select .overlay');
  const title = ov ? ((ov.querySelector('.overlay__title') || {}).textContent || '') : null;
  const yes = ov ? ov.querySelector('.btn--primary') : null;
  const yesText = yes ? (yes.textContent || '').trim() : null;
  if (yes) yes.click();
  const t0 = performance.now();
  let entered = false;
  while (performance.now() - t0 < 9000) {
    if (window.__QS__ && window.__QS__.game) { entered = true; break; }
    await sleep(150);
  }
  const scen = entered ? window.__QS__.game.d.SCENARIO.id : null;
  const borrowed = JSON.parse(localStorage.getItem('qingshi.borrow.v1') || '{}');
  return { name, title, yesText, entered, scen, borrowed };
})()`;

/* ---------- 流程 D:应急之财(点位4,接在流程 C 的荆轲局里) ---------- */
const PROBE_CAIFU = `(async () => {
${COMMON}
  const log = [];
  if (!(await introToRound())) return { fail: '没进到 round(phase=' + g.phase + ')', log };
  // 打到事件相位;一进事件立刻清零财富——见底锁与济贫入口都在选项渲染期算,
  // 必须在渐显放完(renderEventOptsInline)之前落 0。
  // 相位判断必须排在 skipReveal 之前:出牌进事件后若先跳渐显,done 回调会在
  // caifu 清 0 前触发选项渲染,济贫按钮就挂不上了。
  const t0 = performance.now();
  let inEvent = false;
  while (performance.now() - t0 < 40000) {
    if (g.phase === 'event') { g.attrs.caifu = 0; inEvent = true; break; }
    if (g.phase === 'ending') break;
    skipReveal();
    const ov = q('.overlay');
    if (ov && !ov.hidden) { const ob = ov.querySelector('.btn--primary'); if (ob) { ob.click(); await sleep(150); continue; } }
    if (g.phase === 'choice') {
      const c0 = q('.stage__main .card--tappable');
      if (c0) { c0.click(); await sleep(300); continue; }
    }
    if (g.phase === 'round') {
      const key = q('.prompt--key.is-live');
      if (key) { key.click(); await sleep(300); continue; }
      if (!playActionCard()) { await sleep(300); continue; }
      await sleep(600);
      continue;
    }
    await sleep(200);
  }
  if (!inEvent) return { fail: '没进事件(phase=' + g.phase + ')', log };
  // 等选项 dock 挂出(渐显放完才挂;期间持续跳渐显)
  const t2 = performance.now();
  while (performance.now() - t2 < 12000) {
    skipReveal();
    if (q('.stage__main .dock')) break;
    await sleep(150);
  }
  await sleep(200);
  const dbg = {
    phase: g.phase, canAd: g.caifuAdAvailable(), caifu: g.attrs.caifu,
    dockBtns: qa('.stage__main .dock .btn').map(b => (b.textContent || '').trim()),
    dockCards: qa('.stage__main .dock .card--opt').length,
    docks: qa('.dock').length,
    revealing: !!(window.__QS__.session && window.__QS__.session.isRevealing),
  };
  const adBtn = qa('.stage__main .dock .btn').find(b => ((b.textContent || '').replace(/\\s+/g, '')).includes('济贫')) || null;
  const out = { inEvent, found: !!adBtn, caifu0: g.attrs.caifu, after: null, counted: null, gone: null, dbg };
  if (adBtn) {
    adBtn.click();
    const t1 = performance.now();
    while (performance.now() - t1 < 8000 && g.attrs.caifu <= 0) await sleep(150);
    out.after = g.attrs.caifu;
    out.counted = g._ads.caifu[String(g.chapterIdx)];
    // 入账后 dock 重挂,济贫按钮应消失(本章已用)
    await sleep(300);
    out.gone = !qa('.stage__main .dock .btn').some(b => ((b.textContent || '').replace(/\\s+/g, '')).includes('济贫'));
  }
  return out;
})()`;

withPage(async ({ evaluate, load, enterGame, consoleErrors }) => {
  const a = await evaluate(PROBE_REVIVE);

  console.log('=== A 免死续命 ===');
  if (a.fail) console.log('  [fail] ' + a.fail);
  (a.log || []).forEach((s) => console.log(
    `  ${s.tag.padEnd(10)} phase=${String(s.phase).padEnd(7)} weiji=${s.weiji} revive=${s.revive} bt=${s.bt} coef=${s.coef} ending=${s.ending} pending=${s.pending} xushi=${s.xushi} hook=${s.hook} hookVal=${s.hookVal} snapOk=${s.snapOk}`));
  console.log('  弹窗标题: ' + a.t1 + ' ｜ 按钮: ' + (a.ovBtns || []).join(' / '));

  const revived = (a.log || []).find((s) => s.tag === '续命后') || {};
  const again = (a.log || []).find((s) => s.tag === '再致死') || {};
  const okA = report('点位1 免死续命', [
    ['致死触发续命弹窗(命悬一线)', typeof a.t1 === 'string' && a.t1.includes('命')],
    ['弹窗有「观碟续命 / 认命」两按钮', (a.ovBtns || []).some((t) => t.includes('续')) && (a.ovBtns || []).some((t) => t.includes('认'))],
    ['看完假广告回到章首', revived.phase === 'intro'],
    ['续命后危机回落(<100)', typeof revived.weiji === 'number' && revived.weiji < 100],
    ['续命计数 +1', revived.revive === 1],
    ['续命不计回溯次数', revived.bt === 0],
    ['续命不衰减 coef', revived.coef === 1],
    ['续命用尽后再致死 → 真死进结局', a.dead === true && !!again.ending],
  ]);
  const okA5 = report('点位5 已移除(结算加成随总分一起下线)', [
    ['结局页不再出现「观碟添彩」入口', a.boostGone === true],
    ['结局页不再展示总分/评分行', a.scoreGone === true],
  ]);

  // 流程 B 用干净的一页(localStorage 保留无妨,引擎状态必须全新)
  await load();
  await enterGame();
  const b = await evaluate(PROBE_BT);

  console.log('\n=== B 追加回溯 ===');
  if (b.fail) console.log('  [fail] ' + b.fail);
  (b.log || []).forEach((s) => console.log(
    `  ${s.tag.padEnd(12)} phase=${String(s.phase).padEnd(7)} bt=${s.bt} coef=${s.coef} btAd=${s.btAd} can=${s.can} canAd=${s.canAd}`));
  console.log('  首回确认框: ' + b.firstTitle + ' ｜ ' + (b.firstBtns || []).join(' / '));
  console.log('  追加弹窗: ' + b.adTitle + ' ｜ ' + (b.adBtns || []).join(' / '));

  const after1 = (b.log || []).find((s) => s.tag === '普通回溯后') || {};
  const afterAd = (b.log || []).find((s) => s.tag === '追加回溯后') || {};
  const okB = report('点位2 追加回溯', [
    ['首次回溯走原确认框(无广告文案)', typeof b.firstTitle === 'string' && !(b.firstBtns || []).some((t) => t.includes('观'))],
    ['首次回溯成功(计数 1)', after1.bt === 1],
    ['配额尽后弹出追加回溯弹窗', typeof b.adTitle === 'string' && (b.adBtns || []).some((t) => t.includes('观'))],
    ['观碟期间按钮禁连点', b.duringDisabled === true],
    ['看完假广告回溯成功(计数 2)', b.done === true && afterAd.bt === 2],
    ['广告追加计入 _ads.bt', afterAd.btAd === 1],
    ['本章额度尽后不再弹窗', b.thirdTitle === null],
  ]);

  // 流程 C:提前开卷(再开一页,回主菜单走选择页)
  await load();
  const cu = await evaluate(PROBE_UNLOCK);
  console.log('\n=== C 提前开卷 ===');
  console.log('  目标剧本: ' + cu.name + ' ｜ 弹窗: ' + cu.title + ' ｜ 主按钮: ' + cu.yesText);
  console.log('  入局: ' + cu.scen + ' ｜ 借卷记录: ' + JSON.stringify(cu.borrowed));
  const okC = report('点位6 提前开卷', [
    ['锁定剧本弹出「借卷一观」', typeof cu.title === 'string' && cu.title.includes('借')],
    ['主按钮是「观碟借卷」', typeof cu.yesText === 'string' && cu.yesText.includes('碟')],
    ['看完假广告放行入局', cu.entered === true && cu.scen === 'jingke'],
    ['当日借卷已记录(localStorage)', !!(cu.borrowed && cu.borrowed.jingke)],
  ]);

  // 流程 D:应急之财(接在流程 C 借来的荆轲局里)
  const d = await evaluate(PROBE_CAIFU);
  console.log('\n=== D 应急之财 ===');
  if (d.fail) console.log('  [fail] ' + d.fail);
  console.log('  事件相位: ' + d.inEvent + ' ｜ 济贫按钮: ' + d.found + ' ｜ 财富 ' + d.caifu0 + ' → ' + d.after);
  if (d.dbg) console.log('  dbg: ' + JSON.stringify(d.dbg));
  const okD = report('点位4 应急之财', [
    ['财富见底时事件选项带「观碟济贫」', d.found === true],
    ['看完假广告财富 +10', d.after === 10],
    ['本章计数落账', d.counted === 1],
    ['入账后按钮撤下(本章不再给)', d.gone === true],
  ]);

  const errs = consoleErrors();
  if (errs.length) errs.forEach((e) => console.log('  控制台错误: ' + e));
  const okE = report('控制台', [['控制台无错误', errs.length === 0]]);

  return okA && okA5 && okB && okC && okD && okE;
}, { query: '?admock=1' })
  .then((ok) => process.exit(ok ? 0 : 1))
  .catch((e) => {
    console.error('[失败]', e.message);
    process.exit(1);
  });
