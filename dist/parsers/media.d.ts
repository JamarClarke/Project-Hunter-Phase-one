/**
 * Audio / Video Parser
 *
 * Decision: OpenAI Whisper API (whisper-1) as the transcription engine.
 *
 * Why Whisper over other speech-to-text APIs?
 *   Whisper achieves near-human accuracy on English speech and handles
 *   accented speech, technical terminology, and mixed-language content better
 *   than most alternatives. The API version requires no infrastructure
 *   management, and the cost is low relative to the value of having accurate
 *   transcripts for proposal work.
 *
 * Why is this the one place in the pipeline where an LLM is used?
 *   Audio and video have no deterministic text representation — there is no
 *   "read the bytes and get text" path for speech. Whisper is the best
 *   available tool for this specific sub-problem. Its usage is scoped: it
 *   only runs on media files, and it only produces a transcript. It does not
 *   summarise, interpret, or restructure — that is left to downstream stages.
 *
 * Whisper API constraints:
 *   - Supported natively: .mp3, .mp4, .mpeg, .mpga, .m4a, .wav, .webm
 *   - File size limit: 25 MB per request
 *   - Unsupported video formats (mkv, mov, avi, flv) must be converted to
 *     audio first via ffmpeg before sending to the API
 *
 * ffmpeg integration:
 *   fluent-ffmpeg + @ffmpeg-installer/ffmpeg are optional dependencies. If
 *   not installed, the parser attempts to send the file to Whisper directly
 *   (which will fail for unsupported formats) and emits a manual conversion
 *   command in warnings[] so operators know how to resolve it.
 *
 * What is preserved:
 *   - Full spoken content
 *   - Segment-level timestamps (from verbose_json response format)
 *
 * What is lost:
 *   - Speaker diarisation (Whisper does not attribute speech to speakers)
 *   - Non-speech audio (music, sound effects)
 *   - Visual content from video (slides, screen shares, whiteboards)
 */
import { Parser, ParsedDocument, IngestOptions } from '../types';
export declare class MediaParser implements Parser {
    /**
     * Transcribe an audio or video file using the OpenAI Whisper API.
     *
     * Processing steps:
     *   1. Validate that OPENAI_API_KEY is available (hard requirement for Whisper)
     *   2. Check file size — reject files > 25 MB with a split command in warnings
     *   3. For video formats not natively supported by Whisper, attempt ffmpeg extraction
     *   4. Send the audio file to Whisper with verbose_json format to get segments
     *   5. Format segments as `[HH:MM:SS] text` lines (one per Whisper segment)
     *   6. Fall back to the raw text field if the response lacks segment data
     *   7. Clean up any temporary extracted audio file
     *
     * Confidence score:
     *   - 1.0 if Whisper returns a non-empty transcript
     *   - 0.5 if Whisper returned an empty transcript (unusual — flagged as partial)
     *   - 0.0 if Whisper API call fails or file exceeds size limit
     *
     * Failure handling:
     *   Over-size files and transcription errors are caught here and reflected in
     *   warnings[] with actionable guidance (split command, format conversion command).
     *   Temp files are cleaned up in the finally block regardless of outcome.
     */
    parse(source: string, options: IngestOptions): Promise<ParsedDocument>;
}
//# sourceMappingURL=media.d.ts.map