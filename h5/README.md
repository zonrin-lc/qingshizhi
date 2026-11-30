# 《青史志》H5

水墨历史抉择游戏《青史志》的现行载体:Vite + TypeScript。
规则引擎单一真源在 `../prot/engine.js`(不拷贝,直接复用);剧本数据在 `../prot/lua-data/*.json`。

> Lua / UrhoX 旧版已于 2026-10-13 封存,见 `../docs/封存说明-2026-10-12.md`。

## 常用命令

```bash
npm run dev            # 开发服务器(先跑 verify:data 数据校验)
npm run build          # 构建:verify:data + verify:font + tsc --noEmit + vite build
npm run test:browser   # 全套浏览器回归(先 build,再跑 tests/run-all.cjs 全部套件)
```

- `verify:data` — 剧本数据校验(`scripts/verify-data.mjs`)
- `verify:font` — 字体子集覆盖门禁(正文用字必须都在霞鹜文楷子集里,见 `tools/check-font.py`)
- 单个测试:`node tests/<套件>.cjs`(如 `node tests/voice.cjs`);各套件说明见 `tests/README.md`

## 目录

```
src/
├── game/       规则接入与玩法系统(session/saves/collection/voice/audio/ads/leaderboard…)
├── ui/         页面与组件(menu/select/savepage/gallery/settings/wheel/cast…)
├── data/       剧本加载与静态数据(scenarios/covers/scenario-meta)
├── styles/     样式(按页面分文件)
└── assets/     构建进包的资源(voice/bgm/sfx/char/portrait/cover…)
tests/          浏览器回归套件(run-all.cjs 汇总,lib/harness.cjs 驱动)
tools/          构建与资产工具(字体门禁、配音落位、截图等)
```

## 约定

- 配音只出 webm 单格式;落位走 `tools/place-voice.cjs`,口径见 `tests/voice.cjs` 头注释
- 剧本封面统一走 `src/data/covers.ts` 的 `coverOf(key)`,不要在页面里私抄封面表
- 中文正文新增用字后必须过 `verify:font`(build 已含);缺字重新生成字体子集
- 改完跑 `npm run test:browser`;dev 路径由 `tests/dev-check.cjs` 单独盯

## 文档

- 设计文档全册:`../docs/gdd/`(13 分册)
- 规则权威口径:`../prot/SPEC.md`
- 剧本内容导出(可脱离代码读):`../docs/剧本内容导出_2026-11-07/`
- 文档总索引:`../docs/README.md`
