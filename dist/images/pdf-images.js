"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractPdfImages = extractPdfImages;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
/**
 * Attempt to extract page images from a PDF using pdfjs-dist.
 * Returns [] if pdfjs-dist is not installed or if the PDF has no renderable pages.
 *
 * @param pdfPath    Absolute path to the .pdf file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files
 * @param maxPages   Max pages to extract (default: 20 — prevents huge batches)
 */
async function extractPdfImages(pdfPath, basename, outputDir, maxPages = 20) {
    // Dynamically import pdfjs-dist so the module loads even if it is not installed
    let pdfjs;
    try {
        pdfjs = await Promise.resolve().then(() => __importStar(require('pdfjs-dist')));
    }
    catch {
        console.warn('[pdf-images] pdfjs-dist is not installed — PDF image extraction skipped.\n' +
            '  Install with: npm install pdfjs-dist');
        return [];
    }
    // pdfjs-dist requires a canvas implementation in Node.js.
    // Try to use the `canvas` npm package if available.
    let createCanvas;
    try {
        const canvasMod = await Promise.resolve(`${'canvas'}`).then(s => __importStar(require(s)));
        createCanvas = canvasMod.createCanvas;
    }
    catch {
        console.warn('[pdf-images] `canvas` package not found — PDF page rendering unavailable.\n' +
            '  Install with: npm install canvas');
        return [];
    }
    await promises_1.default.mkdir(outputDir, { recursive: true });
    const data = new Uint8Array(await promises_1.default.readFile(pdfPath));
    // Disable worker for Node.js (no Worker API)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const loadingTask = pdfjs.getDocument({ data });
    const pdf = await loadingTask.promise;
    const pageCount = Math.min(pdf.numPages, maxPages);
    const results = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.5 }); // 1.5× scale for readability
        // createCanvas typing is loose because canvas module is optional
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const context = canvas.getContext('2d');
        await page.render({ canvasContext: context, viewport }).promise;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const buffer = canvas.toBuffer('image/png');
        const paddedPage = String(pageNum).padStart(3, '0');
        const filename = `${basename}_page_${paddedPage}.png`;
        const fsPath = path_1.default.join(outputDir, filename);
        await promises_1.default.writeFile(fsPath, buffer);
        results.push({
            buffer,
            filename,
            mimeType: 'image/png',
            pageOrSlide: pageNum,
        });
    }
    return results;
}
//# sourceMappingURL=pdf-images.js.map