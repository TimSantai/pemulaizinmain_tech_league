"""Unit tests for Phase 6 non-auth CRUD & PostgreSQL integration hotfixes:
- Single-row manual transaction create (`POST /api/v1/transactions`)
- Episodic memory rule deletion (`DELETE /api/v1/episodic-memory/rules/{rule_id}`) + audit_logs
- Data Engineer healing without dangling `target_transaction_id` FK violations
- Persisted transaction & upload_batch status updates when healing uploaded rows
- PostgresDBBackend upload_batches parent insert & RLS `SET LOCAL ROLE service_role` checks
"""

from __future__ import annotations

import inspect
import time
import uuid

import httpx
import jwt
from pydantic import SecretStr

from app.agents.graph import PerlicaOrchestrator
from app.agents.llm import PerlicaLLMClient
from app.agents.state import TraceBroker
from app.config import Settings
from app.main import create_app
from app.tools.db_tools import InMemoryDBBackend, PerlicaDBTools, PostgresDBBackend

CRUD_TEST_JWT_SECRET = "perlica-crud-integration-test-jwt-secret-32ch!"
PROBLEM_JSON = "application/problem+json"


def _make_headers(role: str, user_id: uuid.UUID | None = None) -> tuple[uuid.UUID, dict[str, str]]:
    uid = user_id or uuid.uuid4()
    now = int(time.time())
    token = jwt.encode(
        {
            "sub": str(uid),
            "aud": "authenticated",
            "role": "authenticated",
            "app_role": role,
            "iat": now,
            "exp": now + 3600,
        },
        CRUD_TEST_JWT_SECRET,
        algorithm="HS256",
    )
    return uid, {"Authorization": f"Bearer {token}"}


def _build_crud_app() -> tuple[object, InMemoryDBBackend]:
    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_jwt_secret=SecretStr(CRUD_TEST_JWT_SECRET),
    )
    app = create_app(settings)
    backend = InMemoryDBBackend()
    db_tools = PerlicaDBTools(backend)

    async def null_llm(system_prompt: str, user_prompt: str, model: str) -> str:
        return '{"category": null, "transaction_type": null}'

    llm = PerlicaLLMClient(settings, gemini_caller=null_llm, groq_caller=null_llm)
    app.state.orchestrator = PerlicaOrchestrator(
        settings=settings,
        db_tools=db_tools,
        llm=llm,
        trace_broker=TraceBroker(),
    )
    return app, backend


async def test_manual_transaction_create_and_persisted_heal_updates_batch_and_row() -> None:
    app, backend = _build_crud_app()
    field_uid, field_headers = _make_headers("field_staff")

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Field staff creates a single manual transaction
        create_res = await client.post(
            "/api/v1/transactions",
            headers=field_headers,
            json={
                "transaction_date": "28/12/2026",
                "transaction_type": "expense",
                "category": "Fleet Fuel & Logistics",
                "description": "Pembelian Solar Armada Box B-9412-KQA",
                "raw_amount": "Rp 450rb",
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()["data"]
        assert created["validation_status"] == "raw"
        tx_id = created["id"]
        batch_id = created["upload_batch_id"]

        # Parent upload_batch row was created before child transaction
        assert len(backend.upload_batches) == 1
        assert backend.upload_batches[0]["id"] == batch_id
        assert backend.upload_batches[0]["uploaded_by"] == str(field_uid)

        # 2. Heal the persisted row by passing its real `id` and `upload_batch_id`
        heal_res = await client.post(
            "/api/v1/agent/heal",
            headers=field_headers,
            json={
                "raw_transactions": [
                    {
                        "id": tx_id,
                        "upload_batch_id": batch_id,
                        "transaction_date": "28/12/2026",
                        "transaction_type": "expense",
                        "category": "Fleet Fuel & Logistics",
                        "description": "Pembelian Solar Armada Box B-9412-KQA",
                        "raw_amount": "Rp 450rb",
                    }
                ]
            },
        )
        assert heal_res.status_code == 200

        # Persisted transaction row transitioned from 'raw' -> 'cleaned' with exact Decimal amount
        stored_tx = next(t for t in backend.transactions if t["id"] == tx_id)
        assert stored_tx["validation_status"] == "cleaned"
        assert stored_tx["amount"] == "450000.00"
        assert stored_tx["transaction_date"] == "2026-12-28"

        # Parent upload_batch counters updated
        assert backend.upload_batches[0]["cleaned_rows"] == 1
        assert backend.upload_batches[0]["status"] == "completed"

        # Staged pending action links cleanly to the real persisted transaction_id
        assert len(backend.pending_actions) == 1
        assert backend.pending_actions[0]["target_transaction_id"] == tx_id


async def test_heal_without_persisted_id_sets_target_transaction_id_to_none() -> None:
    """Prevents PostgreSQL FK violations when healing ad-hoc unpersisted rows."""
    app, backend = _build_crud_app()
    _, owner_headers = _make_headers("owner")

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        res = await client.post(
            "/api/v1/agent/heal",
            headers=owner_headers,
            json={
                "raw_transactions": [
                    {
                        "transaction_date": "2026-12-29",
                        "transaction_type": "income",
                        "category": "Wholesale Sales",
                        "description": "Setoran Grosir Toko Maju",
                        "raw_amount": "Rp 1,5 jt",
                    }
                ]
            },
        )
        assert res.status_code == 200
        assert len(backend.pending_actions) == 1
        assert backend.pending_actions[0]["target_transaction_id"] is None


async def test_delete_episodic_memory_rule_rbac_audit_and_404() -> None:
    app, backend = _build_crud_app()
    owner_uid, owner_headers = _make_headers("owner")
    _, field_headers = _make_headers("field_staff")
    _, finance_headers = _make_headers("finance_staff")

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Create rule as owner
        create_res = await client.post(
            "/api/v1/episodic-memory/rules",
            headers=owner_headers,
            json={
                "keyword": "Toko Salah Input",
                "assigned_category": "Wholesale Sales",
                "rule_description": "Temporary test rule",
            },
        )
        assert create_res.status_code == 200
        rule_id = create_res.json()["data"]["id"]

        # field_staff and finance_staff forbidden from deleting
        for forbidden_headers in (field_headers, finance_headers):
            deny_res = await client.delete(
                f"/api/v1/episodic-memory/rules/{rule_id}",
                headers=forbidden_headers,
            )
            assert deny_res.status_code == 403
            assert deny_res.headers["content-type"].startswith(PROBLEM_JSON)

        # Owner deletes rule -> 204 No Content
        del_res = await client.delete(
            f"/api/v1/episodic-memory/rules/{rule_id}",
            headers=owner_headers,
        )
        assert del_res.status_code == 204

        # Verify rule is removed & audit_logs recorded EPISODIC_RULE_DELETED
        list_res = await client.get("/api/v1/episodic-memory", headers=owner_headers)
        assert list_res.status_code == 200
        assert all(r["id"] != rule_id for r in list_res.json()["data"])

        delete_audits = [
            log for log in backend.audit_logs if log["event_name"] == "EPISODIC_RULE_DELETED"
        ]
        assert len(delete_audits) == 1
        assert delete_audits[0]["actor_id"] == str(owner_uid)

        # Second delete -> 404 Not Found RFC 7807
        second_del = await client.delete(
            f"/api/v1/episodic-memory/rules/{rule_id}",
            headers=owner_headers,
        )
        assert second_del.status_code == 404
        assert second_del.headers["content-type"].startswith(PROBLEM_JSON)


def test_postgres_db_backend_creates_upload_batch_and_sets_service_role_for_selects() -> None:
    """Static contract check ensuring PostgresDBBackend satisfies migrations 0003 & 0004."""
    insert_src = inspect.getsource(PostgresDBBackend.insert_raw_transactions)
    batch_pos = insert_src.find("INSERT INTO public.upload_batches")
    tx_pos = insert_src.find("INSERT INTO public.transactions")
    assert batch_pos != -1 and tx_pos != -1 and batch_pos < tx_pos

    for method_name in (
        "fetch_transactions",
        "fetch_episodic_memory",
        "fetch_cashflow_insights",
        "list_pending_actions",
        "list_ledger_entries",
        "list_audit_logs",
    ):
        src = inspect.getsource(getattr(PostgresDBBackend, method_name))
        assert "SET LOCAL ROLE service_role" in src, (
            f"PostgresDBBackend.{method_name} must set service_role under FORCE ROW LEVEL SECURITY"
        )
