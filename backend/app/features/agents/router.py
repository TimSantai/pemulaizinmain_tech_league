"""FastAPI routes for PERLICA multi-agent workflows and SSE Glass-Box reasoning trace."""

from __future__ import annotations

import csv
import io
import json
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

import openpyxl
import structlog
from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse

from app.agents.graph import PerlicaOrchestrator
from app.agents.llm import PerlicaLLMClient, PostgresAIProviderRepository
from app.agents.state import TraceBroker
from app.config import Database, Settings
from app.errors import BadRequest, NotFound, PolicyDenied, Unauthorized
from app.features.agents.schemas import (
    ActionDecisionResponse,
    ApproveActionRequest,
    EpisodicMemoryRuleRequest,
    EpisodicMemoryRuleResponse,
    HealRequest,
    HealResponse,
    ManualTransactionCreateRequest,
    ManualTransactionResponse,
    PlanRequest,
    PlanResponse,
    RejectActionRequest,
    TransactionUploadResponse,
    WhatIfRequest,
    WhatIfResponse,
)
from app.features.auth.jwt import CurrentUser, Principal, TokenVerifier, bearer_scheme
from app.schemas import ApiResponse
from app.tools.db_tools import InMemoryDBBackend, PerlicaDBTools, PostgresDBBackend

log = structlog.get_logger(__name__)

router = APIRouter(prefix="/api/v1", tags=["agents"])

UPLOAD_ALLOWED_ROLES: frozenset[str] = frozenset(
    {"owner", "ops_manager", "finance_staff", "field_staff"}
)
ANALYSIS_ALLOWED_ROLES: frozenset[str] = frozenset({"owner", "ops_manager", "finance_staff"})
APPROVAL_ALLOWED_ROLES: frozenset[str] = frozenset({"owner", "ops_manager"})


def _check_role(user: Principal, allowed: frozenset[str]) -> None:
    """Enforce RBAC matrix from plan.md Section 3."""
    app_role = user.claims.get("app_role") or user.claims.get("user_role")
    if app_role is not None and str(app_role) not in allowed:
        raise PolicyDenied(f"Role '{app_role}' is not permitted to perform this action")


def _parse_uploaded_rows(filename: str, content: bytes) -> list[dict[str, Any]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise BadRequest("CSV file must be valid UTF-8") from exc
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise BadRequest("CSV file has no header row")
        return [
            {str(k): v for k, v in row.items() if k is not None}
            for row in reader
            if any(str(v or "").strip() for v in row.values())
        ]
    if lower.endswith(".xlsx"):
        try:
            wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
            ws = wb.active
            if ws is None:
                raise BadRequest("Excel workbook has no active sheet")
            rows_iter = ws.iter_rows(values_only=True)
            headers = [str(h).strip() if h is not None else "" for h in next(rows_iter, ())]
            if not any(headers):
                raise BadRequest("Excel sheet has no header row")
            parsed: list[dict[str, Any]] = []
            for values in rows_iter:
                if not any(v is not None and str(v).strip() for v in values):
                    continue
                parsed.append(
                    {
                        headers[i]: values[i] if i < len(values) else None
                        for i in range(len(headers))
                        if headers[i]
                    }
                )
            wb.close()
            return parsed
        except BadRequest:
            raise
        except Exception as exc:
            raise BadRequest(f"Could not parse XLSX file: {exc}") from exc
    raise BadRequest("Only .csv and .xlsx files are supported")


def get_orchestrator(request: Request) -> PerlicaOrchestrator:
    """Resolve PerlicaOrchestrator from app state (using Postgres pool if connected, else in-memory)."""
    existing: PerlicaOrchestrator | None = getattr(request.app.state, "orchestrator", None)
    if existing is not None:
        return existing

    settings: Settings = request.app.state.settings
    db: Database | None = getattr(request.app.state, "db", None)
    trace_broker: TraceBroker = request.app.state.trace_broker

    if db is not None and db.pool is not None:
        db_tools = PerlicaDBTools(PostgresDBBackend(db.pool))
        llm_client = PerlicaLLMClient(settings, provider_repo=PostgresAIProviderRepository(db))
    else:
        log.warning("agents.using_in_memory_db_backend", reason="database_pool_not_connected")
        db_tools = PerlicaDBTools(InMemoryDBBackend())
        llm_client = PerlicaLLMClient(settings)

    orchestrator = PerlicaOrchestrator(
        settings=settings,
        db_tools=db_tools,
        llm=llm_client,
        trace_broker=trace_broker,
    )
    request.app.state.orchestrator = orchestrator
    return orchestrator


OrchestratorDep = Annotated[PerlicaOrchestrator, Depends(get_orchestrator)]


def _meta(request: Request) -> dict[str, str]:
    rid = getattr(request.state, "request_id", None)
    return {"request_id": rid} if rid else {}


@router.post("/transactions/upload", response_model=ApiResponse[TransactionUploadResponse])
async def upload_transactions(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    file: Annotated[UploadFile, File(...)],
) -> ApiResponse[TransactionUploadResponse]:
    """Upload CSV/XLSX and store each row unchanged in `raw_data` with status `raw`."""
    _check_role(user, UPLOAD_ALLOWED_ROLES)
    settings: Settings = request.app.state.settings
    filename = file.filename or "upload.csv"
    max_bytes = settings.max_upload_mb * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise BadRequest(f"Uploaded file exceeds maximum allowed size of {settings.max_upload_mb} MB")
    if not content:
        raise BadRequest("Uploaded file is empty")

    rows = _parse_uploaded_rows(filename, content)
    if not rows:
        raise BadRequest("Uploaded file contains no data rows")
    if len(rows) > settings.max_upload_rows:
        raise BadRequest(f"Uploaded file exceeds maximum allowed limit of {settings.max_upload_rows} rows")

    batch_id = uuid.uuid4()
    stored = await orchestrator.db_tools.backend.insert_raw_transactions(
        uploaded_by=user.user_id,
        upload_batch_id=batch_id,
        source_file=filename,
        rows=rows,
    )
    return ApiResponse(
        success=True,
        data=TransactionUploadResponse(
            upload_batch_id=str(batch_id),
            source_file=filename,
            row_count=len(stored),
            status="raw",
            transaction_ids=[str(r["id"]) for r in stored],
        ),
        meta=_meta(request),
    )


@router.get("/agent/actions", response_model=ApiResponse[list[dict[str, Any]]])
async def list_pending_actions(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    status: Annotated[str | None, Query()] = None,
    action_type: Annotated[str | None, Query()] = None,
) -> ApiResponse[list[dict[str, Any]]]:
    """List pending HITL actions (owner, ops_manager, finance_staff)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    items = await orchestrator.db_tools.backend.list_pending_actions(
        status=status, action_type=action_type
    )
    return ApiResponse(success=True, data=items, meta=_meta(request))


@router.post("/agent/approve/{action_id}", response_model=ApiResponse[ActionDecisionResponse])
async def approve_action(
    action_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    body: ApproveActionRequest | None = None,
) -> ApiResponse[ActionDecisionResponse]:
    """Atomically approve a pending action; reviewer identity comes strictly from verified JWT."""
    _check_role(user, APPROVAL_ALLOWED_ROLES)
    resolution = body.model_dump(exclude_none=True) if body is not None else None
    result = await orchestrator.db_tools.backend.approve_pending_action(
        action_id=action_id,
        reviewer_id=user.user_id,
        resolution=resolution,
    )
    return ApiResponse(
        success=True,
        data=ActionDecisionResponse(
            action_id=str(result["action_id"]),
            action_type=str(result["action_type"]),
            status=str(result["status"]),
            journal_id=str(result["journal_id"]) if result.get("journal_id") else None,
        ),
        meta=_meta(request),
    )


@router.post("/agent/reject/{action_id}", response_model=ApiResponse[ActionDecisionResponse])
async def reject_action(
    action_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    body: RejectActionRequest | None = None,
) -> ApiResponse[ActionDecisionResponse]:
    """Atomically reject a pending action; reviewer identity comes strictly from verified JWT."""
    _check_role(user, APPROVAL_ALLOWED_ROLES)
    result = await orchestrator.db_tools.backend.reject_pending_action(
        action_id=action_id,
        reviewer_id=user.user_id,
        reason=body.reason if body is not None else None,
    )
    return ApiResponse(
        success=True,
        data=ActionDecisionResponse(
            action_id=str(result["action_id"]),
            action_type=str(result["action_type"]),
            status=str(result["status"]),
            journal_id=None,
        ),
        meta=_meta(request),
    )


@router.post(
    "/transactions",
    response_model=ApiResponse[ManualTransactionResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_manual_transaction(
    body: ManualTransactionCreateRequest,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[ManualTransactionResponse]:
    """Create a single manual field transaction row stored as raw_data with status 'raw'."""
    _check_role(user, UPLOAD_ALLOWED_ROLES)
    raw_amount = body.raw_amount if body.raw_amount is not None else (
        str(body.amount) if body.amount is not None else None
    )
    raw_row: dict[str, Any] = {
        "transaction_date": body.transaction_date,
        "transaction_type": body.transaction_type,
        "category": body.category,
        "description": body.description.strip(),
        "raw_amount": raw_amount,
    }
    batch_id = uuid.uuid4()
    stored = await orchestrator.db_tools.backend.insert_raw_transactions(
        uploaded_by=user.user_id,
        upload_batch_id=batch_id,
        source_file=body.source_file.strip() or "manual_entry",
        rows=[raw_row],
    )
    created = stored[0]
    return ApiResponse(
        success=True,
        data=ManualTransactionResponse(
            id=str(created["id"]),
            upload_batch_id=str(batch_id),
            source_file=str(created.get("source_file") or body.source_file),
            description=body.description.strip(),
            raw_amount=raw_amount,
            validation_status=str(created.get("validation_status") or "raw"),
        ),
        meta=_meta(request),
    )


@router.get("/transactions", response_model=ApiResponse[list[dict[str, Any]]])
async def list_transactions(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    status: Annotated[str | None, Query()] = None,
) -> ApiResponse[list[dict[str, Any]]]:
    """List transactions (field_staff sees own uploads only; owner/ops_manager/finance_staff see all)."""
    _check_role(user, UPLOAD_ALLOWED_ROLES)
    statuses = (status,) if status else None
    rows = await orchestrator.db_tools.backend.fetch_transactions(statuses=statuses)
    app_role = str(user.claims.get("app_role") or user.claims.get("user_role") or "")
    if app_role == "field_staff":
        rows = [r for r in rows if str(r.get("uploaded_by")) == str(user.user_id)]
    return ApiResponse(success=True, data=rows, meta=_meta(request))


@router.get("/episodic-memory", response_model=ApiResponse[list[dict[str, Any]]])
async def list_episodic_memory(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[list[dict[str, Any]]]:
    """List learned episodic memory keyword -> category rules (owner, ops_manager, finance_staff)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    rules = await orchestrator.db_tools.backend.fetch_episodic_memory()
    return ApiResponse(success=True, data=rules, meta=_meta(request))


@router.get("/audit-logs", response_model=ApiResponse[list[dict[str, Any]]])
async def list_audit_logs(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    actor_type: Annotated[str | None, Query()] = None,
    event_name: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> ApiResponse[list[dict[str, Any]]]:
    """List chronological immutable audit logs (owner, ops_manager, finance_staff)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    logs = await orchestrator.db_tools.backend.list_audit_logs(
        actor_type=actor_type,
        event_name=event_name,
        limit=limit,
    )
    return ApiResponse(success=True, data=logs, meta=_meta(request))


@router.get("/ledger", response_model=ApiResponse[list[dict[str, Any]]])
async def get_ledger(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[list[dict[str, Any]]]:
    """View posted double-entry ledger entries (owner, ops_manager, finance_staff; denies field_staff)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    entries = await orchestrator.db_tools.backend.list_ledger_entries()
    return ApiResponse(success=True, data=entries, meta=_meta(request))


@router.get("/cashflow-insights", response_model=ApiResponse[list[dict[str, Any]]])
async def get_cashflow_insights(
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
    limit: Annotated[int, Query(ge=1, le=24)] = 6,
) -> ApiResponse[list[dict[str, Any]]]:
    """View periodic cashflow insights (owner, ops_manager, finance_staff; denies field_staff)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    insights = await orchestrator.db_tools.backend.fetch_cashflow_insights(limit=limit)
    return ApiResponse(success=True, data=insights, meta=_meta(request))


@router.post("/agent/heal", response_model=ApiResponse[HealResponse])
async def run_self_healing(
    body: HealRequest,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[HealResponse]:
    """Run Data Engineer self-healing workflow on raw transactions (all authenticated roles)."""
    final_state = await orchestrator.run(
        run_type="upload_heal",
        raw_transactions=body.raw_transactions,
        max_retries=body.max_retries,
    )
    return ApiResponse(
        success=True,
        data=HealResponse(
            run_id=final_state["run_id"],
            cleaned_transactions=final_state.get("cleaned_transactions", []),
            ambiguous_transactions=final_state.get("ambiguous_transactions", []),
            duplicate_transactions=final_state.get("duplicate_transactions", []),
            pending_actions=final_state.get("pending_actions", []),
            retry_count=int(final_state.get("retry_count", 0)),
            model_used=final_state.get("model_used", orchestrator.llm.primary_model),
            used_fallback=bool(final_state.get("used_fallback", False)),
            trace_events=final_state.get("trace_events", []),
        ),
        meta=_meta(request),
    )


@router.post("/agent/plan", response_model=ApiResponse[PlanResponse])
async def run_diagnostic_plan(
    body: PlanRequest,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[PlanResponse]:
    """Run multi-agent diagnostic plan (Business Advisor -> Economist -> Business Advisor HITL)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    final_state = await orchestrator.run(
        run_type="diagnostic_plan",
        instruction=body.instruction,
        historical_transactions=body.transactions or [],
    )
    return ApiResponse(
        success=True,
        data=PlanResponse(
            run_id=final_state["run_id"],
            subtasks=final_state.get("subtasks", []),
            analytics=final_state.get("analytics", {}),
            causal_summary=final_state.get("causal_summary", ""),
            recommendations=final_state.get("recommendations", []),
            pending_actions=final_state.get("pending_actions", []),
            model_used=final_state.get("model_used", orchestrator.llm.primary_model),
            used_fallback=bool(final_state.get("used_fallback", False)),
            trace_events=final_state.get("trace_events", []),
        ),
        meta=_meta(request),
    )


@router.post("/agent/what-if", response_model=ApiResponse[WhatIfResponse])
async def run_what_if(
    body: WhatIfRequest,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[WhatIfResponse]:
    """Run What-If simulation in the AST-validated restricted Python sandbox (5s timeout)."""
    _check_role(user, ANALYSIS_ALLOWED_ROLES)
    final_state = await orchestrator.run(
        run_type="what_if",
        instruction=body.instruction,
        historical_transactions=body.transactions or [],
        what_if_params={
            "baseline_income": body.baseline_income,
            "baseline_expense": body.baseline_expense,
            "price_change_pct": body.price_change_pct,
            "volume_change_pct": body.volume_change_pct,
            "expense_change_pct": body.expense_change_pct,
            "custom_code": body.custom_code,
            "stage_as_pending_action": body.stage_as_pending_action,
        },
    )
    if final_state.get("error"):
        raise BadRequest(str(final_state["error"]))

    return ApiResponse(
        success=True,
        data=WhatIfResponse(
            run_id=final_state["run_id"],
            what_if_result=final_state.get("what_if_result", {}),
            pending_actions=final_state.get("pending_actions", []),
            model_used=final_state.get("model_used", orchestrator.llm.primary_model),
            used_fallback=bool(final_state.get("used_fallback", False)),
            trace_events=final_state.get("trace_events", []),
        ),
        meta=_meta(request),
    )


@router.post("/episodic-memory/rules", response_model=ApiResponse[EpisodicMemoryRuleResponse])
async def save_episodic_memory_rule(
    body: EpisodicMemoryRuleRequest,
    request: Request,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> ApiResponse[EpisodicMemoryRuleResponse]:
    """Save a confirmed user category rule into `episodic_memory` (owner/ops_manager)."""
    _check_role(user, APPROVAL_ALLOWED_ROLES)
    rule = await orchestrator.db_tools.save_confirmed_rule(
        keyword=body.keyword,
        assigned_category=body.assigned_category,
        created_by=user.user_id,
        default_account_code=body.default_account_code,
        rule_description=body.rule_description,
        source_action_id=body.source_action_id,
    )
    return ApiResponse(
        success=True,
        data=EpisodicMemoryRuleResponse(
            id=str(rule["id"]),
            keyword=str(rule["keyword"]),
            assigned_category=str(rule["assigned_category"]),
            rule_description=rule.get("rule_description"),
            source_action_id=str(rule["source_action_id"]) if rule.get("source_action_id") else None,
            created_by=str(rule["created_by"]) if rule.get("created_by") else None,
            created_at=str(rule["created_at"]) if rule.get("created_at") else None,
        ),
        meta=_meta(request),
    )


@router.delete(
    "/episodic-memory/rules/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_episodic_memory_rule(
    rule_id: uuid.UUID,
    user: CurrentUser,
    orchestrator: OrchestratorDep,
) -> Response:
    """Delete an episodic memory keyword rule (owner/ops_manager) and record audit_logs."""
    _check_role(user, APPROVAL_ALLOWED_ROLES)
    await orchestrator.db_tools.delete_confirmed_rule(
        rule_id=rule_id,
        actor_id=user.user_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/agent/runs/{run_id}/stream")
async def stream_agent_trace(
    run_id: str,
    request: Request,
    token: Annotated[str | None, Query()] = None,
) -> StreamingResponse:
    """Server-Sent Events (SSE) endpoint streaming Glass-Box reasoning trace events.

    Accepts either `Authorization: Bearer <jwt>` or `?token=<jwt>` for browser EventSource.
    Never leaks API keys, DB credentials, or raw system prompts.
    """
    creds = await bearer_scheme(request)
    raw_token = creds.credentials if creds and creds.scheme.lower() == "bearer" else token
    if not raw_token:
        raise Unauthorized("Authorization: Bearer <token> header or token query parameter is required")
    verifier: TokenVerifier = request.app.state.verifier
    verifier.verify(raw_token)

    trace_broker: TraceBroker = request.app.state.trace_broker
    if not trace_broker.has_run(run_id):
        raise NotFound(f"Agent run '{run_id}' not found")

    async def event_generator() -> AsyncIterator[str]:
        async for event in trace_broker.subscribe(run_id):
            payload = json.dumps(event.model_dump(), ensure_ascii=False)
            yield f"id: {event.seq}\nevent: {event.event_type}\ndata: {payload}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
