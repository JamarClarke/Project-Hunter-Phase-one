/**
 * db/schema.ts — Idempotent schema initialisation
 *
 * Reads and executes the migration SQL file at startup so that the DB is
 * always in a valid state. All DDL statements use IF NOT EXISTS so this is
 * safe to call on every boot without recreating or truncating existing data.
 *
 * Decision: run migrations inline at startup rather than a separate CLI step.
 * For a small schema like this (4 tables), the overhead is negligible and it
 * removes an operational dependency — operators don't need to remember to run
 * a separate migration command before starting the ingestion process.
 */
import { Pool } from 'pg';
/**
 * Ensure the ingestion schema and all tables exist in the database.
 * Safe to call multiple times — idempotent via IF NOT EXISTS guards.
 *
 * @param pool  The active pg.Pool to run the DDL against
 */
export declare function ensureSchema(pool: Pool): Promise<void>;
//# sourceMappingURL=schema.d.ts.map