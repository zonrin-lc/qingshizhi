// 全剧本「卡叙事前提 vs 分支 flag」审计提取器
// 用法: node audit-extract.cjs <scenarioId>
// 输出: 1) flag 埋点清单(flag -> 设置处) 2) 有 flag 门控的卡 3) 无 flag 门控的卡
const fs = require('fs');
const path = require('path');
const id = process.argv[2];
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'lua-data', id + '.json'), 'utf8'));

// ---- 1) flag 埋点:扫所有章节事件选项的 eff.flags ----
const flagSetters = {}; // flag -> [{ch, chTitle, evId, evTitle, optIdx, optText}]
function walkEvents(events, chIdx, chTitle) {
  (events || []).forEach((ev) => {
    (ev.options || []).forEach((opt, oi) => {
      const flags = opt.eff && opt.eff.flags;
      if (Array.isArray(flags)) {
        for (const f of flags) {
          (flagSetters[f] = flagSetters[f] || []).push({
            ch: chIdx + 1, chTitle, evId: ev.id, evTitle: ev.title || ev.name || '',
            optIdx: oi, optText: (opt.t || opt.text || opt.label || opt.name || '').slice(0, 60),
          });
        }
      }
    });
    // 递归子结构(链式 to / 分支数组)
    if (Array.isArray(ev.next)) walkEvents(ev.next, chIdx, chTitle);
    (ev.options || []).forEach((opt) => {
      if (Array.isArray(opt.next)) walkEvents(opt.next, chIdx, chTitle);
    });
  });
}
(data.CHAPTERS || []).forEach((ch, ci) => {
  walkEvents(ch.events, ci, ch.title);
  (ch.mutations || []).forEach((m) => {
    if (m.flag) {
      (flagSetters[m.flag] = flagSetters[m.flag] || []).push({
        ch: ci + 1, chTitle: ch.title, evId: '(mutation)', evTitle: (m.note || '').slice(0, 40),
        optIdx: '-', optText: 'if=' + JSON.stringify(m.if || {}),
      });
    }
  });
});

// 事件里对 flag 的消费(req/when 等)——帮助判断 flag 语义与既有用法
const flagConsumers = [];
function scanReq(obj, p) {
  if (obj && typeof obj === 'object') {
    if (obj.req && typeof obj.req === 'object') {
      const r = obj.req;
      if (r.flag || r.anyflag || r.notflag) flagConsumers.push({ at: p, req: JSON.stringify(r) });
    }
    for (const k of Object.keys(obj)) {
      if (k !== 'ACTIONS') scanReq(obj[k], p + '.' + k);
    }
  }
}
scanReq({ CHAPTERS: data.CHAPTERS, RANDOM_EVENTS: data.RANDOM_EVENTS, CRISIS_EVENTS: data.CRISIS_EVENTS }, 'root');

console.log('================ ' + id + ' ================');
console.log('--- FLAG 埋点(' + Object.keys(flagSetters).length + ' 个)---');
for (const f of Object.keys(flagSetters).sort()) {
  for (const s of flagSetters[f]) {
    console.log(`  ${f}  <= 第${s.ch}章「${s.chTitle}」事件${s.evId}「${s.evTitle}」选项${s.optIdx}: ${s.optText}`);
  }
}
console.log('--- 非卡 flag 消费处 ---');
for (const c of flagConsumers) console.log('  ' + c.at + '  req=' + c.req);

// ---- 2) 行动卡 ----
const acts = data.ACTIONS || [];
const gated = acts.filter((a) => a.req && (a.req.flag || a.req.anyflag || a.req.notflag));
const ungated = acts.filter((a) => !(a.req && (a.req.flag || a.req.anyflag || a.req.notflag)));
console.log('--- 有 flag 门控的卡(' + gated.length + ')---');
for (const a of gated) console.log(`  ${a.id} ${a.name} | ${a.desc} | req=${JSON.stringify(a.req)}`);
console.log('--- 无 flag 门控的卡(' + ungated.length + ')---');
for (const a of ungated) console.log(`  ${a.id} ${a.name} | ${a.desc} | ch=${JSON.stringify(a.chapters)}${a.req ? ' | req=' + JSON.stringify(a.req) : ''}`);
