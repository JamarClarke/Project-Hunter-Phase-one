/**
 * PPTX Parser
 *
 * Decision: JSZip + xml2js over python-pptx or LibreOffice headless conversion.
 *   PPTX files are ZIP archives containing XML (OOXML standard). Parsing them
 *   directly in Node.js avoids a Python subprocess dependency and is faster
 *   than spawning a headless LibreOffice process for each file.
 *
 * What is preserved:
 *   - Slide titles (identified by PowerPoint placeholder types)
 *   - Slide body text, in reading order within each shape
 *   - Tables (rendered as GitHub-Flavoured Markdown tables)
 *   - Speaker notes (appended after each slide as `### Speaker Notes`)
 *
 * What is lost:
 *   - Images, charts, SmartArt, and embedded media
 *   - Text boxes without a placeholder type (e.g., free-floating callouts)
 *   - Animation order and transition metadata
 *   - Slide background and design theme
 *   - Comments and annotations
 *
 * Output format: each slide becomes a `## <title>` section; slides are
 * separated by `---` horizontal rules. This structure gives the chunker
 * clear heading boundaries so it can split at slide boundaries rather than
 * in the middle of a slide's content.
 *
 * xml2js behaviour (explicitArray: true, default charkey '_'):
 *   - Child elements are always arrays: root['p:cSld'] → array
 *   - Root element is a plain object: xml['p:sld'] → object (NOT array)
 *   - Text node with no attributes: array item is a string
 *   - Text node WITH attributes: array item is { _: string, $: attrs }
 *
 * LLM usage: None.
 *   Slide structure is well-defined in the OOXML spec. An LLM would add value
 *   only for interpreting chart data embedded as images — a case handled by
 *   flagging ocr_required in a future enhancement.
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class PptxParser implements Parser {
    /**
     * Extract text from all slides in a PPTX file, including speaker notes.
     *
     * Processing steps:
     *   1. Read the file buffer and open it as a ZIP archive
     *   2. Parse `ppt/_rels/presentation.xml.rels` to build a relationship ID →
     *      slide file path map (preserves the deck's custom slide order)
     *   3. Parse `ppt/presentation.xml` to get the ordered list of relationship IDs
     *   4. Follow the ordered IDs to process slides in presentation order
     *      (fallback: sort by slide number if relationship parsing fails)
     *   5. For each slide: extract title + body text + tables → Markdown section
     *   6. For each slide: check for a corresponding notesSlide XML and extract it
     *   7. Join all sections with `---` separators and return
     *
     * Confidence score:
     *   - 1.0 if at least one slide yielded text
     *   - 0.3 if the ZIP was readable but no text was found (image-only deck)
     *   - 0.0 if JSZip or xml2js throws (corrupt file, wrong format)
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=pptx.d.ts.map