'use strict';
/**
 * TapTap 分享(game/share.ts,2026-11-25 接入)的验收。
 *
 * 与 tapcloud/leaderboard 同款思路:addScriptToEvaluateOnNewDocument 注入内存版
 * mock —— showShareboard/setShareboardHidden 的调用留在 window.__SHARELOG__,
 * onShareMessage 的回调捕获到 window.__SHAREMSG__ 供测试反向触发。
 *
 * 三组场景:
 * A. 无 mock(普通浏览器):主菜单没有「分 享」,__QS_SHARE__ 在且 available=false,
 *    general() 返回 false —— 降级不砸页面
 * B. 有 mock:主菜单「分 享」拉起通用模版;onShareMessage 成功 toast;
 *    打到结局页,结局弹框有「分 享」,点它拉起结局模版且 sceneParam 可溯源
 * C. 有 mock 且 getEnterOptionsSync 带 sceneParam:启动参数被解析,
 *    主菜单 toast 提示来源(自分享而来 · 剧本名)
 */
const { withPage, report, sleep, STEP_SNIPPET } = require('./lib/harness.cjs');

const TEMPLATE_GENERAL = 'ST1795578990734Q3RF6YXNK';
const TEMPLATE_ENDING = 'ST17955789909458GZEJGASM';

/** 内存版容器 mock;sceneParam 为经分享卡片进入的启动参数(C 组用) */
function mockTap(sceneParam) {
  return `
(() => {
  const log = { shows: [], hides: [] };
  window.__SHARELOG__ = log;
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
    showShareboard(o) {
      log.shows.push({ templateId: o.templateId, sceneParam: o.sceneParam || null });
      if (o.success) o.success({});
    },
    setShareboardHidden(o) {
      log.hides.push({ hidden: o.hidden });
      if (o.success) o.success({});
    },
    onShareMessage(o) { window.__SHAREMSG__ = o; },
    offShareMessage() { window.__SHAREMSG__ = null; },
    getEnterOptionsSync() {
      return { query: ${sceneParam ? `{ sceneParam: ${JSON.stringify(sceneParam)} }` : '{}'} };
    },
  };
})();
`;
}

/** 结局驱动(与 ending.cjs 同口径):一路步进到 ending 相位 */
const DRIVE_TO_ENDING = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  ${STEP_SNIPPET}
  const g = window.__QS__.game;
  for (let i = 0; i < 6000; i++) {
    if (g.phase === 'ending') break;
    const act = advanceOnce();
    if (act === 'card') { await waitDeal(); continue; }
    if (g.phase === 'settle') { await waitSettle(); continue; }
    if (act === 'idle') await sleep(50); else await sleep(2);
  }
  if (g.phase !== 'ending') return { ok: false, phase: g.phase };
  for (let i = 0; i < 40 && !document.querySelector('.galdetail .overlay__title'); i++) await sleep(100);
  return { ok: true };
})()`;

async function runA() {
  const checks = [];
  const okAll = await withPage(async ({ evaluate, consoleErrors }) => {
    await sleep(600);
    checks.push(['诊断挂钩 __QS_SHARE__ 已暴露', await evaluate(
      `!!window.__QS_SHARE__ && typeof window.__QS_SHARE__.general === 'function'`,
    )]);
    checks.push(['容器外 available() = false', await evaluate(`window.__QS_SHARE__.available()`) === false]);
    checks.push(['容器外 general() 返回 false', await evaluate(`window.__QS_SHARE__.general()`) === false]);
    checks.push(['容器外:主菜单没有「分 享」', await evaluate(`!document.querySelector('.menu__item--share')`)]);
    const errs = consoleErrors();
    checks.push(['控制台无错误', errs.length === 0, errs.join(' / ')]);
    return true;
  }, { enter: false });
  return report('A. 普通浏览器降级', checks.map((c) => [c[2] ? `${c[0]}  << ${c[2]}` : c[0], c[1]])) && okAll;
}

async function runB() {
  const checks = [];
  const add = (name, ok, why) => checks.push([ok || !why ? name : `${name}  << ${why}`, !!ok]);
  await withPage(async ({ evaluate, consoleErrors, enterGame }) => {
    await sleep(800);
    add('主菜单有「分 享」次级项', await evaluate(`!!document.querySelector('.menu__item--share')`));
    add('容器菜单分享面板被显式打开(setShareboardHidden false)', await evaluate(
      `window.__SHARELOG__.hides.some((h) => h.hidden === false)`,
    ));
    add('分享结果监听已挂(onShareMessage)', await evaluate(`!!window.__SHAREMSG__`));

    // 主菜单分享:拉起通用模版
    await evaluate(`(() => { document.querySelector('.menu__item--share').click(); return true; })()`);
    await sleep(300);
    let log = await evaluate('window.__SHARELOG__');
    add('主菜单分享拉起一次面板', log.shows.length === 1, JSON.stringify(log.shows));
    add('用的是通用模版', log.shows.length === 1 && log.shows[0].templateId === TEMPLATE_GENERAL,
      log.shows[0] && log.shows[0].templateId);

    // 分享成功回调 → toast(模拟容器回报 channel=moment)
    await evaluate(`(() => { window.__SHAREMSG__.success({ channel: 'moment' }); return true; })()`);
    await sleep(300);
    const toastText = await evaluate(`(() => { const t = document.querySelector('.toast'); return t ? (t.textContent || '') : ''; })()`);
    add('分享成功有 toast(青史已传)', toastText.includes('青史已传'), toastText);

    // 打到结局页:结局弹框里有「分 享」,点它拉起结局模版 + sceneParam
    await enterGame();
    const driven = await evaluate(DRIVE_TO_ENDING);
    add('整局走到 ending 相位', driven.ok === true, JSON.stringify(driven));
    add('结局弹框有「分 享」按钮', await evaluate(`!!document.querySelector('.ending__share')`));
    await evaluate(`(() => { document.querySelector('.ending__share').click(); return true; })()`);
    await sleep(300);
    log = await evaluate('window.__SHARELOG__');
    add('结局分享拉起第二次面板', log.shows.length === 2, `shows=${log.shows.length}`);
    const last = log.shows[1] || {};
    add('用的是结局模版', last.templateId === TEMPLATE_ENDING, last.templateId);
    const param = await evaluate(`(() => {
      try { return JSON.parse(window.__SHARELOG__.shows[1].sceneParam || 'null'); }
      catch (e) { return null; }
    })()`);
    add('sceneParam 可解析且带剧本/结局名',
      !!param && param.scen === 'lisi' && typeof param.name === 'string' && param.name.length > 0,
      JSON.stringify(param));

    const errs = consoleErrors();
    add('控制台无错误', errs.length === 0, errs.join(' / '));
  }, { enter: false, inject: mockTap(null) });
  return report('B. 容器内:菜单分享 + 结局分享', checks);
}

async function runC() {
  const checks = [];
  const sceneParam = JSON.stringify({ v: 1, scen: 'lisi', ending: 'E1', name: '仓鼠之智', seal: '循史' });
  const okAll = await withPage(async ({ evaluate, consoleErrors }) => {
    await sleep(800);
    const param = await evaluate(`window.__QS_SHARE__.param()`);
    checks.push(['启动参数 sceneParam 已解析', !!param && param.scen === 'lisi' && param.name === '仓鼠之智']);
    const toastText = await evaluate(`(() => { const t = document.querySelector('.toast'); return t ? (t.textContent || '') : ''; })()`);
    checks.push(['主菜单 toast 提示来源(自分享而来 · 剧本名)', toastText.includes('自分享而来') && toastText.includes('李斯')]);
    const errs = consoleErrors();
    checks.push(['控制台无错误', errs.length === 0, errs.join(' / ')]);
    return true;
  }, { enter: false, inject: mockTap(sceneParam) });
  return report('C. 经分享卡片进入:sceneParam 落地', checks.map((c) => [c[2] ? `${c[0]}  << ${c[2]}` : c[0], c[1]])) && okAll;
}

(async () => {
  const a = await runA();
  const b = await runB();
  const c = await runC();
  const ok = a && b && c;
  console.log(`\n${ok ? 'ok  ' : 'FAIL'}  share 总览`);
  process.exit(ok ? 0 : 1);
})();
