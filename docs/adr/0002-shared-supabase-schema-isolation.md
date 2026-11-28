# ADR-0002: Shared Supabase Free Tier via `screen_to_sop` Schema Isolation

- **Status:** Accepted
- **Date:** 2026-11-28
- **Deciders:** Apec Sinlapachai

---

## 1. Context
Supabase Free Tier allows a limited number of active projects, and our portfolio already runs two projects on the shared Supabase Free PostgreSQL instance (including `enterprise-rag-ops-copilot` in `public.*`). Creating a third Supabase project would break our `$0/mo` Free-Tier budget guardrail, while placing `screen-to-sop-automation` tables in `public.*` risks table collisions, PostgREST exposure, and Supabase Security Linter warnings (`rls_disabled_in_public`).

Additionally, Supabase Free connections from Render Free should go through the **PgBouncer Transaction Pooler (`port 6543`)**, where session-level `search_path` overrides and server-side prepared statements are unsafe across pooled transactions.

## 2. Decision
> We will isolate all `screen-to-sop-automation` database objects inside a dedicated PostgreSQL schema named **`screen_to_sop`** and enforce PgBouncer-safe pooling in `api/app/services/persistence.py`:
> 1. **Dedicated Schema + Role Lockdown (`sql/001_schema.sql`):**
>    - `CREATE SCHEMA IF NOT EXISTS screen_to_sop;`
>    - `REVOKE ALL ON SCHEMA screen_to_sop FROM PUBLIC;` and conditionally revoke from `anon` and `authenticated` when those roles exist (preserving compatibility with both Supabase and vanilla local Docker PG16).
>    - All tables (`screen_to_sop.workflow_runs`, `screen_to_sop.workflow_steps`, `screen_to_sop.eval_runs`), foreign keys, and indexes live explicitly in `screen_to_sop`.
>    - Any future SQL/PLpgSQL functions in `screen_to_sop` must declare `SET search_path = ''`.
> 2. **Explicit Schema Prefix in Application SQL (`api/app/services/persistence.py`):**
>    - Every SQL statement uses explicit `screen_to_sop.<table_name>` prefixes instead of relying on session `search_path`.
> 3. **Bounded, PgBouncer-Safe Connection Pool (`psycopg_pool.ConnectionPool`):**
>    - `prepare_threshold=None` (disables server-side prepared statements required for PgBouncer Transaction Pooler port `6543`).
>    - `min_size=0`, `max_size=3` (configurable via `DB_POOL_MAX_SIZE`, capped at `4`) so this service never starves the other projects sharing the same Supabase Free instance.

## 3. Alternatives Considered
| Option | Pros | Cons | Why Rejected / Chosen |
| :--- | :--- | :--- | :--- |
| **Shared Supabase + `screen_to_sop` Schema + Explicit Prefixes (Chosen)** | `$0/mo`, zero table collisions, `0` Supabase Security Linter warnings, PgBouncer-safe | Requires `screen_to_sop.` prefix in SQL | Best balance of cost, isolation, and production safety |
| **Separate Supabase Project** | Full database isolation | Exceeds Supabase Free active project cap / `$25/mo` Pro | Breaks `$0/mo` guardrail |
| **Share `public.*` Schema with Table Prefixes** | No schema creation needed | Exposed to PostgREST by default; triggers RLS linter warnings | Rejected for security hygiene |
| **Set `search_path=screen_to_sop` on Connection** | Shorter SQL strings | Unreliable under PgBouncer Transaction Pooler (`port 6543`) | Rejected for connection pooler safety |

## 4. Consequences
- **Positive:** Safely coexists as the 3rd project on the shared Supabase Free PostgreSQL instance with `0` Security Linter warnings and minimal connection footprint (`max_size=3`).
- **Negative / Trade-offs:** Every SQL query and migration must explicitly qualify `screen_to_sop.<table>`.
- **Reversibility:** High — moving to a dedicated PostgreSQL instance later only requires changing `DATABASE_URL` and running `sql/001_schema.sql`.
