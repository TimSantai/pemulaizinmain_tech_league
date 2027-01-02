"""Data Engineer Agent: autonomous self-healing data treatment (max 3 retries),
episodic memory reuse, duplicate detection, and HITL staging.
"""

from __future__ import annotations

import json
import re
import uuid
from decimal import Decimal
from typing import Any

import structlog

from app.agents.llm import PerlicaLLMClient
from app.agents.state import PerlicaAgentState, TraceBroker
from app.tools.db_tools import PerlicaDBTools
from app.tools.sandbox import parse_currency_idr, parse_transaction_date

log = structlog.get_logger(__name__)

_INCOME_HINTS: tuple[str, ...] = (
    "setoran",
    "penjualan",
    "omzet",
    "pemasukan",
    "transfer masuk",
    "pembayaran masuk",
    "pelunasan",
    "tagihan masuk",
    "pendapatan",
)

_EXPENSE_HINTS: tuple[str, ...] = (
    "pembelian",
    "beli",
    "beban",
    "biaya",
    "solar",
    "bbm",
    "bensin",
    "gaji",
    "listrik",
    "sewa",
    "ongkir",
    "perawatan",
    "servis",
    "operasional",
    "pengeluaran",
)

_DEFAULT_ACCOUNTS: dict[str, tuple[str, str]] = {
    "income": ("4101", "Pendapatan Penjualan"),
    "expense": ("5101", "Beban Operasional"),
}


def _match_episodic_memory(
    description: str,
    rules: list[dict[str, Any]],
) -> dict[str, Any] | None:
    desc_lower = description.lower()
    for rule in rules:
        kw = str(rule.get("keyword") or "").strip().lower()
        if kw and kw in desc_lower:
            return rule
    return None


def _infer_transaction_type(raw_type: Any, description: str, category: str | None) -> str | None:
    if raw_type is not None:
        norm = str(raw_type).strip().lower()
        if norm in {"income", "pemasukan", "masuk", "credit", "kredit"}:
            return "income"
        if norm in {"expense", "pengeluaran", "keluar", "debit"}:
            return "expense"

    haystack = f"{description} {category or ''}".lower()
    if any(hint in haystack for hint in _INCOME_HINTS):
        return "income"
    if any(hint in haystack for hint in _EXPENSE_HINTS):
        return "expense"
    return None


def _build_balanced_journal_lines(tx: dict[str, Any]) -> list[dict[str, Any]]:
    """Draft balanced double-entry journal lines (SUM(debit) == SUM(credit))."""
    amount = str(tx["amount"])
    tx_type = tx["transaction_type"]
    category = tx["category"]
    entry_date = tx["transaction_date"]
    description = tx["description"]

    if tx_type == "income":
        acct_code, acct_name = _DEFAULT_ACCOUNTS["income"]
        return [
            {
                "line_no": 1,
                "entry_date": entry_date,
                "account_code": "1101",
                "account_name": "Kas Operasional",
                "entry_type": "debit",
                "amount": amount,
                "category": category,
                "notes": description,
            },
            {
                "line_no": 2,
                "entry_date": entry_date,
                "account_code": acct_code,
                "account_name": acct_name,
                "entry_type": "credit",
                "amount": amount,
                "category": category,
                "notes": description,
            },
        ]

    acct_code, acct_name = _DEFAULT_ACCOUNTS["expense"]
    return [
        {
            "line_no": 1,
            "entry_date": entry_date,
            "account_code": acct_code,
            "account_name": acct_name,
            "entry_type": "debit",
            "amount": amount,
            "category": category,
            "notes": description,
        },
        {
            "line_no": 2,
            "entry_date": entry_date,
            "account_code": "1101",
            "account_name": "Kas Operasional",
            "entry_type": "credit",
            "amount": amount,
            "category": category,
            "notes": description,
        },
    ]


async def _attempt_llm_category_heal(
    row: dict[str, Any],
    llm: PerlicaLLMClient,
) -> tuple[dict[str, Any], str, bool, str | None]:
    """Use LLM strictly to infer category/transaction_type from description text.

    NEVER invents amounts or dates — numbers remain strictly deterministic Python.
    """
    system_prompt = (
        "You are PERLICA Data Engineer Agent. Given a messy Indonesian MSME transaction row, "
        "return ONLY a JSON object with keys 'category' (string or null) and 'transaction_type' "
        "('income', 'expense', or null). NEVER invent amounts or dates. If unclear, return null."
    )
    user_prompt = json.dumps(
        {
            "description": row.get("description", ""),
            "raw_amount": row.get("raw_amount", row.get("amount")),
            "category": row.get("category"),
            "transaction_type": row.get("transaction_type"),
        },
        ensure_ascii=False,
    )
    res = await llm.generate(system_prompt=system_prompt, user_prompt=user_prompt)
    # Extract JSON object cleanly
    match = re.search(r"\{.*\}", res.content, re.DOTALL)
    healed: dict[str, Any] = {}
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                healed = parsed
        except json.JSONDecodeError:
            log.warning("data_agent.llm_json_parse_failed", model=res.model)
    return healed, res.model, res.used_fallback, res.fallback_reason


def make_data_engineer_node(
    *,
    db_tools: PerlicaDBTools,
    llm: PerlicaLLMClient,
    trace_broker: TraceBroker,
):
    """Create the LangGraph Data Engineer node with bounded self-healing retries (max 3)."""

    async def data_engineer_node(state: PerlicaAgentState) -> dict[str, Any]:
        run_id = state["run_id"]
        retry_count = int(state.get("retry_count", 0))
        max_retries = int(state.get("max_retries", 3))
        raw_rows = list(state.get("raw_transactions") or [])
        rules = list(state.get("episodic_memory_rules") or [])
        if not rules:
            rules = await db_tools.get_episodic_memory_rules()

        trace_broker.emit(
            run_id=run_id,
            agent="data_engineer",
            event_type="step_started",
            summary=f"Menjalankan normalisasi data transaksi (iterasi {retry_count + 1}/{max_retries + 1})",
            metadata={"row_count": len(raw_rows), "retry_count": retry_count},
        )

        cleaned: list[dict[str, Any]] = []
        ambiguous: list[dict[str, Any]] = []
        duplicates: list[dict[str, Any]] = []
        seen_keys: set[tuple[str, str, str]] = set()
        next_raw_rows: list[dict[str, Any]] = []
        model_used = state.get("model_used", llm.primary_model)
        used_fallback = bool(state.get("used_fallback", False))

        for idx, original in enumerate(raw_rows):
            row = dict(original)
            description = str(row.get("description") or "").strip()
            raw_amount = row.get("raw_amount") if row.get("raw_amount") is not None else row.get("amount")
            parsed_amount = parse_currency_idr(raw_amount)
            parsed_date = parse_transaction_date(row.get("transaction_date"))

            # 1. Apply Episodic Memory before guessing or asking
            category = str(row.get("category") or "").strip() or None
            matched_rule = _match_episodic_memory(description, rules) if not category else None
            if matched_rule is not None:
                category = str(matched_rule["assigned_category"]).strip()
                row["category"] = category
                row["cleaning_notes"] = (
                    f"Kategori otomatis dari Episodic Memory (kata kunci: '{matched_rule['keyword']}')."
                )

            tx_type = _infer_transaction_type(row.get("transaction_type"), description, category)

            # 2. Check missing fields
            missing: list[str] = []
            if parsed_date is None:
                missing.append("transaction_date")
            if parsed_amount is None or parsed_amount <= Decimal("0.00"):
                missing.append("amount")
            if tx_type is None:
                missing.append("transaction_type")
            if not category:
                missing.append("category")

            # 3. If only category/type is missing and retries remain, try LLM self-healing
            only_meta_missing = set(missing).issubset({"category", "transaction_type"})
            if missing and retry_count < max_retries and only_meta_missing:
                try:
                    healed, m_used, fb, fb_reason = await _attempt_llm_category_heal(row, llm)
                    model_used = m_used
                    if fb:
                        used_fallback = True
                        trace_broker.emit(
                            run_id=run_id,
                            agent="data_engineer",
                            event_type="fallback_triggered",
                            summary=f"Fallback LLM aktif ke {m_used} saat klarifikasi kategori",
                            metadata={"model": m_used, "reason": fb_reason or "primary_failed"},
                        )
                    if not category and healed.get("category"):
                        row["category"] = str(healed["category"]).strip()
                    if tx_type is None and healed.get("transaction_type") in {"income", "expense"}:
                        row["transaction_type"] = healed["transaction_type"]
                except Exception as exc:
                    log.warning("data_agent.self_heal_llm_failed", row_index=idx, error=str(exc))

                next_raw_rows.append(row)
                ambiguous.append({"row": row, "missing_fields": missing})
                continue

            if missing:
                next_raw_rows.append(row)
                ambiguous.append({"row": row, "missing_fields": missing})
                continue

            # 4. Validated row — check duplicate
            assert parsed_date is not None and parsed_amount is not None and tx_type is not None
            dedup_key = (parsed_date.isoformat(), str(parsed_amount), description.lower())
            persisted_id: str | None = None
            if row.get("id"):
                try:
                    persisted_id = str(uuid.UUID(str(row["id"])))
                except ValueError:
                    persisted_id = None
            normalized_tx = {
                "id": persisted_id or str(uuid.uuid4()),
                "_persisted_id": persisted_id,
                "upload_batch_id": row.get("upload_batch_id"),
                "transaction_date": parsed_date.isoformat(),
                "transaction_type": tx_type,
                "category": category,
                "description": description,
                "raw_amount": str(raw_amount),
                "amount": str(parsed_amount),
                "currency": "IDR",
                "validation_status": "cleaned",
                "cleaning_notes": row.get("cleaning_notes") or "Normalized deterministically.",
            }
            if dedup_key in seen_keys:
                normalized_tx["validation_status"] = "duplicate"
                duplicates.append(normalized_tx)
            else:
                seen_keys.add(dedup_key)
                cleaned.append(normalized_tx)
            next_raw_rows.append(row)

        # Decide whether to trigger another self-healing retry (strictly capped at max_retries)
        if ambiguous and retry_count < max_retries:
            new_retry = retry_count + 1
            trace_broker.emit(
                run_id=run_id,
                agent="data_engineer",
                event_type="self_heal_retry",
                summary=(
                    f"Ditemukan {len(ambiguous)} baris belum valid; "
                    f"memicu self-healing retry {new_retry}/{max_retries}"
                ),
                metadata={"retry": new_retry, "max_retries": max_retries, "ambiguous_count": len(ambiguous)},
            )
            return {
                "raw_transactions": next_raw_rows,
                "cleaned_transactions": cleaned,
                "ambiguous_transactions": ambiguous,
                "duplicate_transactions": duplicates,
                "retry_count": new_retry,
                "needs_retry": True,
                "model_used": model_used,
                "used_fallback": used_fallback,
                "trace_events": [e.model_dump() for e in trace_broker.get_events(run_id)],
            }

        # Terminal pass: persist healed status for existing transactions & stage HITL actions
        persisted_updates: list[dict[str, Any]] = []
        detected_batch_id: uuid.UUID | None = None

        for tx in cleaned:
            p_id = tx.pop("_persisted_id", None)
            batch_raw = tx.pop("upload_batch_id", None)
            if detected_batch_id is None and batch_raw:
                try:
                    detected_batch_id = uuid.UUID(str(batch_raw))
                except ValueError:
                    detected_batch_id = None
            if p_id is not None:
                persisted_updates.append(
                    {
                        "id": p_id,
                        "transaction_date": tx["transaction_date"],
                        "transaction_type": tx["transaction_type"],
                        "category": tx["category"],
                        "description": tx["description"],
                        "amount": tx["amount"],
                        "validation_status": "cleaned",
                        "cleaning_notes": tx.get("cleaning_notes"),
                    }
                )
            tx["_target_tx_uuid"] = uuid.UUID(p_id) if p_id is not None else None

        for dup in duplicates:
            p_id = dup.pop("_persisted_id", None)
            dup.pop("upload_batch_id", None)
            if p_id is not None:
                persisted_updates.append(
                    {
                        "id": p_id,
                        "validation_status": "duplicate",
                        "cleaning_notes": "Flagged as duplicate during self-healing.",
                    }
                )

        for item in ambiguous:
            row_data = item["row"]
            missing_fields = item["missing_fields"]
            if row_data.get("id"):
                try:
                    amb_uuid = uuid.UUID(str(row_data["id"]))
                    persisted_updates.append(
                        {
                            "id": str(amb_uuid),
                            "validation_status": "ambiguous",
                            "cleaning_notes": (
                                f"Held as ambiguous after {retry_count} retries "
                                f"(missing: {', '.join(missing_fields)})."
                            ),
                        }
                    )
                except ValueError:
                    pass
            if detected_batch_id is None and row_data.get("upload_batch_id"):
                try:
                    detected_batch_id = uuid.UUID(str(row_data["upload_batch_id"]))
                except ValueError:
                    detected_batch_id = None

        if persisted_updates or detected_batch_id is not None:
            await db_tools.backend.update_healed_transactions(
                updates=persisted_updates,
                upload_batch_id=detected_batch_id,
                cleaned_count=len(cleaned),
                ambiguous_count=len(ambiguous),
                duplicate_count=len(duplicates),
                retry_count=retry_count,
            )

        # Stage HITL pending actions (NEVER write to ledger directly)
        staged_actions = list(state.get("pending_actions") or [])
        run_uuid = uuid.UUID(run_id)

        for item in ambiguous:
            row_data = item["row"]
            missing_fields = item["missing_fields"]
            target_id = None
            if row_data.get("id"):
                try:
                    target_id = uuid.UUID(str(row_data["id"]))
                except ValueError:
                    target_id = None

            action = await db_tools.stage_clarification(
                raw_row=row_data,
                missing_fields=missing_fields,
                reasoning=(
                    f"Transaction row remains ambiguous after {retry_count} self-healing retries "
                    f"(missing fields: {', '.join(missing_fields)}). Awaiting human clarification."
                ),
                requested_by_agent="data_engineer",
                target_transaction_id=target_id,
                run_id=run_uuid,
            )
            staged_actions.append(action)
            trace_broker.emit(
                run_id=run_id,
                agent="data_engineer",
                event_type="pending_action_created",
                summary=f"Staged ambiguous transaction to Approval Inbox (action_id={action['id']})",
                metadata={"action_id": str(action["id"]), "action_type": "clarify_transaction"},
            )

        for tx in cleaned:
            lines = _build_balanced_journal_lines(tx)
            target_id = tx.pop("_target_tx_uuid", None)
            action = await db_tools.stage_ledger_approval(
                lines=lines,
                reasoning=(
                    f"Balanced double-entry draft (Debit = Credit = IDR {tx['amount']}) for "
                    f"'{tx['description']}' ({tx['category']}). Awaiting owner/ops_manager approval."
                ),
                requested_by_agent="data_engineer",
                target_transaction_id=target_id,
                run_id=run_uuid,
            )
            staged_actions.append(action)
            trace_broker.emit(
                run_id=run_id,
                agent="data_engineer",
                event_type="pending_action_created",
                summary=f"Staged balanced ledger draft to Approval Inbox (action_id={action['id']})",
                metadata={"action_id": str(action["id"]), "action_type": "approve_ledger"},
            )

        # Verify cleaned + duplicate totals against parseable source row totals (plan.md Section 3)
        source_total = Decimal("0.00")
        for orig in raw_rows:
            raw_val = orig.get("raw_amount") if orig.get("raw_amount") is not None else orig.get("amount")
            parsed_val = parse_currency_idr(raw_val)
            if parsed_val is not None and parsed_val > Decimal("0.00"):
                source_total += parsed_val
        cleaned_and_dup_total = sum(
            (Decimal(str(tx["amount"])) for tx in [*cleaned, *duplicates]),
            Decimal("0.00"),
        )
        ambiguous_parseable_total = Decimal("0.00")
        for item in ambiguous:
            row_val = item["row"].get("raw_amount")
            if row_val is None:
                row_val = item["row"].get("amount")
            parsed_amb = parse_currency_idr(row_val)
            if parsed_amb is not None and parsed_amb > Decimal("0.00"):
                ambiguous_parseable_total += parsed_amb
        totals_reconciled = (cleaned_and_dup_total + ambiguous_parseable_total) == source_total

        trace_broker.emit(
            run_id=run_id,
            agent="data_engineer",
            event_type="tool_result",
            summary=(
                f"Self-healing selesai: {len(cleaned)} bersih, {len(ambiguous)} ambigu, "
                f"{len(duplicates)} duplikat."
            ),
            metadata={
                "cleaned": len(cleaned),
                "ambiguous": len(ambiguous),
                "duplicates": len(duplicates),
                "retries_used": retry_count,
                "source_total_idr": str(source_total),
                "cleaned_total_idr": str(cleaned_and_dup_total),
                "totals_reconciled": totals_reconciled,
            },
        )

        return {
            "raw_transactions": next_raw_rows,
            "cleaned_transactions": cleaned,
            "ambiguous_transactions": ambiguous,
            "duplicate_transactions": duplicates,
            "retry_count": retry_count,
            "needs_retry": False,
            "pending_actions": staged_actions,
            "model_used": model_used,
            "used_fallback": used_fallback,
            "trace_events": [e.model_dump() for e in trace_broker.get_events(run_id)],
        }

    return data_engineer_node
