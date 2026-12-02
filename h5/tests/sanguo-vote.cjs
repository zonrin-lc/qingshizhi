'use strict';
const { withPage, report } = require('./lib/harness.cjs');

/**
 * 三国心愿投票页探针(2026-12-01;同日二拍:每人最多 3 票、票型只留进度条)。
 * 覆盖:投票页挂载 / 13 预设+其他卡 / 多选上限 3 / 切换取消 / 位掩码上报去重 /
 * 新旧编码混合票型聚合 / 「其他」提名 / 切换朝代后心愿态还原 / 控制台无错误。
 */
const DRIVER = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s);
  const qa = s => [...document.querySelectorAll(s)];
  const out = {};
  const LS = 'qingshi.vote.v1';
  const MARKER = 1 << 20;

  // 清旧心愿,保证从「未投」起步
  localStorage.removeItem(LS);
  localStorage.removeItem('qingshi.vote.rank.v1');

  // 主菜单 → 选择页
  q('.menu__item--start').click();
  await sleep(800);

  // 罗盘切到三国
  const sg = qa('.dwheel__name').find(n => n.textContent.trim() === '三国');
  if (!sg) return { fatal: '罗盘上没有「三国」' };
  const sr = sg.getBoundingClientRect();
  const wheel = q('.dwheel');
  const pe = (type, rect) => wheel.dispatchEvent(new PointerEvent(type, {
    bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
    pointerId: 1, isPrimary: true,
  }));
  pe('pointerdown', sr);
  await sleep(30);
  pe('pointerup', sr);
  await sleep(900);

  out.hasVote = !!q('.selright .vote');
  if (!out.hasVote) return { fatal: '右列没有挂投票页', out };
  out.cardCount = qa('.vote .vote__card').length; // 13 预设 + 1 其他
  out.names = qa('.vote .vote__cname').map(n => n.textContent.trim());
  out.hasOtherInput = !!q('.vote .vote__oinput');
  out.note = (q('.vote .vote__note') || {}).textContent || '';
  out.noCtitle = qa('.vote .vote__ctitle').length === 0; // 剧本次级标题已摘

  const readLS = () => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } };
  const cardOf = (name) => qa('.vote .vote__card').find(c => (c.querySelector('.vote__cname') || {}).textContent === name);
  const lit = (name) => cardOf(name).classList.contains('is-pick');

  // 连点三票:诸葛亮 / 赵云 / 周瑜
  cardOf('诸葛亮').click(); await sleep(120);
  cardOf('赵云').click(); await sleep(120);
  cardOf('周瑜').click(); await sleep(120);
  out.picks1 = (readLS() || {}).picks;
  out.lit3 = [lit('诸葛亮'), lit('赵云'), lit('周瑜')];

  // 第 4 票(关羽)应被拦:提示 + 心愿集不变
  cardOf('关羽').click(); await sleep(200);
  out.capToast = (document.body.textContent || '').includes('每人限记三份心愿');
  out.picks2 = (readLS() || {}).picks;
  out.guanyuLit = lit('关羽');

  // 「其他」是非必填附加提名:满三份也能加(不占额度,2026-12-01 三拍)
  cardOf('其他').click(); await sleep(120);
  out.picksFull = (readLS() || {}).picks;
  out.otherLitFull = lit('其他');

  // 再点赵云 → 取消选中
  cardOf('赵云').click(); await sleep(120);
  out.picks3 = (readLS() || {}).picks;
  out.zyLitAfterOff = lit('赵云');

  // 输入「貂蝉」提交:已在心愿集,只记文本
  const oin = q('.vote .vote__oinput');
  oin.value = '貂蝉';
  q('.vote__obtn').click(); await sleep(200);
  const v5 = readLS() || {};
  out.picks5 = v5.picks;
  out.other5 = v5.other;
  out.otherToast = (document.body.textContent || '').includes('心愿已记');

  // 空输入提交 → 提示(先把 其他 票点掉,清空输入再提交)
  cardOf('其他').click(); await sleep(120); // 摘掉 其他
  oin.value = '';
  q('.vote__obtn').click(); await sleep(200);
  out.emptyToast = (document.body.textContent || '').includes('先写下想提名的人物');
  cardOf('其他').click(); await sleep(120); // 点回 其他
  oin.value = '貂蝉';

  // 切回秦再切回三国:心愿态应还原(三票仍亮,输入框仍是貂蝉)
  const qin = qa('.dwheel__name').find(n => n.textContent.trim() === '秦');
  const qr = qin.getBoundingClientRect();
  pe('pointerdown', qr); await sleep(30); pe('pointerup', qr); await sleep(900);
  const sg2 = qa('.dwheel__name').find(n => n.textContent.trim() === '三国');
  const sr2 = sg2.getBoundingClientRect();
  pe('pointerdown', sr2); await sleep(30); pe('pointerup', sr2); await sleep(900);
  out.backLit = [lit('诸葛亮'), lit('周瑜'), lit('其他')];
  out.otherValBack = (q('.vote .vote__oinput') || {}).value || '';

  // 心愿榜上报链路:注入假 tap 容器,验证位掩码、同值去重、改投再报
  const sent = [];
  window.tap = { getLeaderboardManager: () => ({
    submitScores: ({ scores, callback }) => { sent.push(scores[0]); callback.onSuccess(); },
  }) };
  window.__QS_RANK__.vote(MARKER | 0b101);       // 诸葛亮+赵云
  await sleep(60);
  window.__QS_RANK__.vote(MARKER | 0b101);       // 同值去重
  await sleep(60);
  window.__QS_RANK__.vote(MARKER | 0b110);       // 改成 关羽+赵云
  await sleep(60);
  out.voteSent = JSON.parse(JSON.stringify(sent)); // 深拷贝快照
  out.voteMeta = window.__QS_RANK__.voteMeta();

  // 票型展示:新旧编码混合(旧单选 1,1;新掩码 诸葛亮+关羽 / 仅其他),重进页验证聚合
  const SCORES = [1, 1, MARKER | 0b011, MARKER | (1 << 13)];
  window.tap = { getLeaderboardManager: () => ({
    submitScores: ({ callback }) => callback.onSuccess(),
    loadLeaderboardScores: ({ callback }) => callback.onSuccess({
      scores: SCORES.map(s => ({ score: s })), isTruncated: false,
    }),
  }) };
  pe('pointerdown', qr); await sleep(30); pe('pointerup', qr); await sleep(900); // 回秦
  const sg3 = qa('.dwheel__name').find(n => n.textContent.trim() === '三国');
  const sr3 = sg3.getBoundingClientRect();
  pe('pointerdown', sr3); await sleep(30); pe('pointerup', sr3);
  await sleep(1500); // 等票型拉取+渲染
  out.hasResult = !!q('.vote .vote__result');
  out.resultText = (q('.vote .vote__result') || {}).textContent || '';
  out.resultRows = qa('.vote__rrow').map(r => ({
    name: (r.querySelector('.vote__rname') || {}).textContent || '',
    bar: ((r.querySelector('.meter__fill') || {}).style || {}).transform || '',
    pick: r.classList.contains('is-pick'),
  }));

  return out;
})()`;

withPage(async ({ evaluate, consoleErrors }) => {
  const out = await evaluate(DRIVER);
  if (out.fatal) {
    console.log('[失败] ' + out.fatal + ' ' + JSON.stringify(out).slice(0, 400));
    process.exit(1);
  }
  const rows = out.resultRows || [];
  const ok = report('三国心愿投票页', [
    ['右列挂投票页 .vote', out.hasVote === true],
    ['14 张卡(13 预设 + 其他)', out.cardCount === 14, `实际 ${out.cardCount}`],
    ['候选人完整(诸葛亮/赵云/甄宓在列)', JSON.stringify(out.names || []).includes('诸葛亮') && JSON.stringify(out.names || []).includes('甄宓')],
    ['「其他」卡带输入框', out.hasOtherInput === true],
    ['规则注:每人限记三份心愿', (out.note || '').includes('每人限记三份心愿')],
    ['卡面不再展示剧本次级标题', out.noCtitle === true],
    ['连点三票全部选中并落档',
      JSON.stringify(out.picks1) === JSON.stringify(['诸葛亮', '赵云', '周瑜'])
      && (out.lit3 || []).every(Boolean), JSON.stringify(out.picks1)],
    ['第 4 票被拦(提示+集不变+卡不亮)',
      out.capToast === true && JSON.stringify(out.picks2) === JSON.stringify(['诸葛亮', '赵云', '周瑜']) && out.guanyuLit === false],
    ['满三份后「其他」仍可加(非必填不占份额)',
      JSON.stringify(out.picksFull) === JSON.stringify(['诸葛亮', '赵云', '周瑜', '其他']) && out.otherLitFull === true,
      JSON.stringify(out.picksFull)],
    ['再点已选卡 = 取消(赵云灭,「其他」保留)',
      out.zyLitAfterOff === false && JSON.stringify(out.picks3) === JSON.stringify(['诸葛亮', '周瑜', '其他']), JSON.stringify(out.picks3)],
    ['「貂蝉」提交 → 文本落档 + 提示', out.other5 === '貂蝉' && out.otherToast === true
      && JSON.stringify(out.picks5) === JSON.stringify(['诸葛亮', '周瑜', '其他'])],
    ['其他空提交 → 提示且不动', out.emptyToast === true],
    ['切走再切回:三票仍亮、输入框=貂蝉',
      (out.backLit || []).every(Boolean) && out.otherValBack === '貂蝉', JSON.stringify(out.backLit)],
    ['心愿上报:位掩码同值去重、改投再报',
      Array.isArray(out.voteSent) && out.voteSent.length === 2
      && out.voteSent[0].score === (1 << 20 | 0b101) && out.voteSent[1].score === (1 << 20 | 0b110)
      && out.voteSent[0].leaderboardId === 'wupolht26e06ev8tyz',
      JSON.stringify(out.voteSent)],
    ['心愿上报元数据=最新掩码', out.voteMeta === (1 << 20 | 0b110), `实际 ${out.voteMeta}`],
    ['票型区出现,总数=4 位玩家(新旧编码混合)', out.hasResult === true && out.resultText.includes('4 位玩家'), out.resultText.slice(0, 80)],
    ['票型只有 3 行,诸葛亮居首(75% 进度条)',
      rows.length === 3 && rows[0].name === '诸葛亮' && rows[0].bar === 'scaleX(0.75)', JSON.stringify(rows)],
    ['票型含关羽/其他(各 25%),行内无票数文本',
      JSON.stringify(rows.map(r => r.name)) === JSON.stringify(['诸葛亮', '关羽', '其他'])
      && rows[1].bar === 'scaleX(0.25)' && !out.resultText.includes('票 ·')],
    ['自己的心愿行(诸葛亮/其他)高亮',
      rows.filter(r => r.pick).map(r => r.name).join(',') === '诸葛亮,其他', JSON.stringify(rows)],
    ['控制台无错误', consoleErrors().length === 0],
  ]);
  if (!ok) {
    console.log('明细: ' + JSON.stringify(out).slice(0, 1400));
    consoleErrors().forEach((e) => console.log('  错误 ' + e));
  }
  return ok;
}, { enter: false, viewport: [1910, 873] })
  .then((ok) => process.exit(ok ? 0 : 1))
  .catch((e) => { console.error('[失败]', e.message); process.exit(1); });
