"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.embedText = embedText;
exports.embedBatch = embedBatch;
const openai_1 = __importDefault(require("openai"));
const gpt_tokenizer_1 = require("gpt-tokenizer");
const DEFAULT_MODEL = process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';
const MAX_TOKENS = 8000; // leave 192-token headroom below the 8192-token limit
/** Truncate text to MAX_TOKENS to avoid API hard errors */
function truncateToTokenLimit(text) {
    const tokens = (0, gpt_tokenizer_1.encode)(text);
    if (tokens.length <= MAX_TOKENS)
        return text;
    // Approximate character count for the token limit (4 chars ≈ 1 token)
    return text.slice(0, MAX_TOKENS * 4);
}
/**
 * Embed a single text string and return the embedding vector.
 *
 * @param text     Input text to embed
 * @param apiKey   OpenAI API key
 * @param model    Embedding model ID (default: text-embedding-3-small)
 * @returns        Array of floats (length = model dimensionality)
 */
async function embedText(text, apiKey, model = DEFAULT_MODEL) {
    const client = new openai_1.default({ apiKey });
    const response = await client.embeddings.create({
        model,
        input: truncateToTokenLimit(text),
    });
    return response.data[0].embedding;
}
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
async function embedBatch(texts, apiKey, model = DEFAULT_MODEL) {
    if (texts.length === 0)
        return [];
    const client = new openai_1.default({ apiKey });
    const response = await client.embeddings.create({
        model,
        input: texts.map(truncateToTokenLimit),
    });
    // Sort by index in case the API returns them out of order (rare but possible)
    return response.data
        .sort((a, b) => a.index - b.index)
        .map((d) => d.embedding);
}
//# sourceMappingURL=embeddings.js.map