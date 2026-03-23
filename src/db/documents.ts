/**
 * db/documents.ts — Document and version CRUD
 *
 * The central versioning logic: every ingest run either creates a new document
 * record or bumps the version of an existing one. Old versions are preserved
 * in perpetuity with is_latest=false; the new version gets is_latest=true.
 *
 * Concurrency: the SELECT ... FOR UPDATE row lock inside the transaction
 * prevents two concurrent ingests of the same (project_id, source_file) pair
 * from both seeing version=1 and colliding on the UNIQUE(document_id, version)
 * constraint. This is important because ingestBatch() runs jobs in parallel.
 */

import { Pool, PoolClient } from 'pg';

export interface UpsertDocumentResult {
  document_id: string;
  version: number;
  version_id: string;
}

export interface DocumentVersionParams {
  parse_status: string;
  warnings?: string[];
  parser_used?: string;
  confidence_score?: number;
  ocr_required?: boolean;
}

/**
 * Upsert a document record and create a new version row.
 *
 * If the (project_id, source_file) pair already exists:
 *   - Marks old document_versions, chunks, and images as is_latest=false
 *   - Increments current_version on the documents row
 *   - Inserts a new document_versions row with is_latest=true
 *
 * If it does not exist:
 *   - Inserts a new documents row (version=1)
 *   - Inserts a new document_versions row
 *
 * @returns  { document_id, version, version_id } for use in subsequent inserts
 */
export async function upsertDocument(
  pool: Pool,
  params: {
    project_id: string;
    client_id: string;
    source_file: string;
    source_type: string;
    version_params: DocumentVersionParams;
  },
): Promise<UpsertDocumentResult> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the documents row (if it exists) to serialize concurrent version bumps
    const existingRes = await client.query<{ id: string; current_version: number }>(
      `SELECT id, current_version
       FROM ingestion.documents
       WHERE project_id = $1 AND source_file = $2
       FOR UPDATE`,
      [params.project_id, params.source_file],
    );

    let document_id: string;
    let new_version: number;

    if (existingRes.rows.length > 0) {
      // Re-ingest: flip is_latest=false on all old rows, then bump version
      document_id = existingRes.rows[0].id;
      const old_version = existingRes.rows[0].current_version;
      new_version = old_version + 1;

      await client.query(
        `UPDATE ingestion.document_versions SET is_latest = false
         WHERE document_id = $1 AND is_latest = true`,
        [document_id],
      );
      await client.query(
        `UPDATE ingestion.chunks SET is_latest = false
         WHERE document_id = $1 AND is_latest = true`,
        [document_id],
      );
      await client.query(
        `UPDATE ingestion.images SET is_latest = false
         WHERE document_id = $1 AND is_latest = true`,
        [document_id],
      );
      await client.query(
        `UPDATE ingestion.documents SET current_version = $1, ingested_at = now()
         WHERE id = $2`,
        [new_version, document_id],
      );
    } else {
      // First ingest: create the document record
      new_version = 1;
      const docRes = await client.query<{ id: string }>(
        `INSERT INTO ingestion.documents
           (project_id, client_id, source_file, source_type, current_version)
         VALUES ($1, $2, $3, $4, 1)
         RETURNING id`,
        [params.project_id, params.client_id, params.source_file, params.source_type],
      );
      document_id = docRes.rows[0].id;
    }

    // Always insert a new version row
    const versionRes = await client.query<{ id: string }>(
      `INSERT INTO ingestion.document_versions
         (document_id, version, parse_status, warnings, parser_used, confidence_score, ocr_required, is_latest)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)
       RETURNING id`,
      [
        document_id,
        new_version,
        params.version_params.parse_status,
        params.version_params.warnings ?? null,
        params.version_params.parser_used ?? null,
        params.version_params.confidence_score ?? null,
        params.version_params.ocr_required ?? null,
      ],
    );
    const version_id = versionRes.rows[0].id;

    // Upsert the project registry row so the projects table stays current
    await client.query(
      `INSERT INTO ingestion.projects (project_id, client_id)
       VALUES ($1, $2)
       ON CONFLICT (project_id, client_id) DO UPDATE SET updated_at = now()`,
      [params.project_id, params.client_id],
    );

    await client.query('COMMIT');
    return { document_id, version: new_version, version_id };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
