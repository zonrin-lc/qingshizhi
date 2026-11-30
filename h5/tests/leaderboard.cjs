'use strict';
/**
 * TapTap 排行榜(game/leaderboard.ts,2026-11-24 接入)的验收。
 *
 * 真容器(全局 tap 对象)只在 TapTap 客户端里存在,与 tapcloud.cjs 同款思路:
 * Page.addScriptToEvaluateOnNewDocument 在页面脚本前注入内存版 mock,
 * submitScores / openLeaderboard 的调用留在 window.__RANKLOG__ 供断言。
 * 频控不等真 20s:注入脚本把 __QS_RANK_DEBOUNCE_MS__ / __QS_RANK_MIN_INTERVAL__
 * 都压到 50ms(leaderboard.ts 的测试挂钩)。
 *
 * 预置图鉴:lisi(gloss 2 + ach 1 + endings 1)+ jingke(ach 2)= 6 分。
 *
 * 两组场景:
 * A. 无 mock(普通浏览器):__QS_RANK__ 在、score 可算,主菜单没有「榜 单」入口
 *    —— 降级不砸页面
 * B. 有 mock:启动补报一次(6 分)→ 无重复上报 → 图鉴变动后再报一次(7 分)→
 *    open() 开榜页 → 主菜单有「榜 单」入口(2026-11-28 由图鉴页迁入),点按钮再开一次榜
 */
const { withPage, report, sleep } = require('./lib/harness.cjs');

const LEADERBOARD_ID = 'rrhq8gbav0t40ee4a8';

/** 预置收藏:lisi 4 分 + jingke 2 分 = 6 */
const SEED_LISI = JSON.stringify({ v: 1, gloss: ['g1', 'g2'], ach: ['a1'], endings: { E1: { n: '仓鼠', s: '循史', c: 2 } } });
const SEED_JINGKE = JSON.stringify({ v: 1, gloss: [], ach: ['a1', 'a2'], endings: {} });

/** 内存版容器 mock:排行榜记录调用,云存档给个空表让启动对账空转 */
function mockTap(localStore) {
  return `
window.__QS_RANK_DEBOUNCE_MS__ = 50;
window.__QS_RANK_MIN_INTERVAL__ = 50;
(() => {
  ${localStore ? Object.entries(localStore).map(([k, v]) =>
    `try { localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}); } catch (e) {}`).join('\n  ') : ''}
  const log = { submits: [], opens: [] };
  window.__RANKLOG__ = log;
  window.tap = {
    env: { USER_DATA_PATH: 'tapfile://usr' },
    login(o) { if (o && o.success) o.success({ code: 'mock-code' }); },
    checkSession(o) { if (o && o.success) o.success({}); },
    getFileSystemManager() {
      return {
        writeFile(o) { o.success({}); },
        readFile(o) { o.fail({ errMsg: 'file not exists' }); },
      };
    },
    getCloudSaveManager() {
      return {
        getArchiveList(o) { o.success({ saves: [] }); },
      };
    },
    getLeaderboardManager() {
      return {
        submitScores(o) {
          log.submits.push({
            scores: (o.scores || []).map((s) => ({ leaderboardId: s.leaderboardId, score: s.score })),
            at: Date.now(),
          });
          if (o.callback && o.callback.onSuccess) o.callback.onSuccess({});
        },
        openLeaderboard(o) {
          log.opens.push({ leaderboardId: o.leaderboardId, collection: o.collection });
          if (o.callback && o.callback.onSuccess) o.callback.onSuccess();
        },
      };
    },
  };
})();
`;
}

/** 主菜单点「图 鉴」(没有专用类名,按文字找) */
const OPEN_GALLERY = `(() => {
  const b = [...document.querySelectorAll('.menu__item')]
    .find((x) => /图\\s*鉴/.test(x.textContent || ''));
  if (b) b.click();
  return !!b;
})()`;

async function runA() {
  const checks = [];
  const okAll = await withPage(async ({ evaluate, consoleErrors }) => {
    await sleep(600);
    checks.push(['诊断挂钩 __QS_RANK__ 已暴露', await evaluate(
      `!!window.__QS_RANK__ && typeof window.__QS_RANK__.score === 'function'`,
    )]);
    checks.push(['无数据时分数为 0', await evaluate(`window.__QS_RANK__.score()`) === 0]);
    checks.push(['容器外 report() 不炸', await evaluate(`(() => {
      try { window.__QS_RANK__.report(); return true; } catch (e) { return false; }
    })()`)]);
    checks.push(['容器外:主菜单没有「榜 单」入口', await evaluate(`!document.querySelector('.menu__item--rank')`)]);

    checks.push(['图鉴页能打开', await evaluate(OPEN_GALLERY)]);
    let inGallery = false;
    for (let i = 0; i < 40 && !inGallery; i += 1) {
      inGallery = await evaluate(`!!document.querySelector('.gallery')`);
      if (!inGallery) await sleep(100);
    }
    checks.push(['图鉴页已渲染', inGallery]);
    await sleep(300);
    checks.push(['容器外:图鉴页没有收集榜入口行(已迁主菜单)', await evaluate(`!document.querySelector('.galrank')`)]);

    const errs = consoleErrors();
    checks.push(['控制台无错误', errs.length === 0, errs.join(' / ')]);
    return true;
  }, { enter: false });
  return report('A. 普通浏览器降级', checks.map((c) => [c[2] ? `${c[0]}  << ${c[2]}` : c[0], c[1]])) && okAll;
}

async function runB() {
  const checks = [];
  const add = (name, ok, why) => checks.push([ok || !why ? name : `${name}  << ${why}`, !!ok]);
  await withPage(async ({ evaluate, consoleErrors }) => {
    await sleep(800);
    // 启动补报:预置图鉴 6 分 > meta 0,debounce 50ms 后应报一次
    let log = await evaluate('window.__RANKLOG__');
    for (let i = 0; i < 100 && log.submits.length < 1; i += 1) {
      await sleep(100);
      log = await evaluate('window.__RANKLOG__');
    }
    add('启动补报一次', log.submits.length === 1, JSON.stringify(log.submits));
    const s0 = log.submits[0] && log.submits[0].scores[0];
    add('上报分数 = 6(预置图鉴合计)', !!s0 && s0.score === 6, JSON.stringify(s0));
    add('榜单 ID 正确', !!s0 && s0.leaderboardId === LEADERBOARD_ID, JSON.stringify(s0));
    add('分数口径接口返回 6', await evaluate(`window.__QS_RANK__.score()`) === 6);
    add('meta 已记录已报分数 6', await evaluate(`window.__QS_RANK__.meta().score`) === 6);

    // 等一拍:分数没涨不该再报(无重复上报)
    await sleep(400);
    log = await evaluate('window.__RANKLOG__');
    add('分数没涨不重复上报', log.submits.length === 1, `submits=${log.submits.length}`);

    // 图鉴变动:lisi 多一个成就(6 → 7),手动触发 report(等价收藏写回的广播)
    await evaluate(`(() => {
      const c = JSON.parse(localStorage.getItem('qingshi.col.v1.lisi'));
      c.ach.push('a2');
      localStorage.setItem('qingshi.col.v1.lisi', JSON.stringify(c));
      window.__QS_RANK__.report();
      return true;
    })()`);
    for (let i = 0; i < 100 && log.submits.length < 2; i += 1) {
      await sleep(100);
      log = await evaluate('window.__RANKLOG__');
    }
    add('图鉴变动后再报一次', log.submits.length === 2, `submits=${log.submits.length}`);
    const s1 = log.submits[1] && log.submits[1].scores[0];
    add('第二次上报分数 = 7', !!s1 && s1.score === 7, JSON.stringify(s1));

    // 开榜页:API 路径
    const opened = await evaluate(`window.__QS_RANK__.open()`);
    log = await evaluate('window.__RANKLOG__');
    add('open() 成功', opened === true);
    add('openLeaderboard 收到一次调用(collection=public)',
      log.opens.length === 1 && log.opens[0].leaderboardId === LEADERBOARD_ID && log.opens[0].collection === 'public',
      JSON.stringify(log.opens));

    // 主菜单「榜 单」入口(2026-11-28 由图鉴页迁入,跟在「图 鉴」后):点按钮再开一次榜
    let hasBtn = false;
    for (let i = 0; i < 40 && !hasBtn; i += 1) {
      hasBtn = await evaluate(`!!document.querySelector('.menu__item--rank')`);
      if (!hasBtn) await sleep(100);
    }
    add('主菜单有「榜 单」入口', hasBtn);
    const rankText = await evaluate(`(document.querySelector('.menu__item--rank') || {}).textContent || ''`);
    add('入口文案为「榜 单」', /榜\s*单/.test(rankText), rankText);
    await evaluate(`(() => { document.querySelector('.menu__item--rank').click(); return true; })()`);
    await sleep(400);
    log = await evaluate('window.__RANKLOG__');
    add('点入口按钮再开一次榜', log.opens.length === 2, `opens=${log.opens.length}`);
    add('打开失败后按钮恢复可点(成功路径同理)', await evaluate(
      `document.querySelector('.menu__item--rank').disabled === false`,
    ));

    const errs = consoleErrors();
    add('控制台无错误', errs.length === 0, errs.join(' / '));
  }, {
    enter: false,
    inject: mockTap({
      'qingshi.col.v1.lisi': SEED_LISI,
      'qingshi.col.v1.jingke': SEED_JINGKE,
    }),
  });
  return report('B. 容器内:上报 + 开榜 + 图鉴入口', checks);
}

(async () => {
  const a = await runA();
  const b = await runB();
  const ok = a && b;
  console.log(`\n${ok ? 'ok  ' : 'FAIL'}  leaderboard 总览`);
  process.exit(ok ? 0 : 1);
})();
