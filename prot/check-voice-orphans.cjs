// 一次性核查:按 voice.ts 的命名口径,从 prot/lua-data/*.json 推导应有切片,
// 与 h5/voice-src/ 下的实际文件双向 diff,列出孤儿(有文件无引用)。
// (2026-11-30 CDN 改版:配音源从 h5/src/assets/voice/ 挪到 h5/voice-src/,只进 pack 不进 H5 包)
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LUA = path.join(ROOT, 'prot', 'lua-data');
const VOICE = path.join(ROOT, 'h5', 'voice-src');

const expected = new Set(); // "scen/dir/clip"
for (const f of fs.readdirSync(LUA).filter((x) => x.endsWith('.json'))) {
  const sid = path.basename(f, '.json');
  const d = JSON.parse(fs.readFileSync(path.join(LUA, f), 'utf8'));

  for (const ch of d.CHAPTERS || []) {
    if ((ch.intro || []).length) expected.add(`${sid}/${ch.id}/intro`);
    for (const e of [...(ch.events || []), ...(ch.endEvents || [])]) {
      if ((e.segs || []).length) expected.add(`${sid}/${ch.id}/${e.id}`);
    }
  }

  for (const a of d.ACTIONS || []) {
    if (!a || !a.choice) continue;
    if ((a.choice.segs || []).length) expected.add(`${sid}/_shared/choice_${a.id}`);
    (a.choice.options || []).forEach((o, i) => {
      if (o && o.res) expected.add(`${sid}/_shared/choice_${a.id}_o${i + 1}`);
    });
  }

  const E = d.ENDINGS || {};
  for (const k of Object.keys(E)) {
    if (E[k].zhuan) expected.add(`${sid}/_shared/ending_${k}`);
    for (const vk of Object.keys(E[k].variants || {})) {
      if (E[k].variants[vk].zhuan) expected.add(`${sid}/_shared/ending_${k}_${vk}`);
    }
  }

  const CE = d.CRISIS_EVENTS || {};
  const groups = [];
  if (Array.isArray(CE.plots)) groups.push(...CE.plots);
  if (CE.death) groups.push(CE.death);
  if (CE.qingsuan) groups.push(CE.qingsuan);
  for (const c of groups) {
    if ((c.segs || []).length) expected.add(`${sid}/_shared/crisis_${c.id}`);
    (c.options || []).forEach((o, i) => {
      if (o && o.res) expected.add(`${sid}/_shared/crisis_${c.id}_o${i + 1}`);
    });
  }

  (d.CORRECTIONS || []).forEach((c, i) => {
    if ((c.segs || []).length) expected.add(`${sid}/_shared/corr_${i}`);
  });
}

const actual = [];
for (const scen of fs.readdirSync(VOICE)) {
  const sp = path.join(VOICE, scen);
  if (!fs.statSync(sp).isDirectory()) continue;
  for (const dir of fs.readdirSync(sp)) {
    const dp = path.join(sp, dir);
    if (!fs.statSync(dp).isDirectory()) continue;
    for (const f of fs.readdirSync(dp).filter((x) => x.endsWith('.webm'))) {
      actual.push({ key: `${scen}/${dir}/${f.replace(/\.webm$/, '')}`, file: path.join(dp, f) });
    }
  }
}

const expKeys = new Set(expected);
const orphans = actual.filter((a) => !expKeys.has(a.key));
const missing = [...expected].filter((k) => !actual.some((a) => a.key === k));

let orphanBytes = 0;
for (const o of orphans) orphanBytes += fs.statSync(o.file).size;

console.log(`应有切片: ${expected.size}`);
console.log(`实际文件: ${actual.length}`);
console.log(`孤儿(有文件无引用): ${orphans.length} 个, ${(orphanBytes / 1048576).toFixed(1)} MB`);
const byScen = {};
for (const o of orphans) {
  const s = o.key.split('/')[0];
  byScen[s] = (byScen[s] || 0) + 1;
}
console.log('孤儿按剧本:', JSON.stringify(byScen));
console.log('孤儿样例:', orphans.slice(0, 15).map((o) => o.key));
console.log(`缺失(有引用无文件): ${missing.length} 个`);
console.log('缺失样例:', missing.slice(0, 10));
