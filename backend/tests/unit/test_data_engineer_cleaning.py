"""Unit tests for Phase 3 Data Engineer self-healing pipeline, sample CSV datasets,
episodic memory reuse, zero-hallucination missing-value handling, and 6-month seed validation.
"""

from __future__ import annotations

import csv
from decimal import Decimal

import pytest
from pydantic import SecretStr

from app.agents.graph import PerlicaOrchestrator
from app.agents.llm import PerlicaLLMClient
from app.config import Settings
from app.tools.db_tools import InMemoryDBBackend, PerlicaDBTools
from scripts.seed_demo import (
    SAMPLE_DATA_DIR,
    build_demo_dataset,
    load_sample_csv,
    validate_demo_dataset,
)


def _make_orchestrator(
    *,
    max_retries: int = 3,
    seed_episodic_rules: bool = True,
) -> tuple[PerlicaOrchestrator, InMemoryDBBackend, PerlicaDBTools]:
    settings = Settings(
        app_env="test",
        supabase_jwt_secret=SecretStr("perlica-phase3-cleaning-test-jwt-secret-32c"),
        self_heal_max_retries=max_retries,
    )
    backend = InMemoryDBBackend()
    db_tools = PerlicaDBTools(backend)

    async def deterministic_null_llm(system_prompt: str, user_prompt: str, model: str) -> str:
        # Never guesses categories for truly ambiguous rows during deterministic verification
        return '{"category": null, "transaction_type": null}'

    llm = PerlicaLLMClient(
        settings,
        gemini_caller=deterministic_null_llm,
        groq_caller=deterministic_null_llm,
    )
    orchestrator = PerlicaOrchestrator(settings=settings, db_tools=db_tools, llm=llm)
    if seed_episodic_rules:
        backend.episodic_memory.extend(
            [
                {
                    "id": "rule-1",
                    "keyword": "Toko Sumber Makmur",
                    "assigned_category": "Wholesale Sales",
                    "rule_description": "Weekly wholesale staple settlement",
                },
                {
                    "id": "rule-2",
                    "keyword": "SPBU Karangwangkal",
                    "assigned_category": "Fleet Fuel & Logistics",
                    "rule_description": "Fleet diesel refueling",
                },
            ]
        )
    return orchestrator, backend, db_tools


async def test_messy_field_log_csv_normalization_duplicates_ambiguous_and_retry_cap() -> None:
    rows = load_sample_csv(SAMPLE_DATA_DIR / "01_messy_field_log.csv")
    assert len(rows) == 25

    orchestrator, backend, _ = _make_orchestrator(max_retries=3, seed_episodic_rules=True)
    state = await orchestrator.run(run_type="upload_heal", raw_transactions=rows, max_retries=3)

    # 20 unique clean rows + 2 exact duplicates + 3 genuinely ambiguous rows = 25 rows
    cleaned = state["cleaned_transactions"]
    duplicates = state["duplicate_transactions"]
    ambiguous = state["ambiguous_transactions"]

    assert len(cleaned) == 20
    assert len(duplicates) == 2
    assert len(ambiguous) == 3

    # Self-healing loop must cap strictly at 3 retries when ambiguous rows remain
    assert state["retry_count"] == 3
    retry_events = [e for e in state["trace_events"] if e["event_type"] == "self_heal_retry"]
    assert len(retry_events) == 3

    # Verify mixed IDR and Indonesian date normalization accuracy on specific rows
    by_desc = {tx["description"]: tx for tx in cleaned}
    assert by_desc["Setoran Toko Sumber Rejeki Rute Utara"]["amount"] == "2450000.00"
    assert by_desc["Setoran Toko Sumber Rejeki Rute Utara"]["transaction_date"] == "2026-12-28"
    assert by_desc["Pembelian Solar Armada Box B-9412-KQA"]["amount"] == "350000.00"
    assert by_desc["Penjualan Grosir Sembako Toko Maju Bersama"]["amount"] == "1200000.00"
    assert by_desc["Pelunasan Tagihan Masuk Rute Sokaraja"]["amount"] == "1850000.00"
    assert by_desc["Setoran Grosir Mitra Ritel Ajibarang"]["amount"] == "4200000.00"
    assert by_desc["Beli BBM Solar Truk Engkel R-8821-FA"]["amount"] == "625000.00"
    assert by_desc["Setoran Rutin Toko Sumber Makmur Minggu 4"]["category"] == "Wholesale Sales"
    assert (
        by_desc["Pengisian Solar SPBU Karangwangkal Shift Pagi"]["category"]
        == "Fleet Fuel & Logistics"
    )

    # Verify zero fabricated amounts for missing / 'TBD' amount rows
    ambiguous_by_desc = {item["row"]["description"]: item for item in ambiguous}
    assert "amount" in ambiguous_by_desc["Transfer Pak H. Slamet tanpa nominal"]["missing_fields"]
    assert "amount" in ambiguous_by_desc["Nota bengkel darurat belum lunas"]["missing_fields"]
    assert "category" in ambiguous_by_desc["Titipan amplop gudang timur"]["missing_fields"]

    # Mandatory HITL: zero direct ledger writes; 20 approve_ledger + 3 clarify_transaction actions
    assert backend.ledger == []
    ledger_actions = [a for a in backend.pending_actions if a["action_type"] == "approve_ledger"]
    clarify_actions = [
        a for a in backend.pending_actions if a["action_type"] == "clarify_transaction"
    ]
    assert len(ledger_actions) == 20
    assert len(clarify_actions) == 3
    for action in ledger_actions:
        assert action["status"] == "WAITING_APPROVAL"
        assert Decimal(action["payload"]["total_debit"]) == Decimal(
            action["payload"]["total_credit"]
        )


async def test_episodic_memory_reduces_ambiguous_rows_on_messy_csv() -> None:
    rows = load_sample_csv(SAMPLE_DATA_DIR / "01_messy_field_log.csv")

    # Without episodic memory rules, the 2 category-less rows stay ambiguous (5 ambiguous total)
    orch_no_mem, _, db_tools = _make_orchestrator(max_retries=1, seed_episodic_rules=False)
    state_before = await orch_no_mem.run(
        run_type="upload_heal",
        raw_transactions=rows,
        max_retries=1,
    )
    assert len(state_before["cleaned_transactions"]) == 18
    assert len(state_before["ambiguous_transactions"]) == 5

    # After human saves confirmed rules to episodic_memory, both rows auto-classify cleanly
    await db_tools.save_confirmed_rule(
        keyword="Toko Sumber Makmur",
        assigned_category="Wholesale Sales",
    )
    await db_tools.save_confirmed_rule(
        keyword="SPBU Karangwangkal",
        assigned_category="Fleet Fuel & Logistics",
    )
    state_after = await orch_no_mem.run(
        run_type="upload_heal",
        raw_transactions=rows,
        max_retries=1,
    )
    assert len(state_after["cleaned_transactions"]) == 20
    assert len(state_after["ambiguous_transactions"]) == 3


async def test_clean_control_december_csv_matches_exact_decimal_totals() -> None:
    rows = load_sample_csv(SAMPLE_DATA_DIR / "02_clean_control_december.csv")
    assert len(rows) == 10

    orchestrator, backend, _ = _make_orchestrator(max_retries=3, seed_episodic_rules=False)
    state = await orchestrator.run(run_type="upload_heal", raw_transactions=rows)

    assert state["retry_count"] == 0
    assert len(state["ambiguous_transactions"]) == 0
    assert len(state["duplicate_transactions"]) == 0
    assert len(state["cleaned_transactions"]) == 10

    income_total = sum(
        (
            Decimal(tx["amount"])
            for tx in state["cleaned_transactions"]
            if tx["transaction_type"] == "income"
        ),
        Decimal("0.00"),
    )
    expense_total = sum(
        (
            Decimal(tx["amount"])
            for tx in state["cleaned_transactions"]
            if tx["transaction_type"] == "expense"
        ),
        Decimal("0.00"),
    )
    net_profit = income_total - expense_total

    # Exact verification down to Rp 0.01 (including .50 and .25 fractional cents)
    assert income_total == Decimal("64000001.00")
    assert expense_total == Decimal("50000001.00")
    assert net_profit == Decimal("14000000.00")

    staged_debit_sum = sum(
        (Decimal(a["payload"]["total_debit"]) for a in backend.pending_actions),
        Decimal("0.00"),
    )
    staged_credit_sum = sum(
        (Decimal(a["payload"]["total_credit"]) for a in backend.pending_actions),
        Decimal("0.00"),
    )
    assert staged_debit_sum == Decimal("114000002.00")
    assert staged_credit_sum == Decimal("114000002.00")


async def test_invalid_corrupt_csv_rejected_and_never_fabricates_values() -> None:
    corrupt_path = SAMPLE_DATA_DIR / "03_invalid_corrupt.csv"
    with pytest.raises(ValueError, match="missing required columns"):
        load_sample_csv(corrupt_path)

    # Even if raw dicts from corrupt file bypass header validation, 0 rows may pass as cleaned
    with corrupt_path.open("r", encoding="utf-8", newline="") as handle:
        raw_corrupt_rows = [dict(row) for row in csv.DictReader(handle)]

    orchestrator, _, _ = _make_orchestrator(max_retries=2, seed_episodic_rules=False)
    state = await orchestrator.run(
        run_type="upload_heal",
        raw_transactions=raw_corrupt_rows,
        max_retries=2,
    )
    assert state["cleaned_transactions"] == []
    assert len(state["ambiguous_transactions"]) == len(raw_corrupt_rows)


def test_seed_demo_six_month_dataset_dry_run_invariants_and_idempotency() -> None:
    dataset_first = build_demo_dataset()
    dataset_second = build_demo_dataset()

    summary = validate_demo_dataset(dataset_first)
    assert summary["months"] == 6
    assert summary["upload_batches"] == 6
    assert summary["total_ledger_debit_idr"] == summary["total_ledger_credit_idr"]
    assert Decimal(summary["dec_growth_rate_pct"]) < Decimal("0.00")
    assert Decimal(summary["dec_net_profit_idr"]) < Decimal(summary["nov_net_profit_idr"])

    # Deterministic UUIDv5 guarantees repeated runs target identical primary keys
    first_tx_ids = [tx["id"] for tx in dataset_first.transactions]
    second_tx_ids = [tx["id"] for tx in dataset_second.transactions]
    assert first_tx_ids == second_tx_ids
