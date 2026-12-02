/**
 * 配音回归(分章异步加载口径,2026-11-30 二次改版)。
 *
 * 加载策略(见 game/voice.ts 头注释):
 *   c0(初始章)由 vite 打进 H5 包 —— 入局即播,不等网络;
 *   其余章 + _shared(抉择/结局/危机/修正)放 CDN(api.silu.ink),
 *   入局后后台静默逐包补齐;没下到的切片自然跳过不念。
 *
 * 所以盯点:
 *   构建产物:dist 无散装配音但有 12 个 c0 包;index.json 分章结构覆盖全部剧本;
 *     pack 头可解析 / 偏移不越界 / 切片数与 index 一致;命名覆盖:
 *     c0 含 intro + 主线事件,_shared 含 choice/ending/crisis/corr,章内含 cj-*;
 *     不含主线选项结算(N-N_oN)与旧逐段切片(_sN)
 *   运行时:c0 从本地包加载(200),首句 blob: 在播;index.json 只拉一次;
 *     CDN 分章包后台到来且每个 URL 只下一次;隐藏暂停、回前台续播;退出掐断。
 */
const fs = require('fs');
const path = require('path');
const { withPage, report, sleep, STEP_SNIPPET } = require('./lib/harness.cjs');

const AUD = path.join(__dirname, '..', 'dist', 'assets');
const PACK_DIR = path.join(__dirname, '..', 'release', 'voice-packs');
const SCEN_KEYS = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'scenario-meta.json'), 'utf8'),
).map((m) => m.key);

// dist 里剩下的散装音频只有两类:BGM(<key>-inst/-vocal/idle)与音效(与 sfx.ts 的 SfxName 同步)
const BGM_SRC = `(?:idle|(?:${SCEN_KEYS.join('|')})-(?:inst|vocal))-[A-Za-z0-9_-]{8}\\.(?:webm|m4a)$`;
const BGM_RE = new RegExp(`^${BGM_SRC}`);
const SFX_NAMES = new Set([
  'click', 'card', 'enter', 'back', 'dialog', 'seal', 'coin', 'gain', 'down',
  'dice-roll', 'dice-land', 'chapter', 'ending', 'fail',
]);
const SFX_RE = new RegExp(`^(?:${[...SFX_NAMES].join('|')})-[A-Za-z0-9_-]{8}\\.(?:webm|m4a)$`);

const checks = [];
const check = (name, ok, why) => checks.push([ok || !why ? name : `${name}  << ${why}`, !!ok]);

// ---------- 构建产物 ----------
const files = fs.existsSync(AUD) ? fs.readdirSync(AUD).filter((f) => /\.(webm|m4a)$/.test(f)) : [];
const isBgm = (f) => BGM_RE.test(f);
const isSfx = (f) => SFX_RE.test(f);
const stray = files.filter((f) => !isBgm(f) && !isSfx(f));

check('dist 无散装配音切片(配音只以 c0 包形式进包)', stray.length === 0, stray.slice(0, 3).join(','));
check('BGM 产物存在且不少于 11 首', files.filter(isBgm).length >= 11,
  `${files.filter(isBgm).length} 个`);
check('散装音频只出 webm 单格式(无 m4a)', files.every((f) => f.endsWith('.webm')),
  files.filter((f) => !f.endsWith('.webm')).slice(0, 3).join(','));

// 12 个 c0 包已进 dist(初始章进包 = 入局即播的关键)
const distPacks = fs.existsSync(AUD) ? fs.readdirSync(AUD).filter((f) => f.endsWith('.pack')) : [];
const c0InDist = SCEN_KEYS.filter((k) => distPacks.some((f) => f.startsWith(`${k}.c0.`)));
check('12 本剧本的 c0 包全部进 dist', c0InDist.length === SCEN_KEYS.length,
  `进了 ${c0InDist.length} 本:${SCEN_KEYS.filter((k) => !c0InDist.includes(k)).join(',')}`);

// pack 产物:index.json 分章结构 + 文件齐全
const idxPath = path.join(PACK_DIR, 'index.json');
check('voice-packs/index.json 存在', fs.existsSync(idxPath));
const idx = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : {};
check('index.json 覆盖全部剧本且每本都有 c0 + _shared',
  SCEN_KEYS.every((k) => idx[k] && idx[k].c0 && idx[k]._shared
    && Object.values(idx[k]).every((v) => v.file && v.size > 0 && v.clips > 0)),
  `index 有 ${Object.keys(idx).length} 本,meta 有 ${SCEN_KEYS.length} 本`);
const missing = [];
for (const k of SCEN_KEYS) {
  for (const [d, v] of Object.entries(idx[k] || {})) {
    const f = path.join(PACK_DIR, v.file);
    if (!fs.existsSync(f) || fs.statSync(f).size !== v.size) missing.push(`${k}/${d}`);
  }
}
check('全部 pack 文件齐全且大小与 index 一致', missing.length === 0, missing.join(','));

// pack 结构(以李斯为样例):[4B 头长][JSON 头][字节拼接],与 game/voice.ts parseInto 同口径
function readPack(file) {
  const buf = fs.readFileSync(path.join(PACK_DIR, file));
  const hlen = buf.readUInt32LE(0);
  const header = JSON.parse(buf.subarray(4, 4 + hlen).toString('utf8'));
  return { clips: header.clips, base: 4 + hlen, size: buf.length };
}
const lisiC0 = readPack(idx.lisi.c0.file);
const lisiShared = readPack(idx.lisi._shared.file);
const c0Keys = Object.keys(lisiC0.clips).map((k) => k.split('/').pop());
const sharedKeys = Object.keys(lisiShared.clips).map((k) => k.split('/').pop());
// 章内(非 c0/非 _shared)所有切片的键,用来验章末事件 cj-* 等
const chapterKeys = Object.entries(idx.lisi)
  .filter(([d]) => d !== 'c0' && d !== '_shared')
  .flatMap(([, v]) => Object.keys(readPack(v.file).clips).map((k) => k.split('/').pop()));

check('李斯 c0/_shared 头可解析且切片数与 index 一致',
  Object.keys(lisiC0.clips).length === idx.lisi.c0.clips
    && Object.keys(lisiShared.clips).length === idx.lisi._shared.clips,
  `c0 ${Object.keys(lisiC0.clips).length}/${idx.lisi.c0.clips},shared ${Object.keys(lisiShared.clips).length}/${idx.lisi._shared.clips}`);
const oob = [lisiC0, lisiShared].flatMap((p) =>
  Object.entries(p.clips)
    .filter(([, [off, len]]) => off < 0 || len <= 0 || p.base + off + len > p.size)
    .map(([k]) => k));
check('全部切片偏移在 pack 范围内', oob.length === 0, oob.slice(0, 3).join(','));
check('c0 含章首 intro', c0Keys.includes('intro'));
check('c0 含主线事件(N-N)', c0Keys.some((n) => /^\d+-\d+$/.test(n)));
check('章内含章末事件(cj-*)', chapterKeys.some((n) => /^cj-/.test(n)));
check('_shared 含抉择卡(choice_*-ACT-*)', sharedKeys.some((n) => /^choice_(?:[A-Z]+-)?ACT-\d+$/.test(n)));
check('_shared 含抉择卡结算(choice_*_oN)', sharedKeys.some((n) => /^choice_(?:[A-Z]+-)?ACT-\d+_o\d+$/.test(n)));
check('_shared 含结局(ending_E*)', sharedKeys.some((n) => /^ending_E\d+$/.test(n)));
check('_shared 含结局变体(ending_E*_*)', sharedKeys.some((n) => /^ending_E\d+_[a-z]+$/.test(n)));
check('_shared 含危机(crisis_C-*)', sharedKeys.some((n) => /^crisis_C-[A-Za-z0-9]+$/.test(n)));
check('_shared 含危机结算(crisis_*_oN)', sharedKeys.some((n) => /^crisis_C-[A-Za-z0-9]+_o\d+$/.test(n)));
check('_shared 含历史修正(corr_N)', sharedKeys.some((n) => /^corr_\d+$/.test(n)));
check('不含主线选项结算(N-N_oN)', ![...c0Keys, ...chapterKeys].some((n) => /^\d+-\d+_o\d+$/.test(n)));
check('不含旧的逐段切片(_sN)', ![...c0Keys, ...chapterKeys, ...sharedKeys].some((n) => /_s\d+$/.test(n)));

// ---------- 运行时 ----------
withPage(async ({ evaluate, cdp, url, netLog, netReset, netTimeline, enterGame, consoleErrors }) => {
  const rows = [];
  const add = (name, ok, why) => rows.push([ok || !why ? name : `${name}  << ${why}`, !!ok]);
  const CDN_RE = /api\.silu\.ink\/qingshizhi\/voice\//;
  // 配音全是 blob: objectURL(pack 解析产物),这就是页端「是配音」的判据
  const IS_VOICE_FN = `(a => (a.getAttribute('src') || '').startsWith('blob:'))`;

  // 不给 __QS__ 加「跳章」后门 —— 那样测的是后门而不是真实链路。
  // c0 只有 4 个事件,按真实流程点过去就行。
  const advance = async (wantCh, max = 300) => {
    for (let i = 0; i < max; i += 1) {
      const ch = await evaluate('window.__QS__.game.chapter()?.id || ""');
      if (ch === wantCh) return true;
      // 行动卡结算动画序列(2026-10-17 拍板)自动推进但真实耗时,点完要等发牌落定;
      // 随机事件落定无「继 续」也要等自动推进(否则 idle 空转烧步数)
      await evaluate(`(async () => { ${STEP_SNIPPET} const r = advanceOnce(); if (r === 'card') await waitDeal(); else await waitSettle(); })()`);
      await sleep(70);
    }
    return false;
  };

  await enterGame();
  await sleep(1200);

  // c0 走本地包(入局即播的根源);CDN 分章包在后台陆续到来
  const localC0 = netLog().filter((r) => /\/assets\/lisi\.c0\.[A-Za-z0-9_-]{8,}-[A-Za-z0-9_-]{8}\.pack$/.test(r.url));
  add('c0 从本地包加载(200)', localC0.length === 1 && localC0[0].status === 200,
    localC0.map((r) => `${r.url.split('/').pop()}:${r.status}`).join(',') || '(无 c0 请求)');
  const idxReqs = netLog().filter((r) => CDN_RE.test(r.url) && /index\.json$/.test(r.url));
  add('入局拉了 index.json(200,只拉一次)',
    idxReqs.length === 1 && idxReqs[0].status === 200,
    idxReqs.map((r) => r.status).join(',') || '(无)');

  // 后台下载是异步的:等 CDN 分章包出现(带宽小,给足窗口)
  let cdnPacks = [];
  for (let i = 0; i < 60; i += 1) {
    cdnPacks = netTimeline().filter((r) => CDN_RE.test(r.url) && /\.pack$/.test(r.url));
    if (cdnPacks.length >= 1) break;
    await sleep(1000);
  }
  add('后台开始补 CDN 分章包', cdnPacks.length >= 1, '60 秒内一个都没来');
  const urls = cdnPacks.map((r) => r.url);
  add('每个 CDN 包只下一次', new Set(urls).size === urls.length,
    `${urls.length} 次请求,${new Set(urls).size} 个不同 URL`);
  add('CDN 包请求 200 且未失败', cdnPacks.every((r) => (r.status === 200 || r.status === 0) && !r.failed),
    cdnPacks.filter((r) => r.failed || (r.status !== 0 && r.status !== 200)).map((r) => `${r.url.split('/').pop()}:${r.status}`).join(','));

  // c0 入局即念章首:等一句真的在播(句间有空档)
  let playing = false;
  for (let i = 0; i < 30; i += 1) {
    playing = await evaluate(`[...document.querySelectorAll('audio')]
      .some(a => (${IS_VOICE_FN})(a) && !a.paused)`);
    if (playing) break;
    await sleep(200);
  }
  add('c0 入局即有配音在播(blob:)', playing, '等了 6 秒还没有一句在播');

  // 走到 c1,确认配音跨章持续可用(元素还在)
  const reached = await advance('c1');
  add('能走到 c1(真实链路)', reached, '点了几百下还在 c0');
  await sleep(800);
  const stillVoice = await evaluate(`[...document.querySelectorAll('audio')].some(${IS_VOICE_FN})`);
  add('c1 配音元素仍在', stillVoice);

  const state = await evaluate(`(() => {
    const as = [...document.querySelectorAll('audio')];
    // BGM 是本地 /assets/<key>-inst|-vocal 双轨轮播;配音是 blob:
    const bg = as.find(a => /-(inst|vocal)-[A-Za-z0-9_-]{8}\\.(webm|m4a)$/.test(a.getAttribute('src') || ''));
    return { n: as.length, hasBgm: !!bg, vol: bg ? bg.volume : null };
  })()`);
  add('audio 元素已挂载', state.n >= 1, `${state.n} 个`);
  add('BGM 存在且音量正常', state.hasBgm && state.vol > 0.05, `vol=${state.vol}`);

  // 页面不可见:当前句暂停、队列挂起;回前台续播(与 BGM 同策略,见 audio.cjs)。
  const t2 = await cdp.send('Target.createTarget', { url: 'about:blank' });
  await cdp.send('Target.activateTarget', { targetId: t2.targetId });
  await sleep(500);
  const hidV = await evaluate(`(() => {
    const v = [...document.querySelectorAll('audio')].find(${IS_VOICE_FN});
    return { vis: document.visibilityState, paused: v ? v.paused : null };
  })()`);
  add('页面进后台 → 配音暂停', hidV.vis === 'hidden' && hidV.paused === true, JSON.stringify(hidV));
  const { targetInfos } = await cdp.send('Target.getTargets');
  const mine = targetInfos.find((t) => (t.url || '').startsWith(url));
  if (mine) await cdp.send('Target.activateTarget', { targetId: mine.targetId });
  await cdp.send('Target.closeTarget', { targetId: t2.targetId }).catch(() => {});
  await sleep(600);
  const backV = await evaluate(`(() => {
    const v = [...document.querySelectorAll('audio')].find(${IS_VOICE_FN});
    return { vis: document.visibilityState, paused: v ? v.paused : null };
  })()`);
  // 续播可能跨过句间空档:回前台后要么这句继续播,要么下一句已顶上
  add('回前台 → 配音续播', backV.vis === 'visible' && backV.paused === false, JSON.stringify(backV));

  // 换相位要掐断(后台补齐仍在跑是设计:不浪费已下载的字节,换剧本才 abort)
  await evaluate('window.__QS__.goSelect()');
  await sleep(700);
  const paused = await evaluate(`[...document.querySelectorAll('audio')]
    .filter(${IS_VOICE_FN})
    .every(a => a.paused || !a.getAttribute('src'))`);
  add('退出后语音已掐断', paused);

  const rt = report('运行时行为', rows);
  const errs = consoleErrors();
  const ct = report('控制台干净', [['无错误', errs.length === 0, errs.join(' / ')]]);
  return rt && ct;
}, { enter: false })
  .then((ok) => process.exit(ok && report('构建产物', checks) ? 0 : 1))
  .catch((e) => {
    console.error('[失败]', e.message);
    process.exit(1);
  });
