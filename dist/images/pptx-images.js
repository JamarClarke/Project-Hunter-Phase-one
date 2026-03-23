"use strict";
/**
 * images/pptx-images.ts — Extract images from PPTX files
 *
 * PPTX is a ZIP archive. Embedded images are in `ppt/media/`.
 * Same approach as docx-images.ts — extract raw bytes without rendering.
 *
 * Uses JSZip (already a project dependency from the PPTX parser).
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractPptxImages = extractPptxImages;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const jszip_1 = __importDefault(require("jszip"));
const MIME_BY_EXT = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
    '.webp': 'image/webp',
};
/**
 * Extract all images from a PPTX file and write them to outputDir.
 *
 * @param pptxPath   Absolute path to the .pptx file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files (created if needed)
 * @returns          Array of extracted image records
 */
async function extractPptxImages(pptxPath, basename, outputDir) {
    await promises_1.default.mkdir(outputDir, { recursive: true });
    const buffer = await promises_1.default.readFile(pptxPath);
    const zip = await jszip_1.default.loadAsync(buffer);
    const results = [];
    let counter = 0;
    const mediaFiles = Object.keys(zip.files).filter((name) => name.startsWith('ppt/media/'));
    for (const mediaPath of mediaFiles.sort()) {
        const ext = path_1.default.extname(mediaPath).toLowerCase();
        const mimeType = MIME_BY_EXT[ext];
        if (!mimeType)
            continue;
        const imageBuffer = Buffer.from(await zip.files[mediaPath].async('arraybuffer'));
        counter++;
        const paddedIdx = String(counter).padStart(3, '0');
        const filename = `${basename}_slide_img_${paddedIdx}${ext}`;
        const fsPath = path_1.default.join(outputDir, filename);
        await promises_1.default.writeFile(fsPath, imageBuffer);
        results.push({
            buffer: imageBuffer,
            filename,
            mimeType,
        });
    }
    return results;
}
//# sourceMappingURL=pptx-images.js.map