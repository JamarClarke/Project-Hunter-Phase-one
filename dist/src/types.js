"use strict";
/**
 * types.ts — Shared interfaces for the Intellibus ingestion pipeline.
 *
 * All data flowing through the pipeline is typed here so that each stage
 * (router → parser → chunker → store) speaks the same language. Keeping
 * types in one file makes it easy to audit the full data contract without
 * tracing imports across modules.
 *
 * Design decision — no index signature on IngestMetadata:
 *   Adding `[key: string]: unknown` would allow arbitrary keys but would also
 *   widen every named property to `unknown`, defeating TypeScript's structural
 *   type checks. Instead, parser-specific fields (source_url, video_id) are
 *   declared as explicit optional properties. New fields must be intentionally
 *   added here rather than silently smuggled through an open map.
 */
Object.defineProperty(exports, "__esModule", { value: true });
//# sourceMappingURL=types.js.map