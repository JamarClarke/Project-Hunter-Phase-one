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
import { SourceType, ImageRecord } from '../types';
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
export declare function extractImages(sourcePath: string, sourceType: SourceType, outputDir: string, apiKey: string, projectId: string, clientId: string, visionModel?: string): Promise<ImageRecord[]>;
/**
 * Build the "## Extracted Images" markdown section to append to parsed content.
 * Each image becomes a markdown image link with the AI description as alt text.
 *
 * The relative path `images/<filename>` is used so that the link works when
 * the .md file is opened from its project directory.
 */
export declare function buildImageMarkdown(images: ImageRecord[]): string;
//# sourceMappingURL=extractor.d.ts.map