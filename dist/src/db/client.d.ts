/**
 * db/client.ts — Postgres connection pool singleton
 *
 * Uses the standard `pg` library (node-postgres), which works with any
 * Postgres server including Neon's serverless offering — just set DATABASE_URL
 * to the Neon connection string (sslmode=require is included automatically
 * when the URL contains the ?sslmode=require query parameter).
 *
 * pgvector type registration: by default, pg returns vector columns as raw
 * strings like "[0.1,0.2,...]". Calling addVector() registers a custom type
 * parser that converts them to number[] transparently, so callers never need
 * to manually parse the string representation.
 */
import { Pool } from 'pg';
/**
 * Return the shared connection pool, creating it on first call.
 * The pool is lazily initialised so that processes that don't use the DB
 * (e.g., filesystem-only mode) never open a connection.
 *
 * @param databaseUrl  Optional override; falls back to process.env.DATABASE_URL
 */
export declare function getPool(databaseUrl?: string): Pool;
/**
 * Gracefully drain and close the connection pool.
 * Call this during process shutdown (e.g., after ingestBatch completes in CLI mode).
 */
export declare function closePool(): Promise<void>;
//# sourceMappingURL=client.d.ts.map