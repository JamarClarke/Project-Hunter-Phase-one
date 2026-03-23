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
import path from 'path';
import { route } from './router';
import { chunk } from './chunker';
import { chunkSemantic } from './semantic-chunker';
import { save, saveManifest, saveProjectEntry } from './store';
import { extractImages, buildImageMarkdown } from './images/extractor';
import { getPool } from './db/client';
import { ensureSchema } from './db/schema';
import { upsertDocument } from './db/documents';
import { saveChunksToDB, updateChunkEmbedding } from './db/chunks';
import { saveImageToDB, updateImageEmbedding } from './db/images';
import { embedBatch, embedText } from './embeddings';
import {
  IngestOptions,
  IngestResult,
  SourceType,
  VectorSearchOptions,
  VectorSearchResult,
  ImageSearchResult,
} from './types';

export { registerParser } from './router';
export { chunk } from './chunker';
export { chunkSemantic } from './semantic-chunker';
export { save, saveManifest, saveProjectEntry } from './store';
export { search, searchImages, searchAll } from './db/search';
export { getPool, closePool } from './db/client';
export type {
  IngestOptions,
  IngestResult,
  Parser,
  ParserFactory,
  ChunkedDocument,
  ParsedDocument,
  IngestMetadata,
  SourceType,
  ParseStatus,
  ManifestEntry,
  ParseManifest,
  ImageRecord,
  VectorSearchOptions,
  VectorSearchResult,
  ImageSearchResult,
} from './types';

// ---------------------------------------------------------------------------
// Defaults (overridable per-call via IngestOptions)
// ---------------------------------------------------------------------------

const DEFAULTS = {
  output_dir: process.env.OUTPUT_DIR ?? './documents',
  chunk_target_tokens: 1750,
  chunk_overlap_pct: 0.12,
} as const;

// Track whether schema init has run this process lifetime
let schemaInitialized = false;

/** Ensure the pgvector schema exists. Safe to call multiple times. */
async function maybeInitSchema(dbUrl?: string): Promise<void> {
  if (schemaInitialized) return;
  const pool = getPool(dbUrl);
  await ensureSchema(pool);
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
export async function ingest(source: string, options: IngestOptions): Promise<IngestResult> {
  const opts = { ...DEFAULTS, ...options };
  const apiKey = opts.openai_api_key ?? process.env.OPENAI_API_KEY ?? '';
  const dbUrl = opts.database_url ?? process.env.DATABASE_URL;
  const useDb = !opts.skip_db && Boolean(dbUrl);
  const outputDir = path.resolve(opts.output_dir);
  const projectDir = path.join(outputDir, sanitize(opts.project_id));

  let detectedType: string = 'unknown';
  const extraWarnings: string[] = [];

  try {
    // Step 1: Route
    const routeResult = route(source);
    detectedType = routeResult.detectedType;

    // Step 2: Parse
    const parsed = await routeResult.parser.parse(source, opts);

    // Step 3: Inject parser_used
    parsed.metadata.parser_used = routeResult.parser.constructor.name;

    // Step 4: Image extraction (PDF, DOCX, PPTX only, if enabled)
    let imageRecords: import('./types').ImageRecord[] = [];
    const isFileSource = !source.startsWith('http://') && !source.startsWith('https://');

    if (opts.extract_images && isFileSource && apiKey) {
      try {
        imageRecords = await extractImages(
          source,
          parsed.metadata.source_type,
          projectDir,
          apiKey,
          opts.project_id,
          opts.client_id,
          opts.vision_model,
        );
        if (imageRecords.length > 0) {
          const imageMarkdown = buildImageMarkdown(imageRecords);
          parsed.content = parsed.content + imageMarkdown;
          // Record count on metadata so it flows into chunk 0's frontmatter
          parsed.metadata.images_extracted = imageRecords.length;
        }
      } catch (imgErr) {
        const msg = imgErr instanceof Error ? imgErr.message : String(imgErr);
        extraWarnings.push(`Image extraction failed: ${msg}`);
      }
    }

    // Step 5: Chunk (semantic or heading-boundary)
    let chunks: import('./types').ChunkedDocument[];
    if (opts.semantic_chunking && apiKey) {
      chunks = await chunkSemantic(parsed, apiKey, opts.chunk_target_tokens, opts.chunk_overlap_pct);
    } else {
      chunks = chunk(parsed, opts.chunk_target_tokens, opts.chunk_overlap_pct);
    }

    // Pre-compute warnings from parsing/image extraction (needed for version_params)
    const parsedWarnings: string[] = (parsed.metadata.warnings as string[] | undefined) ?? [];
    const allExtraWarnings: string[] = [...extraWarnings];

    // Step 6a: [Optional] DB document upsert BEFORE saving .md files so that
    //           the version number and document_id appear in chunk YAML frontmatter.
    let dbDocumentId: string | undefined;
    let dbVersionNumber: number | undefined;
    let dbVersionId: string | undefined;

    if (useDb) {
      try {
        await maybeInitSchema(dbUrl);
        const pool = getPool(dbUrl);

        const docResult = await upsertDocument(pool, {
          project_id: opts.project_id,
          client_id: opts.client_id,
          source_file: path.basename(source),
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
      } catch (dbUpsertErr) {
        const msg = dbUpsertErr instanceof Error ? dbUpsertErr.message : String(dbUpsertErr);
        allExtraWarnings.push(`DB write failed: ${msg}`);
      }
    }

    // Step 6b: Save .md files (version in frontmatter when DB upsert succeeded)
    // Use the resolved absolute outputDir so stored paths are stable regardless of CWD
    const outputPaths = await save(chunks, outputDir);

    // Step 6c: Update filesystem project registry (best-effort, never blocks)
    saveProjectEntry(opts.project_id, opts.client_id, outputDir).catch(() => undefined);

    // Assemble base result (filesystem is always the source of truth)
    const warnings = [...parsedWarnings, ...allExtraWarnings];
    const result: IngestResult = {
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
    if (warnings.length) result.warnings = warnings;

    // Step 7: Remaining DB ops — chunks, embeddings, images (best-effort)
    if (useDb && dbDocumentId && dbVersionId) {
      try {
        const pool = getPool(dbUrl);

        // 7a: Insert chunks (embedding = NULL, filled below)
        const chunkRowIds = await saveChunksToDB(
          pool,
          chunks,
          dbVersionId,
          dbDocumentId,
          outputPaths,
        );
        result.db_chunk_ids = chunkRowIds;

        // 7b: Embed all chunk content in one batch call, then update each row
        if (apiKey && chunkRowIds.length > 0) {
          try {
            const embeddings = await embedBatch(
              chunks.map((c) => c.content),
              apiKey,
            );
            await Promise.all(
              chunkRowIds.map((rowId, i) =>
                updateChunkEmbedding(pool, rowId, embeddings[i]),
              ),
            );
          } catch (embedErr) {
            const msg = embedErr instanceof Error ? embedErr.message : String(embedErr);
            (result.warnings ??= []).push(`Chunk embedding failed: ${msg}`);
          }
        }

        // 7c: Insert image records and embed their descriptions
        if (imageRecords.length > 0 && apiKey) {
          for (const img of imageRecords) {
            try {
              const imageRowId = await saveImageToDB(pool, img, dbVersionId, dbDocumentId);
              if (img.ai_description) {
                const imgEmbedding = await embedText(img.ai_description, apiKey);
                await updateImageEmbedding(pool, imageRowId, imgEmbedding);
              }
            } catch (imgDbErr) {
              const msg = imgDbErr instanceof Error ? imgDbErr.message : String(imgDbErr);
              (result.warnings ??= []).push(`Image DB write failed (${img.image_filename}): ${msg}`);
            }
          }
        }
      } catch (dbErr) {
        const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
        (result.warnings ??= []).push(`DB write failed (chunks/images): ${msg}`);
      }
    }

    return result;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      source,
      source_type: detectedType as SourceType,
      chunks_written: 0,
      output_paths: [],
      parse_status: 'failed',
      error,
    };
  }
}

/** Sanitise a string for use as a directory name */
function sanitize(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-.]/g, '_').slice(0, 120);
}

/**
 * Ingest multiple sources with bounded concurrency, then write a manifest.
 *
 * @param sources      Array of file paths or URLs
 * @param options      Shared IngestOptions (project_id, client_id, etc.)
 * @param concurrency  Max simultaneous ingestion jobs (default: 3)
 */
export async function ingestBatch(
  sources: string[],
  options: IngestOptions,
  concurrency = 3,
): Promise<{ results: IngestResult[]; manifestPath: string }> {
  const results: IngestResult[] = [];

  for (let i = 0; i < sources.length; i += concurrency) {
    const batch = sources.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map((s) => ingest(s, options)));
    results.push(...batchResults);
  }

  const opts = { ...DEFAULTS, ...options };
  const manifestPath = await saveManifest(results, {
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
    console.error(
      'Usage: ts-node src/index.ts <file-or-url> [project_id] [client_id]\n' +
        'Examples:\n' +
        '  ts-node src/index.ts ./report.pdf proj_abc client_xyz\n' +
        '  ts-node src/index.ts ./transcript.vtt proj_abc client_xyz\n' +
        '  ts-node src/index.ts https://youtu.be/dQw4w9WgXcQ proj_abc client_xyz\n' +
        '  ts-node src/index.ts https://example.com/article proj_abc client_xyz',
    );
    process.exit(1);
  }

  ingest(source, {
    project_id: projectId ?? process.env.DEFAULT_PROJECT_ID ?? 'proj_default',
    client_id: clientId ?? process.env.DEFAULT_CLIENT_ID ?? 'client_default',
  }).then((result) => {
    console.log(JSON.stringify(result, null, 2));
    if (!result.success) process.exit(1);
  });
}
