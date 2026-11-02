#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""统计汉卷七本 ⟦NPC⟧ 人物标记：分本人数、跨本合计、已有立绘比对。"""
import json, re, os, sys
sys.stdout.reconfigure(encoding='utf-8')

HAN = {
    'liuche': '轮台之局(刘彻)', 'huoqubing': '冠军之局(霍去病)', 'liguang': '难封之局(李广)',
    'wangzhaojun': '昭君之局(王昭君)', 'wangmang': '王莽之局(王莽)',
    'huatuo': '青囊之局(华佗)', 'dongfangshuo': '谐谑之局(东方朔)',
}
# 各本 ⟦⟧ 词条中的人名(手工归类,排除地名/制度/泛称)
PERSONS = {
    'liuche': ['丙吉','东方朔','主父偃','公孙卿','刘屈氂','刘据','卜式','卫子夫','卫绾','卫青','司马相如','吕嘉','平阳公主','张骞','李广','李广利','李延年','李陵','杨仆','栾大','桑弘羊','江充','汲黯','浑邪王','王恢','王臧','田千秋','田蚡','申公','窦太后','窦婴','细君公主','终军','聂壹','苏文','董仲舒','赵绾','路博德','金日磾','钩弋夫人','阿娇','霍光','霍去病','韩安国'],
    'huoqubing': ['休屠王','公孙敖','卫子夫','卫少儿','卫青','卢侯王','平阳公主','折兰王','李广','李敢','浑邪王','籍若侯产','罗姑比','霍仲孺'],
    'liguang': ['公孙敖','公孙昆邪','公孙贺','卫青','周亚夫','李蔡','梁王','文帝','王朔','程不识','聂壹','赵食其','韩安国'],
    'wangzhaojun': ['伊屠智伢师','呼韩邪单于','复株累单于','当于居次','毛延寿','汉成帝','郅支单于','雕陶莫皋','须卜居次'],
    'wangmang': ['傅太后','刘玄','刘秀','哀帝','哀章','平帝','杜吴','樊崇','王凤','王政君','王曼','王根','王获','王邑','翟义','陈参','孺子婴'],
    'huatuo': ['仓舒','吴普','曹操','樊阿','荀彧','陈珪','陈登','黄琬'],
    'dongfangshuo': ['枚皋','窦太主','董偃','郭舍人','隆虑公主','昭平君'],
}
# 主角(立绘已完成)
LEADS = {'刘彻','霍去病','李广','王昭君','王莽','华佗','东方朔'}
# 已有立绘文件的角色名(秦卷 CHAR_IMG 全集)
HAVE = set('''李斯 荆轲 韩信 项羽 陈胜 吴广 范增 樊於期 扶苏 高渐离 韩非 胡亥 季布 蒯通 刘邦 李左车 龙且 蒙恬 漂母 秦舞阳 太子丹 田光 王翦 武臣 项伯 项梁 萧何 嬴政 虞姬 章邯 赵高 郑国 钟离眜 曹沫 曹无伤 陈平 陈豨 春申君 淳于越 樊哙 盖聂 葛婴 侯公 景驹 孔鲋 嫪毐 李园 李由 鲁句践 吕后 吕马童 蒙嘉 彭越 宋义 滕公 田荣 王离 夏无且 襄强 项燕 项庄 徐夫人 荀卿 义帝 英布 殷通 张良 周青臣 周文 庄贾'''.split())

def texts(o):
    if isinstance(o, str): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from texts(v)
    elif isinstance(o, list):
        for v in o: yield from texts(v)

total = {}
per = {}
for sid, label in HAN.items():
    d = json.load(open('prot/lua-data/%s.json' % sid, encoding='utf-8'))
    cnt = {}
    for t in texts(d):
        for m in re.findall(r'⟦([^⟧]+)⟧', t):
            if m in PERSONS[sid]:
                cnt[m] = cnt.get(m, 0) + 1
    per[sid] = cnt
    for k, v in cnt.items():
        total.setdefault(k, [0, set()])
        total[k][0] += v
        total[k][1].add(sid)

print('=== 分本统计(人名 x 标记次数)===')
for sid, label in HAN.items():
    items = sorted(per[sid].items(), key=lambda x: -x[1])
    print('\n[%s] %d 人' % (label, len(items)))
    print('  ' + '、'.join('%s×%d' % (k, v) for k, v in items))

print('\n\n=== 跨本去重汇总 ===')
print('汉卷七本出场人物(去重): %d 人' % len(total))
rows = sorted(total.items(), key=lambda x: (-len(x[1][1]), -x[1][0]))
print('\n-- 跨 2 本以上出场 --')
for k, (v, s) in rows:
    if len(s) >= 2:
        tag = '【主角】' if k in LEADS else ('【已有秦卷立绘】' if k in HAVE else '')
        print('  %s ×%d 出现于%d本 %s' % (k, v, len(s), tag))

print('\n-- 全部人物按频次排序(带立绘状态)--')
for k, (v, s) in sorted(total.items(), key=lambda x: -x[1][0]):
    tag = '主角已定稿' if k in LEADS else ('已有秦卷立绘' if k in HAVE else '需新绘')
    print('  %-8s ×%-3d %d本  %s' % (k, v, len(s), tag))

need = {k for k in total if k not in LEADS and k not in HAVE}
print('\n=== 结论 ===')
print('总计去重人物: %d' % len(total))
print('其中主角(立绘已完成): %d' % len(LEADS & set(total)))
print('已有秦卷立绘可直接复用: %d 人 -> %s' % (len(set(total) & HAVE - LEADS), '、'.join(sorted(set(total) & HAVE - LEADS))))
print('需新绘 NPC: %d 人' % len(need))
