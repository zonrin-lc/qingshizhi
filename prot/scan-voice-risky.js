// 高危多音词定向扫描:只找「TTS 大概率读错」的词(历史专名/文言读法),
// 输出 prot/voice-risky-words.json:[{scen, where, word, ctx}]
//
// 词表口径:每词标注 [正确读法,TTS 常错读成],复核时按上下文判定。
const fs = require('fs');
const path = require('path');

const LUA = path.join(__dirname, 'lua-data');

// [词, 正确读法, 常见错读] —— 按本游戏文本(秦汉史)精选
const WORDS = [
  ['重耳', 'chóng ěr', 'zhòng ěr'],
  ['单于', 'chán yú', 'dān yú'],
  ['可汗', 'kè hán', 'kě hàn'],
  ['会稽', 'kuài jī', 'huì jī'],
  ['冠军', 'guàn jūn(冠军侯)', 'guān jūn'],
  ['盖聂', 'gě niè', 'gài niè'],
  ['缪贤', 'miào xián', 'miù xián'],
  ['游说', 'shuì', 'shuō'],
  ['说客', 'shuì', 'shuō'],
  ['礼乐', 'yuè', 'lè'],
  ['音乐', 'yuè', 'lè'],
  ['乐府', 'yuè', 'lè'],
  ['削藩', 'xuē', 'xiāo'],
  ['离间', 'jiàn', 'jiān'],
  ['反间', 'jiàn', 'jiān'],
  ['间行', 'jiàn', 'jiān'],
  ['间道', 'jiàn', 'jiān'],
  ['正月', 'zhēng yuè', 'zhèng yuè'],
  ['大夫', 'dà fū(官名)', 'dài fū(医官)?'],
  ['燕国', 'yān', 'yàn'],
  ['燕王', 'yān', 'yàn'],
  ['燕太子', 'yān', 'yàn'],
  ['燕山', 'yān', 'yàn'],
  ['燕昭', 'yān', 'yàn'],
  ['弱冠', 'guàn', 'guān'],
  ['加冠', 'guàn', 'guān'],
  ['衣冠', 'guān', 'guàn'],
  ['千乘', 'shèng', 'chéng'],
  ['百乘', 'shèng', 'chéng'],
  ['传曰', 'zhuàn', 'chuán'],
  ['列传', 'zhuàn', 'chuán'],
  ['史传', 'zhuàn', 'chuán'],
  ['丞相', 'xiàng', 'xiāng'],
  ['相国', 'xiàng', 'xiāng'],
  ['相邦', 'xiàng', 'xiāng'],
  ['相面', 'xiàng', 'xiāng'],
  ['博闻强识', 'zhì', 'shí'],
  ['强识', 'zhì', 'shí'],
  ['浩浩汤汤', 'shāng', 'tāng'],
  ['委蛇', 'wēi yí', 'wěi shé'],
  ['纶巾', 'guān', 'lún'],
  ['雨雪', 'yù', 'yǔ'],
  ['屋舍', 'shè', 'shě'],
  ['田舍', 'shè', 'shě'],
  ['馆舍', 'shè', 'shě'],
  ['埋没', 'mò', 'méi'],
  ['湮没', 'mò', 'méi'],
  ['没入', 'mò', 'méi'],
  ['殁', 'mò', 'méi(形近误)'],
  ['揣度', 'duó', 'dù'],
  ['忖度', 'duó', 'dù'],
  ['好恶', 'wù', 'è'],
  ['厌恶', 'wù', 'è'],
  ['名分', 'fèn', 'fēn'],
  ['过分', 'fèn', 'fēn'],
  ['缘分', 'fèn', 'fēn'],
  ['发髻', 'fà', 'fā'],
  ['头发', 'fà', 'fā'],
  ['华山', 'huà', 'huá'],
  ['角逐', 'jué', 'jiǎo'],
  ['角斗', 'jué', 'jiǎo'],
  ['角抵', 'jué', 'jiǎo'],
  ['主角', 'jué', 'jiǎo'],
  ['给事', 'jǐ', 'gěi'],
  ['供给', 'jǐ', 'gěi'],
  ['自给', 'jǐ', 'gěi'],
  ['给予', 'jǐ', 'gěi'],
  ['年号', 'hào', 'háo'],
  ['号令', 'hào', 'háo'],
  ['号哭', 'háo', 'hào'],
  ['横死', 'hèng', 'héng'],
  ['蛮横', 'hèng', 'héng'],
  ['屏气', 'bǐng', 'píng'],
  ['屏退', 'bǐng', 'píng'],
  ['悄然', 'qiǎo', 'qiāo'],
  ['塞外', 'sài', 'sè'],
  ['边塞', 'sài', 'sè'],
  ['闭塞', 'sè', 'sāi'],
  ['丧事', 'sāng', 'sàng'],
  ['星宿', 'xiù', 'sù'],
  ['一宿', 'xiǔ', 'sù'],
  ['宿将', 'sù', 'xiǔ'],
  ['提防', 'dī', 'tí'],
  ['系鞋带', 'jì', 'xì'],
  ['殷红', 'yān', 'yīn'],
  ['饮马', 'yìn', 'yǐn'],
  ['记载', 'zǎi', 'zài'],
  ['载舟', 'zài', 'zǎi'],
  ['占卜', 'zhān', 'zhàn'],
  ['头昏脑涨', 'zhàng', 'zhǎng'],
  ['呜咽', 'yè', 'yàn/yān'],
  ['哽咽', 'yè', 'yàn/yān'],
  ['咽喉', 'yān', 'yè'],
  ['吞咽', 'yàn', 'yè'],
  ['吐血', 'tù', 'tǔ'],
  ['呕吐', 'tù', 'tǔ'],
  ['献血', 'xuè', 'xiě'],
  ['等衰', 'cuī', 'shuāi'],
  ['箪食壶浆', 'sì', 'shí'],
  ['反省', 'xǐng', 'shěng'],
  ['省悟', 'xǐng', 'shěng'],
  ['勉强', 'qiǎng', 'qiáng'],
  ['强词', 'qiǎng', 'qiáng'],
  ['倔强', 'jiàng', 'qiáng'],
  ['论语', 'lún', 'lùn'],
  ['数见不鲜', 'shuò', 'shù'],
  ['频数', 'shuò', 'shù'],
  ['数其罪', 'shǔ', 'shù'],
  ['数落', 'shǔ', 'shù'],
  ['数说', 'shǔ', 'shù'],
  ['曾孙', 'zēng', 'céng'],
  ['大行', 'xíng/háng', '—'],
  ['将兵', 'jiàng', 'jiāng'],
  ['将领', 'jiàng', 'jiāng'],
  ['裨将', 'jiàng', 'jiāng'],
  ['乍', '—(形近复核)', '—'],
  ['单于庭', 'chán', 'dān'],
  ['呼韩邪', 'yé(呼韩邪单于)', 'xié'],
  ['冒顿', 'mò dú', 'mào dùn'],
  ['阏氏', 'yān zhī', 'è shì'],
  ['大月氏', 'ròu zhī', 'yuè shì'],
  ['月氏', 'ròu zhī', 'yuè shì'],
  ['龟兹', 'qiū cí', 'guī zī'],
  ['康居', 'qú? (专有复核)', 'jū'],
  ['吐蕃', 'bō', 'fān'],
  ['阿房', 'ē páng', 'ā fáng'],
  ['伍被', '—(专名复核)', '—'],
  ['禽滑', 'gǔ? (专名复核)', 'huá'],
  ['郦食其', 'yì jī', 'shí qí'],
  ['审食其', 'yì jī', 'shí qí'],
  ['赵食其', 'yì jī', 'shí qí'],
  ['曹大家', 'gū', 'jiā'],
  ['家室', 'jiā', 'gū'],
  ['嬴柱', '—(专名复核)', '—'],
  ['嫪毐', 'lào ǎi', 'miù dú(形近)'],
  ['扜', '—', '—'],
  ['傜', '—', '—'],
];

const clean = (s) => String(s).replace(/⟦|⟧/g, '');
const found = [];

function scan(scen, where, text) {
  if (!text) return;
  for (const [word, right, wrong] of WORDS) {
    let at = text.indexOf(word);
    while (at !== -1) {
      found.push({
        scen, where, word, right, wrong,
        ctx: text.slice(Math.max(0, at - 12), Math.min(text.length, at + word.length + 12)),
      });
      at = text.indexOf(word, at + word.length);
    }
  }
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

console.log(`命中 ${found.length} 处`);
const byWord = {};
for (const f of found) { byWord[f.word] = (byWord[f.word] || 0) + 1; }
console.log(Object.entries(byWord).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}:${n}`).join(' '));
fs.writeFileSync(path.join(__dirname, 'voice-risky-words.json'), JSON.stringify(found, null, 1), 'utf8');
console.log('OK -> prot/voice-risky-words.json');
