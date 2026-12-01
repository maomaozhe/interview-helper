# 纯语义题单直接交付 SEARCH 完整回执

2026-11-02

## 问题

“找出线上根因 Agent 相关题并全部返回”可能返回 18 个候选，但最终回复只展开前 5 道并询问是否继续。问题不在主机 SEARCH 缺少题干，而在交付链：纯题单被规划成 `SYNTHESIS`，SEARCH 仅作为中间证据；Pi 只看到最多 5 条投影，随后 ANSWER 最多引用 10 题，原 SEARCH 完整回执又被移入 `facts.components`。

## 决策

纯按题意找、筛、选相关题并直接返回题单，即使用户说“最像”“筛选”或“全部返回”，也使用 `DIRECT_RESULT + SEARCH`，`final=true`，由主机直接交付完整 SEARCH 回执。不得为了复述题单再调用 DETAILS/ANSWER，也不得询问是否继续展开。

真正的比较、解释、核查、分析、建议或解答仍使用 `SYNTHESIS`，取证后以 ANSWER 完成。主机不按关键词强行改写 `response_mode`，因为仅凭措辞无法可靠区分题单交付与综合分析。

同步修改 [提示词](../../prompts/query_agent_v18.md) 和 [目标契约](../../src/interview_intelligence/agent/goal_contract.py)，保持主机完成判定权威不变。

## 未采用的方案

- 将模型证据从 5 条扩大到 18/50 条：增加上下文压力，且仍不能保证最终完整交付。
- 用多批 DETAILS 展开题单：重复读取已有结果，每批最多 10 题，也不能消除 ANSWER 复述损耗。
- 将 ANSWER 引用上限提高到 50：把回答工具变成批量题单传输，偏离其解答职责。
- 主机按关键词把 SYNTHESIS 改成 DIRECT_RESULT：会误伤真正需要分析或解释的请求。

## 边界

“全部返回”指完整交付本次 SEARCH 返回的相关候选，不代表题库全集。现有候选上限、相关性状态、PENDING 处理及候选范围警告保持不变；模型证据仍最多 5 条，ANSWER 仍最多引用 10 题。

## 验证

- `tests/integration/test_goal_completion.py` 增加 18 行直接 SEARCH 用例，验证第 6、18 行题干留在最终 `facts.data`，只有一次 `search_questions`，无 `facts.components`，同时模型证据仍为 5 条并保留候选范围警告。
- `tests/node/goal-completion-runtime.test.mjs` 增加 Pi 一步完成用例，验证只发送 SEARCH，不发送 DETAILS/ANSWER，主机回执保留 18 行。
- 2026-11-02 定向执行：Python 22 项通过；Node 30 项通过，其中包含原有证据投影和 ANSWER 上限测试。

这些确定性测试验证主机与 Pi 契约，不证明真实模型路由质量。真实模型验收应分别检查原始找题请求和比较/解释请求；本轮未调用真实模型，也未部署服务。
