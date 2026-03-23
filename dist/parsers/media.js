"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaParser = void 0;
const fs_1 = __importDefault(require("fs"));
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const os_1 = __importDefault(require("os"));
const openai_1 = __importDefault(require("openai"));
/** Formats natively accepted by the Whisper API without conversion */
const WHISPER_SUPPORTED = new Set(['.mp3', '.mp4', '.mpeg', '.mpga', '.m4a', '.wav', '.webm']);
/** Video extensions — determines whether source_type is 'video' or 'audio' */
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm', '.wmv', '.flv', '.m4v']);
/** Whisper API hard limit — files above this must be split before ingestion */
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
/**
 * Format seconds as HH:MM:SS or MM:SS for segment timestamp prefixes.
 * Hours component is only included for segments beyond the first hour.
 */
function formatTimestamp(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return h > 0
        ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/**
 * Return the duration of an audio/video file in seconds via ffprobe.
 * Returns null if fluent-ffmpeg is unavailable or the probe fails.
 */
async function tryGetDuration(inputPath) {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ffmpeg = require('fluent-ffmpeg');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ffprobePath = require('@ffprobe-installer/ffprobe').path;
        ffmpeg.setFfmpegPath(ffmpegPath);
        ffmpeg.setFfprobePath(ffprobePath);
        return await new Promise((resolve, reject) => {
            ffmpeg.ffprobe(inputPath, (err, metadata) => {
                if (err)
                    reject(err);
                else
                    resolve(metadata.format.duration ?? 0);
            });
        });
    }
    catch {
        return null;
    }
}
/**
 * Split an audio/video file into sequentially numbered MP3 segments.
 * Each segment starts at 0 s (reset_timestamps 1) so Whisper timestamps
 * are relative to the segment start and can be shifted by an offset.
 * Returns sorted absolute paths of the produced segment files.
 */
async function splitIntoSegments(inputPath, segmentSeconds, outDir) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ffmpeg = require('fluent-ffmpeg');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
    ffmpeg.setFfmpegPath(ffmpegPath);
    const pattern = path_1.default.join(outDir, 'seg_%03d.mp3');
    await new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .noVideo()
            .audioCodec('libmp3lame')
            .outputOptions([
            '-f segment',
            `-segment_time ${segmentSeconds}`,
            '-reset_timestamps 1',
        ])
            .output(pattern)
            .on('end', () => resolve())
            .on('error', (err) => reject(err))
            .run();
    });
    const files = await promises_1.default.readdir(outDir);
    return files
        .filter(f => /^seg_\d+\.mp3$/.test(f))
        .sort()
        .map(f => path_1.default.join(outDir, f));
}
/**
 * Attempt to extract audio from a video file using fluent-ffmpeg.
 *
 * Decision: optional dependency, not a hard requirement.
 *   Most users ingesting audio files won't need ffmpeg. Making it optional
 *   keeps the install footprint small for common cases. The `require()` calls
 *   inside a try/catch mean the function gracefully returns null if the
 *   packages are not installed, rather than crashing at module load time.
 *
 * The extracted audio is written to a temp file, transcribed, then deleted.
 * Temp files are named with a timestamp to prevent collisions in concurrent runs.
 *
 * @returns Path to extracted .mp3 file, or null if ffmpeg is unavailable
 */
async function tryExtractAudio(inputPath) {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ffmpeg = require('fluent-ffmpeg');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
        ffmpeg.setFfmpegPath(ffmpegPath);
        const outPath = path_1.default.join(os_1.default.tmpdir(), `intellibus_audio_${Date.now()}.mp3`);
        await new Promise((resolve, reject) => {
            ffmpeg(inputPath)
                .noVideo() // strip video track — audio only
                .audioCodec('libmp3lame') // encode as MP3 for Whisper compatibility
                .output(outPath)
                .on('end', () => resolve())
                .on('error', (err) => reject(err))
                .run();
        });
        return outPath;
    }
    catch {
        // fluent-ffmpeg or @ffmpeg-installer not installed — return null and
        // let the caller decide how to handle the unsupported format
        return null;
    }
}
class MediaParser {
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
    async parse(source, options) {
        const apiKey = options.openai_api_key ?? process.env.OPENAI_API_KEY;
        if (!apiKey) {
            throw new Error('OPENAI_API_KEY is required for audio/video transcription. ' +
                'Set it in .env or pass openai_api_key in IngestOptions.');
        }
        const ext = path_1.default.extname(source).toLowerCase();
        const sourceType = VIDEO_EXTS.has(ext) ? 'video' : 'audio';
        const warnings = [];
        let parseStatus = 'success';
        let content = '';
        let confidence = 1.0;
        let tempFile = null;
        try {
            const stat = await promises_1.default.stat(source);
            if (stat.size > MAX_FILE_BYTES) {
                const sizeMb = (stat.size / 1024 / 1024).toFixed(1);
                const duration = await tryGetDuration(source);
                if (!duration || duration <= 0) {
                    // ffmpeg unavailable or probe failed — emit manual split command and fail
                    warnings.push(`File is ${sizeMb} MB — exceeds the 25 MB Whisper limit. ` +
                        `Split it first: ffmpeg -i "${source}" -f segment -segment_time 600 ` +
                        `-c copy out_%03d${ext}`);
                    return {
                        content: '',
                        metadata: {
                            source_file: path_1.default.basename(source),
                            source_type: sourceType,
                            ingested_at: new Date().toISOString(),
                            project_id: options.project_id,
                            client_id: options.client_id,
                            parse_status: 'failed',
                            confidence_score: 0.0,
                            warnings,
                        },
                    };
                }
                // Compute a segment duration that keeps each output file under 25 MB.
                // Subtract a 5-second safety margin to absorb MP3 frame boundary rounding.
                const bps = stat.size / duration;
                const targetSeconds = Math.max(60, Math.floor(MAX_FILE_BYTES / bps) - 5);
                const tmpDir = path_1.default.join(os_1.default.tmpdir(), `intellibus_split_${Date.now()}`);
                await promises_1.default.mkdir(tmpDir, { recursive: true });
                try {
                    const segments = await splitIntoSegments(source, targetSeconds, tmpDir);
                    warnings.push(`File split into ${segments.length} segment(s) for transcription.`);
                    const openai = new openai_1.default({ apiKey });
                    const model = options.whisper_model ?? process.env.WHISPER_MODEL ?? 'whisper-1';
                    const lines = [];
                    for (let i = 0; i < segments.length; i++) {
                        const offset = i * targetSeconds;
                        const tx = await openai.audio.transcriptions.create({
                            file: fs_1.default.createReadStream(segments[i]),
                            model,
                            response_format: 'verbose_json',
                            timestamp_granularities: ['segment'],
                        });
                        const segs = tx
                            .segments ?? [];
                        if (segs.length > 0) {
                            lines.push(...segs.map(s => `[${formatTimestamp(s.start + offset)}] ${s.text.trim()}`));
                        }
                        else if (tx.text.trim()) {
                            lines.push(`[${formatTimestamp(offset)}] ${tx.text.trim()}`);
                        }
                        // Delete each segment immediately after transcription to minimise disk usage
                        await promises_1.default.unlink(segments[i]).catch(() => undefined);
                    }
                    content = lines.join('\n');
                    if (!content.trim()) {
                        parseStatus = 'partial';
                        confidence = 0.5;
                        warnings.push('Whisper returned an empty transcript.');
                    }
                }
                finally {
                    await promises_1.default.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
                }
                // Skip the single-file transcription path below — jump to metadata assembly
                return {
                    content,
                    metadata: {
                        source_file: path_1.default.basename(source),
                        source_type: sourceType,
                        ingested_at: new Date().toISOString(),
                        project_id: options.project_id,
                        client_id: options.client_id,
                        parse_status: parseStatus,
                        confidence_score: confidence,
                        ...(warnings.length && { warnings }),
                    },
                };
            }
            // For video formats Whisper does not natively accept, attempt to extract
            // audio via ffmpeg. If that fails (ffmpeg not installed), we attempt to
            // send the original file anyway — Whisper may accept it, and if not, the
            // error will be caught below and surfaced with guidance.
            let transcribeFrom = source;
            if (!WHISPER_SUPPORTED.has(ext)) {
                const extracted = await tryExtractAudio(source);
                if (extracted) {
                    tempFile = extracted;
                    transcribeFrom = extracted;
                }
                else {
                    warnings.push(`Extension "${ext}" is not natively supported by Whisper. ` +
                        `Install fluent-ffmpeg + @ffmpeg-installer/ffmpeg for automatic audio extraction, ` +
                        `or convert manually: ffmpeg -i "${source}" -vn output.mp3`);
                }
            }
            const openai = new openai_1.default({ apiKey });
            const model = options.whisper_model ?? process.env.WHISPER_MODEL ?? 'whisper-1';
            // verbose_json with timestamp_granularities: ['segment'] gives us per-segment
            // timestamps, allowing the transcript to be anchored to specific video moments.
            // This is more useful for retrieval than a single flat text string.
            const transcription = await openai.audio.transcriptions.create({
                file: fs_1.default.createReadStream(transcribeFrom),
                model,
                response_format: 'verbose_json',
                timestamp_granularities: ['segment'],
            });
            // The verbose_json response includes a `segments` array not in the base type —
            // cast through unknown to access it safely.
            const segments = transcription
                .segments ?? [];
            if (segments.length > 0) {
                // Format each segment as "[timestamp] text" for retrieval-friendly output
                content = segments
                    .map((seg) => `[${formatTimestamp(seg.start)}] ${seg.text.trim()}`)
                    .join('\n');
            }
            else {
                // Fallback: use the flat text string if no segment data is available
                content = transcription.text;
            }
            if (!content.trim()) {
                parseStatus = 'partial';
                confidence = 0.5;
                warnings.push('Whisper returned an empty transcript.');
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            warnings.push(`Transcription failed: ${msg}`);
            parseStatus = 'failed';
            confidence = 0.0;
        }
        finally {
            // Always clean up the temp extracted audio file, even on error.
            // Failure to delete is non-fatal — log and continue.
            if (tempFile)
                promises_1.default.unlink(tempFile).catch(() => undefined);
        }
        return {
            content,
            metadata: {
                source_file: path_1.default.basename(source),
                source_type: sourceType,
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
exports.MediaParser = MediaParser;
//# sourceMappingURL=media.js.map