// 多音字重录批次工具(与 emit-batch.js 同用法):
//   node prot/revoice-poly.js               → 生成 .tmp/revoice/all.json(受影响切片清单+合并文本)
//   node prot/revoice-poly.js batch <start> <count> <n> → 写 b<n>.keys 并打印 payload
//   node prot/revoice-poly.js apply <n> <count>        → 按 b<n>.keys 重命名 rv<n>_* → 转 webm 覆盖 h5/voice-src
//
// 合并口径(与既有配音一致):段落间拉长停顿,每段文本前加句号「。」作静默起始;⟦⟧ 标记剔除。
// 展示文本不动,仅在送 TTS 的文本上做同音替换。
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const LUA = path.join(ROOT, "prot", "lua-data");
const SRC = path.join(ROOT, "h5", "voice-src");
const OUT = ".tmp/revoice";
const clean = (s) => String(s).replace(/⟦|⟧/g, "");

// 同音替换表(长的在前,避免子串遮蔽)。scoped=限定剧本的替换(防止误伤同形异读)。
const SUBS = [
  ["呜呜咽咽", "呜呜叶叶"],
  ["呼韩邪", "呼韩耶"], ["单于庭", "蝉于庭"], ["单于", "蝉于"], ["阏氏", "烟支"],
  // 「将」读 jiàng(动词“率领”)的全部变体;「自将军以下」的将军是名词,先占位保护
  ["自将军以下", ""], ["自将", "自绛"], ["将百万", "绛百万"],
  ["将三十万", "绛三十万"], ["将五万骑", "绛五万骑"], ["将万骑", "绛万骑"],
  ["将四千骑", "绛四千骑"], ["将四万骑", "绛四万骑"], ["将万余", "绛万余"], ["将兵", "绛兵"],
  ["", "自将军以下"],
  // 「燕」读 yān(燕国义);先占位保护「燕雀」(yàn què 鸟名)与「燕私」(yàn sī 安闲)
  ["燕雀", ""], ["燕私", ""], ["燕", "烟"], ["", "燕雀"], ["", "燕私"],
  ["会稽", "快集"], ["屏退", "饼退"], ["阿房", "娥旁"],
  ["给事", "己事"], ["传曰", "撰曰"], ["裨将", "皮将"], ["嫪毐", "涝矮"],
  ["盖聂", "葛聂"], ["赵食其", "赵异基"], ["饮马", "印马"], ["百乘", "百胜"],
  ["箪食壶浆", "箪似壶浆"], ["曾孙", "增孙"], ["弱冠", "弱贯"], ["没入", "墨入"],
  ["供给", "公挤"], ["自给", "自挤"], ["呜咽", "呜叶"], ["记载", "记宰"],
  // 「好」读 hào 的替换(按复核清单+二次扩充;长的在前防子串遮蔽)
  ["性好学", "性浩学"], ["好大喜功", "耗大喜功"], ["好奇计", "耗奇计"],
  ["好奇", "郝奇"], // dongfangshuo「有好奇」/huatuo「医者的好奇」;好奇计已被上条先替
  ["好神仙", "耗神仙"],
  ["好读书", "耗读书"], ["好带刀剑", "耗带刀剑"], ["好黄老", "耗黄老"],
  ["好儒", "耗儒"], ["好之", "耗之"], ["好微行", "耗微行"], ["好游猎", "耗游猎"],
  ["好施与", "耗施与"], ["好为大言", "耗为大言"], ["好《谷梁》", "耗《谷梁》"],
  { from: "好酒", to: "耗酒", scen: "liuche" }, // 仅刘彻结局 E16;jingke「三坛好酒」读 hǎo 不能动
];
function applySubs(text, scen) {
  let t = text;
  for (const s of SUBS) {
    const from = Array.isArray(s) ? s[0] : s.from;
    const to = Array.isArray(s) ? s[1] : s.to;
    const scoped = Array.isArray(s) ? null : s.scen;
    if (scoped && scoped !== scen) continue;
    t = t.split(from).join(to);
  }
  return t;
}

// 由 lua-data 推导全部配音切片的合并文本
function buildClips() {
  const clips = []; // {clip, scen, dir, text}
  for (const f of fs.readdirSync(LUA).filter((x) => x.endsWith(".json"))) {
    const sid = path.basename(f, ".json");
    const d = JSON.parse(fs.readFileSync(path.join(LUA, f), "utf8"));
    const merge = (segs) => segs.map((s) => "。" + clean(s)).join("\n");

    for (const ch of d.CHAPTERS || []) {
      if ((ch.intro || []).length) clips.push({ clip: "intro", scen: sid, dir: ch.id, text: merge(ch.intro) });
      for (const e of [...(ch.events || []), ...(ch.endEvents || [])]) {
        if ((e.segs || []).length) clips.push({ clip: e.id, scen: sid, dir: ch.id, text: merge(e.segs) });
      }
    }
    for (const a of d.ACTIONS || []) {
      if (!a || !a.choice) continue;
      if ((a.choice.segs || []).length) clips.push({ clip: `choice_${a.id}`, scen: sid, dir: "_shared", text: merge(a.choice.segs) });
      (a.choice.options || []).forEach((o, i) => {
        if (o && o.res) clips.push({ clip: `choice_${a.id}_o${i + 1}`, scen: sid, dir: "_shared", text: clean(o.res) });
      });
    }
    const E = d.ENDINGS || {};
    for (const k of Object.keys(E)) {
      if (E[k].zhuan) clips.push({ clip: `ending_${k}`, scen: sid, dir: "_shared", text: clean(E[k].zhuan) });
      for (const vk of Object.keys(E[k].variants || {})) {
        if (E[k].variants[vk].zhuan) clips.push({ clip: `ending_${k}_${vk}`, scen: sid, dir: "_shared", text: clean(E[k].variants[vk].zhuan) });
      }
    }
    const CE = d.CRISIS_EVENTS || {};
    const groups = [];
    if (Array.isArray(CE.plots)) groups.push(...CE.plots);
    if (CE.death) groups.push(CE.death);
    if (CE.qingsuan) groups.push(CE.qingsuan);
    for (const c of groups) {
      if ((c.segs || []).length) clips.push({ clip: `crisis_${c.id}`, scen: sid, dir: "_shared", text: merge(c.segs) });
      (c.options || []).forEach((o, i) => {
        if (o && o.res) clips.push({ clip: `crisis_${c.id}_o${i + 1}`, scen: sid, dir: "_shared", text: clean(o.res) });
      });
    }
    (d.CORRECTIONS || []).forEach((c, i) => {
      if ((c.segs || []).length) clips.push({ clip: `corr_${i}`, scen: sid, dir: "_shared", text: merge(c.segs) });
    });
  }
  return clips;
}

const all = buildClips();
const affected = [];
for (const c of all) {
  const tts = applySubs(c.text, c.scen);
  if (tts !== c.text) {
    // 源文件必须存在(避免给从未配音的切片新增音频)
    const f = path.join(SRC, c.scen, c.dir, c.clip + ".webm");
    if (fs.existsSync(f)) affected.push({ ...c, tts, file: f });
    else console.log("WARN 无源文件,跳过:", `${c.scen}/${c.dir}/${c.clip}`);
  }
}
affected.sort((a, b) => (a.scen + "/" + a.dir + "/" + a.clip).localeCompare(b.scen + "/" + b.dir + "/" + b.clip));

if (process.argv[2] === "batch") {
  const list = JSON.parse(fs.readFileSync(fs.existsSync(`${OUT}/work.json`) ? `${OUT}/work.json` : `${OUT}/all.json`, "utf8"));
  const start = parseInt(process.argv[3] || "0", 10);
  const count = parseInt(process.argv[4] || "20", 10);
  const n = process.argv[5] || "0";
  const slice = list.slice(start, start + count);
  fs.writeFileSync(`${OUT}/b${n}.keys`, slice.map((it) => `${it.scen}/${it.dir}/${it.clip}`).join("\n"));
  // 同批内音色必须一致,否则拆批(调用方按 printed 提示操作)
  const voices = new Set(slice.map((it) => it.voice));
  if (voices.size > 1) { console.log("ERROR: 批次内音色混杂,请按 voice 边界切批"); process.exit(1); }
  const payload = slice.map((it) => ({ character_name: it.voice, text: it.tts }));
  console.log("COUNT:" + slice.length);
  console.log("PAYLOAD:" + JSON.stringify(payload));
  process.exit(0);
}

if (process.argv[2] === "apply") {
  const n = process.argv[3];
  const count = parseInt(process.argv[4], 10);
  const keys = fs.readFileSync(`${OUT}/b${n}.keys`, "utf8").trim().split("\n");
  const dir = "assets/audio/voice";
  const allFiles = fs.readdirSync(dir);
  const findSrc = (i) => allFiles.find((f) => f.startsWith(`rv${n}_${i}_`) || f.startsWith(`rv${n}0_${i}_`)
    || new RegExp(`^rv${n}\\d*_${i}_`).test(f));
  let ok = 0;
  const miss = [];
  for (let i = 1; i <= count; i++) {
    const fname = findSrc(i);
    if (!fname) { miss.push(i); continue; }
    const ogg = `${dir}/revoice_${keys[i - 1].replace(/\//g, "_")}.ogg`;
    fs.renameSync(`${dir}/${fname}`, ogg);
    if (fs.existsSync(`${dir}/${fname}.meta`)) fs.renameSync(`${dir}/${fname}.meta`, ogg + ".meta");
    ok++;
  }
  console.log(`batch ${n}: renamed ${ok}/${count}` + (miss.length ? ` MISSING idx: ${miss.join(",")}` : ""));
  process.exit(0);
}

fs.mkdirSync(OUT, { recursive: true });
const withVoice = affected.map((c) => ({ ...c, voice: c.scen === "wangzhaojun" ? "说书人D" : "说书人C" }));
fs.writeFileSync(`${OUT}/all.json`, JSON.stringify(withVoice.map(({ file, ...rest }) => rest), null, 2));
const byVoice = {};
const byScen = {};
let chars = 0;
for (const c of withVoice) {
  byVoice[c.voice] = (byVoice[c.voice] || 0) + 1;
  byScen[c.scen] = (byScen[c.scen] || 0) + 1;
  chars += c.tts.length;
}
console.log("affected clips:", withVoice.length, "chars:", chars);
console.log("by voice:", JSON.stringify(byVoice));
console.log("by scen:", JSON.stringify(byScen));
