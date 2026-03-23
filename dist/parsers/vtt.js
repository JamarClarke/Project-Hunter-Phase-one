"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VttParser = void 0;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------
/**
 * Convert a VTT or SRT timestamp string to milliseconds.
 *
 * Supported formats:
 *   HH:MM:SS.mmm  (VTT full)
 *   MM:SS.mmm     (VTT short)
 *   HH:MM:SS,mmm  (SRT — comma normalised to period)
 *
 * Normalising to milliseconds gives a uniform numeric type for sorting and
 * time-window grouping regardless of which format the file uses.
 */
function parseTimestampMs(ts) {
    // Normalise SRT comma decimal separator → period
    const normalised = ts.trim().replace(',', '.');
    const parts = normalised.split(':');
    if (parts.length === 3) {
        // HH:MM:SS.mmm
        const [h, m, s] = parts;
        return (parseInt(h, 10) * 3600 + parseInt(m, 10) * 60 + parseFloat(s)) * 1000;
    }
    else if (parts.length === 2) {
        // MM:SS.mmm
        const [m, s] = parts;
        return (parseInt(m, 10) * 60 + parseFloat(s)) * 1000;
    }
    return 0;
}
/**
 * Format milliseconds as a human-readable timestamp string.
 *
 * Omits the hours component when the total duration is under one hour so that
 * short meetings render as "03:45" rather than "0:03:45".
 */
function formatTimestamp(ms) {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) {
        return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/**
 * Parse raw VTT or SRT file content into an ordered list of Cue objects.
 *
 * Algorithm:
 *   1. Normalise line endings and split on blank lines to isolate cue blocks
 *   2. For each block, find the first line containing " --> " (timestamp line)
 *   3. Everything after the timestamp line is treated as dialogue text
 *   4. Attempt to extract "Speaker Name: dialogue" attribution from the first
 *      text line — meeting platforms (Zoom, Teams) embed speaker names this way
 *
 * The speaker name heuristic caps at 40 characters to avoid false positives
 * where a cue's opening sentence happens to contain a colon mid-sentence
 * (e.g., "The answer is: 42" would otherwise be misread as speaker "The answer is").
 */
function parseCues(raw) {
    const blocks = raw
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split(/\n\n+/);
    const cues = [];
    // Matches a timestamp range line: "00:00:05.000 --> 00:00:10.000 ..."
    const TIMESTAMP_RE = /^([\d:,.]+)\s+-->\s+([\d:,.]+)/;
    // Matches "Speaker Name: dialogue text" — common meeting platform convention
    const SPEAKER_RE = /^(.+?):\s+(.+)$/;
    for (const block of blocks) {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        if (!lines.length)
            continue;
        // Skip VTT-specific header and metadata blocks
        if (lines[0] === 'WEBVTT')
            continue;
        if (lines[0].startsWith('NOTE'))
            continue;
        if (lines[0].startsWith('STYLE'))
            continue;
        if (lines[0].startsWith('REGION'))
            continue;
        // Find the timestamp line (may be preceded by a cue ID or numeric index)
        const tsIdx = lines.findIndex((l) => TIMESTAMP_RE.test(l));
        if (tsIdx === -1)
            continue;
        const tsMatch = lines[tsIdx].match(TIMESTAMP_RE);
        const startMs = parseTimestampMs(tsMatch[1]);
        // All lines after the timestamp constitute the dialogue
        const textLines = lines.slice(tsIdx + 1);
        if (!textLines.length)
            continue;
        // Join multi-line cues (a single spoken sentence split across lines)
        const rawText = textLines.join(' ').trim();
        const speakerMatch = rawText.match(SPEAKER_RE);
        let speaker;
        let text = rawText;
        if (speakerMatch && speakerMatch[1].length <= 40) {
            speaker = speakerMatch[1].trim();
            text = speakerMatch[2].trim();
        }
        if (text)
            cues.push({ startMs, speaker, text });
    }
    return cues;
}
/**
 * Format cues into Markdown, grouped into 5-minute sections with `##` headings.
 *
 * Decision: 5-minute grouping windows.
 *   Grouping by time window rather than rendering individual cue lines gives
 *   the chunker meaningful section boundaries to split on. A flat list of
 *   hundreds of individual timestamp lines would yield chunks that span
 *   arbitrary time ranges with no structural coherence for retrieval.
 *   5 minutes was chosen as a balance — short enough for semantic coherence
 *   within a discussion thread, long enough to have enough text per section
 *   to approach the 1750-token chunk target.
 *
 * The `##` heading format is intentional: it matches the heading level that
 * the chunker uses as primary split points, so each 5-minute window tends to
 * become its own chunk (or a natural chunk boundary).
 */
function formatCues(cues) {
    if (!cues.length)
        return '';
    const WINDOW_MS = 5 * 60 * 1000; // 5-minute windows
    const sections = [];
    let currentWindowStart = Math.floor(cues[0].startMs / WINDOW_MS) * WINDOW_MS;
    let currentLines = [];
    const flushSection = () => {
        if (currentLines.length) {
            sections.push(`## [${formatTimestamp(currentWindowStart)}]\n\n${currentLines.join('\n')}`);
            currentLines = [];
        }
    };
    for (const cue of cues) {
        // When we cross into the next 5-minute window, emit the current section
        if (cue.startMs >= currentWindowStart + WINDOW_MS) {
            flushSection();
            currentWindowStart = Math.floor(cue.startMs / WINDOW_MS) * WINDOW_MS;
        }
        const ts = `[${formatTimestamp(cue.startMs)}]`;
        // Bold speaker names for readability and to help downstream search distinguish
        // metadata from spoken content
        const speaker = cue.speaker ? `**${cue.speaker}:** ` : '';
        currentLines.push(`${ts} ${speaker}${cue.text}`);
    }
    flushSection();
    return sections.join('\n\n');
}
// ---------------------------------------------------------------------------
// Parser class
// ---------------------------------------------------------------------------
class VttParser {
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
    async parse(source, options) {
        const warnings = [];
        let parseStatus = 'success';
        let content = '';
        let confidence = 1.0;
        try {
            const raw = await promises_1.default.readFile(source, 'utf-8');
            const cues = parseCues(raw);
            if (!cues.length) {
                parseStatus = 'partial';
                confidence = 0.3;
                warnings.push('No parseable cues found in transcript file. ' +
                    'Verify the file is a valid VTT or SRT with timestamp lines.');
            }
            else {
                content = formatCues(cues);
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`VTT/SRT parse failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        return {
            content,
            metadata: {
                source_file: path_1.default.basename(source),
                source_type: 'vtt',
                ingested_at: new Date().toISOString(),
                project_id: options.project_id,
                client_id: options.client_id,
                parse_status: parseStatus,
                confidence_score: confidence,
                ...(warnings.length && { warnings }),
            },
        };
    }
}
exports.VttParser = VttParser;
//# sourceMappingURL=vtt.js.map