const express = require('express');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { courseAccess } = require('../middlewares/courseAccess');
const logger = require('../config/logger');
const streamNotifications = require('../services/streamNotifications');

const router = express.Router();
router.use(authenticateToken);
router.use('/:courseId', courseAccess);

router.get('/:courseId', async (req, res) => {
  const result = await query(
    `SELECT s.id, s.title, s.starts_at, s.duration_minutes,
       COUNT(q.id)::int AS recipients,
       COUNT(q.id) FILTER (WHERE q.sent_at IS NOT NULL)::int AS emailed,
       COUNT(q.id) FILTER (WHERE q.last_error IS NOT NULL)::int AS failed
     FROM course_stream_schedule s LEFT JOIN stream_email_queue q ON q.schedule_id = s.id
     WHERE s.course_id = $1 AND s.starts_at >= NOW() - INTERVAL '30 days'
     GROUP BY s.id ORDER BY s.starts_at DESC`, [req.params.courseId]
  );
  return res.json({ schedules: result.rows });
});

router.post('/:courseId', async (req, res) => {
  if (!req.isCourseTutor) return res.status(403).json({ error: 'Only the course tutor can schedule live classes.' });
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const startsAt = typeof req.body?.startsAt === 'string' ? Date.parse(req.body.startsAt) : NaN;
  const durationMinutes = Number(req.body?.durationMinutes);
  if (title.length < 2 || title.length > 160 || !Number.isFinite(startsAt) || startsAt <= Date.now()
    || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
    return res.status(400).json({ error: 'Enter a title, future date and time, and duration between 1 and 480 minutes.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const schedule = await client.query(
      'INSERT INTO course_stream_schedule (course_id, title, starts_at, duration_minutes) VALUES ($1, $2, $3, $4) RETURNING id, title, starts_at, duration_minutes',
      [req.params.courseId, title, new Date(startsAt).toISOString(), durationMinutes]
    );
    const queued = await client.query(
      `INSERT INTO stream_email_queue (schedule_id, student_id)
       SELECT $1, e.student_id FROM enrollments e JOIN users u ON u.id = e.student_id
       WHERE e.course_id = $2 AND e.status IN ('active', 'completed') AND u.is_active RETURNING id`,
      [schedule.rows[0].id, req.params.courseId]
    );
    await client.query('COMMIT');
    streamNotifications.processPending()
      .catch(error => logger.error('immediate_stream_notification_queue_failed', { error: error.message }));
    return res.status(201).json({
      schedule: schedule.rows[0],
      recipients: queued.rowCount,
      message: 'Class scheduled. Student email notifications are being sent now.',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
});

module.exports = router;
