/**
 * images/docx-images.ts — Extract images from DOCX files
 *
 * DOCX is a ZIP archive. Embedded images are stored verbatim in `word/media/`
 * with their original filenames and formats. No rendering is required — we
 * just extract the raw bytes and write them to disk.
 *
 * Uses JSZip (already a project dependency from the PPTX parser).
 */

import fs from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';

/** Image MIME types we extract. EMF/WMF are Windows vector formats — skip. */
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

export interface ExtractedDocxImage {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  pageOrSlide?: undefined; // DOCX has no reliable page-number-to-image mapping
}

/**
 * Extract all images from a DOCX file and write them to outputDir.
 *
 * @param docxPath   Absolute path to the .docx file
 * @param basename   Sanitised source basename (used as filename prefix)
 * @param outputDir  Directory to write image files (created if needed)
 * @returns          Array of extracted image records
 */
export async function extractDocxImages(
  docxPath: string,
  basename: string,
  outputDir: string,
): Promise<ExtractedDocxImage[]> {
  await fs.mkdir(outputDir, { recursive: true });

  const buffer = await fs.readFile(docxPath);
  const zip = await JSZip.loadAsync(buffer);

  const results: ExtractedDocxImage[] = [];
  let counter = 0;

  const mediaFiles = Object.keys(zip.files).filter((name) =>
    name.startsWith('word/media/'),
  );

  for (const mediaPath of mediaFiles.sort()) {
    const ext = path.extname(mediaPath).toLowerCase();
    const mimeType = MIME_BY_EXT[ext];
    if (!mimeType) continue; // skip EMF, WMF, and unknown formats

    const imageBuffer = Buffer.from(await zip.files[mediaPath].async('arraybuffer'));
    counter++;

    const paddedIdx = String(counter).padStart(3, '0');
    const filename = `${basename}_img_${paddedIdx}${ext}`;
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
