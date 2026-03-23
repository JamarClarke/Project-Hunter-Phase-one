"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPool = getPool;
exports.closePool = closePool;
const pg_1 = require("pg");
const pg_2 = __importDefault(require("pgvector/pg"));
let pool = null;
/**
 * Strip connection parameters that are incompatible with the `pg` npm package.
 *
 * - `channel_binding=require` triggers SCRAM-SHA-256-PLUS which `pg` does not
 *   implement. Neon pooler URLs include this by default; dropping it falls back
 *   to plain SCRAM-SHA-256 which works fine with sslmode=require.
 */
function sanitizeConnectionUrl(url) {
    try {
        const u = new URL(url);
        u.searchParams.delete('channel_binding');
        return u.toString();
    }
    catch {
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
function getPool(databaseUrl) {
    if (!pool) {
        const raw = databaseUrl ?? process.env.DATABASE_URL;
        if (!raw) {
            throw new Error('DATABASE_URL is not set. Set it in .env or pass database_url in IngestOptions.');
        }
        const connectionString = sanitizeConnectionUrl(raw);
        pool = new pg_1.Pool({ connectionString, max: 10 });
        // Register pgvector type parsers so vector columns come back as number[]
        pool.on('connect', (client) => {
            pg_2.default.registerType(client);
        });
    }
    return pool;
}
/**
 * Gracefully drain and close the connection pool.
 * Call this during process shutdown (e.g., after ingestBatch completes in CLI mode).
 */
async function closePool() {
    if (pool) {
        await pool.end();
        pool = null;
    }
}
//# sourceMappingURL=client.js.map