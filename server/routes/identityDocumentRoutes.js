const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { validateDocumentFile } = require('../validation/documentFile');
const identity = require('../services/identityDocuments');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
router.use(authenticateToken);
router.param('documentId', (req, res, next, value) => {
  if (!uuid.test(value)) return res.status(400).json({ error: 'Invalid document ID.' });
  return next();
});

router.get('/enrollments', async (req, res) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Only students can view their enrollments here.' });
  const result = await query(
    `SELECT e.id, e.registration_number, c.title
     FROM enrollments e JOIN courses c ON c.id = e.course_id
     JOIN course_applications a ON a.course_id = e.course_id AND a.student_id = e.student_id AND a.status = 'accepted'
     WHERE e.student_id = $1 AND e.status <> 'cancelled' ORDER BY e.enrolled_at DESC`,
    [req.user.id]
  );
  return res.json({ enrollments: result.rows });
});

async function authorize(req, res, next) {
  if (!uuid.test(req.params.enrollmentId) || (req.params.documentId && !uuid.test(req.params.documentId))) {
    return res.status(400).json({ error: 'Invalid enrollment or document ID.' });
  }
  const result = await query(
    `SELECT e.id, e.student_id, e.certificate_processed_at FROM enrollments e JOIN course_applications a
       ON a.course_id = e.course_id AND a.student_id = e.student_id AND a.status = 'accepted'
     WHERE e.id = $1 AND e.status <> 'cancelled'`, [req.params.enrollmentId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Accepted enrollment not found.' });
  if (req.user.role !== 'admin' && !(req.user.role === 'student' && result.rows[0].student_id === req.user.id)) {
    return res.status(403).json({ error: 'You cannot access these identity documents.' });
  }
  req.identityEnrollment = result.rows[0];
  return next();
}

router.use('/:enrollmentId', authorize);
router.get('/:enrollmentId', async (req, res) => {
  const result = await query(
    `SELECT id, filename, processed_at, created_at FROM identity_documents
     WHERE enrollment_id = $1 AND (processed_at IS NULL OR processed_at > NOW() - INTERVAL '14 days')
     ORDER BY created_at DESC`, [req.params.enrollmentId]
  );
  return res.json({ documents: result.rows, processedAt: req.identityEnrollment.certificate_processed_at });
});

router.post('/:enrollmentId', (req, res, next) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Only the student can upload identity documents.' });
  upload.single('file')(req, res, error => {
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload one file no larger than 10 MB.' });
    if (error) return next(error);
    return next();
  });
}, async (req, res) => {
  if (req.body.consent !== 'true') return res.status(400).json({ error: 'Consent is required to upload an identity document.' });
  const file = validateDocumentFile(req.file);
  if (!file || !['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.contentType)) {
    return res.status(400).json({ error: 'Upload an identity document as a PDF, JPEG, PNG, or WebP file.' });
  }
  const id = crypto.randomUUID();
  const encrypted = identity.encrypt(req.file.buffer, req.params.enrollmentId, id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const enrollment = await client.query('SELECT certificate_processed_at FROM enrollments WHERE id = $1 FOR UPDATE', [req.params.enrollmentId]);
    if (!enrollment.rowCount || enrollment.rows[0].certificate_processed_at) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Certificate processing has been completed; new identity documents cannot be uploaded.' });
    }
    const result = await client.query(
      `INSERT INTO identity_documents (id, enrollment_id, filename, content_type, encrypted_data, nonce, auth_tag)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, filename, processed_at, created_at`,
      [id, req.params.enrollmentId, file.filename, file.contentType, encrypted.encrypted, encrypted.nonce, encrypted.tag]
    );
    await client.query('COMMIT');
    return res.status(201).json({ document: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.get('/:enrollmentId/:documentId', async (req, res) => {
  const result = await query(
    `SELECT id, filename, content_type, encrypted_data, nonce, auth_tag FROM identity_documents
     WHERE id = $1 AND enrollment_id = $2 AND (processed_at IS NULL OR processed_at > NOW() - INTERVAL '14 days')`,
    [req.params.documentId, req.params.enrollmentId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Identity document not found or expired.' });
  const document = result.rows[0];
  const data = identity.decrypt(document, req.params.enrollmentId);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.attachment(document.filename);
  res.type(document.content_type);
  return res.send(data);
});

router.patch('/:enrollmentId/processed', async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only administrators can mark certificate processing complete.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE enrollments SET certificate_processed_at = NOW()
       WHERE id = $1 AND certificate_processed_at IS NULL RETURNING certificate_processed_at`, [req.params.enrollmentId]
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Certificate processing is already complete.' });
    }
    await client.query(
      'UPDATE identity_documents SET processed_at = $2 WHERE enrollment_id = $1 AND processed_at IS NULL',
      [req.params.enrollmentId, result.rows[0].certificate_processed_at]
    );
    await client.query('COMMIT');
    return res.json({ processedAt: result.rows[0].certificate_processed_at });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.delete('/:enrollmentId/:documentId', async (req, res) => {
  const result = await query('DELETE FROM identity_documents WHERE id = $1 AND enrollment_id = $2 RETURNING id', [req.params.documentId, req.params.enrollmentId]);
  if (!result.rowCount) return res.status(404).json({ error: 'Identity document not found.' });
  return res.status(204).end();
});

module.exports = router;
