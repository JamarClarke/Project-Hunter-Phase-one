/**
 * images/pptx-images.ts — Extract images from PPTX files
 *
 * PPTX is a ZIP archive. Embedded images are in `ppt/media/`.
 * Same approach as docx-images.ts — extract raw bytes without rendering.
 *
 * Uses JSZip (already a project dependency from the PPTX parser).
 */
export interface ExtractedPptxImage {
    buffer: Buffer;
    filename: string;
    mimeType: string;
    pageOrSlide?: number;
}
/**
 * Extract all images from a PPTX file and write them to outputDir.
 *
 * @param pptxPath   Absolute path to the .pptx file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files (created if needed)
 * @returns          Array of extracted image records
 */
export declare function extractPptxImages(pptxPath: string, basename: string, outputDir: string): Promise<ExtractedPptxImage[]>;
//# sourceMappingURL=pptx-images.d.ts.map