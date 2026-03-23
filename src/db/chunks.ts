/**
 * db/chunks.ts — Chunk persistence and embedding update
 *
 * Chunks are inserted in a single multi-row batch for efficiency — one SQL
 * round-trip regardless of chunk count. Embeddings are updated separately
 * (after the OpenAI API call completes) so that a slow or failed embedding
 * does not block the DB insert.
 */

import { Pool } from 'pg';
import pgvector from 'pgvector/pg';
import { ChunkedDocument } from '../types';

/**
 * Insert all chunks for one document version into the DB.
 * Returns the UUID of each inserted row, in chunk_index order.
 *
 * Uses unnest() to pass arrays as parameters, turning N inserts into 1 query.
 *
 * @param chunks       ChunkedDocuments from the chunker
 * @param version_id   UUID of the document_versions row for this ingest run
 * @param document_id  UUID of the parent documents row
 * @param mdPaths      Parallel array of .md file paths (same order as chunks)
 */
export async function saveChunksToDB(
  pool: Pool,
  chunks: ChunkedDocument[],
  version_id: string,
  document_id: string,
  mdPaths: string[],
): Promise<string[]> {
  if (chunks.length === 0) return [];

  // Build parallel arrays for each column — unnest() expands them into rows
  const ids_placeholder = chunks.map((_, i) => `$${i * 11 + 1}`);
  // Use unnest approach: pass individual param sets for each chunk
  // For simplicity with pg, use a VALUES list approach
  const values: unknown[] = [];
  const rowPlaceholders: string[] = [];

  chunks.forEach((c, i) => {
    const base = i * 11;
    rowPlaceholders.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`,
    );
    values.push(
      document_id,
      version_id,
      c.metadata.chunk_id ?? `${c.metadata.source_file}_chunk_${c.metadata.chunk_index}`,
      c.metadata.chunk_index,
      c.metadata.total_chunks,
      c.content,
      c.metadata.section_title ?? null,
      c.metadata.token_count ?? null,
      c.metadata.word_count ?? null,
      c.metadata.parse_status,
      mdPaths[i] ?? null,
    );
  });

  // Suppress linter complaint: we deliberately build dynamic SQL here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sql = `
    INSERT INTO ingestion.chunks
      (document_id, version_id, chunk_id, chunk_index, total_chunks,
       content, section_title, token_count, word_count, parse_status, md_file_path)
    VALUES ${rowPlaceholders.join(', ')}
    RETURNING id
  `;

  const result = await pool.query<{ id: string }>(sql, values);
  return result.rows.map((r) => r.id);
}

/**
 * Set the embedding vector for a single chunk row.
 * Called after the OpenAI embedding API returns so that a failed embed
 * does not block the insert — the row is inserted with embedding=NULL first.
 */
export async function updateChunkEmbedding(
  pool: Pool,
  chunkRowId: string,
  embedding: number[],
): Promise<void> {
  await pool.query(
    `UPDATE ingestion.chunks SET embedding = $1 WHERE id = $2`,
    [pgvector.toSql(embedding), chunkRowId],
  );
}
