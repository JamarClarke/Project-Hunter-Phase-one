/**
 * YouTube Transcript Parser
 *
 * Decision: youtube-transcript library (auto-captions API) as primary path;
 * yt-dlp as a documented fallback.
 *
 * Why this approach over downloading the video and running Whisper?
 *   When YouTube already has a transcript (auto-generated or manually uploaded),
 *   fetching it is instant, free, and produces higher-quality output than
 *   Whisper on compressed web video audio. We only fall back to Whisper-based
 *   processing if the transcript API fails (private video, disabled captions,
 *   region block).
 *
 * Fallback strategy:
 *   Rather than silently failing, the parser emits an actionable yt-dlp command
 *   in warnings[]. This keeps the failure transparent: the operator can copy the
 *   command, download the audio, and re-ingest via the MediaParser — no guessing.
 *
 * What is preserved:
 *   - Full transcript text
 *   - Start timestamps (grouped into 30-second blocks for readability)
 *
 * What is lost:
 *   - Speaker diarisation (YouTube transcripts do not include speaker labels)
 *   - End timestamps (redundant given 30-second grouping)
 *   - Chapter markers (not available via the transcript API)
 *
 * LLM usage:
 *   Auto-generated YouTube captions occasionally contain transcription errors
 *   (homophones, proper nouns). An LLM cleanup pass could improve accuracy,
 *   but adds cost and latency. We defer that to an optional post-processing
 *   step rather than applying it unconditionally to all transcripts.
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class YoutubeParser implements Parser {
    /**
     * Fetch and format the transcript for a YouTube video.
     *
     * Processing steps:
     *   1. Extract the 11-character video ID from the URL
     *   2. Fetch transcript items via the YouTube captions API
     *   3. Group items into 30-second blocks with timestamp prefixes
     *   4. Return as a flat Markdown document
     *
     * Confidence score:
     *   - 1.0 if transcript was fetched and contains text
     *   - 0.5 if the API returned items but they were all empty after trimming
     *   - 0.0 if the transcript API failed entirely (fallback command in warnings)
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=youtube.d.ts.map