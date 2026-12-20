const express = require('express');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { courseAccess, uuid } = require('../middlewares/courseAccess');
const logger = require('../config/logger');
const jobQueue = require('../services/jobQueue');

const router = express.Router();
router.use(authenticateToken);
router.use('/:courseId', courseAccess);

router.get('/:courseId', async (req, res) => {
  const sessions = await query(
    `SELECT p.id, p.course_id, p.title, p.location, p.starts_at, p.duration_minutes, p.audience, p.groups,
       COUNT(a.id)::int AS responses,
       COUNT(a.id) FILTER (WHERE a.attended)::int AS attended,
       COUNT(a.id) FILTER (WHERE a.reschedule_status = 'requested')::int AS pending_excuses
     FROM practical_sessions p LEFT JOIN practical_session_attendance a ON a.session_id = p.id
     WHERE p.course_id = $1 GROUP BY p.id ORDER BY p.starts_at DESC`,
    [req.params.courseId]
  );
  let people = [];
  if (req.isCourseTutor) {
    const result = await query(
      `SELECT a.id, a.session_id, a.student_id, a.group_name, a.attended, a.attended_at,
         a.excuse, a.excuse_at, a.rescheduled_at, a.reschedule_status, u.full_name, u.email,
         s.title AS session_title
       FROM practical_session_attendance a JOIN users u ON u.id = a.student_id
       JOIN practical_sessions s ON s.id = a.session_id
       WHERE s.course_id = $1 ORDER BY s.starts_at DESC, u.full_name`, [req.params.courseId]
    );
    people = result.rows;
  } else {
    const result = await query(
      `SELECT a.*, s.title AS session_title FROM practical_session_attendance a
       JOIN practical_sessions s ON s.id = a.session_id
       WHERE s.course_id = $1 AND a.student_id = $2`, [req.params.courseId, req.user.id]
    );
    people = result.rows;
  }
  return res.json({ sessions: sessions.rows, attendance: people });
});

router.post('/:courseId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can create practical sessions.' });
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const location = typeof req.body.location === 'string' ? req.body.location.trim() : '';
  const startsAt = Date.parse(req.body.startsAt);
  const duration = Number(req.body.durationMinutes);
  const audience = req.body.audience === 'groups' ? 'groups' : 'all';
  const groups = Array.isArray(req.body.groups)
    ? [...new Set(req.body.groups.map(group => typeof group === 'string' ? group.trim() : '').filter(Boolean))].slice(0, 20) : [];
  if (title.length < 2 || location.length < 2 || !Number.isFinite(startsAt) || startsAt <= Date.now()
    || !Number.isInteger(duration) || duration < 15 || duration > 1440
    || (audience === 'groups' && !groups.length)) {
    return res.status(400).json({ error: 'Enter the session title, onsite location, future time, duration, and at least one group when required.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      `INSERT INTO practical_sessions (course_id, title, location, starts_at, duration_minutes, audience, groups, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING *`,
      [req.params.courseId, title, location, new Date(startsAt).toISOString(), duration, audience, JSON.stringify(groups), req.user.id]
    );
    if (audience === 'all') {
      await client.query(
        `INSERT INTO practical_session_attendance (session_id, student_id)
         SELECT $1, e.student_id FROM enrollments e
         WHERE e.course_id = $2 AND e.status IN ('active', 'completed')`,
        [created.rows[0].id, req.params.courseId]
      );
    }
    await client.query('COMMIT');
    notifyEnrolled(req.params.courseId, title, startsAt, location, audience, groups)
      .catch(error => logger.error('practical_session_notification_failed', { error: error.message }));
    return res.status(201).json({ session: created.rows[0] });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
});

async function notifyEnrolled(courseId, title, startsAt, location, audience, groups) {
  const result = await query(
    `SELECT u.email, u.full_name, c.title AS course_title FROM users u
     JOIN enrollments e ON e.student_id = u.id JOIN courses c ON c.id = e.course_id
     WHERE e.course_id = $1 AND e.status IN ('active', 'completed') AND u.is_active`,
    [courseId]
  );
  if (result.rowCount) await jobQueue.enqueue('email', {
    template: 'practical_sessions',
    students: result.rows,
    title,
    startsAt,
    location,
    audience,
    groups,
  });
}

router.post('/:courseId/:sessionId/group', async (req, res) => {
  if (req.isCourseTutor || !uuid.test(req.params.sessionId)) return res.status(400).json({ error: 'Only students can select a practical group.' });
  const group = typeof req.body.group === 'string' ? req.body.group.trim() : '';
  const result = await query(
    `INSERT INTO practical_session_attendance (session_id, student_id, group_name)
     SELECT p.id, $3, $4 FROM practical_sessions p
     WHERE p.id = $1 AND p.course_id = $2 AND p.audience = 'groups' AND $4 = ANY(SELECT jsonb_array_elements_text(p.groups))
     ON CONFLICT (session_id, student_id) DO UPDATE SET group_name = EXCLUDED.group_name
     RETURNING id, group_name`,
    [req.params.sessionId, req.params.courseId, req.user.id, group]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Session or selected group was not found.' });
  return res.json({ attendance: result.rows[0] });
});

router.patch('/:courseId/:sessionId/attendance/:studentId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the tutor can mark attendance.' });
  const attended = req.body.attended === true;
  const result = await query(
    `INSERT INTO practical_session_attendance (session_id, student_id, attended, attended_at)
     SELECT p.id, $3, $4, CASE WHEN $4 THEN NOW() ELSE NULL END FROM practical_sessions p
     WHERE p.id = $1 AND p.course_id = $2
     ON CONFLICT (session_id, student_id) DO UPDATE SET attended = EXCLUDED.attended,
       attended_at = EXCLUDED.attended_at
     RETURNING *`,
    [req.params.sessionId, req.params.courseId, req.params.studentId, attended]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Session or student not found.' });
  return res.json({ attendance: result.rows[0] });
});

router.post('/:courseId/:sessionId/excuse', async (req, res) => {
  if (req.isCourseTutor) return res.status(403).json({ error: 'Only students can submit excuses.' });
  const excuse = typeof req.body.excuse === 'string' ? req.body.excuse.trim() : '';
  if (excuse.length < 10 || excuse.length > 1500) return res.status(400).json({ error: 'Explain the absence in 10 to 1,500 characters.' });
  const result = await query(
    `INSERT INTO practical_session_attendance
       (session_id, student_id, excuse, excuse_at, reschedule_status)
     SELECT p.id, $3, $4, NOW(), 'requested' FROM practical_sessions p
     WHERE p.id = $1 AND p.course_id = $2
     ON CONFLICT (session_id, student_id) DO UPDATE SET excuse = EXCLUDED.excuse,
       excuse_at = NOW(), reschedule_status = 'requested'
     RETURNING *`,
    [req.params.sessionId, req.params.courseId, req.user.id, excuse]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Practical session not found.' });
  return res.status(201).json({ attendance: result.rows[0] });
});

router.patch('/:courseId/:sessionId/reschedule/:studentId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the tutor can approve rescheduling.' });
  const approved = req.body.approved === true;
  const rescheduledAt = Date.parse(req.body.rescheduledAt);
  if (approved && (!Number.isFinite(rescheduledAt) || rescheduledAt <= Date.now())) {
    return res.status(400).json({ error: 'Choose a future rescheduled date and time.' });
  }
  const result = await query(
    `UPDATE practical_session_attendance a SET
       reschedule_status = CASE WHEN $4 THEN 'approved' ELSE 'declined' END,
       rescheduled_at = CASE WHEN $4 THEN $5::timestamptz ELSE NULL END
     FROM practical_sessions p
     WHERE a.session_id = p.id AND p.id = $1 AND p.course_id = $2 AND a.student_id = $3
     RETURNING a.*`,
    [req.params.sessionId, req.params.courseId, req.params.studentId, approved, approved ? new Date(rescheduledAt).toISOString() : null]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Absence request not found.' });
  return res.json({ attendance: result.rows[0] });
});

module.exports = router;
