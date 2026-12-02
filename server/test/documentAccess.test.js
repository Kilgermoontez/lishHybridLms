const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../config/db');
const auth = require('../middlewares/authMiddleware');

const courseId = '11111111-1111-4111-8111-111111111111';
const studentId = '22222222-2222-4222-8222-222222222222';
const otherId = '33333333-3333-4333-8333-333333333333';
const tutorId = '44444444-4444-4444-8444-444444444444';
const docId = '55555555-5555-4555-8555-555555555555';
const enrollmentId = '66666666-6666-4666-8666-666666666666';

test('course files and identity documents enforce their intended audiences', async t => {
  const previousKey = process.env.IDENTITY_DOCUMENT_KEY;
  process.env.IDENTITY_DOCUMENT_KEY = 'ab'.repeat(32);
  t.after(() => {
    if (previousKey === undefined) delete process.env.IDENTITY_DOCUMENT_KEY;
    else process.env.IDENTITY_DOCUMENT_KEY = previousKey;
  });
  let processedAt = null;
  let documentsMarked = false;
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = { id: req.get('x-user-id'), role: req.get('x-user-role') };
    next();
  });
  t.mock.method(db, 'query', async (sql, params = []) => {
    if (sql.includes('FROM courses c WHERE c.id')) {
      return { rows: [{ id: courseId, tutor_id: tutorId, modules: [], enrolled: params[1] === studentId }], rowCount: 1 };
    }
    if (sql.includes('FROM enrollments e JOIN course_applications')) {
      return { rows: [{ id: enrollmentId, student_id: studentId, certificate_processed_at: processedAt }], rowCount: 1 };
    }
    if (sql.includes('FROM course_documents d JOIN courses')) {
      return params[2] === true ? { rows: [], rowCount: 0 } : {
        rows: [{ filename: 'private.pdf', content_type: 'application/pdf', data: Buffer.from('%PDF-test') }], rowCount: 1,
      };
    }
    if (sql.includes('FROM course_documents WHERE')) return { rows: [], rowCount: 0 };
    if (sql.includes('FROM identity_documents')) return { rows: [], rowCount: 0 };
    throw new Error(`Unexpected query: ${sql}`);
  });
  t.mock.method(db.pool, 'connect', async () => ({
    async query(sql) {
      if (sql.includes('UPDATE enrollments')) {
        if (processedAt) return { rows: [], rowCount: 0 };
        processedAt = new Date();
        return { rows: [{ certificate_processed_at: processedAt }], rowCount: 1 };
      }
      if (sql.includes('UPDATE identity_documents')) documentsMarked = true;
      if (sql.includes('SELECT certificate_processed_at')) return { rows: [{ certificate_processed_at: processedAt }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  }));
  const app = express();
  app.use(express.json());
  app.use('/documents', require('../routes/courseDocumentRoutes'));
  app.use('/identity', require('../routes/identityDocumentRoutes'));
  const publicDocuments = require('../controllers/courseDocumentController');
  app.get('/public/:courseId/:documentId', publicDocuments.downloadPublic);
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function get(path, id, role) {
    return fetch(base + path, { headers: { 'x-user-id': id, 'x-user-role': role } });
  }

  assert.equal((await get(`/documents/${courseId}`, studentId, 'student')).status, 200);
  assert.equal((await get(`/documents/${courseId}`, otherId, 'student')).status, 403);
  assert.equal((await get(`/documents/${courseId}/${docId}`, studentId, 'student')).status, 200);
  assert.equal((await get(`/public/${courseId}/${docId}`, '', '')).status, 404);
  assert.equal((await get(`/identity/${enrollmentId}`, studentId, 'student')).status, 200);
  assert.equal((await get(`/identity/${enrollmentId}`, otherId, 'student')).status, 403);
  assert.equal((await get(`/identity/${enrollmentId}`, tutorId, 'tutor')).status, 403);
  assert.equal((await get(`/identity/${enrollmentId}`, otherId, 'admin')).status, 200);
  const upload = new FormData();
  upload.set('file', new Blob(['not a PDF'], { type: 'application/pdf' }), 'identity.pdf');
  upload.set('consent', 'true');
  const invalidFile = await fetch(`${base}/identity/${enrollmentId}`, {
    method: 'POST', headers: { 'x-user-id': studentId, 'x-user-role': 'student' }, body: upload,
  });
  assert.equal(invalidFile.status, 400);
  const processed = await fetch(`${base}/identity/${enrollmentId}/processed`, {
    method: 'PATCH', headers: { 'x-user-id': otherId, 'x-user-role': 'admin' },
  });
  assert.equal(processed.status, 200);
  assert.equal(documentsMarked, true);
  const lateUpload = new FormData();
  lateUpload.set('file', new Blob(['%PDF-test'], { type: 'application/pdf' }), 'identity.pdf');
  lateUpload.set('consent', 'true');
  const lateResponse = await fetch(`${base}/identity/${enrollmentId}`, {
    method: 'POST', headers: { 'x-user-id': studentId, 'x-user-role': 'student' }, body: lateUpload,
  });
  assert.equal(lateResponse.status, 409);
});
