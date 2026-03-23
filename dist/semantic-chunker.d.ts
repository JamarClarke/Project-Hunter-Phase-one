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
import { ParsedDocument, ChunkedDocument } from './types';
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
export declare function chunkSemantic(doc: ParsedDocument, apiKey: string, targetTokens?: number, overlapPct?: number): Promise<ChunkedDocument[]>;
//# sourceMappingURL=semantic-chunker.d.ts.map