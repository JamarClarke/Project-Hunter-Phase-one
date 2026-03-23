-- Intellibus Ingestion — pgvector schema
-- Run once against your Neon (or any Postgres) database:
--   psql $DATABASE_URL -f migrations/001_init.sql
--
-- Requires: pgvector extension (built-in on Neon, or install via `CREATE EXTENSION vector`)
-- Safe to run multiple times — all statements use IF NOT EXISTS.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS ingestion;

-- ---------------------------------------------------------------------------
-- documents
-- One row per unique (project_id, source_file) pair.
-- Tracks the current version number; bumped on every re-ingest.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion.documents (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       TEXT        NOT NULL,
  client_id        TEXT        NOT NULL,
  source_file      TEXT        NOT NULL,
  source_type      TEXT        NOT NULL,
  current_version  INTEGER     NOT NULL DEFAULT 1,
  ingested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, source_file)
);

CREATE INDEX IF NOT EXISTS idx_documents_project ON ingestion.documents (project_id);
CREATE INDEX IF NOT EXISTS idx_documents_client  ON ingestion.documents (client_id);

-- ---------------------------------------------------------------------------
-- document_versions
-- One row per ingest run. is_latest = true on exactly one row per document_id.
-- Old versions remain forever, queryable by joining on a specific version number.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion.document_versions (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id      UUID        NOT NULL REFERENCES ingestion.documents(id) ON DELETE CASCADE,
  version          INTEGER     NOT NULL,
  parse_status     TEXT        NOT NULL,
  warnings         TEXT[],
  parser_used      TEXT,
  confidence_score NUMERIC(4,3),
  ocr_required     BOOLEAN,
  ingested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_latest        BOOLEAN     NOT NULL DEFAULT true,
  UNIQUE (document_id, version)
);

CREATE INDEX IF NOT EXISTS idx_docver_document ON ingestion.document_versions (document_id);
CREATE INDEX IF NOT EXISTS idx_docver_latest   ON ingestion.document_versions (document_id, is_latest)
  WHERE is_latest = true;

-- ---------------------------------------------------------------------------
-- chunks
-- One row per chunk. embedding = vector(1536) for text-embedding-3-small.
-- embedding is NULL until the async embedding step completes — inserts never
-- block waiting for OpenAI; a background job can fill NULLs later.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion.chunks (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id      UUID        NOT NULL REFERENCES ingestion.documents(id) ON DELETE CASCADE,
  version_id       UUID        NOT NULL REFERENCES ingestion.document_versions(id) ON DELETE CASCADE,
  chunk_id         TEXT        NOT NULL,
  chunk_index      INTEGER     NOT NULL,
  total_chunks     INTEGER     NOT NULL,
  content          TEXT        NOT NULL,
  section_title    TEXT,
  token_count      INTEGER,
  word_count       INTEGER,
  parse_status     TEXT        NOT NULL,
  confidence_score NUMERIC(4,3),
  embedding        vector(1536),
  md_file_path     TEXT,
  ingested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_latest        BOOLEAN     NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_chunks_document ON ingestion.chunks (document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_version  ON ingestion.chunks (version_id);
CREATE INDEX IF NOT EXISTS idx_chunks_latest   ON ingestion.chunks (document_id, is_latest)
  WHERE is_latest = true;

-- HNSW index for fast approximate nearest-neighbour search on embeddings.
-- m=16 and ef_construction=64 are good starting defaults for 1536-dim vectors.
-- Neon supports HNSW natively. Note: index only covers non-NULL embeddings.
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON ingestion.chunks
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- ---------------------------------------------------------------------------
-- images
-- One row per image extracted from a source document.
-- embedding is of the AI-generated ai_description text.
-- fs_path is the absolute path on the server filesystem where the image file
-- was written; the .md chunk body contains a relative markdown image link.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion.images (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id      UUID        NOT NULL REFERENCES ingestion.documents(id) ON DELETE CASCADE,
  version_id       UUID        NOT NULL REFERENCES ingestion.document_versions(id) ON DELETE CASCADE,
  image_filename   TEXT        NOT NULL,
  fs_path          TEXT        NOT NULL,
  mime_type        TEXT        NOT NULL,
  page_or_slide    INTEGER,
  ai_description   TEXT,
  embedding        vector(1536),
  ingested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_latest        BOOLEAN     NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_images_document  ON ingestion.images (document_id);
CREATE INDEX IF NOT EXISTS idx_images_version   ON ingestion.images (version_id);
CREATE INDEX IF NOT EXISTS idx_images_latest    ON ingestion.images (document_id, is_latest)
  WHERE is_latest = true;
CREATE INDEX IF NOT EXISTS idx_images_embedding ON ingestion.images
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- ---------------------------------------------------------------------------
-- projects
-- One row per (project_id, client_id) pair — a registry of every project
-- that has ever had a document ingested. Updated on every ingest run so
-- updated_at always reflects the most recent activity.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingestion.projects (
  project_id    TEXT        NOT NULL,
  client_id     TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_projects_updated ON ingestion.projects (updated_at DESC);
