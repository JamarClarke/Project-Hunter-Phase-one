/**
 * db/images.ts — Image record persistence and embedding update
 *
 * Each extracted image gets one row in ingestion.images with the filesystem
 * path, MIME type, AI description, and (after async embedding) its vector.
 */
import { Pool } from 'pg';
import { ImageRecord } from '../types';
/**
 * Insert one image record into the DB.
 * Returns the UUID of the inserted row.
 *
 * @param image       ImageRecord from the image extraction pipeline
 * @param version_id  UUID of the document_versions row for this ingest run
 * @param document_id UUID of the parent documents row
 */
export declare function saveImageToDB(pool: Pool, image: ImageRecord, version_id: string, document_id: string): Promise<string>;
/**
 * Set the embedding vector for a single image row.
 * The embedding is of the ai_description text, enabling semantic image search.
 * Called after embedText() completes — image row is inserted with NULL first.
 */
export declare function updateImageEmbedding(pool: Pool, imageRowId: string, embedding: number[]): Promise<void>;
//# sourceMappingURL=images.d.ts.map