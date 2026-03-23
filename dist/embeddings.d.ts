/**
 * embeddings.ts — OpenAI Embeddings wrapper
 *
 * All embedding calls in the pipeline route through here so there is a single
 * place to swap the model, add caching, or instrument latency.
 *
 * Model: text-embedding-3-small (1536 dims) by default.
 *   - 5× cheaper than text-embedding-3-large
 *   - Outperforms text-embedding-ada-002 on MTEB benchmarks
 *   - 8192-token context window (chunks are capped at ~1750 tokens)
 *   - 1536 dims fits pgvector's HNSW index without memory pressure
 *
 * Token truncation: chunks should already be within the 8192-token limit, but
 * we truncate to 8000 tokens as a safety guard before sending to the API to
 * avoid hard errors on oversized inputs.
 */
/**
 * Embed a single text string and return the embedding vector.
 *
 * @param text     Input text to embed
 * @param apiKey   OpenAI API key
 * @param model    Embedding model ID (default: text-embedding-3-small)
 * @returns        Array of floats (length = model dimensionality)
 */
export declare function embedText(text: string, apiKey: string, model?: string): Promise<number[]>;
/**
 * Embed multiple texts in a single API call (batch efficiency).
 *
 * OpenAI's embeddings endpoint accepts an array of strings and returns
 * embeddings in the same order. This avoids N round-trips when embedding
 * all chunks of a document.
 *
 * @param texts    Array of texts to embed (all truncated to MAX_TOKENS)
 * @param apiKey   OpenAI API key
 * @param model    Embedding model ID (default: text-embedding-3-small)
 * @returns        Parallel array of embedding vectors
 */
export declare function embedBatch(texts: string[], apiKey: string, model?: string): Promise<number[][]>;
//# sourceMappingURL=embeddings.d.ts.map