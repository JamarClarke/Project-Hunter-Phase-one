"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.closePool = exports.getPool = exports.searchAll = exports.searchImages = exports.search = exports.saveProjectEntry = exports.saveManifest = exports.save = exports.chunkSemantic = exports.chunk = exports.registerParser = void 0;
exports.ingest = ingest;
exports.ingestBatch = ingestBatch;
require("dotenv/config");
const path_1 = __importDefault(require("path"));
const router_1 = require("./router");
const chunker_1 = require("./chunker");
const semantic_chunker_1 = require("./semantic-chunker");
const store_1 = require("./store");
const extractor_1 = require("./images/extractor");
const client_1 = require("./db/client");
const schema_1 = require("./db/schema");
const documents_1 = require("./db/documents");
const chunks_1 = require("./db/chunks");
const images_1 = require("./db/images");
const embeddings_1 = require("./embeddings");
var router_2 = require("./router");
Object.defineProperty(exports, "registerParser", { enumerable: true, get: function () { return router_2.registerParser; } });
var chunker_2 = require("./chunker");
Object.defineProperty(exports, "chunk", { enumerable: true, get: function () { return chunker_2.chunk; } });
var semantic_chunker_2 = require("./semantic-chunker");
Object.defineProperty(exports, "chunkSemantic", { enumerable: true, get: function () { return semantic_chunker_2.chunkSemantic; } });
var store_2 = require("./store");
Object.defineProperty(exports, "save", { enumerable: true, get: function () { return store_2.save; } });
Object.defineProperty(exports, "saveManifest", { enumerable: true, get: function () { return store_2.saveManifest; } });
Object.defineProperty(exports, "saveProjectEntry", { enumerable: true, get: function () { return store_2.saveProjectEntry; } });
var search_1 = require("./db/search");
Object.defineProperty(exports, "search", { enumerable: true, get: function () { return search_1.search; } });
Object.defineProperty(exports, "searchImages", { enumerable: true, get: function () { return search_1.searchImages; } });
Object.defineProperty(exports, "searchAll", { enumerable: true, get: function () { return search_1.searchAll; } });
var client_2 = require("./db/client");
Object.defineProperty(exports, "getPool", { enumerable: true, get: function () { return client_2.getPool; } });
Object.defineProperty(exports, "closePool", { enumerable: true, get: function () { return client_2.closePool; } });
// ---------------------------------------------------------------------------
// Defaults (overridable per-call via IngestOptions)
// ---------------------------------------------------------------------------
const DEFAULTS = {
    output_dir: process.env.OUTPUT_DIR ?? './documents',
    chunk_target_tokens: 1750,
    chunk_overlap_pct: 0.12,
};
// Track whether schema init has run this process lifetime
let schemaInitialized = false;
/** Ensure the pgvector schema exists. Safe to call multiple times. */
async function maybeInitSchema(dbUrl) {
    if (schemaInitialized)
        return;
    const pool = (0, client_1.getPool)(dbUrl);
    await (0, schema_1.ensureSchema)(pool);
    schemaInitialized = true;
}
// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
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
async function ingest(source, options) {
    const opts = { ...DEFAULTS, ...options };
    const apiKey = opts.openai_api_key ?? process.env.OPENAI_API_KEY ?? '';
    const dbUrl = opts.database_url ?? process.env.DATABASE_URL;
    const useDb = !opts.skip_db && Boolean(dbUrl);
    const outputDir = path_1.default.resolve(opts.output_dir);
    const projectDir = path_1.default.join(outputDir, sanitize(opts.project_id));
    let detectedType = 'unknown';
    const extraWarnings = [];
    try {
        // Step 1: Route
        const routeResult = (0, router_1.route)(source);
        detectedType = routeResult.detectedType;
        // Step 2: Parse
        const parsed = await routeResult.parser.parse(source, opts);
        // Step 3: Inject parser_used
        parsed.metadata.parser_used = routeResult.parser.constructor.name;
        // Step 4: Image extraction (PDF, DOCX, PPTX only, if enabled)
        let imageRecords = [];
        const isFileSource = !source.startsWith('http://') && !source.startsWith('https://');
        if (opts.extract_images && isFileSource && apiKey) {
            try {
                imageRecords = await (0, extractor_1.extractImages)(source, parsed.metadata.source_type, projectDir, apiKey, opts.project_id, opts.client_id, opts.vision_model);
                if (imageRecords.length > 0) {
                    const imageMarkdown = (0, extractor_1.buildImageMarkdown)(imageRecords);
                    parsed.content = parsed.content + imageMarkdown;
                    // Record count on metadata so it flows into chunk 0's frontmatter
                    parsed.metadata.images_extracted = imageRecords.length;
                }
            }
            catch (imgErr) {
                const msg = imgErr instanceof Error ? imgErr.message : String(imgErr);
                extraWarnings.push(`Image extraction failed: ${msg}`);
            }
        }
        // Step 5: Chunk (semantic or heading-boundary)
        let chunks;
        if (opts.semantic_chunking && apiKey) {
            chunks = await (0, semantic_chunker_1.chunkSemantic)(parsed, apiKey, opts.chunk_target_tokens, opts.chunk_overlap_pct);
        }
        else {
            chunks = (0, chunker_1.chunk)(parsed, opts.chunk_target_tokens, opts.chunk_overlap_pct);
        }
        // Pre-compute warnings from parsing/image extraction (needed for version_params)
        const parsedWarnings = parsed.metadata.warnings ?? [];
        const allExtraWarnings = [...extraWarnings];
        // Step 6a: [Optional] DB document upsert BEFORE saving .md files so that
        //           the version number and document_id appear in chunk YAML frontmatter.
        let dbDocumentId;
        let dbVersionNumber;
        let dbVersionId;
        if (useDb) {
            try {
                await maybeInitSchema(dbUrl);
                const pool = (0, client_1.getPool)(dbUrl);
                const docResult = await (0, documents_1.upsertDocument)(pool, {
                    project_id: opts.project_id,
                    client_id: opts.client_id,
                    source_file: path_1.default.basename(source),
                    source_type: parsed.metadata.source_type,
                    version_params: {
                        parse_status: parsed.metadata.parse_status,
                        warnings: parsedWarnings.length || allExtraWarnings.length
                            ? [...parsedWarnings, ...allExtraWarnings]
                            : undefined,
                        parser_used: parsed.metadata.parser_used,
                        confidence_score: parsed.metadata.confidence_score,
                        ocr_required: parsed.metadata.ocr_required,
                    },
                });
                dbDocumentId = docResult.document_id;
                dbVersionNumber = docResult.version;
                dbVersionId = docResult.version_id;
                // Inject DB identity into every chunk so it appears in YAML frontmatter
                for (const c of chunks) {
                    c.metadata.db_document_id = dbDocumentId;
                    c.metadata.version = dbVersionNumber;
                }
            }
            catch (dbUpsertErr) {
                const msg = dbUpsertErr instanceof Error ? dbUpsertErr.message : String(dbUpsertErr);
                allExtraWarnings.push(`DB write failed: ${msg}`);
            }
        }
        // Step 6b: Save .md files (version in frontmatter when DB upsert succeeded)
        // Use the resolved absolute outputDir so stored paths are stable regardless of CWD
        const outputPaths = await (0, store_1.save)(chunks, outputDir);
        // Step 6c: Update filesystem project registry (best-effort, never blocks)
        (0, store_1.saveProjectEntry)(opts.project_id, opts.client_id, outputDir).catch(() => undefined);
        // Assemble base result (filesystem is always the source of truth)
        const warnings = [...parsedWarnings, ...allExtraWarnings];
        const result = {
            success: parsed.metadata.parse_status !== 'failed',
            source,
            source_type: parsed.metadata.source_type,
            chunks_written: outputPaths.length,
            output_paths: outputPaths,
            parse_status: parsed.metadata.parse_status,
            images_extracted: imageRecords.length > 0 ? imageRecords.length : undefined,
            ...(dbDocumentId && { db_document_id: dbDocumentId }),
            ...(dbVersionNumber !== undefined && { version: dbVersionNumber }),
        };
        if (warnings.length)
            result.warnings = warnings;
        // Step 7: Remaining DB ops — chunks, embeddings, images (best-effort)
        if (useDb && dbDocumentId && dbVersionId) {
            try {
                const pool = (0, client_1.getPool)(dbUrl);
                // 7a: Insert chunks (embedding = NULL, filled below)
                const chunkRowIds = await (0, chunks_1.saveChunksToDB)(pool, chunks, dbVersionId, dbDocumentId, outputPaths);
                result.db_chunk_ids = chunkRowIds;
                // 7b: Embed all chunk content in one batch call, then update each row
                if (apiKey && chunkRowIds.length > 0) {
                    try {
                        const embeddings = await (0, embeddings_1.embedBatch)(chunks.map((c) => c.content), apiKey);
                        await Promise.all(chunkRowIds.map((rowId, i) => (0, chunks_1.updateChunkEmbedding)(pool, rowId, embeddings[i])));
                    }
                    catch (embedErr) {
                        const msg = embedErr instanceof Error ? embedErr.message : String(embedErr);
                        (result.warnings ??= []).push(`Chunk embedding failed: ${msg}`);
                    }
                }
                // 7c: Insert image records and embed their descriptions
                if (imageRecords.length > 0 && apiKey) {
                    for (const img of imageRecords) {
                        try {
                            const imageRowId = await (0, images_1.saveImageToDB)(pool, img, dbVersionId, dbDocumentId);
                            if (img.ai_description) {
                                const imgEmbedding = await (0, embeddings_1.embedText)(img.ai_description, apiKey);
                                await (0, images_1.updateImageEmbedding)(pool, imageRowId, imgEmbedding);
                            }
                        }
                        catch (imgDbErr) {
                            const msg = imgDbErr instanceof Error ? imgDbErr.message : String(imgDbErr);
                            (result.warnings ??= []).push(`Image DB write failed (${img.image_filename}): ${msg}`);
                        }
                    }
                }
            }
            catch (dbErr) {
                const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
                (result.warnings ??= []).push(`DB write failed (chunks/images): ${msg}`);
            }
        }
        return result;
    }
    catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        return {
            success: false,
            source,
            source_type: detectedType,
            chunks_written: 0,
            output_paths: [],
            parse_status: 'failed',
            error,
        };
    }
}
/** Sanitise a string for use as a directory name */
function sanitize(name) {
    return name.replace(/[^a-zA-Z0-9_\-.]/g, '_').slice(0, 120);
}
/**
 * Ingest multiple sources with bounded concurrency, then write a manifest.
 *
 * @param sources      Array of file paths or URLs
 * @param options      Shared IngestOptions (project_id, client_id, etc.)
 * @param concurrency  Max simultaneous ingestion jobs (default: 3)
 */
async function ingestBatch(sources, options, concurrency = 3) {
    const results = [];
    for (let i = 0; i < sources.length; i += concurrency) {
        const batch = sources.slice(i, i + concurrency);
        const batchResults = await Promise.all(batch.map((s) => ingest(s, options)));
        results.push(...batchResults);
    }
    const opts = { ...DEFAULTS, ...options };
    const manifestPath = await (0, store_1.saveManifest)(results, {
        project_id: options.project_id,
        client_id: options.client_id,
        output_dir: opts.output_dir,
    });
    return { results, manifestPath };
}
// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------
if (require.main === module) {
    const [, , source, projectId, clientId] = process.argv;
    if (!source) {
        console.error('Usage: ts-node src/index.ts <file-or-url> [project_id] [client_id]\n' +
            'Examples:\n' +
            '  ts-node src/index.ts ./report.pdf proj_abc client_xyz\n' +
            '  ts-node src/index.ts ./transcript.vtt proj_abc client_xyz\n' +
            '  ts-node src/index.ts https://youtu.be/dQw4w9WgXcQ proj_abc client_xyz\n' +
            '  ts-node src/index.ts https://example.com/article proj_abc client_xyz');
        process.exit(1);
    }
    ingest(source, {
        project_id: projectId ?? process.env.DEFAULT_PROJECT_ID ?? 'proj_default',
        client_id: clientId ?? process.env.DEFAULT_CLIENT_ID ?? 'client_default',
    }).then((result) => {
        console.log(JSON.stringify(result, null, 2));
        if (!result.success)
            process.exit(1);
    });
}
//# sourceMappingURL=index.js.map