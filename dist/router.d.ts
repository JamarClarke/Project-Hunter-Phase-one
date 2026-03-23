/**
 * router.ts — File Type Router
 *
 * Detects the source format and returns the correct parser instance.
 *
 * Decision: centralise routing logic here instead of distributing it across
 * individual parsers. This means:
 *   1. Adding a new format requires exactly one change (registerParser call)
 *      with zero modifications to existing parsers or the orchestrator.
 *   2. The routing decision is visible and testable in isolation.
 *   3. Early failure on unsupported types prevents wasted I/O — there is no
 *      point reading a 500 MB file before discovering we have no parser for it.
 *
 * Routing priority (highest to lowest):
 *   1. YouTube URL pattern — checked before generic HTTP to avoid misrouting
 *      YouTube embeds to the generic web parser (which would return the HTML
 *      page rather than the transcript).
 *   2. Any other http(s):// URL → WebParser (Jina Reader)
 *   3. File extension → registry lookup
 */
import { Parser, ParserFactory } from './types';
/**
 * Register a custom parser for a file extension.
 *
 * Use this to add support for new input types without touching core pipeline
 * logic. The extension is normalised to lowercase so callers do not need to
 * worry about casing.
 *
 * @example
 * registerParser('.epub', () => new EpubParser());
 * registerParser('.csv',  () => new CsvParser());
 */
export declare function registerParser(extension: string, factory: ParserFactory): void;
export interface RouteResult {
    parser: Parser;
    /** Human-readable type string passed back to the orchestrator (e.g. 'pdf', 'youtube', 'mp4') */
    detectedType: string;
}
/**
 * Inspect a file path or URL and return the correct parser instance.
 *
 * Throws if no parser is registered for the source, giving the caller a clear
 * error message with the extension that failed. This is a hard fail by design:
 * silently returning a no-op parser would produce an empty document store entry
 * with no warning, which is harder to debug than an explicit exception.
 *
 * @param source  Absolute file path or full URL (http/https)
 * @throws {Error} When no parser is registered for the detected format
 */
export declare function route(source: string): RouteResult;
//# sourceMappingURL=router.d.ts.map