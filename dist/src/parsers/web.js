"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebParser = void 0;
/** Base URL for Jina Reader — prepend to any target URL to get clean Markdown */
const JINA_BASE = 'https://r.jina.ai/';
/** Abort web fetches that take longer than this to avoid blocking the pipeline */
const TIMEOUT_MS = 30_000;
/**
 * Maximum characters to retain from a single web page.
 * ~125k tokens at ~4 chars/token — well above the largest practical chunk target.
 * Pages beyond this are almost certainly not a single coherent document and
 * would produce too many chunks to be useful without further curation.
 */
const MAX_CONTENT_CHARS = 500_000;
class WebParser {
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
    async parse(source, options) {
        const warnings = [];
        let parseStatus = 'success';
        let content = '';
        let confidence = 1.0;
        try {
            const response = await fetch(`${JINA_BASE}${source}`, {
                headers: {
                    Accept: 'text/markdown',
                    // X-Return-Format is the Jina-specific header to request Markdown output
                    'X-Return-Format': 'markdown',
                },
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status} ${response.statusText}`);
            }
            content = (await response.text()).trim();
            if (content.length > MAX_CONTENT_CHARS) {
                // Page is unusually large — truncate and flag as partial so downstream
                // stages know the source was not fully processed. The first portion of
                // a web page is usually the most relevant (navigation at top, body
                // content, then footers/pagination at bottom).
                content = content.slice(0, MAX_CONTENT_CHARS);
                parseStatus = 'partial';
                confidence = 0.7;
                warnings.push(`Content truncated at ${MAX_CONTENT_CHARS.toLocaleString()} characters.`);
            }
            if (!content) {
                // Jina Reader returned nothing — likely a JavaScript-only page that
                // requires a headless browser to render
                parseStatus = 'partial';
                confidence = 0.3;
                warnings.push('Jina Reader returned empty content for this URL.');
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`Web fetch failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        // Build a human-readable source_file label from the URL.
        // Using hostname + path (without trailing slash) is more meaningful than
        // the full URL (which may include query parameters irrelevant to the content).
        let sourceFile = source;
        try {
            const url = new URL(source);
            sourceFile = (url.hostname + url.pathname).replace(/\/$/, '') || url.hostname;
        }
        catch {
            // Malformed URL — leave sourceFile as the raw input string
        }
        return {
            content,
            metadata: {
                source_file: sourceFile,
                source_type: 'web',
                ingested_at: new Date().toISOString(),
                project_id: options.project_id,
                client_id: options.client_id,
                parse_status: parseStatus,
                confidence_score: confidence,
                source_url: source,
                ...(warnings.length && { warnings }),
            },
        };
    }
}
exports.WebParser = WebParser;
//# sourceMappingURL=web.js.map