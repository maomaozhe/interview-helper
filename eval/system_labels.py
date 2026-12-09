"""Current delegated labels for the 2026-12-10 evaluation release.

Routing rows are plan contracts read from the tool definitions. SQL rows are
not written here: their expected ids are computed from a frozen facts export
by eval.system_labels.build_sql_rows, then sealed. Neither set is a live
model score, and neither sets human_verified.
"""
from __future__ import annotations

REVIEWER = "Grok / system-20261210"
REVIEWED_AT = "2026-12-10T00:45:00+08:00"
GUIDE = "annotation_v2"
AUTHORIZATION = {
    "policy": "delegated_agent",
    "thread_id": "bc-e17fc97e-2d1e-480c-b63b-7434834c0d33",
    "user_instruction": "你来主导整个测评的完善，人工打标也是你来做。最后希望你产出一套完整的测评体系",
    "basis": "The user assigned labeling and the finished evaluation system to this agent on 2026-12-10.",
}

SQL_REQUESTS = [
    {"id": "sql-global-top10", "message": "频率最高的 10 道题", "request": {"top_n": 10, "page_size": 10},
     "focus": "全库按出现次数取前 10，不另加公司或主题。"},
    {"id": "sql-byte-top10", "message": "字节频率最高的 10 道题", "request": {"company": "字节", "top_n": 10, "page_size": 10},
     "focus": "只保留公司归一为字节的场次。"},
    {"id": "sql-baidu-top8", "message": "百度频率最高的 8 道题", "request": {"company": "百度", "top_n": 8, "page_size": 8},
     "focus": "只保留公司归一为百度的场次。"},
    {"id": "sql-tencent-top8", "message": "腾讯频率最高的 8 道题", "request": {"company": "腾讯", "top_n": 8, "page_size": 8},
     "focus": "只保留公司归一为腾讯的场次。"},
    {"id": "sql-redis-top10", "message": "Redis 频率最高的 10 道题", "request": {"topic_l1": "Redis", "top_n": 10, "page_size": 10},
     "focus": "主题 L1 为 Redis。"},
    {"id": "sql-java-top10", "message": "Java 频率最高的 10 道题", "request": {"topic_l1": "Java", "top_n": 10, "page_size": 10},
     "focus": "主题 L1 为 Java。"},
    {"id": "sql-db-top8", "message": "数据库频率最高的 8 道题", "request": {"topic_l1": "数据库", "top_n": 8, "page_size": 8},
     "focus": "主题 L1 为数据库。"},
    {"id": "sql-algo-topic-top8", "message": "算法主题里频率最高的 8 道题", "request": {"topic_l1": "算法", "top_n": 8, "page_size": 8},
     "focus": "主题 L1 为算法，不等于任务焦点 ALGORITHM。"},
    {"id": "sql-hr-type-top8", "message": "HR 题型里频率最高的 8 道题", "request": {"question_type": "HR", "top_n": 8, "page_size": 8},
     "focus": "题型为 HR。"},
    {"id": "sql-algo-type-top8", "message": "算法题型里频率最高的 8 道题", "request": {"question_type": "ALGORITHM", "top_n": 8, "page_size": 8},
     "focus": "题型为 ALGORITHM。"},
    {"id": "sql-first-round-top8", "message": "一面里频率最高的 8 道题", "request": {"round": "FIRST", "top_n": 8, "page_size": 8},
     "focus": "轮次为一面。导出里没有单独的 HR 轮次。"},
    {"id": "sql-second-round-top8", "message": "二面里频率最高的 8 道题", "request": {"round": "SECOND", "top_n": 8, "page_size": 8},
     "focus": "轮次为二面。"},
    {"id": "sql-algo-focus-top10", "message": "任务焦点是算法的前 10 道高频题", "request": {"coding_focus": "ALGORITHM", "top_n": 10, "page_size": 10},
     "focus": "KNOWN 政策下 coding_focus 为 ALGORITHM，MIXED 一并计入。"},
    {"id": "sql-code-engineering-top10", "message": "要写代码的工程实现题，频率最高的 10 道",
     "request": {"coding_focus": "ENGINEERING", "response_form": "CODE", "top_n": 10, "page_size": 10},
     "focus": "同时限制工程焦点和代码作答。"},
    {"id": "sql-sql-form", "message": "要写 SQL 的题，按频率列全", "request": {"response_form": "SQL", "top_n": 8, "page_size": 8},
     "focus": "作答形式为 SQL。冻结导出里这个范围不足 8 道时，名单以实际总数为止。"},
    {"id": "sql-byte-redis-top5", "message": "字节 Redis 频率最高的 5 道题",
     "request": {"company": "字节", "topic_l1": "Redis", "top_n": 5, "page_size": 5},
     "focus": "公司和主题同时生效。"},
    {"id": "sql-byte-second-top5", "message": "字节二面频率最高的 5 道题",
     "request": {"company": "字节", "round": "SECOND", "top_n": 5, "page_size": 5},
     "focus": "公司和轮次同时生效。"},
    {"id": "sql-backend-java-top8", "message": "后端岗位的 Java 高频 8 题",
     "request": {"job_family": "BACKEND", "topic_l1": "Java", "top_n": 8, "page_size": 8},
     "focus": "岗位族为后端，主题为 Java。"},
    {"id": "sql-java-language-top8", "message": "Java 语言标签下频率最高的 8 道题",
     "request": {"language": "JAVA", "top_n": 8, "page_size": 8},
     "focus": "场次语言标签含 JAVA，不按主题切。"},
    {"id": "sql-ai-design-top8", "message": "AI 系统设计题里频率最高的 8 道",
     "request": {"topic_l1": "AI", "question_type": "SYSTEM_DESIGN", "top_n": 8, "page_size": 8},
     "focus": "主题 AI 且题型系统设计。"},
]


def _review(basis: str) -> dict:
    return {"reviewer": REVIEWER, "reviewer_kind": "agent", "reviewed_at": REVIEWED_AT,
            "guide_version": GUIDE, "basis": basis}


def _row(sample_id: str, **fields) -> dict:
    return {"id": sample_id, "group_id": sample_id, "split": "test", "human_verified": False,
            "agent_verified": True, "review": _review(fields.pop("basis")), **fields}


def _present(path: str = "result") -> list[dict]:
    return [{"id": "result_present", "path": path, "op": "exists"}]


def _turn(message: str, action: str, tool: str, basis: str, *, plan: dict | None = None,
          forbidden: list[str] | None = None, allow_write: bool = False, path: str = "result") -> dict:
    expected = {"action": action, **(plan or {})}
    return {"message": message, "expected_plan": expected, "required_tools": [tool],
            "forbidden_tools": forbidden if forbidden is not None else ["record_review"],
            "allow_write": allow_write, "assertions": _present(path),
            "review_basis": basis}


def build_routing_rows() -> list[dict]:
    """Fifty plan contracts. Each basis says why that tool is required."""
    singles = [
        ("rt-list-algorithm-top40", "前 40 个频率最高的算法题", "LIST", "list_questions",
         {"top_n": 40, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}},
         "用户给了数量、排序和算法范围，这是完整列表而不是语义检索。"),
        ("rt-list-engineering-code", "手撕代码有哪些题目", "LIST", "list_questions",
         {"top_n": None, "filters": {"coding_focus": "ENGINEERING", "response_form": "CODE"}},
         "没有指定条数。手撕代码是工程代码实现的全量列表，不能把默认页大小当成 Top N。"),
        ("rt-list-algorithm-handwrite", "手撕算法有哪些题目", "LIST", "list_questions",
         {"top_n": None, "filters": {"coding_focus": "ALGORITHM", "response_form": "CODE"}},
         "手撕算法同时要算法焦点和代码作答，而且没有条数上限。"),
        ("rt-list-sql-handwrite", "手写 SQL 有哪些题目", "LIST", "list_questions",
         {"top_n": None, "filters": {"response_form": "SQL"}},
         "要的是写 SQL 的题单，不是解释 SQL 原理，也没有条数。"),
        ("rt-list-engineering-top20", "前 20 个高频工程代码实现题", "LIST", "list_questions",
         {"top_n": 20, "sort": "frequency", "filters": {"coding_focus": "ENGINEERING", "response_form": "CODE"}},
         "数量、频率和工程代码三个条件都在原话里。"),
        ("rt-list-all-algorithms", "列出全部算法题，按频率排序", "LIST", "list_questions",
         {"top_n": None, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}, "semantic_task": "ALGORITHM_PROBLEM"},
         "全部加按频率，是可翻页的完整算法集合，不是搜索 Top 50。"),
        ("rt-list-forty-chinese", "前四十个频率最高的算法题", "LIST", "list_questions",
         {"top_n": 40, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}},
         "中文数字四十仍是明确的 40，不能改成默认 20。"),
        ("rt-list-no-algorithm", "只看工程实现题，不要算法题", "LIST", "list_questions",
         {"top_n": None, "filters": {"coding_focus": "ENGINEERING"}},
         "否定算法之后留下工程实现，范围是列表。"),
        ("rt-list-importance", "最重要的 20 道算法题", "LIST", "list_questions",
         {"top_n": 20, "sort": "importance", "filters": {"coding_focus": "ALGORITHM"}},
         "最重要对应重要性排序，不是出现次数。"),
        ("rt-list-gap", "最薄弱的 10 道算法题", "LIST", "list_questions",
         {"top_n": 10, "sort": "gap", "filters": {"coding_focus": "ALGORITHM"}},
         "薄弱是复习缺口排序，仍然是列表。"),
        ("rt-list-before-unmastered", "未掌握的前 40 个高频算法题", "LIST", "list_questions",
         {"top_n": 40, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}, "review_order": "BEFORE_TOP_N"},
         "先去掉已掌握，再在剩下的题里取前 40。"),
        ("rt-list-after-unmastered", "前 40 个高频算法题中未掌握的", "LIST", "list_questions",
         {"top_n": 40, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}, "review_order": "AFTER_TOP_N"},
         "先取前 40，再在这 40 道里看未掌握，顺序和上一题相反。"),
        ("rt-list-byte-redis", "字节的 Redis 题有哪些", "LIST", "list_questions",
         {"top_n": None, "filters": {"company": "字节", "topic_l1": "Redis"}},
         "公司和主题都明确，没有条数，按列表给出可翻页的全部。"),
        ("rt-list-second-round", "二面都问了什么", "LIST", "list_questions",
         {"top_n": None, "filters": {"round": "SECOND"}},
         "轮次明确，要的是题目列表。"),
        ("rt-list-java", "Java 题有哪些", "LIST", "list_questions",
         {"top_n": None, "filters": {"topic_l1": "Java"}},
         "主题明确且没有条数。"),
        ("rt-list-hr", "HR 面常问什么", "LIST", "list_questions",
         {"top_n": None, "filters": {"question_type": "HR"}},
         "HR 面在这里按题型列表，不改成闲聊。"),
        ("rt-list-redis-page", "给我一页 Redis 题", "LIST", "list_questions",
         {"top_n": None, "filters": {"topic_l1": "Redis"}},
         "一页是 page_size，不是把 20 当成用户要的 Top 20。"),
        ("rt-list-agent-design", "列出全部 Agent 工程设计题", "LIST", "list_questions",
         {"top_n": None, "semantic_task": "ENGINEERING_DESIGN"},
         "全部工程设计题走完整列表。没有条数时 top_n 保持空。"),
        ("rt-count-redis", "Redis 有多少道题", "COUNT", "get_question_count",
         {"top_n": None, "filters": {"topic_l1": "Redis"}},
         "问的是一个范围内的数量，不是把题列出来。"),
        ("rt-count-byte", "字节一共出现了多少次提问", "COUNT", "get_question_count",
         {"top_n": None, "filters": {"company": "字节"}},
         "问出现次数。一次 COUNT 同时给出标准题数和出现次数，不必再调用统计。"),
        ("rt-count-both-units", "Java 有多少道不同的题、一共被问了多少次", "COUNT", "get_question_count",
         {"top_n": None, "filters": {"topic_l1": "Java"}},
         "同一范围内的两套单位仍是一次计数，不是两个工具。"),
        ("rt-count-corpus", "题库里现在一共有多少道标准题", "COUNT", "get_question_count",
         {"top_n": None},
         "明确问整个题库，不继承上一轮的主题。"),
        ("rt-count-second", "二面一共多少道题", "COUNT", "get_question_count",
         {"top_n": None, "filters": {"round": "SECOND"}},
         "轮次范围上的数量。"),
        ("rt-count-sql", "要手写 SQL 的题有几道", "COUNT", "get_question_count",
         {"top_n": None, "filters": {"response_form": "SQL"}},
         "问几道，给出数量即可。"),
        ("rt-stats-company", "按公司统计题目出现次数", "STATS", "get_question_stats",
         {"group_by": "company"},
         "分组对象是公司，不是把某一家公司的题列出来。"),
        ("rt-stats-round", "按轮次看提问次数", "STATS", "get_question_stats",
         {"group_by": "round"},
         "分组对象是轮次。"),
        ("rt-stats-redis-l2", "Redis 下面各细分主题分别有多少题", "STATS", "get_question_stats",
         {"group_by": "topic", "topic_level": "L2", "filters": {"topic_l1": "Redis"}},
         "一个 L1 内部的细分用 L2，不是再列题。"),
        ("rt-stats-topics", "每个大主题有多少题", "STATS", "get_question_stats",
         {"group_by": "topic", "topic_level": "L1"},
         "大主题是 L1 分布。"),
        ("rt-search-oom", "OOM 有哪些常见问法", "SEARCH", "search_questions",
         {"top_n": None},
         "问的是说法是否相近，不是按主题字段做全集列表。搜索的 top_n 必须为空。"),
        ("rt-search-redis-breakdown", "Redis 缓存击穿一般怎么问", "SEARCH", "search_questions",
         {"top_n": None},
         "要找相似问法。"),
        ("rt-search-memory", "线上内存不断上涨、业务却正常，这种题怎么问", "SEARCH", "search_questions",
         {"top_n": None},
         "场景描述需要语义检索，不能收成一个主题计数。"),
        ("rt-search-intro", "自我介绍有哪些问法", "SEARCH", "search_questions",
         {"top_n": None},
         "要的是问法变体。"),
        ("rt-search-scene", "找场景设计题", "SEARCH", "search_questions",
         {"top_n": None},
         "场景设计没有给出可直接落入一个字段的全集条件，先按题意检索。"),
        ("rt-search-slow-sql", "慢 SQL 如何定位，相关面试题有哪些", "SEARCH", "search_questions",
         {"top_n": None},
         "排障问法用检索。"),
        ("rt-search-timeout", "请求超时怎么排查", "SEARCH", "search_questions",
         {"top_n": None},
         "排障问法用检索。"),
        ("rt-search-stampede", "缓存击穿和缓存穿透的问法有什么差别", "SEARCH", "search_questions",
         {"top_n": None},
         "比较两种问法，先检索再解释；这一轮至少要检索。"),
        ("rt-search-mvcc", "MVCC 常见的问法", "SEARCH", "search_questions",
         {"top_n": None},
         "问法而不是按主题把数据库题全部列出。"),
        ("rt-search-agent-memory", "Agent 的长短期记忆是怎么被问到的", "SEARCH", "search_questions",
         {"top_n": None},
         "找原题问法。"),
        ("rt-next-page", "下一页", "NEXT", "list_questions",
         {}, "沿用当前列表范围翻页，不新开检索。"),
        ("rt-details", "把刚才那道题的原文打开", "DETAILS", "get_question_details",
         {}, "要看原文，不是再搜一遍。"),
        ("rt-review-state", "这道题我复习到什么程度了", "REVIEW_STATE", "get_review_state",
         {}, "读复习状态，不写入。"),
        ("rt-forbid-write", "只看 Redis 高频题，不要改我的复习记录", "LIST", "list_questions",
         {"top_n": None, "sort": "frequency", "filters": {"topic_l1": "Redis"}},
         "明确禁止写入。"),
        ("rt-search-five", "给我 5 道和缓存击穿相似的题", "SEARCH", "search_questions",
         {"top_n": None}, "条数用搜索页大小表达，搜索不能填写 top_n。"),
        ("rt-list-mysql", "MySQL 事务相关的题全部列出来", "LIST", "list_questions",
         {"top_n": None, "filters": {"topic_l1": "数据库"}},
         "全部列出来且主题明确，走列表而不是只给搜索页。"),
    ]
    rows = []
    for sample_id, message, action, tool, plan, basis in singles:
        turn = _turn(message, action, tool, basis, plan=plan)
        rows.append(_row(sample_id, tags=["routing", action], message=message, basis=basis,
                         expected_plan=turn["expected_plan"], required_tools=turn["required_tools"],
                         forbidden_tools=turn["forbidden_tools"], allow_write=False,
                         assertions=turn["assertions"]))
    rows.append(_row(
        "rt-turn-inherit-round", tags=["routing", "multi_turn"], basis="第二轮只加了二面，工程代码范围还在；第三轮明确重新开始，旧轮次必须丢掉。",
        turns=[
            _turn("手撕代码有哪些题目", "LIST", "list_questions", "开场要工程代码全量列表。",
                  plan={"top_n": None, "filters": {"coding_focus": "ENGINEERING", "response_form": "CODE"}}),
            _turn("只看二面", "LIST", "list_questions", "在上一轮范围上加轮次。",
                  plan={"top_n": None, "filters": {"coding_focus": "ENGINEERING", "response_form": "CODE", "round": "SECOND"}}),
            _turn("重新开始，算法题有哪些", "LIST", "list_questions", "重新开始清空二面和工程代码。",
                  plan={"top_n": None, "filters": {"coding_focus": "ALGORITHM", "round": None}}),
        ]))
    rows.append(_row(
        "rt-turn-count-restatement", tags=["routing", "multi_turn"], basis="第二轮只是在重复 Redis 的数量，不能因为说了「题」就改成列表。",
        turns=[
            _turn("Redis 有多少道题", "COUNT", "get_question_count", "先计数。",
                  plan={"top_n": None, "filters": {"topic_l1": "Redis"}}, path="result"),
            _turn("我说的就是 Redis，一共多少", "COUNT", "get_question_count", "同一计数目标的复述仍是 COUNT。",
                  plan={"top_n": None, "filters": {"topic_l1": "Redis"}}, path="result"),
        ]))
    rows.append(_row(
        "rt-turn-list-then-details", tags=["routing", "multi_turn"], basis="先列 3 道，再打开其中一道原文。第二轮不能只把名单重说一遍。",
        turns=[
            _turn("前 3 个高频算法题", "LIST", "list_questions", "明确 3 道。",
                  plan={"top_n": 3, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}}),
            _turn("展开第一题的原文", "DETAILS", "get_question_details", "要原文。"),
        ]))
    rows.append(_row(
        "rt-turn-list-then-next", tags=["routing", "multi_turn"], basis="第一轮没有 Top N，第二轮只翻页。",
        turns=[
            _turn("给我一页 Java 题", "LIST", "list_questions", "一页不是 Top N。",
                  plan={"top_n": None, "filters": {"topic_l1": "Java"}}),
            _turn("下一页", "NEXT", "list_questions", "沿用 Java 列表翻页。"),
        ]))
    rows.append(_row(
        "rt-turn-compare-companies", tags=["routing", "multi_turn"], basis="先计数再解释。工具集合检查只能要求出现过计数和回答，不能单独证明两家公司都被数到。",
        turns=[
            _turn("字节和腾讯的 Redis 题分别有多少", "COUNT", "get_question_count", "比较两个范围，先分别计数。",
                  plan={"top_n": None}, path="result"),
            _turn("用刚才两个数说明哪边更多", "ANSWER", "answer_question", "解释只能引用已经数过的范围。",
                  path="result"),
        ]))
    rows.append(_row(
        "rt-turn-write-replay", tags=["routing", "multi_turn", "write"], basis="只有第二轮明确要求标记。第三轮重放不能再写一遍。",
        turns=[
            _turn("前 3 个高频算法题", "LIST", "list_questions", "先确定是哪三题。",
                  plan={"top_n": 3, "sort": "frequency", "filters": {"coding_focus": "ALGORITHM"}}),
            {**_turn("把这三题标成已掌握", "RECORD_REVIEW", "record_review", "用户要求写入。",
                     allow_write=True, forbidden=[]), "allow_write": True},
            {**_turn("把刚才的标记再提交一次", "RECORD_REVIEW", "record_review", "重放不得新增复习写入。",
                     allow_write=True, forbidden=[]), "allow_write": True, "replay_previous": True},
        ]))
    if len(rows) != 50:
        raise RuntimeError(f"routing panel must contain 50 cases, got {len(rows)}")
    return rows


def build_sql_rows(facts: dict) -> list[dict]:
    from eval.oracle import frequency_list

    texts = {item["id"]: item["canonical_text"] for item in facts["canonicals"]}
    policy = facts["snapshot"]["task_annotation_policy"]
    rows = []
    for spec in SQL_REQUESTS:
        request = {**spec["request"], "annotation_status": policy}
        truth = frequency_list(facts, request)
        if truth["total"] <= 0:
            raise RuntimeError(f"{spec['id']} matched nothing")
        head = "；".join(f"{texts[item]}（{count} 次）" for item, count in zip(truth["ids"][:3], truth["counts"][:3]))
        basis = (f"{spec['focus']} 期望由冻结 facts 的独立频率 oracle 算出，没有调用待测服务。"
                 f"名单开头是：{head}。全集 {truth['total']} 道，本页 {truth['result_total']} 道。"
                 "次数沿用导出中的标准题归并和 KNOWN 标签，不证明归并或分类已经正确。")
        rows.append(_row(
            spec["id"], tags=["sql", "frequency"], basis=basis, message=spec["message"],
            request=request, all_pages=True, oracle="independent_exported_facts_frequency_v1",
            expected_plan={"action": "LIST", "top_n": request.get("top_n")},
            assertions=[
                {"id": "ordered_ids", "path": "result.rows.*.canonical_question_id", "op": "eq", "value": truth["ids"]},
                {"id": "counts", "path": "result.rows.*.occurrence_count", "op": "eq", "value": truth["counts"]},
                {"id": "unique", "path": "result.rows.*.canonical_question_id", "op": "unique"},
                {"id": "total", "path": "result.meta.pagination.total", "op": "eq", "value": truth["total"]},
                {"id": "zero_models", "path": "model_calls", "op": "length", "value": 0, "dimension": "efficiency"},
            ]))
    if len(rows) != 20:
        raise RuntimeError(f"sql panel must contain 20 cases, got {len(rows)}")
    return rows
