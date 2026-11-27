/* prot/*-data.js 再生成器：prot/lua-data/<scen>.json → prot/<scen>-data.js
 * 背景：剧本回灌（import-script-md.js）只更新 lua-data/*.json（现役数据真源），
 * JS 侧数据文件不会自动跟进，游戏里跑的就是旧数据。
 * 本工具把 json 内容以 JS 字面量嵌入原 UMD 包装（全局变量名与历史文件一致），
 * 生成后用键序无关的 canon 对拍验证 require(new) 与 json 全等。
 * 用法: node sync-data-js.js [scen...]   （不带参数则重生全部「已有 JS 产物」的剧本；
 *        带参数则强制生成，可用于给新剧本首次建产物）
 *
 * 2026-10-21:Lua 引擎版下线后,这条链是**唯一**的生成方向
 * (prot/lua-data/*.json → prot/*-data.js);门禁见 prot/verify-data-js.js。
 */
const fs = require('fs');
const path = require('path');
const { P } = require('./paths');

/* 目标集合（2026-11-26 改为动态扫描）：此前 MAP 硬编码五本，新增剧本要记得改两处清单
 * （这里 + verify-data-js.js），漏改就静默分叉。现在命名推导与剧本全集都来自 paths.js：
 *   · 不带参数：只重生「磁盘上已有 JS 产物」的剧本——保持「只为被 Node 测试消费的
 *     剧本生成产物」的现状，不会替 12 本现役剧本凭空新建 7 个无人消费的文件；
 *   · 带参数：强制生成（含首次给新剧本建产物），文件名按 <scen>-data.js 推导。 */
const argvScens = process.argv.slice(2);
const targets = (argvScens.length ? argvScens : P.allScenarios())
  .map((scen) => ({ scen, ...P.scenNaming(scen) }))
  .filter((t) => argvScens.length ? true : fs.existsSync(path.join(P.PROT, t.file)));

function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

// 提取旧文件首个块注释作为头部保留（剧本说明）
function headComment(oldText) {
  const m = oldText.match(/^\/\*[\s\S]*?\*\//);
  return m ? m[0] : '';
}

let fail = 0;
for (const { scen, file, global: gname } of targets) {
  const jsonPath = path.join(P.PROT_LUA_DATA, scen + '.json');
  const jsPath = path.join(P.PROT, file);
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  // 漂亮打印嵌入；转义 U+2028/U+2029（ES2019 前字符串字面量非法字符）
  const body = JSON.stringify(data, null, 2)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const head = fs.existsSync(jsPath) ? headComment(fs.readFileSync(jsPath, 'utf8')) : '';
  const out = (head ? head + '\n' : '') +
    '/* 本文件由 sync-data-js.js 从 prot/lua-data/' + scen + '.json 再生成，请勿手改。 */\n' +
    '(function (root, factory) {\n' +
    "  if (typeof module !== 'undefined' && module.exports) module.exports = factory();\n" +
    '  else root.' + gname + ' = factory();\n' +
    "})(typeof self !== 'undefined' ? self : this, function () {\n" +
    '  return ' + body + ';\n' +
    '});\n';

  fs.writeFileSync(jsPath, out);

  // 对拍：require 新文件，与 json 做键序无关全等比较
  delete require.cache[require.resolve(jsPath)];
  const back = require(jsPath);
  const ok = canon(back) === canon(data);
  console.log(scen.padEnd(10), '->', file, ok ? 'OK' : 'MISMATCH', '(' + out.length + ' bytes)');
  if (!ok) fail = 1;
}
process.exit(fail);
