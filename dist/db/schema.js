"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureSchema = ensureSchema;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
/** Path to the SQL migration file relative to this module's location */
const MIGRATION_PATH = path_1.default.resolve(__dirname, '../../migrations/001_init.sql');
/**
 * Ensure the ingestion schema and all tables exist in the database.
 * Safe to call multiple times — idempotent via IF NOT EXISTS guards.
 *
 * @param pool  The active pg.Pool to run the DDL against
 */
async function ensureSchema(pool) {
    const sql = await promises_1.default.readFile(MIGRATION_PATH, 'utf-8');
    await pool.query(sql);
}
//# sourceMappingURL=schema.js.map