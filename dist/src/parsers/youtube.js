"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.YoutubeParser = void 0;
// youtube-transcript ships as ESM; use dynamic import to stay CJS-compatible.
// The double-fallback handles both the named export and the default export
// shapes seen across different published versions of the package.
async function fetchTranscript(videoId) {
    const mod = await Promise.resolve().then(() => __importStar(require('youtube-transcript')));
    const YT = mod.YoutubeTranscript ??
        mod
            .default?.YoutubeTranscript;
    return YT.fetchTranscript(videoId);
}
/**
 * Extract the 11-character video ID from any YouTube URL variant.
 *
 * Supported formats:
 *   https://www.youtube.com/watch?v=dQw4w9WgXcQ
 *   https://youtu.be/dQw4w9WgXcQ
 *   https://www.youtube.com/embed/dQw4w9WgXcQ
 *   https://www.youtube.com/shorts/dQw4w9WgXcQ
 *
 * Returns null if no 11-character ID can be extracted — the caller then throws
 * with a clear error rather than attempting to fetch with an invalid ID.
 */
function extractVideoId(url) {
    const patterns = [
        /[?&]v=([a-zA-Z0-9_-]{11})/, // Standard watch URL
        /youtu\.be\/([a-zA-Z0-9_-]{11})/, // Short URL
        /embed\/([a-zA-Z0-9_-]{11})/, // Embed URL
        /shorts\/([a-zA-Z0-9_-]{11})/, // Shorts URL
    ];
    for (const re of patterns) {
        const m = url.match(re);
        if (m)
            return m[1];
    }
    return null;
}
/**
 * Format a total-seconds value as MM:SS (or H:MM:SS if over one hour).
 * Used to prefix each 30-second transcript block.
 */
function formatTimestamp(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = Math.floor(totalSeconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/**
 * Group raw transcript items into 30-second blocks and format as Markdown lines.
 *
 * Decision: 30-second grouping.
 *   Individual caption items from the YouTube API are typically 2–5 seconds each,
 *   producing hundreds of lines for a long video. Grouping into 30-second blocks
 *   balances readability (short enough to locate a specific moment) with
 *   downstream chunk coherence (fewer, denser paragraphs for the chunker to work with).
 *
 * Each block is prefixed with a [MM:SS] timestamp so that retrieved chunks can
 * be linked back to a specific point in the video — useful for citation in proposals.
 */
function formatTranscript(items) {
    const BLOCK_SECONDS = 30;
    const blocks = [];
    let group = [];
    let groupStart = 0;
    for (const item of items) {
        const startSec = item.offset / 1000;
        if (group.length > 0 && startSec - groupStart >= BLOCK_SECONDS) {
            // Current 30-second window is full — emit it and start a new one
            blocks.push(`[${formatTimestamp(groupStart)}] ${group.join(' ')}`);
            group = [];
            groupStart = startSec;
        }
        if (group.length === 0)
            groupStart = startSec;
        const text = item.text.trim();
        if (text)
            group.push(text);
    }
    // Flush the final partial block
    if (group.length)
        blocks.push(`[${formatTimestamp(groupStart)}] ${group.join(' ')}`);
    return blocks.join('\n');
}
class YoutubeParser {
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
    async parse(source, options) {
        const videoId = extractVideoId(source);
        if (!videoId)
            throw new Error(`Cannot extract video ID from: ${source}`);
        const warnings = [];
        let parseStatus = 'success';
        let content = '';
        let confidence = 1.0;
        try {
            const items = await fetchTranscript(videoId);
            content = formatTranscript(items);
            if (!content.trim()) {
                parseStatus = 'partial';
                confidence = 0.5;
                warnings.push('Transcript was empty after formatting.');
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`YouTube transcript unavailable: ${msg}`);
            // Surface an actionable fallback command rather than just saying "failed".
            // The operator can run this to download the audio and re-ingest via MediaParser.
            warnings.push(`Fallback: download audio with yt-dlp and ingest locally — ` +
                `yt-dlp -x --audio-format mp3 -o audio.mp3 "${source}"`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        return {
            content,
            metadata: {
                source_file: `youtube_${videoId}`,
                source_type: 'youtube',
                ingested_at: new Date().toISOString(),
                project_id: options.project_id,
                client_id: options.client_id,
                parse_status: parseStatus,
                confidence_score: confidence,
                source_url: source,
                video_id: videoId,
                ...(warnings.length && { warnings }),
            },
        };
    }
}
exports.YoutubeParser = YoutubeParser;
//# sourceMappingURL=youtube.js.map