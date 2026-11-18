"""Runtime settings, read from the environment (and a .env file if present)."""

from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # storage
    database_url: str = f"sqlite:///{BACKEND_DIR / 'var' / 'clausetrail.db'}"
    graph_path: Path = BACKEND_DIR / "var" / "graph.nq"
    ontology_dir: Path = REPO_DIR / "ontology"
    agreed_services_csv: Path = REPO_DIR / "services_agreed.csv"

    # identifiers: every service, version and clause gets a stable IRI under this base
    public_base_iri: str = "https://w3id.org/clausetrail/id/"
    web_app_url: str = "http://localhost:5173"

    # crawler
    user_agent: str = "ClauseTrailBot/1.0 (+https://github.com/HeMOIM/SEN0401-SPTS-Project)"
    crawl_hour_utc: int = 3
    crawl_min_delay_s: float = 5.0
    crawl_timeout_s: float = 30.0
    crawl_retries: int = 3
    crawl_respect_robots: bool = True
    headless_fallback: bool = True
    headless_min_words: int = 300
    # e.g. http://127.0.0.1:8001/api/demo-site: https://<host>/<path> (and its robots.txt) is fetched from
    # <override>/<host>/<path> instead; the demo website stands in for the fictional apps' sites
    crawl_host_override: str = ""

    # LLM (any OpenAI-compatible chat-completions API)
    # "openai" = the API below; "demo" = the demo replay model (answers from backend/demo/fixture.json, no network)
    llm_provider: str = "openai"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout_s: float = 120.0
    llm_fallback_base_url: str = ""
    llm_fallback_api_key: str = ""
    llm_fallback_model: str = ""
    llm_fallback_stages: str = "segment"  # comma-separated pipeline stages that may use the fallback model
    pipeline_paused: bool = False  # operator switch: captured versions wait, nothing calls the LLM
    # e.g. "low" for reasoning models such as gpt-oss on Groq; empty = not sent
    llm_reasoning_effort: str = ""
    confidence_threshold: float = 0.75
    qa_llm_timeout_s: float = 3.5

    # chain
    chain_id: int = 11155111
    sepolia_rpc_url: str = "https://ethereum-sepolia-rpc.publicnode.com"
    sepolia_rpc_url_fallback: str = "https://sepolia.gateway.tenderly.co"
    public_rpc_url: str = "https://ethereum-sepolia-rpc.publicnode.com"
    anchor_private_key: str = ""
    policy_anchor_address: str = ""
    policy_anchor_deploy_block: int = 0  # Anchored events are searched from this block on
    etherscan_base_url: str = "https://sepolia.etherscan.io"
    anchor_max_attempts: int = 3
    anchor_gas_bump: float = 1.25
    anchor_receipt_timeout_s: float = 180.0

    # privacy of our own users (KVKK): questions are deleted after this many days
    question_retention_days: int = 30

    # demo with fictional apps (a separate API process, see docs/demo.md): serves the demo website and the
    # demo operator endpoints, and anchors right after publishing instead of waiting for the worker
    demo_mode: bool = False
    demo_dir: Path = BACKEND_DIR / "demo"
    demo_site_state: Path = BACKEND_DIR / "var" / "demo" / "site.json"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    if os.environ.get("CLAUSETRAIL_IGNORE_DOTENV"):  # tests: environment variables only, never the real .env
        return Settings(_env_file=None)
    return Settings()
