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

import path from 'path';
import { Parser, ParserFactory } from './types';
import { PdfParser } from './parsers/pdf';
import { DocxParser } from './parsers/docx';
import { PptxParser } from './parsers/pptx';
import { YoutubeParser } from './parsers/youtube';
import { WebParser } from './parsers/web';
import { MediaParser } from './parsers/media';
import { TextParser } from './parsers/text';
import { VttParser } from './parsers/vtt';

// Regex that matches all common YouTube URL shapes.
// Must come before the generic https:// check because YouTube URLs are also
// valid https:// URLs — order matters.
const YOUTUBE_RE =
  /^https?:\/\/(www\.)?(youtube\.com\/(watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)/;

// Audio and video extensions routed to the MediaParser (Whisper transcription).
// Kept as Sets for O(1) lookup when iterating over many file paths.
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac', '.wma', '.opus']);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm', '.wmv', '.flv', '.m4v']);

/**
 * Extension → parser factory registry.
 *
 * Factories (functions that return a new parser instance) are stored rather
 * than singleton instances so that each parse call gets a fresh, stateless
 * parser — important for concurrent `ingestBatch()` calls where parsers must
 * not share internal state.
 *
 * Decision: Map keyed by lowercased extension string rather than MIME type.
 *   MIME types require an additional lookup step and are not always available
 *   from a bare file path. Extension-based routing covers the practical cases
 *   and is easy to extend.
 */
const registry = new Map<string, ParserFactory>([
  // Document formats
  ['.pdf',  () => new PdfParser()],
  ['.docx', () => new DocxParser()],
  ['.pptx', () => new PptxParser()],

  // Plain text and Markdown — already in the target format; minimal processing
  ['.txt',  () => new TextParser()],
  ['.md',   () => new TextParser()],
  ['.markdown', () => new TextParser()],

  // Meeting transcript formats — timestamped dialogue with speaker attribution
  ['.vtt',  () => new VttParser()],
  ['.srt',  () => new VttParser()],
]);

// Register all audio and video extensions to the MediaParser in bulk.
// Done programmatically to avoid duplicating the extension lists defined above.
for (const ext of AUDIO_EXTS) registry.set(ext, () => new MediaParser());
for (const ext of VIDEO_EXTS) registry.set(ext, () => new MediaParser());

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
export function registerParser(extension: string, factory: ParserFactory): void {
  registry.set(extension.toLowerCase(), factory);
}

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
export function route(source: string): RouteResult {
  // Priority 1: YouTube URL — must be checked before generic https:// fallthrough
  if (YOUTUBE_RE.test(source)) {
    return { parser: new YoutubeParser(), detectedType: 'youtube' };
  }

  // Priority 2: Any other web URL → Jina Reader web parser
  if (source.startsWith('http://') || source.startsWith('https://')) {
    return { parser: new WebParser(), detectedType: 'web' };
  }

  // Priority 3: File extension lookup in the registry
  const ext = path.extname(source).toLowerCase();
  const factory = registry.get(ext);

  if (!factory) {
    throw new Error(
      `No parser registered for extension "${ext || '(none)'}". ` +
        `Supported extensions: ${[...registry.keys()].sort().join(', ')}. ` +
        `Use registerParser() to add support for new file types.`,
    );
  }

  return { parser: factory(), detectedType: ext.slice(1) };
}
