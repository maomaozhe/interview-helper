import json

from eval.system import audit_catalog
from eval.system_build import build_current_gold
from eval.system_labels import build_routing_rows, build_sql_rows


def _facts():
    interviews = []
    questions = []
    canonicals = []
    shapes = [
        {"company_normalized": "字节", "round": "FIRST", "job_family": "BACKEND", "language_tags": ["JAVA"],
         "topic_l1": "Redis", "question_type": "KNOWLEDGE", "coding_focus": "NONE", "response_form": "VERBAL"},
        {"company_normalized": "百度", "round": "SECOND", "job_family": "BACKEND", "language_tags": ["JAVA"],
         "topic_l1": "Java", "question_type": "HR", "coding_focus": "ALGORITHM", "response_form": "CODE"},
        {"company_normalized": "腾讯", "round": "FIRST", "job_family": "OTHER", "language_tags": ["GO"],
         "topic_l1": "数据库", "question_type": "ALGORITHM", "coding_focus": "ENGINEERING", "response_form": "SQL"},
        {"company_normalized": "字节", "round": "SECOND", "job_family": "BACKEND", "language_tags": ["JAVA"],
         "topic_l1": "算法", "question_type": "SYSTEM_DESIGN", "coding_focus": "NONE", "response_form": "VERBAL"},
        {"company_normalized": "字节", "round": "FIRST", "job_family": "BACKEND", "language_tags": ["JAVA"],
         "topic_l1": "AI", "question_type": "SYSTEM_DESIGN", "coding_focus": "ENGINEERING", "response_form": "CODE"},
    ]
    for index, shape in enumerate(shapes):
        interview_id = f"i{index}"
        canonical_id = f"c{index}"
        interviews.append({"id": interview_id, "company_normalized": shape["company_normalized"], "round": shape["round"],
                           "job_family": shape["job_family"], "language_tags": shape["language_tags"],
                           "position_normalized": "后端"})
        questions.append({"id": f"q{index}", "interview_id": interview_id, "canonical_question_id": canonical_id,
                          "topic_l1": shape["topic_l1"], "topic_l2": "细分", "question_type": shape["question_type"],
                          "task_annotation": {"coding_focus": shape["coding_focus"], "response_form": shape["response_form"],
                                              "classification_status": "KNOWN"}})
        canonicals.append({"id": canonical_id, "canonical_text": f"题{index}"})
    return {"snapshot": {"corpus_revision": 1, "indexed_revision": 1, "task_annotation_revision": 1,
                         "as_of": "2026-12-10", "task_annotation_policy": "KNOWN"},
            "interviews": interviews, "questions": questions, "canonicals": canonicals}


def test_routing_panel_has_the_formal_minimum():
    rows = build_routing_rows()
    assert len(rows) == 50
    assert all(row["agent_verified"] is True and row["human_verified"] is False for row in rows)
    assert len({row["id"] for row in rows}) == 50


def test_sql_panel_matches_its_own_oracle():
    rows = build_sql_rows(_facts())
    assert len(rows) == 20
    assert all(row["assertions"][0]["value"] for row in rows)


def test_sealed_panel_rechecks_as_a_complete_offline_system(tmp_path):
    facts_path = tmp_path / "facts.json"
    facts_path.write_text(json.dumps(_facts()), encoding="utf-8")
    build_current_gold(facts_path, tmp_path / "gold")
    report = audit_catalog({
        "schema": "evaluation_system_v1",
        "id": "fixture",
        "modules": [
            {"section": "routing", "dataset": "gold", "role": "labeled"},
            {"section": "sql", "dataset": "gold", "role": "labeled", "facts": "facts.json"},
        ],
    }, tmp_path)
    assert report["status"] == "COMPLETE_OFFLINE"
    assert report["quality_gate"] == "NOT_CLAIMED"
    assert {item["status"] for item in report["modules"]} == {"PASS"}
