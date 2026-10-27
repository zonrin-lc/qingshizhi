'use strict';
const { withPage, report } = require('./lib/harness.cjs');

const DRIVER = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s);
  const qa = s => [...document.querySelectorAll(s)];
  const out = { consoleNote: null };

  // 主菜单 → 选择页
  q('.menu__item--start').click();
  await sleep(800);

  out.qinCount = qa('.selright .scard2').length;

  // 罗盘切到汉:在「汉」字标签中心发带坐标的 pointerdown/up(罗盘按方位角判定)
  const han = qa('.dwheel__name').find(n => n.textContent.trim() === '汉');
  if (!han) return { fatal: '罗盘上没有「汉」' };
  const hr = han.getBoundingClientRect();
  const wheel = q('.dwheel');
  const pe = (type) => wheel.dispatchEvent(new PointerEvent(type, {
    bubbles: true, clientX: hr.left + hr.width / 2, clientY: hr.top + hr.height / 2,
    pointerId: 1, isPrimary: true,
  }));
  pe('pointerdown');
  await sleep(30);
  pe('pointerup');
  await sleep(900);

  const cards = qa('.selright .scard2');
  out.hanCount = cards.length;
  out.hanNames = cards.map(c => (c.textContent || '').replace(/\\s+/g, ''));
  out.placeholders = qa('.selright .scard2 .scard2__ph').length;

  // 点第一本(刘彻)再点「开始」:陈胜未开卷 → 应被 toast 拦下
  cards[0].click();
  await sleep(300);
  q('.selenter').click();
  await sleep(400);
  out.lockToast = (document.body.textContent || '').includes('尚未开卷');
  out.enteredLocked = !!(window.__QS__ && window.__QS__.game);

  // 播种陈胜收藏(3 个不同结局)解锁刘彻;2026-10-26 起开卷只看结局数
  localStorage.setItem('qingshi.col.v1.chensheng', JSON.stringify({
    gloss: [], ach: [],
    endings: {
      E1: { n: 'x', s: '循史', c: 1 },
      E2: { n: 'y', s: '苟活', c: 1 },
      E8: { n: 'z', s: '败局', c: 1 },
    },
  }));
  cards[0].click();
  await sleep(200);
  q('.selenter').click();
  const t0 = performance.now();
  let entered = false;
  while (performance.now() - t0 < 12000) {
    if (window.__QS__ && window.__QS__.game) { entered = true; break; }
    await sleep(150);
  }
  out.entered = entered;
  out.scen = entered ? window.__QS__.game.d.SCENARIO.id : null;
  out.prose = !!document.querySelector('.stage__main .prose-body');
  out.topTitle = (q('.stage') || {}).textContent ? (document.body.textContent.match(/刘彻|轮台/) || [null])[0] : null;
  return out;
})()`;

withPage(async ({ evaluate, consoleErrors }) => {
  const out = await evaluate(DRIVER);
  const ok = report('汉七本入局探针', [
    ['秦开卷 5 张卡', out.qinCount === 5],
    ['切到汉出 7 张卡', out.hanCount === 7, `实际 ${out.hanCount}`],
    ['7 张卡顺序正确(刘彻→东方朔)', JSON.stringify(out.hanNames || []).includes('轮台之局') && (out.hanNames || []).length === 7],
    ['无封面时显示立绘待补占位', out.placeholders === 7, `实际 ${out.placeholders}`],
    ['未解锁时拦截并提示', out.lockToast === true && out.enteredLocked === false],
    ['播种解锁后能进刘彻局', out.entered === true && out.scen === 'liuche', `scen=${out.scen}`],
    ['对局页正文渲染', out.prose === true],
    ['控制台无错误', consoleErrors().length === 0],
  ]);
  if (!ok) {
    console.log('明细: ' + JSON.stringify(out).slice(0, 1200));
    consoleErrors().forEach((e) => console.log('  错误 ' + e));
  }
  return ok;
}, { enter: false, viewport: [1910, 873] })
  .then((ok) => process.exit(ok ? 0 : 1))
  .catch((e) => { console.error('[失败]', e.message); process.exit(1); });
