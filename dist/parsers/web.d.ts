/**
 * Web URL Parser
 *
 * Decision: Jina Reader (r.jina.ai) as the primary web-to-Markdown converter.
 *
 * Why Jina Reader over a raw fetch + HTML parser?
 *   Raw HTML from most modern web pages contains heavy boilerplate: navigation,
 *   ads, footers, cookie banners, script tags, and inline styles. Stripping these
 *   accurately requires a full DOM understanding plus heuristics for main-content
 *   detection. Jina Reader handles all of this server-side and returns clean
 *   Markdown — zero setup, no API key, and free for reasonable usage.
 *
 * Why not Playwright/Puppeteer for JS-rendered pages?
 *   Headless browsers add significant infrastructure weight (Chromium binary,
 *   ~300 MB). For the typical RFP ingestion case (government agency pages,
 *   vendor documentation, procurement portals), Jina Reader handles JS-rendered
 *   content adequately. Playwright is a better choice if we encounter auth-gated
 *   or heavily JavaScript-driven content at scale.
 *
 * What is preserved:
 *   - Main article/document text
 *   - Headings and document structure (as Markdown `#`/`##`)
 *   - Lists, tables, and code blocks
 *
 * What is lost:
 *   - Navigation menus, sidebars, ads (intentionally stripped)
 *   - Images (replaced with alt text if present)
 *   - Interactive elements (forms, dropdowns)
 *
 * LLM usage: None.
 *   Web content is already in a semi-structured text form. Jina Reader's
 *   content extraction is deterministic enough for our purposes. An LLM would
 *   add value for pages that mix structured and unstructured data in ambiguous
 *   ways (e.g., data tables embedded in prose) — a case we can address with
 *   a targeted post-processing step if it materialises.
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class WebParser implements Parser {
    /**
     * Fetch a web page via Jina Reader and return it as clean Markdown.
     *
     * Processing steps:
     *   1. Prepend the Jina Reader base URL to the target URL
     *   2. Request Markdown format via Accept and X-Return-Format headers
     *   3. Enforce a 30-second timeout (AbortSignal) — web fetches can hang
     *      indefinitely on slow or unresponsive servers
     *   4. Truncate content beyond MAX_CONTENT_CHARS and flag as 'partial'
     *   5. Derive a readable source_file label from the URL's hostname + path
     *
     * Confidence score:
     *   - 1.0 if full content was retrieved successfully
     *   - 0.7 if content was truncated at MAX_CONTENT_CHARS (partial — page was
     *     too large but the most important content is likely in the first portion)
     *   - 0.3 if Jina Reader returned an empty response (possible JS-only page)
     *   - 0.0 if the fetch threw (network error, timeout, HTTP error)
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=web.d.ts.map