/**
 * Plain Text / Markdown Parser
 *
 * Decision: Plain text and Markdown files require no transformation — they are
 * already the target format for downstream chunking. This parser's sole job is
 * to read the file, normalise line endings, and attach ingestion metadata.
 *
 * Why not an LLM here?
 *   Deterministic file reads are faster, cheaper, and produce identical output
 *   on every run. Reproducibility matters: when a source file is updated and
 *   re-ingested, we need to know whether output changes are due to content
 *   changes, not parsing variability.
 *
 * What is preserved:
 *   - All text content, including existing Markdown headings (the chunker uses
 *     these as section boundaries for semantic splitting)
 *   - Paragraph structure (blank-line delimiters)
 *
 * What is lost:
 *   - Runs of 3+ consecutive blank lines are collapsed to 2 (normalisation
 *     only — no semantic content is removed)
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class TextParser implements Parser {
    /**
     * Read a plain text or Markdown file from disk and return a ParsedDocument.
     *
     * Processing steps:
     *   1. Read the file as UTF-8 text
     *   2. Normalise CRLF → LF (Windows) and CR → LF (old Mac) line endings
     *   3. Collapse runs of 3+ blank lines to preserve paragraph boundaries
     *      without producing excessive whitespace in the output chunks
     *   4. Trim leading/trailing whitespace
     *   5. Flag empty files as 'partial' — they would produce zero useful chunks
     *      and should be investigated before downstream processing
     *
     * Confidence score:
     *   Always 1.0 for non-empty files because plain text extraction is lossless.
     *   0.0 if empty (nothing to retrieve).
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=text.d.ts.map