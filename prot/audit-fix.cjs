/* 全剧本「卡叙事前提 vs 分支 flag」审计修复(2026-11-02)
 * 对 9 个剧本 JSON 施加:行动卡 req 门控 + 必要的事件 flag 埋点。
 * 幂等:重复执行结果相同。执行后需跑 sync-data-js.js 同步镜像。
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'lua-data');
// 压缩单行 JSON 的剧本(写回不缩进);其余按 2 空格缩进写回
const COMPACT = new Set(['chensheng', 'hanxin', 'xiangyu', 'lisi', 'liuche', 'huoqubing']);

function load(id) { return JSON.parse(fs.readFileSync(path.join(DIR, id + '.json'), 'utf8')); }
function save(id, d) {
  const pretty = !COMPACT.has(id);
  fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(d, null, pretty ? 2 : 0) + (pretty ? '\n' : ''));
}
function ev(d, chIdx, evId) {
  const e = d.CHAPTERS[chIdx].events.find((x) => x.id === evId);
  if (!e) throw new Error('event not found: ch' + chIdx + ' ' + evId);
  return e;
}
function addFlag(option, flag) {
  option.eff = option.eff || {};
  option.eff.flags = option.eff.flags || [];
  if (!option.eff.flags.includes(flag)) option.eff.flags.push(flag);
}
function gate(d, actId, addReq) {
  const a = d.ACTIONS.find((x) => x.id === actId);
  if (!a) throw new Error('action not found: ' + actId);
  a.req = Object.assign({}, a.req || {}, addReq);
}

const changes = [];
function log(msg) { changes.push(msg); }

/* ---- chensheng: 称王分支 ---- */
{
  const d = load('chensheng');
  addFlag(ev(d, 3, '3-1').options[0], 'chengwang'); // 自立为王,号张楚
  for (const id of ['CS-ACT-46', 'CS-ACT-71', 'CS-ACT-72', 'CS-ACT-76']) gate(d, id, { flag: 'chengwang' });
  save('chensheng', d); log('chensheng: +chengwang 埋点(3-1[0]);46/71/72/76 gate');
}
/* ---- hanxin: 滕公救命 / 背水阵 ---- */
{
  const d = load('hanxin');
  addFlag(ev(d, 4, '4-1').options[0], 'beishui'); // 背水一战
  gate(d, 'HX-ACT-69', { flag: 'tenggong' });
  gate(d, 'HX-ACT-71', { flag: 'beishui' });
  gate(d, 'HX-ACT-72', { flag: 'beishui', anyflag: ['zuoche'] });
  save('hanxin', d); log('hanxin: +beishui 埋点(4-1[0]);69/71/72 gate');
}
/* ---- xiangyu: 观舆驾 / 破釜 / 坑降 / 鸿门纵刘 ---- */
{
  const d = load('xiangyu');
  addFlag(ev(d, 0, '0-1').options[2], 'yujia'); // 观始皇渡浙江
  gate(d, 'XY-ACT-65', { flag: 'yujia' });
  gate(d, 'XY-ACT-69', { flag: 'pofu' });
  gate(d, 'XY-ACT-71', { flag: 'kengzu' });
  gate(d, 'XY-ACT-72', { flag: 'zongliu', anyflag: ['fanzeng'] });
  save('xiangyu', d); log('xiangyu: +yujia 埋点(0-1[2]);65/69/71/72 gate');
}
/* ---- lisi: 焚书(沉默亦焚) ---- */
{
  const d = load('lisi');
  addFlag(ev(d, 4, '4-5').options[2], 'wu_fenshu'); // 沉默不表态→嬴政替你作了主,焚
  gate(d, 'ACT-73', { flag: 'wu_fenshu' });
  save('lisi', d); log('lisi: +wu_fenshu 埋点(4-5[2]);ACT-73 gate');
}
/* ---- liuche: 还利于民 / 罢绣衣直指 ---- */
{
  const d = load('liuche');
  addFlag(ev(d, 4, '4-3').options[2], 'huanyu'); // 还利于民,罢山海之禁
  gate(d, 'LC-ACT-80', { notflag: 'ba-chong' });
  for (const id of ['LC-ACT-38', 'LC-ACT-41', 'LC-ACT-83']) gate(d, id, { notflag: 'huanyu' });
  save('liuche', d); log('liuche: +huanyu 埋点(4-3[2]);80/38/41/83 gate');
}
/* ---- huoqubing: 八百骑 / 封狼居胥 ---- */
{
  const d = load('huoqubing');
  gate(d, 'HQB-ACT-67', { flag: 'babaiqi' });
  gate(d, 'HQB-ACT-71', { flag: 'langju' });
  save('huoqubing', d); log('huoqubing: 67/71 gate');
}
/* ---- wangmang: 符命 ---- */
{
  const d = load('wangmang');
  gate(d, 'WM-ACT-37', { flag: 'jinkui' });
  save('wangmang', d); log('wangmang: WM-ACT-37 gate');
}
/* ---- huatuo: 许狱线 / 归乡线 / 弟子线 ---- */
{
  const d = load('huatuo');
  const ev51 = ev(d, 5, '5-1'); // 收付许狱
  ev51.options.forEach((o) => addFlag(o, 'xiayu'));
  for (const id of ['HT-ACT-51', 'HT-ACT-52', 'HT-ACT-53', 'HT-ACT-54', 'HT-ACT-55', 'HT-ACT-56', 'HT-ACT-57', 'HT-ACT-58', 'HT-ACT-70'])
    gate(d, id, { flag: 'xiayu' });
  gate(d, 'HT-ACT-82', { anyflag: ['liuxu', 'fanxu'] });
  for (const id of ['HT-ACT-42', 'HT-ACT-44', 'HT-ACT-45', 'HT-ACT-46', 'HT-ACT-47', 'HT-ACT-49', 'HT-ACT-68', 'HT-ACT-69'])
    gate(d, id, { flag: 'guiqi' });
  gate(d, 'HT-ACT-27', { flag: 'dizi' });
  gate(d, 'HT-ACT-64', { flag: 'dizi' });
  save('huatuo', d); log('huatuo: +xiayu 埋点(5-1 三选项);19 张卡 gate');
}
/* ---- dongfangshuo: 侏儒谢仪 / 第三疏 / 免官 ---- */
{
  const d = load('dongfangshuo');
  gate(d, 'DFS-ACT-30', { flag: 'zhuru' });
  gate(d, 'DFS-ACT-42', { flag: 'jianlin' });
  gate(d, 'DFS-ACT-54', { flag: 'mianshu' });
  gate(d, 'DFS-ACT-55', { flag: 'mianshu' });
  save('dongfangshuo', d); log('dongfangshuo: 30/42/54/55 gate');
}

console.log(changes.join('\n'));
console.log('OK: 9 个剧本已修复');
