"use strict";
/**
 * semantic-chunker.ts — Embedding-based semantic section merging
 *
 * Augments the heading-boundary chunker with cosine similarity analysis:
 * sections that are topically similar (similarity >= MERGE_THRESHOLD) are
 * merged into the same chunk rather than split at the heading boundary.
 *
 * This produces chunks that are coherent by topic rather than by document
 * structure alone — useful when authors use many fine-grained headings for
 * a single concept, or when content shifts topics under a shared heading.
 *
 * Algorithm:
 *   1. splitIntoSections() — heading-boundary split (reused from chunker.ts)
 *   2. embedBatch()        — embed all sections in one OpenAI API call
 *   3. Greedy merge        — iterate sections, merge into current bucket if
 *                            similar enough (or bucket is too small), emit
 *                            when budget exhausted or topic changes
 *   4. Oversized sections  — splitByParagraphs() fallback (same as chunk())
 *   5. applyOverlap()      — add overlap tails between chunks
 *   6. Attach metadata     — same fields as chunk() + semantic_chunked: true
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.chunkSemantic = chunkSemantic;
const gpt_tokenizer_1 = require("gpt-tokenizer");
const embeddings_1 = require("./embeddings");
const chunker_1 = require("./chunker");
const DEFAULT_TARGET_TOKENS = 1750;
const DEFAULT_OVERLAP_PCT = 0.12;
/** Cosine similarity threshold above which adjacent sections are merged */
const MERGE_THRESHOLD = 0.75;
/** Minimum tokens before a bucket can be emitted as a standalone chunk.
 *  Below this, we merge regardless of similarity to avoid micro-chunks. */
const MIN_CHUNK_TOKENS = 350;
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Cosine similarity between two equal-length vectors */
function cosineSim(a, b) {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0)
        return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
/** Element-wise mean of a set of equal-length vectors (running centroid) */
function centroid(vectors) {
    if (vectors.length === 0)
        return [];
    const dim = vectors[0].length;
    const result = new Array(dim).fill(0);
    for (const v of vectors) {
        for (let i = 0; i < dim; i++)
            result[i] += v[i];
    }
    return result.map((x) => x / vectors.length);
}
/** Derive a deterministic, filesystem-safe chunk ID */
function makeChunkId(sourceFile, chunkIndex) {
    const base = sourceFile
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 80);
    return `${base}_chunk_${String(chunkIndex).padStart(4, '0')}`;
}
/** Extract the first Markdown heading from chunk content */
function extractSectionTitle(content) {
    const match = content.match(/^#{1,6}\s+(.+)/m);
    return match ? match[1].trim() : undefined;
}
// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
/**
 * Semantically chunk a parsed document using embedding-based section merging.
 *
 * Compared to the synchronous chunk() function:
 *   - Makes one OpenAI embeddings API call to embed all sections
 *   - Merges adjacent sections with cosine similarity >= 0.75
 *   - Avoids emitting micro-chunks (<350 tokens) by merging regardless of similarity
 *   - Marks each resulting chunk with semantic_chunked: true
 *
 * Falls back to a single empty chunk for empty documents (same as chunk()).
 *
 * @param doc          Parsed document from any parser
 * @param apiKey       OpenAI API key for embedding calls
 * @param targetTokens Token budget per chunk (default: 1750)
 * @param overlapPct   Overlap fraction 0–1 (default: 0.12)
 * @returns            Array of ChunkedDocuments with semantic_chunked: true
 */
async function chunkSemantic(doc, apiKey, targetTokens = DEFAULT_TARGET_TOKENS, overlapPct = DEFAULT_OVERLAP_PCT) {
    const sections = (0, chunker_1.splitIntoSections)(doc.content);
    // Edge case: empty document
    if (sections.length === 0) {
        return [buildChunk('', 0, 1, doc)];
    }
    // Step 2: embed all sections in one batch call
    const embeddings = await (0, embeddings_1.embedBatch)(sections.map((s) => s.content), apiKey);
    // Step 3: greedy similarity-guided merge
    const rawChunks = [];
    let bucketSections = [];
    let bucketEmbeddings = [];
    let bucketTokens = 0;
    const flushBucket = () => {
        if (bucketSections.length === 0)
            return;
        rawChunks.push(bucketSections.map((s) => s.content).join('\n\n'));
        bucketSections = [];
        bucketEmbeddings = [];
        bucketTokens = 0;
    };
    for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        // Oversized section: flush current bucket, then handle via paragraph split
        if (sec.tokens > targetTokens) {
            flushBucket();
            rawChunks.push(...(0, chunker_1.splitByParagraphs)(sec.content, targetTokens));
            continue;
        }
        // Token budget would be exceeded: emit the current bucket first
        if (bucketTokens + sec.tokens > targetTokens && bucketSections.length > 0) {
            flushBucket();
        }
        // First section in a new bucket — always add
        if (bucketSections.length === 0) {
            bucketSections.push(sec);
            bucketEmbeddings.push(embeddings[i]);
            bucketTokens = sec.tokens;
            continue;
        }
        // Compute similarity between current section and bucket centroid
        const bucketCentroid = centroid(bucketEmbeddings);
        const sim = cosineSim(bucketCentroid, embeddings[i]);
        // Merge if: similar enough OR bucket is too small to emit on its own
        if (sim >= MERGE_THRESHOLD || bucketTokens < MIN_CHUNK_TOKENS) {
            bucketSections.push(sec);
            bucketEmbeddings.push(embeddings[i]);
            bucketTokens += sec.tokens;
        }
        else {
            // Topics diverged: emit current bucket, start a new one
            flushBucket();
            bucketSections.push(sec);
            bucketEmbeddings.push(embeddings[i]);
            bucketTokens = sec.tokens;
        }
    }
    flushBucket();
    // Empty document guard
    if (rawChunks.length === 0)
        rawChunks.push('');
    // Step 5: apply overlap
    const overlapped = (0, chunker_1.applyOverlap)(rawChunks, overlapPct);
    const total_chunks = overlapped.length;
    // Step 6: attach metadata
    return overlapped.map((content, chunk_index) => buildChunk(content, chunk_index, total_chunks, doc));
}
function buildChunk(content, chunk_index, total_chunks, doc) {
    return {
        content,
        metadata: {
            ...doc.metadata,
            chunk_index,
            total_chunks,
            chunk_id: makeChunkId(doc.metadata.source_file, chunk_index),
            section_title: extractSectionTitle(content),
            token_count: (0, gpt_tokenizer_1.encode)(content).length,
            word_count: content.split(/\s+/).filter(Boolean).length,
            semantic_chunked: true,
        },
    };
}
//# sourceMappingURL=semantic-chunker.js.map