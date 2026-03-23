import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import os from 'os';
import { ingest, search, searchImages, searchAll, getPool } from '../src/index';
import type { IngestResult, VectorSearchOptions, SourceType } from '../src/types';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PORT = process.env.GUI_PORT ? parseInt(process.env.GUI_PORT, 10) : 3000;
const DEFAULT_OUTPUT_DIR = path.resolve(process.env.OUTPUT_DIR ?? './documents');

// ---------------------------------------------------------------------------
// History (in-memory, last 20)
// ---------------------------------------------------------------------------

interface HistoryEntry extends IngestResult {
  id: string;
  timestamp: string;
}

const history: HistoryEntry[] = [];

function recordHistory(result: IngestResult, displaySource?: string): HistoryEntry {
  const entry: HistoryEntry = {
    ...result,
    source: displaySource ?? result.source,
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    timestamp: new Date().toISOString(),
  };
  history.unshift(entry);
  if (history.length > 20) history.pop();
  return entry;
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ dest: os.tmpdir() });

// ---------------------------------------------------------------------------
// POST /api/ingest/file  — multipart upload
// ---------------------------------------------------------------------------

app.post(
  '/api/ingest/file',
  upload.single('file'),
  async (req: Request, res: Response): Promise<void> => {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }

    const ext = path.extname(req.file.originalname).toLowerCase() || '.bin';
    const tempPath = req.file.path + ext;

    try {
      await fs.rename(req.file.path, tempPath);

      const {
        project_id = 'proj_test',
        client_id = 'client_test',
        output_dir,
        chunk_target_tokens,
        chunk_overlap_pct,
        semantic_chunking,
        extract_images,
        vision_model,
      } = req.body as Record<string, string>;

      const result = await ingest(tempPath, {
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
    } finally {
      await fs.unlink(tempPath).catch(() => undefined);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/ingest/url  — JSON body { url, project_id, client_id, ... }
// ---------------------------------------------------------------------------

app.post('/api/ingest/url', async (req: Request, res: Response): Promise<void> => {
  const {
    url,
    project_id = 'proj_test',
    client_id = 'client_test',
    output_dir,
    chunk_target_tokens,
    chunk_overlap_pct,
    semantic_chunking,
    extract_images,
    vision_model,
  } = req.body as Record<string, string | number | boolean>;

  if (!url || String(url).trim() === '') {
    res.status(400).json({ error: 'url is required.' });
    return;
  }

  const result = await ingest(String(url).trim(), {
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

app.get('/api/search', async (req: Request, res: Response): Promise<void> => {
  const { q, project_id, client_id, source_type, limit, threshold, type } =
    req.query as Record<string, string>;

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

  const opts: VectorSearchOptions = {
    project_id: project_id || undefined,
    client_id: client_id || undefined,
    source_type: (source_type as SourceType) || undefined,
    limit: limit ? Math.min(parseInt(limit, 10), 20) : 10,
    similarity_threshold: threshold ? parseFloat(threshold) : 0.0,
    is_latest: true,
  };

  try {
    const searchType = type || 'both';
    if (searchType === 'chunks') {
      const chunks = await search(q.trim(), opts, apiKey);
      res.json({ chunks, images: [] });
    } else if (searchType === 'images') {
      const images = await searchImages(q.trim(), opts, apiKey);
      res.json({ chunks: [], images });
    } else {
      const result = await searchAll(q.trim(), opts, apiKey);
      res.json(result);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// GET /api/chunk?file=<absolute-path>  — return raw chunk .md content
// ---------------------------------------------------------------------------

app.get('/api/chunk', async (req: Request, res: Response): Promise<void> => {
  const rawPath = req.query.file as string | undefined;
  if (!rawPath) {
    res.status(400).json({ error: 'file query param is required.' });
    return;
  }

  const resolved = path.resolve(rawPath);
  const safeRoot = path.resolve(DEFAULT_OUTPUT_DIR);
  if (!resolved.startsWith(safeRoot + path.sep) && resolved !== safeRoot) {
    res.status(403).json({ error: 'Access denied: path is outside the document store.' });
    return;
  }

  try {
    const content = await fs.readFile(resolved, 'utf-8');
    res.type('text/plain').send(content);
  } catch {
    res.status(404).json({ error: 'Chunk file not found.' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/image?file=<absolute-path>  — serve extracted image files
// ---------------------------------------------------------------------------

const IMAGE_MIME: Record<string, string> = {
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.webp': 'image/webp',
  '.bmp':  'image/bmp',
  '.tiff': 'image/tiff',
  '.tif':  'image/tiff',
};

app.get('/api/image', async (req: Request, res: Response): Promise<void> => {
  const rawPath = req.query.file as string | undefined;
  if (!rawPath) {
    res.status(400).json({ error: 'file query param is required.' });
    return;
  }

  const resolved = path.resolve(rawPath);
  const safeRoot = path.resolve(DEFAULT_OUTPUT_DIR);
  if (!resolved.startsWith(safeRoot + path.sep) && resolved !== safeRoot) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  try {
    const buffer = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const mime = IMAGE_MIME[ext] ?? 'application/octet-stream';
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type(mime).send(buffer);
  } catch {
    res.status(404).json({ error: 'Image not found.' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/history
// ---------------------------------------------------------------------------

app.get('/api/history', (_req: Request, res: Response) => {
  res.json(history);
});

// ---------------------------------------------------------------------------
// GET /api/db-status  — live DB health check for the GUI header indicator
// ---------------------------------------------------------------------------

app.get('/api/db-status', async (_req: Request, res: Response): Promise<void> => {
  if (!process.env.DATABASE_URL) {
    res.json({ connected: false, reason: 'DATABASE_URL not set' });
    return;
  }
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    const extRes = await pool.query(
      "SELECT 1 FROM pg_extension WHERE extname = 'vector'",
    );
    const tblRes = await pool.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema = 'ingestion' AND table_name = 'chunks'",
    );
    res.json({
      connected: true,
      vector_extension: extRes.rows.length > 0,
      schema_ready: tblRes.rows.length > 0,
    });
  } catch (err) {
    res.json({
      connected: false,
      reason: err instanceof Error ? err.message : String(err),
    });
  }
});

// ---------------------------------------------------------------------------
// GET /api/projects  — list all known projects (DB first, filesystem fallback)
// ---------------------------------------------------------------------------

app.get('/api/projects', async (_req: Request, res: Response): Promise<void> => {
  if (process.env.DATABASE_URL) {
    try {
      const pool = getPool();
      const result = await pool.query(`
        SELECT p.project_id, p.client_id, p.created_at, p.updated_at,
               COUNT(DISTINCT d.id)::int AS document_count
        FROM ingestion.projects p
        LEFT JOIN ingestion.documents d
          ON d.project_id = p.project_id AND d.client_id = p.client_id
        GROUP BY p.project_id, p.client_id, p.created_at, p.updated_at
        ORDER BY p.updated_at DESC
      `);
      res.json(result.rows);
      return;
    } catch {
      // fall through to filesystem
    }
  }
  // Filesystem fallback — read projects.json
  try {
    const projectsFile = path.join(DEFAULT_OUTPUT_DIR, 'projects.json');
    const raw = await fs.readFile(projectsFile, 'utf-8');
    res.json(JSON.parse(raw));
  } catch {
    res.json([]);
  }
});

// ---------------------------------------------------------------------------
// Startup DB health check — logs result to terminal before first ingest
// ---------------------------------------------------------------------------

async function checkDbConnection(): Promise<void> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.warn('  ⚠  DATABASE_URL not set — DB storage disabled');
    return;
  }
  try {
    const pool = getPool(dbUrl);
    await pool.query('SELECT 1');
    console.log('  ✓  Neon DB connected');
  } catch (err) {
    console.error(
      '  ✕  Neon DB connection failed:',
      err instanceof Error ? err.message : err,
    );
  }
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

app.listen(PORT, () => {
  console.log(`\n  ✦ Intellibus Ingest Console  →  http://localhost:${PORT}\n`);
  checkDbConnection().catch(() => undefined);
});
