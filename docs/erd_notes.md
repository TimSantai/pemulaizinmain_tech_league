# PERLICA — ERD, Schema Migration & RLS Governance Notes

## 1. Fixes Applied from Legacy `init.sql` (MySQL -> `0001_init_perlica_schema.sql` PostgreSQL 15+)

| # | Issue in Legacy `init.sql` | Fix in `0001_init_perlica_schema.sql` |
| :- | :--- | :--- |
| 1 | Used MySQL syntax (backticks, inline `enum(...)`, inline `COMMENT '...'`) that fails on Supabase PostgreSQL. | Rewritten cleanly for PostgreSQL 15+ using `CHECK` constraints and standard `COMMENT ON TABLE/COLUMN`. |
| 2 | `ledger.transaction_id` had a `UNIQUE` constraint, preventing a single transaction from having both debit and credit lines. | Dropped `UNIQUE` on `transaction_id`; added `journal_id`, `line_no`, `account_code`, and `UNIQUE (journal_id, line_no)` to support true double-entry bookkeeping. |
| 3 | `transactions.amount` and `transaction_date` were `NOT NULL` with no `raw_data` column, preventing incomplete raw rows from being stored before self-healing. | Added `upload_batch_id`, `row_number`, `raw_data jsonb NOT NULL`, and `duplicate_of`; made `transaction_date`, `transaction_type`, and `amount` nullable only for `raw`, `ambiguous`, `duplicate`, or `rejected` rows via `transactions_clean_fields_chk`. |
| 4 | Standalone `users` and `social_account` tables duplicated Supabase Auth and stored provider tokens. | Removed `social_account`; linked `public.users.id` directly to `auth.users(id) ON DELETE CASCADE` with the `on_auth_user_created` sync trigger. |
| 5 | No RBAC model existed to separate upload rights, ledger visibility, and approval authority. | Added `public.roles` (`owner`, `ops_manager`, `finance_staff`, `field_staff`) and `public.user_roles`, assigning `'field_staff'` by default to newly created users. |
| 6 | Unique index on `episodic_memory (keyword, assigned_category)` still allowed the same keyword to map to multiple different categories. | Replaced with a case-insensitive expression unique index on `lower(trim(keyword))` so each keyword maps to one canonical category. |

## 2. Entity Relationship Diagram (Migrations `0001` – `0004`)

```mermaid
erDiagram
    AUTH_USERS ||--|| USERS : "sync via trigger"
    USERS ||--o{ USER_ROLES : "has"
    ROLES ||--o{ USER_ROLES : "assigned"
    USERS ||--o{ AI_PROVIDERS : "updates"
    USERS ||--o{ UPLOAD_BATCHES : "initiates"
    UPLOAD_BATCHES ||--o{ TRANSACTIONS : "contains"
    USERS ||--o{ TRANSACTIONS : "uploads"
    TRANSACTIONS ||--o{ TRANSACTIONS : "duplicate_of"
    TRANSACTIONS ||--o{ LEDGER : "generates debit/credit lines"
    USERS ||--o{ LEDGER : "approves"
    TRANSACTIONS ||--o{ PENDING_ACTIONS : "targets"
    USERS ||--o{ PENDING_ACTIONS : "reviews"
    PENDING_ACTIONS ||--o{ EPISODIC_MEMORY : "creates rule from"
    USERS ||--o{ EPISODIC_MEMORY : "confirms"
    PENDING_ACTIONS ||--o{ AUDIT_LOGS : "logged in"
    USERS ||--o{ AUDIT_LOGS : "human actor"
```

## 3. Row Level Security (RLS) & SQL Helper Functions (`0002` – `0004`)

Helper functions (`SECURITY DEFINER`, `SET search_path = public`):
- `public.current_user_roles() RETURNS text[]`
- `public.has_any_role(allowed text[]) RETURNS boolean`
- `public.match_episodic_category(p_description text) RETURNS varchar(100)` — literal case-insensitive substring match against `public.episodic_memory`, ordered by `char_length(btrim(keyword)) DESC, created_at DESC LIMIT 1`.

| Table | `owner` | `ops_manager` | `finance_staff` | `field_staff` | `anon` | `service_role` (Backend / Atomic RPC) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `public.users` | `SELECT` all | `SELECT` all | `SELECT` own | `SELECT` own | Denied | Full (`BYPASSRLS`) |
| `public.roles` | `SELECT` all | `SELECT` all | `SELECT` all | `SELECT` all | Denied | Full (`BYPASSRLS`) |
| `public.user_roles` | `SELECT` all | `SELECT` all | `SELECT` own | `SELECT` own | Denied | Full (`BYPASSRLS`) |
| `public.upload_batches` (`0004`) | `SELECT` all, `INSERT` own | `SELECT` all, `INSERT` own | `SELECT` all, `INSERT` own | `SELECT` **own only**, `INSERT` own | Denied | Full (`BYPASSRLS`) |
| `public.transactions` | `SELECT` all, `INSERT` own | `SELECT` all, `INSERT` own | `SELECT` all, `INSERT` own | `SELECT` **own only**, `INSERT` own | Denied | Full (`BYPASSRLS`) |
| `public.ledger` | `SELECT` all | `SELECT` all | `SELECT` all | **Denied** | Denied | Full (`BYPASSRLS`) |
| `public.cashflow_insights` | `SELECT` all | `SELECT` all | `SELECT` all | **Denied** | Denied | Full (`BYPASSRLS`) |
| `public.pending_actions` | `SELECT` all | `SELECT` all | `SELECT` all *(read-only)* | **Denied** | Denied | Full (`BYPASSRLS`) |
| `public.episodic_memory` | `SELECT` all | `SELECT` all | `SELECT` all *(read-only)* | **Denied** | Denied | Full (`BYPASSRLS`) |
| `public.audit_logs` | `SELECT` all | `SELECT` all | `SELECT` all *(read-only)* | **Denied** | Denied | Full (`BYPASSRLS`) |
| `public.ai_providers` (`0002`) | Denied via direct SQL *(API owner-only)* | Denied via direct SQL | Denied via direct SQL | Denied via direct SQL | Denied | Full (`BYPASSRLS`) |

> **Zero Unauthorized Writes Guarantee:** All `INSERT`, `UPDATE`, and `DELETE` privileges on `ledger`, `cashflow_insights`, `pending_actions`, `episodic_memory`, `audit_logs`, and `ai_providers` are revoked from `anon` and `authenticated`. Permanent mutations occur exclusively through backend `service_role` transactions and atomic PostgreSQL RPC functions after JWT & RBAC verification.

## 4. Planned Upcoming Migrations (Role BE-DB)
- **Phase 4 (`0005_atomic_approval_functions.sql`):** Add atomic PL/pgSQL functions `approve_action()` (with `FOR UPDATE` row locking and `SUM(debit) = SUM(credit)` balance enforcement) and `reject_action()`.
- **Phase 5 (`0006_cashflow_views_and_agent_runs.sql`):** Add `public.v_monthly_category_totals` (`security_invoker = true`) and `public.agent_runs`.
