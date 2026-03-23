/**
 * images/pdf-images.ts — Extract images from PDF files via pdfjs-dist
 *
 * pdfjs-dist is listed as an optional dependency. If it is not installed,
 * this module returns an empty array and logs a warning. Install it with:
 *   npm install pdfjs-dist
 *
 * Approach: render each page to a canvas via pdfjs-dist's Node.js API and
 * export the canvas as a PNG buffer. This captures everything visible on the
 * page including images, charts, and diagrams — even in scanned PDFs.
 *
 * Note: This is a page-level approach (one image per page) rather than
 * extracting individual XObjects. It is simpler, requires no canvas hacks, and
 * gives GPT-4o Vision the full page context including surrounding text layout,
 * which often improves image descriptions significantly.
 *
 * Pages are only extracted for PDFs flagged as ocr_required (image-only/scanned)
 * or PDFs where individual pages contain embedded image XObjects. For text-rich
 * PDFs, page-level extraction would produce hundreds of redundant screenshots —
 * the caller (extractor.ts) decides which pages to extract.
 */
export interface ExtractedPdfImage {
    buffer: Buffer;
    filename: string;
    mimeType: 'image/png';
    pageOrSlide: number;
}
/**
 * Attempt to extract page images from a PDF using pdfjs-dist.
 * Returns [] if pdfjs-dist is not installed or if the PDF has no renderable pages.
 *
 * @param pdfPath    Absolute path to the .pdf file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files
 * @param maxPages   Max pages to extract (default: 20 — prevents huge batches)
 */
export declare function extractPdfImages(pdfPath: string, basename: string, outputDir: string, maxPages?: number): Promise<ExtractedPdfImage[]>;
//# sourceMappingURL=pdf-images.d.ts.map