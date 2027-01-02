"""Pydantic request and response schemas for PERLICA multi-agent endpoints."""

from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class HealRequest(BaseModel):
    raw_transactions: list[dict[str, Any]] = Field(min_length=1, max_length=2000)
    max_retries: int | None = Field(default=None, ge=0, le=3)


class HealResponse(BaseModel):
    run_id: str
    cleaned_transactions: list[dict[str, Any]]
    ambiguous_transactions: list[dict[str, Any]]
    duplicate_transactions: list[dict[str, Any]]
    pending_actions: list[dict[str, Any]]
    retry_count: int
    model_used: str
    used_fallback: bool
    trace_events: list[dict[str, Any]]


class PlanRequest(BaseModel):
    instruction: str = Field(
        default=(
            "Analisis tren pemasukan dan pengeluaran 6 bulan terakhir, "
            "temukan penyebab perubahan laba, dan siapkan opsi efisiensi."
        ),
        min_length=3,
        max_length=2000,
    )
    transactions: list[dict[str, Any]] | None = None


class PlanResponse(BaseModel):
    run_id: str
    subtasks: list[str]
    analytics: dict[str, Any]
    causal_summary: str
    recommendations: list[dict[str, Any]]
    pending_actions: list[dict[str, Any]]
    model_used: str
    used_fallback: bool
    trace_events: list[dict[str, Any]]


class WhatIfRequest(BaseModel):
    instruction: str = Field(default="Simulasi skenario arus kas", max_length=2000)
    baseline_income: Decimal | None = None
    baseline_expense: Decimal | None = None
    price_change_pct: Decimal = Field(default=Decimal("0"))
    volume_change_pct: Decimal = Field(default=Decimal("0"))
    expense_change_pct: Decimal = Field(default=Decimal("0"))
    custom_code: str | None = Field(default=None, max_length=8000)
    stage_as_pending_action: bool = False
    transactions: list[dict[str, Any]] | None = None


class WhatIfResponse(BaseModel):
    run_id: str
    what_if_result: dict[str, Any]
    pending_actions: list[dict[str, Any]]
    model_used: str
    used_fallback: bool
    trace_events: list[dict[str, Any]]


class EpisodicMemoryRuleRequest(BaseModel):
    keyword: str = Field(min_length=1, max_length=100)
    assigned_category: str = Field(min_length=1, max_length=100)
    default_account_code: str | None = Field(default=None, max_length=20)
    rule_description: str | None = Field(default=None, max_length=500)
    source_action_id: UUID | None = None


class EpisodicMemoryRuleResponse(BaseModel):
    id: str
    keyword: str
    assigned_category: str
    rule_description: str | None = None
    source_action_id: str | None = None
    created_by: str | None = None
    created_at: str | None = None


class TransactionUploadResponse(BaseModel):
    upload_batch_id: str
    source_file: str
    row_count: int
    status: str = "raw"
    transaction_ids: list[str]


class ManualTransactionCreateRequest(BaseModel):
    """Single-row manual transaction payload for field staff daily entry."""

    transaction_date: str | None = Field(default=None, max_length=40)
    transaction_type: str | None = Field(default=None, max_length=20)
    category: str | None = Field(default=None, max_length=100)
    description: str = Field(min_length=1, max_length=1000)
    raw_amount: str | None = Field(default=None, max_length=60)
    amount: Decimal | None = Field(default=None, gt=0)
    source_file: str = Field(default="manual_entry", max_length=255)


class ManualTransactionResponse(BaseModel):
    id: str
    upload_batch_id: str
    source_file: str
    description: str
    raw_amount: str | None = None
    validation_status: str = "raw"


class ApproveActionRequest(BaseModel):
    """Optional clarification resolution; reviewer identity is NEVER accepted from request body."""

    assigned_category: str | None = Field(default=None, max_length=100)
    transaction_type: str | None = Field(default=None, max_length=15)
    keyword: str | None = Field(default=None, max_length=100)
    save_to_memory: bool = False
    rule_description: str | None = Field(default=None, max_length=500)


class RejectActionRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class ActionDecisionResponse(BaseModel):
    action_id: str
    action_type: str
    status: str
    journal_id: str | None = None

