/**
 * images/pptx-images.ts — Extract images from PPTX files
 *
 * PPTX is a ZIP archive. Embedded images are in `ppt/media/`.
 * Same approach as docx-images.ts — extract raw bytes without rendering.
 *
 * Uses JSZip (already a project dependency from the PPTX parser).
 */

import fs from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',
  '.webp': 'image/webp',
};

export interface ExtractedPptxImage {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  pageOrSlide?: number; // not mapped in initial implementation — set to undefined
}

/**
 * Extract all images from a PPTX file and write them to outputDir.
 *
 * @param pptxPath   Absolute path to the .pptx file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files (created if needed)
 * @returns          Array of extracted image records
 */
export async function extractPptxImages(
  pptxPath: string,
  basename: string,
  outputDir: string,
): Promise<ExtractedPptxImage[]> {
  await fs.mkdir(outputDir, { recursive: true });

  const buffer = await fs.readFile(pptxPath);
  const zip = await JSZip.loadAsync(buffer);

  const results: ExtractedPptxImage[] = [];
  let counter = 0;

  const mediaFiles = Object.keys(zip.files).filter((name) =>
    name.startsWith('ppt/media/'),
  );

  for (const mediaPath of mediaFiles.sort()) {
    const ext = path.extname(mediaPath).toLowerCase();
    const mimeType = MIME_BY_EXT[ext];
    if (!mimeType) continue;

    const imageBuffer = Buffer.from(await zip.files[mediaPath].async('arraybuffer'));
    counter++;

    const paddedIdx = String(counter).padStart(3, '0');
    const filename = `${basename}_slide_img_${paddedIdx}${ext}`;
    const fsPath = path.join(outputDir, filename);

    await fs.writeFile(fsPath, imageBuffer);

    results.push({
      buffer: imageBuffer,
      filename,
      mimeType,
    });
  }

  return results;
}
