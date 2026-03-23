"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.describeImage = describeImage;
const promises_1 = __importDefault(require("fs/promises"));
const openai_1 = __importDefault(require("openai"));
const DEFAULT_VISION_MODEL = process.env.VISION_MODEL ?? 'gpt-4o';
const SYSTEM_PROMPT = 'You are analyzing images extracted from business documents such as RFPs, proposals, ' +
    'reports, and presentations. Describe the image content clearly and concisely, ' +
    'focusing on: what type of visual it is (chart, diagram, photo, screenshot, table, etc.), ' +
    'the key information or data it conveys, and any notable labels, titles, or callouts. ' +
    'If the image is a chart or graph, describe the data trends. ' +
    'If it is a diagram, describe the relationships shown. ' +
    'Keep the description to 2–4 sentences. Do not speculate beyond what is visible.';
/**
 * Generate an AI description of an image using GPT-4o Vision.
 *
 * @param imagePath  Absolute path to the image file on disk
 * @param mimeType   MIME type string (e.g. "image/png")
 * @param apiKey     OpenAI API key
 * @param model      Vision model to use (default: gpt-4o)
 * @returns          Natural language description (never throws — returns fallback on error)
 */
async function describeImage(imagePath, mimeType, apiKey, model = DEFAULT_VISION_MODEL) {
    try {
        const imageBuffer = await promises_1.default.readFile(imagePath);
        const base64 = imageBuffer.toString('base64');
        const dataUrl = `data:${mimeType};base64,${base64}`;
        const client = new openai_1.default({ apiKey });
        const response = await client.chat.completions.create({
            model,
            max_tokens: 300,
            messages: [
                {
                    role: 'user',
                    content: [
                        { type: 'text', text: SYSTEM_PROMPT },
                        {
                            type: 'image_url',
                            image_url: { url: dataUrl, detail: 'low' },
                        },
                    ],
                },
            ],
        });
        const text = response.choices[0]?.message?.content?.trim();
        return text || '[Image description unavailable]';
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[describe-image] Failed to describe ${imagePath}: ${msg}`);
        return '[Image description unavailable]';
    }
}
//# sourceMappingURL=describe.js.map