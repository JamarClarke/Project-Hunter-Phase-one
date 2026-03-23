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
import { VectorSearchOptions, VectorSearchResult, ImageSearchResult } from '../types';
/**
 * Search chunks by semantic similarity to the query string.
 *
 * @param query    Natural language query
 * @param options  Filters: project_id, client_id, source_type, limit, threshold, is_latest
 * @param apiKey   OpenAI API key for query embedding
 * @param dbUrl    Optional Postgres URL override (falls back to DATABASE_URL env var)
 */
export declare function search(query: string, options: VectorSearchOptions, apiKey: string, dbUrl?: string): Promise<VectorSearchResult[]>;
/**
 * Search extracted image descriptions by semantic similarity.
 * Returns images whose AI descriptions best match the query.
 *
 * @param query    Natural language query (e.g. "bar chart showing revenue growth")
 * @param options  Same filter options as search()
 * @param apiKey   OpenAI API key for query embedding
 * @param dbUrl    Optional Postgres URL override
 */
export declare function searchImages(query: string, options: VectorSearchOptions, apiKey: string, dbUrl?: string): Promise<ImageSearchResult[]>;
/**
 * Run chunk and image searches in parallel and return both result sets.
 * Useful for the proposal generation stage that needs both text and visual context.
 *
 * @param query    Natural language query
 * @param options  Shared filter options
 * @param apiKey   OpenAI API key
 * @param dbUrl    Optional Postgres URL override
 */
export declare function searchAll(query: string, options: VectorSearchOptions, apiKey: string, dbUrl?: string): Promise<{
    chunks: VectorSearchResult[];
    images: ImageSearchResult[];
}>;
//# sourceMappingURL=search.d.ts.map