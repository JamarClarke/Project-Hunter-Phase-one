/**
 * db/chunks.ts — Chunk persistence and embedding update
 *
 * Chunks are inserted in a single multi-row batch for efficiency — one SQL
 * round-trip regardless of chunk count. Embeddings are updated separately
 * (after the OpenAI API call completes) so that a slow or failed embedding
 * does not block the DB insert.
 */
import { Pool } from 'pg';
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
export declare function saveChunksToDB(pool: Pool, chunks: ChunkedDocument[], version_id: string, document_id: string, mdPaths: string[]): Promise<string[]>;
/**
 * Set the embedding vector for a single chunk row.
 * Called after the OpenAI embedding API returns so that a failed embed
 * does not block the insert — the row is inserted with embedding=NULL first.
 */
export declare function updateChunkEmbedding(pool: Pool, chunkRowId: string, embedding: number[]): Promise<void>;
//# sourceMappingURL=chunks.d.ts.map