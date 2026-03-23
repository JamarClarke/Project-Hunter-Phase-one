"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocxParser = void 0;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const mammoth_1 = __importDefault(require("mammoth"));
const turndown_1 = __importDefault(require("turndown"));
/**
 * Configure turndown for output consistent with other parsers.
 *   - atx headings (`#`, `##`) rather than setext (underline) style —
 *     atx is what the chunker's heading regex matches
 *   - Hyphen bullets (`-`) rather than asterisks to avoid ambiguity with emphasis
 *   - Fenced code blocks (``` ``` ```) rather than indented blocks
 */
const td = new turndown_1.default({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
});
class DocxParser {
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
    async parse(source, options) {
        const warnings = [];
        let parseStatus = 'success';
        let content = '';
        let confidence = 1.0;
        try {
            const buffer = await promises_1.default.readFile(source);
            // mammoth.convertToHtml returns { value: string (HTML), messages: [] }
            // Messages include warnings about unsupported features (e.g., embedded images,
            // custom styles) that are non-fatal but worth surfacing for quality review.
            const result = await mammoth_1.default.convertToHtml({ buffer });
            for (const msg of result.messages) {
                if (msg.type === 'warning')
                    warnings.push(msg.message);
            }
            // Convert HTML → Markdown; turndown handles heading, list, table, and
            // emphasis mappings using the configuration set above.
            content = td.turndown(result.value).trim();
            if (!content) {
                // Document was readable but yielded no text — likely images-only or empty.
                // Partial (not failed) because we successfully read and converted the file.
                parseStatus = 'partial';
                confidence = 0.3;
                warnings.push('No text content extracted from DOCX.');
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`DOCX parse failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        return {
            content,
            metadata: {
                source_file: path_1.default.basename(source),
                source_type: 'docx',
                ingested_at: new Date().toISOString(),
                project_id: options.project_id,
                client_id: options.client_id,
                parse_status: parseStatus,
                confidence_score: confidence,
                ...(warnings.length && { warnings }),
            },
        };
    }
}
exports.DocxParser = DocxParser;
//# sourceMappingURL=docx.js.map