/**
 * images/describe.ts — AI image description via GPT-4o Vision
 *
 * Reads an image from disk, encodes it as base64, and asks GPT-4o to describe
 * it in the context of a business document. The description is then:
 *   1. Injected into the .md chunk body as alt text for the image link
 *   2. Stored in the DB (ai_description column)
 *   3. Embedded with text-embedding-3-small so the image can be found by search
 *
 * This function never throws — on any error it returns a fallback string so
 * the rest of the pipeline (DB insert, .md file write) can always complete.
 */
/**
 * Generate an AI description of an image using GPT-4o Vision.
 *
 * @param imagePath  Absolute path to the image file on disk
 * @param mimeType   MIME type string (e.g. "image/png")
 * @param apiKey     OpenAI API key
 * @param model      Vision model to use (default: gpt-4o)
 * @returns          Natural language description (never throws — returns fallback on error)
 */
export declare function describeImage(imagePath: string, mimeType: string, apiKey: string, model?: string): Promise<string>;
//# sourceMappingURL=describe.d.ts.map