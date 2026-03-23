/**
 * DOCX Parser
 *
 * Decision: mammoth (DOCX → HTML) + turndown (HTML → Markdown), chained.
 *
 * Why mammoth over python-docx or direct XML parsing?
 *   mammoth is purpose-built for semantic DOCX-to-HTML conversion. It maps
 *   Word styles (Heading 1, Heading 2, Body Text, Table, List) to their HTML
 *   equivalents, which means the downstream Markdown preserves document
 *   structure (headings become `#`/`##`, lists become `-`, tables become GFM
 *   tables). Direct XML parsing would require re-implementing that style map.
 *
 * Why Markdown via turndown rather than keeping HTML?
 *   All other parsers output Markdown. Keeping a consistent text format across
 *   the pipeline means the chunker, store, and retrieval layer only need to
 *   handle one format — reducing complexity and ensuring uniform heading-based
 *   splitting.
 *
 * What is preserved:
 *   - Headings and document hierarchy (H1–H6)
 *   - Paragraph text
 *   - Bulleted and numbered lists
 *   - Tables (rendered as GFM Markdown tables)
 *   - Bold and italic emphasis
 *
 * What is lost:
 *   - Embedded images, charts, and SmartArt
 *   - Headers and footers (page numbers, document titles in margins)
 *   - Text boxes and callouts
 *   - Comments and tracked changes
 *   - Font colours and custom styles not mapped by mammoth
 *
 * LLM usage: None.
 *   The DOCX format is structured enough that deterministic parsing captures
 *   the text faithfully. An LLM would only add value if we needed to interpret
 *   visual layout (e.g., which text box is a caption vs. a heading) — a rare
 *   case that can be handled by custom mammoth style maps if needed.
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class DocxParser implements Parser {
    /**
     * Convert a DOCX file to Markdown via HTML intermediate representation.
     *
     * Processing steps:
     *   1. Read the file buffer from disk
     *   2. Pass to mammoth to convert DOCX → HTML (preserves semantic structure)
     *   3. Collect any mammoth warnings (unsupported styles, missing images)
     *   4. Pass HTML to turndown to convert → Markdown
     *   5. Trim whitespace; flag empty output as 'partial'
     *
     * Confidence score:
     *   - 1.0 if content was extracted (all text retrieved deterministically)
     *   - 0.3 if the conversion produced no text (empty or images-only DOCX)
     *   - 0.0 if mammoth throws (corrupt file, wrong format, permissions)
     *
     * Failure handling:
     *   mammoth warnings (e.g., "could not convert image") are non-fatal and
     *   collected in warnings[]. A parse exception is caught and results in
     *   parse_status: 'failed' with the error in warnings[].
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=docx.d.ts.map