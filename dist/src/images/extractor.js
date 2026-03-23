"use strict";
/**
 * images/extractor.ts — Image extraction orchestrator
 *
 * Dispatches to the correct sub-extractor based on source type, then calls
 * describeImage() for each extracted image via GPT-4o Vision.
 *
 * Returns a unified ImageRecord[] that the ingest orchestrator (index.ts) uses to:
 *   1. Build the "## Extracted Images" markdown section appended to parsed.content
 *   2. Save each image to the DB via saveImageToDB()
 *   3. Embed each description via embedText()
 *
 * Types with no image support (YouTube, web, audio, VTT, text) return [] immediately.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractImages = extractImages;
exports.buildImageMarkdown = buildImageMarkdown;
const path_1 = __importDefault(require("path"));
const docx_images_1 = require("./docx-images");
const pptx_images_1 = require("./pptx-images");
const pdf_images_1 = require("./pdf-images");
const describe_1 = require("./describe");
/** Sanitise a string for use as a file/directory name component */
function sanitize(name) {
    return name.replace(/[^a-zA-Z0-9_\-.]/g, '_').slice(0, 80);
}
/**
 * Extract and describe all images from a supported source document.
 *
 * @param sourcePath  Absolute path to the source file (not URLs — those have no images)
 * @param sourceType  Detected source type from the router
 * @param outputDir   Root output directory (images written to outputDir/images/)
 * @param apiKey      OpenAI API key for GPT-4o Vision descriptions
 * @param projectId   Project namespace (for scoping ImageRecord)
 * @param clientId    Client namespace
 * @param visionModel Override vision model (default: gpt-4o from env)
 * @returns           Array of ImageRecords with fs_path and ai_description populated
 */
async function extractImages(sourcePath, sourceType, outputDir, apiKey, projectId, clientId, visionModel) {
    const sourceFile = path_1.default.basename(sourcePath);
    const basename = sanitize(path_1.default.basename(sourcePath, path_1.default.extname(sourcePath)));
    // Images directory lives at <outputDir>/images/
    const imagesDir = path_1.default.join(outputDir, 'images');
    let rawImages = [];
    if (sourceType === 'docx') {
        rawImages = await (0, docx_images_1.extractDocxImages)(sourcePath, basename, imagesDir);
    }
    else if (sourceType === 'pptx') {
        rawImages = await (0, pptx_images_1.extractPptxImages)(sourcePath, basename, imagesDir);
    }
    else if (sourceType === 'pdf') {
        rawImages = await (0, pdf_images_1.extractPdfImages)(sourcePath, basename, imagesDir);
    }
    else {
        // YouTube, web, audio, video, text, VTT — no image extraction supported
        return [];
    }
    if (rawImages.length === 0)
        return [];
    // Describe each image concurrently (capped at 5 parallel calls to avoid rate limits)
    const CONCURRENCY = 5;
    const records = [];
    for (let i = 0; i < rawImages.length; i += CONCURRENCY) {
        const batch = rawImages.slice(i, i + CONCURRENCY);
        const described = await Promise.all(batch.map(async (img) => {
            const fsPath = path_1.default.join(imagesDir, img.filename);
            const description = await (0, describe_1.describeImage)(fsPath, img.mimeType, apiKey, visionModel);
            return {
                source_file: sourceFile,
                image_filename: img.filename,
                fs_path: fsPath,
                mime_type: img.mimeType,
                page_or_slide: img.pageOrSlide,
                ai_description: description,
                project_id: projectId,
                client_id: clientId,
            };
        }));
        records.push(...described);
    }
    return records;
}
/**
 * Build the "## Extracted Images" markdown section to append to parsed content.
 * Each image becomes a markdown image link with the AI description as alt text.
 *
 * The relative path `images/<filename>` is used so that the link works when
 * the .md file is opened from its project directory.
 */
function buildImageMarkdown(images) {
    if (images.length === 0)
        return '';
    const lines = ['', '## Extracted Images', ''];
    for (const img of images) {
        const relPath = `images/${img.image_filename}`;
        const altText = (img.ai_description ?? 'Image').replace(/\n/g, ' ');
        lines.push(`![${altText}](${relPath})`, '');
    }
    return lines.join('\n');
}
//# sourceMappingURL=extractor.js.map