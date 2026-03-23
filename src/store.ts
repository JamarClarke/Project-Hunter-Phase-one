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

import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import { ChunkedDocument, ParseManifest, IngestResult } from './types';

interface ProjectEntry {
  project_id: string;
  client_id: string;
  created_at: string;
  updated_at: string;
  source_count: number;
}

const DEFAULT_OUTPUT_DIR = './documents';

/**
 * Sanitise a string for use as a directory or file name component.
 *
 * Replaces any character that is not alphanumeric, underscore, hyphen, or
 * period with an underscore, then caps length at 120 characters. This keeps
 * names filesystem-safe across Windows, macOS, and Linux without losing the
 * human-readable portion of the original name.
 */
function sanitize(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-.]/g, '_').slice(0, 120);
}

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
export async function save(
  chunks: ChunkedDocument[],
  outputDir = DEFAULT_OUTPUT_DIR,
): Promise<string[]> {
  const written: string[] = [];

  for (const { content, metadata } of chunks) {
    // Create the project-scoped subdirectory if it does not already exist.
    // Using { recursive: true } avoids a race condition when multiple ingestion
    // jobs run concurrently for the same project.
    const projectDir = path.join(outputDir, sanitize(metadata.project_id));
    await fs.mkdir(projectDir, { recursive: true });

    // Derive the output filename from the source file's base name (no extension)
    // and the zero-padded chunk index. Zero-padding to 4 digits keeps filenames
    // lexicographically ordered, which simplifies shell-based batch operations.
    const base = sanitize(
      path.basename(metadata.source_file, path.extname(metadata.source_file)),
    );
    const padded = String(metadata.chunk_index).padStart(4, '0');
    const filePath = path.join(projectDir, `${base}_chunk_${padded}.md`);

    // Serialise metadata as YAML. lineWidth: -1 disables line wrapping so that
    // long warning strings don't produce hard-to-parse multi-line YAML scalars.
    const frontmatter = yaml.dump(metadata, { lineWidth: -1, quotingType: '"' }).trim();
    await fs.writeFile(filePath, `---\n${frontmatter}\n---\n\n${content}\n`, 'utf-8');

    written.push(filePath);
  }

  return written;
}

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
export async function saveProjectEntry(
  project_id: string,
  client_id: string,
  outputDir = DEFAULT_OUTPUT_DIR,
): Promise<void> {
  const filePath = path.join(outputDir, 'projects.json');

  let entries: ProjectEntry[] = [];
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    entries = JSON.parse(raw) as ProjectEntry[];
  } catch {
    // File doesn't exist yet — start fresh
  }

  const now = new Date().toISOString();
  const idx = entries.findIndex(
    (e) => e.project_id === project_id && e.client_id === client_id,
  );

  if (idx >= 0) {
    entries[idx].updated_at = now;
    entries[idx].source_count = (entries[idx].source_count ?? 0) + 1;
  } else {
    entries.push({ project_id, client_id, created_at: now, updated_at: now, source_count: 1 });
  }

  // Sort by most recently updated first
  entries.sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(entries, null, 2), 'utf-8');
}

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
export async function saveManifest(
  results: IngestResult[],
  options: {
    project_id: string;
    client_id: string;
    output_dir?: string;
  },
): Promise<string> {
  const outputDir = options.output_dir ?? DEFAULT_OUTPUT_DIR;
  const projectDir = path.join(outputDir, sanitize(options.project_id));
  await fs.mkdir(projectDir, { recursive: true });

  const manifest: ParseManifest = {
    project_id: options.project_id,
    client_id: options.client_id,
    generated_at: new Date().toISOString(),
    total_files: results.length,
    success_count: results.filter((r) => r.parse_status === 'success').length,
    partial_count: results.filter((r) => r.parse_status === 'partial').length,
    failed_count: results.filter((r) => r.parse_status === 'failed').length,
    entries: results.map((r) => ({
      source: r.source,
      source_type: r.source_type,
      parse_status: r.parse_status,
      chunks_written: r.chunks_written,
      output_paths: r.output_paths,
      ingested_at: new Date().toISOString(),
      ...(r.warnings?.length && { warnings: r.warnings }),
      ...(r.error && { error: r.error }),
    })),
  };

  const manifestPath = path.join(projectDir, 'manifest.json');
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
  return manifestPath;
}
