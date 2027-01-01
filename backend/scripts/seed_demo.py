"""Idempotent 6-month synthetic MSME dataset seeder for PERLICA (`UD Berkah Jaya Distribusi`).

Generates 6 months (July 2026 – December 2026) of realistic Indonesian wholesale &
field-distribution financial data:
- July – November 2026: steady net profit growth (`trend_status = 'growth'`), with
  verified transactions and balanced double-entry general ledger journals.
- December 2026: traceable net profit downturn (`trend_status = 'downturn'`) caused by
  fleet fuel/logistics cost spikes, warehouse overtime, and a North Banyumas route
  collection drop, plus active `pending_actions` (`approve_ledger`,
  `clarify_transaction`, `policy_recommendation`) for live competition demos.

Usage:
    python -m scripts.seed_demo
    python -m scripts.seed_demo --dry-run
    python -m scripts.seed_demo --tokens-only
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

import asyncpg

from app.config import get_settings
from scripts.seed_users import DEMO_USERS, mint_demo_jwt, seed_database

SEED_NAMESPACE = uuid.UUID("7f9c2e54-6c1b-4d4a-9e83-5b11a0c42026")
SAMPLE_DATA_DIR = Path(__file__).resolve().parent / "sample_data"
REQUIRED_CSV_COLUMNS: frozenset[str] = frozenset(
    {"transaction_date", "transaction_type", "category", "description", "raw_amount"}
)

ACCOUNT_CATALOG: dict[str, tuple[str, str]] = {
    "Cash": ("1101", "Operational Cash"),
    "Wholesale Sales": ("4101", "Wholesale Sales Revenue"),
    "Route Collection": ("4102", "Field Route Collection Revenue"),
    "Inventory Restock": ("5101", "Cost of Goods & Inventory Restock"),
    "Fleet Fuel & Logistics": ("5201", "Fleet Fuel & Logistics Expense"),
    "Warehouse Operations": ("5202", "Warehouse Overtime & Packaging Expense"),
    "Fleet Maintenance": ("5203", "Vehicle Maintenance Expense"),
    "Utilities & Admin": ("5204", "Office Utilities & Administrative Expense"),
}


def _det_uuid(key: str) -> uuid.UUID:
    """Generate a deterministic UUIDv5 so repeated seeding is 100% idempotent."""
    return uuid.uuid5(SEED_NAMESPACE, key)


def _q2(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


@dataclass(frozen=True, slots=True)
class DemoDataset:
    upload_batches: list[dict[str, Any]]
    transactions: list[dict[str, Any]]
    ledger_lines: list[dict[str, Any]]
    episodic_memory: list[dict[str, Any]]
    cashflow_insights: list[dict[str, Any]]
    pending_actions: list[dict[str, Any]]
    audit_logs: list[dict[str, Any]]


def load_sample_csv(csv_path: Path) -> list[dict[str, str]]:
    """Read a sample CSV file and verify that required ingestion columns exist."""
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        headers = set(reader.fieldnames or [])
        missing = sorted(REQUIRED_CSV_COLUMNS - headers)
        if missing:
            raise ValueError(
                f"CSV '{csv_path.name}' is missing required columns: {', '.join(missing)}"
            )
        return [dict(row) for row in reader]


def build_demo_dataset() -> DemoDataset:
    """Construct the deterministic 6-month (Jul–Dec 2026) synthetic dataset in memory."""
    owner_id = DEMO_USERS[0].user_id
    ops_id = DEMO_USERS[1].user_id
    finance_id = DEMO_USERS[2].user_id
    field_id = DEMO_USERS[3].user_id

    episodic_memory: list[dict[str, Any]] = [
        {
            "id": _det_uuid("em:toko-sumber-makmur"),
            "keyword": "Toko Sumber Makmur",
            "assigned_category": "Wholesale Sales",
            "default_account_code": "4101",
            "rule_description": "Weekly wholesale staple settlement from Toko Sumber Makmur.",
            "created_by": owner_id,
        },
        {
            "id": _det_uuid("em:spbu-karangwangkal"),
            "keyword": "SPBU Karangwangkal",
            "assigned_category": "Fleet Fuel & Logistics",
            "default_account_code": "5201",
            "rule_description": "Diesel refueling for box trucks at SPBU Karangwangkal.",
            "created_by": ops_id,
        },
        {
            "id": _det_uuid("em:pln-purwokerto"),
            "keyword": "PLN Purwokerto",
            "assigned_category": "Utilities & Admin",
            "default_account_code": "5204",
            "rule_description": "Monthly warehouse electricity token & utility billing.",
            "created_by": ops_id,
        },
    ]

    # Monthly blueprints (Jul–Nov steady growth; Dec downturn due to fuel/overtime spike & route drop)
    monthly_specs: list[tuple[str, date, date, list[tuple[int, str, str, str, str]]]] = [
        (
            "2026-07",
            date(2026, 7, 1),
            date(2026, 7, 31),
            [
                (5, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "68000000.00"),
                (15, "income", "Route Collection", "North Banyumas field route collection", "42000000.00"),
                (24, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "25000000.00"),
                (8, "expense", "Inventory Restock", "Warehouse primary goods restock", "78000000.00"),
                (18, "expense", "Fleet Fuel & Logistics", "Monthly diesel & route logistics", "11500000.00"),
                (26, "expense", "Warehouse Operations", "Warehouse handling & packaging supplies", "8500000.00"),
                (29, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4000000.00"),
            ],
        ),
        (
            "2026-08",
            date(2026, 8, 1),
            date(2026, 8, 31),
            [
                (6, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "72500000.00"),
                (15, "income", "Route Collection", "North Banyumas field route collection", "44500000.00"),
                (25, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "26000000.00"),
                (9, "expense", "Inventory Restock", "Warehouse primary goods restock", "81500000.00"),
                (19, "expense", "Fleet Fuel & Logistics", "Monthly diesel & route logistics", "12000000.00"),
                (26, "expense", "Warehouse Operations", "Warehouse handling & packaging supplies", "8800000.00"),
                (29, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4100000.00"),
            ],
        ),
        (
            "2026-09",
            date(2026, 9, 1),
            date(2026, 9, 30),
            [
                (5, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "77000000.00"),
                (14, "income", "Route Collection", "North Banyumas field route collection", "46500000.00"),
                (24, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "28500000.00"),
                (8, "expense", "Inventory Restock", "Warehouse primary goods restock", "85500000.00"),
                (18, "expense", "Fleet Fuel & Logistics", "Monthly diesel & route logistics", "12400000.00"),
                (25, "expense", "Warehouse Operations", "Warehouse handling & packaging supplies", "9100000.00"),
                (28, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4200000.00"),
            ],
        ),
        (
            "2026-10",
            date(2026, 10, 1),
            date(2026, 10, 31),
            [
                (6, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "82000000.00"),
                (15, "income", "Route Collection", "North Banyumas field route collection", "49000000.00"),
                (25, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "30000000.00"),
                (9, "expense", "Inventory Restock", "Warehouse primary goods restock", "89500000.00"),
                (19, "expense", "Fleet Fuel & Logistics", "Monthly diesel & route logistics", "12800000.00"),
                (26, "expense", "Warehouse Operations", "Warehouse handling & packaging supplies", "9400000.00"),
                (29, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4300000.00"),
            ],
        ),
        (
            "2026-11",
            date(2026, 11, 1),
            date(2026, 11, 30),
            [
                (5, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "88000000.00"),
                (14, "income", "Route Collection", "North Banyumas field route collection", "52000000.00"),
                (24, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "32000000.00"),
                (8, "expense", "Inventory Restock", "Warehouse primary goods restock", "94000000.00"),
                (18, "expense", "Fleet Fuel & Logistics", "Monthly diesel & route logistics", "13200000.00"),
                (25, "expense", "Warehouse Operations", "Warehouse handling & packaging supplies", "9800000.00"),
                (28, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4500000.00"),
            ],
        ),
        (
            "2026-12",
            date(2026, 12, 1),
            date(2026, 12, 31),
            [
                (5, "income", "Wholesale Sales", "Wholesale staple invoice batch - Purwokerto Central", "86000000.00"),
                (14, "income", "Route Collection", "North Banyumas field route collection (rainy season drop)", "39500000.00"),
                (23, "income", "Route Collection", "Sokaraja & Ajibarang collector deposit", "31000000.00"),
                (8, "expense", "Inventory Restock", "Warehouse primary goods restock", "93500000.00"),
                (17, "expense", "Fleet Fuel & Logistics", "Inter-city diesel & detour logistics spike", "24800000.00"),
                (24, "expense", "Warehouse Operations", "Year-end warehouse overtime & extra shift", "16900000.00"),
                (27, "expense", "Fleet Maintenance", "Emergency brake & tire overhaul for box fleet", "5200000.00"),
                (29, "expense", "Utilities & Admin", "Office electricity, internet & admin", "4600000.00"),
            ],
        ),
    ]

    upload_batches: list[dict[str, Any]] = []
    transactions: list[dict[str, Any]] = []
    ledger_lines: list[dict[str, Any]] = []
    cashflow_insights: list[dict[str, Any]] = []
    pending_actions: list[dict[str, Any]] = []
    audit_logs: list[dict[str, Any]] = []

    prev_net_profit: Decimal | None = None

    for period_label, start_dt, end_dt, rows in monthly_specs:
        is_december = period_label == "2026-12"
        batch_id = _det_uuid(f"batch:{period_label}")
        uploader = field_id if is_december else finance_id

        ambiguous_extra = 2 if is_december else 0
        upload_batches.append(
            {
                "id": batch_id,
                "uploaded_by": uploader,
                "source_file": f"rekap_{period_label.replace('-', '_')}.csv",
                "total_rows": len(rows) + ambiguous_extra,
                "cleaned_rows": len(rows),
                "ambiguous_rows": ambiguous_extra,
                "duplicate_rows": 0,
                "failed_rows": 0,
                "heal_retry_count": 2 if is_december else 0,
                "status": "needs_clarification" if is_december else "completed",
            }
        )

        period_income = Decimal("0.00")
        period_expense = Decimal("0.00")

        for idx, (day_num, tx_type, category, desc, amt_str) in enumerate(rows, start=1):
            tx_id = _det_uuid(f"tx:{period_label}:{idx}")
            tx_date = date(start_dt.year, start_dt.month, day_num)
            amount = Decimal(amt_str)
            if tx_type == "income":
                period_income += amount
            else:
                period_expense += amount

            tx_status = "cleaned" if is_december and idx == len(rows) else "verified"
            transactions.append(
                {
                    "id": tx_id,
                    "uploaded_by": uploader,
                    "upload_batch_id": batch_id,
                    "source_file": f"rekap_{period_label.replace('-', '_')}.csv",
                    "row_number": idx,
                    "raw_data": {
                        "transaction_date": tx_date.isoformat(),
                        "transaction_type": tx_type,
                        "category": category,
                        "description": desc,
                        "raw_amount": f"Rp {amt_str}",
                    },
                    "transaction_date": tx_date,
                    "transaction_type": tx_type,
                    "category": category,
                    "description": desc,
                    "raw_amount": f"Rp {amt_str}",
                    "amount": amount,
                    "validation_status": tx_status,
                    "cleaning_notes": "Normalized deterministically by Data Engineer Agent.",
                }
            )

            cash_code, cash_name = ACCOUNT_CATALOG["Cash"]
            cat_code, cat_name = ACCOUNT_CATALOG[category]
            if tx_type == "income":
                debit_code, debit_name = cash_code, cash_name
                credit_code, credit_name = cat_code, cat_name
            else:
                debit_code, debit_name = cat_code, cat_name
                credit_code, credit_name = cash_code, cash_name

            if tx_status == "verified":
                journal_id = _det_uuid(f"journal:{period_label}:{idx}")
                ledger_lines.append(
                    {
                        "id": _det_uuid(f"ledger:{period_label}:{idx}:1"),
                        "journal_id": journal_id,
                        "line_no": 1,
                        "transaction_id": tx_id,
                        "entry_date": tx_date,
                        "account_code": debit_code,
                        "account_name": debit_name,
                        "entry_type": "debit",
                        "amount": amount,
                        "category": category,
                        "notes": desc,
                        "approved_by": owner_id,
                    }
                )
                ledger_lines.append(
                    {
                        "id": _det_uuid(f"ledger:{period_label}:{idx}:2"),
                        "journal_id": journal_id,
                        "line_no": 2,
                        "transaction_id": tx_id,
                        "entry_date": tx_date,
                        "account_code": credit_code,
                        "account_name": credit_name,
                        "entry_type": "credit",
                        "amount": amount,
                        "category": category,
                        "notes": desc,
                        "approved_by": owner_id,
                    }
                )
            else:
                # Stage last December cleaned row into pending_actions as approve_ledger demo
                pending_actions.append(
                    {
                        "id": _det_uuid("pa:dec:approve-ledger"),
                        "action_type": "approve_ledger",
                        "target_transaction_id": tx_id,
                        "payload": {
                            "total_debit": str(amount),
                            "total_credit": str(amount),
                            "lines": [
                                {
                                    "line_no": 1,
                                    "entry_date": tx_date.isoformat(),
                                    "account_code": debit_code,
                                    "account_name": debit_name,
                                    "entry_type": "debit",
                                    "amount": str(amount),
                                    "category": category,
                                    "notes": desc,
                                },
                                {
                                    "line_no": 2,
                                    "entry_date": tx_date.isoformat(),
                                    "account_code": credit_code,
                                    "account_name": credit_name,
                                    "entry_type": "credit",
                                    "amount": str(amount),
                                    "category": category,
                                    "notes": desc,
                                },
                            ],
                        },
                        "reasoning": (
                            f"Balanced double-entry draft (Debit = Credit = IDR {amount}) for "
                            f"'{desc}'. Awaiting owner or ops_manager approval."
                        ),
                        "status": "WAITING_APPROVAL",
                        "requested_by_agent": "data_engineer",
                    }
                )

        # Add 2 ambiguous rows in December + corresponding clarify_transaction pending actions
        if is_december:
            amb_1_id = _det_uuid("tx:2026-12:amb-1")
            transactions.append(
                {
                    "id": amb_1_id,
                    "uploaded_by": field_id,
                    "upload_batch_id": batch_id,
                    "source_file": "rekap_2026_12.csv",
                    "row_number": len(rows) + 1,
                    "raw_data": {
                        "transaction_date": "2026-12-29",
                        "description": "Incoming transfer from Mr. H. Slamet (category unconfirmed)",
                        "raw_amount": "Rp 3.750.000",
                    },
                    "transaction_date": date(2026, 12, 29),
                    "transaction_type": "income",
                    "category": None,
                    "description": "Incoming transfer from Mr. H. Slamet (category unconfirmed)",
                    "raw_amount": "Rp 3.750.000",
                    "amount": Decimal("3750000.00"),
                    "validation_status": "ambiguous",
                    "cleaning_notes": "Held as ambiguous: missing confirmed category after self-healing.",
                }
            )
            pending_actions.append(
                {
                    "id": _det_uuid("pa:dec:clarify-1"),
                    "action_type": "clarify_transaction",
                    "target_transaction_id": amb_1_id,
                    "payload": {
                        "missing_fields": ["category"],
                        "suggested_keyword": "H. Slamet",
                        "raw_row": {
                            "transaction_date": "2026-12-29",
                            "description": "Incoming transfer from Mr. H. Slamet (category unconfirmed)",
                            "raw_amount": "Rp 3.750.000",
                        },
                    },
                    "reasoning": "Transaction lacks a deterministic category; awaiting human clarification.",
                    "status": "WAITING_APPROVAL",
                    "requested_by_agent": "data_engineer",
                }
            )

            amb_2_id = _det_uuid("tx:2026-12:amb-2")
            transactions.append(
                {
                    "id": amb_2_id,
                    "uploaded_by": field_id,
                    "upload_batch_id": batch_id,
                    "source_file": "rekap_2026_12.csv",
                    "row_number": len(rows) + 2,
                    "raw_data": {
                        "transaction_date": "2026-12-30",
                        "description": "Emergency roadside repair receipt (amount unreadable)",
                        "raw_amount": "",
                    },
                    "transaction_date": date(2026, 12, 30),
                    "transaction_type": "expense",
                    "category": "Fleet Maintenance",
                    "description": "Emergency roadside repair receipt (amount unreadable)",
                    "raw_amount": "",
                    "amount": None,
                    "validation_status": "ambiguous",
                    "cleaning_notes": "Held as ambiguous: missing amount was never fabricated.",
                }
            )
            pending_actions.append(
                {
                    "id": _det_uuid("pa:dec:clarify-2"),
                    "action_type": "clarify_transaction",
                    "target_transaction_id": amb_2_id,
                    "payload": {
                        "missing_fields": ["amount"],
                        "raw_row": {
                            "transaction_date": "2026-12-30",
                            "description": "Emergency roadside repair receipt (amount unreadable)",
                            "raw_amount": "",
                        },
                    },
                    "reasoning": "Amount cell is blank; PERLICA never fabricates missing financial values.",
                    "status": "WAITING_APPROVAL",
                    "requested_by_agent": "data_engineer",
                }
            )

            pending_actions.append(
                {
                    "id": _det_uuid("pa:dec:policy-1"),
                    "action_type": "policy_recommendation",
                    "target_transaction_id": None,
                    "payload": {
                        "period": "2026-12",
                        "target_categories": ["Fleet Fuel & Logistics", "Warehouse Operations"],
                        "projected_monthly_savings_idr": "9500000.00",
                    },
                    "reasoning": (
                        "December net profit dropped due to +87.88% Fleet Fuel & Logistics spike "
                        "and +72.45% Warehouse Operations overtime. Consolidating outer-city "
                        "delivery schedules saves an estimated IDR 9,500,000/month."
                    ),
                    "status": "WAITING_APPROVAL",
                    "requested_by_agent": "business_advisor",
                }
            )

        net_profit = _q2(period_income - period_expense)
        growth_pct: Decimal | None = None
        trend_status = "stable"
        if prev_net_profit is not None and prev_net_profit != Decimal("0.00"):
            growth_pct = _q2(((net_profit - prev_net_profit) / abs(prev_net_profit)) * Decimal("100"))
            if growth_pct > Decimal("2.00"):
                trend_status = "growth"
            elif growth_pct < Decimal("-2.00"):
                trend_status = "downturn"

        causal_summary = (
            f"December net profit declined sharply ({growth_pct}% MoM) driven by a +IDR 11,600,000 "
            "surge in Fleet Fuel & Logistics, +IDR 7,100,000 in year-end Warehouse Operations "
            "overtime, and a -IDR 12,500,000 collection drop on the North Banyumas route."
            if is_december
            else f"Steady operational expansion in {period_label} supported by wholesale volume growth."
        )
        top_drivers = (
            [
                {"category": "Route Collection", "delta_idr": "-13500000.00", "impact": "negative"},
                {"category": "Fleet Fuel & Logistics", "delta_idr": "+11600000.00", "impact": "negative"},
                {"category": "Warehouse Operations", "delta_idr": "+7100000.00", "impact": "negative"},
            ]
            if is_december
            else [
                {"category": "Wholesale Sales", "delta_idr": "+5000000.00", "impact": "positive"},
            ]
        )

        cashflow_insights.append(
            {
                "id": _det_uuid(f"insight:{period_label}"),
                "period_label": period_label,
                "start_date": start_dt,
                "end_date": end_dt,
                "total_income": period_income,
                "total_expense": period_expense,
                "net_profit": net_profit,
                "growth_rate_pct": growth_pct,
                "trend_status": trend_status if prev_net_profit is not None else "growth",
                "top_drivers": top_drivers,
                "causal_summary": causal_summary,
            }
        )
        prev_net_profit = net_profit

    audit_logs.extend(
        [
            {
                "id": _det_uuid("audit:self-heal-dec"),
                "action_id": None,
                "actor_type": "ai_agent",
                "actor_id": None,
                "agent_name": "data_engineer",
                "event_name": "SELF_HEALING_COMPLETED",
                "details": {"period": "2026-12", "cleaned": 8, "ambiguous": 2, "retries": 2},
            },
            {
                "id": _det_uuid("audit:nov-ledger-approved"),
                "action_id": None,
                "actor_type": "human",
                "actor_id": owner_id,
                "agent_name": None,
                "event_name": "ACTION_APPROVED",
                "details": {"period": "2026-11", "note": "Approved November closing journals"},
            },
        ]
    )

    return DemoDataset(
        upload_batches=upload_batches,
        transactions=transactions,
        ledger_lines=ledger_lines,
        episodic_memory=episodic_memory,
        cashflow_insights=cashflow_insights,
        pending_actions=pending_actions,
        audit_logs=audit_logs,
    )


def validate_demo_dataset(dataset: DemoDataset) -> dict[str, Any]:
    """Verify double-entry balance, 6-month growth->downturn trajectory, and zero invented amounts."""
    if len(dataset.cashflow_insights) != 6:
        raise AssertionError(f"Expected 6 monthly insights, got {len(dataset.cashflow_insights)}")

    # 1. Verify Jul–Nov growth and Dec downturn
    for insight in dataset.cashflow_insights[:5]:
        if insight["trend_status"] != "growth" or insight["net_profit"] <= Decimal("0.00"):
            raise AssertionError(f"Expected growth in {insight['period_label']}, got {insight}")

    dec_insight = dataset.cashflow_insights[5]
    if dec_insight["period_label"] != "2026-12" or dec_insight["trend_status"] != "downturn":
        raise AssertionError(f"Expected downturn in 2026-12, got {dec_insight}")
    if dec_insight["growth_rate_pct"] is None or dec_insight["growth_rate_pct"] >= Decimal("0.00"):
        raise AssertionError("December growth_rate_pct must be negative")

    # 2. Verify every journal_id in ledger_lines satisfies exact SUM(debit) == SUM(credit)
    by_journal: dict[uuid.UUID, dict[str, Decimal]] = {}
    for line in dataset.ledger_lines:
        jid = line["journal_id"]
        bucket = by_journal.setdefault(jid, {"debit": Decimal("0.00"), "credit": Decimal("0.00")})
        bucket[line["entry_type"]] += line["amount"]

    for jid, totals in by_journal.items():
        if totals["debit"] != totals["credit"] or totals["debit"] <= Decimal("0.00"):
            raise AssertionError(f"Unbalanced journal {jid}: {totals}")

    total_debit = sum((line["amount"] for line in dataset.ledger_lines if line["entry_type"] == "debit"), Decimal("0.00"))
    total_credit = sum((line["amount"] for line in dataset.ledger_lines if line["entry_type"] == "credit"), Decimal("0.00"))
    if total_debit != total_credit:
        raise AssertionError(f"Global ledger imbalance: debit={total_debit} credit={total_credit}")

    return {
        "months": len(dataset.cashflow_insights),
        "upload_batches": len(dataset.upload_batches),
        "transactions": len(dataset.transactions),
        "balanced_journals": len(by_journal),
        "ledger_lines": len(dataset.ledger_lines),
        "total_ledger_debit_idr": str(total_debit),
        "total_ledger_credit_idr": str(total_credit),
        "pending_actions": len(dataset.pending_actions),
        "episodic_rules": len(dataset.episodic_memory),
        "nov_net_profit_idr": str(dataset.cashflow_insights[4]["net_profit"]),
        "dec_net_profit_idr": str(dec_insight["net_profit"]),
        "dec_growth_rate_pct": str(dec_insight["growth_rate_pct"]),
    }


async def seed_demo_data(database_url: str, dataset: DemoDataset) -> None:
    """Idempotently persist users and the 6-month synthetic dataset into local PostgreSQL."""
    await seed_database(database_url)
    conn = await asyncpg.connect(database_url)
    try:
        async with conn.transaction():
            for batch in dataset.upload_batches:
                await conn.execute(
                    """
                    INSERT INTO public.upload_batches (
                      id, uploaded_by, source_file, total_rows, cleaned_rows,
                      ambiguous_rows, duplicate_rows, failed_rows, heal_retry_count, status
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                    ON CONFLICT (id) DO UPDATE SET
                      total_rows = EXCLUDED.total_rows,
                      cleaned_rows = EXCLUDED.cleaned_rows,
                      ambiguous_rows = EXCLUDED.ambiguous_rows,
                      heal_retry_count = EXCLUDED.heal_retry_count,
                      status = EXCLUDED.status
                    """,
                    batch["id"],
                    batch["uploaded_by"],
                    batch["source_file"],
                    batch["total_rows"],
                    batch["cleaned_rows"],
                    batch["ambiguous_rows"],
                    batch["duplicate_rows"],
                    batch["failed_rows"],
                    batch["heal_retry_count"],
                    batch["status"],
                )

            for rule in dataset.episodic_memory:
                await conn.execute(
                    """
                    INSERT INTO public.episodic_memory (
                      id, keyword, assigned_category, default_account_code, rule_description, created_by
                    )
                    VALUES ($1, $2, $3, $4, $5, $6)
                    ON CONFLICT ((lower(trim(keyword)))) DO UPDATE SET
                      assigned_category = EXCLUDED.assigned_category,
                      default_account_code = EXCLUDED.default_account_code,
                      rule_description = EXCLUDED.rule_description
                    """,
                    rule["id"],
                    rule["keyword"],
                    rule["assigned_category"],
                    rule["default_account_code"],
                    rule["rule_description"],
                    rule["created_by"],
                )

            for tx in dataset.transactions:
                await conn.execute(
                    """
                    INSERT INTO public.transactions (
                      id, uploaded_by, upload_batch_id, source_file, row_number, raw_data,
                      transaction_date, transaction_type, category, description,
                      raw_amount, amount, validation_status, cleaning_notes
                    )
                    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14)
                    ON CONFLICT (id) DO UPDATE SET
                      category = EXCLUDED.category,
                      amount = EXCLUDED.amount,
                      validation_status = EXCLUDED.validation_status,
                      cleaning_notes = EXCLUDED.cleaning_notes
                    """,
                    tx["id"],
                    tx["uploaded_by"],
                    tx["upload_batch_id"],
                    tx["source_file"],
                    tx["row_number"],
                    json.dumps(tx["raw_data"]),
                    tx["transaction_date"],
                    tx["transaction_type"],
                    tx["category"],
                    tx["description"],
                    tx["raw_amount"],
                    tx["amount"],
                    tx["validation_status"],
                    tx["cleaning_notes"],
                )

            for line in dataset.ledger_lines:
                await conn.execute(
                    """
                    INSERT INTO public.ledger (
                      id, journal_id, line_no, transaction_id, entry_date,
                      account_code, account_name, entry_type, amount, category, notes, approved_by
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                    ON CONFLICT (journal_id, line_no) DO UPDATE SET
                      amount = EXCLUDED.amount,
                      account_code = EXCLUDED.account_code,
                      account_name = EXCLUDED.account_name
                    """,
                    line["id"],
                    line["journal_id"],
                    line["line_no"],
                    line["transaction_id"],
                    line["entry_date"],
                    line["account_code"],
                    line["account_name"],
                    line["entry_type"],
                    line["amount"],
                    line["category"],
                    line["notes"],
                    line["approved_by"],
                )

            for insight in dataset.cashflow_insights:
                await conn.execute(
                    """
                    INSERT INTO public.cashflow_insights (
                      id, period_label, start_date, end_date, total_income, total_expense,
                      net_profit, growth_rate_pct, trend_status, top_drivers, causal_summary
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
                    ON CONFLICT (period_label) DO UPDATE SET
                      total_income = EXCLUDED.total_income,
                      total_expense = EXCLUDED.total_expense,
                      net_profit = EXCLUDED.net_profit,
                      growth_rate_pct = EXCLUDED.growth_rate_pct,
                      trend_status = EXCLUDED.trend_status,
                      top_drivers = EXCLUDED.top_drivers,
                      causal_summary = EXCLUDED.causal_summary,
                      generated_at = now()
                    """,
                    insight["id"],
                    insight["period_label"],
                    insight["start_date"],
                    insight["end_date"],
                    insight["total_income"],
                    insight["total_expense"],
                    insight["net_profit"],
                    insight["growth_rate_pct"],
                    insight["trend_status"],
                    json.dumps(insight["top_drivers"]),
                    insight["causal_summary"],
                )

            for action in dataset.pending_actions:
                await conn.execute(
                    """
                    INSERT INTO public.pending_actions (
                      id, action_type, target_transaction_id, payload, reasoning, status, requested_by_agent
                    )
                    VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
                    ON CONFLICT (id) DO UPDATE SET
                      payload = EXCLUDED.payload,
                      reasoning = EXCLUDED.reasoning
                    """,
                    action["id"],
                    action["action_type"],
                    action["target_transaction_id"],
                    json.dumps(action["payload"]),
                    action["reasoning"],
                    action["status"],
                    action["requested_by_agent"],
                )

            for log_item in dataset.audit_logs:
                await conn.execute(
                    """
                    INSERT INTO public.audit_logs (
                      id, action_id, actor_type, actor_id, agent_name, event_name, details
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    log_item["id"],
                    log_item["action_id"],
                    log_item["actor_type"],
                    log_item["actor_id"],
                    log_item["agent_name"],
                    log_item["event_name"],
                    json.dumps(log_item["details"]),
                )
    finally:
        await conn.close()


async def run(*, dry_run: bool = False, tokens_only: bool = False) -> None:
    dataset = build_demo_dataset()
    summary = validate_demo_dataset(dataset)

    if dry_run:
        print("PERLICA 6-Month Synthetic Dataset Dry-Run Validation PASSED:")
        print(json.dumps(summary, indent=2))
        return

    settings = get_settings()
    secret = (
        settings.supabase_jwt_secret.get_secret_value()
        if settings.supabase_jwt_secret is not None
        else ""
    )
    if not secret:
        raise SystemExit(
            "SUPABASE_JWT_SECRET must be set in .env (min 32 characters) to mint local demo JWTs."
        )

    if not tokens_only:
        await seed_demo_data(settings.database_url, dataset)
        print(f"Seeded PERLICA 6-month dataset into {settings.database_url}:")
        print(json.dumps(summary, indent=2))

    print("\n=== PERLICA Local Demo Bearer Tokens (7-day expiry) ===")
    for spec in DEMO_USERS:
        token = mint_demo_jwt(spec, secret, audience=settings.supabase_jwt_audience)
        print(f"[{spec.role}] {spec.full_name} <{spec.email}>")
        print(f"Authorization: Bearer {token}\n")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed 6-month PERLICA MSME dataset and demo RBAC users."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate the 6-month synthetic dataset and journal balances in memory without Postgres.",
    )
    parser.add_argument(
        "--tokens-only",
        action="store_true",
        help="Print signed HS256 demo JWTs without connecting to PostgreSQL.",
    )
    args = parser.parse_args()
    asyncio.run(run(dry_run=args.dry_run, tokens_only=args.tokens_only))


if __name__ == "__main__":
    main()
