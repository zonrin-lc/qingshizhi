/* 陈胜剧本《首义之局》自动化剧本验证。运行：node test-chensheng.js
 * 结构口径与 test-sim.js / test-jingke.js / test-hanxin.js / test-xiangyu.js 一致。
 * v3.0：十维落位（删辩才）、卡池配平至「初始+池=80」、事件幅度 ±4~18、门槛按档位、
 *       六路线 → E9–E13、三印 → E15–E17。 */
const D = require('./chensheng-data.js');
const E = require('./engine.js');

const rngHigh = () => 0.99;
const rngLow = () => 0.01;

/* v1.9 疾病系统（陈胜本 ILLNESS 开启）：出牌即掷发病（ill 流）。
 * 全套件统一经 mkGame 构造 Game，默认注入 ill 流恒 0.99（≥发病率上限 0.35，永不发病），
 * 保证既有路线断言的确定性轨迹不受新增随机源干扰；疾病专项用例（#15）经 streams.ill 自注序列。
 * v3.0：risk 流默认注入 0.01，保证剧本既定路线的软门槛险招必成（失败会烧毁选项，路线断链）。 */
const ILL_NEVER = () => 0.99;
function illSeq(vals) { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; }
function mkGame(diffKey, rng, streams) {
  return new E.Game(D, diffKey, rng, Object.assign({ ill: ILL_NEVER, risk: () => 0.01 }, streams));
}

function play(diffKey, script, rng, endScript, hook, streams) {
  const g = mkGame(diffKey, rng || rngHigh, streams);
  g.randomOn = false;
  g.start();
  let guard = 0;
  const trace = [];
  while (g.phase !== 'ending' && guard++ < 500) {
    if (hook) hook(g);
    // v3.0 事件危机幅度放大（±4~30）：途中按「经营压危」钳到 55，避免半路触发危机 100 强制结局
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
    // 抉择卡默认不入自动出牌（避免挤占剧本既定路线）；脚本显式指定时仍会走到这里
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
  const g = mkGame('normal', rngHigh);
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

let pass = 0, fail = 0;
function expect(name, actual, wantId, wantVariant) {
  const ok = actual.id === wantId && (wantVariant === undefined || actual.variant === wantVariant);
  if (ok) { pass++; console.log(`✔ ${name} → ${actual.id}${actual.variant ? '/' + actual.variant : ''}「${actual.name}」 总分 ${actual.total} 评级 ${actual.grade} 偏离 ${actual.dev}`); }
  else { fail++; console.log(`✘ ${name} 期望 ${wantId}/${wantVariant || '-'}，实际 ${actual.id}/${actual.variant || '-'}「${actual.name}」`); }
}
function has(g, ach) { return g.ach.includes(ach); }

/* ---------- 1. 史实线 → E1 下城父之变 ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '立斩葛婴', '2-3': '入据陈，开仓抚民',
    '3-1': '自立为王', '3-2': '四路并出',
    '4-1': '听其自战', '4-2': '信用如故',
    '5-1': '不问，坐观成败', '5-2': '听之任之',
    '6-1': '弃陈南走', '6-2': '不疑，仍使驾车'
  });
  expect('史实线', g.ending, 'E1');
  if (g.dev <= 45) { pass++; } else { fail++; console.log('✘ 史实线偏离应≤45，实际 ' + g.dev); }
  const need = ['honghu', 'fusu', 'yushu', 'jiegan', 'tanyou', 'zhangchu', 'shouyi', 'xiachufu'];
  const miss = need.filter(a => !has(g, a));
  if (miss.length === 0) { pass++; console.log('✔ 史实线成就 8 枚全部解锁'); }
  else { fail++; console.log('✘ 史实线缺成就：' + miss.join('、')); }
  if (g.ending.review.length === 5) { pass++; console.log('✔ 复盘 5 条（杀尉/称王/叩关/荥阳/下城父）'); }
  else { fail++; console.log('✘ 复盘应为 5 条，实际 ' + g.ending.review.length); }
}

/* ---------- 2a. 苟活线 → E2 陇上归耕（连夜亡去） ----------
 * v1.6.8：0-2「连夜亡去」加 notflag honghu 早退闸（对齐 lisi 0-3-B 模式）——
 * 已「笑而不辩」在胸中者不再收零代价退出。故此线须先在 0-1 走「恼而掷锄」。 */
{
  const { g } = play('normal', { '0-1': '恼而掷锄', '0-2': '连夜亡去' });
  expect('苟活线（亡去）', g.ending, 'E2');
}

/* ---------- 2a-2. 早退闸契约：已蓄志者不得零代价退出（v1.6.8） ---------- */
{
  const { g, trace } = play('normal', { '0-1': '笑而不辩', '0-2': '接籍为屯长' });
  const lockedOut = trace.every(t => t[0] !== '0-2' || t[1].indexOf('连夜亡去') < 0);
  if (lockedOut) { pass++; console.log('✔ 早退闸：笑而不辩蓄志后，0-2「连夜亡去」不可选'); }
  else { fail++; console.log('✘ 早退闸失效：蓄志者仍可选「连夜亡去」'); }
}

/* ---------- 2b. 苟活线 → E2（失期散伙） ---------- */
{
  const { g } = play('normal', { '0-2': '接籍为屯长', '1-1': '散了吧' });
  expect('苟活线（散伙）', g.ending, 'E2');
}

/* ---------- 3. 苟活线 → E3 陈县富户（下城父弃车易服） ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '自立为王', '3-2': '四路并出',
    '4-1': '听其自战', '4-2': '信用如故',
    '5-1': '不问，坐观成败', '5-2': '听之任之',
    '6-1': '弃陈南走', '6-2': '弃车易服'
  });
  expect('苟活线（富户）', g.ending, 'E3');
}

/* ---------- 4. 稳健线 → E4 张楚中兴（保吴广走到底） ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '自立为王', '3-2': '缓图之',
    '4-1': '令周文持重', '4-2': '黜朱房胡武',
    '5-1': '亲赴荥阳', '5-2': '立诛田臧',
    '6-1': '弃陈南走', '6-2': '察其异，先收其刃', '6-3': '南下合流'
  });
  expect('稳健线（中兴）', g.ending, 'E4');
  if (has(g, 'zhongxing')) { pass++; console.log('✔ 结局成就解锁：张楚中兴'); }
  else { fail++; console.log('✘ E4 线应解锁成就 zhongxing'); }
}

/* ---------- 5. 稳健线 → E5 王而不王（三让王号，保守善终） ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '三让王号', '3-2': '四路并出',
    '4-1': '令周文持重', '4-2': '黜朱房胡武',
    '5-1': '亲赴荥阳', '5-2': '立诛田臧',
    '6-1': '弃陈南走', '6-2': '察其异，先收其刃', '6-3': '南下合流'
  });
  expect('稳健线（不王）', g.ending, 'E5');
  if (has(g, 'buwang')) { pass++; console.log('✔ 结局成就解锁：王而不王'); }
  else { fail++; console.log('✘ E5 线应解锁成就 buwang'); }
}

/* ---------- 6. 逆天线 → E6 直捣咸阳（发援兵并力西进） ---------- */
{
  // v3.0 4-1 分支门槛：权势 T2=42 / 学识 T1=46 / 偏离≥46。本线自然偏离 50，权学由 hook 补齐节点档位
  const { g } = play('normal', {
    '0-1': '恼而掷锄', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '再等等，雨停再议', '1-2': '不用机巧，直告利害', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '纵其自守', '2-3': '入据陈，开仓抚民',
    '3-1': '三让王号', '3-2': '四路并出',
    '4-1': '发援兵并力西进'
  }, rngHigh, null, g => { if (g.eventId === '4-1') { g.attrs.quanshi = Math.max(g.attrs.quanshi, 45); g.attrs.caixue = Math.max(g.attrs.caixue, 50); } });
  expect('逆天线（咸阳）', g.ending, 'E6');
}

/* ---------- 7. 逆天线 → E7 诸侯之长（不王 + 联盟 + 达标） ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '三让王号', '3-2': '约诸侯并力',
    '4-1': '令周文持重', '4-2': '黜朱房胡武',
    '5-1': '亲赴荥阳', '5-2': '立诛田臧',
    '6-1': '弃陈南走', '6-2': '察其异，先收其刃', '6-3': '南下合流'
  }); // 6-3 分支：联盟旗 + 声望 T3=63 + 偏离≥46 → E7
  expect('逆天线（盟主）', g.ending, 'E7');
}

/* ---------- 8a. 失败线 → E8 大泽之雨（杀尉而散） ---------- */
{
  const { g } = play('normal', { '0-2': '接籍为屯长', '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '杀尉而散' });
  expect('失败线（散）', g.ending, 'E8', 'daze');
}

/* ---------- 8b. 失败线 → E8 大泽之雨（盟誓无人应） ---------- */
{
  const { g } = play('normal', {
    '0-1': '恼而掷锄', '0-2': '称病求免', '0-3': '只带队，不多言',
    '1-1': '再等等，雨停再议', '1-2': '不用机巧，直告利害', '1-3': '袒右称大楚'
  });
  expect('失败线（无应）', g.ending, 'E8', 'daze');
}

/* ---------- 8c. 失败线 → E8 戏亭之溃（死战不退） ---------- */
{
  const { g } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '自立为王', '3-2': '四路并出',
    '4-1': '发援兵并力西进', '4-1b': '死战不退'
  });
  expect('失败线（戏亭）', g.ending, 'E8', 'xiting');
}

/* ---------- 8d. 失败线 → E8 荥阳之帐（分田臧兵，亲征反噬） ---------- */
{
  const { g, trace } = play('normal', {
    '0-1': '笑而不辩', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '因势利导', '1-3': '袒右称大楚',
    '2-1': '严立军纪', '2-2': '责而赦之', '2-3': '入据陈，开仓抚民',
    '3-1': '自立为王', '3-2': '四路并出',
    '4-1': '听其自战', '4-2': '信用如故',
    '5-1': '亲赴荥阳', '5-2': '分田臧兵', '5-2b': '亲征田臧'
  });
  expect('失败线（荥阳）', g.ending, 'E8', 'yingyang');
  if (trace.some(t => t[0] === '5-2b')) { pass++; console.log('✔ 田臧反噬线到达 5-2b'); }
  else { fail++; console.log('✘ 未进入 5-2b'); }
}

/* ---------- 9. N1/N2 异变触发（众心 / 章邯提前） ---------- */
{
  const g1 = mkGame('normal', rngHigh);
  g1.randomOn = false; g1.start();
  g1.attrs.junxin = 50;
  g1.enterChapter(1);
  if (g1.flags.zhongxin && g1.introNotes.some(n => n.indexOf('人心') >= 0)) { pass++; console.log('✔ N1 异变：君心≥45 众心可用'); }
  else { fail++; console.log('✘ N1 异变未触发'); }
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start();
  g2.dev = 45;
  g2.enterChapter(4);
  if (g2.flags.zhanghan && g2.introNotes.some(n => n.indexOf('章邯') >= 0)) { pass++; console.log('✔ N2 异变：偏离≥40 章邯提前'); }
  else { fail++; console.log('✘ N2 异变未触发'); }
}

/* ---------- 10. 修正事件触发（高偏离 + 必中随机） ---------- */
{
  const { trace } = play('normal', {
    '0-1': '恼而掷锄', '0-2': '接籍为屯长', '0-3': '与吴广深谈',
    '1-1': '定计：诈称扶苏', '1-2': '不用机巧，直告利害', '1-3': '袒右称大楚',
    '2-1': '从民所欲', '2-2': '纵其自守', '2-3': '纵兵三日',
    '3-1': '暂缓王号', '3-2': '缓图之',
    '4-1': '令周文持重', '4-2': '留其名，收其权',
    '5-1': '以王命切责田臧', '5-2': '分田臧兵', '5-2b': '亲征田臧'
  }, rngLow);
  const corr = trace.filter(t => t[0] === '修正').length;
  if (corr > 0) { pass++; console.log(`✔ 修正事件触发 ${corr} 次（高偏离线）`); }
  else { fail++; console.log('✘ 高偏离线未触发任何修正事件'); }
}

/* ---------- 11. 词条完整性 + 行动池卫生 + 剧本配置 ---------- */
{
  const s = JSON.stringify(D.CHAPTERS) + JSON.stringify(D.RANDOM_EVENTS) + JSON.stringify(D.CRISIS_EVENTS) + JSON.stringify(D.ACTIONS);
  const marks = [...new Set([...s.matchAll(/⟦(.+?)⟧/g)].map(m => m[1]))];
  const missing = marks.filter(t => !D.GLOSSARY[t]);
  if (missing.length === 0 && Object.keys(D.GLOSSARY).length >= 18) { pass++; console.log('✔ 百科词条：' + marks.length + ' 种标记全部有定义，词条库 ' + Object.keys(D.GLOSSARY).length + ' 条'); }
  else { fail++; console.log('✘ 词条缺定义：' + missing.join('、')); }

  const DIMS = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const bad = [];
  const ZG_WHITE = {}; // 威胁值白名单：陈胜本无任何 eff.zg 卡（精确比对）
  D.ACTIONS.forEach(a => {
    // 抉择卡无顶层 eff，逐选项检查；普通卡查自身 eff
    const effList = a.choice ? (a.choice.options || []).map(o => o.eff || {}) : [a.eff || {}];
    effList.forEach(eff => {
      Object.keys(eff.attrs || {}).forEach(k => {
        const v = eff.attrs[k];
        if (!v) return;
        if (k === 'caifu') {
          if (v < 0 && [-3, -8, -15, -30].indexOf(v) < 0) bad.push(a.id + ' caifu=' + v);
          if (v > 0 && (v < 2 || v > 8)) bad.push(a.id + ' caifu+' + v);
        } else if (k === 'weiji') {
          if (Math.abs(v) < 1 || Math.abs(v) > 5) bad.push(a.id + ' weiji=' + v);
        } else if (DIMS.indexOf(k) >= 0) {
          if (Math.abs(v) < 2 || Math.abs(v) > 6) bad.push(a.id + ' ' + k + '=' + v);
        } else bad.push(a.id + ' 未知维度 ' + k);
      });
      if (eff.zg && ZG_WHITE[a.id] !== eff.zg) bad.push(a.id + ' zg=' + eff.zg);
      if (eff.flags || eff.rmflags || eff.hist || eff.merit || eff.ach) bad.push(a.id + ' 干扰结局树字段');
      if (eff.dev) bad.push(a.id + ' dev');
    });
  });
  const pools = [];
  for (let ci = 0; ci <= 6; ci++) pools.push(D.ACTIONS.filter(a => (a.chapters || [0, 6])[0] <= ci && ci <= (a.chapters || [0, 6])[1]).length);
  const poolExpect = [17, 17, 18, 17, 17, 16, 16]; // 2026-10-27:入府联络 cap [2,2](称王后不站堂下)
  if (D.ACTIONS.length === 76 && bad.length === 0 && pools.every((n, i) => n === poolExpect[i])) { pass++; console.log('✔ 76 个行动数据卫生（v3.0：九维 ±2~±6、危机 ±1~±5、财富 ±3/8/15/30 或 +2~8）：dev 恒 0、无 flags/hist/merit/ach/rmflags、零 zg 卡、每章池 ' + poolExpect.join('/') + '（实测 ' + pools.join('/') + '）'); }
  else { fail++; console.log('✘ 行动数据卫生异常：' + (bad.join('；') || '池大小 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length)); }

  let badach = [];
  Object.values(D.ENDINGS).forEach(e => {
    (e.ach || []).forEach(a => { if (!D.ACHIEVEMENTS[a]) badach.push(a); });
    Object.values(e.variantAch || {}).flat().forEach(a => { if (!D.ACHIEVEMENTS[a]) badach.push(a); });
  });
  if (badach.length === 0) { pass++; } else { fail++; console.log('✘ 结局成就悬挂引用：' + badach.join('、')); }

  const g = mkGame('normal', rngHigh);
  g.start();
  const ok = g.zg === 15 && g.zgWord() === '众心如一';
  g.zg = 55;
  if (ok && g.zgWord() === '各怀异心') { pass++; console.log('✔ 诸将离心（隐藏值）：初始 15，状态词按档位映射'); }
  else { fail++; console.log('✘ 诸将离心映射异常'); }
}

/* ---------- 12. 失宠结算称王后方生效（PERSIST.junxinFrom=3） ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start();
  g.attrs.junxin = 10;
  g.enterChapter(2);
  const firedAt2 = g.introNotes.some(n => n.indexOf('失宠于上') >= 0);
  const w1 = g.attrs.weiji;
  g.enterChapter(3);
  const firedAt3 = g.introNotes.some(n => n.indexOf('失宠于上') >= 0);
  if (!firedAt2 && firedAt3 && g.attrs.weiji === w1 + 10) { pass++; console.log('✔ 失宠结算：称王前不触发，立政权后正常生效'); }
  else { fail++; console.log('✘ 失宠生效口径异常：at2=' + firedAt2 + ' at3=' + firedAt3 + ' weiji=' + g.attrs.weiji); }
}

/* ---------- 13. 险招定制失败：5-2 立诛田臧 effFail/resFail（GDD 附录 J） ---------- */
{
  // 险招骰改走 risk 流：常量骰经 streams.risk 注入（0.8 → roll 81）
  // v3.0 门槛：君心 49（T2）、权势 22（T1）、政绩 20（T1）；只留君心一件缺口（46，gap3 → 70%）
  const g = mkGame('normal', () => 0.8, { risk: () => 0.8 });
  g.randomOn = false; g.start(); g.enterChapter(5); g.eventId = '5-2';
  g.flags.wuguang = true;
  g.attrs.junxin = 46; g.attrs.quanshi = 22; g.attrs.zhengji = 20;
  g.beginRounds(); g.playCard(0);
  const opts = g.getOptions();
  const r = g.choose(1); // roll = floor(0.8*100)+1 = 81 ＞ 70 → 失败
  if (opts[1].risky && opts[1].risky.rate === 70 && r && r.failed === true
    && r.text.indexOf('没能走出田臧') >= 0
    && r.changes.some(c => c.k === 'weiji' && c.delta === 8) && r.changes.some(c => c.k === 'junxin' && c.delta === -3)
    && g.phase === 'event' && g.getOptions()[1].locked === true) {
    pass++; console.log('✔ 险招定制失败：立诛田臧 roll 81 ＞ 70，resFail/effFail（危机+8 君心-3）生效，选项烧毁');
  } else { fail++; console.log('✘ 定制险招异常：' + JSON.stringify({ rate: opts[1].risky && opts[1].risky.rate, failed: r && r.failed, phase: g.phase })); }
}

/* ---------- 14. 年龄与寿元（v2.1.3）：章首定龄 35/35/35/35/35/35/36；本剧本全期仅半载、年龄几乎不走，
 *            故年龄档取"带病上阵"的持续消耗（35 岁起每章 -1，末章 -2），非"渐老"台阶；
 *            高体魄得寿元全免当章消耗。此前沿用默认 40 岁首档，【春秋渐高】一次未触发（死内容）。 ---------- */
{
  const ages = [35, 35, 35, 35, 35, 35, 36];
  const decay = [-1, -1, -1, -1, -1, -1, -2];
  const bandsOk = JSON.stringify(D.AGE.bands) === JSON.stringify([[36, -1], [37, -2], [200, -3]]);
  let okAll = bandsOk; const detail = [];
  for (let ci = 0; ci < ages.length; ci++) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start();
    const t0 = g.attrs.tupo;                     // start() 已结算 c0 衰减，故此处取增量
    g.enterChapter(ci);
    const note = g.introNotes.some(n => n.indexOf('春秋渐高') >= 0);
    const d = g.attrs.tupo - t0;
    if (!(g.age === ages[ci] && d === decay[ci] && note === (decay[ci] !== 0))) {
      okAll = false; detail.push('c' + ci + '=' + g.age + '/' + d + (note ? '/有注' : '/无注'));
    }
  }
  // 寿元抵衰：恒定 -1 的档位下，tier1(41) 即可全免；tier2(47) 在 c6(-2) 可抵满
  const g1 = mkGame('normal', rngHigh);
  g1.randomOn = false; g1.start();
  g1.attrs.tupo = 41; const c1 = g1._longevity(); const t1 = g1.attrs.tupo;
  g1.enterChapter(2);
  const tier1 = c1 === 1 && g1.attrs.tupo === t1 && g1.age === 35;
  const g2 = mkGame('normal', rngHigh);
  g2.randomOn = false; g2.start();
  g2.attrs.tupo = 47; const c2 = g2._longevity(); const t2 = g2.attrs.tupo;
  g2.enterChapter(6);
  const tier2 = c2 === 2 && g2.attrs.tupo === t2 && g2.age === 36;
  const g0 = mkGame('normal', rngHigh);
  g0.randomOn = false; g0.start();
  g0.attrs.tupo = 40; const c0 = g0._longevity(); const t0b = g0.attrs.tupo;
  g0.enterChapter(2);
  const none = c0 === 0 && g0.attrs.tupo === t0b - 1;
  // 阈值须高于天然水位：start() 后体魄 39（INIT 40 已扣 c0 的 -1），不得自动享寿元
  const gN = mkGame('normal', rngHigh);
  gN.randomOn = false; gN.start();
  const natOk = gN.attrs.tupo === 39 && gN._longevity() === 0;
  if (okAll) { pass++; console.log('✔ 章首定龄与年龄档：' + ages.join('/') + '，逐章体魄 ' + decay.join('/') + '（35 岁起恒 -1，此前为死内容）'); }
  else { fail++; console.log('✘ 章首定龄异常：' + (bandsOk ? '' : 'bands 表不符 ') + detail.join('、')); }
  if (tier1 && tier2 && none && natOk) { pass++; console.log('✔ 寿元抵衰三档：体魄 40/41 → 寿元+0/+1，恒定 -1 档实减 -1/0；体魄 47（寿元+2）→ c6 的 -2 全免；且阈值 41 高于天然水位 39（开局不白送免疫）'); }
  else { fail++; console.log('✘ 寿元抵衰异常：tier1=' + tier1 + ' tier2=' + tier2 + ' none=' + none + ' natOk=' + natOk); }
}

/* ---------- 15. 疾病闭环（v1.9，ILLNESS cost 3 / heal 5）：大病 onset → 治病卡自动发放 → 治愈；体魄归零 → E8/baobing「病殁军中」 ---------- */
{
  // (a) 大病 onset：ill 流 0.0（<发病率）+ 0.0（<大病率）→ major，当即体魄-5/危机+3
  // （用 CS-ACT-7 代写书信：eff 财+3/声望-3/学识+4，不含体魄/危机项，不干扰 onset 数值断言）
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'CS-ACT-7' }];
  const r1 = g.playCard(1);
  const onset = g.ill && g.ill.type === 'major' && g.attrs.tupo === t0 - 5
    && r1.changes.some(c => c.k === 'tupo' && c.delta === -5 && c.note && c.note.indexOf('沉疴') >= 0)
    && r1.changes.some(c => c.k === 'weiji' && c.delta === 3 && c.note);
  // (b) 治病卡自动发放（不占行动池）→ 选它清病、财富-3、体魄+5、倒计时照常推进
  const offer = g.getOffer();
  const ci = offer.findIndex(o => o.action && o.action.id === '__cure__');
  const c0 = g.attrs.caifu, t1 = g.attrs.tupo, rl0 = g.keyRoundsLeft;
  const r2 = ci > 0 ? g.playCard(ci) : null;
  const cured = ci > 0 && offer[ci].action.name === '求医问药' && r2 && g.ill === null
    && g.attrs.caifu === c0 - 3 && g.attrs.tupo === t1 + 5 && g.keyRoundsLeft === rl0 - 1;
  if (onset && cured) { pass++; console.log('✔ 疾病闭环：大病 onset（体魄-5/危机+3）→「求医问药」自动发放 → 治愈（财富 ' + c0 + '→' + g.attrs.caifu + '、体魄+5、清病、倒计时 ' + rl0 + '→' + g.keyRoundsLeft + '）'); }
  else { fail++; console.log('✘ 疾病闭环异常：' + JSON.stringify({ onset, cured, ill: g.ill })); }
  // (c) 病亡：体魄 1 持大病 drain → 体魄归零 → 强制结局 E8/baobing「病殁军中」
  const gd = mkGame('normal', rngHigh);
  gd.randomOn = false; gd.start(); gd.beginEvents();
  gd.ill = { type: 'major' }; gd.attrs.tupo = 1;
  gd.offer = [{ type: 'key' }, { type: 'action', id: 'CS-ACT-7' }];
  const rd = gd.playCard(1);
  const dead = rd && rd.forcedEnding === true;
  gd.proceed();
  if (dead && gd.ending && gd.ending.id === 'E8' && gd.ending.variant === 'baobing' && gd.ending.name === '病殁军中') { pass++; console.log('✔ 病亡：体魄归零 → E8/baobing「病殁军中」'); }
  else { fail++; console.log('✘ 病亡异常：' + JSON.stringify({ dead, end: gd.ending && (gd.ending.id + '/' + gd.ending.variant) })); }
}

/* ---------- 16. 无收益递减（卡牌 v2，ACTION_RULES.diminish=false）：同卡连用 3 次收益逐次完全相同，getOffer diminishing 恒 false ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], useCounts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'CS-ACT-1' }]; // 聚义宣讲：声望+5/君心+4/危机+3/韬略+2
    const r = g.playCard(1);
    useCounts.push(r.useCount);
    deltas.push(['shengwang', 'junxin', 'weiji', 'moulue'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'CS-ACT-1' }];
  const oUsed = g.getOffer()[1];
  if (useCounts.join(',') === '1,2,3' && deltas.every(d => d === '5/4/3/2') && oUsed.usedCount === 3 && oUsed.diminishing === false) { pass++; console.log('✔ 无递减：CS-ACT-1 连用 3 次收益逐次相同（声望+5/君心+4/危机+3/韬略+2），diminishing 恒 false、useCount 照计'); }
  else { fail++; console.log('✘ 无递减异常：' + JSON.stringify({ useCounts, deltas, dim: oUsed.diminishing })); }
}

/* ---------- 17. 政绩经济存在性（v3.0，zhengji=张楚建置之政）：卡侧 17 源、事件侧 3-1 hist +8；zhengji 门槛 5 处（均 T1=20） ---------- */
{
  const zj = {};
  D.ACTIONS.forEach(a => { if (a.eff && a.eff.attrs && a.eff.attrs.zhengji) zj[a.id] = a.eff.attrs.zhengji; });
  const cardsOk = JSON.stringify(zj) === JSON.stringify({
    'CS-ACT-3': 5, 'CS-ACT-13': 5, 'CS-ACT-14': 5, 'CS-ACT-19': 5, 'CS-ACT-20': 5,
    'CS-ACT-25': 5, 'CS-ACT-27': 5, 'CS-ACT-30': 5, 'CS-ACT-57': 4, 'CS-ACT-36': 5,
    'CS-ACT-39': 5, 'CS-ACT-40': 5, 'CS-ACT-41': 5, 'CS-ACT-61': 4, 'CS-ACT-62': 4,
    'CS-ACT-43': 4, 'CS-ACT-44': 4,
  });
  const zjEvents = [];
  D.CHAPTERS.forEach(ch => (ch.events || []).forEach(ev => ev.options.forEach(o => { if (o.eff && o.eff.attrs && o.eff.attrs.zhengji) zjEvents.push(ev.id + ':' + o.eff.attrs.zhengji + (o.hist ? ':hist' : '')); })));
  const eventsOk = JSON.stringify(zjEvents.slice().sort()) === JSON.stringify(['3-1:8:hist']);
  const refs = { zhengji: [], wuli: [] };
  const scanEv = ev => (ev.options || []).forEach(o => {
    ['zhengji', 'wuli'].forEach(k => {
      if (o.req && o.req[k] != null) refs[k].push(ev.id + ':req:' + o.req[k]);
      if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if && t.if[k] != null) refs[k].push(ev.id + ':route:' + t.if[k]); });
    });
  });
  D.CHAPTERS.forEach(ch => (ch.events || []).forEach(scanEv));
  (D.RANDOM_EVENTS || []).forEach(scanEv);
  const ce = D.CRISIS_EVENTS || {};
  ['death', 'qingsuan'].forEach(k => { if (ce[k]) scanEv(ce[k]); });
  (ce.plots || []).forEach(scanEv);
  const zjOk = JSON.stringify(refs.zhengji.slice().sort()) === JSON.stringify(['3-1:req:20', '3-2:req:20', '4-2:req:20', '5-1:req:20', '5-2:req:20']);
  const wlOk = JSON.stringify(refs.wuli.slice().sort()) === JSON.stringify(['2-3:req:46', '4-1:req:46', '4-1b:req:46', '5-1:req:46', '6-1:req:46']);
  if (cardsOk && eventsOk && zjOk && wlOk) { pass++; console.log('✔ 政绩经济存在性（v3.0）：卡侧 17 源覆盖 ch2–ch6，事件侧 3-1 hist +8；政绩门槛 5×20、武力门槛 5×46'); }
  else { fail++; console.log('✘ 政绩经济异常：' + JSON.stringify({ zj, zjEvents, refs })); }
}

/* ---------- 18. 缺口路线：体魄/韬略/武力门槛（软门槛：不足转险招，达标直选） ---------- */
{
  // (a) 2-3「亲冒矢石，先登陷阵」req 武力 46（T1）/体魄 50（T1）：45 转险招（70%），46 直选 → NEXT
  const ga = mkGame('normal', rngHigh);
  ga.randomOn = false; ga.start(); ga.enterChapter(2); ga.eventId = '2-3';
  ga.attrs.wuli = 45; ga.attrs.tupo = 50;
  ga.beginRounds(); ga.playCard(0);
  const aStart = ga.eventId;
  const aLow = ga.getOptions().find(o => o.opt.t.indexOf('先登陷阵') >= 0);
  ga.attrs.wuli = 46;
  const aIdx = ga.getOptions().findIndex(o => o.opt.t.indexOf('先登陷阵') >= 0);
  const aHigh = ga.getOptions()[aIdx];
  const r0 = ga.choose(aIdx);
  const rt = ga.proceed();
  const aOk = aStart === '2-3' && aLow && !aLow.locked && aLow.risky && aLow.risky.rate === 70
    && aHigh && !aHigh.locked && !aHigh.risky
    && r0 && r0.changes.some(c => c.k === 'wuli' && c.delta === 4) && r0.changes.some(c => c.k === 'weiji' && c.delta === 8)
    && rt && rt.type === 'summary' && ga.phase === 'summary' && ga.dev === 0;
  if (aOk) { pass++; console.log('✔ 缺口路线 2-3「先登陷阵」：武力 45 转险招（70%）/ 46 直选（体魄 50）→ NEXT（章末结算页）'); }
  else { fail++; console.log('✘ 2-3 先登陷阵异常：' + JSON.stringify({ low: aLow && !!aLow.risky, rt: rt && rt.type, phase: ga.phase, dev: ga.dev })); }

  // (b) 4-2「留其名，收其权」req 韬略 43（T1）/权势 22/体魄 50：42 转险招（70%），43 直选 → NEXT
  const gb = mkGame('normal', rngHigh);
  gb.randomOn = false; gb.start(); gb.enterChapter(4); gb.eventId = '4-2';
  gb.attrs.moulue = 42; gb.attrs.quanshi = 22; gb.attrs.tupo = 50;
  gb.beginRounds(); gb.playCard(0);
  const bLow = gb.getOptions().find(o => o.opt.t.indexOf('留其名') >= 0);
  gb.attrs.moulue = 43;
  const bIdx = gb.getOptions().findIndex(o => o.opt.t.indexOf('留其名') >= 0);
  const bHigh = gb.getOptions()[bIdx];
  const w0 = gb.attrs.weiji;
  gb.choose(bIdx);
  const rtb = gb.proceed();
  const bOk = bLow && !bLow.locked && bLow.risky && bLow.risky.rate === 70
    && bHigh && !bHigh.locked && !bHigh.risky
    && gb.attrs.weiji === w0 - 6 && rtb && rtb.type === 'summary' && gb.phase === 'summary';
  if (bOk) { pass++; console.log('✔ 缺口路线 4-2「留其名，收其权」：韬略 42 转险招（70%）/ 43 直选，危机 ' + w0 + '→' + gb.attrs.weiji + ' → NEXT（章末结算页）'); }
  else { fail++; console.log('✘ 4-2 收权异常：' + JSON.stringify({ low: bLow && !!bLow.risky, weiji: gb.attrs.weiji, rt: rtb && rtb.type, phase: gb.phase })); }

  // (c) 6-2「察其异，先收其刃」req 韬略 55（T2）：54 转险招（70%），55 直选；持吴广旗 → 6-3
  const gc = mkGame('normal', rngHigh);
  gc.randomOn = false; gc.start(); gc.enterChapter(6); gc.eventId = '6-2';
  gc.attrs.moulue = 54; gc.flags.wuguang = true; gc.dev = 46; gc.attrs.weiji = 50;
  gc.beginRounds(); gc.playCard(0);
  const cLow = gc.getOptions().find(o => o.opt.t.indexOf('察其异') >= 0);
  gc.attrs.moulue = 55;
  const cIdx = gc.getOptions().findIndex(o => o.opt.t.indexOf('察其异') >= 0);
  const cHigh = gc.getOptions()[cIdx];
  gc.choose(cIdx); gc.proceed();
  const cOk = cLow && !cLow.locked && cLow.risky && cLow.risky.rate === 70
    && cHigh && !cHigh.locked && !cHigh.risky && gc.eventId === '6-3';
  if (cOk) { pass++; console.log('✔ 缺口路线 6-2「察其异，先收其刃」：韬略 54 转险招（70%）/ 55 直选；持吴广旗 → 6-3'); }
  else { fail++; console.log('✘ 6-2 收刃异常：' + JSON.stringify({ low: cLow && !!cLow.risky, event: gc.eventId })); }

  // (d) v3.0 门槛白名单：八维门槛均按初始+池的档位（T1/T2）书写，不出现旧绝对值
  const refs = {};
  const scan2 = ev => (ev.options || []).forEach(o => {
    Object.keys(o.req || {}).forEach(k => {
      if (['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin', 'caifu'].indexOf(k) >= 0) (refs[k] = refs[k] || []).push(o.req[k]);
    });
    if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if) Object.keys(t.if).forEach(k => { if (['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'].indexOf(k) >= 0) (refs[k] = refs[k] || []).push(t.if[k]); }); });
  });
  D.CHAPTERS.forEach(ch => (ch.events || []).forEach(scan2));
  (D.RANDOM_EVENTS || []).forEach(scan2);
  const ce2 = D.CRISIS_EVENTS || {};
  ['death', 'qingsuan'].forEach(k => { if (ce2[k]) scan2(ce2[k]); });
  (ce2.plots || []).forEach(scan2);
  D.ACTIONS.forEach(a => Object.keys(a.req || {}).forEach(k => { if (['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin', 'caifu'].indexOf(k) >= 0) (refs[k] = refs[k] || []).push(a.req[k]); }));
  // 允许值含 to.if 路线门槛：声望 T3=63（6-3 盟主）、权势 T2=42（4-1/5-2/6-1）、学识 T2=58（4-1b）
  const ALLOW = {
    tupo: [50], wuli: [46], caixue: [46, 58], shengwang: [29, 63], quanshi: [22, 42], zhengji: [20], junxin: [34, 49], caifu: [3, 8, 30],
  };
  const moulueOk = refs.moulue && refs.moulue.filter(v => v === 55).length === 1 && refs.moulue.every(v => v === 43 || v === 55);
  const othersOk = Object.keys(ALLOW).every(k => (refs[k] || []).length > 0 && refs[k].every(v => ALLOW[k].indexOf(v) >= 0));
  if (moulueOk && othersOk) { pass++; console.log('✔ 门槛白名单（v3.0 档位）：体魄 50 / 武力 46 / 学识 46|58 / 声望 29|63 / 权势 22|42 / 政绩 20 / 君心 34|49 / 韬略 43（6-2 特判 55）'); }
  else { fail++; console.log('✘ 门槛白名单异常：' + JSON.stringify(refs)); }
}

/* ---------- 19. 六路线 × E9–E13 与三印 E15–E17（ENDING_RULES + decide 出口） ---------- */
{
  function makeDecide(evId, chapter, attrs, dev) {
    const g = mkGame('normal', rngHigh);
    g.randomOn = false; g.start(); g.enterChapter(chapter);
    g.eventId = evId;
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

  // 6-3「分兵自守」decide：按 ROUTES 判定 → E9–E13；规划不符回落 E4
  const base6 = { tupo: 65, wuli: 30, caixue: 40, moulue: 40, shengwang: 40, quanshi: 20, zhengji: 10, junxin: 50, caifu: 20, weiji: 20 };
  const cases = [
    ['猛将 → E9', { wuli: 70 }, 'E9', undefined],
    ['谋主 → E10', { moulue: 70 }, 'E10', undefined],
    ['名士 → E11', { shengwang: 70, caixue: 60 }, 'E11', undefined],
    ['首义 → E12', { shengwang: 70, zhengji: 45 }, 'E12', undefined],
    ['游侠 → E13', { wuli: 60, shengwang: 70 }, 'E13', undefined],
    ['商贾 → E13/taozhu', { moulue: 60, caifu: 60 }, 'E13', 'taozhu'],
  ];
  const got = [], bad = [];
  cases.forEach(([label, over, wantId, wantVar]) => {
    const g = makeDecide('6-3', 6, Object.assign({}, base6, over), 30); // +20 → dev 50 ≥46
    pickDecide(g, '分兵自守');
    got.push(label);
    const ok = g.ending && g.ending.id === wantId && (wantVar === undefined ? !g.ending.variant : g.ending.variant === wantVar);
    if (!ok) bad.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
  });
  if (bad.length === 0) { pass++; console.log('✔ 六路线 → E9–E13：' + got.join('；') + '（6-3「分兵自守」decide 出口，dev≥46）'); }
  else { fail++; console.log('✘ 路线结局异常：' + bad.join('；')); }

  // 6-3 decide 规划不符（偏离不足）→ 节点分支兜底 E4
  const gFall = makeDecide('6-3', 6, Object.assign({}, base6, { wuli: 70 }), 10); // +20 → 30 < 46
  pickDecide(gFall, '分兵自守');
  if (gFall.ending && gFall.ending.id === 'E4') { pass++; console.log('✔ 6-3 decide 兜底：偏离 30 < 46，规则不命中 → 节点分支 E4'); }
  else { fail++; console.log('✘ 6-3 decide 兜底异常：' + (gFall.ending && gFall.ending.id)); }

  // 6-2「解甲散众」decide：guiyin 三印优先 → E15/E16/E17；无三印路线 → E3 兜底
  const base5 = { tupo: 65, wuli: 30, caixue: 40, moulue: 40, shengwang: 40, quanshi: 20, zhengji: 10, junxin: 50, caifu: 20, weiji: 20 };
  const sealCases = [
    ['归隐 → E15', { shengwang: 70, caixue: 60 }, 'E15'],
    ['江湖 → E16', { wuli: 60, shengwang: 70 }, 'E16'],
    ['富家 → E17', { moulue: 60, caifu: 60 }, 'E17'],
    ['猛将无印 → E3', { wuli: 70 }, 'E3'],
    ['危机 90 → E8/zuzhu', { wuli: 70, weiji: 100 }, 'E8', 'zuzhu'],
  ];
  const sealBad = [];
  sealCases.forEach(([label, over, wantId, wantVar]) => {
    const g = makeDecide('6-2', 6, Object.assign({}, base5, over), 0);
    pickDecide(g, '解甲散众');
    const ok = g.ending && g.ending.id === wantId && (wantVar === undefined || g.ending.variant === wantVar);
    if (!ok) sealBad.push(label + ' 实际 ' + (g.ending && (g.ending.id + '/' + g.ending.variant)));
  });
  if (sealBad.length === 0) { pass++; console.log('✔ 三印 decide 出口（6-2「解甲散众」）：名士→E15、游侠→E16、商贾→E17、无印猛将→E3 兜底、危机 90 → E8/zuzhu（pri 0 压过三印）'); }
  else { fail++; console.log('✘ 三印结局异常：' + sealBad.join('；')); }

  const sealsOk = D.ENDINGS.E15.seal === '归隐' && D.ENDINGS.E16.seal === '江湖'
    && D.ENDINGS.E17.seal === '富家' && D.ENDINGS.E13.seal === '江湖';
  const varOk = !!(D.ENDINGS.E13.variants && D.ENDINGS.E13.variants.taozhu && D.ENDINGS.E13.variants.taozhu.name === '陈县陶朱');
  const e62 = D.CHAPTERS[6].events.find(e => e.id === '6-2');
  const opt62 = e62.options.find(o => o.t.indexOf('解甲散众') >= 0);
  const e63 = D.CHAPTERS[6].events.find(e => e.id === '6-3');
  const opt63 = e63.options.find(o => o.t.indexOf('分兵自守') >= 0);
  const optOk = !!(opt62 && opt62.eff.flags && opt62.eff.flags.indexOf('guiyin') >= 0 && opt62.to && opt62.to.decide)
    && !!(opt63 && opt63.to && opt63.to.decide && !(opt63.eff.flags && opt63.eff.flags.indexOf('guiyin') >= 0));
  if (sealsOk && varOk && optOk) { pass++; console.log('✔ 三印成色：E15 归隐 / E16、E13 江湖 / E17 富家；E13 变体「陈县陶朱」；6-2 带 guiyin、6-3 不带旗'); }
  else { fail++; console.log('✘ 三印配置异常：' + JSON.stringify({ sealsOk, varOk, optOk })); }
}

/* ---------- 20. v3.0 契约：十维上限 / INIT+池=80 / 16 结局 / 路线与规则 / 事件幅度与判定供给 / 全文无辩才 ---------- */
{
  const growth = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const TARGET = { tupo: 40, wuli: 45, caixue: 45, moulue: 50, shengwang: 68, quanshi: 77, zhengji: 80, junxin: 62 };
  const initOk = growth.every(k => D.INIT[k] + TARGET[k] === 80) && D.INIT.biancai == null;
  const attrsOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.every(a => a.max === (a.k === 'weiji' ? 100 : 80));
  const namesOk = D.ATTR_NAMES.biancai === '辩才' && D.ATTR_NAMES.caixue === '学识'
    && D.ATTR_NAMES.moulue === '韬略' && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '部众归心';
  const pool = {};
  D.ACTIONS.filter(a => !a.choice).forEach(a => Object.entries((a.eff && a.eff.attrs) || {}).forEach(([k, v]) => { if (v > 0) pool[k] = (pool[k] || 0) + v; }));
  const poolOk = growth.every(k => pool[k] === TARGET[k]);
  const noBiancai = !D.ACTIONS.some(a => JSON.stringify(a).indexOf('biancai') >= 0)
    && !D.CHAPTERS.some(c => JSON.stringify(c.events).indexOf('biancai') >= 0)
    && !D.RANDOM_EVENTS.some(e => JSON.stringify(e).indexOf('biancai') >= 0)
    && JSON.stringify(D.CRISIS_EVENTS).indexOf('biancai') < 0
    && JSON.stringify(D.INIT).indexOf('biancai') < 0;
  const endingOk = Object.keys(D.ENDINGS).length === 16 && ['E9', 'E10', 'E11', 'E12', 'E13', 'E15', 'E16', 'E17'].every(id => {
    const e = D.ENDINGS[id];
    return e && e.name && e.seal && typeof e.cuncun === 'number' && typeof e.nitian === 'boolean' && e.brief && e.zhuan;
  });
  const cfgOk = D.ROUTES.length === 6 && D.ENDING_RULES.length === 10;
  if (initOk && attrsOk && namesOk && poolOk && noBiancai && endingOk && cfgOk) { pass++; console.log('✔ v3.0 契约：十维上限 80/危机 100；INIT+池=80（' + growth.map(k => D.INIT[k] + '+' + pool[k]).join(' ') + '）；6 路线 / 10 条结局规则；16 结局（含三印）；ATTR_NAMES 兼容辩才键'); }
  else { fail++; console.log('✘ v3.0 契约异常：' + JSON.stringify({ initOk, attrsOk, namesOk, poolOk, noBiancai, endings: Object.keys(D.ENDINGS).length, routes: D.ROUTES.length, rules: D.ENDING_RULES.length })); }

  const evs = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
  D.RANDOM_EVENTS.forEach(e => evs.push(e));
  Object.values(D.CRISIS_EVENTS).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
  const dims = growth.concat(['caifu', 'weiji']);
  const reqs = {}, badEv = [];
  evs.forEach(e => (e.options || []).forEach(o => {
    Object.keys(o.req || {}).forEach(k => { if (dims.includes(k)) reqs[k] = (reqs[k] || 0) + 1; });
    if (o.to && o.to.decide) return; // decide 出口（解甲/分兵）只做小幅收束，不按事件幅度校验
    Object.entries((o.eff && o.eff.attrs) || {}).forEach(([k, v]) => {
      if (!v) return;
      if (k === 'caifu') { if (v < 0 && [-3, -8, -15, -30].indexOf(v) < 0) badEv.push(e.id + ' caifu ' + v); return; }
      if (k === 'zg') return;
      if (k === 'weiji') { if (Math.abs(v) < 4 || Math.abs(v) > 30) badEv.push(e.id + ' weiji ' + v); return; }
      if (Math.abs(v) < 4 || Math.abs(v) > 18) badEv.push(e.id + ' ' + k + ' ' + v);
    });
  }));
  D.ACTIONS.forEach(a => Object.keys(a.req || {}).forEach(k => { if (dims.includes(k)) reqs[k] = (reqs[k] || 0) + 1; }));
  const reqOk = growth.every(k => (reqs[k] || 0) >= 5);
  if (reqOk && badEv.length === 0) { pass++; console.log('✔ 事件幅度 ±4~18（危机 ±4~30）且八维判定 ≥5：' + growth.map(k => k + '=' + (reqs[k] || 0)).join(' ')); }
  else { fail++; console.log('✘ 事件幅度/判定异常：' + JSON.stringify({ reqs, badEv: badEv.slice(0, 8) })); }
}

/* ---------- 21. v3.0 契约：每个事件至少一个「无属性门槛」选项（属性缺口转险招，永不硬锁） ---------- */
{
  const ATTRS8 = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const evs = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
  (D.RANDOM_EVENTS || []).forEach(e => evs.push(e));
  Object.values(D.CRISIS_EVENTS).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
  const noFallback = evs.filter(e => e && e.options
    && !e.options.some(o => !o.req || !Object.keys(o.req).some(k => ATTRS8.includes(k)))).map(e => e.id);
  if (noFallback.length === 0) { pass++; console.log('✔ 事件兜底：' + evs.length + ' 个事件均含无属性门槛选项（属性未达只转险招，不会整事件锁死）'); }
  else { fail++; console.log('✘ 事件全部门槛锁定：' + noFallback.join('、')); }
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
