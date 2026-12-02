// 多音字发音风险扫描:从 prot/lua-data/*.json 抽取全部配音源文本,
// 找出里面的「多音字高发字」并输出上下文,供人工(或 ASR)复核。
//
// 输出:prot/voice-poly-report.json
//   [{scen, where, text, hits:[{ch, at, ctx}]}]
// ctx 是该字前后各 ~14 字的窗口。
const fs = require('fs');
const path = require('path');

const LUA = path.join(__dirname, 'lua-data');

// 高发多音字名单(只列会在古文/史评文本里真正有两读的字,白话单读字不收)
// 值为该字的常见读法,仅作报告参考,判断在人工复核阶段做。
const POLY = {
  '说': ['shuo', 'shui'], '乐': ['le', 'yue'], '长': ['chang', 'zhang'],
  '重': ['zhong', 'chong'], '还': ['hai', 'huan'], '为': ['wei2', 'wei4'],
  '朝': ['zhao', 'chao'], '少': ['shao3', 'shao4'], '难': ['nan2', 'nan4'],
  '相': ['xiang1', 'xiang4'], '当': ['dang1', 'dang4'], '传': ['chuan', 'zhuan'],
  '冠': ['guan1', 'guan4'], '数': ['shu4', 'shu3', 'shuo4'], '好': ['hao3', 'hao4'],
  '将': ['jiang1', 'jiang4'], '行': ['xing', 'hang'], '曾': ['ceng', 'zeng'],
  '会': ['hui', 'kuai'], '便': ['bian', 'pian'], '强': ['qiang2', 'qiang3', 'jiang4'],
  '兴': ['xing1', 'xing4'], '论': ['lun', 'lun2'], '任': ['ren4', 'ren2'],
  '处': ['chu3', 'chu4'], '应': ['ying1', 'ying4'], '藏': ['cang', 'zang'],
  '称': ['cheng', 'chen'], '弹': ['dan', 'tan'], '调': ['diao', 'tiao'],
  '度': ['du', 'duo'], '恶': ['e', 'wu'], '发': ['fa1', 'fa4'], '分': ['fen1', 'fen4'],
  '干': ['gan1', 'gan4'], '更': ['geng1', 'geng4'], '和': ['he2', 'he4', 'huo'],
  '荷': ['he2', 'he4'], '华': ['hua2', 'hua4'], '假': ['jia3', 'jia4'],
  '角': ['jiao', 'jue'], '觉': ['jiao', 'jue'], '看': ['kan1', 'kan4'],
  '空': ['kong1', 'kong4'], '量': ['liang2', 'liang4'], '笼': ['long2', 'long3'],
  '露': ['lu', 'lou'], '没': ['mei', 'mo'], '闷': ['men1', 'men4'],
  '模': ['mo2', 'mu2'], '宁': ['ning2', 'ning4'], '胖': ['pang', 'pan'],
  '炮': ['pao', 'pao2'], '曲': ['qu1', 'qu3'], '省': ['sheng', 'xing'],
  '什': ['shen', 'shi'], '食': ['shi2', 'si4'], '衰': ['shuai', 'cui'],
  '踏': ['ta', 'ta1'], '挑': ['tiao1', 'tiao3'], '吐': ['tu3', 'tu4'],
  '校': ['xiao', 'jiao'], '血': ['xue', 'xie'], '燕': ['yan4', 'yan1'],
  '咽': ['yan', 'ye'], '与': ['yu3', 'yu4'], '予': ['yu3', 'yu2'],
  '扎': ['zha', 'za'], '折': ['zhe', 'she'], '正': ['zheng', 'zheng1'],
  '中': ['zhong1', 'zhong4'], '种': ['zhong3', 'zhong4'], '转': ['zhuan3', 'zhuan4'],
  '着': ['zhe', 'zhuo', 'zhao'], '卒': ['zu', 'cu'], '钻': ['zuan1', 'zuan4'],
  '作': ['zuo', 'zuo1'], '间': ['jian1', 'jian4'], '观': ['guan1', 'guan4'],
  '奔': ['ben1', 'ben4'], '卜': ['bu', 'bo'], '差': ['cha', 'chai'],
  '乘': ['cheng2', 'sheng4'], '盛': ['sheng4', 'cheng2'], '仇': ['chou', 'qiu'],
  '畜': ['chu4', 'xu4'], '答': ['da', 'da1'], '大': ['da', 'dai'],
  '逮': ['dai', 'dai4'], '单': ['dan', 'shan', 'chan'], '叨': ['dao', 'tao'],
  '蹬': ['deng', 'deng4'], '翟': ['di', 'zhai'], '蒂': ['di', 'di4'],
  '都': ['dou', 'du'], '读': ['du', 'dou'], '度2': ['du', 'duo'],
  '番': ['fan', 'po'], '否': ['fou', 'pi'], '夫': ['fu', 'fu2'],
  '盖': ['gai', 'ge'], '膏': ['gao', 'gao4'], '革': ['ge', 'ji'],
  '给': ['gei', 'ji'], '供': ['gong1', 'gong4'], '勾': ['gou', 'gou4'],
  '估': ['gu', 'gu4'], '骨': ['gu', 'gu1'], '括': ['kuo', 'gua'],
  '汗': ['han', 'han2'], '吭': ['hang', 'keng'], '号': ['hao', 'hao2'],
  '喝': ['he', 'he4'], '横': ['heng', 'heng4'], '虹': ['hong', 'jiang'],
  '混': ['hun', 'hun4'], '豁': ['huo', 'huo4'], '奇': ['qi', 'ji'],
  '缉': ['ji', 'qi'], '茄': ['jia', 'qie'], '槛': ['jian', 'kan'],
  '矜': ['jin', 'qin'], '据': ['ju', 'ju1'], '卡': ['ka', 'qia'],
  '壳': ['ke', 'qiao'], '溃': ['kui', 'hui'], '蓝': ['lan', 'lan2'],
  '烙': ['lao', 'luo'], '棱': ['leng', 'ling'], '撩': ['liao', 'liao2'],
  '溜': ['liu', 'liu4'], '纶': ['lun', 'guan'], '埋': ['mai', 'man'],
  '蔓': ['man', 'wan'], '糜': ['mi', 'mei'], '缪': ['miao', 'mou'],
  '莫': ['mo', 'mo4'], '粘': ['nian', 'zhan'], '屏': ['ping', 'bing'],
  '迫': ['po', 'pai'], '朴': ['pu', 'po'], '栖': ['qi', 'xi'],
  '荨': ['qian', 'xun'], '悄': ['qiao', 'qiao3'], '雀': ['que', 'qiao'],
  '塞': ['sai', 'se'], '散': ['san', 'san3'], '丧': ['sang', 'sang4'],
  '扫': ['sao', 'sao4'], '杀': ['sha', 'sha4'], '折2': ['zhe', 'she'],
  '舍': ['she', 'she4'], '识': ['shi', 'zhi'], '熟': ['shu', 'shou'],
  '似': ['si', 'shi'], '宿': ['su', 'xiu'], '遂': ['sui', 'sui2'],
  '苔': ['tai', 'tai2'], '汤': ['tang', 'shang'], '提': ['ti', 'di'],
  '通': ['tong', 'tong4'], '同': ['tong', 'tong4'], '委': ['wei', 'wei1'],
  '乌': ['wu', 'wu4'], '洗': ['xi', 'xian'], '系': ['xi', 'ji'],
  '鲜': ['xian', 'xian3'], '纤': ['xian', 'qian'], '相2': ['xiang', 'xiang2'],
  '削': ['xue', 'xiao'], '旋': ['xuan', 'xuan4'], '哑': ['ya', 'ya1'],
  '殷': ['yin', 'yan'], '饮': ['yin', 'yin4'], '佣': ['yong', 'yong4'],
  '雨': ['yu', 'yu4'], '缘': ['yuan', 'yuan4'], '载': ['zai', 'zai3'],
  '脏': ['zang', 'zang4'], '择': ['ze', 'zhai'], '占': ['zhan', 'zhan1'],
  '涨': ['zhang', 'zhang4'], '着2': ['zhe', 'zhuo'], '怔': ['zheng', 'zheng2'],
  '脂': ['zhi', 'zhi1'], '只': ['zhi', 'zhi1'], '掷': ['zhi', 'zhi2'],
  '逐': ['zhu', 'zhu2'], '注': ['zhu', 'zhu4'],
};

const clean = (s) => String(s).replace(/⟦|⟧/g, '');
const items = [];

function scan(scen, where, text) {
  if (!text) return;
  const hits = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const key = POLY[ch] ? ch : null;
    if (!key) continue;
    hits.push({
      ch, at: i, reads: POLY[key],
      ctx: text.slice(Math.max(0, i - 14), Math.min(text.length, i + 15)),
    });
  }
  if (hits.length) items.push({ scen, where, text, hits });
}

for (const f of fs.readdirSync(LUA).filter((x) => x.endsWith('.json'))) {
  const sid = path.basename(f, '.json');
  const d = JSON.parse(fs.readFileSync(path.join(LUA, f), 'utf8'));
  for (const ch of d.CHAPTERS || []) {
    (ch.intro || []).forEach((t, i) => scan(sid, `${ch.id}/intro#${i}`, clean(t)));
    for (const e of [...(ch.events || []), ...(ch.endEvents || [])]) {
      (e.segs || []).forEach((t, i) => scan(sid, `${ch.id}/${e.id}#${i}`, clean(t)));
      (e.options || []).forEach((o, i) => o && o.res && scan(sid, `${ch.id}/${e.id}/opt${i}`, clean(o.res)));
    }
  }
  for (const a of d.ACTIONS || []) {
    if (!a || !a.choice) continue;
    (a.choice.segs || []).forEach((t, i) => scan(sid, `choice_${a.id}#${i}`, clean(t)));
    (a.choice.options || []).forEach((o, i) => o && o.res && scan(sid, `choice_${a.id}/opt${i}`, clean(o.res)));
  }
  for (const [eid, e] of Object.entries(d.ENDINGS || {})) {
    if (typeof e.zhuan === 'string') scan(sid, `ending_${eid}`, clean(e.zhuan));
    else (e.zhuan || []).forEach((t, i) => scan(sid, `ending_${eid}#${i}`, clean(t)));
    for (const [vk, vv] of Object.entries(e.variants || {})) {
      if (typeof vv.zhuan === 'string') scan(sid, `ending_${eid}_${vk}`, clean(vv.zhuan));
      else (vv.zhuan || []).forEach((t, i) => scan(sid, `ending_${eid}_${vk}#${i}`, clean(t)));
    }
  }
  // CRISIS_EVENTS 是两级嵌套:组 → 序号 → {id,segs,options}
  for (const grp of Object.values(d.CRISIS_EVENTS || {})) {
    for (const c of Object.values(grp)) {
      (c.segs || []).forEach((t, i) => scan(sid, `${c.id}#${i}`, clean(t)));
      (c.options || []).forEach((o, i) => o && o.res && scan(sid, `${c.id}/opt${i}`, clean(o.res)));
    }
  }
  (d.CORRECTIONS || []).forEach((c, n) => {
    (c.segs || []).forEach((t, i) => scan(sid, `corr_${n + 1}#${i}`, clean(t)));
  });
}

// 汇总:按字聚合,方便按字逐个复核
const byChar = {};
for (const it of items) {
  for (const h of it.hits) {
    byChar[h.ch] = byChar[h.ch] || [];
    byChar[h.ch].push({ scen: it.scen, where: it.where, ctx: h.ctx });
  }
}

const counts = Object.entries(byChar).map(([ch, arr]) => [ch, arr.length]).sort((a, b) => b[1] - a[1]);
console.log(`带命中文本段 ${items.length} 个;命中总次数 ${counts.reduce((s, c) => s + c[1], 0)}`);
console.log('按字统计:', counts.map(([ch, n]) => `${ch}:${n}`).join(' '));

fs.writeFileSync(
  path.join(__dirname, 'voice-poly-report.json'),
  JSON.stringify({ byChar, items }, null, 1),
  'utf8',
);
console.log('OK -> prot/voice-poly-report.json');
