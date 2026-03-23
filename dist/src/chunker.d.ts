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
import { ParsedDocument, ChunkedDocument } from './types';
export interface Section {
    content: string;
    tokens: number;
}
/**
 * Split a Markdown string on heading boundaries (any `#` through `######`).
 *
 * Each heading line starts a new section so that the chunker can treat each
 * section as an atomic unit before deciding how to bin them into token-bounded
 * chunks. Sections are flushed as soon as a new heading is encountered,
 * ensuring headings always appear at the start of their section (and therefore
 * at the start of whatever chunk they land in).
 */
export declare function splitIntoSections(markdown: string): Section[];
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
export declare function splitByParagraphs(content: string, targetTokens: number): string[];
/**
 * Add overlap: prepend the tail of the previous chunk to each subsequent chunk.
 *
 * Why character-ratio approximation instead of re-tokenising?
 *   Re-tokenising every previous chunk to compute the exact overlap would be
 *   O(n²) in the number of chunks. The character-ratio approach (4 chars ≈ 1
 *   token for English text) is O(n) and accurate enough for the 12% overlap
 *   target — a few tokens of variance does not meaningfully affect retrieval.
 */
export declare function applyOverlap(chunks: string[], overlapPct: number): string[];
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
export declare function chunk(doc: ParsedDocument, targetTokens?: number, overlapPct?: number): ChunkedDocument[];
//# sourceMappingURL=chunker.d.ts.map