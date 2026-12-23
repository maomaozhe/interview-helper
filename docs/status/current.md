---
id: current-project-status
status: current
scope: workspace-and-scoped-ssh-runtime-evidence
verified_at: 2026-12-23
runtime_verified: false
sources:
  - path: docs/status/history.md
  - path: docs/verification/2026-10-27-project-review.md
  - path: docs/decisions/2026-11-02-direct-semantic-result.md
  - path: src/interview_intelligence/agent/goal_contract.py
    symbols: [UserGoal, completion_for, restore_completion]
  - path: prompts/query_agent_v16.md
  - path: prompts/query_agent_v17.md
  - path: prompts/query_agent_v18.md
  - path: docs/plans/2026-10-19-query-goal-completion.md
  - path: src/interview_intelligence/agent/evidence_projection.py
    symbols: [project_row, project_meta]
  - path: src/interview_intelligence/agent/tool_definitions.py
  - path: scripts/sync-tool-contract.py
    symbols: [generated_section, generated_evidence_section]
  - path: src/interview_intelligence/config.py
    symbols: [Settings]
  - path: compose.yaml
  - path: src/interview_intelligence/agent/query_service.py
    symbols: [QueryService, QueryService._requested_pipeline]
  - path: src/interview_intelligence/worker.py
    symbols: [build_worker_services]
  - path: src/interview_intelligence/agent/task_annotation.py
    symbols: [annotate_tasks]
  - path: src/interview_intelligence/dedup/provider.py
    symbols: [OpenAICompatibleJudge]
  - path: docs/verification/2026-10-14-query-timeout-frequency.md
  - path: docs/verification/2026-10-15-source-optimization.md
  - path: docs/verification/2026-10-15-project-consolidation.md
  - path: eval/suite.py
    symbols: [run_suite]
  - path: eval/release.py
    symbols: [verify_report, check_bundle]
  - path: eval/query_results.py
    symbols: [build_query_results, score_query_results, source_references_for_case]
  - path: eval/answer_quality.py
    symbols: [validate_answer_rubric, score_answer]
  - path: eval/answer_reviews.py
    symbols: [load_answer_reviews]
  - path: src/interview_intelligence/search/scenario_scope.py
    symbols: [scenario_proof_assessment]
  - path: src/interview_intelligence/search/reranker.py
    symbols: [LLMReranker.repair_primary_evidence, LLMReranker.repair_scope_evidence]
  - path: src/interview_intelligence/search/evidence.py
    symbols: [candidate_source_context]
  - path: src/interview_intelligence/search/design_scope.py
    symbols: [design_proof_assessment]
  - path: src/interview_intelligence/analytics/semantic_audit.py
    symbols: [build_amendment, project_amendment]
  - path: src/interview_intelligence/analytics/semantic_scope.py
    symbols: [load_semantic_scope, semantic_scope_version]
  - path: src/interview_intelligence/agent/collection_selection.py
    symbols: [CollectionSelection]
  - path: src/interview_intelligence/analytics/engineering_categories.py
    symbols: [engineering_collection_categories]
  - path: src/interview_intelligence/analytics/listing.py
    symbols: [list_questions]
  - path: src/interview_intelligence/analytics/semantic_scope_import.py
    symbols: [build_scope_import_artifact, import_semantic_scope]
  - path: scripts/import-semantic-scope.py
    symbols: [main]
  - path: prompts/query_agent_v15.md
  - path: docs/plans/2026-10-15-evaluation-readiness.md
  - path: docs/reference/ai-map.md
  - path: eval/census.py
    symbols: [audit_snapshot, write_census]
  - path: scripts/check-eval-assets.py
    symbols: [gold_issues, snapshot_issues, main]
  - path: eval/system.py
    symbols: [audit_catalog, write_system_report]
  - path: eval/system_labels.py
    symbols: [build_routing_rows, build_sql_rows]
---

# 当前工作区状态与证据入口

**核心功能已有实现；SSH 实际服务身份已核验，完整 V1 语义质量门禁仍未通过。**

## 最新进展

- **2026-12-24**：新增可复用的 33 组实时多场景端到端评测（`python -m eval live-cases`，见 [eval/live_cases.py](../../eval/live_cases.py)、[live_case_suite.json](../../eval/scenarios/live_case_suite.json) 与 [评测手册](../../eval/README.md)），覆盖宽主题、排障、场景题、工程设计、算法与手写代码/SQL、精确 SQL 统计、多轮继承与重置、复合问答、负例防幻觉及题库直搜 10 类真实查询；同步复核 6/6 模块离线 `eval system`（`COMPLETE_OFFLINE`，30 份封存零差异）。根据实测坏例补齐 4 项根因修复：`query_scope.py` 修复“重新开始”重置与“全部方向”防二次澄清并增加未提及粗粒度 L1 退化转 `SEARCH` 守护、`query_service.py` 暴露 `filter_catalog.topics` 并在显式重置时清空上下文历史、`scenario_scope.py` 支持并列场景分支与高并发限流/秒杀句式、`prompts/query_agent_v18.md` 收紧全库算法榜/手撕代码/手写 SQL 与 `DIRECT_RESULT final=true` 规则。离线核心测试 711 项 + Node/Web 179 项（1 skip）+ 契约/封存/文档/密钥扫描全通过；实时评测暴露并记录上游 `ark-code-latest`（`auto` 路由）偶发规划波动。本轮已在本机 WSL Docker 部署并通过实测，仍不等同于完整 V1 冻结人工金标门禁通过。
- **2026-12-23**：修复本地常见问题检索与可用性阻塞并在本机 WSL Docker（`r537/i537`，Agent Plan `/api/plan/v3`）重建验证：
  - `citations.py` / `scenario_scope.py` 在存在 VERIFIED 原问时不再向主排 `task_evidence` 与场景 `scenario_options` 枚举注入标准题 `qN`；
  - `reranker.py` 推进至 `rerank_v43_broad_topic_and_source_task_enum` / `scope_verify_v26_broad_topic_focus`，修正“常见问法/面试题”宽查询被误判 `ADJACENT` 及纯场景查询主排缺场景定义的问题；
  - 修复 `api.py:retry_failed` 空 run、`query_service.py` / `api.py` 上游 HTTP 错误码归整、`web/assets/app.js` 友好提示与空 partial 文案、以及 `scripts/start-local.ps1` 在 GBK PowerShell 中文路径下 `wslpath` 解码乱码。
  - 验证范围：相关 Python 593 项、Node/Web 179 项（1 skip）、工具契约/评测资产/文档结构检查通过（全量离线 pytest 3,380 pass / 3 skip，仅 2 项未修改历史 prompt v13/v14 因 Windows `autocrlf` CRLF 字节超限）；本机 16 组常见问题 API 联调与 `http://localhost:8000/` 浏览器实测通过。以上仅为本机实现、部署与开发联调，SSH 基线仍为 v15/v6，完整 V1 冻结金标语义门禁仍未通过。
- **2026-12-10**：当前测评用 `python -m eval system` 一次复检六模块。抽取 30、任务分类 538、去重 206、检索 59 沿用 10 月封存；查题计划 50 条和 SQL 20 条是本次按委托阅读工具契约、并用 r295 冻结 facts 独立算出的标注，`human_verified` 仍为 false。检索只覆盖来源锚点。离线齐套不是完整 V1 语义通过。
- **2026-12-09**：私有仓已带回语料和金标。今天先读 [AI 地图](../reference/ai-map.md)：公开仓只有代码，私有仓才有 `md/` 与 `data/gold`。r295 导出为 172 篇纳入、187 场、2,807 次提问、2,482 道标准题；本地空库 revision 0 不是这个数字。Windows 封存的金标文件用 `.gitattributes` 的 `eol=crlf` 保持原字节。`python -m eval census` 核对这份快照且不调用模型。完整 V1 语义门禁仍未通过。
- **2026-11-02**：纯按题意找题、筛题、列题一律使用 `DIRECT_RESULT + SEARCH`、`final=true`，由主机直接交付完整回执，不再为复述题单调用 ANSWER。提示词 v18 与目标契约同步，取舍和未采用方案见[决策记录](../decisions/2026-11-02-direct-semantic-result.md)。
- **2026-10-27**：修复候选页筛选无法清除、账号失效后迟到响应回填、首次状态读取/正文读取期间无法及时取消三类 Web 问题。源码修复、回归证据与未覆盖边界见[体检验收](../verification/2026-10-27-project-review.md)；面试口径见[面试速读与深挖](../interview-preparation.md)。
- **2026-10-26**：本机 v18 完成 20 组 / 41 轮真实多轮评测，累计 192 次调用、1,775,441 token；严格门禁保留 7 PASS / 10 FAIL / 3 UNKNOWN，语义检索仍有漏召回，完整 V1 未通过。详见[状态流水](history.md)与[20 组诊断](../plans/2026-10-15-evaluation-readiness.md#20-组真实多轮诊断2026-10-26实施前)。

10-14～10-26 的逐日工作、预算与失败证据保留在[状态流水](history.md)；本页只维护“今天是什么状态”。

目前主要缺口：

- 质量：抽取、归并和任务分类仍有未解决边界，检索仍有漏召回与延迟。
- 运行：查询执行仍依赖 API 进程；导入版本记录、索引策略和事务边界待整理。
- 证据：SSH 基线与隔离评测有独立文件、进程和锁证据；页面/SSE 链路、未见来源质量与完整发布结论仍待验证。

完整运行从 [普通 Compose / Windows WSL](../development.md#推荐完整运行普通-compose) 开始；默认开关、模型和提示词只查 [运行配置](../reference/runtime-config.md)。本页分别登记工作区源码与本批 SSH 基线核验，`verified_at` 不代表部署日期。

<a id="能力运行版本与验收状态"></a>

## 能力与验收状态

“已实现”指源码具备能力，不替代功能或质量验收。下表保留主要开放问题；实现细节和验证入口见 [模块导航](../reference/module-map.md)、[业务不变量](../reference/invariants.md)。

| 已实现能力 | 剩余边界与下一步 |
| --- | --- |
| 入库：快照、抽取校验/缓存、单文档发布、索引重建 | 全量召回、独立问题拆分和轮次仍有缺口。对齐 API 入队固定 v2 与 worker 实际配置，明确批次/文档 run 父子关系，评估逐文档全量索引及长事务。 |
| 归并：候选检索、Judge、canonical 归并 | 误并/漏并仍在；明确 `needs_review` 未被 materialize 消费时的复核状态契约，以及事务内模型调用边界。今天的生产 resolver 待核验。 |
| 分类：独立标注、审核草稿及发布 | 先裁清新旧政策冲突与未裁来源，验证新旧参考集，再扩展未见来源；查询默认要求 `VERIFIED`。 |
| SQL：有效范围 LIST / COUNT / STATS、签名分页 | `ALGORITHM_PROBLEM` / `ENGINEERING_DESIGN` 使用独立来源审核和版本；工程完整列表不再受 SEARCH50 限制。守护 occurrence 同范围筛选、标准题与提问次数区分、审核覆盖及签名分页；不完整证据不能称全集，SQL 正确不证明上游分类/归并或审核语义正确。 |
| 检索：BM25 / Dense / Hybrid、相关性核验 | 验证真实来源的召回与误报，调查核验损失、完成事件延迟。SEARCH频次只覆盖候选；普通SEARCH仍最多50候选；工作区对原明确工程全集再细化业务的请求已实现完整工作集逐批核验和分页，语义质量及线上发布验收尚未通过。 |
| 查询 Agent：大集合数量预览、分类/全量选择、工具、回答、重查、预算权限、持久化事件/SSE/轮询/取消 | runs / live_tasks 在 API 进程内，Pi 回调依赖其所有权；多实例接管待协议与验证。工具、pipeline 与证据声明已收敛；下一步核对兼容检索入口，逐项拆执行生命周期。 |
| 用户功能：账号、个人模型、偏好、纠正记忆、复习、使用记录 | 保持授权、隔离和幂等，核对实际账号/模型配置。共享题库、向量与导入模型不随个人模型切换；纠正记忆按规范化查询匹配，使用次数不证明检索质量。 |
| 评测：统一 suite 入口、预检、恢复、版本封存、来源结果评分与门禁 | [手册](../../eval/README.md) 含固定五问参考及历史复现；最新候选四问实测仅Agent成功，主重排错误、共享门禁等待与证据漏题仍阻断。算法更正的隔离事实发布/运行绑定仍缺，不能只换代码宣称真实全集已修；完整 V1 阻断、历史数据与门槛保留。 |

<a id="工程收口与后续边界"></a>

## 按问题查看证据

只需了解现状可读到这里；以下供追溯具体结论。历史报告的测试数不是本次重新执行结果。全部一次性验收按日期列在[验收索引](../verification/README.md)。

- **工程收口**：[10-15 验收](../verification/2026-10-15-project-consolidation.md) 记录主题提交、SQL / Python 排名共用政策，以及错误映射/结果呈现的首轮拆分与验证；分布式接管、入库索引策略、语义门禁仍开放。
- **来源质量**：[10-15 来源评测](../verification/2026-10-15-source-optimization.md) 绑定历史 r293 / i293 / a30，非最新生产库。抽取 v6 定向修复通过但仍有缺口；归并 v3 在同一 206 对上 SAME precision 为 91.30%，低于 95% 门槛，来源上下文仅由实验入口显式使用；分类 v9 新集改善但旧回归仍阻断。三个候选均未部署，默认保持；抽取 v6 亦未启用。先完成未裁边界和新旧回归，再扩展未见来源。
- **部署证据**：本批 SSH 基线与隔离先导见[执行检查点](../plans/2026-10-15-evaluation-readiness.md#第二批执行授权与检查点)。[10-09 本地服务](../verification/2026-10-09-local-deployment.md)、[账号与模型](../verification/2026-10-09-qwen-tenants.md)、[使用与复习](../verification/2026-10-09-question-usage.md) 保留各自历史范围。
- **SQL 与查询专项**：[10-14 算法全集](../verification/2026-10-14-byte-algorithm-all.md)、[频次与超时修复](../verification/2026-10-14-query-timeout-frequency.md)、[管理观测](../verification/2026-10-14-agent-observability.md) 仅证明当次范围，不等于完整 V1 或今天生产版本。
- **Web 会话与账号状态**：[10-27 体检](../verification/2026-10-27-project-review.md) 记录筛选清除、迟到响应隔离与取消失效的修复和测试；仅工作树源码，不替代部署验收。
- **目标完成与直交**：[11-02 决策](../decisions/2026-11-02-direct-semantic-result.md) 说明纯语义题单为何走 DIRECT_RESULT；复合目标与来源事实分离见提交 `83a9c67`。
- **未闭环事项**：[MCP 接入](../plans/2026-10-08-mcp-integration-research.md) 未实施；[10-12 业务设计修复](../plans/2026-10-12-business-design-spec.md) 的最终验收文件缺失，工作区代码不能补足发布/验收证据。

候选与历史复现从 [评测入口分类](../../eval/README.md#入口分类通用评测候选实验与历史复现) 查找。文件版本更高、已打包或有测试均不表示已启用；旧报告中的“尚无结果”属于当时状态，归并 v3 结果以上述 10-15 报告为准。历史问题见 [复盘索引](../retrospectives/README.md)；返回 [知识库首页](../README.md)。
