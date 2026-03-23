/**
 * store.ts — Document Store Writer
 *
 * Persists chunks and the parse status manifest to the local filesystem.
 *
 * Decision: Markdown files with YAML frontmatter.
 *   - Human-readable: developers can inspect chunks with any text editor
 *     without a database client or query language.
 *   - Version-control friendly: text diffs are meaningful; binary formats
 *     (SQLite, Parquet) are opaque in git.
 *   - Frontmatter is a well-understood convention (Jekyll, Hugo, Obsidian)
 *     that many downstream tools can parse natively.
 *   - Migration path: the file-based store can be replaced with S3, a vector
 *     database, or a document store by swapping this module without touching
 *     the rest of the pipeline.
 *
 * Directory layout:
 *   <outputDir>/
 *     <project_id>/
 *       <source_basename>_chunk_0000.md
 *       <source_basename>_chunk_0001.md
 *       ...
 *       manifest.json
 *
 * Collocating the manifest with the chunk files means operators can audit
 * both in one place, and the manifest can reference relative output paths
 * that remain valid as long as the directory structure is preserved.
 */
import { ChunkedDocument, IngestResult } from './types';
/**
 * Persist an array of chunks to the filesystem as individual Markdown files.
 *
 * Each file contains:
 *   1. A YAML frontmatter block (between `---` fences) with the full
 *      IngestMetadata for the chunk — all fields needed for retrieval,
 *      tracing, and quality triage without opening the body.
 *   2. The chunk's Markdown content body.
 *
 * Decision: one file per chunk (not one file per source document).
 *   Retrieval systems (vector stores, BM25 indexes) operate at the chunk level.
 *   Storing each chunk as an independent file allows those systems to ingest
 *   new chunks incrementally rather than re-parsing a combined file on each run.
 *   It also makes manual inspection and deletion of specific chunks straightforward.
 *
 * @param chunks     ChunkedDocuments produced by the chunker
 * @param outputDir  Root output directory (default: ./documents)
 * @returns          List of written file paths (absolute)
 */
export declare function save(chunks: ChunkedDocument[], outputDir?: string): Promise<string[]>;
/**
 * Upsert an entry in `<outputDir>/projects.json`.
 *
 * Maintains a flat registry of every project_id/client_id pair that has had
 * at least one document ingested. The file is updated on every ingest so that
 * `updated_at` always reflects recent activity and `source_count` accumulates.
 *
 * This is a best-effort write — callers should `.catch(() => undefined)` to
 * ensure a failure here never aborts an ingestion job.
 */
export declare function saveProjectEntry(project_id: string, client_id: string, outputDir?: string): Promise<void>;
/**
 * Write a parse status manifest to `<outputDir>/<project_id>/manifest.json`.
 *
 * The manifest summarises the outcome of an entire `ingestBatch()` run:
 * which files succeeded, which failed, and why. It is intended to be consumed
 * by:
 *   - Retry scripts: filter entries where parse_status === 'failed' and re-queue
 *   - Monitoring dashboards: track success rates over time
 *   - The next pipeline stage: skip low-confidence sources or route them to
 *     manual review before proposal generation begins
 *
 * Decision: overwrite (not append) on each batch run.
 *   A manifest represents the current state of the project directory, not a
 *   historical log. Historical records belong in a logging system (CloudWatch,
 *   Datadog) or git history, not in a JSON file that grows unboundedly.
 *
 * @param results    Array of IngestResults from `ingestBatch()`
 * @param options    Batch options (project_id, client_id, output_dir)
 * @returns          Path to the written manifest file
 */
export declare function saveManifest(results: IngestResult[], options: {
    project_id: string;
    client_id: string;
    output_dir?: string;
}): Promise<string>;
//# sourceMappingURL=store.d.ts.map