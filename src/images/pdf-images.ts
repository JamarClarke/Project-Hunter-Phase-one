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

import fs from 'fs/promises';
import path from 'path';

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
export async function extractPdfImages(
  pdfPath: string,
  basename: string,
  outputDir: string,
  maxPages = 20,
): Promise<ExtractedPdfImage[]> {
  // Dynamically import pdfjs-dist so the module loads even if it is not installed
  let pdfjs: typeof import('pdfjs-dist');
  try {
    pdfjs = await import('pdfjs-dist');
  } catch {
    console.warn(
      '[pdf-images] pdfjs-dist is not installed — PDF image extraction skipped.\n' +
        '  Install with: npm install pdfjs-dist',
    );
    return [];
  }

  // pdfjs-dist requires a canvas implementation in Node.js.
  // Try to use the `canvas` npm package if available.
  let createCanvas: ((w: number, h: number) => unknown) | undefined;
  try {
    const canvasMod = await import('canvas' as string);
    createCanvas = canvasMod.createCanvas;
  } catch {
    console.warn(
      '[pdf-images] `canvas` package not found — PDF page rendering unavailable.\n' +
        '  Install with: npm install canvas',
    );
    return [];
  }

  await fs.mkdir(outputDir, { recursive: true });

  const data = new Uint8Array(await fs.readFile(pdfPath));
  // Disable worker for Node.js (no Worker API)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const loadingTask = pdfjs.getDocument({ data } as any);
  const pdf = await loadingTask.promise;

  const pageCount = Math.min(pdf.numPages, maxPages);
  const results: ExtractedPdfImage[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 }); // 1.5× scale for readability

    // createCanvas typing is loose because canvas module is optional
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const canvas = (createCanvas as any)(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const context = (canvas as any).getContext('2d');

    await page.render({ canvasContext: context, viewport }).promise;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buffer: Buffer = (canvas as any).toBuffer('image/png');
    const paddedPage = String(pageNum).padStart(3, '0');
    const filename = `${basename}_page_${paddedPage}.png`;
    const fsPath = path.join(outputDir, filename);

    await fs.writeFile(fsPath, buffer);

    results.push({
      buffer,
      filename,
      mimeType: 'image/png',
      pageOrSlide: pageNum,
    });
  }

  return results;
}
