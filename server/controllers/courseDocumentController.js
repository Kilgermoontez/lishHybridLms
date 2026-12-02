const { query, pool } = require('../config/db');
const { validateSyllabusFile } = require('../validation/documentFile');

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function validIds(req, res) {
  if (!uuid.test(req.params.courseId) || (req.params.documentId && !uuid.test(req.params.documentId))) {
    res.status(400).json({ error: 'Invalid course or document ID.' });
    return false;
  }
  return true;
}

async function courseAccess(req, editor) {
  const result = await query(
    `SELECT c.id, c.modules, c.tutor_id,
       EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.student_id = $2
         AND e.status IN ('active', 'completed')) AS enrolled
     FROM courses c WHERE c.id = $1`,
    [req.params.courseId, req.user.id]
  );
  const course = result.rows[0];
  if (!course) return null;
  const canEdit = req.user.role === 'admin' || (req.user.role === 'tutor' && course.tutor_id === req.user.id);
  return (canEdit || (!editor && req.user.role === 'student' && course.enrolled)) ? course : false;
}

async function authorizeEditor(req, res, next) {
  if (!validIds(req, res)) return;
  const course = await courseAccess(req, true);
  if (!course) return res.status(course === null ? 404 : 403).json({ error: 'You cannot edit documents for this course.' });
  req.documentCourse = course;
  return next();
}

async function list(req, res) {
  if (!validIds(req, res)) return;
  const course = await courseAccess(req, false);
  if (!course) return res.status(course === null ? 404 : 403).json({ error: 'You cannot access documents for this course.' });
  const result = await query(
    'SELECT id, section, module_title, filename, external_url, created_at FROM course_documents WHERE course_id = $1 ORDER BY created_at DESC',
    [req.params.courseId]
  );
  return res.json({ documents: result.rows });
}

async function listPublic(req, res) {
  if (!validIds(req, res)) return;
  const result = await query(
    `SELECT d.id, d.section, d.filename, d.external_url, d.created_at FROM course_documents d JOIN courses c ON c.id = d.course_id
     WHERE c.id = $1 AND c.status = 'published' AND c.publicly_listed = true AND c.review_status = 'approved' AND d.section = 'syllabus'
     ORDER BY d.created_at DESC`, [req.params.courseId]
  );
  return res.json({ documents: result.rows });
}

async function sendDocument(req, res, isPublic) {
  if (!validIds(req, res)) return;
  if (!isPublic) {
    const course = await courseAccess(req, false);
    if (!course) return res.status(course === null ? 404 : 403).json({ error: 'You cannot access documents for this course.' });
  }
  const result = await query(
    `SELECT d.filename, d.content_type, d.data FROM course_documents d JOIN courses c ON c.id = d.course_id
     WHERE d.id = $1 AND d.course_id = $2 AND d.data IS NOT NULL
       AND ($3::boolean = false OR (d.section = 'syllabus' AND c.status = 'published' AND c.publicly_listed = true AND c.review_status = 'approved'))`,
    [req.params.documentId, req.params.courseId, isPublic]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Document not found.' });
  const document = result.rows[0];
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.attachment(document.filename);
  res.type(document.content_type);
  return res.send(document.data);
}

async function upload(req, res) {
  const section = req.body.section;
  if (!['syllabus', 'module', 'material', 'timetable'].includes(section)) {
    return res.status(400).json({ error: 'Choose a valid document section.' });
  }
  const moduleTitle = typeof req.body.moduleTitle === 'string' ? req.body.moduleTitle : '';
  if (section === 'module' && (!Array.isArray(req.documentCourse.modules)
      || !req.documentCourse.modules.some(module => module && module.title === moduleTitle))) {
    return res.status(400).json({ error: 'Choose an existing module.' });
  }
  const rawUrl = typeof req.body.externalUrl === 'string' ? req.body.externalUrl.trim() : '';
  let externalUrl = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
      externalUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'Enter a valid http or https syllabus link.' });
    }
  }
  if (!req.file && !externalUrl) return res.status(400).json({ error: 'Choose a file or enter a syllabus link.' });
  const format = req.file ? validateSyllabusFile(req.file) : null;
  if (req.file && !format) {
    return res.status(400).json({ error: 'Upload a valid Word, Excel, PDF, image, MP4 or WebM file.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockEditor(client, req);
    const records = [];
    if (format) {
      const fileResult = await client.query(
        `INSERT INTO course_documents (course_id, section, module_title, filename, content_type, data)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, section, module_title, filename, external_url, created_at`,
        [req.params.courseId, section, section === 'module' ? moduleTitle : null, format.filename, format.contentType, req.file.buffer]
      );
      records.push(fileResult.rows[0]);
    }
    if (externalUrl) {
      const linkResult = await client.query(
        `INSERT INTO course_documents (course_id, section, module_title, filename, external_url)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, section, module_title, filename, external_url, created_at`,
        [req.params.courseId, section, section === 'module' ? moduleTitle : null, rawUrl, externalUrl]
      );
      records.push(linkResult.rows[0]);
    }
    if (section === 'syllabus') await updateReview(client, req);
    await client.query('COMMIT');
    return res.status(201).json({ documents: records });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function remove(req, res) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockEditor(client, req);
    const result = await client.query('DELETE FROM course_documents WHERE id = $1 AND course_id = $2 RETURNING id, section', [req.params.documentId, req.params.courseId]);
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Document not found.' });
    }
    if (result.rows[0].section === 'syllabus') await updateReview(client, req);
    await client.query('COMMIT');
    return res.status(204).end();
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function lockEditor(client, req) {
  const result = await client.query('SELECT tutor_id FROM courses WHERE id = $1 FOR UPDATE', [req.params.courseId]);
  if (!result.rowCount || (req.user.role !== 'admin' && result.rows[0].tutor_id !== req.user.id)) {
    const error = new Error('You cannot edit documents for this course.');
    error.status = result.rowCount ? 403 : 404;
    throw error;
  }
}

async function updateReview(client, req) {
  await client.query(
    `UPDATE courses SET
       review_version = review_version + 1,
       review_status = CASE WHEN $2 THEN 'pending' ELSE review_status END,
       status = CASE WHEN $2 THEN 'draft' ELSE status END,
       publicly_listed = CASE WHEN $2 THEN false ELSE publicly_listed END,
       updated_at = NOW()
     WHERE id = $1 AND ($2 OR review_status = 'pending')`,
    [req.params.courseId, req.user.role === 'tutor']
  );
}

module.exports = {
  authorizeEditor, list, listPublic, upload, remove,
  download: (req, res) => sendDocument(req, res, false),
  downloadPublic: (req, res) => sendDocument(req, res, true),
};
