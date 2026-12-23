"""Offline contract tests for the live multi-case evaluation runner and suite."""
from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from eval.live_cases import (
    DEFAULT_SUITE_PATH,
    evaluate_turn_assertions,
    load_live_suite,
    run_live_cases,
)


def test_default_live_case_suite_schema_and_coverage():
    suite = load_live_suite(DEFAULT_SUITE_PATH)
    assert suite["schema"] == "live_case_suite_v1"
    cases = suite["cases"]
    assert len(cases) >= 30
    ids = [c["id"] for c in cases]
    assert len(ids) == len(set(ids)), "duplicate case IDs in live_case_suite.json"
    categories = {c["category"] for c in cases}
    required = {
        "broad_topic",
        "troubleshooting",
        "scenario",
        "system_design",
        "algorithm_coding",
        "sql_analytics",
        "multi_turn",
        "compound_synthesis",
        "negative_out_of_corpus",
        "library_direct_search",
    }
    assert required.issubset(categories)
    for case in cases:
        assert case["kind"] in {"chat", "chat_multi_turn", "library_search"}
        if case["kind"] == "chat_multi_turn":
            assert len(case["turns"]) >= 2


def test_evaluate_turn_assertions_catches_frequency_and_negative_violations():
    checks, _ = evaluate_turn_assertions(
        {"allowed_routes": ["LIST"], "exact_items": 2, "sorted_by_frequency_desc": True},
        http_status=200,
        data={
            "facts": {
                "meta": {"route": "LIST"},
                "data": [
                    {"canonical_question_id": "a", "canonical_text": "Q1", "occurrence_count": 3},
                    {"canonical_question_id": "b", "canonical_text": "Q2", "occurrence_count": 5},
                ],
            }
        },
        detail_checks=[],
    )
    by_name = {c["name"]: c["passed"] for c in checks}
    assert by_name["route_match"] is True
    assert by_name["exact_items"] is True
    assert by_name["sorted_by_frequency_desc"] is False

    neg_checks, _ = evaluate_turn_assertions(
        {"allowed_routes": ["SEARCH"], "max_items": 0},
        http_status=200,
        data={
            "facts": {
                "meta": {"route": "SEARCH", "invalid_candidate_count": 0},
                "data": [{"canonical_question_id": "x", "canonical_text": "Hallucinated"}],
            }
        },
        detail_checks=[],
    )
    assert {c["name"]: c["passed"] for c in neg_checks}["max_items"] is False


def test_run_live_cases_offline_with_mock_transport(tmp_path: Path):
    suite_file = tmp_path / "mini_suite.json"
    suite_file.write_text(
        json.dumps(
            {
                "schema": "live_case_suite_v1",
                "id": "mini-offline-test",
                "cases": [
                    {
                        "id": "c-broad",
                        "category": "broad_topic",
                        "kind": "chat",
                        "message": "OOM 的常见问法有哪些",
                        "expect": {
                            "allowed_routes": ["SEARCH"],
                            "min_items": 1,
                            "any_keywords": ["OOM"],
                            "max_invalid_candidates": 0,
                            "verify_detail_sample": 1,
                        },
                    },
                    {
                        "id": "c-multi",
                        "category": "multi_turn",
                        "kind": "chat_multi_turn",
                        "turns": [
                            {"message": "Redis 高频问题有哪些", "expect": {"allowed_routes": ["LIST"], "min_items": 1}},
                            {"message": "一共有多少道题", "expect": {"allowed_routes": ["COUNT"], "min_canonical_count": 10}},
                        ],
                    },
                    {
                        "id": "c-lib",
                        "category": "library_direct_search",
                        "kind": "library_search",
                        "query": "分布式锁",
                        "pipeline": "HYBRID_RERANK",
                        "expect": {"min_items": 1, "any_keywords": ["分布式锁"], "max_invalid_candidates": 0},
                    },
                ],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/health":
            return httpx.Response(
                200,
                json={
                    "data": {
                        "current_revision": 537,
                        "indexed_revision": 537,
                        "query_prompt_version": "query_agent_v18",
                        "reranker_version": "rerank_v43_broad_topic_and_source_task_enum",
                        "task_annotation_policy": "KNOWN",
                        "pi_agent_enabled": True,
                    }
                },
            )
        if request.url.path == "/api/agent/chat":
            body = json.loads(request.content.decode("utf-8"))
            assert body["usage_purpose"] == "evaluation"
            msg = body["message"]
            if "OOM" in msg:
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "run_id": "r1",
                            "conversation_id": "conv-oom",
                            "conversation_version": 1,
                            "facts": {
                                "meta": {"route": "SEARCH", "invalid_candidate_count": 0, "candidate_verification_status": "COMPLETE"},
                                "data": [{"canonical_question_id": "q-oom-1", "canonical_text": "OOM 有哪些常见类型？"}],
                            },
                        }
                    },
                )
            if "Redis" in msg:
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "run_id": "r2",
                            "conversation_id": "conv-redis",
                            "conversation_version": 1,
                            "intent": "LIST",
                            "facts": {
                                "meta": {"route": "SQL"},
                                "data": [{"canonical_question_id": "q-r-1", "canonical_text": "Redis 持久化机制", "occurrence_count": 5}],
                            },
                        }
                    },
                )
            return httpx.Response(
                200,
                json={
                    "data": {
                        "run_id": "r3",
                        "conversation_id": "conv-redis",
                        "conversation_version": 2,
                        "intent": "COUNT",
                        "facts": {
                            "meta": {"route": "SQL", "counts": {"canonical_questions": 175, "occurrences": 196}},
                            "data": [],
                        },
                    }
                },
            )
        if request.url.path == "/api/questions/search":
            return httpx.Response(
                200,
                json={
                    "meta": {"invalid_candidate_count": 0, "candidate_verification_status": "COMPLETE"},
                    "data": [{"canonical_question_id": "q-lock-1", "canonical_text": "Redis 分布式锁实现原理"}],
                },
            )
        if request.url.path.startswith("/api/questions/"):
            return httpx.Response(
                200,
                json={
                    "data": {
                        "canonical_question_id": "q-oom-1",
                        "company_distribution": {"字节": 1},
                        "sources": [{"occurrence_id": "occ-1", "start_line": 10, "end_line": 10, "quote": "OOM 有哪些类型"}],
                    }
                },
            )
        return httpx.Response(404)

    out_dir = tmp_path / "out"
    with httpx.Client(base_url="http://mock.local", transport=httpx.MockTransport(handler)) as client:
        report = run_live_cases(
            base_url="http://mock.local",
            suite_path=suite_file,
            output=out_dir,
            client=client,
            verbose=False,
        )
    assert report["status"] == "PASS"
    assert report["summary"]["passed_cases"] == 3
    assert (out_dir / "report.json").is_file()
    assert (out_dir / "summary.md").is_file()
    assert (out_dir / "index.html").is_file()
