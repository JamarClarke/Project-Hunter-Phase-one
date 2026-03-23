"use strict";
/**
 * db/images.ts — Image record persistence and embedding update
 *
 * Each extracted image gets one row in ingestion.images with the filesystem
 * path, MIME type, AI description, and (after async embedding) its vector.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveImageToDB = saveImageToDB;
exports.updateImageEmbedding = updateImageEmbedding;
const pg_1 = __importDefault(require("pgvector/pg"));
/**
 * Insert one image record into the DB.
 * Returns the UUID of the inserted row.
 *
 * @param image       ImageRecord from the image extraction pipeline
 * @param version_id  UUID of the document_versions row for this ingest run
 * @param document_id UUID of the parent documents row
 */
async function saveImageToDB(pool, image, version_id, document_id) {
    const result = await pool.query(`INSERT INTO ingestion.images
       (document_id, version_id, image_filename, fs_path, mime_type, page_or_slide, ai_description, is_latest)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true)
     RETURNING id`, [
        document_id,
        version_id,
        image.image_filename,
        image.fs_path,
        image.mime_type,
        image.page_or_slide ?? null,
        image.ai_description ?? null,
    ]);
    return result.rows[0].id;
}
/**
 * Set the embedding vector for a single image row.
 * The embedding is of the ai_description text, enabling semantic image search.
 * Called after embedText() completes — image row is inserted with NULL first.
 */
async function updateImageEmbedding(pool, imageRowId, embedding) {
    await pool.query(`UPDATE ingestion.images SET embedding = $1 WHERE id = $2`, [pg_1.default.toSql(embedding), imageRowId]);
}
//# sourceMappingURL=images.js.map