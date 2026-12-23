"""Live multi-case end-to-end evaluator for real interview-prep retrieval quality.

Runs diverse chat, multi-turn, compound synthesis, negative anti-hallucination,
and direct library-search cases against a running API instance using
`usage_purpose="evaluation"` so personal usage/review state is never mutated.

Produces machine-readable `report.json`, human-readable `summary.md`, and
interactive `index.html`. Explicitly separated from frozen V1 human gold gates.
"""
from __future__ import annotations

import html
import json
import statistics
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

DEFAULT_SUITE_PATH = Path(__file__).parent / "scenarios" / "live_case_suite.json"


def load_live_suite(path: Path | None = None) -> dict[str, Any]:
    suite_path = path or DEFAULT_SUITE_PATH
    data = json.loads(suite_path.read_text(encoding="utf-8"))
    if data.get("schema") != "live_case_suite_v1" or not isinstance(data.get("cases"), list):
        raise ValueError("INVALID_LIVE_CASE_SUITE")
    return data


def _extract_route(data: dict[str, Any]) -> str:
    facts = data.get("facts") or {}
    meta = facts.get("meta") or {}
    route = data.get("intent") or meta.get("route") or "UNKNOWN"
    return str(route).upper()


def _extract_items(data: dict[str, Any]) -> list[dict[str, Any]]:
    facts = data.get("facts") or {}
    raw = facts.get("data")
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict):
        if isinstance(raw.get("items"), list):
            return raw["items"]
        if raw.get("canonical_question_id") or raw.get("sources"):
            return [raw]
    return []


def _extract_cited_or_items_count(data: dict[str, Any]) -> int:
    items = _extract_items(data)
    if items:
        return len(items)
    facts = data.get("facts") or {}
    cited = facts.get("cited_questions") or data.get("cited_questions") or []
    if isinstance(cited, list) and cited:
        return len(cited)
    comps = facts.get("components") or []
    total = 0
    for comp in comps:
        if not isinstance(comp, dict):
            continue
        cdata = comp.get("data")
        if isinstance(cdata, list):
            total += len(cdata)
        ccited = comp.get("cited_questions")
        if isinstance(ccited, list):
            total += len(ccited)
    return total


def _extract_counts(data: dict[str, Any]) -> tuple[int | None, int | None]:
    facts = data.get("facts") or {}
    meta = facts.get("meta") or {}
    counts = meta.get("counts")
    if isinstance(counts, dict):
        canon = counts.get("canonical_questions", counts.get("canonical_question_count"))
        occ = counts.get("occurrences", counts.get("occurrence_count"))
        return (canon if isinstance(canon, int) else None, occ if isinstance(occ, int) else None)
    raw = facts.get("data")
    if isinstance(raw, dict):
        canon = raw.get("canonical_questions", raw.get("canonical_question_count", raw.get("canonical_count")))
        occ = raw.get("occurrences", raw.get("occurrence_count", raw.get("question_occurrence_count")))
        return (canon if isinstance(canon, int) else None, occ if isinstance(occ, int) else None)
    return None, None


def _keyword_hit_rate(titles: list[str], keywords: list[str]) -> tuple[float, list[str]]:
    if not titles or not keywords:
        return 1.0, []
    lowered = [kw.lower() for kw in keywords]
    misses = []
    hits = 0
    for title in titles:
        low = title.lower()
        if any(kw in low for kw in lowered):
            hits += 1
        else:
            misses.append(title)
    return hits / len(titles), misses


def _is_frequency_sorted_desc(items: list[dict[str, Any]]) -> bool:
    counts = []
    for item in items:
        val = item.get("occurrence_count", item.get("frequency"))
        if isinstance(val, (int, float)):
            counts.append(val)
    return all(counts[i] >= counts[i + 1] for i in range(len(counts) - 1))


def _verify_details(
    client: httpx.Client,
    items: list[dict[str, Any]],
    sample_n: int,
    required_company: str | None = None,
) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    for item in items[:sample_n]:
        qid = item.get("canonical_question_id") or item.get("id")
        if not qid:
            checks.append({"id": None, "ok": False, "reason": "MISSING_CANONICAL_ID"})
            continue
        resp = client.get(f"/api/questions/{qid}", headers={"X-Usage-Purpose": "evaluation"})
        if resp.status_code != 200:
            checks.append({"id": qid, "ok": False, "reason": f"DETAIL_HTTP_{resp.status_code}"})
            continue
        detail = resp.json().get("data") or {}
        sources = detail.get("sources") or detail.get("occurrences") or []
        if not sources:
            checks.append({"id": qid, "ok": False, "reason": "NO_SOURCES"})
            continue
        if detail.get("source_evidence_verified") is False:
            checks.append({"id": qid, "ok": False, "reason": "SOURCE_EVIDENCE_UNVERIFIED"})
            continue
        if required_company:
            comp_dist = detail.get("company_distribution") or {}
            companies = {str(k) for k in comp_dist.keys()} | {
                str(o.get("company_normalized") or o.get("company") or "")
                for o in sources
            }
            if not any(required_company in comp for comp in companies):
                checks.append({
                    "id": qid,
                    "ok": False,
                    "reason": f"COMPANY_MISMATCH:{sorted(c for c in companies if c)}",
                })
                continue
        checks.append({"id": qid, "ok": True, "sources": len(sources)})
    return checks


def evaluate_turn_assertions(
    expect: dict[str, Any],
    *,
    http_status: int,
    data: dict[str, Any],
    detail_checks: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    checks: list[dict[str, Any]] = []
    warnings: list[str] = []

    def record(name: str, passed: bool, detail: Any = None) -> None:
        checks.append({"name": name, "passed": bool(passed), "detail": detail})

    record("http_200", http_status == 200, http_status)
    if http_status != 200:
        return checks, warnings

    route = _extract_route(data)
    items = _extract_items(data)
    facts = data.get("facts") or {}
    meta = facts.get("meta") or {}
    answer = str(data.get("answer") or "")
    titles = [str(it.get("canonical_text") or "") for it in items if it.get("canonical_text")]

    if "allowed_routes" in expect:
        allowed = [r.upper() for r in expect["allowed_routes"]]
        record("route_match", route in allowed, {"observed": route, "allowed": allowed})

    if "exact_items" in expect:
        record("exact_items", len(items) == expect["exact_items"], {"observed": len(items), "expected": expect["exact_items"]})
    if "min_items" in expect:
        record("min_items", len(items) >= expect["min_items"], {"observed": len(items), "min": expect["min_items"]})
    if "max_items" in expect:
        record("max_items", len(items) <= expect["max_items"], {"observed": len(items), "max": expect["max_items"]})

    if "min_cited_or_items" in expect:
        cited_n = _extract_cited_or_items_count(data)
        record("min_cited_or_items", cited_n >= expect["min_cited_or_items"], {"observed": cited_n, "min": expect["min_cited_or_items"]})

    if "min_answer_chars" in expect:
        record("min_answer_chars", len(answer.strip()) >= expect["min_answer_chars"], {"observed": len(answer.strip()), "min": expect["min_answer_chars"]})

    if "answer_any_keywords" in expect:
        low_ans = answer.lower()
        matched_kw = [kw for kw in expect["answer_any_keywords"] if kw.lower() in low_ans]
        record("answer_keywords", len(matched_kw) >= 1, {"matched": matched_kw})

    if "min_items_or_answer_keywords" in expect:
        spec = expect["min_items_or_answer_keywords"]
        low_ans = answer.lower()
        matched_kw = [kw for kw in spec.get("keywords", []) if kw.lower() in low_ans]
        min_n = int(spec.get("min_items", 1))
        ok = len(items) >= min_n or len(matched_kw) >= int(spec.get("min_keywords", 2))
        record("items_or_answer_table", ok, {"items": len(items), "matched_keywords": matched_kw})

    if "any_keywords" in expect and titles:
        rate, misses = _keyword_hit_rate(titles, expect["any_keywords"])
        min_rate = float(expect.get("min_keyword_hit_rate", 0.7))
        record("keyword_hit_rate", rate >= min_rate, {"rate": round(rate, 3), "min": min_rate, "misses": misses[:5]})

    if expect.get("sorted_by_frequency_desc") and items:
        record("sorted_by_frequency_desc", _is_frequency_sorted_desc(items), [it.get("occurrence_count") for it in items[:10]])

    canon_c, occ_c = _extract_counts(data)
    if "min_canonical_count" in expect:
        record("min_canonical_count", canon_c is not None and canon_c >= expect["min_canonical_count"], {"observed": canon_c, "min": expect["min_canonical_count"]})
    if "max_canonical_count" in expect:
        record("max_canonical_count", canon_c is not None and canon_c <= expect["max_canonical_count"], {"observed": canon_c, "max": expect["max_canonical_count"]})
    if "min_occurrence_count" in expect:
        record("min_occurrence_count", occ_c is not None and occ_c >= expect["min_occurrence_count"], {"observed": occ_c, "min": expect["min_occurrence_count"]})

    invalid_count = meta.get("invalid_candidate_count")
    if "max_invalid_candidates" in expect and invalid_count is not None:
        record(
            "max_invalid_candidates",
            invalid_count <= expect["max_invalid_candidates"],
            {"observed": invalid_count, "max": expect["max_invalid_candidates"]},
        )
    elif isinstance(invalid_count, int) and invalid_count > 0:
        warnings.append(f"partial_invalid_candidates:{invalid_count}")

    if detail_checks:
        bad = [d for d in detail_checks if not d.get("ok")]
        record("detail_source_grounding", not bad, {"checked": len(detail_checks), "failed": bad})

    return checks, warnings


def _run_chat_turn(
    client: httpx.Client,
    case_id: str,
    turn_idx: int,
    message: str,
    expect: dict[str, Any],
    *,
    conversation_id: str | None = None,
    expected_version: int | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "message": message,
        "request_id": f"live-eval-{case_id}-t{turn_idx}-{uuid.uuid4().hex[:8]}",
        "usage_purpose": "evaluation",
    }
    if conversation_id is not None:
        body["conversation_id"] = conversation_id
        body["expected_version"] = expected_version
    t0 = time.perf_counter()
    resp = client.post("/api/agent/chat", json=body, headers={"X-Usage-Purpose": "evaluation"})
    elapsed = round(time.perf_counter() - t0, 2)
    payload = resp.json() if resp.content else {}
    data = payload.get("data") or {} if resp.status_code == 200 else {}
    items = _extract_items(data)
    sample_n = int(expect.get("verify_detail_sample", 0))
    detail_checks = (
        _verify_details(client, items, sample_n, required_company=expect.get("required_company"))
        if resp.status_code == 200 and sample_n > 0 and items
        else []
    )
    checks, warnings = evaluate_turn_assertions(
        expect, http_status=resp.status_code, data=data, detail_checks=detail_checks
    )
    facts = data.get("facts") or {}
    meta = facts.get("meta") or {}
    ra = meta.get("rerank_audit") or {}
    return {
        "turn_index": turn_idx,
        "message": message,
        "http_status": resp.status_code,
        "elapsed_s": elapsed,
        "run_id": data.get("run_id"),
        "conversation_id": data.get("conversation_id"),
        "conversation_version": data.get("conversation_version"),
        "route": _extract_route(data) if resp.status_code == 200 else None,
        "returned_count": len(items),
        "cited_or_items_count": _extract_cited_or_items_count(data) if resp.status_code == 200 else 0,
        "counts": _extract_counts(data) if resp.status_code == 200 else (None, None),
        "candidate_verification_status": meta.get("candidate_verification_status"),
        "invalid_candidate_count": meta.get("invalid_candidate_count"),
        "primary_initial_invalid": ra.get("primary_initial_invalid_candidate_count"),
        "scope_invalid": ra.get("scope_invalid_candidate_count"),
        "sample_titles": [str(it.get("canonical_text") or "") for it in items[:8]],
        "answer_preview": str(data.get("answer") or "")[:240],
        "error": payload.get("error") if resp.status_code != 200 else None,
        "checks": checks,
        "warnings": warnings,
        "passed": all(c["passed"] for c in checks),
    }


def _run_library_search(
    client: httpx.Client,
    case: dict[str, Any],
) -> dict[str, Any]:
    expect = case.get("expect") or {}
    params = {
        "query": case["query"],
        "pipeline": case.get("pipeline", "HYBRID_RERANK"),
        "usage_purpose": "evaluation",
    }
    t0 = time.perf_counter()
    resp = client.get("/api/questions/search", params=params, headers={"X-Usage-Purpose": "evaluation"})
    elapsed = round(time.perf_counter() - t0, 2)
    payload = resp.json() if resp.content else {}
    items = payload.get("data") or [] if resp.status_code == 200 else []
    meta = payload.get("meta") or {} if resp.status_code == 200 else {}
    synthetic_data = {"facts": {"data": items, "meta": {**meta, "route": "SEARCH"}}}
    sample_n = int(expect.get("verify_detail_sample", 0))
    detail_checks = (
        _verify_details(client, items, sample_n, required_company=expect.get("required_company"))
        if resp.status_code == 200 and sample_n > 0 and items
        else []
    )
    checks, warnings = evaluate_turn_assertions(
        expect, http_status=resp.status_code, data=synthetic_data, detail_checks=detail_checks
    )
    return {
        "turn_index": 0,
        "message": f"[LIBRARY {params['pipeline']}] {params['query']}",
        "http_status": resp.status_code,
        "elapsed_s": elapsed,
        "route": f"LIBRARY:{params['pipeline']}",
        "returned_count": len(items),
        "candidate_verification_status": meta.get("candidate_verification_status"),
        "invalid_candidate_count": meta.get("invalid_candidate_count"),
        "sample_titles": [str(it.get("canonical_text") or "") for it in items[:8]],
        "error": payload.get("error") if resp.status_code != 200 else None,
        "checks": checks,
        "warnings": warnings,
        "passed": all(c["passed"] for c in checks),
    }


def run_live_cases(
    *,
    base_url: str = "http://127.0.0.1:8000",
    suite_path: Path | None = None,
    output: Path | None = None,
    categories: list[str] | None = None,
    case_ids: list[str] | None = None,
    timeout_seconds: float = 300.0,
    client: httpx.Client | None = None,
    verbose: bool = True,
) -> dict[str, Any]:
    suite = load_live_suite(suite_path)
    selected = suite["cases"]
    if categories:
        allowed_cats = set(categories)
        selected = [c for c in selected if c.get("category") in allowed_cats]
    if case_ids:
        allowed_ids = set(case_ids)
        selected = [c for c in selected if c.get("id") in allowed_ids]
    if not selected:
        raise ValueError("NO_MATCHING_CASES")

    owns_client = client is None
    http = client or httpx.Client(base_url=base_url, timeout=timeout_seconds, trust_env=False)
    try:
        health_resp = http.get("/api/health")
        health_resp.raise_for_status()
        health = health_resp.json().get("data") or {}

        case_results: list[dict[str, Any]] = []
        t_all = time.perf_counter()

        for idx, case in enumerate(selected, 1):
            cid = case["id"]
            kind = case["kind"]
            if verbose:
                print(f"[{idx}/{len(selected)}] {cid} ({case['category']}) ...", flush=True)
            turns_out: list[dict[str, Any]] = []
            continuity_checks: list[dict[str, Any]] = []

            if kind == "chat":
                first = _run_chat_turn(http, cid, 0, case["message"], case.get("expect") or {})
                turns_out.append(first)
                follow = case.get("follow_up_on_clarify")
                if follow and first["http_status"] == 200 and first.get("route") == "CLARIFY":
                    second = _run_chat_turn(
                        http, cid, 1, follow["message"], follow.get("expect") or {},
                        conversation_id=first["conversation_id"], expected_version=first["conversation_version"],
                    )
                    turns_out.append(second)
                    continuity_checks.append({
                        "name": "clarify_follow_up_conversation_preserved",
                        "passed": second["conversation_id"] is not None and second["conversation_id"] == first["conversation_id"],
                        "detail": {"prev": first["conversation_id"], "curr": second["conversation_id"]},
                    })
                    continuity_checks.append({
                        "name": "clarify_follow_up_version_incremented",
                        "passed": isinstance(second["conversation_version"], int) and isinstance(first["conversation_version"], int) and second["conversation_version"] > first["conversation_version"],
                        "detail": {"prev": first["conversation_version"], "curr": second["conversation_version"]},
                    })
            elif kind == "chat_multi_turn":
                conv_id: str | None = None
                ver: int | None = None
                prev_conv: str | None = None
                prev_ver: int | None = None
                for t_idx, turn in enumerate(case["turns"]):
                    tr = _run_chat_turn(
                        http, cid, t_idx, turn["message"], turn.get("expect") or {},
                        conversation_id=conv_id, expected_version=ver,
                    )
                    turns_out.append(tr)
                    if tr["http_status"] != 200:
                        break
                    conv_id = tr["conversation_id"]
                    ver = tr["conversation_version"]
                    if t_idx > 0:
                        continuity_checks.append({
                            "name": f"turn_{t_idx}_conversation_preserved",
                            "passed": conv_id is not None and conv_id == prev_conv,
                            "detail": {"prev": prev_conv, "curr": conv_id},
                        })
                        continuity_checks.append({
                            "name": f"turn_{t_idx}_version_incremented",
                            "passed": isinstance(ver, int) and isinstance(prev_ver, int) and ver > prev_ver,
                            "detail": {"prev": prev_ver, "curr": ver},
                        })
                    prev_conv, prev_ver = conv_id, ver
            elif kind == "library_search":
                turns_out.append(_run_library_search(http, case))
            else:
                raise ValueError(f"UNSUPPORTED_CASE_KIND:{kind}")

            case_passed = all(t["passed"] for t in turns_out) and all(c["passed"] for c in continuity_checks)
            case_elapsed = round(sum(t["elapsed_s"] for t in turns_out), 2)
            case_warnings = [w for t in turns_out for w in t.get("warnings") or []]
            failed_checks = [
                {"turn": t["turn_index"], **{k: v for k, v in c.items()}}
                for t in turns_out
                for c in t["checks"]
                if not c["passed"]
            ] + [c for c in continuity_checks if not c["passed"]]

            entry = {
                "id": cid,
                "category": case["category"],
                "kind": kind,
                "passed": case_passed,
                "elapsed_s": case_elapsed,
                "warnings": case_warnings,
                "failed_checks": failed_checks,
                "continuity_checks": continuity_checks,
                "turns": turns_out,
            }
            case_results.append(entry)
            if verbose:
                status_str = "PASS" if case_passed else "FAIL"
                t0_out = turns_out[-1]
                print(
                    f"  -> {status_str} ({case_elapsed}s) route={t0_out.get('route')} "
                    f"items={t0_out.get('returned_count')} invalid={t0_out.get('invalid_candidate_count')}"
                    + (f" FAILED={failed_checks}" if failed_checks else ""),
                    flush=True,
                )
            if output is not None:
                output.mkdir(parents=True, exist_ok=True)
                (output / "progress.json").write_text(
                    json.dumps(case_results, ensure_ascii=False, indent=2), encoding="utf-8"
                )

        total_elapsed = round(time.perf_counter() - t_all, 2)
        latencies = [c["elapsed_s"] for c in case_results]
        passed_n = sum(1 for c in case_results if c["passed"])
        by_category: dict[str, dict[str, int]] = {}
        for c in case_results:
            bucket = by_category.setdefault(c["category"], {"total": 0, "passed": 0, "failed": 0})
            bucket["total"] += 1
            if c["passed"]:
                bucket["passed"] += 1
            else:
                bucket["failed"] += 1

        report = {
            "schema": "live_case_eval_report_v1",
            "suite_id": suite["id"],
            "executed_at": datetime.now(timezone.utc).isoformat(),
            "base_url": base_url,
            "runtime": {
                "corpus_revision": health.get("current_revision"),
                "indexed_revision": health.get("indexed_revision"),
                "query_prompt_version": health.get("query_prompt_version"),
                "reranker_version": health.get("reranker_version"),
                "task_annotation_policy": health.get("task_annotation_policy"),
                "pi_agent_enabled": health.get("pi_agent_enabled"),
            },
            "summary": {
                "total_cases": len(case_results),
                "passed_cases": passed_n,
                "failed_cases": len(case_results) - passed_n,
                "pass_rate": round(passed_n / len(case_results), 4),
                "total_elapsed_s": total_elapsed,
                "p50_latency_s": round(statistics.median(latencies), 2) if latencies else 0.0,
                "max_latency_s": round(max(latencies), 2) if latencies else 0.0,
                "by_category": by_category,
            },
            "status": "PASS" if passed_n == len(case_results) else "FAIL",
            "scope_note": "Live runtime case evaluation against active corpus. Does not replace frozen V1 human-verified release gates.",
            "cases": case_results,
        }
        if output is not None:
            write_live_report(report, output)
        return report
    finally:
        if owns_client:
            http.close()


def write_live_report(report: dict[str, Any], output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    (output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    s = report["summary"]
    rt = report["runtime"]
    md_lines = [
        f"# 实时多场景评测报告 · {report['suite_id']}",
        "",
        f"- **结论**：`{report['status']}`（通过 `{s['passed_cases']}/{s['total_cases']}`，通过率 `{s['pass_rate']*100:.1f}%`）",
        f"- **运行环境**：`{report['base_url']}` · `corpus r{rt.get('corpus_revision')} / index i{rt.get('indexed_revision')}` · `{rt.get('query_prompt_version')}` · `{rt.get('reranker_version')}`",
        f"- **耗时**：总计 `{s['total_elapsed_s']}s`，P50 `{s['p50_latency_s']}s`，Max `{s['max_latency_s']}s`",
        f"- **口径说明**：{report['scope_note']}",
        "",
        "## 按类别汇总",
        "",
        "| 类别 | 通过 | 总数 | 通过率 |",
        "| --- | ---: | ---: | ---: |",
    ]
    for cat, stats in s["by_category"].items():
        pct = stats["passed"] / stats["total"] * 100 if stats["total"] else 0.0
        md_lines.append(f"| `{cat}` | {stats['passed']} | {stats['total']} | {pct:.1f}% |")

    md_lines.extend([
        "",
        "## 逐用例结果",
        "",
        "| Case ID | 类别 | 结果 | 耗时(s) | 路由 | 返回数 | 异常候选 | 失败/警告 |",
        "| --- | --- | --- | ---: | --- | ---: | ---: | --- |",
    ])
    for c in report["cases"]:
        last = c["turns"][-1]
        status_badge = "PASS" if c["passed"] else "FAIL"
        notes = []
        if c["failed_checks"]:
            notes.append("FAIL: " + "; ".join(f"{fc['name']}={fc.get('detail')}" for fc in c["failed_checks"][:3]))
        if c["warnings"]:
            notes.append("WARN: " + ", ".join(c["warnings"]))
        note_str = " | ".join(notes).replace("|", "/")[:140]
        md_lines.append(
            f"| `{c['id']}` | `{c['category']}` | **{status_badge}** | {c['elapsed_s']} | `{last.get('route')}` | "
            f"{last.get('returned_count')} | {last.get('invalid_candidate_count') if last.get('invalid_candidate_count') is not None else '—'} | {note_str} |"
        )
    (output / "summary.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    rows_html = []
    for c in report["cases"]:
        last = c["turns"][-1]
        badge = '<span class="ok">PASS</span>' if c["passed"] else '<span class="bad">FAIL</span>'
        titles_html = "".join(f"<li>{html.escape(t)}</li>" for t in last.get("sample_titles") or [])
        fails_html = html.escape(json.dumps(c["failed_checks"], ensure_ascii=False)) if c["failed_checks"] else "—"
        rows_html.append(
            f"<tr><td><code>{html.escape(c['id'])}</code></td><td>{html.escape(c['category'])}</td>"
            f"<td>{badge}</td><td>{c['elapsed_s']}s</td><td><code>{html.escape(str(last.get('route')))}</code></td>"
            f"<td>{last.get('returned_count')}</td><td>{last.get('invalid_candidate_count')}</td>"
            f"<td><details><summary>{html.escape(last.get('message', '')[:50])}</summary>"
            f"<p><strong>Failed:</strong> <code>{fails_html}</code></p><ul>{titles_html}</ul></details></td></tr>"
        )
    doc = (
        "<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>Live Case Eval</title>"
        "<style>body{font:14px/1.6 system-ui;max-width:1180px;margin:32px auto;padding:0 20px;color:#1f2937}"
        "table{border-collapse:collapse;width:100%;margin-top:16px}th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left;vertical-align:top}"
        "th{background:#f9fafb}.ok{color:#065f46;font-weight:700}.bad{color:#991b1b;font-weight:700}</style>"
        f"<h1>实时多场景评测报告 · {html.escape(report['suite_id'])}</h1>"
        f"<p>状态：<strong>{html.escape(report['status'])}</strong> · 通过 {s['passed_cases']}/{s['total_cases']} ({s['pass_rate']*100:.1f}%) · "
        f"耗时 {s['total_elapsed_s']}s (P50 {s['p50_latency_s']}s) · r{rt.get('corpus_revision')}/i{rt.get('indexed_revision')} · "
        f"{html.escape(str(rt.get('reranker_version')))}</p>"
        f"<p>{html.escape(report['scope_note'])}</p>"
        "<table><thead><tr><th>Case</th><th>Category</th><th>Status</th><th>Time</th><th>Route</th><th>Items</th><th>Invalid</th><th>Details</th></tr></thead>"
        f"<tbody>{''.join(rows_html)}</tbody></table></html>"
    )
    (output / "index.html").write_text(doc, encoding="utf-8")
