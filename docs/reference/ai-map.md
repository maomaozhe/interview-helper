---
id: ai-navigation-map
status: current
scope: both-repositories
verified_at: 2026-12-23
sources:
  - path: src/interview_intelligence/config.py
    symbols: [Settings, load_settings, discover_corpus_documents]
  - path: src/interview_intelligence/agent/service.py
    symbols: [AgentService]
  - path: eval/census.py
    symbols: [audit_snapshot]
  - path: scripts/check-eval-assets.py
    symbols: [main]
  - path: compose.yaml
  - path: docs/status/current.md
---

# AI 地图

先读这一页，再决定要打开哪一份长文档。历史报告里的“已发布”“当前”只代表当时。

## 两个仓库

| 仓库 | 有什么 | 没有什么 |
| --- | --- | --- |
| `interview-helper` | 代码、文档、合成评测、`data/gold/v1` 空草案 | 面经原文、金标、快照、密钥 |
| `interview-helper-private` | 同一代码，加上 `md/`、`data/gold`、`data/snapshots` | 可直接调用的模型密钥。`.env` 不入库 |

`md/issue.md` 是运维流水，两边都排除在语料之外。私有仓这份比公开仓长，多出来的条目已经写进 `docs/verification/`，不要把它当新事实。

## 五个运行事实

1. 推荐拓扑仍是 API、Pi、worker、PostgreSQL、Elasticsearch。查询默认 `query_agent_v18`，预算 8 次规划 / 24 次共享调用 / 256000 tokens / 600 秒。
2. PostgreSQL 是事实，Elasticsearch 是投影。`current_revision != indexed_revision` 时检索报 `INDEX_NOT_READY`，SQL 仍可用。
3. 普通 SEARCH 最多 50 个候选。SQL LIST/COUNT/STATS 才是完整范围。候选里的频次不是全库高频榜。
4. 纯找题、筛题、列题走 `DIRECT_RESULT + SEARCH`，主机交付完整回执。比较、解释、建议走 `SYNTHESIS`，取证后再 ANSWER。
5. 查询执行对象在 API 进程内存里。事件持久化不能推出另一进程可以接管同一次 Pi 回调。

## 不要从文件存在推出“正在生效”

| 看到 | 实际 |
| --- | --- |
| `config/models.yaml`、`retrieval.yaml`、`scoring.yaml`、`pricing.yaml`、`aliases/*.yaml` | 运行时不加载。生效入口是 `Settings`、`analytics/ranking.py`、`company.py` |
| `prompts/` 里最大的版本号 | 只有 `Settings.query_prompt_version` 指向的文件生效，现为 v18。旧文件留给重放 |
| 重排候选 v43 / scope v26 | 工作区候选，已在本机 WSL Docker 验证常见问题检索；2026-10-16 的 SSH 记录仍是 v15 / scope v6 |
| `data/inbox/` | 未入库草稿，不是语料。链接中的会话 token 已删除。`discover_corpus_documents` 只收 Markdown，并排除 `issue.md` |
| 离线测试通过 | 不证明真实模型语义通过。完整 V1 门禁仍是阻断 |

## 私有语料身份

私有仓 `md/` 里可导入的 Markdown 是 190 篇。已导出、可普查的快照是 `data/gold/user-scope-five-20261016-v2/snapshot`：

| 项 | r295 导出（2026-10-16） |
| --- | --- |
| 纳入 / 排除文档 | 172 / 12 |
| 面试 | 187 |
| 有效提问 | 2,807 |
| 标准题 | 2,482 |
| 快照 | corpus 295 / index 295 / annotation 31 |

这不是 r293 历史实验的 2,771 次 / 2,452 题，也不是空库 revision 0。简历里另一组更大的数字没有仓库证据。

## 验收按层跑

```bash
python scripts/check-docs.py
python scripts/check-eval-assets.py
python -m eval census --output data/reports/census-new
python -m eval system --gold-root <私有仓根> --output data/reports/system-new
python -m eval demo --output data/reports/evaluation-demo-new
python -m pytest -q tests/unit/test_snapshot_census.py tests/unit/test_eval_assets.py
```

输出目录必须是新的。公开仓没有私有快照时，封存检查和普查打印 `SKIPPED` 并成功退出。真实模型采集仍走 [评测手册](../../eval/README.md)，并且要显式 `--allow-live`、预算和隔离账号。

部分金标在 Windows 上按 CRLF 封存。`.gitattributes` 对这些文件使用 `eol=crlf`，仓库里仍是 LF，检出后回到封存字节。不要为了统一换行去改 `freeze.json`。

## 代码先看哪里

| 问题 | 文件 |
| --- | --- |
| 请求怎么进来、预算和 Pi 怎么接上 | `src/interview_intelligence/api.py` |
| 目标、工具、回执 | `src/interview_intelligence/agent/query_service.py`、`agent/goal_contract.py` |
| 检索和相关性 | `src/interview_intelligence/search/service.py`、`search/reranker.py` |
| 导入和发布 | `src/interview_intelligence/worker.py`、`ingestion/pipeline.py` |
| 页面 | `src/interview_intelligence/web/assets/app.js` |
| Pi 循环 | `services/pi-agent/runtime.mjs` |

改工具字段时改 `agent/tool_definitions.py`，再跑 `python scripts/sync-tool-contract.py --check`。业务约束查 [不变量](invariants.md)，模块和测试查 [模块导航](module-map.md)，能力是否验收查 [当前状态](../status/current.md)。
