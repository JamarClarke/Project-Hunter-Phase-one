/**
 * db/search.ts — Vector similarity search API
 *
 * Embeds the query text, then queries pgvector for the nearest neighbours
 * using cosine distance (<=> operator). Results are ranked by descending
 * cosine similarity (1 - cosine_distance).
 *
 * The HNSW index on ingestion.chunks.embedding and ingestion.images.embedding
 * makes these queries sub-millisecond even at millions of rows.
 *
 * Usage from external code:
 *   import { search, searchImages, searchAll } from './db/search';
 *   const results = await search("pricing model assumptions", { project_id: "proj_1" }, apiKey);
 */

import { Pool } from 'pg';
import pgvector from 'pgvector/pg';
import { embedText } from '../embeddings';
import { getPool } from './client';
import { VectorSearchOptions, VectorSearchResult, ImageSearchResult } from '../types';

function resolvePool(dbUrl?: string): Pool {
  return getPool(dbUrl);
}

/**
 * Search chunks by semantic similarity to the query string.
 *
 * @param query    Natural language query
 * @param options  Filters: project_id, client_id, source_type, limit, threshold, is_latest
 * @param apiKey   OpenAI API key for query embedding
 * @param dbUrl    Optional Postgres URL override (falls back to DATABASE_URL env var)
 */
export async function search(
  query: string,
  options: VectorSearchOptions,
  apiKey: string,
  dbUrl?: string,
): Promise<VectorSearchResult[]> {
  const pool = resolvePool(dbUrl);
  const embedding = await embedText(query, apiKey);
  const vectorSql = pgvector.toSql(embedding);

  const limit = options.limit ?? 10;
  const threshold = options.similarity_threshold ?? 0.0;
  const isLatest = options.is_latest !== false; // default true

  const result = await pool.query<{
    db_id: string;
    chunk_id: string;
    content: string;
    section_title: string | null;
    source_file: string;
    source_type: string;
    project_id: string;
    version: number;
    md_file_path: string | null;
    similarity: number;
  }>(
    `SELECT
       c.id           AS db_id,
       c.chunk_id,
       c.content,
       c.section_title,
       d.source_file,
       d.source_type,
       d.project_id,
       dv.version,
       c.md_file_path,
       1 - (c.embedding <=> $1::vector) AS similarity
     FROM ingestion.chunks c
     JOIN ingestion.documents d         ON c.document_id = d.id
     JOIN ingestion.document_versions dv ON c.version_id  = dv.id
     WHERE c.embedding IS NOT NULL
       AND ($2::text IS NULL OR d.project_id = $2)
       AND ($3::text IS NULL OR d.client_id  = $3)
       AND ($4::text IS NULL OR d.source_type = $4)
       AND ($5::boolean IS FALSE OR c.is_latest = true)
       AND 1 - (c.embedding <=> $1::vector) >= $6
     ORDER BY c.embedding <=> $1::vector
     LIMIT $7`,
    [
      vectorSql,
      options.project_id ?? null,
      options.client_id ?? null,
      options.source_type ?? null,
      isLatest,
      threshold,
      limit,
    ],
  );

  return result.rows.map((r) => ({
    chunk_id: r.chunk_id,
    db_id: r.db_id,
    content: r.content,
    section_title: r.section_title ?? undefined,
    source_file: r.source_file,
    source_type: r.source_type,
    project_id: r.project_id,
    similarity: Number(r.similarity),
    version: r.version,
    md_file_path: r.md_file_path ?? undefined,
  }));
}

/**
 * Search extracted image descriptions by semantic similarity.
 * Returns images whose AI descriptions best match the query.
 *
 * @param query    Natural language query (e.g. "bar chart showing revenue growth")
 * @param options  Same filter options as search()
 * @param apiKey   OpenAI API key for query embedding
 * @param dbUrl    Optional Postgres URL override
 */
export async function searchImages(
  query: string,
  options: VectorSearchOptions,
  apiKey: string,
  dbUrl?: string,
): Promise<ImageSearchResult[]> {
  const pool = resolvePool(dbUrl);
  const embedding = await embedText(query, apiKey);
  const vectorSql = pgvector.toSql(embedding);

  const limit = options.limit ?? 10;
  const threshold = options.similarity_threshold ?? 0.0;
  const isLatest = options.is_latest !== false;

  const result = await pool.query<{
    db_id: string;
    source_file: string;
    image_filename: string;
    fs_path: string;
    ai_description: string;
    version: number;
    similarity: number;
  }>(
    `SELECT
       i.id            AS db_id,
       d.source_file,
       i.image_filename,
       i.fs_path,
       i.ai_description,
       dv.version,
       1 - (i.embedding <=> $1::vector) AS similarity
     FROM ingestion.images i
     JOIN ingestion.documents d          ON i.document_id = d.id
     JOIN ingestion.document_versions dv ON i.version_id  = dv.id
     WHERE i.embedding IS NOT NULL
       AND i.ai_description IS NOT NULL
       AND ($2::text IS NULL OR d.project_id = $2)
       AND ($3::text IS NULL OR d.client_id  = $3)
       AND ($4::text IS NULL OR d.source_type = $4)
       AND ($5::boolean IS FALSE OR i.is_latest = true)
       AND 1 - (i.embedding <=> $1::vector) >= $6
     ORDER BY i.embedding <=> $1::vector
     LIMIT $7`,
    [
      vectorSql,
      options.project_id ?? null,
      options.client_id ?? null,
      options.source_type ?? null,
      isLatest,
      threshold,
      limit,
    ],
  );

  return result.rows.map((r) => ({
    db_id: r.db_id,
    source_file: r.source_file,
    image_filename: r.image_filename,
    fs_path: r.fs_path,
    ai_description: r.ai_description,
    similarity: Number(r.similarity),
    version: r.version,
  }));
}

/**
 * Run chunk and image searches in parallel and return both result sets.
 * Useful for the proposal generation stage that needs both text and visual context.
 *
 * @param query    Natural language query
 * @param options  Shared filter options
 * @param apiKey   OpenAI API key
 * @param dbUrl    Optional Postgres URL override
 */
export async function searchAll(
  query: string,
  options: VectorSearchOptions,
  apiKey: string,
  dbUrl?: string,
): Promise<{ chunks: VectorSearchResult[]; images: ImageSearchResult[] }> {
  const [chunks, images] = await Promise.all([
    search(query, options, apiKey, dbUrl),
    searchImages(query, options, apiKey, dbUrl),
  ]);
  return { chunks, images };
}
