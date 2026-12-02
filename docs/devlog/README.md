# 《青史志》开发日志 · 目录

> 聚光灯 21 天 Game Jam 参赛作品。日志按发布日归档,记录每个阶段的设计决策与翻车过程。

| 文件 | 阶段 | 一句话 |
|---|---|---|
| [devlog-day1.md](devlog-day1.md) | DAY 1 | 主题拆解「涌现」→ 五丈原原型 + 批量模拟验证 → 判定片段太薄,转向多剧本 |
| [devlog-day34.md](devlog-day34.md) | DAY 3-4 | 定名《青史志》,核心创新「偏离度」——把历史惯性做成能计算、能博弈的数字 |
| [devlog-day5.md](devlog-day5.md) | DAY 5 | 设计文档全册闭合,冻结 v1.0;验证协议三项可证伪测试落地 |
| [devlog-day6.md](devlog-day6.md) | DAY 6 | 载体反转(JS→引擎 Lua),建三层对拍网;五本正式基线全绿 |
| [devlog-day7.md](devlog-day7.md) | DAY 7 | 对拍网收口 100/100;引擎版上机;纸墨风重做;布局三次改版 |
| [devlog-day8.md](devlog-day8.md) | DAY 8 | 七个不崩的 bug(六个同源);罗盘四版;资源 54.4MB→15.0MB;一个不是我的 bug |
| [devlog-day9.md](devlog-day9.md) | DAY 9 | 对局页重排崩出「裸全局名」第三道闸;规范≠原型图;十页效果图定稿 |
| [devlog-day10.md](devlog-day10.md) | DAY 10 | 新增抉择卡玩法(60 张);揪出四个既有 bug;存档改原子写;26,213 行全量审查 |
| [devlog-day11.md](devlog-day11.md) | DAY 11 | 立绘 13→72 张补齐;全量审校重做 19 张;对局页 v2 落地;配音与音乐上线 |
| [devlog-day12.md](devlog-day12.md) | DAY 12 | 配音全量覆盖 1927 条 + 五首主题曲;封存 Lua 版,转向 H5(规则引擎原样复用) |
| [devlog-day13.md](devlog-day13.md) | DAY 13–16 | H5 四天:六页面+罗盘 → 全量审查(5 高危 15 中危)→ 存档语义换代(v2.2.0 轮次存档)→ 云存档/图鉴/朝代预告 |
| [devlog-day17.md](devlog-day17.md) | DAY 17–19 | 配音换整段合并口径(3854→1200 条)+ 音效系统 + 财富见底锁 + 动效体系四批落地 |
| [devlog-day25.md](devlog-day25.md) | 赛后迭代(10-25) | 激励视频广告六点位接入:续命走死亡拦截不占回溯,容器外零痕迹 |
| [devlog-material-overturns.md](devlog-material-overturns.md) | 附 | 投稿物料翻车记录(非日更) |

## 阅读线索

- **想了解玩法**:DAY 3-4(偏离度与险招)、DAY 1(涌现主题)
- **想了解工程**:DAY 6(对拍网)、DAY 7(引擎化与 UI 架构)
- **想了解踩坑**:DAY 7 的"五层皮"与布局三次改版

## 配图

所有配图位于 `assets/images/devlog/`,由 ImageMagick 脚本生成(脚本已于 2026-12-02 归档至 `attic/devlog-gen/`),
改数据即可复用,保持全系列视觉统一。
