/* 五流独立与重放（GDD 09-验证协议 §7 · 验证项 7）
 *
 * 规范原文（三处硬承诺）：
 *   docs/gdd/00-总纲.md:43  「任一流推进不改其余四流序列」
 *   docs/gdd/09-验证协议.md:89  「同种子同操作→逐字节同;改骰子流不影响抽卡序列」
 *   docs/gdd/08-技术架构.md:48  「五条流各自发生器,禁止共享一个全局序列」
 *
 * 本套件把这些「可证伪」承诺落成可执行的断言。v2.2.5 之前这里**没有任何测试**，
 * 而实现恰好违反第一条：派生流在首次使用时从主 rng（= card 流）取种子，于是
 * 「先掷一次骰」会挪走主流一格、把后续发牌整体后移 —— 换骰=换牌，反事实归因失效。
 *
 * 运行：node test-streams.js
 */
const D = require('./game-data.js');
const E = require('./engine.js');

const fails = [];
function check(name, ok, detail) {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok || !detail ? '' : '  << ' + detail}`);
  if (!ok) fails.push(name);
}

/* 与 engine.js 同款的 mulberry32（引擎未导出 makeStateRng，此处复刻以保证行为逐位一致） */
function mulberry32(seed) {
  let a = seed | 0;
  const f = function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  f._getState = () => a | 0;
  f._setState = (s) => { a = s | 0; };
  return f;
}

const ILL_NEVER = () => 0.99;
const fmt = o => o.type === 'key' ? 'KEY:' + o.eventId
  : 'ACT:' + (o.action ? o.action.id : '?') + (o.locked ? '(锁)' : '') + (o.risky ? '(险)' : '');
const dealOf = g => g.getOffer().map(fmt).join(' | ');

/* ---------- §1 改骰子流不影响抽卡序列（09 章 §7 字面承诺） ---------- */
console.log('\n=== §1 改骰子流推进不改抽卡序列 ===');
{
  // 同一种子；唯一变量 = 是否先推进一次骰子流/修正流（不注入，走真实派生路径）
  const deal = (preseed) => {
    const g = new E.Game(D, 'normal', mulberry32(20261026), { ill: ILL_NEVER });
    g.randomOn = false;
    if (preseed) preseed(g);   // 唯一变量：先推进某条派生流
    g.start(); g.beginEvents();
    return { ids: dealOf(g), main: g.rng._getState() };
  };
  const base = deal(null);
  const afterRisk = deal(g => { for (let i = 0; i < 5; i++) g._stream('risk')(); });   // 推进骰子流 5 次
  const afterCorr = deal(g => { for (let i = 0; i < 5; i++) g._stream('corr')(); });   // 推进修正流 5 次
  const afterIll  = deal(g => { for (let i = 0; i < 5; i++) g._stream('ill')(); });    // 推进疾病流 5 次

  check('掷骰流推进 5 次 → 发牌序列不变', afterRisk.ids === base.ids, `基线 ${base.ids} ≠ 推骰后 ${afterRisk.ids}`);
  check('掷骰流推进不消耗主流（发牌源未被挪动）', afterRisk.main === base.main, `主流末态 ${base.main} → ${afterRisk.main}`);
  check('修正流推进 5 次 → 发牌序列不变', afterCorr.ids === base.ids, `基线 ${base.ids} ≠ 推修正后 ${afterCorr.ids}`);
  check('疾病流推进 5 次 → 发牌序列不变', afterIll.ids === base.ids, `基线 ${base.ids} ≠ 推疾病后 ${afterIll.ids}`);
}

/* ---------- §2 流与流之间互不牵扯（推进 A 不改变 B 的序列） ---------- */
console.log('\n=== §2 流与流互不牵扯 ===');
{
  // 取「未推进」与「先推进 risk 若干次」两种情形下 corr 流的前 6 个取值
  const corrSeq = (preseed) => {
    const g = new E.Game(D, 'normal', mulberry32(777), { ill: ILL_NEVER });
    if (preseed) preseed(g);
    const out = [];
    for (let i = 0; i < 6; i++) out.push(g._stream('corr')().toFixed(6));
    return out.join(',');
  };
  const a = corrSeq(null);
  const b = corrSeq(g => { for (let i = 0; i < 4; i++) g._stream('risk')(); });
  const c = corrSeq(g => { for (let i = 0; i < 4; i++) g._stream('event')(); });
  check('推进骰子流 → 修正流序列不变', a === b, `${a} ≠ ${b}`);
  check('推进事件流 → 修正流序列不变', a === c, `${a} ≠ ${c}`);

  // 反向：推进派生流不得挪动主 rng（card 流）
  const g1 = new E.Game(D, 'normal', mulberry32(888), { ill: ILL_NEVER });
  const m0 = g1.rng._getState();
  for (let i = 0; i < 3; i++) { g1._stream('risk')(); g1._stream('corr')(); g1._stream('event')(); g1._stream('ill')(); }
  check('推进全部派生流 → 主流（发牌）状态不变', g1.rng._getState() === m0, `${m0} → ${g1.rng._getState()}`);
}

/* ---------- §3 真实对局反事实：打险招卡 vs 打安全卡，下一回合发牌必须相同 ---------- */
console.log('\n=== §3 真实对局反事实（08 章 §8.4-1 承诺） ===');
{
  // 第二章含「才学软门槛」卡（ACT-22 caixue:48）：压低才学使它成为险招（掷骰）
  const play = (seed, playRisky) => {
    const g = new E.Game(D, 'normal', mulberry32(seed), { ill: ILL_NEVER });
    g.randomOn = false;
    g.start();
    g.enterChapter(2);
    g.attrs.caixue = 0;          // 须在发牌前设置：软门槛判定在发牌时做
    g.beginEvents();
    const offer = g.getOffer();
    const ri = offer.findIndex(x => x.type === 'action' && x.risky && !x.locked);
    let idx;
    if (playRisky) { if (ri < 0) return null; idx = ri; }
    else {
      idx = offer.findIndex(x => x.type === 'action' && !x.locked && !x.risky && !x.choice);
      if (idx < 0) return null;
    }
    const picked = fmt(offer[idx]);
    g.playCard(idx);             // 险招卡在此真的掷骰（risk 流推进）
    if (g.phase === 'event') {
      const opts = g.getOptions();
      let oi = opts.findIndex(o => o && !o.risky && o.ok !== false);
      if (oi < 0) oi = opts.findIndex(o => o && o.ok !== false);
      if (oi >= 0) g.choose(oi);
    }
    if (g.phase === 'round') { g.beginEvents(); return { picked, next: dealOf(g) }; }
    return null;
  };
  // 找一个同时含险招卡与安全卡的第二章牌面
  let found = null;
  for (let s = 1; s <= 500 && !found; s++) {
    const a = play(s, false), b = play(s, true);
    if (a && b && a.picked !== b.picked) found = { seed: s, a, b };
  }
  if (!found) {
    check('找到可对照的第二章牌面（险招 + 安全各一）', false, '扫描 500 个种子未命中，用例失效需维护');
  } else {
    console.log(`  种子 ${found.seed}：A=${found.a.picked}  B=${found.b.picked}`);
    check('打险招卡（掷骰）不改下一回合发牌', found.a.next === found.b.next,
      `A → ${found.a.next}\n      B → ${found.b.next}`);
  }
}

/* ---------- §4 同种子同操作 → 逐字节同（重放，09 章 §7 第一句） ---------- */
console.log('\n=== §4 同种子同操作重放一致 ===');
{
  const replay = (n) => {
    const g = new E.Game(D, 'normal', mulberry32(20261026), { ill: ILL_NEVER });
    g.randomOn = false;
    g.start(); g.beginEvents();
    const out = [];
    for (let i = 0; i < n; i++) {
      const o = g.getOffer();
      out.push(o.map(x => x.type === 'key' ? 'KEY' : (x.action ? x.action.id : '?')).join(','));
      const r = g.playCard(1);
      if (!r) break;
      if (g.phase === 'event') {
        const opts = g.getOptions();
        const idx = opts.findIndex(x => x && x.ok !== false && !x.risky);
        if (idx < 0) break;
        g.choose(idx);
        if (g.phase === 'round') g.beginEvents();
      }
    }
    return out.join(' >> ');
  };
  const r1 = replay(8), r2 = replay(8);
  check('两次重放逐字节一致', r1 === r2, r1 !== r2 ? `${r1}\n      ${r2}` : '');
}

/* ---------- §5 存档恢复：缺流按恢复后的主流状态确定性补种 ---------- */
console.log('\n=== §5 存档流补种确定性 ===');
{
  // 构造一局、推进若干流后导出，删掉其中一条流的状态模拟旧档，再导入
  const g1 = new E.Game(D, 'normal', mulberry32(31337), { ill: ILL_NEVER });
  g1.randomOn = false;
  g1.start(); g1.beginEvents();
  for (let i = 0; i < 3; i++) g1._stream('risk')();      // 推进骰子流，让它的状态进档
  const save = g1.exportSave();
  const canSave = !!save;
  if (canSave) {
    // 模拟旧档：删掉 risk 流的状态（v2.2.0 起新档四流齐全，旧档可能缺）
    const patched = JSON.parse(JSON.stringify(save));
    delete patched.live.rng.streams.risk;
    const g2 = new E.Game(D, 'normal', mulberry32(999999), { ill: ILL_NEVER });
    const ok = g2.importSave(patched);
    check('旧档（缺 risk 流状态）可导入', ok === true, 'importSave 返回 ' + ok);
    // 补种后的 risk 流必须与「从同一存档主流状态出发」的预期种子一致（确定性，非随机）
    const expect = mulberry32((g2.rng._getState() ^ 0x51ED270B) | 0);
    const got = g2._stream('risk');
    let same = true;
    for (let i = 0; i < 5; i++) if (got() !== expect()) { same = false; break; }
    check('缺流按恢复后的主流状态补种（非开局种子）', same, '补种序列与预期不符');
    // 导入后的发牌序列必须等于原局的发牌序列（读档=回到存档那一刻）
    check('读档后续接存档时刻的发牌序列', dealOf(g2) === dealOf(g1),
      `原局 ${dealOf(g1)} ≠ 读档 ${dealOf(g2)}`);
  } else {
    console.log('  （普通难度默认可导出，此处 exportSave 返回 null，跳过 §5 —— 检查难度口径）');
    check('普通难度可导出存档', false, 'exportSave 返回 null');
  }
}

console.log('\n=== 结果 ===');
if (fails.length) { console.log(`✘ ${fails.length} 项未过：`); fails.forEach(f => console.log('  ✘ ' + f)); process.exit(1); }
console.log('✔ 五流独立与重放（09 章 §7）全部成立：任一流推进不改其余流序列，重放逐字节一致');
console.log('  · GDD 09-验证协议 §7 / 00-总纲 五流分离 / 08 章 §8.2 第 4 条 —— 三处承诺均已被本套件覆盖');
