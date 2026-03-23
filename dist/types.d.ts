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
/** Canonical list of source formats the pipeline recognises */
export type SourceType = 'pdf' | 'docx' | 'pptx' | 'youtube' | 'web' | 'audio' | 'video' | 'text' | 'vtt' | 'unknown';
/**
 * Outcome of a parse attempt.
 *   'success'  — all content extracted cleanly
 *   'partial'  — some content extracted; warnings explain what was lost
 *   'failed'   — no usable content; human review or retry required
 */
export type ParseStatus = 'success' | 'partial' | 'failed';
/**
 * Metadata written into every chunk's YAML frontmatter.
 *
 * This is the minimum viable set needed for traceability and retrieval:
 *   - Identity fields (source_file, source_type, ingested_at) link a chunk
 *     back to its origin without re-reading the chunk body.
 *   - Scoping fields (project_id, client_id) enable multi-tenant filtering.
 *   - Position fields (chunk_index, total_chunks, chunk_id) allow chunks to
 *     be reassembled in order and deduplicated on re-ingest.
 *   - Quality signals (parse_status, confidence_score, ocr_required) drive
 *     automated triage and human review queues.
 */
export interface IngestMetadata {
    /** Base filename or URL-derived label for the source document */
    source_file: string;
    /** Detected format — used by the router to select the correct parser */
    source_type: SourceType;
    /** ISO-8601 timestamp of when ingestion ran — enables audit trails */
    ingested_at: string;
    /**
     * Project namespace — groups all chunks from one engagement.
     * Used as a directory name in the document store, so it is sanitised
     * to filesystem-safe characters before use.
     */
    project_id: string;
    /**
     * Client identifier — enables multi-tenant filtering in retrieval.
     * Stored in frontmatter so downstream search can filter without
     * opening the chunk body.
     */
    client_id: string;
    /** Zero-based position of this chunk within its source document */
    chunk_index: number;
    /** Total number of chunks produced from this source document */
    total_chunks: number;
    /**
     * Pipeline outcome for this source.
     * Propagated from the parser into every chunk so that a retrieval query
     * can optionally exclude low-quality chunks without consulting the manifest.
     */
    parse_status: ParseStatus;
    /** Human-readable warnings collected during parsing or chunking */
    warnings?: string[];
    /**
     * True when the PDF appears to be a scanned image (sparse text density).
     * Signals that an OCR pass (Tesseract or AWS Textract) is needed before
     * the content can be meaningfully searched or retrieved.
     */
    ocr_required?: boolean;
    /** GPT token count for this chunk — confirms the chunker hit its target */
    token_count?: number;
    /** Whitespace-delimited word count for quick size estimation */
    word_count?: number;
    /** Web/YouTube parsers: original URL that was ingested */
    source_url?: string;
    /** YouTube parser: 11-character video ID extracted from the URL */
    video_id?: string;
    /**
     * Unique, human-readable chunk identifier.
     * Format: `<sanitised_source_file>_chunk_<NNNN>`
     *
     * Deterministic identifiers allow downstream stages to detect and skip
     * previously-ingested chunks when a source file is re-processed, avoiding
     * duplicate chunks in the document store.
     */
    chunk_id?: string;
    /**
     * The first markdown heading (`#` through `######`) found in this chunk's
     * content. Populated by the chunker when the chunk opens with a section heading.
     *
     * Stored in frontmatter so that search and retrieval layers can surface
     * contextual labels without loading the full chunk body — useful for building
     * navigation UIs and for filtering chunks by topic.
     */
    section_title?: string;
    /**
     * Name of the parser class that processed the source document.
     * Set by the ingestion orchestrator (index.ts) after routing, not by parsers
     * themselves, so the router remains the single source of truth on parser
     * selection. Enables parser-specific filtering and debugging.
     */
    parser_used?: string;
    /**
     * Confidence score in the range 0.0–1.0 expressing how reliably text was
     * extracted from this source.
     *
     *   1.0   = clean native text (digital PDF, structured DOCX/PPTX, VTT)
     *   0.5–0.9 = degraded (truncated web page, sparse transcript)
     *   < 0.5 = low quality (scanned PDF, near-empty extraction)
     *   0.0   = parse failure
     *
     * Decision: Include confidence at the chunk level (not just in the manifest)
     * so that retrieval pipelines can weight or exclude low-confidence chunks
     * without consulting a separate manifest file at query time.
     */
    confidence_score?: number;
    /** DB UUID of the parent document record */
    db_document_id?: string;
    /** DB UUID of the document_version record for this ingest run */
    db_version_id?: string;
    /** DB UUID of this specific chunk row */
    db_chunk_id?: string;
    /** Monotonically increasing version number assigned by the DB on each re-ingest */
    version?: number;
    /** True when semantic embedding-based merging was used for chunking */
    semantic_chunked?: boolean;
    /** Number of images extracted from the source document (set on chunk 0 only) */
    images_extracted?: number;
}
/** What each parser returns before chunking */
export interface ParsedDocument {
    content: string;
    metadata: Omit<IngestMetadata, 'chunk_index' | 'total_chunks'>;
}
/** A single chunk ready to be persisted */
export interface ChunkedDocument {
    content: string;
    metadata: IngestMetadata;
}
export interface IngestOptions {
    project_id: string;
    client_id: string;
    /** Directory to write .md output files (default: ./documents) */
    output_dir?: string;
    /** Whisper model ID (default: whisper-1) */
    whisper_model?: string;
    /** Target tokens per chunk (default: 1750) */
    chunk_target_tokens?: number;
    /** Overlap fraction 0–1 (default: 0.12) */
    chunk_overlap_pct?: number;
    /** Override for OpenAI API key (falls back to OPENAI_API_KEY env var) */
    openai_api_key?: string;
    /** Neon/Postgres connection string (falls back to process.env.DATABASE_URL) */
    database_url?: string;
    /** When true, skip all DB writes — filesystem-only mode (default: false) */
    skip_db?: boolean;
    /** When true, use embedding-based section merging instead of heading-only chunking (default: false) */
    semantic_chunking?: boolean;
    /** When true, extract images from PDF/DOCX/PPTX and describe them via AI (default: false) */
    extract_images?: boolean;
    /** GPT-4o model variant for image descriptions (default: 'gpt-4o') */
    vision_model?: string;
}
export interface IngestResult {
    success: boolean;
    source: string;
    source_type: SourceType;
    chunks_written: number;
    output_paths: string[];
    parse_status: ParseStatus;
    warnings?: string[];
    error?: string;
    /** DB row UUIDs for the inserted chunks (when DB write succeeds) */
    db_chunk_ids?: string[];
    /** DB document UUID */
    db_document_id?: string;
    /** Version number assigned by this ingest run */
    version?: number;
    /** Number of images extracted from this source */
    images_extracted?: number;
}
/** Interface every parser must implement */
export interface Parser {
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
export type ParserFactory = () => Parser;
/**
 * One entry in the parse status manifest — one per ingested source file.
 *
 * The manifest captures the same information as IngestResult but is persisted
 * to disk so operators can audit pipeline health after the process exits,
 * without relying on console output or in-memory state.
 */
export interface ManifestEntry {
    source: string;
    source_type: SourceType;
    parse_status: ParseStatus;
    chunks_written: number;
    output_paths: string[];
    warnings?: string[];
    error?: string;
    ingested_at: string;
}
/**
 * An image extracted from a source document during parsing.
 * Carries everything needed to write the image to disk and insert a DB row.
 */
export interface ImageRecord {
    source_file: string;
    /** Derived filename used on disk, e.g. "report_img_001.png" */
    image_filename: string;
    /** Absolute path where the image was written */
    fs_path: string;
    mime_type: string;
    /** Page number (PDF) or slide index (PPTX) — undefined for DOCX */
    page_or_slide?: number;
    /** GPT-4o Vision description of the image */
    ai_description?: string;
    project_id: string;
    client_id: string;
}
/** Options for narrowing a vector similarity search */
export interface VectorSearchOptions {
    project_id?: string;
    client_id?: string;
    source_type?: SourceType;
    /** Max results to return (default: 10) */
    limit?: number;
    /** Minimum cosine similarity 0.0–1.0 (default: 0.0) */
    similarity_threshold?: number;
    /** When true, only return chunks from the latest ingest of each document (default: true) */
    is_latest?: boolean;
}
/** One result from a chunk vector similarity search */
export interface VectorSearchResult {
    chunk_id: string;
    db_id: string;
    content: string;
    section_title?: string;
    source_file: string;
    source_type: string;
    project_id: string;
    /** Cosine similarity score 0.0–1.0 (higher = more relevant) */
    similarity: number;
    version: number;
    /** Absolute path to the .md file on disk (if written) */
    md_file_path?: string;
}
/** One result from an image description vector similarity search */
export interface ImageSearchResult {
    db_id: string;
    source_file: string;
    image_filename: string;
    fs_path: string;
    ai_description: string;
    /** Cosine similarity score 0.0–1.0 */
    similarity: number;
    version: number;
}
/**
 * Top-level parse status manifest written after each `ingestBatch()` call.
 *
 * Decision: JSON over Markdown.
 * Manifests are consumed programmatically — by retry scripts, monitoring
 * dashboards, and the next pipeline stage — not read by humans. JSON is
 * machine-readable without a parser, schema-validatable, and diff-friendly
 * in version control.
 *
 * The manifest is written to `<output_dir>/<project_id>/manifest.json` so
 * it lives alongside the chunk files it describes.
 */
export interface ParseManifest {
    project_id: string;
    client_id: string;
    generated_at: string;
    total_files: number;
    success_count: number;
    partial_count: number;
    failed_count: number;
    entries: ManifestEntry[];
}
//# sourceMappingURL=types.d.ts.map