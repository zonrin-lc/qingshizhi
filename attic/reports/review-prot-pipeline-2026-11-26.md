# 审查结论：prot 数据管线与测试

审查范围:`prot/sync-data-js.js`、`prot/verify-data-js.js`、`prot/paths.js`、`prot/boot.js`、`prot/validate-scenario.js`、`prot/lua-data/*.json`(12 本)、`prot/*-data.js`(5 个生成产物)、`prot/test-*.js`(15 个)、`prot/fate.js`、`prot/package.json`。

审查方式:只读。未修改任何仓库文件(所有实验在 `%TEMP%\qs-*` 副本内进行;`git status` 中 `prot/` 下仅 `prot/export-script-md.js` 一处改动为本次审查前既有状态)。

严重级: **阻断 0 · 严重 4 · 中等 7 · 轻微 6**(共 17 项)

---

## 摘要:核心结论

**审查任务书中的假设「7 本剧本没有 JS 产物,所以 H5 加载不了」不成立 —— 该假设的方向被数据管线本身推翻了。**

真实情况是:

| 产物 | 消费者 | 生成方向 |
|---|---|---|
| `prot/lua-data/*.json`(12 本) | **H5 运行时**(`h5/src/data/scenarios.ts` 走 Vite alias `@data` → `prot/lua-data`) | 唯一真源 |
| `prot/*-data.js`(5 个) | **prot 侧的 Node 测试**(`test-sim.js` / `test-keys.js` / `test-ui-contract.js` / `test-fate.js` / `balance-sim.js` / `path-stats.js` / `prot/index.html` 原型页) | json → js 生成物 |

H5 从不 import `*-data.js`(`grep -rn "-data\.js" h5/src` 唯一命中是 `session.ts:28` 的一句注释);H5 直接吃 JSON。所以「7 本无 JS 产物 ⇒ H5 加载不了」的推断链在第一步就断了。

**但同一处结构性问题确实存在,只是后果相反:** 那 7 本(汉七本)**没有任何自动化数据门禁覆盖**。`verify-data-js.js` 的 `MAP` 只列 5 本,`test-keys.js` / `test-ui-contract.js` / `test-fate.js` 的 `FILES` 也只列 5 本,`balance-sim.js` 的 `DATA_FILES` 同样只列 5 本。这 7 本 JSON 在 `prot/` 侧是**零门禁**的 —— 改坏了不会被任何测试发现,也不会被任何 `npm test` 阻断。这才是真缺陷,严重级严重。

---

## 1. 严重级发现

### [严重] 7 本汉代剧本在 prot 侧完全没有数据门禁,改坏了无人拦截

**文件**: `prot/verify-data-js.js:17-23`、`prot/test-keys.js:4`、`prot/test-ui-contract.js:6`、`prot/test-fate.js:5`、`prot/balance-sim.js:15`

**问题**: 门禁覆盖面停在「五本」。12 本 JSON 里,`liuche`/`huoqubing`/`liguang`/`wangmang`/`wangzhaojun`/`huatuo`/`dongfangshuo` 这 7 本:

- `verify-data-js.js` 的 `MAP` 无条目 → **不做任何等价校验**;
- `test-keys.js` 的 `FILES` 无条目 → 不查 req 键名、不查 `to` 路由目标、不查死 flag、不查印章词表、不查 AGE.bands/longevity、不查史实覆盖率;
- `test-ui-contract.js` 的 `FILES` 无条目 → 不查掷骰标题硬核口径、不查回溯穿越、不查幽灵成就引用;
- `test-fate.js` 的 `FILES` 无条目 → 命局池不含这 7 本;
- `balance-sim.js` 的 `DATA_FILES` 无条目 → 平衡模拟跑不到这 7 本。

只有各自专属的 `test-<key>.js` 覆盖它们(见下文严重级第 2 项:这 7 个专属测试的断言密度只有老五本的 1/3 ~ 1/2,且**无一断言 `CORRECTIONS.length`**)。

**证据**(实测):

```
$ cd prot && node verify-data-js.js
lisi       ✓ game-data.js 与 prot/lua-data/lisi.json 一致
jingke     ✓ jingke-data.js 与 prot/lua-data/jingke.json 一致
hanxin     ✓ hanxin-data.js 与 prot/lua-data/hanxin.json 一致
xiangyu    ✓ xiangyu-data.js 与 prot/lua-data/xiangyu.json 一致
chensheng  ✓ chensheng-data.js 与 prot/lua-data/chensheng.json 一致
DATA-JS VERIFY: 五本剧本的 JSON 与 JS 产物全部一致
EXIT=0
```

在副本里把这 7 本 JSON 全部改坏(`SCENARIO.name` → `漂移测试-<key>`),再跑门禁:

```
$ node verify-data-js.js
lisi       ✗ game-data.js 与 prot/lua-data/lisi.json 分叉(跑 node sync-data-js.js 重新生成)
jingke     ✓ jingke-data.js 与 prot/lua-data/jingke.json 一致
hanxin     ✓ hanxin-data.js 与 prot/lua-data/hanxin.json 一致
xiangyu    ✓ xiangyu-data.js 与 prot/lua-data/xiangyu.json 一致
chensheng  ✓ chensheng-data.js 与 prot/lua-data/chensheng.json 一致
EXIT=1
```

→ **7 本被改坏,门禁全绿**。门禁的"全一致"结论只覆盖 5/12。

同一问题在 `test-keys.js` 侧同样成立 —— 它宣称的覆盖范围是「五剧本全部 req/check 条件键、选项 to 目标、flag 置位来源均无未识别项」,实际只扫 5 本。

**影响**: 汉七本是现役可玩剧本(`h5/src/data/scenario-meta.json` 12 条全列,`scenarios.ts` 12 个 loader)。它们的数据侧缺陷(未知条件键 → 引擎 `check()` 静默按满足处理、指向不存在事件的 `to`、死 flag、表外印章值)在 prot 侧**没有任何自动拦截**。这与 GDD 08 §8.4-3「加载器=涌现语法的边界守卫」和 09 §9.3 的拒载清单要求直接冲突。

**建议**: 把 `verify-data-js.js` / `test-keys.js` / `test-ui-contract.js` 的 `MAP`/`FILES` 从硬编码 5 本改为**扫 `prot/lua-data/*.json` 目录**(排除 `*.bak-*` 与 `golden`),使覆盖面自动跟随数据源;`test-fate.js` 与 `balance-sim.js` 同理。`verify-data-js.js` 对无 JS 产物的剧本应明确报「无生成产物」而非静默跳过。

---

### [严重] `npm test` 链条不包含数据等价门禁,JSON 改坏而 JS 未重生成时全部测试照过

**文件**: `prot/package.json:8`

**问题**: `prot/package.json` 的 `test` 脚本串了 15 个测试文件,**但不含 `verify-data-js.js`**。`verify` 是独立脚本。而这 15 个测试文件中有 7 个读 `*-data.js`(生成物)、7 个读 `lua-data/*.json`(真源)、两者混用。

实测:把 `lua-data/lisi.json` 改成破坏性的(删掉一张行动卡的 `chapters`、把 `INIT.quanshi` 改成 999),`*-data.js` 保持旧版:

```
$ node test-sim.js        → exit=0  结果：209 通过，0 失败
$ node test-keys.js       → exit=0  ✔ 键与路由扫描：五剧本全部 req/check 条件键…均无未识别项
$ node test-ui-contract.js → exit=0  结果：89 通过，0 失败，1 段停用

$ node verify-data-js.js
lisi       ✗ game-data.js 与 prot/lua-data/lisi.json 分叉(跑 node sync-data-js.js 重新生成)
EXIT=-1
```

**影响**: `npm --prefix prot test` 文档化在 `README-SOURCE.md:62` 是「规则回归」的主入口,开发者改完 JSON 后按 README 跑这一个命令会**全绿通过**,而实际数据已经分叉。`README-SOURCE.md:69-70` 虽然提示了要跑 `node prot/sync-data-js.js && node prot/verify-data-js.js`,但那是散文提示,不是可执行的门禁。

**建议**: 把 `test` 脚本改为 `node verify-data-js.js && node test-sim.js && …`,或新增 `pretest` 钩子(`npm` 生命周期脚本),使数据门禁成为回归的**前置**而非旁路。同步修 `README-SOURCE.md:62` 的描述(现写「8 套」,实际是 15 个文件)。

---

### [严重] `balance-sim.js` 对未登记剧本静默回落到李斯本,`--scenario liuche` 跑的是李斯的数据

**文件**: `prot/balance-sim.js:15-16`

**问题**:

```js
const DATA_FILES = { lisi: './game-data.js', jingke: './jingke-data.js', hanxin: './hanxin-data.js', xiangyu: './xiangyu-data.js', chensheng: './chensheng-data.js' };
const D = require(DATA_FILES[SCEN] || DATA_FILES.lisi);
```

`SCEN` 未在 `DATA_FILES` 中时**静默回落到 `lisi`**,不报错、不提示。

**证据**(实测):

```
$ node balance-sim.js --scenario lisi   --games 3 > a.txt
$ node balance-sim.js --scenario liuche --games 3 > b.txt
$ node balance-sim.js --scenario huatuo --games 3 > c.txt
lisi == liuche ? True      ← 输出逐字节相同,跑的是李斯
lisi == huatuo ? False     ← huatuo 恰好与 lisi 数据不同才不等
```

`--scenario liuche` 打印出的结局分布是李斯的(李斯 E8 变体 `baobing,xiefa,cike,zuzhu,zhensi`,刘彻 E8 变体是 `wugu,baobing,mobie,gongbian,qiongbing,fudan`)。

**影响**: 平衡模拟是 GDD 09 §9.2 批量模拟协议的执行器,也是 §9.0 删项审计与偏移敏感性(`--cull` / `--bandscan` / `--deadroute`)的执行器。对汉七本跑这些命令会**得到一份关于李斯的报告并误以为是刘彻的**。`prot/reports/` 目录里现存的 `bandscan-*.txt` / `cull-*.txt` / `deadroute-*.txt` / `formal-*.json` 也只有 5 本,与 `DATA_FILES` 覆盖面一致 —— 说明这 7 本的平衡数据**从来没被采集过**。

**建议**: 未登记剧本应直接报错退出(`console.error('未登记剧本: ' + SCEN)` + `process.exit(2)`),并在 `DATA_FILES` 里补齐 7 本的 JSON 路径(注意 `balance-sim.js` 走的是 `*-data.js`,需先扩展 `sync-data-js.js` 的 `MAP`,见中等级第 2 项)。

---

### [严重] 陈胜本的 `ATTRS[].words` 全缺,硬核难度属性面板全部显示「—」

**文件**: `prot/lua-data/chensheng.json`(`ATTRS[]` 10 条全无 `words`)、`prot/engine.js:2364-2371`

**问题**: `engine.js` 的硬核状态词取档:

```js
Game.prototype.attrWord = function (k) {
  var def = null;
  this.d.ATTRS.forEach(function (a) { if (a.k === k) def = a; });
  if (!def || !def.words) return '—';
  ...
```

陈胜本的 `ATTRS` 10 条**一条 `words` 都没有**,于是 `attrWord()` 对全部维度返回 `'—'`。

**证据**(实测,硬核难度 `new E.Game(D,'hardcore',...)`):

```
  chensheng:
     tupo        = "—"
     wuli        = "—"
     caixue      = "—"
     moulue      = "—"
     biancai     = "—"
     caifu       = "—"
     shengwang   = "—"
     quanshi     = "—"
     zhengji     = "—"
     junxin      = "—"
     weiji       = "—"
  hanxin(对照):
     tupo        = "形销体弱"
     wuli        = "手无缚鸡"
     ...
     weiji       = "岁月静好"
```

12 本的 `ATTRS[].words` 覆盖率:

```
  lisi           ATTRS=11  entries-with-words=11   OK
  jingke         ATTRS=10  entries-with-words=10   OK
  hanxin         ATTRS=10  entries-with-words=10   OK
  xiangyu        ATTRS=10  entries-with-words=10   OK
  chensheng      ATTRS=10  entries-with-words= 0   *** MISSING words ***
  liuche         ATTRS=10  entries-with-words=10   OK
  huoqubing      ATTRS=10  entries-with-words=10   OK
  liguang        ATTRS=10  entries-with-words=10   OK
  wangmang       ATTRS=10  entries-with-words=10   OK
  wangzhaojun    ATTRS=10  entries-with-words=10   OK
  huatuo         ATTRS=10  entries-with-words=10   OK
  dongfangshuo   ATTRS=10  entries-with-words=10   OK
```

**影响**: GDD-1.0.1.md:370 明写「硬核走档位词(可逆推 W3,词从人物嘴里出 W1,**逐维度立表 W2**,危机反向出词 W4)」,09 章 §9.3 也把「档位词映射单射可逆推(W3)」列为构建期检查项。陈胜本在硬核难度下属性栏/雷达图/结算浮层全部退化成破折号 —— 这不是「档位词粒度」问题,是**硬核难度的信息剥夺机制整个失效**,与 GDD 3.4「硬核的难度不来自更严的数值,而是来自更少的信息」的前提直接冲突。

该缺陷能一路穿到发布产物:`prot/chensheng-data.js` 与 `h5/dist/assets/chensheng-3z2YDSxQ.js` 的 `ATTRS` 块均无 `words` 字段:

```js
var e={ATTRS:[{k:`tupo`,n:`体魄`,max:80},{k:`wuli`,n:`武力`,max:80},...
```

且**无任何测试拦截**:`test-chensheng.js` 的 v3.0 契约段只断言 `ATTRS.length === 10` / `max` 值 / 无 `biancai`(第 690-691 行),从不断言 `words` 存在;`test-ui-contract.js` 的掷骰标题契约测的是 `riskTitle` 而非 `attrWord`;`test-keys.js` 完全不碰 `ATTRS[].words`。

**注**:`validate-scenario.js:46` 确实有一条 `ATTRS.<k> words 至少 3 档` 的检查,能抓到陈胜本 —— 但该脚本对全部 12 本都因其他陈旧规则而恒红退出(见中等级第 5 项),且不在任何门禁链上,故这条信号实际不生效。
**建议**: ① 给 `prot/lua-data/chensheng.json` 补齐 10 条 `words`(参照同代其他本的 `[阈值, 词]` 二元组格式,每维 4 档);② 在 `test-keys.js` 增加一条跨本不变式:「每本 `ATTRS` 每条都须有 ≥3 档 `words`,且档位阈值严格升序、覆盖 0 与 max」—— 这条断言能同时守住 W2 与 W3 两条 GDD 条款,且顺带覆盖另外 11 本。

---

## 2. 中等级发现

### [中等] `verify-data-js.js` 的覆盖是硬编码的 5 本,且对未覆盖剧本完全无感知

**文件**: `prot/verify-data-js.js:17-23, 35, 60`

**问题**: 除上文严重级第 1 项外,门禁脚本**自身**还有两处设计问题:

1. `MAP` 硬编码 5 本 —— 已单列为严重级问题,此处不重复。
2. 成功提示语**写死了「五本」**:

```js
console.log('DATA-JS VERIFY: 五本剧本的 JSON 与 JS 产物全部一致');
```

脚本实际遍历的是 `Object.entries(MAP)`,若日后 `MAP` 扩到 12 本而忘记改这句,输出的「五本」会与实际覆盖面不符 —— 而这行正是 CI 日志里被当作「已覆盖 N 本」证据的那一行。

**证据**:

```
$ node verify-data-js.js
DATA-JS VERIFY: 五本剧本的 JSON 与 JS 产物全部一致
```

**影响**: 门禁的**自我描述**与实际覆盖面脱钩,是「静默错图」类缺陷的同构风险(GDD B42 的原始动机正是「分不清是 bug 还是设计的失败,比报错难查得多」)。

**建议**: 改为按实际遍历数生成文案(`Object.keys(MAP).length + ' 本剧本'`),并在遍历前先 `fs.readdirSync(P.PROT_LUA_DATA)` 列出目录里的 JSON,与 `MAP` 的键集做双向对账 —— 目录里有而 `MAP` 里没有的剧本必须报错,而不是沉默。

---

### [中等] `sync-data-js.js` 的命令行参数对未登记剧本静默全量重跑,打错字也不报错

**文件**: `prot/sync-data-js.js:23-24`

**问题**:

```js
const scens = process.argv.slice(2).filter(s => MAP[s]);
const targets = scens.length ? scens : Object.keys(MAP);
```

`filter(s => MAP[s])` 会把**所有未知参数(含拼写错误)过滤掉**;一旦过滤后为空,`scens.length` 为 0,`targets` 就退化成「全部 5 本」。

**证据**(实测,副本内):

```
$ node sync-data-js.js liuche      ← 合法但未登记的剧本
lisi       -> game-data.js OK (160766 bytes)
jingke     -> jingke-data.js OK (130666 bytes)
hanxin     -> hanxin-data.js OK (130976 bytes)
xiangyu    -> xiangyu-data.js OK (121926 bytes)
chensheng  -> chensheng-data.js OK (113103 bytes)
EXIT=0

$ node sync-data-js.js liss        ← 拼写错误
lisi       -> game-data.js OK (160766 bytes)
...（同样全量重跑 5 本）
EXIT=0
```

**影响**: 两种误用都无提示。① 开发者想「只重生成刘彻」,结果 5 个文件全被重写(含头部注释重排与行尾改写,见中等级第 3 项),可能在无关文件上制造 diff;② 拼错名字得到「成功」退出码,以为生成了,实际什么都没生成。

**建议**: 未登记参数应显式报错退出:

```js
const args = process.argv.slice(2);
const unknown = args.filter(s => !MAP[s]);
if (unknown.length) { console.error('未登记剧本: ' + unknown.join(', ')); process.exit(2); }
```

---

### [中等] `sync-data-js.js` 重写文件时把 CRLF 改成 LF,只因换行符差异就会产生全文件 diff

**文件**: `prot/sync-data-js.js:62`(`fs.writeFileSync(jsPath, out)`)

**问题**: 生成器用 `'\n'` 拼接输出并直接写入,而仓库里的 `game-data.js` 是 CRLF 行尾。在 `core.autocrlf=true` 的环境下,`git ls-files --eol` 显示:

```
i/lf    w/mixed attr/                  prot/chensheng-data.js
i/lf    w/crlf  attr/                  prot/game-data.js
i/lf    w/mixed attr/                  prot/jingke-data.js
```

`w/mixed` 表示工作区文件**混用**了 CRLF 与 LF —— 因为 `sync-data-js.js` 写入的 LF 段与 CRLF 的头部注释段共存。

**证据**(实测,副本内全量重生成后与仓库版逐字节比对):

```
=== byte-compare regenerated vs checked-in ===
game-data.js         identical=False  newLen=230226 oldLen=237095
jingke-data.js       identical=True   newLen=183398 oldLen=183398
hanxin-data.js       identical=True   newLen=190719 oldLen=190719
xiangyu-data.js      identical=True   newLen=175822 oldLen=175822
chensheng-data.js    identical=True   newLen=161335 oldLen=161335
```

归一化 CRLF→LF 之后:

```
regen bytes: 230226  repo bytes: 237095
equal after CRLF->LF: true
lines: 6875 6875
differing line indexes: []
```

即:**`game-data.js` 与生成器的输出逐行完全相同,唯一差异是行尾符**(6875 行 × 1 字节 CRLF vs LF = 6869 字节差,与 237095 − 230226 = 6869 吻合)。

**影响**: 每次跑 `sync-data-js.js` 都会让 `game-data.js` 在 git 里显示为一个整文件改动(6875 行全变),review 时淹没真实变更;而 `verify-data-js.js` 用的是 `canon()` 规范化比较,检测不到行尾差异 —— 于是「生成器产物」与「仓库产物」在**字节层面永久不一致**,却对门禁隐形。

**建议**: 生成器写入时统一行尾(`out.replace(/\n/g, '\r\n')` 与仓库现状对齐,或反过来把仓库文件规范成 LF 并加 `.gitattributes` 固定 `*.js text eol=lf`)。二选一即可,但必须让**生成器输出与仓库文件的字节表示一致**,否则 `sync → diff` 这条最朴素的 review 手段失效。

---

### [中等] `validate-scenario.js` 的死 flag 检测漏掉了引擎的一条真实置位通路,且其 `declared` 集合是死代码

**文件**: `prot/validate-scenario.js:101-110, 127-137`

**问题**: 两处。

**(a) `declared` 收集的是死代码。** 第 102-110 行:

```js
const declared = new Set();
const walk = (v) => { ... if (typeof v.flag === 'string') declared.add(v.flag); ... };
walk(D.CHAPTERS.map((c) => ({ req: 0 }))); // 占位保持结构
```

`walk` 被喂的是 `D.CHAPTERS.map(c => ({ req: 0 }))` —— 一个只含 `{req: 0}` 的假数组。`{req:0}` 里没有 `flag` 字符串,所以 `declared` **永远是空集**。且 `declared` 此后**再未被读取**(全文只有 102、106 两行提到它)。

**(b) 死 flag 检测漏掉 `enterEffects[].setFlags`。** 引擎有三条 flag 置位通路:

```
engine.js:439    if (m.flag) self.flags[m.flag] = true;          ← mutations 的 flag 字符串
engine.js:1000   if (ef.setFlags) ef.setFlags.forEach(f => self.flags[f] = true);   ← enterEffects.setFlags 数组
engine.js:1334   if (eff.flags) eff.flags.forEach(f => self.flags[f] = true);        ← 选项 eff.flags 数组
```

`validate-scenario.js` 的 `collectSet` 只收 `v.flags`(数组)与 `v.flag`(字符串且带 `if`),**不收 `v.setFlags`**。

**证据**(实测,12 本逐一):

```
=== validate-scenario.js dead-flag check ===
engine sets flags from: engine.js:439 m.flag(string), engine.js:1000 ef.setFlags(array), engine.js:1334 eff.flags(array)
validate-scenario collectSet collects: v.flags(array) + v.flag(string)  → MISSES ef.setFlags

  lisi           setFlags-only=  1  missed by validator: ["n2_attack"]
  jingke         setFlags-only=  0  missed by validator: []
  ... (其余 10 本均为 0)
```

李斯本的 `n2_attack` 只能经 `enterEffects[].setFlags` 置位 —— 校验器看不到它。

**影响**: 死 flag 检测(09 章 §9.3「旗标可满足性」的前置检查)在李斯本上**结构上不可能发现** `n2_attack` 这一类死 flag;`declared` 死代码使「声明但无置位来源」的反向检查(该声明了却没人置位 = 永远不可达的分支)完全缺席。

注:`prot/test-keys.js:65-79` 的同名检查**没有**这个漏项(它同时收 `setFlags`、`flags`、`flag` 三种),所以 prot 侧五本的死 flag 仍被 `test-keys.js` 守住;但 7 本汉代剧本既不在 `test-keys.js` 的 `FILES` 里,`validate-scenario.js` 又漏 `setFlags` —— **双重失守**。

**建议**: ① 删除 `declared`/`walk` 这段死代码(或补上真正的用途);② `collectSet` 增收 `v.setFlags`:

```js
if (Array.isArray(v.setFlags)) v.setFlags.forEach(f => setFlags.add(f));
```

---

### [中等] `validate-scenario.js` 对全部 12 本都判定失败,其静态校验口径已被数据演进甩开,当前是「永远红」的无效工具

**文件**: `prot/validate-scenario.js:36-54, 140-154, 186-190`

**问题**: 该脚本自称「任意 `prot/lua-data/<key>.json` 一把梭」,但它的静态校验规则写死在**旧五本的数据形态**上:11 维属性、印章五值、E1–E8 八格结局、行动卡 type 五值白名单。数据早已演进到十维制、八印、16–17 格结局、多种 type。

**证据**(实测,12 本逐一):

```
lisi           exit=1  ✗ 4 处错误, 0 处警告
jingke         exit=1  ✗ 26 处错误, 0 处警告
hanxin         exit=1  ✗ 8 处错误, 0 处警告
xiangyu        exit=1  ✗ 7 处错误, 0 处警告
chensheng      exit=1  ✗ 17 处错误, 0 处警告
liuche         exit=1  ✗ 6 处错误, 0 处警告
huoqubing      exit=1  ✗ 13 处错误, 0 处警告
liguang        exit=1  ✗ 7 处错误, 0 处警告
wangmang       exit=1  ✗ 6 处错误, 0 处警告
wangzhaojun    exit=1  ✗ 6 处错误, 0 处警告
huatuo         exit=1  ✗ 6 处错误, 0 处警告
dongfangshuo   exit=1  ✗ 6 处错误, 0 处警告
```

典型输出(刘彻本):

```
—— 静态校验 ——
  ✗ INIT 键集与 ATTR_NAMES 不一致
  ✗ ATTRS 应为 11 条(含 words 状态词)
  ✗ 结局 E15 印章不在五值词表: 归隐
  ✗ 结局 E16 印章不在五值词表: 江湖
  ✗ 结局 E17 印章不在五值词表: 富家
  ✗ ENDINGS 应为 E1-E8 八格,实际 17
—— 引擎加载 ——
  ✓ 难度 story 构造+start 通过
  ✓ 难度 normal 构造+start 通过
  ✓ 难度 hardcore 构造+start 通过
—— 冒烟对局(12 局/策略) ——
  ✓ 策略 hist 12 局全部到达结局,结局分布: E8/cike
  ✓ 策略 first 12 局全部到达结局,结局分布: E1/zhaoxuan
  ✓ 策略 random 12 局全部到达结局,结局分布: E8/cike E12 E14 E8/mobie E8/gongbian E3/youzhu E8/qiongbing
✗ 6 处错误, 0 处警告
```

陈胜本还额外报 10 条「`ATTRS.<k> words 至少 3 档`」—— 这恰好暴露了上文严重级第 4 项的 `words` 缺失,但因为整个脚本已经因 6 条陈旧规则而恒红,这条**有价值的**信号被淹没在噪声里。

**影响**: 这个工具当前对**任何**剧本都退出码 1,因此不可能进入任何门禁链(仓库里也确实没有任何地方调用它,`grep -rn validate-scenario` 在 `prot/`、`h5/`、`.github/` 内除自身外零命中)。它的实际价值只剩「冒烟对局」那一段 —— 而那段是有用的(见下一条)。

**建议**: 把静态校验的硬编码常量从数据里**推导**出来,而不是写死:印章词表改为读 `prot/test-keys.js` 里已更新的 `SEAL_TABLE`(八值)、`ATTRS` 数量改为「等于 `ATTR_NAMES` 中有 `max` 的键数」而非 11、结局格数从 `D.ENDINGS` 的实际结构判定「E1–E8 基础格 + 变体格」而非写死 8、行动卡 type 白名单改为「取所有剧本 type 的并集」。修完后它才有资格进 `npm test`。

---

### [中等] `validate-scenario.js` 的冒烟对局段是本仓库唯一覆盖 12 本的自动化可玩性检查,但它不在任何门禁链上

**文件**: `prot/validate-scenario.js:212-300`、`prot/package.json:8`

**问题**: 相比前面所有条目,这一段的**设计是对的**:它直接吃 JSON(不依赖 `*-data.js`)、三策略 × 12 局 × 随机际遇开关两态、要求全部在 500 步内到达 ending 相位且不抛异常 —— 这正好是 09 章 §9.2 批量模拟协议要求的「引擎可在无界面环境跑完一局」的前置冒烟。实测 12 本全部通过冒烟段:

```
—— 冒烟对局(12 局/策略) ——
  ✓ 策略 hist 12 局全部到达结局,结局分布: E8/cike
  ✓ 策略 first 12 局全部到达结局,结局分布: E1/zhaoxuan
  ✓ 策略 random 12 局全部到达结局,结局分布: E8/cike E12 E14 E8/mobie E8/gongbian E3/youzhu E8/qiongbing
```

但它不在 `package.json` 的 `test` 链里,需要人工逐本 `node validate-scenario.js <key>` 逐个跑。

**影响**: 这是 7 本汉代剧本**唯一**的跨本自动化可玩性检查(它们的专属 `test-*.js` 虽然存在,但每个只测自己的剧本)。目前靠人工记得跑。

**建议**: 修完上一条(让静态段不再恒红)后,把冒烟段拆成独立脚本 `test-smoke-all.js`,遍历 `lua-data/*.json` 全部跑一遍,接进 `npm test`。这样既保住它已有的价值,又让 12 本的「能开局、能打到结局」变成强制项。

---

### [中等] 汉七本的专属测试断言密度只有老五本的 1/3 ~ 1/2,且无一断言 `CORRECTIONS` 条数

**文件**: `prot/test-liuche.js` 等 7 个文件

**问题**: 逐文件实测的断言总数:

```
  test-sim.js              assertions=209 (pass=209 fail=0)     ← 李斯
  test-jingke.js           assertions=50
  test-hanxin.js           assertions=43
  test-xiangyu.js          assertions=36
  test-chensheng.js        assertions=45
  test-liuche.js           assertions=24
  test-huoqubing.js        assertions=29
  test-liguang.js          assertions=29
  test-wangmang.js         assertions=30
  test-wangzhaojun.js      assertions=27
  test-huatuo.js           assertions=26
  test-dongfangshuo.js     assertions=30
  test-ui-contract.js      assertions=89
  test-fate.js             assertions=9
```

汉七本 24–30 条 vs 老五本 36–50 条。**且这 7 个文件对 `CORRECTIONS` 的提及次数全部为 0**:

```
=== Do the 7 newer test files assert CORRECTIONS.length === 9 ? ===
  test-liuche.js           CORRECTIONS mentions=0  asserts 9 entries: NO
  test-huoqubing.js        CORRECTIONS mentions=0  asserts 9 entries: NO
  test-liguang.js          CORRECTIONS mentions=0  asserts 9 entries: NO
  test-wangmang.js         CORRECTIONS mentions=0  asserts 9 entries: NO
  test-wangzhaojun.js      CORRECTIONS mentions=0  asserts 9 entries: NO
  test-huatuo.js           CORRECTIONS mentions=0  asserts 9 entries: NO
  test-dongfangshuo.js     CORRECTIONS mentions=0  asserts 9 entries: NO
```

而 GDD-1.0.1.md:480 的总表第 16 行(04 章 §4.1 第 5 条)明写「**修正条目 | 每剧本恰 9 条,正向 0;变动全负向;单条幅度 ±5~±20**」,09 章 §9.3 的加载器清单也有「修正池=9 条、正向=0、变动全负向、无伏笔字段」这一条(执行时点:加载)。

**证据**: 逐本核查 `CORRECTIONS` 实际条数与分段:

```
=== GDD 04 §4.1 #5: 修正条目「每剧本恰 9 条，正向 0，变动全负向，单条幅度 ±5~±20」 ===
  lisi           n= 9  positiveAttrs=0 outOfBand(±5~20)=0  ranges=[21-45 ×3  46-70 ×3  71-100 ×3]
  jingke         n= 9  ...
  hanxin         n= 9  ...
  xiangyu        n= 9  ...
  chensheng      n= 9  ...
  liuche         n= 9  ...
  huoqubing      n= 8  positiveAttrs=0 outOfBand=0  ranges=[21-45 ×3  46-70 ×3  71-100 ×2]   ← ★
  liguang        n= 9  ...
  wangmang       n= 9  ...
  wangzhaojun    n= 9  ...
  huatuo         n= 9  ...
  dongfangshuo   n= 9  ...
```

霍去病本只有 **8 条**(逆天段 71–100 只有 2 条,微澜/改流各 3 条),违反「恰 9 条」与「三段各 3 条」。逐条列出:

```
=== huoqubing CORRECTIONS ===
  [0] minDev=21 maxDev=45 chance=0.3 title=修正 ｜ 都中讥外戚
  [1] minDev=21 maxDev=45 chance=0.3 title=修正 ｜ 老将轻慢
  [2] minDev=21 maxDev=45 chance=0.3 title=修正 ｜ 胡骑南扰
  [3] minDev=46 maxDev=70 chance=1   title=修正 ｜ 粱肉之讥
  [4] minDev=46 maxDev=70 chance=1   title=修正 ｜ 单于徙幕
  [5] minDev=46 maxDev=70 chance=1   title=修正 ｜ 圣眷之疑
  [6] minDev=71 maxDev=100 chance=1  title=修正 ｜ 伏火焚身
  [7] minDev=71 maxDev=100 chance=1  title=修正 ｜ 议收兵权
  TOTAL = 8
```

注意:`test-sim.js:1026` 对李斯本**确实**断言了这条(`D.CORRECTIONS.length === 9 && s1.length === 3 && s2.length === 3 && s3.length === 3`),霍去病本没有等价断言,于是这条 GDD 硬约束在汉本上**无人看守**。

**影响**: ① 霍去病本的修正池违反 GDD 明文约束,且违反的是「09 章 §9.3 加载期拒载」级别的条款;② 逆天段只有 2 条修正意味着该段玩家少承受 1/3 的负向内容,与其他本的逆天段体验不对等;③ 全部 7 本都没有「正向=0 / 变动全负向 / 无伏笔字段」的自动断言 —— 实测这 7 本目前**恰好**都满足(上表 `positiveAttrs=0 outOfBand=0 foreshadow=0`),但这是**巧合而非守卫**。

**建议**: ① 给霍去病本补第 9 条逆天段修正(或按 GDD 流程走「推翻档案」记录豁免);② 把 `test-sim.js:1022-1027` 的修正池不变式提取成跨本断言,放进 `test-keys.js`(它已经遍历多本),覆盖全部 12 本:「恰 9 条 + 三段各 3 条 + 正向 0 + 单条幅度 ±5~±20 + 无伏笔字段」。

---

## 3. 轻微级发现

### [轻微] `fate.js` 头部注释与实际数据规模脱节,且其数据池只覆盖 5 本

**文件**: `prot/fate.js:6, 15, 33`

**问题**: 头部注释写:

```
 *   ③ 际遇池：五本 RANDOM_EVENTS 全量 60 个抽 12 不重复（id 重编 F-1..F-12）
```

实测 12 本的 `RANDOM_EVENTS` 每本 12 条,合计 **144 条**:

```
=== A. RANDOM_EVENTS totals (fate pool source) ===
  lisi 12, jingke 12, hanxin 12, xiangyu 12, chensheng 12, liuche 12,
  huoqubing 12, liguang 12, wangmang 12, wangzhaojun 12, huatuo 12, dongfangshuo 12
  TOTAL across 12 = 144   (fate.js header claims "五本 RANDOM_EVENTS 全量 60 个抽 12")
```

`test-fate.js:5` 的 `FILES` 只列 5 本,故命局实际池是 5×12 = 60 条 —— 注释准确描述了**当前实现**,但漏掉了「现在有 12 本数据,为什么命局只用 5 本」这件事。

另外 `fate.js:15` 的 `ATTR_KEYS` 是 11 键(含 `biancai`),而 11 本剧本的 `INIT` 都没有 `biancai` 键(只有李斯有)。`fate.js:47` 有兜底:

```js
if (typeof d.INIT[k] !== 'number' || !isFinite(d.INIT[k])) d.INIT[k] = 0;   // 缺键/脏值兜底，杜绝 NaN 扩散
```

所以未登记的 `biancai` 会被写成 0 —— 引擎侧 `biancai` 是「保留键,不再参与任何计算」(engine.js:1937),因此无实际影响,但命局摘要里会出现一个恒为 `辩才+0` 的条目。

**证据**:

```
=== biancai dimension status ===
  lisi           ATTR_NAMES:Y  INIT:Y  ATTRS[]:Y
  jingke..dongfangshuo  ATTR_NAMES:Y  INIT:n  ATTRS[]:n
  huatuo         ATTR_NAMES:n  INIT:n  ATTRS[]:n
```

**影响**: 轻微。命局功能本身工作正常(9 条断言全过),但命局池只用 5 本数据 = 7 本汉代剧本的际遇内容玩家玩不到随机命局时;注释的「五本」「60 个」在数据规模已变 12 本后成为**误导性文档**。

**建议**: 把 `test-fate.js` 的 `FILES` 扩到 12 本(命局池自然扩到 144 条),并更新 `fate.js` 头注释的数字;`ATTR_KEYS` 与 `ATTRS` 实际键集对齐(可从 `d.ATTRS.map(a=>a.k)` 推导而非硬编码 11 键)。

---

### [轻微] `fate.js` 已被 H5 弃用,prot/index.html 原型页仍挂着它 —— 属遗留而非缺陷,但双份 UI 文件是维护陷阱

**文件**: `prot/fate.js`、`prot/index.html:547`、`prot/ui-home.js:281-287`、`prot/js/ui-home.js`、`prot/ui-round.js` vs `prot/js/ui-round.js`

**问题**: ① `fate.js` 只被 `prot/index.html` 原型页(`<script src="fate.js">`)与 `prot/ui-home.js` 的 `startFate()` 使用;`h5/src` 全树搜索「命局|fate|随机命」**零命中**,H5 侧没有命局入口。② `prot/` 下有一套 UI 文件**双份**:`prot/ui-core.js` 与 `prot/js/ui-core.js` 逐字节相同(SHA-256 一致),`boot.js`/`ui-ending.js`/`ui-event.js`/`ui-home.js`/`ui-overlays.js` 同样相同,但 **`ui-round.js` 两份不同**:

```
=== prot root vs prot/js ===
boot.js          identical=True
ui-core.js       identical=True
ui-ending.js     identical=True
ui-event.js      identical=True
ui-home.js       identical=True
ui-overlays.js   identical=True
ui-round.js      identical=False     ← 79 行 vs 123 行,js/ 版含抉择卡(renderCardChoice)实现
```

`prot/index.html:554` 引的是 `<script src="js/boot.js">`(用 `js/` 那套),所以 `prot/ui-round.js`(根目录那份,79 行)是一份**无人引用的旧副本**。

**证据**:

```
=== diff prot/ui-round.js vs prot/js/ui-round.js ===
root lines=79 js lines=123
  =>  // 行动卡类型角标（v2.2.1）：进取/守成/兑换/保身/抉择，见 game-data.js ACTIONS[].type；治病卡无 type，不渲染
  =>  var TYPE_BADGE = { '进取': 't-jin', '守成': 't-shou', '兑换': 't-dui', '保身': 't-bao', '抉择': 't-jue' };
  =>  if (a && a.type && TYPE_BADGE[a.type]) h += '<span class="cardTypeBadge ' + TYPE_BADGE[a.type] + '">' + a.type + '</span>';
  =>  <span class="cardTypeBadge t-xu">蓄势</span>+
  =>  /* ---------- 抉择卡（次级关键事件）：行动卡点击后先叙事、再抉择 ---------- */
  =>  function renderCardChoice(){ ... }
```

根目录那份缺 `TYPE_BADGE`(行动卡类型角标)与 `renderCardChoice`(抉择卡)两段实现。

**影响**: 轻微(当前 `index.html` 用的是 `js/` 那份,不影响运行)。但 `prot/` 根目录与 `prot/js/` 各留一套同名 UI 文件、其中一份是陈旧副本,极易在后续修改时改错文件 —— 且 `prot/paths.js` 的注释声称自己是「仓库路径与依赖解析(单一事实源)」,实际只覆盖 4 个脚本(`export-script-md.js` / `import-script-md.js` / `sync-data-js.js` / `verify-data-js.js`),对这套双份布局毫无约束。

**建议**: 删除 `prot/` 根目录的 7 个 `ui-*.js` + `boot.js` 副本,只保留 `prot/js/` 一套;或反过来保留根目录一套并改 `index.html` 的引用。二选一后,在 `paths.js` 里加一条断言(`prot/js/` 下的文件数 == 预期集合)防止再次分叉。

---

### [轻微] `boot.js` 的剧本注册表硬编码 5 本,且与 `index.html` 的 script 标签形成双写

**文件**: `prot/boot.js:4`

**问题**:

```js
var SCENARIOS = { lisi: window.GAME_DATA, jingke: window.JINGKE_DATA, hanxin: window.HANXIN_DATA, xiangyu: window.XIANGYU_DATA, chensheng: window.CHENSHENG_DATA };
```

`prot/index.html:541-545` 加载 5 个 `*-data.js` script 标签,`boot.js` 再把 5 个全局变量名硬编码映射一次。**新增剧本要改两处**,且漏改任何一处都不会报错 —— `SCENARIOS.huatuo` 静默为 `undefined`。

同时,`prot/index.html` 里搜「liuche|huoqubing|liguang|wangmang|wangzhaojun|huatuo|dongfangshuo|刘彻|霍去病|李广|王莽|王昭君|华佗|东方朔」**零命中** —— 原型页的选择器里根本不存在这 7 本。

**影响**: 轻微(原型页非当前交付主线,`README-SOURCE.md:7` 明写「载体已转向 H5,Lua 版已下线」)。但这是与本文档其余发现同构的「双写 + 无校验」模式。

**建议**: `SCENARIOS` 改为遍历 `window` 上符合 `/_DATA$/` 的键自动收集,或从 `h5/src/data/scenario-meta.json` 派生;`index.html` 的 script 标签与 `boot.js` 的映射表二者取一。

---

### [轻微] `test-keys.js` 的印章图校验恒被跳过,`assets/seals/` 目录不存在

**文件**: `prot/test-keys.js:152-167, 263-264`

**问题**: 该段用 `try { pngs = fsx.readdirSync('./assets/seals') } catch (e) { pngs = [] }` 读目录,读不到就**静默跳过**图侧校验,并在输出里如实标注「assets/seals 未读入,跳过图侧校验」。实测:

```
$ Test-Path assets/seals
False
$ Get-ChildItem assets -Directory
arch  audio  fonts  image  images  ui  video      ← 无 seals

$ node prot/test-keys.js | findstr 印章八值
✔ 印章八值封闭词表：五本全部结局 seal ∈ {循史,苟活,稳健,逆天,败局,归隐,江湖,富家}，每印每本至少各一（assets/seals 未读入，跳过图侧校验）
```

另注:印章图实际在 `h5/src/assets/gallery/seal-*.png`(8 个,与八值词表一一对应),`prot/` 侧的 `assets/seals/` 路径是**原封存 Lua 版的遗留路径**。

**影响**: 轻微。「印章值 ∈ 封闭词表」这条(B42,防静默错图)的**数据侧**断言是有效的;失效的只是**图侧**断言(「改了词表忘了补图」)。由于图已迁到 `h5/src/assets/gallery/`,这条断言实际上已经失去了它要守护的对象。

**建议**: 把 `SEAL_IMG_FOR` 的路径口径从 `./assets/seals` 改为 `h5/src/assets/gallery`,让图侧校验真正生效;顺带这条断言能守住 `h5/src/data/seals.ts` 的 `SEALS` 数组与 `prot/test-keys.js` 的 `SEAL_TABLE` 之间的同步(两处目前是**手抄**关系,`test-keys.js:134-135` 的注释也承认这点)。

---

### [轻微] `test-ui-contract.js` 与 `test-keys.js` 依赖当前工作目录,README 里的仓库根调用方式会崩

**文件**: `prot/test-ui-contract.js:78`、`prot/test-keys.js:156`、`prot/package.json:8`

**问题**: 两处用**相对路径**读仓库文件:

```js
// test-ui-contract.js:78
const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const core = fs.readFileSync('./js/ui-core.js', 'utf8');
```

`./package.json` 与 `./js/ui-core.js` 只在 CWD = `prot/` 时存在。

**证据**(实测,仓库根目录调用):

```
$ cd D:\MUSI\QINGSHIZHI && node prot/test-ui-contract.js
✔ 掷骰标题契约：5 剧本 × 双难度（普通含数字 / 硬核只显档位词）
✔ 回溯契约：5 剧本 backtrack 后 xushi=false、_burned 清空
✔ 分享卡标题契约：5 剧本各自正确（无李斯硬编码）
✔ 成就契约：5 剧本 ACHIEVEMENTS 均含「时不我待」
node : node:fs:483
  return binding.readFileUtf8(path, stringFlags);
             ^
EXIT=1
```

`npm --prefix prot test` 恰好把 CWD 设为 `prot/`,所以 `npm test` 路径下不暴露;但 README-SOURCE.md:62 写的是 `npm --prefix prot test`(没问题),而任何人直接 `node prot/test-keys.js` 就会踩到 —— 讽刺的是 `README-SOURCE.md:70` 正是这么写的(`node prot/sync-data-js.js && node prot/verify-data-js.js`,这两个脚本用了 `paths.js` 的绝对路径所以没事)。

**影响**: 轻微,但属于「换个姿势跑就崩」类脆弱性。`prot/paths.js` 已经提供了 `P.PROT` 与 `readRepo()`,这两个测试脚本没有用它。

**建议**: 两处改用 `path.join(__dirname, 'package.json')` 与 `path.join(__dirname, 'js', 'ui-core.js')`,或直接用 `paths.js` 的 `readRepo('prot/js/ui-core.js')`。

---

### [轻微] `README-SOURCE.md` 与 `prot/package.json` 对测试规模的描述均已过期

**文件**: `README-SOURCE.md:26-34, 61-62`、`prot/package.json:5`

**问题**: README 与 package.json 都还停留在「五本」时代:

- `README-SOURCE.md:28`:「`lua-data/` | 五本剧本 JSON —— **现役数据真源**」→ 实际 12 本;
- `README-SOURCE.md:29`:「`*-data.js` | 由 lua-data/*.json 生成的 JS 产物(**H5 吃这份**)」→ H5 **不吃这份**,H5 直接吃 JSON(见本文档摘要表);
- `README-SOURCE.md:62`:「`npm --prefix prot test` # 规则回归(**8 套**;jingke / chensheng 各 2 项为既有基线红)」→ 实际 **15 个文件**,且全绿(实测 15 个文件全部 exit=0,共 656 条断言);
- `prot/package.json:5` 的 `description` 仍列「五剧本文字原型:李斯/荆轲/韩信/项羽/陈胜」。

**证据**:

```
$ cd prot && (逐个 node 运行 15 个测试文件)
[test-sim.js] exit=0 :: 结果：209 通过，0 失败
[test-jingke.js] exit=0 :: 结果：50 通过，0 失败
[test-hanxin.js] exit=0 :: 结果：43 通过，0 失败
[test-xiangyu.js] exit=0 :: 结果：36 通过，0 失败
[test-chensheng.js] exit=0 :: 结果：45 通过，0 失败
[test-liuche.js] exit=0 :: 全部通过：pass=24 fail=0
[test-huoqubing.js] exit=0 :: 全部通过：pass=29 fail=0
[test-liguang.js] exit=0 :: 全部通过：pass=29 fail=0
[test-wangmang.js] exit=0 :: 全部通过：pass=30 fail=0
[test-wangzhaojun.js] exit=0 :: 全部通过：pass=27 fail=0
[test-huatuo.js] exit=0 :: 全部通过：pass=26 fail=0
[test-dongfangshuo.js] exit=0 :: 全部通过：pass=30 fail=0
[test-ui-contract.js] exit=0 :: 结果：89 通过，0 失败，1 段停用
[test-fate.js] exit=0 :: 结果：9 通过，0 失败
[test-keys.js] exit=0 :: ✔ 键与路由扫描：五剧本全部 req/check 条件键…均无未识别项
EXIT=0
```

「jingke / chensheng 各 2 项为既有基线红」也已不成立 —— 现在全绿。

**影响**: 轻微但直接影响接手人。README 是「怎么构建 & 验证」的唯一入口,三处关键描述(数据份数、H5 吃哪份、测试规模与红基线)都与现状不符。特别是「H5 吃 `*-data.js`」这一条,会让开发者误以为改 JSON 后必须重跑 `sync-data-js.js` 才能让 H5 生效(实际上 H5 直接读 JSON,重跑生成器对 H5 无影响);反过来也会让人以为 `verify-data-js.js` 守着 H5 的数据(它守的是 prot 测试侧)。

**建议**: 更新 README-SOURCE.md 的目录说明与验证段,改为「12 本 JSON(H5 直接读) / 5 个 JS 产物(prot 侧测试读) / 15 个测试文件 / 门禁 = `verify:data` + `test`」;同步更新 `prot/package.json` 的 description。

---

## 4. 对审查任务书若干具体问题的直接回答

**Q1. 「7 本无 JS 产物 ⇒ H5 加载不了」?**
不成立。H5 通过 Vite alias `@data` → `prot/lua-data` 直接 import JSON(`h5/src/data/scenarios.ts:55-66`,12 个 loader),**从不 import `*-data.js`**。H5 能加载全部 12 本。`prot/*-data.js` 是 prot 侧 Node 测试的产物,5 本对应 5 个老测试文件(`test-sim`/`test-keys`/`test-ui-contract`/`test-fate`/`balance-sim`/`path-stats`)+ 原型页。真缺陷是反向的:这 7 本在 prot 侧零门禁(见严重级第 1 项)。

**Q2. `verify-data-js.js` 的比较逻辑?**
`canon()` 做**键序无关的深比较**:数组保序(`v.map(canon).join(',')`),对象键排序后递归,标量走 `JSON.stringify`。**是深相等,不是只比键集**。实测能检出嵌套数组元素改动、新增键、键重排、手改 JS 产物。覆盖面**只到硬编码的 5 本**,且对目录里多出来的 7 本完全无感知(实测把 7 本全改坏,门禁仍全绿)。

**Q3. `sync-data-js.js` 的健壮性?**
- **Unicode**:走 `JSON.stringify(data, null, 2)`,中文正常;显式转义了 U+2028/U+2029(ES2019 前的字符串字面量非法字符),处理得当。
- **嵌套数组**:原样保留,`canon()` 保序比较,正确。
- **null vs undefined**:`JSON.stringify` 会把 `undefined` 的属性**整个丢掉**,但 JSON 源文件本身不可能有 `undefined`,故无实际风险。
- **数字格式**:`JSON.stringify` 输出规范 JSON 数字,`1.0` → `1`、`1e3` → `1000`,语义等价且 `canon()` 用 `JSON.stringify` 归一,两侧一致,**无 1.0 vs 1 的漂移风险**。
- **键序**:`canon()` 排序对象键,故 JSON 侧键序变化不误报。
- **真实问题在别处**:命令行参数静默回落(中等级第 2 项)、CRLF/LF 导致全文件 diff(中等级第 3 项)、以及**头部注释依赖旧文件存在**——删掉产物再生成,剧本说明头就没了(实测:`Remove-Item game-data.js` 后重生成,首行变成 `/* 本文件由 sync-data-js.js 从 prot/lua-data/lisi.json 再生成，请勿手改。 */`,原「《青史志》李斯剧本《仓鼠之局》剧本数据…」整段说明丢失)。头部内容应从数据源或独立模板取,而非从待覆盖的产物里读。

**Q4. 测试质量?**
整体**不是冒烟测试**,断言密度可观(15 文件共 656 条断言,全绿),且大量断言绑定具体数值(如 `g.attrs.wuli === 28 + 3`、`g.ending.id === 'E6'`),这是好的。但存在三类问题:
1. **覆盖不均**:老五本 36–209 条/本,汉七本 24–30 条/本,且汉七本无一断言 `CORRECTIONS` 条数(严重级第 3 项已单列)。
2. **硬编码期望会随数据演进而失效**:`test-sim.js:1357` 的 `poolExpect = [20, 26, 32, 36, 40, 44, 43]`、`test-liuche.js:223` 的 `D.ACTIONS.length === 89`、`test-chensheng.js:689` 的 `D.INIT[k] + TARGET[k] === 80` 这类断言把「当前数据长什么样」固化成了「数据必须长这样」。这在剧本数据频繁迭代时会造成**大量假红**(改数据就得改测试),或反向 —— 开发者为让测试变绿而把数据改回旧形。这是 GDD 09 §9.4「断言绑规则编号而不是绑实现」原则的偏离:这些断言绑的是**数值快照**而非规则锚点。
3. **缺失的跨本不变式**:`ATTRS[].words` 存在性(严重级第 4 项)、`CORRECTIONS` 恰 9 条、`AGE.bands/longevity` 卫生(只对 5 本)、印章图与词表同步 —— 这些都该是跨本断言,现状是逐本硬编码,一改就漏。

**Q5. `test-sim.js`(131KB)/ `balance-sim.js`(61KB) 可维护性?**
`test-sim.js` 是 **66 个编号段落**(`/* ---------- 1. … */` 到 `/* ---------- 66. … */`)的扁平脚本,单文件 2014 行,无外部结构,靠 `pass`/`fail` 计数器与 `console.log` 汇报。可维护性**中等**:段落编号提供了定位锚点,断言与 GDD 锚点注释绑定得相当好(例如「#41 修正池结构:9 条因果化、三段各 3 条」),但 2014 行单文件、无分节模块、无 fixture 复用,是明显的规模临界点。`balance-sim.js` 的问题更严重:**它把 5 本剧本的路线表硬编码成策略偏好**(`NITIAN_PREFS` / `WEILIAN_GATES` / `WEILIAN_EXITS` 三个表,每个 5 本),这意味着换剧本要改表、且未登记剧本会静默用李斯的偏好(见严重级第 3 项的回落问题)。这两者的共同风险是**硬编码期望静默通过**:策略表里没登记的事件走通用评分函数,不会报错。

**Q6. `validate-scenario.js` 的缺口?**
缺口比想象中大(见中等级第 5、6 项):它对**全部 12 本**都判定失败,因为静态规则写死在旧数据形态(11 维 / 五印 / 八格结局 / 五种 type);它的 `declared` 集合是死代码;它的死 flag 检测漏掉 `enterEffects[].setFlags`。**唯一有效的是冒烟对局段**,而那一段恰好是仓库里唯一覆盖 12 本的自动化可玩性检查,却不在任何门禁链上。相对 GDD 09 §9.3 的拒载清单,它还缺:每章事件≥2、结算文本≤60/≤100 分级、属性变动±2~±15 越限豁免登记、序章零代价退出闸存在且唯一、史标记每事件≤1、事功对照表全覆盖、词条全可达+旗标可满足性三步算法、成就单键语法/空挂拒/一声明多成就拒、难度块=引用五列逐格相等、定位词表×难度档名表交叉检查、档位词映射单射可逆推(W3)、注释锚点→GDD 条款存在性核对。**这些缺口大部分被 `test-keys.js` / `test-ui-contract.js` 覆盖了 —— 但那些脚本只覆盖 5 本。**

**Q7. `fate.js` 算什么?接进引擎了吗?测了吗?**
`makeFate(dataMap, rng)` 是一个**纯数据合成器**(UMD,浏览器与 Node 通用):① 五选一主角 → ② 十一维初始属性按 per-attr 上限扰动(clamp 0–max) → ③ 从五本 `RANDOM_EVENTS` 混抽 12 条并重编 id 为 F-1..F-12(先过滤章数越界项,再用不动点求解剔除依赖不可置位 flag 的死事件) → ④ 合并五本 `GLOSSARY`(冲突以主角本为准) → ⑤ 改写 `SCENARIO`(id=`fate`, `noSave: true`)并写入章首注摘要。

- **接入**:`fate.js` **未接入 H5**(`h5/src` 全树搜索「命局|fate|随机命」零命中)。它只被 `prot/index.html` 原型页(`<script src="fate.js">`)与 `prot/ui-home.js` 的 `startFate()` 使用 —— 而 `prot/` 原型页是封存前的遗留载体(README-SOURCE.md:7「载体已转向 H5」)。**引擎侧**:`noSave: true` 由 `engine.js` 的 `exportSave` 消费(SPEC.md:38 登记为「`SCENARIO.noSave` → `engine.js` exportSave」),这一条**是接进引擎的**,且 `test-fate.js` 第 7 段专门验证了它。
- **测试**:`test-fate.js` 9 条断言全过,覆盖:生成卫生(100 局恰 12 条/id 唯一/F- 前缀/SCENARIO.id=fate)、词条完整性(50 局)、扰动带(100 局)、冲突词条优先级、命局摘要文案、3 难度 × 2 局可玩性(达合法结局 E1–E8、无死锁)、引擎侧无存档契约、死事件过滤(200 局 2400 条命中 0)、章数越界过滤(200 局越界 0)。
- **缺口**:命局池只有 5 本数据(轻微级第 1 项);`ATTR_KEYS` 硬编码 11 键含 11 本都没有的 `biancai`(兜底写 0,无实际影响)。

---

## 5. 修复优先级建议

| 顺序 | 动作 | 对应发现 | 成本 |
|---|---|---|---|
| 1 | `verify-data-js.js` / `test-keys.js` / `test-ui-contract.js` / `test-fate.js` / `balance-sim.js` 的剧本清单改为**扫目录**自动收集 | 严重级 1 | 小 |
| 2 | `npm test` 前置 `verify-data-js.js` | 严重级 2 | 极小 |
| 3 | `balance-sim.js` 未登记剧本改为报错退出 | 严重级 3 | 极小 |
| 4 | 补 `chensheng.json` 的 10 条 `ATTRS[].words` + 跨本断言「每维 ≥3 档 words」 | 严重级 4 | 中 |
| 5 | 霍去病本补第 9 条修正 + 跨本断言「CORRECTIONS 恰 9 条 / 三段各 3」 | 中等 7 | 小 |
| 6 | `sync-data-js.js` 参数校验 + 行尾统一 + 头部模板外置 | 中等 2、3 | 中 |
| 7 | `validate-scenario.js` 静态常量改为从数据推导;拆出 `test-smoke-all.js` 进 `npm test` | 中等 5、6 | 中 |
| 8 | `collectSet` 增收 `v.setFlags`;删 `declared` 死代码 | 中等 4 | 极小 |
| 9 | `paths.js` 补「prot/js 目录是 UI 唯一副本」的断言;删根目录旧副本 | 轻微 2 | 小 |
| 10 | 更新 `README-SOURCE.md` 的目录与验证段、`prot/package.json` description | 轻微 6 | 极小 |
