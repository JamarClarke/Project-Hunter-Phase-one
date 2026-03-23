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
import { Pool } from 'pg';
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
export declare function upsertDocument(pool: Pool, params: {
    project_id: string;
    client_id: string;
    source_file: string;
    source_type: string;
    version_params: DocumentVersionParams;
}): Promise<UpsertDocumentResult>;
//# sourceMappingURL=documents.d.ts.map