"use strict";
/**
 * chunker.ts — Semantic Chunking
 *
 * Splits a parsed document into overlapping, token-bounded chunks that are
 * sized for LLM context windows and retrieval accuracy.
 *
 * Decision: why 1750 tokens (target), ~1.5–2K range?
 *   - Fits well within the context windows of all major embedding models
 *     (ada-002: 8192 tokens; text-embedding-3-small: 8192 tokens).
 *   - Keeps chunks large enough to contain a complete thought or argument
 *     (too small → retrieval returns fragments; too large → noisy results).
 *   - 1750 leaves headroom for the YAML frontmatter that is prepended when
 *     the chunk is sent to a downstream LLM.
 *
 * Decision: split at heading boundaries first, paragraphs second.
 *   Heading boundaries are the strongest semantic signal in structured documents
 *   (PDFs, DOCX, PPTX slides). Splitting there preserves topical coherence.
 *   Paragraph splitting is the fallback for oversized sections that don't
 *   contain sub-headings (e.g., long regulatory prose in an RFP body).
 *
 * Decision: 12% overlap between consecutive chunks.
 *   Overlap ensures that sentences spanning a chunk boundary appear in both
 *   neighbours, preventing retrieval from returning a chunk that starts
 *   mid-argument. 10–15% is the empirically accepted range for RAG pipelines;
 *   12% sits in the middle and is configurable via IngestOptions.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.splitIntoSections = splitIntoSections;
exports.splitByParagraphs = splitByParagraphs;
exports.applyOverlap = applyOverlap;
exports.chunk = chunk;
const gpt_tokenizer_1 = require("gpt-tokenizer");
const DEFAULT_TARGET_TOKENS = 1750;
const DEFAULT_OVERLAP_PCT = 0.12; // 12% → sits inside the 10–15% target range
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/**
 * Split a Markdown string on heading boundaries (any `#` through `######`).
 *
 * Each heading line starts a new section so that the chunker can treat each
 * section as an atomic unit before deciding how to bin them into token-bounded
 * chunks. Sections are flushed as soon as a new heading is encountered,
 * ensuring headings always appear at the start of their section (and therefore
 * at the start of whatever chunk they land in).
 */
function splitIntoSections(markdown) {
    const lines = markdown.split('\n');
    const sections = [];
    let buffer = [];
    const flush = () => {
        const content = buffer.join('\n').trim();
        if (content)
            sections.push({ content, tokens: (0, gpt_tokenizer_1.encode)(content).length });
        buffer = [];
    };
    for (const line of lines) {
        // Encountering a heading: commit the accumulated buffer as a complete section
        if (/^#{1,6}\s/.test(line) && buffer.length > 0)
            flush();
        buffer.push(line);
    }
    flush(); // flush the final section
    return sections;
}
/**
 * Fallback splitter for sections that exceed the token target on their own.
 *
 * A single heading section can be very long (e.g., a dense requirements list
 * with no sub-headings). In that case we fall back to splitting at paragraph
 * breaks (double newlines), which are the next-strongest semantic boundary.
 *
 * If a single paragraph exceeds the token target, it is emitted as its own
 * chunk without further splitting — we do not break mid-sentence because doing
 * so would fragment meaning and degrade retrieval quality.
 */
function splitByParagraphs(content, targetTokens) {
    const paras = content.split(/\n{2,}/);
    const chunks = [];
    let current = [];
    let currentTokens = 0;
    for (const para of paras) {
        const t = (0, gpt_tokenizer_1.encode)(para).length;
        if (currentTokens + t > targetTokens && current.length > 0) {
            chunks.push(current.join('\n\n'));
            current = [para];
            currentTokens = t;
        }
        else {
            current.push(para);
            currentTokens += t;
        }
    }
    if (current.length > 0)
        chunks.push(current.join('\n\n'));
    return chunks;
}
/**
 * Add overlap: prepend the tail of the previous chunk to each subsequent chunk.
 *
 * Why character-ratio approximation instead of re-tokenising?
 *   Re-tokenising every previous chunk to compute the exact overlap would be
 *   O(n²) in the number of chunks. The character-ratio approach (4 chars ≈ 1
 *   token for English text) is O(n) and accurate enough for the 12% overlap
 *   target — a few tokens of variance does not meaningfully affect retrieval.
 */
function applyOverlap(chunks, overlapPct) {
    if (chunks.length <= 1)
        return chunks;
    return chunks.map((chunk, i) => {
        if (i === 0)
            return chunk; // first chunk has nothing to overlap with
        const prev = chunks[i - 1];
        const prevTokens = (0, gpt_tokenizer_1.encode)(prev).length;
        const overlapTokens = Math.max(1, Math.floor(prevTokens * overlapPct));
        // Convert token target → character estimate (English avg ≈ 4 chars/token)
        const overlapChars = Math.min(prev.length, overlapTokens * 4);
        const tail = prev.slice(-overlapChars).trim();
        return tail ? `${tail}\n\n${chunk}` : chunk;
    });
}
/**
 * Extract the first Markdown heading text from a chunk's content.
 *
 * Used to populate the `section_title` frontmatter field so that retrieval
 * layers can surface a human-readable label for the chunk without loading the
 * full body. Returns undefined if the chunk contains no heading (e.g., a raw
 * transcript block or body-only prose section).
 */
function extractSectionTitle(content) {
    const match = content.match(/^#{1,6}\s+(.+)/m);
    return match ? match[1].trim() : undefined;
}
/**
 * Derive a deterministic, filesystem-safe chunk identifier.
 *
 * Format: `<sanitised_source_file>_chunk_<NNNN>`
 *
 * Deterministic IDs allow downstream stages (e.g., a vector store upsert) to
 * detect and update previously-ingested chunks when a source document changes,
 * rather than appending duplicate entries.
 */
function makeChunkId(sourceFile, chunkIndex) {
    // Strip the extension and replace non-alphanumeric chars with underscores
    const base = sourceFile
        .replace(/\.[^.]+$/, '') // remove extension
        .replace(/[^a-zA-Z0-9_-]/g, '_') // sanitise to filesystem-safe chars
        .slice(0, 80); // cap length to keep filenames short
    const padded = String(chunkIndex).padStart(4, '0');
    return `${base}_chunk_${padded}`;
}
// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
/**
 * Semantically chunk a parsed document into token-bounded, overlapping slices.
 *
 * Steps:
 *   1. Split document content at Markdown heading boundaries
 *   2. Greedily accumulate sections into chunks up to `targetTokens`
 *   3. For sections that exceed `targetTokens` on their own, fall back to
 *      paragraph-level splitting
 *   4. Apply overlap: prepend tail of previous chunk to each successive chunk
 *   5. Attach full metadata to each chunk, including:
 *      - chunk_index and total_chunks (position within the document)
 *      - chunk_id (deterministic identifier for deduplication)
 *      - section_title (first heading in the chunk, if present)
 *      - token_count and word_count (size signals for downstream stages)
 *
 * @param doc           Parsed document from any parser
 * @param targetTokens  Token budget per chunk (default: 1750)
 * @param overlapPct    Overlap fraction 0–1 (default: 0.12)
 * @returns             Array of ChunkedDocuments, one per chunk
 */
function chunk(doc, targetTokens = DEFAULT_TARGET_TOKENS, overlapPct = DEFAULT_OVERLAP_PCT) {
    const sections = splitIntoSections(doc.content);
    const rawChunks = [];
    let currentParts = [];
    let currentTokens = 0;
    for (const section of sections) {
        if (section.tokens > targetTokens) {
            // Oversized section: flush the accumulator first, then split this section
            // by paragraphs. We flush first so the oversized section is not merged
            // with preceding content, which could produce an even larger chunk.
            if (currentParts.length > 0) {
                rawChunks.push(currentParts.join('\n\n'));
                currentParts = [];
                currentTokens = 0;
            }
            rawChunks.push(...splitByParagraphs(section.content, targetTokens));
        }
        else if (currentTokens + section.tokens > targetTokens && currentParts.length > 0) {
            // Adding this section would exceed the budget: emit the current chunk
            // and start a new one with this section as the first item.
            rawChunks.push(currentParts.join('\n\n'));
            currentParts = [section.content];
            currentTokens = section.tokens;
        }
        else {
            // Section fits within the current chunk's remaining budget — accumulate.
            currentParts.push(section.content);
            currentTokens += section.tokens;
        }
    }
    if (currentParts.length > 0)
        rawChunks.push(currentParts.join('\n\n'));
    // Edge case: empty document (e.g., a failed parse that still reached chunking)
    // Emit one empty chunk so the store can write a manifest entry for it.
    if (rawChunks.length === 0)
        rawChunks.push('');
    const overlapped = applyOverlap(rawChunks, overlapPct);
    const total_chunks = overlapped.length;
    return overlapped.map((content, chunk_index) => ({
        content,
        metadata: {
            ...doc.metadata,
            chunk_index,
            total_chunks,
            chunk_id: makeChunkId(doc.metadata.source_file, chunk_index),
            section_title: extractSectionTitle(content),
            token_count: (0, gpt_tokenizer_1.encode)(content).length,
            word_count: content.split(/\s+/).filter(Boolean).length,
        },
    }));
}
//# sourceMappingURL=chunker.js.map