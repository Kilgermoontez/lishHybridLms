const { query } = require('../config/db');

async function completeElapsed() {
  const result = await query(`
    UPDATE enrollments e SET status = 'completed'
    FROM courses c
    WHERE e.course_id = c.id
      AND e.status = 'active'
      AND c.completion_at IS NOT NULL
      AND c.completion_at <= NOW()
    RETURNING e.id
  `);
  return result.rowCount || 0;
}

module.exports = { completeElapsed };
