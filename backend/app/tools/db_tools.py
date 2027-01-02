"""Database tool layer enforcing PERLICA Mandatory HITL governance.

HARD INVARIANT:
  AI agents MUST NEVER directly INSERT or UPDATE `public.ledger` or `public.cashflow_insights`.
  All ledger postings, ambiguous transaction clarifications, and budget/policy recommendations
  MUST be staged into `public.pending_actions` with `status = 'WAITING_APPROVAL'`.
  Confirmed user category rules are saved into `public.episodic_memory`.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, Protocol

import asyncpg
import structlog

from app.errors import Conflict, InvalidAIOutput, NotFound, PolicyDenied

log = structlog.get_logger(__name__)

VALID_ACTION_TYPES: frozenset[str] = frozenset(
    {
        "approve_ledger",
        "clarify_transaction",
        "adjust_budget",
        "policy_recommendation",
    }
)

FORBIDDEN_AGENT_WRITE_TABLES: frozenset[str] = frozenset({"ledger", "cashflow_insights"})


class HITLViolationError(PermissionError):
    """Raised if any agent code attempts to bypass HITL and mutate protected tables directly."""


class DBBackend(Protocol):
    async def fetch_transactions(
        self,
        *,
        upload_batch_id: uuid.UUID | None = None,
        statuses: tuple[str, ...] | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[dict[str, Any]]: ...

    async def fetch_episodic_memory(self) -> list[dict[str, Any]]: ...

    async def fetch_cashflow_insights(self, limit: int = 6) -> list[dict[str, Any]]: ...

    async def stage_pending_action(
        self,
        *,
        action_type: str,
        payload: dict[str, Any],
        reasoning: str,
        requested_by_agent: str,
        target_transaction_id: uuid.UUID | None = None,
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]: ...

    async def save_episodic_memory_rule(
        self,
        *,
        keyword: str,
        assigned_category: str,
        created_by: uuid.UUID | None = None,
        default_account_code: str | None = None,
        rule_description: str | None = None,
        source_action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]: ...

    async def delete_episodic_memory_rule(
        self,
        *,
        rule_id: uuid.UUID,
        actor_id: uuid.UUID,
    ) -> dict[str, Any]: ...

    async def update_healed_transactions(
        self,
        *,
        updates: list[dict[str, Any]],
        upload_batch_id: uuid.UUID | None = None,
        cleaned_count: int = 0,
        ambiguous_count: int = 0,
        duplicate_count: int = 0,
        retry_count: int = 0,
    ) -> int: ...

    async def record_agent_audit_log(
        self,
        *,
        agent_name: str,
        event_name: str,
        details: dict[str, Any],
        action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]: ...

    async def insert_raw_transactions(
        self,
        *,
        uploaded_by: uuid.UUID,
        upload_batch_id: uuid.UUID,
        source_file: str,
        rows: list[dict[str, Any]],
    ) -> list[dict[str, Any]]: ...

    async def list_pending_actions(
        self, *, status: str | None = None, action_type: str | None = None
    ) -> list[dict[str, Any]]: ...

    async def approve_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        resolution: dict[str, Any] | None = None,
    ) -> dict[str, Any]: ...

    async def reject_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        reason: str | None = None,
    ) -> dict[str, Any]: ...

    async def list_ledger_entries(self) -> list[dict[str, Any]]: ...

    async def list_audit_logs(
        self,
        *,
        actor_type: str | None = None,
        event_name: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]: ...


def _json_safe(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        return str(obj)
    if isinstance(obj, (uuid.UUID, date, datetime)):
        return str(obj)
    if isinstance(obj, dict):
        return {str(k): _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_json_safe(v) for v in obj]
    return obj


class PostgresDBBackend:
    """Asyncpg-backed DB tools matching PERLICA PostgreSQL schema (PRD Section 8 + init.sql)."""

    def __init__(self, pool: asyncpg.Pool) -> None:
        self._pool = pool

    async def fetch_transactions(
        self,
        *,
        upload_batch_id: uuid.UUID | None = None,
        statuses: tuple[str, ...] | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if upload_batch_id is not None:
            params.append(upload_batch_id)
            clauses.append(f"upload_batch_id = ${len(params)}")
        if statuses:
            params.append(list(statuses))
            clauses.append(f"validation_status = ANY(${len(params)}::text[])")
        if start_date is not None:
            params.append(start_date)
            clauses.append(f"transaction_date >= ${len(params)}")
        if end_date is not None:
            params.append(end_date)
            clauses.append(f"transaction_date <= ${len(params)}")

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = (
            "SELECT id, uploaded_by, upload_batch_id, transaction_date, transaction_type, category, "
            "description, raw_amount, amount, currency, source_file, validation_status, "
            "cleaning_notes, created_at "
            f"FROM public.transactions {where} ORDER BY transaction_date ASC NULLS LAST, created_at ASC"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql, *params)
        return [dict(r) for r in rows]

    async def fetch_episodic_memory(self) -> list[dict[str, Any]]:
        sql = (
            "SELECT id, keyword, assigned_category, rule_description, source_action_id, "
            "created_by, created_at FROM public.episodic_memory ORDER BY created_at DESC"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql)
        return [dict(r) for r in rows]

    async def fetch_cashflow_insights(self, limit: int = 6) -> list[dict[str, Any]]:
        sql = (
            "SELECT id, period_label, start_date, end_date, total_income, total_expense, "
            "net_profit, growth_rate_pct, trend_status, causal_summary, generated_at "
            "FROM public.cashflow_insights ORDER BY start_date DESC LIMIT $1"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql, limit)
        return [dict(r) for r in rows]

    async def stage_pending_action(
        self,
        *,
        action_type: str,
        payload: dict[str, Any],
        reasoning: str,
        requested_by_agent: str,
        target_transaction_id: uuid.UUID | None = None,
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        if action_type not in VALID_ACTION_TYPES:
            raise ValueError(f"Unsupported pending_actions.action_type: {action_type}")

        action_id = uuid.uuid4()
        safe_payload = _json_safe(payload)
        sql = (
            "INSERT INTO public.pending_actions "
            "(id, action_type, target_transaction_id, payload, reasoning, status, requested_by_agent) "
            "VALUES ($1, $2, $3, $4::jsonb, $5, 'WAITING_APPROVAL', $6) "
            "RETURNING id, action_type, target_transaction_id, payload, reasoning, status, "
            "requested_by_agent, created_at"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                row = await conn.fetchrow(
                    sql,
                    action_id,
                    action_type,
                    target_transaction_id,
                    json.dumps(safe_payload),
                    reasoning,
                    requested_by_agent,
                )
        result = dict(row)
        if run_id is not None:
            result["run_id"] = str(run_id)
        return result

    async def save_episodic_memory_rule(
        self,
        *,
        keyword: str,
        assigned_category: str,
        created_by: uuid.UUID | None = None,
        default_account_code: str | None = None,
        rule_description: str | None = None,
        source_action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        cleaned_keyword = keyword.strip()
        cleaned_category = assigned_category.strip()
        if not cleaned_keyword or not cleaned_category:
            raise ValueError("keyword and assigned_category must be non-empty")

        rule_id = uuid.uuid4()
        sql = (
            "INSERT INTO public.episodic_memory "
            "(id, keyword, assigned_category, rule_description, source_action_id, created_by) "
            "VALUES ($1, $2, $3, $4, $5, $6) "
            "ON CONFLICT (lower(trim(keyword))) DO UPDATE SET "
            "assigned_category = EXCLUDED.assigned_category, "
            "rule_description = COALESCE("
            "EXCLUDED.rule_description, public.episodic_memory.rule_description), "
            "source_action_id = COALESCE("
            "EXCLUDED.source_action_id, public.episodic_memory.source_action_id) "
            "RETURNING id, keyword, assigned_category, rule_description, "
            "source_action_id, created_by, created_at"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                row = await conn.fetchrow(
                    sql,
                    rule_id,
                    cleaned_keyword,
                    cleaned_category,
                    rule_description,
                    source_action_id,
                    created_by,
                )
        return dict(row)

    async def delete_episodic_memory_rule(
        self,
        *,
        rule_id: uuid.UUID,
        actor_id: uuid.UUID,
    ) -> dict[str, Any]:
        delete_sql = (
            "DELETE FROM public.episodic_memory WHERE id = $1 "
            "RETURNING id, keyword, assigned_category"
        )
        audit_sql = (
            "INSERT INTO public.audit_logs "
            "(id, action_id, actor_type, actor_id, agent_name, event_name, details) "
            "VALUES ($1, NULL, 'human', $2, NULL, 'EPISODIC_RULE_DELETED', $3::jsonb)"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                deleted = await conn.fetchrow(delete_sql, rule_id)
                if deleted is None:
                    raise NotFound(f"Episodic memory rule '{rule_id}' not found")
                await conn.execute(
                    audit_sql,
                    uuid.uuid4(),
                    actor_id,
                    json.dumps(
                        {
                            "rule_id": str(deleted["id"]),
                            "keyword": str(deleted["keyword"]),
                            "assigned_category": str(deleted["assigned_category"]),
                        }
                    ),
                )
        return dict(deleted)

    async def update_healed_transactions(
        self,
        *,
        updates: list[dict[str, Any]],
        upload_batch_id: uuid.UUID | None = None,
        cleaned_count: int = 0,
        ambiguous_count: int = 0,
        duplicate_count: int = 0,
        retry_count: int = 0,
    ) -> int:
        if not updates and upload_batch_id is None:
            return 0
        tx_sql = (
            "UPDATE public.transactions SET "
            "transaction_date = COALESCE($2::date, transaction_date), "
            "transaction_type = COALESCE($3, transaction_type), "
            "category = COALESCE($4, category), "
            "description = COALESCE(NULLIF($5, ''), description), "
            "amount = COALESCE($6::numeric(15,2), amount), "
            "validation_status = $7, "
            "cleaning_notes = COALESCE($8, cleaning_notes) "
            "WHERE id = $1"
        )
        batch_sql = (
            "UPDATE public.upload_batches SET "
            "cleaned_rows = $2, ambiguous_rows = $3, duplicate_rows = $4, "
            "heal_retry_count = $5, status = $6, completed_at = now() "
            "WHERE id = $1"
        )
        updated_count = 0
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                for item in updates:
                    tx_date = (
                        date.fromisoformat(str(item["transaction_date"]))
                        if item.get("transaction_date")
                        else None
                    )
                    amt = Decimal(str(item["amount"])) if item.get("amount") is not None else None
                    res = await conn.execute(
                        tx_sql,
                        uuid.UUID(str(item["id"])),
                        tx_date,
                        item.get("transaction_type"),
                        item.get("category"),
                        item.get("description"),
                        amt,
                        str(item["validation_status"]),
                        item.get("cleaning_notes"),
                    )
                    if res.endswith(" 1"):
                        updated_count += 1
                if upload_batch_id is not None:
                    batch_status = "needs_clarification" if ambiguous_count > 0 else "completed"
                    await conn.execute(
                        batch_sql,
                        upload_batch_id,
                        cleaned_count,
                        ambiguous_count,
                        duplicate_count,
                        min(max(retry_count, 0), 3),
                        batch_status,
                    )
        return updated_count

    async def record_agent_audit_log(
        self,
        *,
        agent_name: str,
        event_name: str,
        details: dict[str, Any],
        action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        log_id = uuid.uuid4()
        sql = (
            "INSERT INTO public.audit_logs "
            "(id, action_id, actor_type, actor_id, agent_name, event_name, details) "
            "VALUES ($1, $2, 'ai_agent', NULL, $3, $4, $5::jsonb) "
            "RETURNING id, action_id, actor_type, agent_name, event_name, details, created_at"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                row = await conn.fetchrow(
                    sql,
                    log_id,
                    action_id,
                    agent_name,
                    event_name,
                    json.dumps(_json_safe(details)),
                )
        return dict(row)

    async def insert_raw_transactions(
        self,
        *,
        uploaded_by: uuid.UUID,
        upload_batch_id: uuid.UUID,
        source_file: str,
        rows: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        inserted: list[dict[str, Any]] = []
        batch_sql = (
            "INSERT INTO public.upload_batches "
            "(id, uploaded_by, source_file, total_rows, status) "
            "VALUES ($1, $2, $3, $4, 'processing') "
            "ON CONFLICT (id) DO NOTHING"
        )
        sql = (
            "INSERT INTO public.transactions "
            "(id, uploaded_by, upload_batch_id, source_file, row_number, raw_data, "
            "description, raw_amount, validation_status) "
            "VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'raw') "
            "RETURNING id, uploaded_by, upload_batch_id, source_file, row_number, "
            "raw_data, validation_status, created_at"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                await conn.execute(
                    batch_sql,
                    upload_batch_id,
                    uploaded_by,
                    source_file,
                    len(rows),
                )
                for idx, raw_row in enumerate(rows, start=1):
                    tx_id = uuid.uuid4()
                    desc = str(raw_row.get("description") or raw_row.get("keterangan") or "")
                    raw_amt = raw_row.get("raw_amount") or raw_row.get("amount") or raw_row.get("nominal")
                    row = await conn.fetchrow(
                        sql,
                        tx_id,
                        uploaded_by,
                        upload_batch_id,
                        source_file,
                        idx,
                        json.dumps(_json_safe(raw_row)),
                        desc,
                        str(raw_amt) if raw_amt is not None else None,
                    )
                    inserted.append(dict(row))
        return inserted

    async def list_pending_actions(
        self, *, status: str | None = None, action_type: str | None = None
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if status:
            params.append(status)
            clauses.append(f"status = ${len(params)}")
        if action_type:
            params.append(action_type)
            clauses.append(f"action_type = ${len(params)}")
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = (
            "SELECT id, run_id, action_type, target_transaction_id, payload, reasoning, "
            "status, requested_by_agent, reviewed_by, review_notes, created_at, reviewed_at "
            f"FROM public.pending_actions {where} ORDER BY created_at DESC"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql, *params)
        return [dict(r) for r in rows]

    async def approve_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        resolution: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        sql = "SELECT public.approve_action($1, $2, $3::jsonb)"
        try:
            async with self._pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute("SET LOCAL ROLE service_role")
                    res = await conn.fetchval(
                        sql,
                        action_id,
                        reviewer_id,
                        json.dumps(_json_safe(resolution)) if resolution is not None else None,
                    )
            return dict(res) if isinstance(res, dict) else json.loads(str(res))
        except asyncpg.PostgresError as exc:
            code = getattr(exc, "sqlstate", "")
            msg = str(exc)
            if code == "42501":
                raise PolicyDenied(msg) from exc
            if code == "P0002":
                raise NotFound(msg) from exc
            if code == "23505" or "already processed" in msg.lower():
                raise Conflict(msg) from exc
            if code == "22023" or "unbalanced" in msg.lower():
                raise InvalidAIOutput(msg) from exc
            raise

    async def reject_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        reason: str | None = None,
    ) -> dict[str, Any]:
        sql = "SELECT public.reject_action($1, $2, $3)"
        try:
            async with self._pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute("SET LOCAL ROLE service_role")
                    res = await conn.fetchval(sql, action_id, reviewer_id, reason)
            return dict(res) if isinstance(res, dict) else json.loads(str(res))
        except asyncpg.PostgresError as exc:
            code = getattr(exc, "sqlstate", "")
            msg = str(exc)
            if code == "42501":
                raise PolicyDenied(msg) from exc
            if code == "P0002":
                raise NotFound(msg) from exc
            if code == "23505" or "already processed" in msg.lower():
                raise Conflict(msg) from exc
            raise

    async def list_ledger_entries(self) -> list[dict[str, Any]]:
        sql = (
            "SELECT id, journal_id, line_no, transaction_id, entry_date, account_code, "
            "account_name, entry_type, amount, category, notes, approved_by, approved_at "
            "FROM public.ledger ORDER BY entry_date DESC, journal_id, line_no ASC"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql)
        return [dict(r) for r in rows]

    async def list_audit_logs(
        self,
        *,
        actor_type: str | None = None,
        event_name: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if actor_type:
            params.append(actor_type)
            clauses.append(f"actor_type = ${len(params)}")
        if event_name:
            params.append(event_name)
            clauses.append(f"event_name = ${len(params)}")
        params.append(limit)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = (
            "SELECT id, action_id, actor_type, actor_id, agent_name, event_name, details, created_at "
            f"FROM public.audit_logs {where} ORDER BY created_at DESC LIMIT ${len(params)}"
        )
        async with self._pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("SET LOCAL ROLE service_role")
                rows = await conn.fetch(sql, *params)
        return [dict(r) for r in rows]


class InMemoryDBBackend:
    """In-memory DB backend for deterministic unit testing and offline/fallback execution.

    Strictly enforces the same HITL invariant: exposes no write methods for `ledger`
    or `cashflow_insights`, and stages everything in `pending_actions`.
    """

    def __init__(
        self,
        *,
        transactions: list[dict[str, Any]] | None = None,
        episodic_memory: list[dict[str, Any]] | None = None,
        cashflow_insights: list[dict[str, Any]] | None = None,
    ) -> None:
        self.transactions: list[dict[str, Any]] = list(transactions or [])
        self.upload_batches: list[dict[str, Any]] = []
        self.episodic_memory: list[dict[str, Any]] = list(episodic_memory or [])
        self.cashflow_insights: list[dict[str, Any]] = list(cashflow_insights or [])
        self.pending_actions: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        # Read-only tracking lists to assert zero direct mutations in tests
        self.ledger: list[dict[str, Any]] = []
        self._approval_lock = asyncio.Lock()

    async def fetch_transactions(
        self,
        *,
        upload_batch_id: uuid.UUID | None = None,
        statuses: tuple[str, ...] | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[dict[str, Any]]:
        results = list(self.transactions)
        if upload_batch_id is not None:
            results = [r for r in results if str(r.get("upload_batch_id")) == str(upload_batch_id)]
        if statuses:
            results = [r for r in results if r.get("validation_status") in statuses]
        if start_date is not None:
            start_iso = start_date.isoformat()
            results = [
                r
                for r in results
                if r.get("transaction_date") and str(r["transaction_date"]) >= start_iso
            ]
        if end_date is not None:
            end_iso = end_date.isoformat()
            results = [
                r
                for r in results
                if r.get("transaction_date") and str(r["transaction_date"]) <= end_iso
            ]
        return results

    async def fetch_episodic_memory(self) -> list[dict[str, Any]]:
        return list(self.episodic_memory)

    async def fetch_cashflow_insights(self, limit: int = 6) -> list[dict[str, Any]]:
        return list(self.cashflow_insights)[:limit]

    async def stage_pending_action(
        self,
        *,
        action_type: str,
        payload: dict[str, Any],
        reasoning: str,
        requested_by_agent: str,
        target_transaction_id: uuid.UUID | None = None,
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        if action_type not in VALID_ACTION_TYPES:
            raise ValueError(f"Unsupported pending_actions.action_type: {action_type}")

        record = {
            "id": str(uuid.uuid4()),
            "run_id": str(run_id) if run_id else None,
            "action_type": action_type,
            "target_transaction_id": str(target_transaction_id) if target_transaction_id else None,
            "payload": _json_safe(payload),
            "reasoning": reasoning,
            "status": "WAITING_APPROVAL",
            "requested_by_agent": requested_by_agent,
            "reviewed_by": None,
            "created_at": datetime.now(UTC).isoformat(),
            "reviewed_at": None,
        }
        self.pending_actions.append(record)
        return record

    async def save_episodic_memory_rule(
        self,
        *,
        keyword: str,
        assigned_category: str,
        created_by: uuid.UUID | None = None,
        default_account_code: str | None = None,
        rule_description: str | None = None,
        source_action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        cleaned_keyword = keyword.strip()
        cleaned_category = assigned_category.strip()
        if not cleaned_keyword or not cleaned_category:
            raise ValueError("keyword and assigned_category must be non-empty")

        key_lower = cleaned_keyword.lower()
        for existing in self.episodic_memory:
            if str(existing.get("keyword", "")).strip().lower() == key_lower:
                existing["assigned_category"] = cleaned_category
                if default_account_code is not None:
                    existing["default_account_code"] = default_account_code
                if rule_description is not None:
                    existing["rule_description"] = rule_description
                if source_action_id is not None:
                    existing["source_action_id"] = str(source_action_id)
                return existing

        rule = {
            "id": str(uuid.uuid4()),
            "keyword": cleaned_keyword,
            "assigned_category": cleaned_category,
            "default_account_code": default_account_code,
            "rule_description": rule_description,
            "source_action_id": str(source_action_id) if source_action_id else None,
            "created_by": str(created_by) if created_by else None,
            "created_at": datetime.now(UTC).isoformat(),
        }
        self.episodic_memory.append(rule)
        return rule

    async def delete_episodic_memory_rule(
        self,
        *,
        rule_id: uuid.UUID,
        actor_id: uuid.UUID,
    ) -> dict[str, Any]:
        target_idx = next(
            (i for i, r in enumerate(self.episodic_memory) if str(r.get("id")) == str(rule_id)),
            None,
        )
        if target_idx is None:
            raise NotFound(f"Episodic memory rule '{rule_id}' not found")
        deleted = self.episodic_memory.pop(target_idx)
        self.audit_logs.append(
            {
                "id": str(uuid.uuid4()),
                "action_id": None,
                "actor_type": "human",
                "actor_id": str(actor_id),
                "agent_name": None,
                "event_name": "EPISODIC_RULE_DELETED",
                "details": {
                    "rule_id": str(deleted["id"]),
                    "keyword": str(deleted["keyword"]),
                    "assigned_category": str(deleted["assigned_category"]),
                },
                "created_at": datetime.now(UTC).isoformat(),
            }
        )
        return deleted

    async def update_healed_transactions(
        self,
        *,
        updates: list[dict[str, Any]],
        upload_batch_id: uuid.UUID | None = None,
        cleaned_count: int = 0,
        ambiguous_count: int = 0,
        duplicate_count: int = 0,
        retry_count: int = 0,
    ) -> int:
        by_id = {str(tx["id"]): tx for tx in self.transactions}
        updated_count = 0
        for item in updates:
            target = by_id.get(str(item["id"]))
            if target is None:
                continue
            if item.get("transaction_date") is not None:
                target["transaction_date"] = str(item["transaction_date"])
            if item.get("transaction_type") is not None:
                target["transaction_type"] = str(item["transaction_type"])
            if item.get("category") is not None:
                target["category"] = str(item["category"])
            if item.get("description"):
                target["description"] = str(item["description"])
            if item.get("amount") is not None:
                target["amount"] = str(item["amount"])
            target["validation_status"] = str(item["validation_status"])
            if item.get("cleaning_notes") is not None:
                target["cleaning_notes"] = str(item["cleaning_notes"])
            updated_count += 1

        if upload_batch_id is not None:
            batch = next(
                (b for b in self.upload_batches if str(b["id"]) == str(upload_batch_id)),
                None,
            )
            if batch is not None:
                batch["cleaned_rows"] = cleaned_count
                batch["ambiguous_rows"] = ambiguous_count
                batch["duplicate_rows"] = duplicate_count
                batch["heal_retry_count"] = min(max(retry_count, 0), 3)
                batch["status"] = "needs_clarification" if ambiguous_count > 0 else "completed"
                batch["completed_at"] = datetime.now(UTC).isoformat()
        return updated_count

    async def record_agent_audit_log(
        self,
        *,
        agent_name: str,
        event_name: str,
        details: dict[str, Any],
        action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "action_id": str(action_id) if action_id else None,
            "actor_type": "ai_agent",
            "actor_id": None,
            "agent_name": agent_name,
            "event_name": event_name,
            "details": _json_safe(details),
            "created_at": datetime.now(UTC).isoformat(),
        }
        self.audit_logs.append(entry)
        return entry

    async def insert_raw_transactions(
        self,
        *,
        uploaded_by: uuid.UUID,
        upload_batch_id: uuid.UUID,
        source_file: str,
        rows: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        inserted: list[dict[str, Any]] = []
        now = datetime.now(UTC).isoformat()
        if not any(str(b["id"]) == str(upload_batch_id) for b in self.upload_batches):
            self.upload_batches.append(
                {
                    "id": str(upload_batch_id),
                    "uploaded_by": str(uploaded_by),
                    "source_file": source_file,
                    "total_rows": len(rows),
                    "cleaned_rows": 0,
                    "ambiguous_rows": 0,
                    "duplicate_rows": 0,
                    "failed_rows": 0,
                    "heal_retry_count": 0,
                    "status": "processing",
                    "created_at": now,
                    "completed_at": None,
                }
            )
        for idx, raw_row in enumerate(rows, start=1):
            rec = {
                "id": str(uuid.uuid4()),
                "uploaded_by": str(uploaded_by),
                "upload_batch_id": str(upload_batch_id),
                "source_file": source_file,
                "row_number": idx,
                "raw_data": _json_safe(raw_row),
                "transaction_date": None,
                "transaction_type": None,
                "category": None,
                "description": str(raw_row.get("description") or raw_row.get("keterangan") or ""),
                "raw_amount": str(
                    raw_row.get("raw_amount") or raw_row.get("amount") or raw_row.get("nominal") or ""
                )
                or None,
                "amount": None,
                "currency": "IDR",
                "validation_status": "raw",
                "created_at": now,
            }
            self.transactions.append(rec)
            inserted.append(rec)
        return inserted

    async def list_pending_actions(
        self, *, status: str | None = None, action_type: str | None = None
    ) -> list[dict[str, Any]]:
        items = list(self.pending_actions)
        if status:
            items = [a for a in items if a.get("status") == status]
        if action_type:
            items = [a for a in items if a.get("action_type") == action_type]
        return list(reversed(items))

    async def approve_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        resolution: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        async with self._approval_lock:
            target = next((a for a in self.pending_actions if str(a["id"]) == str(action_id)), None)
            if target is None:
                raise NotFound(f"Pending action {action_id} not found")
            if target["status"] != "WAITING_APPROVAL":
                raise Conflict(f"Action already processed (current status: {target['status']})")

            journal_id: str | None = None
            total_debit = Decimal("0.00")
            total_credit = Decimal("0.00")

            if target["action_type"] == "approve_ledger":
                lines = list(target.get("payload", {}).get("lines") or [])
                if len(lines) < 2:
                    raise InvalidAIOutput("Unbalanced journal entry: at least 2 lines required")
                for line in lines:
                    amt = Decimal(str(line.get("amount", "0")))
                    if amt <= Decimal("0.00"):
                        raise InvalidAIOutput("Unbalanced journal entry: amount must be positive")
                    etype = str(line.get("entry_type", "")).lower()
                    if etype == "debit":
                        total_debit += amt
                    elif etype == "credit":
                        total_credit += amt
                    else:
                        raise InvalidAIOutput(f"Unbalanced journal entry: invalid entry_type {etype}")
                if total_debit != total_credit:
                    raise InvalidAIOutput(
                        f"Unbalanced journal entry: debit ({total_debit}) != credit ({total_credit})"
                    )

                journal_id = str(uuid.uuid4())
                now = datetime.now(UTC).isoformat()
                for idx, line in enumerate(lines, start=1):
                    self.ledger.append(
                        {
                            "id": str(uuid.uuid4()),
                            "journal_id": journal_id,
                            "line_no": int(line.get("line_no", idx)),
                            "transaction_id": target.get("target_transaction_id"),
                            "entry_date": str(line.get("entry_date", date.today().isoformat())),
                            "account_code": str(line.get("account_code") or "1101"),
                            "account_name": str(line.get("account_name") or "Kas Operasional"),
                            "entry_type": str(line["entry_type"]).lower(),
                            "amount": str(Decimal(str(line["amount"]))),
                            "category": str(line.get("category") or "Uncategorized"),
                            "notes": line.get("notes"),
                            "approved_by": str(reviewer_id),
                            "approved_at": now,
                        }
                    )
            elif target["action_type"] == "clarify_transaction":
                res = resolution or target.get("payload") or {}
                if res.get("save_to_memory") and res.get("keyword") and res.get("assigned_category"):
                    await self.save_episodic_memory_rule(
                        keyword=str(res["keyword"]),
                        assigned_category=str(res["assigned_category"]),
                        created_by=reviewer_id,
                        rule_description=res.get("rule_description"),
                        source_action_id=action_id,
                    )

            target["status"] = "EXECUTED"
            target["reviewed_by"] = str(reviewer_id)
            target["reviewed_at"] = datetime.now(UTC).isoformat()

            self.audit_logs.append(
                {
                    "id": str(uuid.uuid4()),
                    "action_id": str(action_id),
                    "actor_type": "human",
                    "actor_id": str(reviewer_id),
                    "agent_name": None,
                    "event_name": "ACTION_APPROVED",
                    "details": {
                        "action_type": target["action_type"],
                        "journal_id": journal_id,
                        "total_debit": str(total_debit),
                        "total_credit": str(total_credit),
                    },
                    "created_at": datetime.now(UTC).isoformat(),
                }
            )
            return {
                "action_id": str(action_id),
                "action_type": target["action_type"],
                "status": "EXECUTED",
                "journal_id": journal_id,
            }

    async def reject_pending_action(
        self,
        *,
        action_id: uuid.UUID,
        reviewer_id: uuid.UUID,
        reason: str | None = None,
    ) -> dict[str, Any]:
        async with self._approval_lock:
            target = next((a for a in self.pending_actions if str(a["id"]) == str(action_id)), None)
            if target is None:
                raise NotFound(f"Pending action {action_id} not found")
            if target["status"] != "WAITING_APPROVAL":
                raise Conflict(f"Action already processed (current status: {target['status']})")
            target["status"] = "REJECTED"
            target["reviewed_by"] = str(reviewer_id)
            target["review_notes"] = reason
            target["reviewed_at"] = datetime.now(UTC).isoformat()
            self.audit_logs.append(
                {
                    "id": str(uuid.uuid4()),
                    "action_id": str(action_id),
                    "actor_type": "human",
                    "actor_id": str(reviewer_id),
                    "agent_name": None,
                    "event_name": "ACTION_REJECTED",
                    "details": {"action_type": target["action_type"], "reason": reason},
                    "created_at": datetime.now(UTC).isoformat(),
                }
            )
            return {
                "action_id": str(action_id),
                "action_type": target["action_type"],
                "status": "REJECTED",
            }

    async def list_ledger_entries(self) -> list[dict[str, Any]]:
        return list(self.ledger)

    async def list_audit_logs(
        self,
        *,
        actor_type: str | None = None,
        event_name: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        items = list(self.audit_logs)
        if actor_type:
            items = [e for e in items if e.get("actor_type") == actor_type]
        if event_name:
            items = [e for e in items if e.get("event_name") == event_name]
        return list(reversed(items))[:limit]


class PerlicaDBTools:
    """High-level facade used by PERLICA agents with explicit HITL guardrails."""

    def __init__(self, backend: DBBackend) -> None:
        self.backend = backend

    def assert_write_allowed(self, table_name: str) -> None:
        if table_name.strip().lower() in FORBIDDEN_AGENT_WRITE_TABLES:
            raise HITLViolationError(
                f"Direct agent write to '{table_name}' is forbidden by PERLICA HITL policy. "
                "Stage changes in 'pending_actions' with status 'WAITING_APPROVAL' instead."
            )

    async def get_transactions(
        self,
        *,
        upload_batch_id: uuid.UUID | None = None,
        statuses: tuple[str, ...] | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[dict[str, Any]]:
        return await self.backend.fetch_transactions(
            upload_batch_id=upload_batch_id,
            statuses=statuses,
            start_date=start_date,
            end_date=end_date,
        )

    async def get_episodic_memory_rules(self) -> list[dict[str, Any]]:
        return await self.backend.fetch_episodic_memory()

    async def stage_ledger_approval(
        self,
        *,
        lines: list[dict[str, Any]],
        reasoning: str,
        requested_by_agent: str,
        target_transaction_id: uuid.UUID | None = None,
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Validate double-entry balance (SUM(debit) == SUM(credit)) before staging into pending_actions."""
        if len(lines) < 2:
            raise ValueError("Double-entry journal draft requires at least 2 lines")

        total_debit = Decimal("0.00")
        total_credit = Decimal("0.00")
        for line in lines:
            amt = Decimal(str(line["amount"]))
            if amt <= Decimal("0.00"):
                raise ValueError("All journal line amounts must be > 0")
            entry_type = str(line["entry_type"]).lower()
            if entry_type == "debit":
                total_debit += amt
            elif entry_type == "credit":
                total_credit += amt
            else:
                raise ValueError(f"Invalid entry_type: {entry_type}")

        if total_debit != total_credit:
            raise ValueError(
                f"Unbalanced journal draft: debit={total_debit} != credit={total_credit}"
            )

        action = await self.backend.stage_pending_action(
            action_type="approve_ledger",
            payload={
                "lines": _json_safe(lines),
                "total_debit": str(total_debit),
                "total_credit": str(total_credit),
            },
            reasoning=reasoning,
            requested_by_agent=requested_by_agent,
            target_transaction_id=target_transaction_id,
            run_id=run_id,
        )
        await self.backend.record_agent_audit_log(
            agent_name=requested_by_agent,
            event_name="LEDGER_DRAFT_STAGED",
            details={"action_id": action["id"], "total_debit": str(total_debit)},
            action_id=uuid.UUID(str(action["id"])),
        )
        return action

    async def stage_clarification(
        self,
        *,
        raw_row: dict[str, Any],
        missing_fields: list[str],
        reasoning: str,
        requested_by_agent: str = "data_engineer",
        target_transaction_id: uuid.UUID | None = None,
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        action = await self.backend.stage_pending_action(
            action_type="clarify_transaction",
            payload={
                "raw_row": _json_safe(raw_row),
                "missing_fields": missing_fields,
                "suggested_question": (
                    f"Mohon klarifikasi field {', '.join(missing_fields)} untuk transaksi: "
                    f"'{raw_row.get('description') or raw_row.get('raw_amount') or 'Tanpa keterangan'}'."
                ),
            },
            reasoning=reasoning,
            requested_by_agent=requested_by_agent,
            target_transaction_id=target_transaction_id,
            run_id=run_id,
        )
        await self.backend.record_agent_audit_log(
            agent_name=requested_by_agent,
            event_name="CLARIFICATION_STAGED",
            details={"action_id": action["id"], "missing_fields": missing_fields},
            action_id=uuid.UUID(str(action["id"])),
        )
        return action

    async def stage_policy_recommendation(
        self,
        *,
        action_type: str,
        title: str,
        recommendation: str,
        estimated_impact_idr: Decimal,
        metrics_snapshot: dict[str, Any],
        reasoning: str,
        requested_by_agent: str = "business_advisor",
        run_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        if action_type not in {"policy_recommendation", "adjust_budget"}:
            raise ValueError("Policy staging requires 'policy_recommendation' or 'adjust_budget'")

        action = await self.backend.stage_pending_action(
            action_type=action_type,
            payload={
                "title": title,
                "recommendation": recommendation,
                "estimated_impact_idr": str(estimated_impact_idr),
                "metrics_snapshot": _json_safe(metrics_snapshot),
            },
            reasoning=reasoning,
            requested_by_agent=requested_by_agent,
            run_id=run_id,
        )
        await self.backend.record_agent_audit_log(
            agent_name=requested_by_agent,
            event_name="POLICY_RECOMMENDATION_STAGED",
            details={"action_id": action["id"], "title": title},
            action_id=uuid.UUID(str(action["id"])),
        )
        return action

    async def save_confirmed_rule(
        self,
        *,
        keyword: str,
        assigned_category: str,
        created_by: uuid.UUID | None = None,
        default_account_code: str | None = None,
        rule_description: str | None = None,
        source_action_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        rule = await self.backend.save_episodic_memory_rule(
            keyword=keyword,
            assigned_category=assigned_category,
            created_by=created_by,
            default_account_code=default_account_code,
            rule_description=rule_description,
            source_action_id=source_action_id,
        )
        log.info(
            "episodic_memory.rule_saved",
            keyword=keyword,
            assigned_category=assigned_category,
        )
        return rule

    async def delete_confirmed_rule(
        self,
        *,
        rule_id: uuid.UUID,
        actor_id: uuid.UUID,
    ) -> dict[str, Any]:
        deleted = await self.backend.delete_episodic_memory_rule(
            rule_id=rule_id,
            actor_id=actor_id,
        )
        log.info("episodic_memory.rule_deleted", rule_id=str(rule_id))
        return deleted
