/**
 * images/docx-images.ts — Extract images from DOCX files
 *
 * DOCX is a ZIP archive. Embedded images are stored verbatim in `word/media/`
 * with their original filenames and formats. No rendering is required — we
 * just extract the raw bytes and write them to disk.
 *
 * Uses JSZip (already a project dependency from the PPTX parser).
 */
export interface ExtractedDocxImage {
    buffer: Buffer;
    filename: string;
    mimeType: string;
    pageOrSlide?: undefined;
}
/**
 * Extract all images from a DOCX file and write them to outputDir.
 *
 * @param docxPath   Absolute path to the .docx file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files (created if needed)
 * @returns          Array of extracted image records
 */
export declare function extractDocxImages(docxPath: string, basename: string, outputDir: string): Promise<ExtractedDocxImage[]>;
//# sourceMappingURL=docx-images.d.ts.map