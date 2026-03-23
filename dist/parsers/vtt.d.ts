/**
 * VTT / SRT Meeting Transcript Parser
 *
 * Handles WebVTT (.vtt) and SubRip (.srt) subtitle files — the standard export
 * formats from video conferencing platforms (Zoom, Microsoft Teams, Google Meet,
 * Webex). Both formats encode the same information: a sequence of timed cue
 * blocks containing timestamped dialogue text.
 *
 * Key format differences handled by this parser:
 *   - VTT files begin with a "WEBVTT" header line; SRT files do not
 *   - SRT timestamps use a comma decimal separator (00:00:05,123)
 *   - VTT timestamps use a period decimal separator (00:00:05.123)
 *   - SRT cue blocks are prefixed with a sequential integer index
 *   - VTT supports optional cue identifiers, NOTE blocks, and styling metadata
 *
 * Decision: deterministic parsing over LLM.
 *   Both formats are fully specified and machine-readable. A regex-based parser
 *   is faster, cheaper, and produces identical output across runs. An LLM would
 *   only add value for speaker diarisation on transcripts that lack speaker
 *   labels entirely — a post-processing step that can be added later, selectively.
 *
 * What is preserved:
 *   - All dialogue text
 *   - Start timestamps (link chunks back to video positions for citation)
 *   - Speaker attribution where the platform embedded it ("Speaker: text")
 *
 * What is lost:
 *   - End timestamps (start time is sufficient for retrieval use-cases)
 *   - VTT cue positioning and styling attributes (irrelevant for text ingestion)
 *   - VTT NOTE and REGION blocks (metadata, not dialogue)
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class VttParser implements Parser {
    /**
     * Parse a VTT or SRT meeting transcript file into structured Markdown.
     *
     * Processing steps:
     *   1. Read the file as UTF-8 text
     *   2. Split into cue blocks; parse each timestamp and dialogue line
     *   3. Extract speaker attribution from "Speaker: text" patterns
     *   4. Group cues into 5-minute Markdown sections
     *   5. Return with confidence_score 1.0 for non-empty structured transcripts
     *
     * Failure modes:
     *   - File unreadable → 'failed', confidence 0.0
     *   - File readable but no cues found → 'partial', confidence 0.3
     *     (Likely a malformed or empty transcript — flag for human review rather
     *     than silently producing an empty document store entry)
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=vtt.d.ts.map