"""Runtime configuration and local path boundaries."""

from __future__ import annotations

from pathlib import Path
import json
from typing import Annotated, Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from interview_intelligence.providers.runtime import (
    DEFAULT_QUERY_DEADLINE_SECONDS, DEFAULT_QUERY_MAX_MODEL_CALLS,
    DEFAULT_QUERY_MAX_TOTAL_MODEL_CALLS, DEFAULT_QUERY_MAX_TOKENS,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    database_url: str = "sqlite:///./data/interview_intelligence.db"
    elasticsearch_url: str | None = None
    model_api_key: str | None = None
    model_base_url: str | None = None
    extraction_model: str | None = "ark-code-latest"
    embedding_model: str | None = "doubao-embedding-vision"
    judge_model: str | None = "ark-code-latest"
    reranker_model: str | None = "ark-code-latest"
    corpus_root: Path = Path("./md")
    snapshot_root: Path = Path("data/snapshots")
    local_user_id: str = "local"
    app_signing_key: str | None = None
    admin_access_token: str | None = None
    multi_tenant_enabled: bool = False
    tenant_trial_limit: int = Field(default=10, ge=0, le=1000000)
    tenant_default_api_key: str | None = None
    tenant_default_base_url: str | None = None
    tenant_default_query_model: str | None = None
    tenant_default_reranker_model: str | None = None
    model_credential_key: str | None = None
    trusted_proxy_cidrs: Annotated[list[str], NoDecode] = Field(default_factory=list)
    embedding_dimension: int | None = 1024
    max_model_calls: int | None = None
    max_model_tokens: int | None = None
    model_min_interval_seconds: float = 2.0
    model_request_timeout_seconds: float = Field(default=180, gt=0)
    extraction_stream: bool = True
    extraction_max_tokens: int | None = Field(default=None, gt=0)
    extraction_prompt_version: Literal["extract_question_v2", "extract_question_v3", "extract_question_v4", "extract_question_v5", "extract_question_v6"] = "extract_question_v2"
    extraction_thinking_mode: Literal["auto", "enabled", "disabled"] = "auto"
    model_lock_path: Path = Path("data/model-call.lock")
    api_root_path: str = ""
    query_router_enabled: bool = False
    pi_agent_enabled: bool = False
    pi_agent_url: str = "http://pi-agent:8787"
    internal_agent_token: str | None = None
    query_model: str | None = None
    query_prompt_version: Literal["query_agent_v6", "query_agent_v7", "query_agent_v8", "query_agent_v9", "query_agent_v10", "query_agent_v11", "query_agent_v12", "query_agent_v13", "query_agent_v14", "query_agent_v15", "query_agent_v16", "query_agent_v17", "query_agent_v18"] = "query_agent_v18"
    query_deadline_seconds: float = Field(default=DEFAULT_QUERY_DEADLINE_SECONDS, gt=0, le=1800)
    query_max_model_calls: int = Field(default=DEFAULT_QUERY_MAX_MODEL_CALLS, ge=1, le=32)
    query_max_total_model_calls: int = Field(default=DEFAULT_QUERY_MAX_TOTAL_MODEL_CALLS, ge=1, le=128)
    query_max_tokens: int = Field(default=DEFAULT_QUERY_MAX_TOKENS, ge=4096, le=1048576)
    query_compact_context: bool = True
    query_dynamic_tools: bool = True
    query_collection_selection_threshold: int = Field(default=100, ge=1, le=1000000)
    dedup_candidate_backend: Literal["auto","exact","hnsw"] = "auto"
    dedup_ann_min_size: int = Field(default=10000, ge=1)
    dedup_verify_equivalence: bool = False
    task_filters_enabled: bool = True
    task_annotation_policy: Literal["VERIFIED","KNOWN"] = "VERIFIED"
    jev_decision_enabled: bool = False
    jev_provider: str = "typesafe"
    jev_decision_mode: Literal["shadow", "active"] = "shadow"
    jev_base_url: str = "https://api.typesafe.ai/v1"
    jev_api_key: str | None = None
    jev_model: str = "jev-1.13.0"
    jev_confidence_threshold: float = Field(default=0.85, ge=0, le=1)
    jev_calibration_path: Path | None = None
    jev_timeout_seconds: float = Field(default=5, gt=0, le=30)

    @field_validator("max_model_calls", "max_model_tokens", mode="before")
    @classmethod
    def blank_budget_is_unset(cls, value):
        # .env.example leaves these blank. Compose turns that into 0; a direct
        # Settings load must see "unset", not an invalid empty integer.
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("trusted_proxy_cidrs", mode="before")
    @classmethod
    def parse_trusted_proxies(cls, value):
        if isinstance(value, str):
            return json.loads(value) if value.strip().startswith("[") else [part.strip() for part in value.split(",") if part.strip()]
        return value


def resolve_corpus_path(corpus_root: Path, relative_path: str) -> Path:
    root = corpus_root.resolve()
    candidate_path = Path(relative_path)
    if candidate_path.is_absolute():
        raise ValueError("absolute corpus path is not allowed")
    candidate = (root / candidate_path).resolve()
    if not candidate.is_relative_to(root):
        raise ValueError("path escapes corpus root")
    return candidate


def resolve_corpus_document(corpus_root: Path, relative_path: str) -> Path:
    candidate = resolve_corpus_path(corpus_root, relative_path)
    if candidate.suffix.lower() != ".md":
        raise ValueError("only Markdown corpus files can be ingested")
    relative = candidate.relative_to(corpus_root.resolve())
    if len(relative.parts) == 1 and relative.name.casefold() == "issue.md":
        raise ValueError("RESERVED_OPERATIONAL_DOCUMENT: issue.md is the issue log")
    return candidate


def discover_corpus_documents(corpus_root: Path) -> list[Path]:
    root = corpus_root.resolve()
    documents = []
    for path in root.rglob("*.md"):
        try:
            candidate = resolve_corpus_document(root, path.relative_to(root).as_posix())
        except ValueError:
            continue
        if candidate.is_file():
            documents.append(path)
    return sorted(documents, key=lambda path: path.as_posix().casefold())


def validate_model_preflight(
    *, api_key: str | None, embedding_dimension: int | None,
    max_calls: int | None, max_tokens: int | None,
) -> None:
    if not api_key:
        raise ValueError("model API key is missing")
    if embedding_dimension is None or embedding_dimension <= 0:
        raise ValueError("embedding dimension must be positive")
    if max_calls is None or max_calls <= 0:
        raise ValueError("maximum model calls must be positive")
    if max_tokens is None or max_tokens <= 0:
        raise ValueError("maximum model tokens must be positive")


def validate_backend_model_endpoint(base_url: str) -> None:
    parsed = urlparse(base_url)
    if parsed.scheme not in {"https", "http"} or not parsed.hostname:
        raise ValueError("MODEL_BASE_URL_INVALID")


def load_settings() -> Settings:
    return Settings(_env_file=".env")
