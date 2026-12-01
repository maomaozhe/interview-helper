---
id: project-interview-preparation
status: current
scope: project-and-resume-claims
verified_at: 2026-10-28
sources:
  - path: docs/resume-project-experience.md
  - path: docs/verification/2026-10-06-quality-refinement.md
  - path: docs/status/current.md
  - path: docs/verification/2026-10-27-project-review.md
  - path: src/interview_intelligence/analytics/stats.py
    symbols: [_active_from, _conditions]
  - path: src/interview_intelligence/analytics/listing.py
    symbols: [ranked_query, list_questions]
  - path: src/interview_intelligence/agent/query_service.py
    symbols: [QueryService]
  - path: src/interview_intelligence/agent/harness.py
    symbols: [ToolPolicy, ContextCompiler]
  - path: services/pi-agent/runtime.mjs
    symbols: [runQuery]
  - path: services/pi-agent/server.mjs
  - path: src/interview_intelligence/agent/model_gateway.py
    symbols: [ModelGateway]
  - path: src/interview_intelligence/agent/preferences.py
    symbols: [PreferenceService]
  - path: src/interview_intelligence/agent/feedback_memory.py
    symbols: [FeedbackMemory, query_key]
  - path: src/interview_intelligence/agent/goal_contract.py
    symbols: [UserGoal, completion_for]
  - path: src/interview_intelligence/agent/journal.py
    symbols: [QueryJournal]
  - path: src/interview_intelligence/review/service.py
    symbols: [ReviewService]
  - path: src/interview_intelligence/search/service.py
    symbols: [rrf, eligible_canonical_ids]
  - path: src/interview_intelligence/dedup/service.py
    symbols: [DedupService]
  - path: src/interview_intelligence/providers/runtime.py
    symbols: [RequestLimits]
  - path: src/interview_intelligence/providers/gate.py
    symbols: [ModelCallGate]
  - path: src/interview_intelligence/api.py
    symbols: [create_app]
  - path: src/interview_intelligence/contracts/__init__.py
    symbols: [StrictModel]
  - path: src/interview_intelligence/repository/corpus.py
    symbols: [publish_build]
  - path: eval/metrics.py
  - path: eval/release.py
tests:
  - tests/integration/test_analytics.py
  - tests/integration/test_ranking.py
  - tests/integration/test_goal_completion_api.py
  - tests/integration/test_review.py
  - tests/unit/test_harness.py
  - tests/web/test_query_submission.cjs
  - tests/web/test_workspace_lifecycle.cjs
  - tests/node/business-scope-pending-render.test.mjs
---

# 面经知识库：面试速读与深挖

本页以用户明确确认的2026-10-23求职简历为主版本，按其中的项目经历与专业技能准备。简历原件、联系方式和实习内部材料不收入仓库。代码结论核对到 2026-10-27；历史实验的时间、样本和版本单独保留。本次修复与验证见[体检记录](verification/2026-10-27-project-review.md)。

2026-10-28补充核查：[Pi交互、Agent职责、context与memory](#pi-context-memory)，包含当前实际回调链、单轮/跨轮状态、记忆生效方式和连续对话示例。

## 先抓住三个最有价值的亮点

1. **将自然语言问题转换成不同的事实执行路径。** 完整范围的计数、Top N 和分页走 SQL；语义相似走检索。你要能解释“问题相似”与“出现频率”是两个目标，以及为什么仅对候选池排序不能回答全库高频。
2. **把 Agent 做成受约束的业务执行器。** 模型提计划，主机负责筛选来源、状态版本、工具权限、预算、写入范围和完成判断。亮点在控制边界、故障恢复和实际反例，框架名称只是实现背景。
3. **保留失败和可复核的评测证据。** 分开回归、未见首测、参考修订和发布门禁；解释为什么某项正确率很高仍不发布。能讲清一个失败及取舍，比罗列更多模块更有说服力。

Java 后端面试优先讲 SQL、事务、幂等、状态机和可恢复性；AI 应用面试再展开检索、证据、工具循环和评测。实习里的高 QPS、业务收益属于对应实习场景，本项目没有相同规模的压力测试证据。

## 简历数字：明早先核对这一页

| 简历主张 | 目前可以支持的口径 | 被追问时必须补充 |
| --- | --- | --- |
| 272 篇、4,771 次、4,452 题 | 本轮未找到这组数字的版本证据。本机8000接口 revision400 返回 **171 篇、2,825 次、2,543 题**；历史 revision293 为172篇、2,771次、2,452题 | 本机运行、历史实验和远端部署要分别说明；只保留同一环境、版本和有效范围能够支持的数字 |
| 历史 50 场景全部通过 | query v7 在已见 50 场景上的修复回归 50/50 | 首测是 43/50；这个满分不能代替未见泛化，也不是今天 v18 的新分数 |
| 新 50 组合首次 46/50 | 50 场景、62 轮原始首测，46/50 | 两处参考参数修订后同一预测重评分 48/50，新增模型调用0；不能说模型从92%提高到96% |
| 200 条分类 60.5%→96%，误报74→3 | 历史来源留出集上的联合正确率与误报改善 | 只有3条工程正例；96%整体正确率时，严格工程 Precision 仍只有50% |
| 另200条挑战验证泛化 | 预测前封存、题目不相交，但共享来源；候选未过门禁 | v7 工程 TP/FP/FN=12/5/3，Precision=70.59%、Recall=80%；不能称新来源泛化已经通过 |
| 完整范围统计无需模型 | **直接 SQL 工具执行**无需模型；20组历史 SQL/分页对照通过 | 自然语言入口可能仍用规划模型。SQL与固定事实一致，不证明分类和去重的语义也正确 |

以上来源：[项目经历实验口径](resume-project-experience.md)、[原始首测与修订](verification/2026-10-06-quality-refinement.md)、[历史语料规模](../README.md#评测与结果)及[本轮只读运行核对](verification/2026-10-27-project-review.md#本机运行证据)。本轮只读访问已有本机API，没有修改该服务的数据或运行配置，也没有执行新的真实模型质量评测。

简历项目简介可以先改为下面这段，省去尚无证据的规模数字：

> 面向面试复习构建可追溯知识库，将原始面经中的提问与归并后的标准题分开建模，支持完整范围统计、语义检索、多轮筛选和复习状态管理。基于 Pi Agent Loop 实现受限工具调用、请求幂等和持久化回执，并建立抽取、分类、去重、检索与查询的分层评测。

这是建议文案，原 PDF 未改写。职责用词需与自己实际完成、能解释的工作一致。

## 120分钟复习顺序

| 用时 | 要做的事 | 验收标准 |
| --- | --- | --- |
| 0–15分钟 | 看上面的主张核对表，练习下面的项目介绍 | 每个数字能说出时间、分母、版本、首测/回归、限制 |
| 15–40分钟 | 读 `stats.py`、`listing.py`，画实体和筛选关系 | 解释同一 occurrence、两种计数、稳定分页；手写 SQL |
| 40–65分钟 | 读 `QueryService`、`ToolPolicy`、`ContextCompiler` | 从“下一页”“第一题”“标记掌握”讲清状态与权限 |
| 65–85分钟 | 读 `journal.py`、`ReviewService`、预算与模型锁 | 分析重试、崩溃、重复写入和取消，不混淆几种 ID |
| 85–105分钟 | 读 RRF、去重和 `eval/metrics.py` | 算出 Precision/Recall，解释为何重排可能降召回 |
| 105–120分钟 | 脱离材料回答末尾自测，演示本轮三个修复 | 每题先给结论，再给实现、反例和验证边界 |

时间再少时优先掌握前四项；HNSW、小模型路由和扩展部署可以后读。

Python/Node不是简历里的主技术栈，以下五点也要能结合源码解释：

| 必须熟悉 | 对应本项目的具体问题 |
| --- | --- |
| FastAPI的同步/异步边界 | [api.py](../src/interview_intelligence/api.py) 为什么把同步数据库/工具执行交给 `asyncio.to_thread`；await取消不等于线程被强杀 |
| Pydantic契约 | [StrictModel](../src/interview_intelligence/contracts/__init__.py) 禁止未知字段，枚举/范围/语义校验分层；合法JSON仍可能越权或不符合用户意图 |
| SQLAlchemy事务 | `flush` 把变化送进事务，成功退出事务上下文才提交；查锁、唯一约束和重试的实际边界 |
| Python与Node通信 | Pi的工具schema、host回调鉴权、字段投影及Python/Node契约测试如何保持一致；未修改vendor就不需背上游全部实现 |
| 配置与部署 | Settings、环境变量、Compose、安装包资源和运行版本分别核对；仓库里有新prompt不代表默认启用或服务已更新 |

最后一项的具体默认与覆盖规则只查[运行配置](reference/runtime-config.md)，避免从文件名猜版本。

## 两分钟项目介绍

下面是口述提纲，按实际职责调整，不必逐字背诵：

> 我做的是面向面试复习的知识库。直接把面经切块做 RAG，可以找相似内容，但回答“某公司二面最常问的前40题”时，需要完整范围统计；同一题也会在不同面试里出现，所以我把原始提问与归并题分开。
>
> 入库先保存原文快照和引用位置，再抽取、分类、归并，通过校验后发布 active build。查询侧由 PostgreSQL 提供事实和状态，Elasticsearch 提供语义候选。Agent 生成结构化计划，主机重新检查筛选来源、工具权限、预算和写入范围。多轮问题保留筛选、当前页ID和分页身份，完成与恢复读取持久化回执。
>
> 我最想展开的两个问题是：完整范围统计怎么避免被 Top K 截断，以及重复请求和模型误调用怎么避免改错复习状态。评测中保留了已见回归50/50和新组合原始首测46/50的区别；某些分类和检索指标仍未达标，不能把单模块通过解释成整体质量通过。

接着选一个自己最熟悉的失败展开：额外条件造成空结果、候选结果被当全集、断线后误报超时，或本轮“清除控件却继承旧条件”。讲触发输入、实际输出、定位证据、最小修复、反例测试和仍未覆盖的边界。

## 深挖一：为什么要分 occurrence 和 canonical？

**第一层：** `QuestionOccurrence` 是某场面试中的一次原始提问，带来源和位置；`CanonicalQuestion` 是用于归并展示的题。一个标准题可能对应多次 occurrence，标准题数、提问次数和面试场次分别计数。

**第二层：** 公司和轮次必须在同一场面试/occurrence上满足。例如同一标准题在“腾讯一面”和“字节二面”各出现一次，查询“腾讯二面”应为0，不能分别找到腾讯和二面的证据后拼在一起。

**第三层：** 只统计当前 active build、INCLUDED 文档及 analytics eligible 面试。新 build 失败时保留旧有效数据。改变归并或分类后，上层计数可能仍能正确执行，但事实含义已经变化，必须同时关注语料、标签与索引版本。

手写练习（基础范围，未包含任务分类和日期等扩展条件）：

```sql
SELECT q.canonical_question_id,
       COUNT(*) AS occurrence_count,
       COUNT(DISTINCT i.id) AS interview_count
FROM question_occurrence q
JOIN interview i ON i.id = q.interview_id
JOIN document_build b ON b.id = i.build_id
JOIN source_revision r ON r.id = b.source_revision_id
JOIN source_document d ON d.id = r.source_document_id
WHERE d.active_build_id = b.id
  AND b.decision = 'INCLUDED'
  AND i.analytics_eligible = TRUE
  AND i.company_normalized = :company
  AND i.round = :round
GROUP BY q.canonical_question_id
ORDER BY occurrence_count DESC, q.canonical_question_id
LIMIT 40;
```

应能解释 `COUNT(*)`、`COUNT(DISTINCT ...)` 和后一个稳定排序键。实际路径还要核对[有效范围](../src/interview_intelligence/analytics/stats.py)、[排名与筛选顺序](../src/interview_intelligence/analytics/listing.py)；不能把示例直接当所有业务条件的完整实现。

## 深挖二：SQL Top N、检索 Top K 与分页

**为什么不全部检索？** 截断的候选集遗漏了哪些题无法从自身证明；在Top50里按真实频次排序，也只能得到候选池高频。SQL先明确有效范围，再聚合、排序、分页。

**“先取高频40题，再只看薄弱题”和“薄弱题里取高频40题”一样吗？** 不一样。`review_order` 区分 `AFTER_TOP_N` / `BEFORE_TOP_N`，`ranked_query` 中应用位置不同；你要能给出集合不同的例子。

**分页怎么避免重复和换范围？** SQL用分数及稳定ID继续定位；cursor签名绑定用户、筛选、语料/标签版本、用户状态版本和排序日期等。版本变化要拒绝旧页并重新查询。签名防篡改，不等于加密，也不能替代鉴权。

**语义分页为什么不同？** 普通候选页保存一次核验的至多50题，分页读取同一快照；完整工程工作集另有逐批核验契约。不要把候选cursor送到SQL，也不要把所有SEARCH都说成全量。见[候选分页](../src/interview_intelligence/agent/search_pagination.py)、[完整工作集](../src/interview_intelligence/agent/complete_workset.py)。

<a id="pi-context-memory"></a>

## 深挖三：Pi交互、Agent职责与context/memory

本节于2026-10-28按实际源码补充；先说清分工：**LLM理解请求并提出下一步动作，Pi驱动模型与工具的循环，Python主机管理业务状态、执行、权限和持久化。** 下面以启用Pi的自然语言查询主链为例；结构化UI列表/筛选也有直接SQL入口。

### Pi怎样交互，当前Agent负责什么

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant H as Python主机
    participant P as Pi Node服务
    participant M as 查询模型
    participant D as 领域服务与存储
    B->>H: 用户消息与conversation_id
    H->>D: 创建run并读取会话状态
    H->>H: 编译context、工具策略和预算
    H->>P: POST /run：run_id、prompt、schema、context
    loop 当前用户目标尚未完成且预算允许
        P->>H: 内部模型网关：messages与工具schema
        H->>M: 按主机配置调用模型
        M-->>H: 下一步工具动作
        H-->>P: 返回模型工具调用
        P->>H: 回调对应领域工具
        H->>H: 校验范围、权限、版本和预算
        H->>D: SQL、检索、来源或复习操作
        D-->>H: 业务结果
        H-->>P: 有界证据、session、权限、预算、completion
    end
    P-->>H: 本轮循环完成
    H->>D: 提交最终回执与会话状态、增加版本
    H-->>B: 持久化结果经SSE或状态读取展示
```

**实际接口对应关系：**

1. Python的`execute_query`向Pi服务发 `POST /run`，携带run身份、提示词、QuerySpec schema、编译后的context和剩余执行额度。
2. Pi的`runQuery`创建一个新的`Agent`。它的模型provider指向host的 `/internal/agent/runs/{run_id}/v1/chat/completions`；真实模型endpoint、模型名、凭据、调用锁和额度由host选择。
3. 现代 `query_step_v1` 协议向模型提供 `query_step` 工具，用`action`表达LIST/COUNT/SEARCH/DETAILS/ANSWER等领域动作。Pi将动作映射到host的 `/internal/agent/runs/{run_id}/tools/{tool_name}`；旧协议仍有分领域工具入口。
4. Python校验并执行，返回完整业务回执；Pi给模型的是有界证据与状态投影。返回的新`tool_policy`会更新下一步可用动作，例如展示一页题后，详情工具才具备对应范围；写入还须本轮明确授权。
5. host的`completion.terminal`决定本轮目标是否完成。一个直接列表可以一步结束；“查数量再解释覆盖”需要继续取证/回答。模型自己的`final`字段是结束提议，现代协议的完成依据是host回执。

当前Agent把自然语言目标拆成领域操作，根据工具结果选择后续步骤，处理澄清、范围继承、分页、题目指代和基于证据的回答。数据库负责精确事实，来源服务负责引用，复习服务负责事务写入，Pi把这些能力组织成受控循环。

源码入口：[Python装配与回调](../src/interview_intelligence/api.py)、[Pi循环](../services/pi-agent/runtime.mjs)、[Node服务](../services/pi-agent/server.mjs)、[模型网关](../src/interview_intelligence/agent/model_gateway.py)。

### Context如何装配和控制大小

**Context是本次模型推理实际拿到的信息；memory是可在之后读取的信息来源。** 历史记录被保存，不代表每次都会完整发送给模型。

新run从PG会话状态恢复，再由`QueryService.model_context`与`ContextCompiler`组装：

| 输入 | 模型为什么需要它 |
| --- | --- |
| 当前用户消息、显式UI筛选 | 明确本次要求与用户给定条件 |
| 当前目标与completion | 判断需要直接返回一个结果，还是继续读取并组织回答 |
| 会话filters、排序、列表契约、当前页ID、焦点 | 承接“只看二面”“下一页”“第一题”等表达 |
| 已保存的有效偏好 | 提供语言、岗位、每页数量等默认选择，不能覆盖本轮显式条件 |
| 本次选定的反馈、命中的纠正记忆 | 携带有来源和版本的用户纠正 |
| 本run已经完成的工具结果 | 下一步基于已执行事实继续，而非重复猜测 |
| 当前工具策略及剩余预算 | 告知下一步允许做什么、还有多少执行空间 |

默认编译预算为 **24,000 UTF-8字节**，不是24K tokens。控制方式是字段投影和确定性裁剪：

- 会话通常保存最近至多8条用户原话；编译时默认选最近2条，各最多800字符，同时保留结构化条件和对话焦点。
- 模型保留当前页真实ID；题目摘要、先前回答和证据预览有数量/长度上限。完整业务结果保留在host回执中。
- 实际签名cursor保存在host状态，模型只看到`has_next_page`及列表描述；选择NEXT后由host使用cursor。
- 旧模型的召回扩展与用户原话来源分开投影，避免把上轮模型推断升级为用户硬条件。
- 超限先减少可选证据行、缩短先前回答；必要身份、条件和命令仍无法保留时，返回`QUERY_CONTEXT_TOO_LARGE`。

**24,000字节约束的是编译出的业务context。** Pi在同一run内还会累积本轮模型/工具消息；代码每步刷新工具菜单，并通过新工具结果带回状态，没有对整个Pi历史实施同一24KB重编译或自动LLM摘要。完整模型请求另有大小检查、token额度和步数限制。因此不能宣称整个模型提示词始终只有24KB。

### Memory分别放在哪里，何时读写

最关键的生命周期是：**每个新run创建新的Pi Agent，跨轮延续靠host恢复状态。** `sessionId=conversation_id`在当前适配器中被传入，但没有据此自动从Pi文件或数据库加载历史Agent的实现。

| 信息层 | 保存位置 | 读写和生效方式 |
| --- | --- | --- |
| 本run工作过程 | Pi Agent的消息/工具历史、Python的`run.parts` | 本轮不断加入工具结果；工具回执另落PG，供审计和恢复 |
| 跨轮会话状态 | PG `AgentConversation.state`、turn的前后状态 | 新run读取；保存filters、当前页、列表、澄清、近期原话和焦点；成功完成时事务更新会话并增加version |
| 长期偏好 | PG `UserPreference` | 用户通过偏好入口/API显式保存；有版本、删除和可选过期；新会话仍可提供默认值，普通模型规划不会自动写偏好 |
| 查询纠正 | 原反馈JSON；PG存启用状态、版本和纠正内容投影 | 本次`feedback_ids`可单独选用；用户启用“记住”后，后续按规范化query匹配，最多取3条；可停用 |
| 个人复习事实 | PG `UserQuestionState`、`ReviewEvent` | 本轮授权后事务写入；需要时通过复习状态工具读取。进入候选或浏览题目不会自动标为已掌握 |
| 执行与恢复证据 | PG turn/event/tool invocation | 保存请求身份、事件序号、工具意图/结果和完成状态；用于恢复，不等同于把全部审计日志喂给模型 |

查询纠正的触发键会做Unicode规范化、大小写、空白和部分标点处理，然后比较规范化后的query。当前机制支持明确查询的纠正复用，换一种语义相近说法不保证命中；ES承担题库检索，纠正记忆按上述结构化规则触发。纠正也不会自动改题库标签、训练模型或授予下一轮写权限。

### 用一段连续对话解释context和memory

以下是按当前契约说明的流程示例，本节没有为它新增模型实测：

| 用户说什么 | 系统怎样承接 |
| --- | --- |
| “列出字节Redis高频题，每页5道” | 新run编译请求，执行列表；保存公司/主题、排序、页大小、当前页ID及cursor |
| “只看二面” | 再创建新Pi Agent，从同一conversation恢复公司/主题，结合当前原话更新轮次；host校验后生成新列表 |
| “下一页” | 新run恢复当前列表，模型选择NEXT；host消费保存的cursor，无需模型生成cursor |
| “第一题的来源呢” | 按最新当前页第一个真实ID获取详情与来源，使用工具证据组织回答 |
| 用户在偏好页面保存Java，再开新对话 | 新conversation不沿用旧列表；有效Java偏好仍可作为新请求默认信息 |
| 对某次偏题反馈启用“记住” | 纠正保存为可停用、带版本的个人记忆；之后命中规范化query时加入context |

**面试可这样口述：**

> 当前Agent负责在查题、统计、详情、回答和授权复习操作之间做规划。Python先从PG恢复状态、编译context，再把prompt、schema和run身份交给Pi。Pi驱动模型与工具循环，但模型调用和业务工具都回到host，由host检查范围、权限和预算。每个run都新建Pi Agent，跨轮依靠PG状态恢复；长期偏好由用户明确保存，纠正记忆按规范化query触发。Context只选当前有用的状态和证据，保留真实ID和条件，超预算时有界裁剪。这样“只看二面”“下一页”和“第一题来源”都有明确状态依据，长期信息也有来源、版本和生效边界。

memory入口：[偏好](../src/interview_intelligence/agent/preferences.py)、[纠正记忆](../src/interview_intelligence/agent/feedback_memory.py)、[会话装配与提交](../src/interview_intelligence/agent/query_service.py)、[context编译](../src/interview_intelligence/agent/harness.py)。上述恢复机制仍受现有API进程的run所有权约束，多实例任务接管需要另外的执行协议。

### 补充追问

**Pi负责什么，你实现什么？** Pi提供工具循环与模型交互框架；业务侧负责工具契约、范围、事实查询、状态、回执和策略。能画出：浏览器 → FastAPI → Pi规划 → host工具 → PostgreSQL/ES → 主机回执。Pi的模型和领域工具都经host回调，不把上游框架能力全部算成自己实现。

**为什么不把全部历史直接喂模型？** `ContextCompiler` 提供结构化状态、少量近期原话和有限证据预览，保留身份与筛选。默认预算是24,000 UTF-8 bytes，不能称24K tokens；可选证据缩减后仍超限就报错，不静默截掉命令和ID。

**怎样解释“第一题”？** 由主机当前页ID顺序绑定，不能让模型从旧消息或标准题正文猜ID。用户目标、对话焦点、分页列表和写入授权分别管理。

**工具不暴露就安全了吗？** 还要执行时重新检查 `ToolPolicy.require`，并核对当前请求的明确写意图、状态、题目范围及幂等身份。旧轮“标记掌握”的授权不能继承到本轮重检；模型不能通过工具参数自我授权。

**模型说final能结束吗？** 现代入口先绑定 `UserGoal`；`DIRECT_RESULT` 可由一个完整权威结果完成，`SYNTHESIS` 需要汇集证据后ANSWER。最终由host计算completion，预算耗尽时不能把部分结果写成完整成功。看[完成契约](../src/interview_intelligence/agent/goal_contract.py)与[API回归](../tests/integration/test_goal_completion_api.py)。

## 深挖四：幂等、并发与恢复

先分清身份：`conversation_id` 关联对话；`request_id` 关联本次请求与重放；`run_id` 关联执行和事件；工具ordinal/action ID关联一次动作；复习幂等键关联一次业务写入。

**客户端超时后又点一次，怎么防重复？** 同身份同payload复用结果；同键不同payload冲突。复习写入将事件、用户状态和幂等回执放在事务中，状态带 `expected_version`。幂等解决重复请求，版本校验解决基于旧状态的修改，两者不能互相替代。见[复习服务](../src/interview_intelligence/review/service.py)。

**行锁和乐观锁有什么区别？** 行锁协调事务期间的修改，`expected_version` 判断客户端是否拿着旧版本。行不存在时不能靠“锁住不存在的行”自动解决首次创建竞态，还要核对唯一约束、事务和冲突处理。SQLite离线测试不证明PostgreSQL并发行为。基础原理可查[PostgreSQL16行锁](https://www.postgresql.org/docs/16/explicit-locking.html#LOCKING-ROWS)和[隔离级别](https://www.postgresql.org/docs/16/transaction-iso.html)。

**SSE断开就是任务失败吗？** 不是。按事件sequence读取持久化journal，重复事件去重，先排空事件页再判断终态。浏览器状态读取兜底；恢复原run不等于重新执行一轮模型请求。SSE的事件ID和重连行为见[HTML标准](https://html.spec.whatwg.org/dev/server-sent-events.html#the-last-event-id-header)。

**崩溃恢复能多实例自动接管吗？** 当前能读持久化结果、标记租约过期并按契约恢复；`runs/live_tasks`及Pi回调所有权仍依赖API进程。不能称已有通用分布式Agent队列或严格全链路exactly-once。生产扩展还需任务派发、持久租约/所有权、过期所有者写入防护和幂等副作用协议；这是设计方向，本轮未实现。

## 深挖五：检索、引用与去重

**BM25、Dense、RRF各做什么？** BM25擅长词项匹配，Dense补充语义相近候选；RRF按名次融合，避免直接相加不同尺度的分数。本项目 `rrf` 使用 `Σ weight/(60+rank)`，保留分路分数；部分软偏好支路有不同权重，不能说所有支路永远等权。见[本地实现](../src/interview_intelligence/search/service.py)及[Elastic8.19原理](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/rrf.html)。

**Rerank一定更好吗？** 不一定。召回池、过滤策略、重排错误、证据格式失败都可能减少有效结果。历史扩充判断池后Dense Recall@10为69.04%，Hybrid+Rerank为60.29%；要同时看Precision、Recall、NDCG、错误类型与延迟，不拿旧判断池的提升替代当前结果。

**为什么引用原文了还不一定相关？** hash/span只能证明文本确实存在；还要证明当前题在问对应对象、任务与约束，不能借邻题完成语义。引用格式错误与语义拒绝分开记录，PENDING也不能当CONFIRMED。

**向量很相似就合并吗？** 向量用于候选，Judge区分SAME/RELATED/DIFFERENT。误并会污染频次与标准题，不能把“都关于Redis”当同题。小规模默认auto在不足10,000条时使用向量化精确路径；HNSW候选加增量精确扫描是可选路径，不能说当前所有入库都走ANN。

**ANN100%是什么意思？** 历史60条缓存向量探针与全量精确Top10一致，证明该候选实验的一致性；不是SAME语义召回率，更不是整条入库链路100%正确。见[历史性能口径](resume-project-experience.md)。

## 深挖六：发布一致性、成本与评测

**PostgreSQL和ES如何保持一致？** PostgreSQL是事实来源，ES是可重建投影。`publish_build` 在事务内切换active build、增加CorpusRevision、登记IndexSyncTask；索引落后时明确报就绪问题。数据库提交与ES写入不是一个跨存储原子事务。见[发布实现](../src/interview_intelligence/repository/corpus.py)。

**为什么模型锁要共享？** `ModelCallGate` 使用线程锁和进程间文件锁，API/worker要挂载同一锁文件；默认请求结束后有间隔。Windows本地和Linux容器各用不同文件就不能互斥。锁只约束参与这套协议的调用，不代表供应商全局限流。见[模型门](../src/interview_intelligence/providers/gate.py)。

**预算怎么控制？** 整轮共享deadline、调用计数与token预留；规划、回答、embedding和rerank不能各拿一份新预算。未知usage按预留保守计费。源码默认600秒、规划/回答8次、共享24次、256,000 tokens，具体环境可覆盖；这些是上限，不是实测延迟或成本收益。见[限制实现](../src/interview_intelligence/providers/runtime.py)及[配置覆盖](reference/runtime-config.md)。

**分类为什么96%还不通过？** 类别不平衡时整体accuracy掩盖少数类。挑战集12个TP、5个FP、3个FN：Precision=12/17，Recall=12/15；分别低于90%/85%门槛。先回答混淆矩阵，再解释业务代价，避免只报总体正确率。

**评测如何防止自我证明？** 冻结输入、源hash、参考、预测与版本；首次失败留存；用于修复后归回归集。参考由Agent审核的要说明 `human_verified=false`。模型预测不作为独立答案，重评分也不算新预测。当前工程测试通过与整体语义门禁通过是两类证据。见[指标代码](../eval/metrics.py)、[发布检查](../eval/release.py)、[现状](status/current.md)。

## 这次修复可以怎样讲

| 使用问题 | 定位方法与修复 | 可展开的工程点 |
| --- | --- | --- |
| 候选页公司改为“全部”仍被限制 | 比较SQL与候选请求：遗漏字段会继承；对改变的字段显式传null，改父主题同时清子主题 | 空值与缺省、接口契约、多轮条件来源、实际回调回归 |
| 账号失效后迟到响应可能回填旧内容 | 延迟复习/偏好请求后触发失效；请求绑定账号代次，旧响应终止，清空来源和诊断 | 异步竞态、页面状态隔离、服务端鉴权与客户端防护的分工 |
| 受理后首次状态读取挂起时不能及时停止 | 在SSE建立前挂起状态读取，点停止；首次读取也绑定AbortSignal并发送run取消 | 受理不等于完成、取消窗口、保留同一请求恢复身份 |

三项都保留修复前失败和修复后测试。本轮使用合成数据和确定性模拟；未对线上账号、真实模型或多实例负载作验收。源码集中在[app.js](../src/interview_intelligence/web/assets/app.js)，测试与命令见[本轮记录](verification/2026-10-27-project-review.md)。

## 针对简历的追问准备

| 简历方向 | 可能接着问 | 应掌握的区别 |
| --- | --- | --- |
| Java并发、CAS、线程池 | Python/Node为什么还需要锁？异步取消能中止线程吗？ | 语言原子操作、数据库版本条件、行锁、进程锁分别保护什么；取消信号需要底层协作 |
| 异步同步与失败重试 | 重试与重复副作用怎么区分？任务状态与用户看到的状态一致吗？ | 请求/动作身份、事务边界、回执、重试策略；不要只说“失败就重试” |
| 缓存架构与一致性 | 为什么PG/ES不同步不能按三级缓存直接解释？ | 检索投影的版本与可重建性；用户状态、事实和检索候选有不同更新路径 |
| 弹窗日/小时频控 | 两个窗口怎样同时生效？并发是否会超发？跨零点、过期、失败和AB分组怎样处理？ | 解释实际采用的窗口、键设计、原子操作及验收证据；简历中的“QPS ~k”缺少完整数值，先补可验证的监控口径或删除该占位表述 |
| 接口批量化与性能优化 | 这个项目的耗时主要在哪里？你测过P95吗？ | 模型排队、首token、生成、embedding、rerank、SQL分段计时；单样本不当P95 |
| 熟练AI辅助开发 | 哪些决定是你作出的？AI写错你怎么发现？ | 当场复现一个反例、读核心代码、解释拒绝某候选的证据；用实际检查代替token消耗量 |
| Python项目对应Java岗位 | 如果改用Spring Boot会保留什么？ | 保留领域模型、契约、事实粒度、幂等与评测；替换框架不自动获得正确性 |

## 明早可以直接验收的十道自测

先遮住前文口述，每题按“结论→源码→反例→验证”回答，能定位文件后再算掌握：

1. 在白纸上画出原文、revision、build、面试、occurrence、canonical的关系，并指出统计入口。
2. 举例证明同一标准题的“腾讯一面＋字节二面”不能满足“腾讯二面”。
3. 手写上面的SQL，并解释为什么Top K重排不能替代它。
4. 分别解释“高频40里薄弱”和“薄弱里高频40”的执行顺序。
5. 从自然语言“下一页→第一题来源→标记掌握”跟踪ID、状态、权限和版本。
6. 分析“已写入但响应丢了”的恢复过程，说明何时同键重放、何时新请求。
7. SSE断开、模型失败、用户取消、API进程崩溃分别如何判定？哪一种能自动跨实例接管？
8. 计算12/5/3的Precision与Recall；解释为什么96%不能证明工程题筛选合格。
9. 复现本轮的一个失败测试，解释为何修复前失败、修复后通过，不改变断言求通过。
10. 列出两项尚未解决的真实边界，并提出能区分原因的下一步验证，不给没有证据的性能承诺。

能稳定回答1–8，就能把简历前三条讲扎实；9–10用来展示自己确实理解这套系统及其边界。
