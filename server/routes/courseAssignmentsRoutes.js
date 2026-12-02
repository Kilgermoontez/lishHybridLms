const express = require('express');
const multer = require('multer');
const path = require('path');
const { query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { courseAccess, uuid } = require('../middlewares/courseAccess');
const { validateDocumentFile } = require('../validation/documentFile');
const { RETENTION_DAYS } = require('../services/assignmentRetention');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 15 } });
const fields = names => (req, res, next) => upload.fields(names)(req, res, error => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: 'The upload exceeds the allowed file count or the 50 MB per-file limit.' });
  if (error) return next(error);
  return next();
});

function safeFile(file) {
  if (!file) return null;
  const filename = path.basename(file.originalname.replace(/\\/g, '/')).slice(0, 180);
  const ext = path.extname(filename).toLowerCase();
  if (['.mp4', '.webm'].includes(ext)) {
    const valid = ext === '.mp4'
      ? file.buffer.subarray(4, 8).toString() === 'ftyp'
      : file.buffer.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'));
    return valid ? { filename, contentType: ext === '.mp4' ? 'video/mp4' : 'video/webm', kind: 'video' } : null;
  }
  const document = validateDocumentFile(file);
  if (!document || file.size > 10 * 1024 * 1024) return null;
  return { ...document, kind: ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? 'image' : 'document' };
}

function parseSubmissionTypes(value) {
  let types;
  try { types = JSON.parse(value || '[]'); } catch { types = []; }
  return Array.isArray(types) ? [...new Set(types.filter(type => ['document', 'image', 'video'].includes(type)))] : [];
}

router.use(authenticateToken);
router.use('/:courseId', courseAccess);

router.get('/:courseId', async (req, res) => {
  const result = await query(
    `SELECT a.id, a.title, a.instructions, a.due_at, a.created_at, a.document_name, a.video_name,
       a.submission_types, a.video_max_minutes, s.id AS submission_id, s.submitted_at,
       (a.due_at + INTERVAL '${RETENTION_DAYS} days') AS delete_at,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'filename', f.filename, 'file_kind', f.file_kind,
          'content_type', f.content_type, 'duration_seconds', f.duration_seconds) ORDER BY f.created_at)
          FROM course_assignment_submission_files f WHERE f.submission_id = s.id), '[]'::jsonb) AS submission_files,
       (SELECT COUNT(*)::integer FROM course_assignment_submission_files f WHERE f.submission_id = s.id) AS submission_file_count
     FROM course_assignments a LEFT JOIN course_assignment_submissions s
       ON s.assignment_id = a.id AND s.student_id = $2
     WHERE a.course_id = $1 ORDER BY a.created_at DESC`, [req.params.courseId, req.user.id]
  );
  return res.json({ assignments: result.rows });
});

router.post('/:courseId', (req, res, next) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can create assignments.' });
  return next();
}, fields([{ name: 'document', maxCount: 1 }, { name: 'video', maxCount: 1 }]), async (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const instructions = typeof req.body.instructions === 'string' ? req.body.instructions.trim() : '';
  const dueAt = req.body.dueAt || null;
  const submissionTypes = parseSubmissionTypes(req.body.submissionTypes);
  const videoMaxMinutes = Number(req.body.videoMaxMinutes || 10);
  if (title.length < 2 || title.length > 160 || instructions.length > 10000
    || !dueAt || Number.isNaN(Date.parse(dueAt)) || new Date(dueAt).getTime() <= Date.now()
    || !submissionTypes.length || ![10, 15, 20, 30].includes(videoMaxMinutes)) {
    return res.status(400).json({ error: 'Enter a title, future deadline, submission criteria and valid video duration.' });
  }
  const documentFile = req.files.document?.[0];
  const videoFile = req.files.video?.[0];
  const document = safeFile(documentFile);
  const video = safeFile(videoFile);
  if ((!document && !video) || (documentFile && (!document || document.kind !== 'document'))
    || (videoFile && (!video || video.kind !== 'video'))) {
    return res.status(400).json({ error: 'Attach a valid assignment document (10 MB) or MP4/WebM guide (50 MB).' });
  }
  const result = await query(
    `INSERT INTO course_assignments
       (course_id, title, instructions, due_at, submission_types, video_max_minutes,
        document_name, document_type, document_data, video_name, video_type, video_data)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [req.params.courseId, title, instructions, dueAt, JSON.stringify(submissionTypes), videoMaxMinutes,
      document?.filename || null, document?.contentType || null, documentFile?.buffer || null,
      video?.filename || null, video?.contentType || null, videoFile?.buffer || null]
  );
  return res.status(201).json({ id: result.rows[0].id });
});

router.get('/:courseId/:assignmentId/file/:kind', async (req, res) => {
  if (!uuid.test(req.params.assignmentId) || !['document', 'video'].includes(req.params.kind)) return res.status(400).json({ error: 'Invalid assignment file.' });
  const kind = req.params.kind;
  const result = await query(
    `SELECT ${kind}_name AS filename, ${kind}_type AS content_type, ${kind}_data AS data
     FROM course_assignments WHERE id = $1 AND course_id = $2`, [req.params.assignmentId, req.params.courseId]
  );
  const record = result.rows[0];
  if (!record || !record.data) return res.status(404).json({ error: 'Assignment file not found.' });
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(record.content_type);
  res.setHeader('Content-Disposition', `inline; filename="${record.filename.replace(/["\r\n]/g, '')}"`);
  return res.send(record.data);
});

router.post('/:courseId/:assignmentId/submission', (req, res, next) => {
  if (req.isCourseTutor) return res.status(403).json({ error: 'Only students can submit assignments.' });
  if (!uuid.test(req.params.assignmentId)) return res.status(400).json({ error: 'Invalid assignment ID.' });
  return next();
}, fields([{ name: 'documents', maxCount: 4 }, { name: 'images', maxCount: 5 }, { name: 'videos', maxCount: 4 }]), async (req, res) => {
  const assignmentResult = await query(
    `SELECT due_at, submission_types, video_max_minutes FROM course_assignments WHERE id = $1 AND course_id = $2`,
    [req.params.assignmentId, req.params.courseId]
  );
  const assignment = assignmentResult.rows[0];
  if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
  if (assignment.due_at && new Date(assignment.due_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'The submission deadline has passed.' });
  }
  const selected = [
    ...(req.files.documents || []).map(file => ({ file, expected: 'document' })),
    ...(req.files.images || []).map(file => ({ file, expected: 'image' })),
    ...(req.files.videos || []).map(file => ({ file, expected: 'video' })),
  ];
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  const durations = Array.isArray(req.body.videoDurations) ? req.body.videoDurations : req.body.videoDurations ? [req.body.videoDurations] : [];
  if (text.length > 10000 || !selected.length) return res.status(400).json({ error: 'Choose at least one submission file and keep notes under 10,000 characters.' });
  const files = selected.map((item, index) => {
    const info = safeFile(item.file);
    const duration = item.expected === 'video' ? Number(durations[index - (req.files.documents || []).length - (req.files.images || []).length] || 0) : null;
    return { ...info, buffer: item.file.buffer, duration, expected: item.expected };
  });
  if (files.some(file => !file.filename || file.kind !== file.expected)) {
    return res.status(400).json({ error: 'Use Word/PDF for documents, JPEG/PNG/WebP for images and MP4/WebM for videos.' });
  }
  const allowedTypes = assignment.submission_types || [];
  if (files.some(file => !allowedTypes.includes(file.kind))) {
    return res.status(400).json({ error: `This assignment accepts: ${allowedTypes.join(', ')}.` });
  }
  if (files.filter(file => file.kind === 'video').some(file => !Number.isFinite(file.duration) || file.duration <= 0 || file.duration > assignment.video_max_minutes * 60)) {
    return res.status(400).json({ error: `Each video must be no longer than ${assignment.video_max_minutes} minutes.` });
  }
  const first = files[0];
  const result = await query(
    `WITH upserted AS (
       INSERT INTO course_assignment_submissions (assignment_id, student_id, submission_text, filename, content_type, data)
       SELECT id, $3, $4, $5, $6, $7 FROM course_assignments WHERE id = $1 AND course_id = $2
       ON CONFLICT (assignment_id, student_id) DO UPDATE SET submission_text = EXCLUDED.submission_text,
         filename = EXCLUDED.filename, content_type = EXCLUDED.content_type, data = EXCLUDED.data,
         submitted_at = NOW()
       RETURNING id, submitted_at
     ), deleted AS (
       DELETE FROM course_assignment_submission_files
       WHERE submission_id = (SELECT id FROM upserted) RETURNING id
     ), inserted AS (
       INSERT INTO course_assignment_submission_files
         (submission_id, file_kind, filename, content_type, data, duration_seconds)
       SELECT u.id, values.kind, values.filename, values.content_type, values.data, values.duration
       FROM upserted u CROSS JOIN UNNEST(
         $8::text[], $9::text[], $10::text[], $11::bytea[], $12::integer[]
       ) AS values(kind, filename, content_type, data, duration)
       WHERE (SELECT COUNT(*) FROM deleted) >= 0
       RETURNING id
     )
     SELECT u.id, u.submitted_at, (SELECT COUNT(*)::integer FROM inserted) AS file_count FROM upserted u`,
    [req.params.assignmentId, req.params.courseId, req.user.id, text, first.filename, first.contentType, first.buffer,
      files.map(file => file.kind), files.map(file => file.filename), files.map(file => file.contentType),
      files.map(file => file.buffer), files.map(file => file.duration)]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Assignment not found.' });
  return res.status(201).json({ submission: result.rows[0] });
});

router.get('/:courseId/:assignmentId/submissions', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can view submissions.' });
  if (!uuid.test(req.params.assignmentId)) return res.status(400).json({ error: 'Invalid assignment ID.' });
  const assignment = await query('SELECT id FROM course_assignments WHERE id = $1 AND course_id = $2', [req.params.assignmentId, req.params.courseId]);
  if (!assignment.rowCount) return res.status(404).json({ error: 'Assignment not found.' });
  const result = await query(
    `SELECT u.id AS student_id, u.full_name, u.email, e.registration_number, s.id, s.filename, s.submission_text, s.submitted_at,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'filename', f.filename, 'file_kind', f.file_kind,
          'content_type', f.content_type, 'duration_seconds', f.duration_seconds) ORDER BY f.created_at)
          FROM course_assignment_submission_files f WHERE f.submission_id = s.id), '[]'::jsonb) AS files
     FROM enrollments e JOIN users u ON u.id = e.student_id
     LEFT JOIN course_assignment_submissions s ON s.student_id = e.student_id AND s.assignment_id = $2
     WHERE e.course_id = $1 AND e.status IN ('active', 'completed') ORDER BY u.full_name`,
    [req.params.courseId, req.params.assignmentId]
  );
  return res.json({ submissions: result.rows });
});

router.get('/:courseId/:assignmentId/submissions/:submissionId/files/:fileId', async (req, res) => {
  if (![req.params.assignmentId, req.params.submissionId, req.params.fileId].every(id => uuid.test(id))) {
    return res.status(400).json({ error: 'Invalid submission file ID.' });
  }
  const result = await query(
    `SELECT f.filename, f.content_type, f.data FROM course_assignment_submission_files f
     JOIN course_assignment_submissions s ON s.id = f.submission_id
     JOIN course_assignments a ON a.id = s.assignment_id
     WHERE f.id = $1 AND s.id = $2 AND a.id = $3 AND a.course_id = $4
       AND ($5::boolean = true OR s.student_id = $6)`,
    [req.params.fileId, req.params.submissionId, req.params.assignmentId, req.params.courseId, req.isCourseTutor, req.user.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Submission file not found.' });
  const file = result.rows[0];
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(file.content_type);
  res.setHeader('Content-Disposition', `inline; filename="${file.filename.replace(/["\r\n]/g, '')}"`);
  return res.send(file.data);
});

router.get('/:courseId/:assignmentId/submissions/:submissionId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can view submissions.' });
  if (!uuid.test(req.params.assignmentId) || !uuid.test(req.params.submissionId)) return res.status(400).json({ error: 'Invalid submission ID.' });
  const result = await query(
    `SELECT s.filename, s.content_type, s.data FROM course_assignment_submissions s
     JOIN course_assignments a ON a.id = s.assignment_id
     WHERE s.id = $1 AND a.id = $2 AND a.course_id = $3`,
    [req.params.submissionId, req.params.assignmentId, req.params.courseId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Submission not found.' });
  const file = result.rows[0];
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.attachment(file.filename);
  res.type(file.content_type);
  return res.send(file.data);
});

module.exports = router;
