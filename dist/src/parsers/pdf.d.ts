/**
 * PDF Parser
 *
 * Decision: pdf-parse (PDFMiner-based) over Unstructured.io / AWS Textract.
 *   pdf-parse works entirely offline with no API dependency, which means:
 *   - No per-page cost for long documents
 *   - No network latency or outage risk at parse time
 *   - Reproducible output across runs (no model version drift)
 *
 *   Trade-off: pdf-parse cannot handle scanned PDFs (image-only). This parser
 *   detects that condition and flags it with ocr_required: true so that the
 *   operator can route the file to an OCR service (Tesseract, AWS Textract,
 *   or Google Document AI) before re-ingesting.
 *
 * What is preserved:
 *   - All embedded text in reading order (as determined by the PDF's internal
 *     content streams — order is not guaranteed for poorly-structured PDFs)
 *   - Paragraph and line structure (normalised to double-newline separators)
 *
 * What is lost:
 *   - Visual layout (multi-column, tables, headers/footers)
 *   - Images, charts, and embedded media
 *   - Hyperlinks and annotations
 *   - Font/style information
 *
 * LLM usage: None at this stage.
 *   Table reconstruction and layout recovery are the two cases where an LLM
 *   would add value for PDFs, but they also add latency and cost. We defer
 *   that to an optional post-processing step rather than baking it into the
 *   base parser. If a downstream evaluation shows that table loss is harming
 *   proposal quality, revisit with a targeted table-extraction model.
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class PdfParser implements Parser {
    /**
     * Extract text from a native or scanned PDF file.
     *
     * Processing steps:
     *   1. Read the file buffer from disk
     *   2. Pass to pdf-parse to extract embedded text and page count
     *   3. Clean the raw text (normalise line endings, collapse whitespace)
     *   4. Check average character density per page to detect scanned documents
     *   5. Set parse_status, ocr_required, and confidence_score accordingly
     *
     * Confidence score:
     *   - 1.0   for well-populated native PDFs (≥ 500 chars/page average)
     *   - Scaled 0–1 proportionally for moderate density (100–500 chars/page)
     *   - 0.3   maximum for sparse/scanned PDFs — content exists but is unreliable
     *   - 0.0   if pdf-parse throws (corrupt file, password-protected, etc.)
     *
     * Failure handling:
     *   Exceptions from pdf-parse are caught here rather than propagated, so a
     *   single corrupt PDF does not abort an entire batch. The parse_status is
     *   set to 'failed' and the error is surfaced in warnings[] so operators
     *   can identify and re-process the file.
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=pdf.d.ts.map