"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PptxParser = void 0;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const jszip_1 = __importDefault(require("jszip"));
const xml2js_1 = require("xml2js");
// ---------------------------------------------------------------------------
// XML helpers
// ---------------------------------------------------------------------------
/**
 * Safely extract a string value from an xml2js text node.
 *
 * xml2js represents text nodes in two forms depending on whether the element
 * has XML attributes:
 *   - No attributes: the array item is a plain string → return as-is
 *   - With attributes: the array item is { _: string, $: Record<...> } → return `._`
 *
 * This helper handles both forms so callers do not need to branch on the type.
 */
function getText(node) {
    if (typeof node === 'string')
        return node;
    if (node && typeof node === 'object')
        return node._ ?? '';
    return '';
}
/**
 * Collect all visible text from a `<p:txBody>` element and return it as a string.
 *
 * A txBody contains `<a:p>` paragraph elements, each with `<a:r>` run elements
 * (regular text) and `<a:fld>` field elements (auto-text like slide numbers).
 * Runs within a paragraph are joined without a separator; paragraphs are
 * joined with newlines to preserve the line breaks as they appear on the slide.
 */
function extractBodyText(txBody) {
    if (!txBody)
        return '';
    const paragraphs = txBody['a:p'] ?? [];
    return paragraphs
        .map((para) => {
        const p = para;
        const runs = (p['a:r'] ?? []);
        const fields = (p['a:fld'] ?? []);
        // Concatenate all run text and field text within the paragraph
        return [
            ...runs.flatMap((r) => (r['a:t'] ?? []).map(getText)),
            ...fields.flatMap((f) => (f['a:t'] ?? []).map(getText)),
        ].join('');
    })
        .filter(Boolean)
        .join('\n');
}
/**
 * Render an `<a:tbl>` element as a GitHub-Flavoured Markdown table.
 *
 * Decision: GFM table format.
 *   GFM tables are the Markdown table standard, supported by virtually all
 *   Markdown renderers and LLMs. The first row of the PPTX table is treated
 *   as the header row (consistent with most presentation conventions).
 *   Pipe characters inside cells are escaped to prevent them from being
 *   interpreted as column separators.
 */
function extractTable(tbl) {
    const rows = (tbl['a:tr'] ?? []);
    if (!rows.length)
        return '';
    const tableData = rows.map((row) => {
        const r = row;
        const cells = (r['a:tc'] ?? []);
        return cells.map((cell) => {
            const txBody = (cell['a:txBody'] ?? [])[0];
            // Escape pipes and collapse newlines — cells must be single-line in GFM
            return extractBodyText(txBody).replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
        });
    });
    if (!tableData[0]?.length)
        return '';
    const header = tableData[0];
    const separator = header.map(() => '---');
    const body = tableData.slice(1);
    return [
        `| ${header.join(' | ')} |`,
        `| ${separator.join(' | ')} |`,
        ...body.map((r) => `| ${r.join(' | ')} |`),
    ].join('\n');
}
/**
 * Convert one slide's parsed XML into a Markdown section.
 *
 * Structure:
 *   - Title placeholder (ph type = "title" | "ctrTitle" | "subTitle") → `## <title>`
 *   - All other text shapes → body paragraphs
 *   - Graphic frames containing tables → GFM Markdown tables
 *
 * Decision: `##` heading level for slide titles.
 *   `#` is reserved for document-level titles (e.g., the deck name). Using `##`
 *   for slides means the chunker can split at `##` boundaries, giving one chunk
 *   per slide (or a few slides per chunk when slides are short).
 */
function slideToMarkdown(slideXml, slideNumber) {
    const sld = slideXml['p:sld'];
    if (!sld)
        return '';
    const cSld = (sld['p:cSld'] ?? [])[0];
    if (!cSld)
        return '';
    const spTree = (cSld['p:spTree'] ?? [])[0];
    if (!spTree)
        return '';
    let title = `Slide ${slideNumber}`;
    const bodyParts = [];
    // ---- Text shapes (p:sp elements) ----
    const shapes = (spTree['p:sp'] ?? []);
    for (const sp of shapes) {
        // Navigate to the placeholder descriptor to determine shape role
        const nvSpPr = (sp['p:nvSpPr'] ?? [])[0];
        const nvPr = (nvSpPr?.['p:nvPr'] ?? [])[0];
        const ph = (nvPr?.['p:ph'] ?? [])[0];
        const phType = ph?.['$']?.type ?? '';
        const txBody = (sp['p:txBody'] ?? [])[0];
        const text = extractBodyText(txBody).trim();
        if (!text)
            continue;
        if (phType === 'title' || phType === 'ctrTitle' || phType === 'subTitle') {
            // This shape is the slide title — use it as the Markdown heading
            title = text;
        }
        else {
            // All other shapes (body, content, subtitle body) go into the body section
            bodyParts.push(text);
        }
    }
    // ---- Graphic frames (tables embedded in p:graphicFrame elements) ----
    const frames = (spTree['p:graphicFrame'] ?? []);
    for (const frame of frames) {
        const graphic = (frame['a:graphic'] ?? [])[0];
        const graphicData = (graphic?.['a:graphicData'] ?? [])[0];
        const tbl = (graphicData?.['a:tbl'] ?? [])[0];
        if (tbl) {
            const tableMarkdown = extractTable(tbl);
            if (tableMarkdown)
                bodyParts.push(tableMarkdown);
        }
    }
    const lines = [`## ${title}`];
    if (bodyParts.length)
        lines.push('', bodyParts.join('\n\n'));
    return lines.join('\n');
}
/**
 * Extract speaker notes text from a parsed `notesSlide` XML.
 *
 * Notes slides have the same shape-tree structure as regular slides but
 * contain a mix of utility placeholders (slide image, date, header, footer,
 * slide number) that we skip, and the actual notes body that we extract.
 *
 * Skipped placeholder types are identified by the SKIP_PH_TYPES set — these
 * are metadata shapes that appear in the notes pane but don't contain speaker
 * commentary. Including them would pollute the extracted text with auto-generated
 * date strings and slide number annotations.
 */
function extractNotes(notesXml) {
    const notes = notesXml['p:notes'];
    if (!notes)
        return '';
    const cSld = (notes['p:cSld'] ?? [])[0];
    const spTree = (cSld?.['p:spTree'] ?? [])[0];
    if (!spTree)
        return '';
    // Placeholder types that contain auto-generated metadata rather than speaker text
    const SKIP_PH_TYPES = new Set(['sldImg', 'dt', 'hdr', 'ftr', 'sldNum']);
    const shapes = (spTree['p:sp'] ?? []);
    const noteTexts = [];
    for (const sp of shapes) {
        const nvPr = (sp['p:nvSpPr'] ?? [])[0]?.['p:nvPr']?.[0];
        const ph = (nvPr?.['p:ph'] ?? [])[0];
        const phType = ph?.['$']?.type ?? '';
        if (SKIP_PH_TYPES.has(phType))
            continue;
        const txBody = (sp['p:txBody'] ?? [])[0];
        const text = extractBodyText(txBody).trim();
        if (text)
            noteTexts.push(text);
    }
    return noteTexts.join('\n\n');
}
/**
 * Extract the numeric slide index from a slide file path.
 * Used as a fallback sort key when relationship-based ordering is unavailable.
 *
 * e.g., "ppt/slides/slide3.xml" → 3
 */
function slideIndexFromPath(filePath) {
    const m = filePath.match(/slide(\d+)\.xml$/i);
    return m ? parseInt(m[1], 10) : 0;
}
// ---------------------------------------------------------------------------
// Parser class
// ---------------------------------------------------------------------------
class PptxParser {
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
    async parse(source, options) {
        const warnings = [];
        let parseStatus = 'success';
        const sections = [];
        let confidence = 1.0;
        try {
            const buffer = await promises_1.default.readFile(source);
            const zip = await jszip_1.default.loadAsync(buffer);
            // ---- Step 1: Build relationship ID → slide path map ----
            // The relationship file maps opaque r:id values to actual file paths.
            // We need this map to look up slide paths from the ordered slide ID list.
            const relFile = zip.file('ppt/_rels/presentation.xml.rels');
            const rIdToPath = new Map();
            if (relFile) {
                const relXml = await (0, xml2js_1.parseStringPromise)(await relFile.async('text'));
                const rels = (relXml['Relationships']?.['Relationship'] ?? []);
                for (const rel of rels) {
                    const attrs = rel['$'];
                    const target = attrs?.Target ?? '';
                    if (/slides\/slide\d+\.xml$/i.test(target)) {
                        // Targets may be relative ("slides/slideN.xml") or absolute ("/ppt/slides/slideN.xml")
                        const normalised = target.startsWith('/') ? target.slice(1) : `ppt/${target}`;
                        rIdToPath.set(attrs.Id, normalised);
                    }
                }
            }
            // ---- Step 2: Read ordered slide IDs from presentation.xml ----
            // presentation.xml lists slides in the order they appear in the deck.
            // Respecting this order is important: slide N may reference context
            // established on slide N-1 (e.g., "as shown on the previous slide").
            const presFile = zip.file('ppt/presentation.xml');
            let orderedPaths = [];
            if (presFile) {
                const presXml = await (0, xml2js_1.parseStringPromise)(await presFile.async('text'));
                const sldIdLst = (presXml['p:presentation']?.['p:sldIdLst'] ?? [])[0];
                const sldIds = (sldIdLst?.['p:sldId'] ?? []);
                for (const sldId of sldIds) {
                    const attrs = sldId['$'];
                    const rId = attrs?.['r:id'] ?? '';
                    const slidePath = rIdToPath.get(rId);
                    if (slidePath)
                        orderedPaths.push(slidePath);
                }
            }
            // Fallback: if relationship parsing yielded no paths, sort by slide index
            if (!orderedPaths.length) {
                orderedPaths = Object.keys(zip.files)
                    .filter((f) => /ppt\/slides\/slide\d+\.xml$/i.test(f))
                    .sort((a, b) => slideIndexFromPath(a) - slideIndexFromPath(b));
            }
            // ---- Step 3: Process each slide in order ----
            for (let i = 0; i < orderedPaths.length; i++) {
                const slidePath = orderedPaths[i];
                const slideFile = zip.file(slidePath);
                if (!slideFile)
                    continue;
                const slideXml = await (0, xml2js_1.parseStringPromise)(await slideFile.async('text'));
                const markdown = slideToMarkdown(slideXml, i + 1);
                if (markdown.trim())
                    sections.push(markdown);
                // ---- Speaker notes: check for a notesSlide file for this slide ----
                // Notes files follow a predictable naming convention based on slide number
                const slideNum = slideIndexFromPath(slidePath);
                const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
                const notesFile = zip.file(notesPath);
                if (notesFile) {
                    const notesXml = await (0, xml2js_1.parseStringPromise)(await notesFile.async('text'));
                    const notesText = extractNotes(notesXml).trim();
                    if (notesText) {
                        sections.push(`### Speaker Notes (Slide ${i + 1})\n\n${notesText}`);
                    }
                }
            }
            if (!sections.length) {
                parseStatus = 'partial';
                confidence = 0.3;
                warnings.push('No text content extracted from PPTX.');
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`PPTX parse failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        return {
            // Slides are joined with `---` horizontal rules so the chunker can
            // identify slide boundaries as section separators even when heading-based
            // splitting doesn't perfectly align with slide boundaries.
            content: sections.join('\n\n---\n\n'),
            metadata: {
                source_file: path_1.default.basename(source),
                source_type: 'pptx',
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
exports.PptxParser = PptxParser;
//# sourceMappingURL=pptx.js.map