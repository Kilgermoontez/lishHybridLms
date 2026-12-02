const { pool } = require('../config/db');
const mailer = require('../config/mailer');
const logger = require('../config/logger');

async function processStreamNotifications() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT q.id, u.email, u.full_name, c.title AS course_title, s.title, s.starts_at, s.duration_minutes
       FROM stream_email_queue q JOIN users u ON u.id = q.student_id
       JOIN course_stream_schedule s ON s.id = q.schedule_id JOIN courses c ON c.id = s.course_id
       JOIN enrollments e ON e.course_id = s.course_id AND e.student_id = q.student_id
       WHERE q.sent_at IS NULL AND q.next_attempt_at <= NOW() AND s.starts_at > NOW()
         AND u.is_active AND e.status IN ('active', 'completed')
       ORDER BY q.next_attempt_at FOR UPDATE OF q SKIP LOCKED LIMIT 1`
    );
    if (!result.rowCount) {
      await client.query('COMMIT');
      return false;
    }
    const item = result.rows[0];
    try {
      await mailer.sendStreamScheduled(item, item.course_title, item.title, item.starts_at, item.duration_minutes);
      await client.query('UPDATE stream_email_queue SET sent_at = NOW(), attempts = attempts + 1, last_error = NULL WHERE id = $1', [item.id]);
    } catch (error) {
      logger.error('stream_notification_failed', { queueId: item.id, error: error.message });
      await client.query("UPDATE stream_email_queue SET attempts = attempts + 1, next_attempt_at = NOW() + INTERVAL '5 minutes', last_error = $2 WHERE id = $1", [item.id, error.message.slice(0, 500)]);
    }
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function processPending() {
  for (let count = 0; count < 50; count += 1) {
    if (!(await processStreamNotifications())) break;
  }
}

module.exports = { processPending };
