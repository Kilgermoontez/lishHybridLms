const { query } = require('../config/db');

const RETENTION_DAYS = 7;

async function deleteExpired() {
  const result = await query(`
    DELETE FROM course_assignments
    WHERE due_at IS NOT NULL
      AND due_at + INTERVAL '${RETENTION_DAYS} days' <= NOW()
    RETURNING id
  `);
  return result.rowCount || 0;
}

module.exports = { RETENTION_DAYS, deleteExpired };
