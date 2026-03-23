/**
 * index.ts — Pipeline Orchestrator & Public API
 *
 * Coordinates the pipeline stages: routing → parsing → (optional image extraction)
 * → chunking → saving .md files → (optional DB storage + embeddings).
 *
 * Design decisions:
 *
 * 1. Never throws — all failures captured in IngestResult.
 *    DB write failures are demoted to warnings, not errors, so a Postgres
 *    outage does not abort an ingestion job that already wrote .md files.
 *
 * 2. parser_used is set here, not in parsers — parsers stay stateless.
 *
 * 3. Bounded concurrency in ingestBatch() — prevents API rate-limit exhaustion.
 *
 * 4. DB operations are opt-in via IngestOptions.skip_db or the absence of
 *    DATABASE_URL — filesystem-only mode works identically to before.
 *
 * 5. Image extraction happens BEFORE chunking so that AI descriptions are
 *    included in the content that gets chunked, embedded, and written to .md.
 */
import 'dotenv/config';
import { IngestOptions, IngestResult } from './types';
export { registerParser } from './router';
export { chunk } from './chunker';
export { chunkSemantic } from './semantic-chunker';
export { save, saveManifest, saveProjectEntry } from './store';
export { search, searchImages, searchAll } from './db/search';
export { getPool, closePool } from './db/client';
export type { IngestOptions, IngestResult, Parser, ParserFactory, ChunkedDocument, ParsedDocument, IngestMetadata, SourceType, ParseStatus, ManifestEntry, ParseManifest, ImageRecord, VectorSearchOptions, VectorSearchResult, ImageSearchResult, } from './types';
/**
 * Ingest a single file path or URL through the full pipeline.
 *
 * Steps:
 *   1. Route: detect format and select the correct parser
 *   2. Parse: extract raw content into a ParsedDocument with metadata
 *   3. Inject parser_used
 *   4. [Optional] Extract images → describe via GPT-4o → append to content
 *   5. Chunk: semantic or heading-boundary depending on options
 *   6. Save: write .md files to disk
 *   7. [Optional] DB: upsert document version, save chunks + embeddings + images
 *
 * Never throws. DB failures append to warnings but do not set success: false
 * if the filesystem write succeeded.
 *
 * @param source   Absolute file path or URL (http/https, YouTube)
 * @param options  Project/client scoping, output directory, model overrides
 */
export declare function ingest(source: string, options: IngestOptions): Promise<IngestResult>;
/**
 * Ingest multiple sources with bounded concurrency, then write a manifest.
 *
 * @param sources      Array of file paths or URLs
 * @param options      Shared IngestOptions (project_id, client_id, etc.)
 * @param concurrency  Max simultaneous ingestion jobs (default: 3)
 */
export declare function ingestBatch(sources: string[], options: IngestOptions, concurrency?: number): Promise<{
    results: IngestResult[];
    manifestPath: string;
}>;
//# sourceMappingURL=index.d.ts.map