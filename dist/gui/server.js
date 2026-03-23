"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const promises_1 = __importDefault(require("fs/promises"));
const os_1 = __importDefault(require("os"));
const index_1 = require("../src/index");
// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const PORT = process.env.GUI_PORT ? parseInt(process.env.GUI_PORT, 10) : 3000;
const DEFAULT_OUTPUT_DIR = path_1.default.resolve(process.env.OUTPUT_DIR ?? './documents');
const history = [];
function recordHistory(result, displaySource) {
    const entry = {
        ...result,
        source: displaySource ?? result.source,
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        timestamp: new Date().toISOString(),
    };
    history.unshift(entry);
    if (history.length > 20)
        history.pop();
    return entry;
}
// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = (0, express_1.default)();
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.static(path_1.default.join(__dirname, 'public')));
const upload = (0, multer_1.default)({ dest: os_1.default.tmpdir() });
// ---------------------------------------------------------------------------
// POST /api/ingest/file  — multipart upload
// ---------------------------------------------------------------------------
app.post('/api/ingest/file', upload.single('file'), async (req, res) => {
    if (!req.file) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
    }
    const ext = path_1.default.extname(req.file.originalname).toLowerCase() || '.bin';
    const tempPath = req.file.path + ext;
    try {
        await promises_1.default.rename(req.file.path, tempPath);
        const { project_id = 'proj_test', client_id = 'client_test', output_dir, chunk_target_tokens, chunk_overlap_pct, semantic_chunking, extract_images, vision_model, } = req.body;
        const result = await (0, index_1.ingest)(tempPath, {
            project_id,
            client_id,
            output_dir: output_dir || DEFAULT_OUTPUT_DIR,
            ...(chunk_target_tokens && { chunk_target_tokens: parseInt(chunk_target_tokens, 10) }),
            ...(chunk_overlap_pct && { chunk_overlap_pct: parseFloat(chunk_overlap_pct) }),
            semantic_chunking: semantic_chunking === 'true',
            extract_images: extract_images === 'true',
            ...(vision_model && { vision_model }),
        });
        const entry = recordHistory(result, req.file.originalname);
        res.json(entry);
    }
    finally {
        await promises_1.default.unlink(tempPath).catch(() => undefined);
    }
});
// ---------------------------------------------------------------------------
// POST /api/ingest/url  — JSON body { url, project_id, client_id, ... }
// ---------------------------------------------------------------------------
app.post('/api/ingest/url', async (req, res) => {
    const { url, project_id = 'proj_test', client_id = 'client_test', output_dir, chunk_target_tokens, chunk_overlap_pct, semantic_chunking, extract_images, vision_model, } = req.body;
    if (!url || String(url).trim() === '') {
        res.status(400).json({ error: 'url is required.' });
        return;
    }
    const result = await (0, index_1.ingest)(String(url).trim(), {
        project_id: String(project_id),
        client_id: String(client_id),
        output_dir: output_dir ? String(output_dir) : DEFAULT_OUTPUT_DIR,
        ...(chunk_target_tokens && { chunk_target_tokens: Number(chunk_target_tokens) }),
        ...(chunk_overlap_pct && { chunk_overlap_pct: Number(chunk_overlap_pct) }),
        semantic_chunking: Boolean(semantic_chunking),
        extract_images: Boolean(extract_images),
        ...(vision_model && { vision_model: String(vision_model) }),
    });
    const entry = recordHistory(result);
    res.json(entry);
});
// ---------------------------------------------------------------------------
// GET /api/search  — vector similarity search
// Query params: q, project_id?, client_id?, source_type?, limit?, threshold?, type?
// type = 'chunks' | 'images' | 'both' (default: both)
// ---------------------------------------------------------------------------
app.get('/api/search', async (req, res) => {
    const { q, project_id, client_id, source_type, limit, threshold, type } = req.query;
    if (!q?.trim()) {
        res.status(400).json({ error: 'q query parameter is required.' });
        return;
    }
    const apiKey = process.env.OPENAI_API_KEY ?? '';
    if (!apiKey) {
        res.status(500).json({ error: 'OPENAI_API_KEY is not set — required for search.' });
        return;
    }
    if (!process.env.DATABASE_URL) {
        res.status(500).json({ error: 'DATABASE_URL is not set — required for vector search.' });
        return;
    }
    const opts = {
        project_id: project_id || undefined,
        client_id: client_id || undefined,
        source_type: source_type || undefined,
        limit: limit ? Math.min(parseInt(limit, 10), 20) : 10,
        similarity_threshold: threshold ? parseFloat(threshold) : 0.0,
        is_latest: true,
    };
    try {
        const searchType = type || 'both';
        if (searchType === 'chunks') {
            const chunks = await (0, index_1.search)(q.trim(), opts, apiKey);
            res.json({ chunks, images: [] });
        }
        else if (searchType === 'images') {
            const images = await (0, index_1.searchImages)(q.trim(), opts, apiKey);
            res.json({ chunks: [], images });
        }
        else {
            const result = await (0, index_1.searchAll)(q.trim(), opts, apiKey);
            res.json(result);
        }
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: msg });
    }
});
// ---------------------------------------------------------------------------
// GET /api/chunk?file=<absolute-path>  — return raw chunk .md content
// ---------------------------------------------------------------------------
app.get('/api/chunk', async (req, res) => {
    const rawPath = req.query.file;
    if (!rawPath) {
        res.status(400).json({ error: 'file query param is required.' });
        return;
    }
    const resolved = path_1.default.resolve(rawPath);
    const safeRoot = path_1.default.resolve(DEFAULT_OUTPUT_DIR);
    if (!resolved.startsWith(safeRoot + path_1.default.sep) && resolved !== safeRoot) {
        res.status(403).json({ error: 'Access denied: path is outside the document store.' });
        return;
    }
    try {
        const content = await promises_1.default.readFile(resolved, 'utf-8');
        res.type('text/plain').send(content);
    }
    catch {
        res.status(404).json({ error: 'Chunk file not found.' });
    }
});
// ---------------------------------------------------------------------------
// GET /api/image?file=<absolute-path>  — serve extracted image files
// ---------------------------------------------------------------------------
const IMAGE_MIME = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
};
app.get('/api/image', async (req, res) => {
    const rawPath = req.query.file;
    if (!rawPath) {
        res.status(400).json({ error: 'file query param is required.' });
        return;
    }
    const resolved = path_1.default.resolve(rawPath);
    const safeRoot = path_1.default.resolve(DEFAULT_OUTPUT_DIR);
    if (!resolved.startsWith(safeRoot + path_1.default.sep) && resolved !== safeRoot) {
        res.status(403).json({ error: 'Access denied.' });
        return;
    }
    try {
        const buffer = await promises_1.default.readFile(resolved);
        const ext = path_1.default.extname(resolved).toLowerCase();
        const mime = IMAGE_MIME[ext] ?? 'application/octet-stream';
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.type(mime).send(buffer);
    }
    catch {
        res.status(404).json({ error: 'Image not found.' });
    }
});
// ---------------------------------------------------------------------------
// GET /api/history
// ---------------------------------------------------------------------------
app.get('/api/history', (_req, res) => {
    res.json(history);
});
// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
    console.log(`\n  ✦ Intellibus Ingest Console  →  http://localhost:${PORT}\n`);
});
//# sourceMappingURL=server.js.map