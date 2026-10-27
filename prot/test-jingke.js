/* 荆轲剧本《图穷之局》自动化剧本验证：脚本化选择驱动引擎，断言各路线收束到正确结局。
 * 运行：node test-jingke.js
 * 结构口径与 test-sim.js（李斯本）一致：固定 rng、随机际遇关闭单独测、trace 记录。
 */
const D = require('./jingke-data.js');
const E = require('./engine.js');

const rngHigh = () => 0.99;
const rngLow = () => 0.01;

/* v1.9 疾病系统（荆轲本 ILLNESS 开启）：出牌即掷发病（ill 流）。
 * 全套件统一经 mkGame 构造 Game，默认注入 ill 流恒 0.99（≥发病率上限 0.35，永不发病），
 * 保证既有路线断言的确定性轨迹不受新增随机源干扰；疾病专项用例（#15）经 streams.ill 自注序列。 */
const ILL_NEVER = () => 0.99;
function illSeq(vals) { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; }
function mkGame(diffKey, rng, streams) {
  return new E.Game(D, diffKey, rng, Object.assign({ ill: ILL_NEVER }, streams));
}

function play(diffKey, script0, rng, endScript, hook) {
  const script = Object.assign({}, script0);   // 浅拷贝：takeScript 会消费队列，不污染调用方的字面量
  const g = mkGame(diffKey, rng || rngHigh);
  g.randomOn = false;
  g.start();
  let guard = 0;
  const trace = [];
  while (g.phase !== 'ending' && guard++ < 400) {
    if (hook) hook(g);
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
      let idx = pickIndex(ev.options, takeScript(script, ev.id), opts);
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
  while (guard++ < 200) {
    if (g.phase === 'event' && g.eventId === stopId) return g;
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

  /* 脚本取值：数组 = 同一事件的多次到访脚本（依次取用，如 2-2「二连固辞」）；
   * 非数组 = 单次指定。用完的项从 script 移除，保留其余项不变。 */
  function takeScript(script, key) {
    if (script == null) return undefined;
    var v = script[key];
    if (v == null) return undefined;
    if (Array.isArray(v)) {
      if (!v.length) { delete script[key]; return undefined; }
      var head = v[0], rest = v.slice(1);
      if (rest.length) script[key] = rest; else delete script[key];
      return head;
    }
    return v;
  }

  let pass = 0, fail = 0;
function expect(name, actual, wantId, wantVariant) {
  const ok = actual.id === wantId && (wantVariant === undefined || actual.variant === wantVariant);
  if (ok) { pass++; console.log(`✔ ${name} → ${actual.id}${actual.variant ? '/' + actual.variant : ''}「${actual.name}」 总分 ${actual.total} 评级 ${actual.grade} 偏离 ${actual.dev}`); }
  else { fail++; console.log(`✘ ${name} 期望 ${wantId}/${wantVariant || '-'}，实际 ${actual.id}/${actual.variant || '-'}「${actual.name}」`); }
}
function has(g, ach) { return g.ach.includes(ach); }

/* ---------- 1. 史实线 → E1 图穷匕见 ---------- */
{
  const { g, trace } = play('normal', {
    '0-1': '还以眼色', '0-2': '拂袖而去', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '与论天下大势', '1-3': '静观时局',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '千金买通', '5-2': '如常进殿', '5-3': '笑而谢曰', '5-4': '揕其胸',
    '5-5': '倚柱而笑'
  }, rngHigh, null, g => {
    // v3.0：5-3 辞令需韬略 T1(45)，笑谢 eff+6 后过门；5-4 揕胸的 E6 支需韬略 T2(57)，
    // 故历史线把韬略钳在 50（50+6=56<57），既过笑谢又避开 E6，落 5-5 收 E1。
    if (g.eventId === '5-3') g.attrs.moulue = 50;
    if (g.eventId === '5-4') g.attrs.moulue = 50;
  });
  expect('史实线', g.ending, 'E1');
  if (g.dev <= 45) { pass++; } else { fail++; console.log('✘ 史实线偏离应≤45，实际 ' + g.dev); }
  const need = ['lunjian', 'gaoge', 'tianguang', 'fanshou', 'yishui', 'tuxiong', 'yaonang'];
  const miss = need.filter(a => !has(g, a));
  if (miss.length === 0) { pass++; console.log('✔ 史实线成就 7 枚全部解锁'); }
  else { fail++; console.log('✘ 史实线缺成就：' + miss.join('、')); }
  if (g.ending.review.length === 5) { pass++; } else { fail++; console.log('✘ 复盘应为 5 条，实际 ' + g.ending.review.length); }
}

  /* ---------- 2a. 苟活线 → E2 邯郸棋客（不赴燕） ----------
   * v1.6.8：0-3「算了」加 notflag gainie 早退闸（对齐 lisi 0-3-B 模式）——
   * 已与盖聂「邀他同饮，化敌为友」者不再收零代价退出；默认 0-1 路径不置 flag，故本线仍可达。 */
  {
    const { g } = play('normal', { '0-3': '算了' });
    expect('苟活线（棋客）', g.ending, 'E2', 'jiuke');
  }

  /* ---------- 2a-2. 早退闸契约：已结交盖聂者不得零代价退出（v1.6.8） ---------- */
  {
    const { g, trace } = play('normal', { '0-1': '邀他同饮', '0-3': '西入燕' });
    const lockedOut = trace.every(t => t[0] !== '0-3' || t[1].indexOf('算了') < 0);
    if (lockedOut) { pass++; console.log('✔ 早退闸：与盖聂同饮结交后，0-3「算了」不可选'); }
    else { fail++; console.log('✘ 早退闸失效：结交盖聂者仍可选「算了」'); }
  }

/* ---------- 2b. 苟活线 → E2（二连固辞） ----------
 * 2-2 首次「固辞」被太子驳回（flag guci），再次到访方以「固辞不受」收束 E2（v1.6.8 P1-4）。 */
{
  const { g } = play('normal', { '0-3': '西入燕', '1-3': '静观时局', '2-2': ['固辞', '固辞不受'] });
  expect('苟活线（固辞）', g.ending, 'E2');
  if (has(g, 'weihan')) { pass++; console.log('✔ 结局成就解锁：易水未寒'); }
  else { fail++; console.log('✘ E2 线应解锁成就 weihan'); }
}

/* ---------- 2c. 苟活线 → E2（易水弃行，需 flag 去意） ---------- */
{
  const { g, trace } = play('normal', {
    '0-1': '还以眼色', '0-2': '拂袖而去', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '与论天下大势', '1-3': '早做去留之计',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '弃行'
  });
  expect('苟活线（弃行）', g.ending, 'E2');
  if (trace.some(t => t[0] === '4-1' && t[1].indexOf('弃行') >= 0)) { pass++; console.log('✔ flag【去意】解锁 4-1-D 弃行'); }
  else { fail++; console.log('✘ 弃行选项未出现'); }
}
{
  // 对照：无去意时 4-1-D 锁定
  const g = driveTo('4-1', { '0-3': 0, '1-3': 0 });
  const d = g.getOptions().find(o => o.opt.t.indexOf('弃行') >= 0);
  if (d && d.locked) { pass++; console.log('✔ 无 flag 时弃行锁定（需 1-3-C 去意）'); }
  else { fail++; console.log('✘ 弃行锁定态异常'); }
}

/* ---------- 3. 苟活线 → E3 不辱使节（伏阙称臣） ---------- */
{
  const { g } = play('normal', {
    '0-1': '还以眼色', '0-2': '拂袖而去', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '与论天下大势', '1-3': '静观时局',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '千金买通', '5-2': '伏阙称臣'
  });
  expect('苟活线（使节）', g.ending, 'E3');
}

/* ---------- 4. 稳健线 → E4 曹沫之约（生劫立约） ---------- */
{
  const { g } = play('normal', {
    '0-1': '还以眼色', '0-2': '长揖谢罪', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '高谈阔论', '1-3': '投刺求见',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '以名自荐', '5-2': '如常进殿', '5-3': '笑而谢曰', '5-4': '把袖不刺'
  }, rngHigh, null, g => { if (g.eventId === '5-1') g.attrs.shengwang = Math.max(g.attrs.shengwang, 58); }); // 5-1 以名自荐 / 5-4 把袖 E4 支：声望 T2(53)，hook 模拟宴饮经营结果
  expect('稳健线（曹沫）', g.ending, 'E4');
  if (has(g, 'caomo')) { pass++; console.log('✔ 结局成就解锁：曹沫再生'); }
  else { fail++; console.log('✘ E4 线应解锁成就 caomo'); }
}

/* ---------- 5. 稳健线 → E5 拂袖出秦（掷图喝破） ---------- */
{
  const { g } = play('normal', {
    '0-1': '还以眼色', '0-2': '长揖谢罪', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '高谈阔论', '1-3': '投刺求见',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '以名自荐', '5-2': '如常进殿', '5-3': '笑而谢曰', '5-4': '拂袖而退'
  }, rngHigh, null, g => { if (g.eventId === '5-1') g.attrs.shengwang = Math.max(g.attrs.shengwang, 58); }); // 同 E4；5-4 拂袖需声望 T2(53)，不查韬略
  expect('稳健线（拂袖）', g.ending, 'E5');
  if (has(g, 'fuyi')) { pass++; console.log('✔ 结局成就解锁：拂衣秦廷'); }
  else { fail++; console.log('✘ E5 线应解锁成就 fuyi'); }
}

/* ---------- 6. 逆天线 → E6 咸阳一击 ---------- */
{
  // v3.0 档位：5-3 笑谢需韬略 T1(45)；5-4 揕胸 E6 支 xubi+韬略 T2(57)+zgMax:49，E7 支韬略 T3(68)。
  // E6 注入 60，钳在 [57,68) 内。
  const { g } = play('normal', {
    '0-1': '长揖称谢', '0-2': '长揖谢罪', '0-3': '西入燕',
    '1-1': '独酌旁观', '1-2': '与论天下大势', '1-3': '静观时局',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '千金买通', '5-2': '如常进殿', '5-3': '笑而谢曰', '5-4': '揕其胸'
  }, rngHigh, null, g => { if (g.eventId === '5-3') g.attrs.moulue = 60; if (g.eventId === '5-4') g.attrs.moulue = 60; });
  expect('逆天线（刺成）', g.ending, 'E6');
  if (has(g, 'yiji')) { pass++; console.log('✔ 结局成就解锁：咸阳一击'); }
  else { fail++; console.log('✘ E6 线应解锁成就 yiji'); }
}

/* ---------- 7. 逆天线 → E7 七创全身（渐离同往） ---------- */
{
  // 君心缺口（3-4 求渐离需 T2=45）由 JK-ACT-3 太子府问安补足；5-4 并起 E7 支需韬略 T3(68)
  const { g, trace } = play('normal', {
    '0-1': '还以眼色', '0-2': '长揖谢罪', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '与论天下大势', '1-3': '投刺求见',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '求高渐离同往',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '千金买通', '5-2': '如常进殿', '5-4': '与渐离并起'
  }, rngHigh, null, g => {
    if (g.eventId === '3-4' && !g.flags['jianli-tong']) g.attrs.junxin = Math.max(g.attrs.junxin, 45);
    if (g.eventId === '5-4') g.attrs.moulue = 68;
  });
  expect('逆天线（双客）', g.ending, 'E7');
  if (trace.some(t => t[0] === '5-2' && t[1].indexOf('如常进殿') >= 0) && !trace.some(t => t[0] === '5-3')) { pass++; console.log('✔ 无秦舞阳时 5-3 舞阳事件跳过'); }
  else { fail++; console.log('✘ 渐离同往线不应经过 5-3'); }
  if (has(g, 'qichuang')) { pass++; console.log('✔ 结局成就解锁：七创全身'); }
  else { fail++; console.log('✘ E7 线应解锁成就 qichuang'); }
}
{
  // 3-4-C 门槛对照：君心<45 转险招（flag 满足、属性不足）/ ≥45 解锁
  const g = driveTo('3-4', { '0-3': 0, '1-1': 0, '1-3': 1 });
  g.attrs.junxin = 44;
  const c = g.getOptions().find(o => o.opt.t.indexOf('求高渐离同往') >= 0);
  const riskyBefore = c && !c.locked && !!c.risky;
  g.attrs.junxin = 45;
  const oAfter = g.getOptions().find(o => o.opt.t.indexOf('求高渐离同往') >= 0);
  const clearAfter = oAfter && !oAfter.locked && !oAfter.risky;
  if (riskyBefore && clearAfter) { pass++; console.log('✔ 渐离同往门槛（需 flag 高渐离 + 君心≥40）：不足转险招，达标解锁'); }
  else { fail++; console.log('✘ 渐离同往门槛异常：' + riskyBefore + '/' + clearAfter); }
}

/* ---------- 8. 失败线 → E8 上殿之变（笑谢失败） ---------- */
{
  const { g } = play('normal', {
    '0-1': '还以眼色', '0-2': '拂袖而去', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '谦退不答', '1-3': '静观时局',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '直趋咸阳',
    '5-1': '坐等召见', '5-2': '如常进殿', '5-3': '笑而谢曰'
  }, rngHigh, null, g => { if (g.eventId === '5-3') g.attrs.moulue = 36; }); // 韬略经济校准：5-3 笑谢 eff+6 后 36+6=42<45，转 E8/shangdian
  expect('失败线（上殿）', g.ending, 'E8', 'shangdian');
}

/* ---------- 9. 失败线 → E8 易水截杀（高偏离异变） ---------- */
{
  const { g, trace } = play('normal', {
    '0-1': '长揖称谢', '0-2': '掀了这棋盘', '0-3': '西入燕',
    '1-1': '独酌旁观', '1-2': '高谈阔论', '1-3': '静观时局',
    '2-1': '闻之而惧', '2-2': '许之', '2-3': '再求宽限',
    '3-1': '不忍，另谋他途', '3-1b': '无首也要行', '3-2': '不带图', '3-3': '以常剑淬毒', '3-4': '独往',
    '4-1b': '力竭被擒'
  });
  expect('失败线（截杀）', g.ending, 'E8', 'yishui');
  if (trace.some(t => t[0] === '4-1b')) { pass++; console.log('✔ 偏离≥40 触发 N2 异变：秦谍劫案'); }
  else { fail++; console.log('✘ 未触发 4-1b 易水劫案'); }
}

/* ---------- 9b. E8 本体「功败垂成」可达（v2.1.2）：5-5「弃图塞阶，以身当之」——
 * 此前全本 4 条 E8 路径皆带变体（yishui/shangdian/yaonang/baobing），引擎侧两入口
 * （checkDeath 危机≥100、ILLNESS 病亡）也必带变体，故 ENDINGS.E8 本体的
 * name「功败垂成」+ zhuan + seal 从无触发路径——文案死内容。其余四本的 E8 本体
 * 均有无变体触发点（李斯 3-2/3-3、韩信 2-1、项羽 6-4、陈胜 6-1/6-2）。 ---------- */
{
  const { g, trace } = play('normal', {
    '0-1': '还以眼色', '0-2': '拂袖而去', '0-3': '西入燕',
    '1-1': '放歌相和', '1-2': '与论天下大势', '1-3': '静观时局',
    '2-1': '受遗命', '2-2': '许之', '2-3': '即刻治装',
    '3-1': '陈说利害', '3-2': '取真图', '3-3': '购徐夫人匕', '3-4': '以秦舞阳为副',
    '4-1': '和歌而去', '4-2': '细察秦廷关节',
    '5-1': '千金买通', '5-2': '如常进殿', '5-3': '笑而谢曰', '5-4': '揕其胸',
    '5-5': '弃图塞阶'
  }, rngHigh, null, g => {
    if (g.eventId === '5-3') g.attrs.moulue = 50;
    if (g.eventId === '5-4') g.attrs.moulue = 50;
  });
  expect('失败线（功败垂成）', g.ending, 'E8');
  if (g.ending.variant) { fail++; console.log('✘ E8 本体应无变体，实际 ' + g.ending.variant); }
  else if (g.ending.name === '功败垂成' && g.ending.seal === '败局'
    && trace.some(t => t[0] === '5-5')) { pass++; console.log('✔ E8 本体「功败垂成」可达：5-5「弃图塞阶，以身当之」→ 殿上就戮，无变体'); }
  else { fail++; console.log('✘ E8 本体异常：name=' + g.ending.name + ' seal=' + g.ending.seal); }
}

/* ---------- 10. 修正事件触发（高偏离 + 必中随机） ---------- */
{
  const { trace } = play('normal', {
    '0-1': '还以眼色', '0-2': '掀了这棋盘', '0-3': '西入燕',
    '1-1': '独酌旁观', '1-2': '高谈阔论', '1-3': '早做去留之计',
    '2-1': '闻之而惧', '2-2': '许之', '2-3': '再求宽限',
    '3-1': '不忍，另谋他途', '3-1b': '无首也要行', '3-2': '不带图', '3-3': '以常剑淬毒', '3-4': '独往',
    '4-1b': '绕道潜行', '4-2': '直趋咸阳',
    '5-1': '坐等召见', '5-2': '伏阙称臣'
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

  const bad = [];
  const ZG_WHITE = { 'JK-ACT-21': 3, 'JK-ACT-41': -4 }; // 威胁值白名单：仅此两卡可挂 eff.zg 且值固定
  const DEV_WHITE = { 'JK-ACT-62': [3], 'JK-ACT-65': [5], 'JK-ACT-66': [5] };
  const FLAGS_WHITE = { 'JK-ACT-57': ['gainie'] };
  D.ACTIONS.forEach(a => {
    const effList = a.choice ? (a.choice.options || []).map(o => o.eff || {}) : [a.eff || {}];
    effList.forEach(eff => {
      Object.keys(eff.attrs || {}).forEach(k => {
        const v = eff.attrs[k];
        if (!v) return;
        if (k === 'caifu') {
          if (v < 0 && ![-3, -8, -15, -30].includes(v)) bad.push(a.id + ' caifu=' + v);
          if (v > 0 && (v < 2 || v > 9)) bad.push(a.id + ' caifu+ ' + v);
        } else if (k === 'weiji') {
          if (Math.abs(v) < 1 || Math.abs(v) > 5) bad.push(a.id + ' weiji=' + v);
        } else if (k === 'zg') {
          if (ZG_WHITE[a.id] !== v) bad.push(a.id + ' zg=' + v);
        } else if (Math.abs(v) < 2 || Math.abs(v) > 6) {
          bad.push(a.id + ' ' + k + '=' + v);
        }
      });
      const fw = FLAGS_WHITE[a.id];
      if (eff.rmflags || eff.hist || eff.merit || eff.ach) bad.push(a.id + ' 干扰结局树字段');
      if (eff.flags && (!fw || JSON.stringify(eff.flags) !== JSON.stringify(fw))) bad.push(a.id + ' 干扰结局树字段(flags)');
      if (eff.dev && !(DEV_WHITE[a.id] || []).includes(eff.dev)) bad.push(a.id + ' dev');
    });
  });
  const pools = [];
  for (let ci = 0; ci <= 5; ci++) pools.push(D.ACTIONS.filter(a => (a.chapters || [0, 5])[0] <= ci && ci <= (a.chapters || [0, 5])[1]).length);
  const poolExpect = [20, 30, 35, 30, 27, 20]; // 2026-10-27:入秦(章5)燕侧卡回收、咸阳卡归位、章0榆次剔除燕市卡
  if (D.ACTIONS.length === 92 && bad.length === 0 && pools.every((n, i) => n === poolExpect[i])) { pass++; console.log('✔ 92 个行动数据卫生（九维 ±2~6、危机 ±1~5、财富 3/8/15/30、dev/flags/zg 白名单）：每章池 ' + pools.join('/')); }
  else { fail++; console.log('✘ 行动数据卫生异常：' + (bad.slice(0, 6).join('；') || '池大小 ' + pools.join('/') + ' 总数 ' + D.ACTIONS.length)); }

  const g = mkGame('normal', rngHigh);
  if (D.HIDDEN.init === 20 && D.SCENARIO.id === 'jingke') {
    g.start();
    const ok = g.zg === 20 && g.zgWord() === '不以为意';
    g.zg = 55;
    if (ok && g.zgWord() === '警跸森严') { pass++; console.log('✔ 秦王戒心（隐藏值）：初始 20，状态词按档位映射'); }
    else { fail++; console.log('✘ 秦王戒心映射异常'); }
  } else { fail++; console.log('✘ 剧本配置异常'); }
}

/* ---------- 12. N1 异变：声望≥55 樊於期自来（condAttrs 声望无损） ---------- */
{
  const g = driveTo('3-1', { '0-2': 1, '1-1': 0, '1-2': 2, '1-3': 1, '2-2': 0 });
  // 该路线声望：25+3+4+5+4+3+5=49 <55 — 手动抬声望构造异变（侠名经营的结果）
  g.attrs.shengwang = 60;
  g.enterChapter(3);
  if (!g.flags.fenglai) { fail++; console.log('✘ 声望≥55 未触发樊於期自来'); }
  else {
    g.beginEvents(); g.playCard(0);
    const r = g.choose(0); // 陈说利害：声望-16 + condAttrs 补 16
    const sw = r.changes.find(c => c.k === 'shengwang' && c.note);
    if (g.attrs.shengwang === 60 && sw && sw.delta === 16) { pass++; console.log('✔ 樊於期自来：借首级而声望无损（condAttrs 兑现）'); }
    else { fail++; console.log('✘ condAttrs 结算异常：shengwang=' + g.attrs.shengwang); }
  }
}

/* ---------- 13. 失宠结算入局后方生效（PERSIST.junxinFrom=2）：章首持续与即时阈值同口径 ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start();
  const w0 = g.attrs.weiji;
  const firedEarly = g.introNotes.some(n => n.indexOf('失宠于上') >= 0);
  // 即时阈值：序章 choose 不应触发「失宠于上」
  g.beginEvents(); g.playCard(0);
  const r0 = g.choose(0);
  const firedInstant = r0.changes.some(c => c.note === '失宠于上');
  g.attrs.junxin = 10;
  const w1 = g.attrs.weiji;
  g.enterChapter(2);
  const firedAt2 = g.introNotes.some(n => n.indexOf('失宠于上') >= 0);
  if (!firedEarly && !firedInstant && firedAt2 && g.attrs.weiji === w1 + 10) { pass++; console.log('✔ 失宠结算：序章/一章不触发（未识≠失宠），入局后正常生效'); }
  else { fail++; console.log('✘ 失宠生效口径异常：early=' + firedEarly + ' instant=' + firedInstant + ' at2=' + firedAt2 + ' weiji=' + g.attrs.weiji); }
}

/* ---------- 14. 年龄与寿元（v2.1.3）：章首定龄 30/31/34/35/36/36；逐本年龄档自 32 岁起衰；
 *            高体魄得寿元，抵减当章【春秋渐高】衰减（点满即无损）。
 *            注：此前本剧本沿用引擎默认 40 岁首档，【春秋渐高】在 5200 局内一次未触发（死内容）。 ---------- */
{
  const ages = [30, 31, 34, 35, 36, 36];
  const decay = [0, 0, -1, -2, -2, -2];
  const bandsOk = JSON.stringify(D.AGE.bands) === JSON.stringify([[32, 0], [35, -1], [37, -2], [200, -3]]);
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
  // 寿元抵衰：体魄达 tier2(60) 时，c3(-2) 应被全额抵掉，体魄无损且章首注如实告知
  const gl = mkGame('normal', rngHigh);
  gl.randomOn = false; gl.start();
  gl.attrs.tupo = 60; const cred = gl._longevity(); const tb = gl.attrs.tupo;
  gl.enterChapter(3);
  const heldNote = gl.introNotes.some(n => n.indexOf('春秋渐高') >= 0 && n.indexOf('寿元+2') >= 0);
  const held = cred === 2 && gl.attrs.tupo === tb && gl.age === 35 && heldNote;
  // 未达 tier1(50) 则不抵衰：体魄 49 → 寿元+0，c3 照减 -2 —— 证明抵衰由阈值驱动而非无条件
  const gn = mkGame('normal', rngHigh);
  gn.randomOn = false; gn.start();
  gn.attrs.tupo = 49; const credN = gn._longevity(); const tn = gn.attrs.tupo;
  gn.enterChapter(3);
  const notHeld = credN === 0 && gn.attrs.tupo === tn - 2;
  // 中间档：体魄 55 → 寿元+1，c3(-2) 抵 1 点，实减 -1
  const gm = mkGame('normal', rngHigh);
  gm.randomOn = false; gm.start();
  gm.attrs.tupo = 55; const credM = gm._longevity(); const tm = gm.attrs.tupo;
  gm.enterChapter(3);
  const mid = credM === 1 && gm.attrs.tupo === tm - 1;
  if (okAll) { pass++; console.log('✔ 章首定龄与年龄档：' + ages.join('/') + '，逐章体魄 ' + decay.join('/') + '（32 岁起衰，此前为死内容）'); }
  else { fail++; console.log('✘ 章首定龄异常：' + (bandsOk ? '' : 'bands 表不符 ') + detail.join('、')); }
  if (held && notHeld && mid) { pass++; console.log('✔ 寿元抵衰三档：体魄 49/55/60 → 寿元+0/+1/+2，c3 衰减 -2 分别实减 -2/-1/0（注记如实告知）'); }
  else { fail++; console.log('✘ 寿元抵衰异常：held=' + held + ' notHeld=' + notHeld + ' mid=' + mid + '（cred=' + cred + '/' + credN + '/' + credM + '）'); }
}

/* ---------- 15. 疾病闭环（v1.9，ILLNESS cost 3 / heal 5）：大病 onset → 治病卡自动发放 → 治愈；体魄归零 → E8/baobing「病殁客舍」 ---------- */
{
  // (a) 大病 onset：ill 流 0.0（<发病率）+ 0.0（<大病率）→ major，当即体魄-5/危机+3
  const g = mkGame('normal', rngHigh, { ill: illSeq([0.0, 0.0]) });
  g.randomOn = false; g.start(); g.beginEvents();
  const t0 = g.attrs.tupo;
  g.offer = [{ type: 'key' }, { type: 'action', id: 'JK-ACT-1' }];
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
  // (c) 病亡：体魄 1 持大病 drain → 体魄归零 → 强制结局 E8/baobing「病殁客舍」
  const gd = mkGame('normal', rngHigh);
  gd.randomOn = false; gd.start(); gd.beginEvents();
  gd.ill = { type: 'major' }; gd.attrs.tupo = 1;
  gd.offer = [{ type: 'key' }, { type: 'action', id: 'JK-ACT-1' }];
  const rd = gd.playCard(1);
  const dead = rd && rd.forcedEnding === true;
  gd.proceed();
  if (dead && gd.ending && gd.ending.id === 'E8' && gd.ending.variant === 'baobing' && gd.ending.name === '病殁客舍') { pass++; console.log('✔ 病亡：体魄归零 → E8/baobing「病殁客舍」'); }
  else { fail++; console.log('✘ 病亡异常：' + JSON.stringify({ dead, end: gd.ending && (gd.ending.id + '/' + gd.ending.variant) })); }
}

/* ---------- 16. 无收益递减（卡牌 v2，ACTION_RULES.diminish=false）：同卡连用 3 次收益逐次完全相同，getOffer diminishing 恒 false ---------- */
{
  const g = mkGame('normal', rngHigh);
  g.randomOn = false; g.start(); g.beginEvents();
  const deltas = [], useCounts = [];
  for (let k = 0; k < 3; k++) {
    g.offer = [{ type: 'key' }, { type: 'action', id: 'JK-ACT-1' }]; // 著书立说：学识+4/声望+2/危机+2
    const r = g.playCard(1);
    useCounts.push(r.useCount);
    deltas.push(['caixue', 'shengwang', 'weiji'].map(kk => r.changes.find(c => c.k === kk).delta).join('/'));
  }
  g.offer = [{ type: 'key' }, { type: 'action', id: 'JK-ACT-1' }];
  const oUsed = g.getOffer()[1];
  if (useCounts.join(',') === '1,2,3' && deltas.every(d => d === '4/2/2') && oUsed.usedCount === 3 && oUsed.diminishing === false) { pass++; console.log('✔ 无递减：JK-ACT-1 连用 3 次收益逐次相同（学识+4/声望+2/危机+2），diminishing 恒 false、useCount 照计'); }
  else { fail++; console.log('✘ 无递减异常：' + JSON.stringify({ useCounts, deltas, dim: oUsed.diminishing })); }
}

/* ---------- 17. 政绩经济存在性（v3.0 扩源）：卡侧覆盖全六章、事件侧 3-2「置官屯田」/5-1「实绩自通」、判定≥5 处 ---------- */
{
  const zjCards = D.ACTIONS.filter(a => !a.choice && a.eff && a.eff.attrs && a.eff.attrs.zhengji > 0);
  D.ACTIONS.forEach(a => { if (a.choice) (a.choice.options || []).forEach(o => { if (o.eff && o.eff.attrs && o.eff.attrs.zhengji > 0) zjCards.push(a); }); });
  const covered = new Set();
  zjCards.forEach(a => { for (let c = (a.chapters || [0, 5])[0]; c <= (a.chapters || [0, 5])[1]; c++) covered.add(c); });
  const findEv = id => D.CHAPTERS.flatMap(ch => ch.events || []).find(e => e.id === id);
  const e32 = findEv('3-2'), e51 = findEv('5-1');
  const evOk = !!(e32 && e32.options.some(o => o.t.indexOf('置官屯田') >= 0 && o.eff && o.eff.attrs && o.eff.attrs.zhengji > 0))
    && !!(e51 && e51.options.some(o => o.t.indexOf('实绩自通') >= 0 && o.eff && o.eff.attrs && o.eff.attrs.zhengji > 0));
  const refs = [];
  const scanEv = ev => (ev.options || []).forEach(o => {
    if (o.req && o.req.zhengji != null) refs.push(ev.id + ':req:' + o.req.zhengji);
    if (Array.isArray(o.to)) o.to.forEach(t => { if (t.if && t.if.zhengji != null) refs.push(ev.id + ':route:' + t.if.zhengji); });
  });
  D.CHAPTERS.forEach(ch => (ch.events || []).forEach(scanEv));
  (D.RANDOM_EVENTS || []).forEach(scanEv);
  const ce = D.CRISIS_EVENTS || {};
  ['death', 'qingsuan'].forEach(k => { if (ce[k]) (Array.isArray(ce[k]) ? ce[k] : [ce[k]]).forEach(scanEv); });
  (ce.plots || []).forEach(scanEv);
  D.ACTIONS.forEach(a => { if (a.req && a.req.zhengji != null) refs.push(a.id + ':card:' + a.req.zhengji); });
  const cardsOk = zjCards.length >= 10 && [0, 1, 2, 3, 4, 5].every(c => covered.has(c));
  const refsOk = refs.length >= 5;
  if (cardsOk && evOk && refsOk) { pass++; console.log('✔ 政绩经济：卡侧 ' + zjCards.length + ' 源覆盖六章；事件侧 3-2 置官屯田 / 5-1 实绩自通；政绩判定 ' + refs.length + ' 处'); }
  else { fail++; console.log('✘ 政绩经济异常：' + JSON.stringify({ n: zjCards.length, covered: [...covered].sort(), evOk, refs })); }
}

/* ---------- 18. v3.0 新路线 ×5：权势/政绩/学识门槛与 E3 条件变体「能吏归燕」（属性门槛为软门槛：不足转险招，达标直选） ---------- */
{
  // (a) 4-1b「稳住阵脚，等太子援兵」req 权势 T1(24)：不足转险招，达标可选 → 4-2
  const ga = mkGame('normal', rngHigh);
  ga.randomOn = false; ga.start();
  ga.flags.qindie = true; // startAlt：持秦谍旗 → 4-1b 易水劫案起点
  ga.enterChapter(4);
  ga.beginEvents(); ga.playCard(0);
  const aStart = ga.eventId; // '4-1b'
  ga.attrs.quanshi = 23;
  const aLow = ga.getOptions().find(o => o.opt.t.indexOf('稳住阵脚') >= 0);
  ga.attrs.quanshi = 24;
  const aIdx = ga.getOptions().findIndex(o => o.opt.t.indexOf('稳住阵脚') >= 0);
  const aHigh = ga.getOptions()[aIdx];
  ga.choose(aIdx); ga.proceed();
  const aOk = aStart === '4-1b' && aLow && !aLow.locked && aLow.risky && aLow.risky.rate === 70
    && aHigh && !aHigh.locked && !aHigh.risky && ga.eventId === '4-2' && ga.dev >= 3;
  if (aOk) { pass++; console.log('✔ 新路线 4-1b「稳住阵脚」：权势 23 转险招（70%）/ 24 直选 → 4-2'); }
  else { fail++; console.log('✘ 4-1b 新选项异常：' + JSON.stringify({ low: aLow && !!aLow.risky, ev: ga.eventId })); }

  // (b) 5-1「修书燕廷，走门人引荐」req 权势 T1(24)：达标可选 → mengjia flag、→ 5-2
  const gb = mkGame('normal', rngHigh);
  gb.randomOn = false; gb.start(); gb.enterChapter(5); gb.beginEvents(); gb.playCard(0);
  const bStart = gb.eventId; // '5-1'
  gb.attrs.quanshi = 23;
  const bLow = gb.getOptions().find(o => o.opt.t.indexOf('门人引荐') >= 0);
  gb.attrs.quanshi = 24;
  const bIdx = gb.getOptions().findIndex(o => o.opt.t.indexOf('门人引荐') >= 0);
  const bHigh = gb.getOptions()[bIdx];
  gb.choose(bIdx); gb.proceed();
  const bOk = bStart === '5-1' && bLow && !bLow.locked && bLow.risky && bLow.risky.rate === 70
    && bHigh && !bHigh.locked && !bHigh.risky && gb.flags.mengjia && gb.eventId === '5-2';
  if (bOk) { pass++; console.log('✔ 新路线 5-1「门人引荐」：权势 23 转险招 / 24 直选，置【mengjia】→ 5-2'); }
  else { fail++; console.log('✘ 5-1 门人引荐异常：' + JSON.stringify({ low: bLow && !!bLow.risky, flag: !!gb.flags.mengjia, ev: gb.eventId })); }

  // (c) 5-1「以使节实绩自通」req 政绩 T1(20)：达标可选 → mengjia flag、→ 5-2
  const gc = mkGame('normal', rngHigh);
  gc.randomOn = false; gc.start(); gc.enterChapter(5); gc.beginEvents(); gc.playCard(0);
  const cStart = gc.eventId; // '5-1'
  gc.attrs.zhengji = 19;
  const cLow = gc.getOptions().find(o => o.opt.t.indexOf('实绩自通') >= 0);
  gc.attrs.zhengji = 20;
  const cIdx = gc.getOptions().findIndex(o => o.opt.t.indexOf('实绩自通') >= 0);
  const cHigh = gc.getOptions()[cIdx];
  gc.choose(cIdx); gc.proceed();
  const cOk = cStart === '5-1' && cLow && !cLow.locked && cLow.risky && cLow.risky.rate === 70
    && cHigh && !cHigh.locked && !cHigh.risky && gc.flags.mengjia && gc.eventId === '5-2';
  if (cOk) { pass++; console.log('✔ 新路线 5-1「实绩自通」：政绩 19 转险招 / 20 直选，置【mengjia】→ 5-2'); }
  else { fail++; console.log('✘ 5-1 实绩自通异常：' + JSON.stringify({ low: cLow && !!cLow.risky, flag: !!gc.flags.mengjia, ev: gc.eventId })); }

  // (d) 4-2「修书报燕，以文寄意」req 学识 T1(54)：达标可选 → NEXT（章末结算页）
  const gd = mkGame('normal', rngHigh);
  gd.randomOn = false; gd.start(); gd.enterChapter(4); gd.eventId = '4-2';
  gd.attrs.caixue = 53; gd.attrs.zhengji = 19;
  gd.beginRounds(); gd.playCard(0);
  const dLow = gd.getOptions().find(o => o.opt.t.indexOf('修书报燕') >= 0);
  gd.attrs.caixue = 54; gd.attrs.zhengji = 20;
  const dIdx = gd.getOptions().findIndex(o => o.opt.t.indexOf('修书报燕') >= 0);
  const dHigh = gd.getOptions()[dIdx];
  gd.choose(dIdx);
  const rt = gd.proceed(); // to NEXT → 章末结算（四章无章末事件、偏离 0 无修正）
  const dOk = dLow && !dLow.locked && dLow.risky && dLow.risky.rate === 70
    && dHigh && !dHigh.locked && !dHigh.risky && rt && rt.type === 'summary' && gd.phase === 'summary';
  if (dOk) { pass++; console.log('✔ 新路线 4-2「修书报燕」：学识 53 转险招 / 54 直选 → NEXT（章末结算页）'); }
  else { fail++; console.log('✘ 4-2 修书报燕异常：' + JSON.stringify({ low: dLow && !!dLow.risky, rt: rt && rt.type, phase: gd.phase })); }

  // (e) 5-2「伏阙称臣」E3 条件变体：zhengji≥20（T1）→ E3/nengli「能吏归燕」；<20 → E3 本体
  const ge = mkGame('normal', rngHigh);
  ge.randomOn = false; ge.start(); ge.enterChapter(5); ge.eventId = '5-2';
  ge.attrs.zhengji = 20;
  ge.beginRounds(); ge.playCard(0);
  const eIdx = ge.getOptions().findIndex(o => o.opt.t.indexOf('伏阙称臣') >= 0);
  ge.choose(eIdx); ge.proceed();
  const ge2 = mkGame('normal', rngHigh);
  ge2.randomOn = false; ge2.start(); ge2.enterChapter(5); ge2.eventId = '5-2';
  ge2.attrs.zhengji = 19;
  ge2.beginRounds(); ge2.playCard(0);
  const eIdx2 = ge2.getOptions().findIndex(o => o.opt.t.indexOf('伏阙称臣') >= 0);
  ge2.choose(eIdx2); ge2.proceed();
  const eOk = ge.ending && ge.ending.id === 'E3' && ge.ending.variant === 'nengli' && ge.ending.name === '能吏归燕'
    && ge2.ending && ge2.ending.id === 'E3' && !ge2.ending.variant;
  if (eOk) { pass++; console.log('✔ 5-2 伏阙条件变体：政绩 20 → E3/nengli「能吏归燕」，19 → E3 本体'); }
  else { fail++; console.log('✘ 伏阙变体异常：' + JSON.stringify({ v20: ge.ending && ge.ending.variant, v19: ge2.ending && ge2.ending.variant })); }
}

/* ---------- 19. v3.0 契约：十维上限/池 80/结局 13 条/路线可达/结局规则优先级/事件幅度与判定 ---------- */
{
  const growth = ['tupo', 'wuli', 'caixue', 'moulue', 'shengwang', 'quanshi', 'zhengji', 'junxin'];
  const TARGET = { tupo: 35, wuli: 25, caixue: 35, moulue: 47, shengwang: 55, quanshi: 75, zhengji: 80, junxin: 70 };
  const initOk = growth.every(k => D.INIT[k] + TARGET[k] === 80);
  const attrsOk = D.ATTRS.length === 10 && !D.ATTRS.some(a => a.k === 'biancai')
    && D.ATTRS.every(a => a.max === (a.k === 'weiji' ? 100 : 80));
  const namesOk = D.ATTR_NAMES.biancai === '辩才' && D.ATTR_NAMES.caixue === '学识'
    && D.ATTR_NAMES.moulue === '韬略' && D.ATTR_NAMES.shengwang === '声望' && D.ATTR_NAMES.junxin === '知遇';
  const pool = {};
  D.ACTIONS.filter(a => !a.choice).forEach(a => Object.entries(a.eff.attrs || {}).forEach(([k, v]) => { if (v > 0) pool[k] = (pool[k] || 0) + v; }));
  const poolOk = growth.every(k => pool[k] === TARGET[k]);
  const noBiancai = !D.ACTIONS.some(a => JSON.stringify(a).indexOf('biancai') >= 0)
    && !D.CHAPTERS.some(c => JSON.stringify(c.events).indexOf('biancai') >= 0)
    && !D.RANDOM_EVENTS.some(e => JSON.stringify(e).indexOf('biancai') >= 0);
  const endingOk = Object.keys(D.ENDINGS).length === 16 && ['E9', 'E10', 'E11', 'E12', 'E13', 'E15', 'E16', 'E17'].every(id => {
    const e = D.ENDINGS[id];
    return e && e.name && e.seal && typeof e.cuncun === 'number' && typeof e.nitian === 'boolean' && e.brief && e.zhuan;
  });
  if (initOk && attrsOk && namesOk && poolOk && noBiancai && endingOk) { pass++; console.log('✔ v3.0 量纲：十维上限 80/危机 100；INIT+池=80（' + growth.map(k => D.INIT[k] + '/' + pool[k]).join(' ') + '）；ATTRS 无辩才而 ATTR_NAMES 兼容；结局 16 条（含三印）'); }
  else { fail++; console.log('✘ v3.0 量纲异常：' + JSON.stringify({ initOk, attrsOk, namesOk, pool, noBiancai, endings: Object.keys(D.ENDINGS).length })); }

  // 事件幅度与判定供给
  const evs = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
  D.RANDOM_EVENTS.forEach(e => evs.push(e));
  Object.values(D.CRISIS_EVENTS).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
  const dims = growth.concat(['caifu', 'weiji']);
  const reqs = {}, badEv = [];
  evs.forEach(e => (e.options || []).forEach(o => {
    Object.keys(o.req || {}).forEach(k => { if (dims.includes(k)) reqs[k] = (reqs[k] || 0) + 1; });
    const check = attrs => Object.entries(attrs || {}).forEach(([k, v]) => {
      if (!v) return;
      if (k === 'caifu') { if (v < 0 && ![-3, -8, -15, -30].includes(v)) badEv.push(e.id + ' caifu ' + v); return; }
      if (k === 'zg') return;
      if (k === 'weiji') { if (Math.abs(v) < 4 || Math.abs(v) > 30) badEv.push(e.id + ' weiji ' + v); return; }
      if (Math.abs(v) < 4 || Math.abs(v) > 18) badEv.push(e.id + ' ' + k + ' ' + v);
    });
    check(o.eff && o.eff.attrs);
    (o.eff && o.eff.condAttrs || []).forEach(c => check(c.attrs));
  }));
  D.ACTIONS.forEach(a => Object.keys(a.req || {}).forEach(k => { if (dims.includes(k)) reqs[k] = (reqs[k] || 0) + 1; }));
  const reqOk = growth.every(k => (reqs[k] || 0) >= 5);
  if (reqOk && badEv.length === 0) { pass++; console.log('✔ 事件幅度 ±4~18 且八维判定 ≥5：' + growth.map(k => k + '=' + (reqs[k] || 0)).join(' ')); }
  else { fail++; console.log('✘ 事件幅度/判定异常：' + JSON.stringify({ reqs, badEv: badEv.slice(0, 8) })); }

  // 遇刺四档（death + R-11）：dc=50、武力 60/50/40 三档与无门槛呼救
  const dth = D.CRISIS_EVENTS.death;
  const r11 = D.RANDOM_EVENTS.find(e => e.id === 'R-11');
  const four = ev => {
    const os = ev.options || [];
    return ev.dc === 50 && os.some(o => o.req && o.req.wuli === 60)
      && os.some(o => o.req && o.req.wuli === 50)
      && os.some(o => o.req && o.req.wuli === 40)
      && os.some(o => !o.req && o.t.indexOf('呼救') >= 0 && o.eff.attrs.weiji === 30);
  };
  if (four(dth) && four(r11)) { pass++; console.log('✔ 遇刺四档：death/R-11 均 dc=50，武力 60 反杀 / 50 负伤 / 40 重伤 / 无门槛呼救'); }
  else { fail++; console.log('✘ 遇刺四档异常：' + JSON.stringify({ death: four(dth), r11: four(r11) })); }

  // 结局规则优先级 + 路线可达（≥3）
  const reach = [];
  D.ROUTES.forEach(r => {
    const g = mkGame('normal', rngHigh); g.randomOn = false; g.start();
    Object.entries(r.need || {}).forEach(([k, t]) => { g.attrs[k] = g.tierValue(k, t) + 1; });
    Object.entries(r.avoid || {}).forEach(([k, t]) => { g.attrs[k] = Math.max(0, g.tierValue(k, t) - 1); });
    if (r.caifuPct != null) g.attrs.caifu = g.attrMax('caifu');
    const hits = g._matchRoutes();
    if (hits.indexOf(r.name) >= 0) reach.push(r.name);
  });
  const gp = mkGame('normal', rngHigh); gp.randomOn = false; gp.start();
  gp.dev = 50;
  Object.entries(D.ROUTES.find(r => r.name === '游侠').need).forEach(([k, t]) => { gp.attrs[k] = gp.tierValue(k, t) + 1; });
  gp.attrs.quanshi = 0;
  const routePick = gp._matchEndingRule();
  gp.attrs.weiji = 95;
  const crisisPick = gp._matchEndingRule();
  const ruleOk = routePick && routePick.ending === 'E9' && crisisPick && crisisPick.ending === 'E8' && crisisPick.variant === 'zuzhu';
  if (ruleOk && reach.length >= 3) { pass++; console.log('✔ ENDING_RULES 优先级：危机 90 的 pri0 兜底 E8/zuzhu 压过游侠 E9；路线可达 ' + reach.length + ' 条（' + reach.join('/') + '）'); }
  else { fail++; console.log('✘ 结局规则/路线异常：' + JSON.stringify({ routePick, crisisPick, reach })); }
}

/* ---------- 19b. 三枚延伸印结局：4-1「弃行」+ route → E15 归隐 / E16 江湖 / E17 富家 ---------- */
{
  const mk = () => { const g = mkGame('normal', rngHigh); g.randomOn = false; g.start(); g.dev = 30; g.flags.qixing = true; return g; };
  const setRoute = (g, name) => {
    const r = D.ROUTES.find(x => x.name === name);
    Object.entries(r.need || {}).forEach(([k, t]) => { g.attrs[k] = g.tierValue(k, t) + 1; });
    Object.entries(r.avoid || {}).forEach(([k, t]) => { g.attrs[k] = Math.max(0, g.tierValue(k, t) - 1); });
    if (r.caifuPct != null) g.attrs.caifu = g.attrMax('caifu');
  };
  const g1 = mk(); setRoute(g1, '名士'); g1.attrs.wuli = 0; g1.attrs.caifu = 0;
  const g2 = mk(); setRoute(g2, '游侠'); g2.attrs.caixue = 0; g2.attrs.moulue = 0; g2.attrs.caifu = 0;
  const g3 = mk(); setRoute(g3, '商贾'); g3.attrs.wuli = 0; g3.attrs.caixue = 0;
  const g0 = mk(); ['wuli', 'caixue', 'moulue', 'caifu', 'shengwang'].forEach(k => { g0.attrs[k] = 0; }); g0.attrs.quanshi = 0;
  const g4 = mk(); setRoute(g4, '名士'); g4.attrs.wuli = 0; g4.attrs.caifu = 0; g4.attrs.weiji = 95;
  const p1 = g1._matchEndingRule(), p2 = g2._matchEndingRule(), p3 = g3._matchEndingRule();
  const p0 = g0._matchEndingRule(), p4 = g4._matchEndingRule();
  const defOk = ['E15', 'E16', 'E17'].every(id => {
    const e = D.ENDINGS[id];
    return e && ['归隐', '江湖', '富家'].includes(e.seal) && e.cuncun > 0 && typeof e.nitian === 'boolean' && e.brief && e.zhuan;
  });
  const flagOk = !!D.CHAPTERS[4].events.find(e => e.id === '4-1').options.find(o => o.t === '弃行'
    && o.to && o.to.decide === true && o.eff && o.eff.flags && o.eff.flags.includes('qixing'));
  if (p1 && p1.ending === 'E15' && p2 && p2.ending === 'E16' && p3 && p3.ending === 'E17'
    && p0 === null && p4 && p4.ending === 'E8' && p4.variant === 'zuzhu' && defOk && flagOk) {
    pass++; console.log('✔ 三印结局：弃行+名士→E15 归隐 / 游侠→E16 江湖 / 商贾→E17 富家；无路线回落 E2；危机 90 仍压过新印');
  } else { fail++; console.log('✘ 三印结局异常：' + JSON.stringify({ p0, p1, p2, p3, p4, defOk, flagOk })); }
}


/* ---------- 20. v3.0 契约：每个事件至少一个无门槛兜底选项（险招失败/硬门槛全锁时不空转） ---------- */
{
  const evs = [];
  D.CHAPTERS.forEach(c => (c.events || []).forEach(e => evs.push(e)));
  (D.RANDOM_EVENTS || []).forEach(e => evs.push(e));
  Object.values(D.CRISIS_EVENTS).forEach(v => (Array.isArray(v) ? v : [v]).forEach(e => evs.push(e)));
  const noFallback = evs.filter(e => e && e.options && !e.options.some(o => !o.req)).map(e => e.id);
  if (noFallback.length === 0) { pass++; console.log('✔ 事件兜底：' + evs.length + ' 个事件均有无门槛选项（3-3 空手赴秦 / 4-1 不歌不别）'); }
  else { fail++; console.log('✘ 事件全部门槛锁定：' + noFallback.join('、')); }
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
