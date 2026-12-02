# attic — 死文件归档

2026-12-02 按《docs/审查报告/全面审查-2026-12-02.md》P2-23 执行。以下文件已无活引用，
从 `prot/` 移出归档于此，**不参与构建与测试**，仅作历史留存。

| 归档位置 | 原位置 | 内容 | 归档理由 |
|---|---|---|---|
| `lua-data/lisi.json.bak-20261026` | `prot/lua-data/` | 李斯剧本数据 2026-10-26 备份 | 备份混在数据真源目录 |
| `devlog-gen/` ×8 | `prot/devlog-gen-day6~17.sh` | devlog DAY6–17 配图生成脚本 | 一次性脚本，写死他机路径，已无运行环境 |
| `portraits/` ×8 | `prot/portraits-*.py` | 立绘审计/切图/导入工具链 | 输入 `assets/` 已出库，工具随原件一并归档 |
| `reports/` ×32 | `prot/reports/` | 平衡模拟/审计输出（bandscan/cull/deadroute/formal/audit） | 纯生成物，npm 可重跑再生成 |
| `bak/` ×2 | `prot/index.html.bak-v215`、`docs/prot/01-index/index.txt.bak-v215` | v2.1.5 时代工作副本备份 | 备份残留（docs/README.md 已更正其"当年并未实际删除"的记录），移此统一留存 |

注：`prot/voice-poly-report.json` 与 `prot/voice-risky-words.json` 已在 `.gitignore` 中排除，留在原位不归档。
