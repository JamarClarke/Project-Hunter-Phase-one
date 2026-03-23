"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfParser = void 0;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const pdf_parse_1 = __importDefault(require("pdf-parse"));
/**
 * Minimum average characters per page to classify a PDF as "native text".
 * Below this threshold the document is likely a scanned image and OCR is needed.
 *
 * Rationale: a full A4 page of body text contains ~2500–3500 characters.
 * 100 chars/page means the PDF has essentially no selectable text — it is
 * almost certainly a scan.
 */
const SPARSE_CHARS_PER_PAGE = 100;
/**
 * Characters-per-page count above which we consider the PDF high-quality.
 * Used to compute the confidence_score for non-sparse PDFs.
 * A typical text-heavy page has 2000+ chars; we cap the score at 1.0 above 500.
 */
const FULL_TEXT_CHARS_PER_PAGE = 500;
class PdfParser {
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
    async parse(source, options) {
        const buffer = await promises_1.default.readFile(source);
        const warnings = [];
        let parseStatus = 'success';
        let ocrRequired;
        let content = '';
        let confidence = 1.0;
        try {
            const data = await (0, pdf_parse_1.default)(buffer);
            content = cleanText(data.text);
            const avgCharsPerPage = content.length / Math.max(data.numpages, 1);
            if (avgCharsPerPage < SPARSE_CHARS_PER_PAGE) {
                // Very low text density → almost certainly a scanned image PDF.
                // Partial status (not failed) because the file was readable; we just
                // couldn't extract meaningful text from it.
                ocrRequired = true;
                parseStatus = 'partial';
                // Score reflects the sparseness: near 0 for near-empty, never above 0.3
                confidence = Math.max(0.05, (avgCharsPerPage / SPARSE_CHARS_PER_PAGE) * 0.3);
                warnings.push(`Sparse text detected (avg ${Math.round(avgCharsPerPage)} chars/page across ` +
                    `${data.numpages} pages). This is likely a scanned PDF. ` +
                    `Re-process with an OCR provider (Tesseract or AWS Textract) for accurate results.`);
            }
            else {
                // Native text PDF — score based on density, capped at 1.0
                confidence = Math.min(1.0, avgCharsPerPage / FULL_TEXT_CHARS_PER_PAGE);
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`PDF parse failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        return {
            content,
            metadata: {
                source_file: path_1.default.basename(source),
                source_type: 'pdf',
                ingested_at: new Date().toISOString(),
                project_id: options.project_id,
                client_id: options.client_id,
                parse_status: parseStatus,
                confidence_score: confidence,
                ...(ocrRequired !== undefined && { ocr_required: ocrRequired }),
                ...(warnings.length && { warnings }),
            },
        };
    }
}
exports.PdfParser = PdfParser;
/**
 * Normalise raw text extracted by pdf-parse.
 *
 * pdf-parse can produce:
 *   - Mixed CRLF / CR / LF line endings (from different PDF generators)
 *   - Runs of 3+ blank lines (between chapters, between header/body)
 *   - Runs of 2+ spaces (from column alignment or justified text)
 *
 * We normalise all of these to produce clean, consistent Markdown-compatible
 * text. We do NOT strip single blank lines because they represent paragraph
 * boundaries that the chunker relies on as fallback split points.
 */
function cleanText(raw) {
    return raw
        .replace(/\r\n/g, '\n') // Windows CRLF → LF
        .replace(/\r/g, '\n') // Old Mac CR → LF
        .replace(/\n{3,}/g, '\n\n') // Collapse 3+ blank lines to paragraph break
        .replace(/[ \t]{2,}/g, ' ') // Collapse multiple spaces/tabs to single space
        .trim();
}
//# sourceMappingURL=pdf.js.map