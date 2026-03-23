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
import pgvector from 'pgvector/pg';

let pool: Pool | null = null;

/**
 * Strip connection parameters that are incompatible with the `pg` npm package.
 *
 * - `channel_binding=require` triggers SCRAM-SHA-256-PLUS which `pg` does not
 *   implement. Neon pooler URLs include this by default; dropping it falls back
 *   to plain SCRAM-SHA-256 which works fine with sslmode=require.
 */
function sanitizeConnectionUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.delete('channel_binding');
    return u.toString();
  } catch {
    return url; // not a standard URL format — pass through unchanged
  }
}

/**
 * Return the shared connection pool, creating it on first call.
 * The pool is lazily initialised so that processes that don't use the DB
 * (e.g., filesystem-only mode) never open a connection.
 *
 * @param databaseUrl  Optional override; falls back to process.env.DATABASE_URL
 */
export function getPool(databaseUrl?: string): Pool {
  if (!pool) {
    const raw = databaseUrl ?? process.env.DATABASE_URL;
    if (!raw) {
      throw new Error(
        'DATABASE_URL is not set. Set it in .env or pass database_url in IngestOptions.',
      );
    }
    const connectionString = sanitizeConnectionUrl(raw);
    pool = new Pool({ connectionString, max: 10 });
    // Register pgvector type parsers so vector columns come back as number[]
    pool.on('connect', (client) => {
      pgvector.registerType(client);
    });
  }
  return pool;
}

/**
 * Gracefully drain and close the connection pool.
 * Call this during process shutdown (e.g., after ingestBatch completes in CLI mode).
 */
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
